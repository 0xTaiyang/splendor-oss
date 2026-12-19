"""End-to-end HTTP tests for the LAN server."""

import json
import os
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest import mock

import server


def post(url, payload):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def get(url):
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def test_checkpoint_restart():
    """A fresh Hub reads the file, pauses, and only saved tokens reclaim seats."""
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, err = hub.join("Alice")
    assert err is None
    bob, err = hub.join("Bob")
    assert err is None
    assert hub.start(alice["token"]) is None

    turn = hub.game.turn
    token = alice["token"] if turn == 0 else bob["token"]
    assert hub.act(token, {"type": "reserve", "tier": 1}) is None
    saved = hub.game.to_checkpoint()
    assert hub.save_checkpoint(alice["token"]) is None

    restarted = server.Hub(checkpoint_path=path)
    assert restarted.phase == "paused"
    assert restarted.game is not None
    assert [p["name"] for p in restarted.players] == ["Alice", "Bob"]

    # A name alone is not proof of a seat.
    _, err = restarted.join("Alice")
    assert err and "paused" in err.lower()
    _, err = restarted.join("Alice", "bogus-token")
    assert err and "paused" in err.lower()

    # Both original browser tokens still work.
    a2, err = restarted.join("Alice", alice["token"])
    assert err is None and a2["id"] == alice["id"]
    b2, err = restarted.join("Bob", bob["token"])
    assert err is None and b2["id"] == bob["id"]

    # Only the host can unpause.
    assert restarted.resume_checkpoint(bob["token"]) is not None
    assert restarted.resume_checkpoint(alice["token"]) is None
    assert restarted.phase == "playing"
    assert restarted.game.to_checkpoint() == saved

    # The blind reserve stays private to its owner.
    owner = next(i for i, p in enumerate(saved["players"]) if p["reserved"])
    reserved_id = saved["players"][owner]["reserved"][0]
    other_state = restarted.game.to_state(1 - owner)
    visible = set()
    for tier in other_state["board"].values():
        for card in tier:
            if card:
                visible.add(card["id"])
    visible.update(c["id"] for c in other_state["you"]["cards"])
    visible.update(c["id"] for c in other_state["you"]["reserved"])
    assert reserved_id not in visible

    # Start fresh deletes the checkpoint and returns everyone to the lobby.
    paused = server.Hub(checkpoint_path=path)
    assert paused.phase == "paused"
    assert paused.discard_checkpoint(bob["token"]) is not None
    assert paused.discard_checkpoint(alice["token"]) is None
    assert paused.phase == "lobby"
    assert not os.path.exists(path)


def test_checkpoint_discard_delete_failure():
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, _ = hub.join("Alice")
    hub.join("Bob")
    assert hub.start(alice["token"]) is None
    assert hub.save_checkpoint(alice["token"]) is None

    paused = server.Hub(checkpoint_path=path)
    assert paused.phase == "paused"
    with mock.patch("server.os.remove", side_effect=OSError("permission denied")):
        err = paused.discard_checkpoint(alice["token"])
    assert err and "Could not delete" in err
    assert paused.phase == "paused"
    assert os.path.exists(path)


def test_checkpoint_malformed_game_players():
    """A file that parses but has non-object game players must not crash startup."""
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, _ = hub.join("Alice")
    hub.join("Bob")
    assert hub.start(alice["token"]) is None
    assert hub.save_checkpoint(alice["token"]) is None

    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    data["game"]["players"] = [1, 2]
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh)

    broken = server.Hub(checkpoint_path=path)
    assert broken.phase == "lobby"
    assert broken.game is None


def test_checkpoint_paused_stays_put():
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, _ = hub.join("Alice")
    hub.join("Bob")
    assert hub.start(alice["token"]) is None
    assert hub.save_checkpoint(alice["token"]) is None

    paused = server.Hub(checkpoint_path=path)
    assert paused.phase == "paused"
    assert paused.open_lobby(alice["token"]) is not None
    assert paused.phase == "paused"
    assert paused.game is not None
    assert os.path.exists(path)


def test_checkpoint_start_blocks_on_delete_failure():
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, _ = hub.join("Alice")
    hub.join("Bob")
    assert hub.start(alice["token"]) is None
    assert hub.save_checkpoint(alice["token"]) is None
    assert hub.open_lobby(alice["token"]) is None
    assert hub.phase == "lobby"

    with mock.patch("server.os.remove", side_effect=OSError("permission denied")):
        err = hub.start(alice["token"])
    assert err and "Could not delete" in err
    assert hub.phase == "lobby"
    assert hub.game is None


def test_checkpoint_corrupt_file():
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("{not json")
    hub = server.Hub(checkpoint_path=path)
    assert hub.phase == "lobby"
    alice, err = hub.join("Alice")
    assert err is None
    bob, err = hub.join("Bob")
    assert err is None
    assert hub.start(alice["token"]) is None
    assert hub.phase == "playing"


def test_checkpoint_failed_save_keeps_previous():
    path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    hub = server.Hub(checkpoint_path=path)
    alice, _ = hub.join("Alice")
    hub.join("Bob")
    assert hub.start(alice["token"]) is None
    assert hub.save_checkpoint(alice["token"]) is None
    with open(path, encoding="utf-8") as fh:
        before = fh.read()

    with mock.patch("server.os.replace", side_effect=OSError("disk full")):
        err = hub.save_checkpoint(alice["token"])
    assert err and "Could not save" in err
    with open(path, encoding="utf-8") as fh:
        assert fh.read() == before


def main():
    checkpoint_path = os.path.join(tempfile.mkdtemp(), "checkpoint.json")
    server.HUB = server.Hub(checkpoint_path=checkpoint_path)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"

    status, alice = post(base + "/api/join", {"name": "Alice"})
    assert status == 200, (status, alice)
    status, bob = post(base + "/api/join", {"name": "Bob"})
    assert status == 200, (status, bob)
    assert alice["player"]["isHost"] is True
    assert bob["player"]["isHost"] is False

    status, _ = post(base + "/api/join", {"name": "Alice"})
    assert status == 403, "duplicate names must be rejected"

    status, _ = post(base + "/api/start", {"token": bob["token"]})
    assert status == 400, "non-host must not start"

    status, _ = post(base + "/api/start", {"token": alice["token"]})
    assert status == 200, "host should start"

    status, _ = post(base + "/api/join", {"name": "Carol"})
    assert status == 403, "joins must be locked after start"

    status, state = get(base + f"/api/state?token={alice['token']}")
    assert status == 200
    assert state["state"]["phase"] == "playing"
    game = state["state"]["game"]
    assert len(game["players"]) == 2
    assert game["bank"]["gold"] == 5

    turn = game["turn"]
    token = alice["token"] if game["players"][turn]["isYou"] else bob["token"]
    status, result = post(
        base + "/api/action",
        {
            "token": token,
            "action": {"type": "take3", "colors": ["diamond", "sapphire", "emerald"]},
        },
    )
    assert status == 200, (status, result)

    status, state = get(base + f"/api/state?token={alice['token']}")
    assert state["state"]["game"]["turn"] != turn, "turn should advance"

    # ---- skip turn ----
    game = state["state"]["game"]
    turn = game["turn"]
    token = alice["token"] if game["players"][turn]["isYou"] else bob["token"]
    status, _ = post(base + "/api/skip", {"token": token})
    assert status == 200, "the current player should be able to skip their turn"
    status, state = get(base + f"/api/state?token={alice['token']}")
    assert state["state"]["game"]["turn"] != turn, "skip should advance the turn"

    # The player who just skipped is no longer current and may not skip again.
    status, result = post(base + "/api/skip", {"token": token})
    assert status == 400, "only the current player may self-skip"

    # ---- chat ----
    status, _ = post(base + "/api/chat", {"token": alice["token"], "text": "  hello table  "})
    assert status == 200, "chat should send"
    status, state = get(base + f"/api/state?token={bob['token']}")
    chat = state["state"]["chat"]
    assert chat and chat[-1]["text"] == "hello table", chat
    assert chat[-1]["name"] == "Alice"

    status, _ = post(base + "/api/chat", {"token": alice["token"], "text": "   "})
    assert status == 400, "empty chat must be rejected"

    status, _ = post(base + "/api/chat", {"token": "nope", "text": "hi"})
    assert status == 403, "unknown token must not chat"

    long_text = "x" * (server.CHAT_MAX_LEN + 80)
    status, _ = post(base + "/api/chat", {"token": bob["token"], "text": long_text})
    assert status == 200
    status, state = get(base + f"/api/state?token={alice['token']}")
    assert len(state["state"]["chat"][-1]["text"]) == server.CHAT_MAX_LEN

    time.sleep(server.CHAT_COOLDOWN + 0.1)
    status, _ = post(base + "/api/chat", {"token": bob["token"], "text": "rapid one"})
    assert status == 200
    status, _ = post(base + "/api/chat", {"token": bob["token"], "text": "rapid two"})
    assert status == 400, "rapid repeats should be rate-limited"

    status, rejoin = post(base + "/api/join", {"token": alice["token"]})
    assert status == 200
    assert rejoin["token"] == alice["token"], "token rejoin should keep the seat"

    status, _ = get(base + "/api/state?token=nope")
    assert status == 403, "unknown token must be rejected"

    # ---- checkpoints ----
    status, _ = post(base + "/api/save-checkpoint", {"token": bob["token"]})
    assert status == 400, "non-host must not save a checkpoint"
    status, _ = post(base + "/api/save-checkpoint", {"token": alice["token"]})
    assert status == 200, "host should save a checkpoint"

    status, state = get(base + f"/api/state?token={alice['token']}")
    checkpoint = state["state"]["checkpoint"]
    assert checkpoint, "state should report the saved game"
    assert checkpoint["players"] == ["Alice", "Bob"], checkpoint
    saved_game = state["state"]["game"]

    # Move, then rewind to the checkpoint.
    turn = saved_game["turn"]
    mover = alice["token"] if saved_game["players"][turn]["isYou"] else bob["token"]
    status, _ = post(
        base + "/api/action",
        {
            "token": mover,
            "action": {"type": "take3", "colors": ["diamond", "sapphire", "emerald"]},
        },
    )
    assert status == 200
    status, _ = post(base + "/api/resume-checkpoint", {"token": bob["token"]})
    assert status == 400, "non-host must not resume"
    status, _ = post(base + "/api/resume-checkpoint", {"token": alice["token"]})
    assert status == 400, "a running game cannot be resumed"

    # Simulate a server restart by rebuilding the hub from the checkpoint.
    server.HUB = server.Hub(checkpoint_path=checkpoint_path)
    status, state = get(base + f"/api/state?token={alice['token']}")
    assert status == 200
    assert state["state"]["phase"] == "paused"
    status, _ = post(base + "/api/join", {"name": "Alice"})
    assert status == 403, "a name alone must not reclaim a saved seat"
    status, state = get(base + f"/api/state?token={bob['token']}")
    assert status == 200 and state["state"]["you"]["name"] == "Bob"

    status, _ = post(base + "/api/resume-checkpoint", {"token": bob["token"]})
    assert status == 400, "non-host must not resume"
    status, _ = post(base + "/api/resume-checkpoint", {"token": alice["token"]})
    assert status == 200, "host should resume"
    status, state = get(base + f"/api/state?token={alice['token']}")
    assert state["state"]["phase"] == "playing"
    assert state["state"]["game"] == saved_game, "resume should restore the saved board"

    status, _ = post(base + "/api/open-lobby", {"token": alice["token"]})
    assert status == 200
    status, state = get(base + f"/api/state?token={alice['token']}")
    assert state["state"]["phase"] == "lobby"
    assert state["state"]["chat"], "chat should survive returning to the lobby"

    test_checkpoint_restart()
    test_checkpoint_discard_delete_failure()
    test_checkpoint_malformed_game_players()
    test_checkpoint_paused_stays_put()
    test_checkpoint_start_blocks_on_delete_failure()
    test_checkpoint_corrupt_file()
    test_checkpoint_failed_save_keeps_previous()

    print("server tests passed")
    httpd.shutdown()


if __name__ == "__main__":
    main()
