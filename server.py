"""Local-network Splendor server. Python standard library only.

Run:  python server.py
Then share the printed http://<lan-ip>:8000 link with your group.
"""

import argparse
import json
import mimetypes
import os
import queue
import socket
import tempfile
import threading
import time
import uuid
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from game import Game, GameError

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
MAX_PLAYERS = 4
CHAT_MAX_LEN = 200
CHAT_HISTORY = 100
CHAT_COOLDOWN = 0.3
CHECKPOINT_VERSION = 1
CHECKPOINT_PATH = os.path.join(BASE_DIR, "checkpoint.json")


def lan_ip():
    """Best-effort LAN address of this machine."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class Hub:
    """Holds lobby + game state and fans updates out to SSE clients."""

    def __init__(self, checkpoint_path=None):
        self.lock = threading.RLock()
        self.players = []          # join order == seat order
        self.by_token = {}
        self.phase = "lobby"       # lobby | paused | playing | finished
        self.join_locked = False
        self.game = None
        self.clients = defaultdict(set)  # token -> set[queue.Queue]
        self.next_id = 0
        self.chat = []             # room-wide chat, survives games
        self.chat_seq = 0
        self.chat_last = {}        # player id -> last message time
        self.checkpoint_path = checkpoint_path or CHECKPOINT_PATH
        self._checkpoint = None    # cached summary of the saved game
        self._load_saved_game()

    # ------------------------------------------------------------- helpers
    def _find(self, token):
        return self.by_token.get(token) if token else None

    def _host_connected(self):
        return any(p["is_host"] and p["connected"] for p in self.players)

    def _is_connected(self, player_id):
        return any(p["id"] == player_id and p["connected"] for p in self.players)

    def _public_players(self):
        return [
            {
                "id": p["id"],
                "name": p["name"],
                "isHost": p["is_host"],
                "connected": p["connected"],
            }
            for p in self.players
        ]

    def state_for(self, player):
        with self.lock:
            state = {
                "phase": self.phase,
                "you": {
                    "id": player["id"],
                    "name": player["name"],
                    "isHost": player["is_host"],
                    "connected": player["connected"],
                },
                "players": self._public_players(),
                "joinLocked": self.join_locked,
                "canStart": (
                    self.phase == "lobby"
                    and len(self.players) >= 2
                    and (player["is_host"] or not self._host_connected())
                ),
                "serverTime": time.time(),
                "chat": list(self.chat),
                "checkpoint": self._checkpoint,
            }
            if self.game is not None:
                state["game"] = self.game.to_state(self.game.index_of(player["id"]))
            return state

    # --------------------------------------------------------- checkpoints
    def _read_checkpoint(self):
        try:
            with open(self.checkpoint_path, "r", encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return None

    def _write_checkpoint(self, data):
        """Write atomically so a failed save keeps the previous file."""
        directory = os.path.dirname(self.checkpoint_path) or "."
        fd, tmp = tempfile.mkstemp(
            prefix=".checkpoint-", suffix=".tmp", dir=directory
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2, sort_keys=True)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, self.checkpoint_path)
        except (OSError, TypeError, ValueError):
            try:
                os.remove(tmp)
            except OSError:
                pass
            raise

    def _clear_checkpoint(self):
        try:
            os.remove(self.checkpoint_path)
        except FileNotFoundError:
            pass
        except OSError as exc:
            return f"Could not delete the checkpoint: {exc}"
        self._checkpoint = None
        return None

    @staticmethod
    def _summarize(data):
        if not isinstance(data, dict):
            return None
        return {
            "savedAt": data.get("savedAt"),
            "phase": data.get("phase"),
            "players": [
                p.get("name")
                for p in data.get("players", [])
                if isinstance(p, dict) and isinstance(p.get("name"), str)
            ],
        }

    @staticmethod
    def _valid_checkpoint(data):
        if not isinstance(data, dict) or data.get("version") != CHECKPOINT_VERSION:
            return False
        players = data.get("players")
        game = data.get("game")
        if not isinstance(players, list) or not isinstance(game, dict):
            return False
        if not (2 <= len(players) <= 4):
            return False
        game_players = game.get("players")
        if not isinstance(game_players, list) or len(game_players) != len(players):
            return False
        if not all(isinstance(p, dict) for p in game_players):
            return False
        ids = []
        names = set()
        tokens = set()
        for p in players:
            if not isinstance(p, dict):
                return False
            pid, name, token = p.get("id"), p.get("name"), p.get("token")
            if not isinstance(pid, int) or not isinstance(name, str) or not isinstance(token, str):
                return False
            if not name.strip() or not token:
                return False
            if name.lower() in names or token in tokens:
                return False
            ids.append(pid)
            names.add(name.lower())
            tokens.add(token)
        if len(set(ids)) != len(ids):
            return False
        return [p.get("id") for p in game_players] == ids

    def _build_roster(self, data):
        players = [
            {
                "id": int(raw["id"]),
                "name": str(raw["name"]),
                "token": str(raw["token"]),
                "connected": False,
                "is_host": bool(raw.get("isHost")),
            }
            for raw in data["players"]
        ]
        if not any(p["is_host"] for p in players):
            players[0]["is_host"] = True
        by_token = {}
        for player in players:
            if player["token"] in by_token:
                raise ValueError("duplicate token")
            by_token[player["token"]] = player
        highest = max(p["id"] for p in players)
        next_id = data.get("nextId")
        if not isinstance(next_id, int) or isinstance(next_id, bool) or next_id <= highest:
            next_id = highest + 1
        return players, by_token, next_id

    @staticmethod
    def _restore_chat(data):
        raw = data.get("chat")
        if not isinstance(raw, list):
            return [], 0
        chat = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            try:
                chat.append(
                    {
                        "id": int(item["id"]),
                        "playerId": int(item.get("playerId", -1)),
                        "name": str(item.get("name", "")),
                        "text": str(item.get("text", "")),
                        "ts": float(item.get("ts", 0)),
                    }
                )
            except (KeyError, TypeError, ValueError):
                continue
        highest = max([m["id"] for m in chat] + [0])
        seq = data.get("chatSeq")
        if not isinstance(seq, int) or isinstance(seq, bool) or seq < highest:
            seq = highest
        return chat, seq

    def _load_saved_game(self):
        """Start paused with the saved roster and board ready to unpause."""
        data = self._read_checkpoint()
        if data is None or not self._valid_checkpoint(data):
            return
        try:
            players, by_token, next_id = self._build_roster(data)
            game = Game.from_checkpoint(data["game"])
        except (KeyError, TypeError, ValueError):
            return
        self.players = players
        self.by_token = by_token
        self.next_id = next_id
        self.game = game
        self.chat, self.chat_seq = self._restore_chat(data)
        self.phase = "paused"
        self.join_locked = True
        self._checkpoint = self._summarize(data)

    def save_checkpoint(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can save a checkpoint."
            if self.game is None or self.phase not in ("playing", "finished"):
                return "There is no game to save."
            data = {
                "version": CHECKPOINT_VERSION,
                "savedAt": time.time(),
                "phase": self.phase,
                "joinLocked": self.join_locked,
                "nextId": self.next_id,
                "chat": list(self.chat),
                "chatSeq": self.chat_seq,
                "players": [
                    {
                        "id": p["id"],
                        "name": p["name"],
                        "token": p["token"],
                        "isHost": p["is_host"],
                    }
                    for p in self.players
                ],
                "game": self.game.to_checkpoint(),
            }
            try:
                self._write_checkpoint(data)
            except (OSError, TypeError, ValueError) as exc:
                return f"Could not save the checkpoint: {exc}"
            self._checkpoint = self._summarize(data)
            self.broadcast()
            return None

    def resume_checkpoint(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can resume the saved game."
            if self.phase != "paused" or self.game is None:
                return "There is no paused game to resume."
            self.phase = "finished" if self.game.finished else "playing"
            self.join_locked = True
            self.broadcast()
            return None

    def discard_checkpoint(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can discard the saved game."
            if self.phase != "paused":
                return "There is no paused game to discard."
            error = self._clear_checkpoint()
            if error:
                return error
            self.phase = "lobby"
            self.join_locked = False
            self.game = None
            self.broadcast()
            return None

    # ------------------------------------------------------------ fan-out
    def broadcast(self):
        with self.lock:
            for token, queues in list(self.clients.items()):
                player = self._find(token)
                if not player:
                    continue
                payload = json.dumps({"type": "state", "state": self.state_for(player)})
                for q in list(queues):
                    try:
                        q.put_nowait(payload)
                    except queue.Full:
                        try:
                            q.get_nowait()
                            q.put_nowait(payload)
                        except queue.Empty:
                            pass

    def subscribe(self, token):
        q = queue.Queue(maxsize=64)
        with self.lock:
            self.clients[token].add(q)
            player = self._find(token)
            if player:
                player["connected"] = True
                q.put_nowait(
                    json.dumps({"type": "state", "state": self.state_for(player)})
                )
        self.broadcast()
        return q

    def unsubscribe(self, token, q):
        with self.lock:
            queues = self.clients.get(token)
            if queues:
                queues.discard(q)
                if not queues:
                    self.clients.pop(token, None)
                    player = self._find(token)
                    if player:
                        player["connected"] = False
        self.broadcast()

    # ------------------------------------------------------------ actions
    def join(self, name, token=None):
        with self.lock:
            if token:
                player = self._find(token)
                if player:
                    player["connected"] = True
                    self.broadcast()
                    return player, None
            if self.phase == "paused":
                return None, (
                    "The saved game is paused. Reopen the link from the "
                    "browser you used before to reclaim your seat."
                )
            if self.join_locked or self.phase != "lobby":
                return None, "The game has already started."
            if len(self.players) >= MAX_PLAYERS:
                return None, "The game is full (4 players max)."
            name = (name or "").strip()[:20]
            if not name:
                return None, "Please enter a name."
            if any(p["name"].lower() == name.lower() for p in self.players):
                return None, "That name is already taken."
            token = uuid.uuid4().hex
            player = {
                "id": self.next_id,
                "name": name,
                "token": token,
                "connected": True,
                "is_host": len(self.players) == 0,
            }
            self.next_id += 1
            self.players.append(player)
            self.by_token[token] = player
            self.broadcast()
            return player, None

    def start(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if self.phase != "lobby":
                return "The game has already started."
            if not (player["is_host"] or not self._host_connected()):
                return "Only the host can start the game."
            if len(self.players) < 2:
                return "You need at least 2 players to start."
            error = self._clear_checkpoint()
            if error:
                return error
            self.game = Game([{"id": p["id"], "name": p["name"]} for p in self.players])
            self.phase = "playing"
            self.join_locked = True
            self.broadcast()
            return None

    def act(self, token, action):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if self.phase != "playing" or self.game is None:
                return "The game is not running."
            try:
                self.game.act(self.game.index_of(player["id"]), action)
            except GameError as exc:
                return str(exc)
            if self.game.finished:
                self.phase = "finished"
            self.broadcast()
            return None

    def skip(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if self.phase != "playing" or self.game is None:
                return "The game is not running."
            current = self.game.players[self.game.turn]
            if current["id"] != player["id"]:
                if not player["is_host"]:
                    return "Only the host can skip another player's turn."
                if self._is_connected(current["id"]):
                    return "You can only skip a disconnected player's turn."
            try:
                self.game.skip_turn()
            except GameError as exc:
                return str(exc)
            if self.game.finished:
                self.phase = "finished"
            self.broadcast()
            return None

    def play_again(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can start a new game."
            if self.phase != "finished":
                return "The game is still running."
            error = self._clear_checkpoint()
            if error:
                return error
            self.game = Game([{"id": p["id"], "name": p["name"]} for p in self.players])
            self.phase = "playing"
            self.broadcast()
            return None

    def open_lobby(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can reopen the lobby."
            if self.phase == "paused":
                return "Use Start fresh to leave the saved game."
            self.game = None
            self.phase = "lobby"
            self.join_locked = False
            self.broadcast()
            return None

    def shutdown(self, token):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            if not player["is_host"]:
                return "Only the host can stop the server."
        threading.Thread(target=self._stop_process, daemon=True).start()
        return None

    @staticmethod
    def _stop_process():
        time.sleep(0.4)
        os._exit(0)

    def leave(self, token):
        with self.lock:
            player = self._find(token)
            if not player or self.phase != "lobby":
                return
            self.players.remove(player)
            self.by_token.pop(token, None)
            self.clients.pop(token, None)
            if player["is_host"] and self.players:
                self.players[0]["is_host"] = True
            self.broadcast()

    def send_chat(self, token, text):
        with self.lock:
            player = self._find(token)
            if not player:
                return "You are not in this game."
            text = str(text or "").strip()
            if not text:
                return "Message is empty."
            if len(text) > CHAT_MAX_LEN:
                text = text[:CHAT_MAX_LEN].rstrip()
            now = time.time()
            if now - self.chat_last.get(player["id"], 0) < CHAT_COOLDOWN:
                return "You're sending messages too quickly."
            self.chat_last[player["id"]] = now
            self.chat_seq += 1
            self.chat.append(
                {
                    "id": self.chat_seq,
                    "playerId": player["id"],
                    "name": player["name"],
                    "text": text,
                    "ts": now,
                }
            )
            if len(self.chat) > CHAT_HISTORY:
                del self.chat[:-CHAT_HISTORY]
            self.broadcast()
            return None


HUB = Hub()


class QuietServer(ThreadingHTTPServer):
    """Threading server that ignores clients dropping mid-request."""

    daemon_threads = True

    def handle_error(self, request, client_address):
        import sys

        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "Splendor/1.0"

    def log_message(self, fmt, *args):
        pass

    # ------------------------------------------------------------ helpers
    def _send_json(self, obj, status=200):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return {}
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}

    def _serve_file(self, rel_path):
        full = os.path.normpath(os.path.join(STATIC_DIR, rel_path))
        if full != STATIC_DIR and not full.startswith(STATIC_DIR + os.sep):
            self._send_json({"error": "Not found"}, 404)
            return
        if not os.path.isfile(full):
            self._send_json({"error": "Not found"}, 404)
            return
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        with open(full, "rb") as fh:
            body = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # ---------------------------------------------------------------- GET
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/config":
            self._send_json({"lanUrl": f"http://{lan_ip()}:{self.server.server_port}"})
            return

        if path == "/api/state":
            token = (parse_qs(parsed.query).get("token") or [""])[0]
            with HUB.lock:
                player = HUB._find(token)
                if not player:
                    self._send_json({"error": "Unknown player"}, 403)
                    return
                state = HUB.state_for(player)
            self._send_json({"state": state})
            return

        if path == "/api/events":
            token = (parse_qs(parsed.query).get("token") or [""])[0]
            with HUB.lock:
                player = HUB._find(token)
            if not player:
                self._send_json({"error": "Unknown player"}, 403)
                return
            self._stream(token)
            return

        if path in ("/", "/index.html"):
            self._serve_file("index.html")
            return
        if path.startswith("/static/"):
            self._serve_file(path[len("/static/"):])
            return
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        self._send_json({"error": "Not found"}, 404)

    def _stream(self, token):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        q = HUB.subscribe(token)
        try:
            while True:
                try:
                    payload = q.get(timeout=20)
                    self.wfile.write(f"data: {payload}\n\n".encode("utf-8"))
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            HUB.unsubscribe(token, q)

    # --------------------------------------------------------------- POST
    def do_POST(self):
        path = urlparse(self.path).path
        body = self._read_json()

        if path == "/api/join":
            player, error = HUB.join(body.get("name"), body.get("token"))
            if error:
                self._send_json({"error": error}, 403)
                return
            with HUB.lock:
                state = HUB.state_for(player)
            self._send_json(
                {
                    "token": player["token"],
                    "player": {
                        "id": player["id"],
                        "name": player["name"],
                        "isHost": player["is_host"],
                    },
                    "state": state,
                }
            )
            return

        routes = {
            "/api/start": HUB.start,
            "/api/skip": HUB.skip,
            "/api/play-again": HUB.play_again,
            "/api/open-lobby": HUB.open_lobby,
            "/api/save-checkpoint": HUB.save_checkpoint,
            "/api/resume-checkpoint": HUB.resume_checkpoint,
            "/api/discard-checkpoint": HUB.discard_checkpoint,
            "/api/shutdown": HUB.shutdown,
        }
        if path in routes:
            error = routes[path](body.get("token"))
            if error:
                self._send_json({"error": error}, 400)
                return
            self._send_json({"ok": True})
            return

        if path == "/api/action":
            error = HUB.act(body.get("token"), body.get("action") or {})
            if error:
                self._send_json({"error": error}, 400)
                return
            self._send_json({"ok": True})
            return

        if path == "/api/chat":
            token = body.get("token")
            with HUB.lock:
                known = HUB._find(token)
            if not known:
                self._send_json({"error": "You are not in this game."}, 403)
                return
            error = HUB.send_chat(token, body.get("text"))
            if error:
                self._send_json({"error": error}, 400)
                return
            self._send_json({"ok": True})
            return

        if path == "/api/leave":
            HUB.leave(body.get("token"))
            self._send_json({"ok": True})
            return

        self._send_json({"error": "Not found"}, 404)


def main():
    parser = argparse.ArgumentParser(description="Run a local-network Splendor game.")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="0.0.0.0")
    args = parser.parse_args()

    server = QuietServer((args.host, args.port), Handler)
    server.daemon_threads = True
    ip = lan_ip()

    print()
    print("  SPLENDOR  -  local network game")
    print("  " + "-" * 46)
    print(f"  This laptop:        http://127.0.0.1:{args.port}")
    print(f"  Share this link:    http://{ip}:{args.port}")
    print("  " + "-" * 46)
    print("  Everyone must be on the same Wi-Fi network.")
    if HUB.phase == "paused":
        print("  A saved game is waiting. Open the link and resume it as host.")
    print("  Press Ctrl+C to stop.")
    print(flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Server stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
