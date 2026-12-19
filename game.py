"""Splendor rules engine (base game, 2-4 players)."""

import random

from data import CARD_BY_ID, CARDS, COLORS, NOBLE_BY_ID, NOBLES


class GameError(Exception):
    """Raised when a player attempts an illegal action."""


def token_total(player):
    return sum(player["tokens"].values())


def gem_text(counts):
    """Readable list of nonzero counts, e.g. "4 diamond, 2 sapphire"."""
    parts = [f"{counts[c]} {c}" for c in COLORS if counts.get(c, 0)]
    return ", ".join(parts)


def payment_text(payment):
    """Exactly what a buyer handed over, so their holdings can be tracked."""
    parts = [f"{payment['tokens'][c]} {c}" for c in COLORS if payment["tokens"].get(c, 0)]
    if payment["gold"]:
        parts.append(f"{payment['gold']} gold")
    return ", ".join(parts) or "nothing (bonuses cover it)"


class Game:
    def __init__(self, players, rng=None):
        if not (2 <= len(players) <= 4):
            raise GameError("Splendor needs 2 to 4 players.")
        self.rng = rng or random.Random()
        self.n = len(players)
        self.player_ids = [p["id"] for p in players]
        self.index_by_id = {p["id"]: i for i, p in enumerate(players)}
        self.players = [
            {
                "id": p["id"],
                "name": p["name"],
                "tokens": {c: 0 for c in COLORS} | {"gold": 0},
                "bonuses": {c: 0 for c in COLORS},
                "cards": [],
                "reserved": [],
                "nobles": [],
            }
            for p in players
        ]

        per_color = {2: 4, 3: 5, 4: 7}[self.n]
        self.bank = {c: per_color for c in COLORS}
        self.bank["gold"] = 5

        self.decks = {1: [], 2: [], 3: []}
        for card in CARDS:
            self.decks[card["tier"]].append(card["id"])
        for tier in self.decks:
            self.rng.shuffle(self.decks[tier])

        self.board = {t: [self._draw(t) for _ in range(4)] for t in (1, 2, 3)}

        noble_ids = [n["id"] for n in NOBLES]
        self.rng.shuffle(noble_ids)
        self.nobles = noble_ids[: self.n + 1]

        self.turn = self.rng.randrange(self.n)
        self.first_player = self.turn
        self.final_round = False
        self.pending_noble = None
        self.finished = False
        self.winner = None
        self.scores = None
        self.log = []
        self._log(f"Game started. {self.players[self.turn]['name']} goes first.")

    # ------------------------------------------------------------------ utils
    def _draw(self, tier):
        return self.decks[tier].pop() if self.decks[tier] else None

    def _log(self, message):
        self.log.append(message)
        # Keep a full game's history; a 4-player game runs well past the old
        # window, and every purchase line is only useful alongside the gem
        # takes that came before it.
        if len(self.log) > 1000:
            del self.log[:500]

    def index_of(self, player_id):
        return self.index_by_id[player_id]

    def points(self, index):
        p = self.players[index]
        return sum(CARD_BY_ID[cid]["points"] for cid in p["cards"]) + 3 * len(p["nobles"])

    # --------------------------------------------------------------- actions
    def act(self, player_index, action):
        if self.finished:
            raise GameError("The game is over.")
        if self.pending_noble is not None:
            if action.get("type") != "choose_noble":
                raise GameError("Choose a noble before doing anything else.")
            self._choose_noble(player_index, action)
            self._end_turn()
            return
        if player_index != self.turn:
            raise GameError("It's not your turn.")

        kind = action.get("type")
        if kind == "take3":
            self._take3(player_index, action)
        elif kind == "take2":
            self._take2(player_index, action)
        elif kind == "reserve":
            self._reserve(player_index, action)
        elif kind == "buy":
            self._buy(player_index, action)
        elif kind == "pass":
            self._pass(player_index)
        else:
            raise GameError("Unknown action.")

        self._resolve_nobles(player_index)
        if self.pending_noble is None:
            self._end_turn()

    def skip_turn(self):
        if self.finished:
            raise GameError("The game is over.")
        if self.pending_noble is not None:
            self._award_noble(self.pending_noble["player"], self.pending_noble["options"][0])
            self.pending_noble = None
        self._log(f"{self.players[self.turn]['name']}'s turn was skipped.")
        self._end_turn()

    # ------------------------------------------------------------ take gems
    def _take3(self, index, action):
        p = self.players[index]
        colors = action.get("colors") or []
        if not isinstance(colors, list) or not (1 <= len(colors) <= 3):
            raise GameError("Choose 1 to 3 different colors.")
        if len(set(colors)) != len(colors):
            raise GameError("The colors must all be different.")
        for c in colors:
            if c not in COLORS:
                raise GameError("Unknown gem color.")
            if self.bank[c] < 1:
                raise GameError("No gems of that color are left in the bank.")
        if token_total(p) + len(colors) > 10:
            raise GameError("You can only hold 10 gems. Buy a card or take fewer.")
        for c in colors:
            self.bank[c] -= 1
            p["tokens"][c] += 1
        self._log(f"{p['name']} took {', '.join(colors)}.")

    def _take2(self, index, action):
        p = self.players[index]
        c = action.get("color")
        if c not in COLORS:
            raise GameError("Unknown gem color.")
        if self.bank[c] < 4:
            raise GameError("You can only take 2 of a color if at least 4 are in the bank.")
        if token_total(p) + 2 > 10:
            raise GameError("You can only hold 10 gems. Buy a card or take fewer.")
        self.bank[c] -= 2
        p["tokens"][c] += 2
        self._log(f"{p['name']} took 2 {c}.")

    # --------------------------------------------------------------- reserve
    def _reserve(self, index, action):
        p = self.players[index]
        if len(p["reserved"]) >= 1:
            raise GameError("You can only reserve 1 card.")

        cid = action.get("card")
        from_board = cid is not None
        tier = action.get("tier")
        if from_board:
            found = None
            for t in (1, 2, 3):
                if cid in self.board[t]:
                    found = t
                    break
            if found is None:
                raise GameError("That card is not on the table.")
            slot = self.board[found].index(cid)
            self.board[found][slot] = self._draw(found)
        else:
            if tier not in (1, 2, 3):
                raise GameError("Choose a deck to reserve from.")
            if not self.decks[tier]:
                raise GameError("That deck is empty.")
            cid = self.decks[tier].pop()

        p["reserved"].append(cid)
        got_gold = False
        if self.bank["gold"] > 0 and token_total(p) < 10:
            self.bank["gold"] -= 1
            p["tokens"]["gold"] += 1
            got_gold = True

        card = CARD_BY_ID[cid]
        # The card itself stays secret while reserved; only its tier and where
        # it came from are public, so the daybook can still track gold.
        source = "the board" if from_board else "the deck"
        self._log(
            f"{p['name']} reserved a tier-{card['tier']} card from {source}"
            + (" and took a gold." if got_gold else ".")
        )

    # ------------------------------------------------------------------ buy
    def _buy(self, index, action):
        p = self.players[index]
        cid = action.get("card")
        if cid not in CARD_BY_ID:
            raise GameError("Unknown card.")

        source = None
        if cid in p["reserved"]:
            source = "reserved"
        else:
            for t in (1, 2, 3):
                if cid in self.board[t]:
                    source = t
                    break
        if source is None:
            raise GameError("That card is not available to you.")

        card = CARD_BY_ID[cid]
        chosen_gold = action.get("gold")
        payment = self._payment(p, card["cost"], chosen_gold)
        if payment is None:
            if chosen_gold is not None:
                raise GameError("You need to spend more gold to buy that card.")
            raise GameError("You don't have enough gems to buy that card.")

        for c, amount in payment["tokens"].items():
            p["tokens"][c] -= amount
            self.bank[c] += amount
        p["tokens"]["gold"] -= payment["gold"]
        self.bank["gold"] += payment["gold"]

        if source == "reserved":
            p["reserved"].remove(cid)
        else:
            slot = self.board[source].index(cid)
            self.board[source][slot] = self._draw(source)

        p["cards"].append(cid)
        p["bonuses"][card["bonus"]] += 1
        place = "a reserved" if source == "reserved" else "a"
        origin = "" if source == "reserved" else " from the board"
        self._log(
            f"{p['name']} bought {place} tier-{card['tier']} {card['bonus']} card"
            f"{origin} (+{card['points']} prestige) — "
            f"cost {gem_text(card['cost'])}; paid {payment_text(payment)}."
        )

    def _payment(self, p, cost, gold=None):
        """Work out what a purchase costs.

        ``gold=None`` spends the minimum needed to cover the shortfall.
        Passing a number lets the player choose how much gold to spend;
        gold beyond the shortfall replaces gems they would otherwise hand over.
        """
        wants = {}
        used = {}
        min_gold = 0
        for c in COLORS:
            want = max(0, cost.get(c, 0) - p["bonuses"][c])
            wants[c] = want
            used[c] = min(want, p["tokens"][c])
            min_gold += want - used[c]

        if gold is None:
            gold = min_gold
        else:
            if isinstance(gold, bool) or not isinstance(gold, int) or gold < 0:
                raise GameError("Gold must be a whole number.")
            if gold > p["tokens"]["gold"]:
                raise GameError("You don't have that much gold.")
            if gold > sum(wants.values()):
                raise GameError("That is more gold than the card costs.")

        if gold < min_gold or gold > p["tokens"]["gold"]:
            return None

        # Extra gold beyond the shortfall replaces the gems being spent.
        extra = gold - min_gold
        for c in sorted(COLORS, key=lambda c: (-used[c], COLORS.index(c))):
            if extra <= 0:
                break
            take = min(extra, used[c])
            used[c] -= take
            extra -= take

        return {"tokens": used, "gold": gold}

    def has_legal_move(self, index):
        p = self.players[index]
        total = token_total(p)

        if total < 10 and any(self.bank[c] > 0 for c in COLORS):
            return True
        if total <= 8 and any(self.bank[c] >= 4 for c in COLORS):
            return True

        if len(p["reserved"]) < 1:
            if any(cid is not None for t in (1, 2, 3) for cid in self.board[t]):
                return True
            if any(self.decks[t] for t in (1, 2, 3)):
                return True

        for t in (1, 2, 3):
            for cid in self.board[t]:
                if cid is not None and self._payment(p, CARD_BY_ID[cid]["cost"]):
                    return True
        for cid in p["reserved"]:
            if self._payment(p, CARD_BY_ID[cid]["cost"]):
                return True
        return False

    def _pass(self, index):
        if self.has_legal_move(index):
            raise GameError("You still have a legal move.")
        self._log(f"{self.players[index]['name']} passed.")

    # --------------------------------------------------------------- nobles
    def _resolve_nobles(self, index):
        p = self.players[index]
        eligible = [nid for nid in self.nobles if self._meets(p, NOBLE_BY_ID[nid])]
        if not eligible:
            return
        if len(eligible) == 1:
            self._award_noble(index, eligible[0])
        else:
            self.pending_noble = {"player": index, "options": eligible}
            self._log(f"{p['name']} may choose a noble.")

    def _meets(self, p, noble):
        return all(p["bonuses"][c] >= noble["requirement"][c] for c in COLORS)

    def _award_noble(self, index, noble_id):
        if noble_id not in self.nobles:
            raise GameError("That noble is no longer available.")
        self.nobles.remove(noble_id)
        self.players[index]["nobles"].append(noble_id)
        self._log(
            f"{self.players[index]['name']} was visited by "
            f"{NOBLE_BY_ID[noble_id]['name']} (+3 prestige)."
        )

    def _choose_noble(self, index, action):
        pending = self.pending_noble
        if pending is None or pending["player"] != index:
            raise GameError("You don't have a noble choice pending.")
        noble_id = action.get("noble")
        if noble_id not in pending["options"]:
            raise GameError("That noble is not one of your options.")
        self._award_noble(index, noble_id)
        self.pending_noble = None

    # ------------------------------------------------------------ turn flow
    def _end_turn(self):
        if not self.final_round and any(self.points(i) >= 15 for i in range(self.n)):
            self.final_round = True
            self._log("Final round! The game ends when everyone has had the same number of turns.")

        nxt = (self.turn + 1) % self.n
        if self.final_round and nxt == self.first_player:
            self._finish()
            return
        self.turn = nxt

    def _finish(self):
        self.finished = True
        rows = []
        for i, p in enumerate(self.players):
            rows.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "points": self.points(i),
                    "cards": len(p["cards"]),
                    "reserved": len(p["reserved"]),
                    "nobles": len(p["nobles"]),
                }
            )
        rows.sort(key=lambda r: (-r["points"], r["cards"], r["reserved"]))
        best = rows[0]
        winners = [
            r
            for r in rows
            if (r["points"], r["cards"], r["reserved"])
            == (best["points"], best["cards"], best["reserved"])
        ]
        self.scores = rows
        self.winner = {
            "ids": [w["id"] for w in winners],
            "names": [w["name"] for w in winners],
        }
        names = ", ".join(w["name"] for w in winners)
        self._log(f"Game over! Winner: {names} with {best['points']} prestige.")

    # ----------------------------------------------------------- checkpoint
    def to_checkpoint(self):
        """Full private state, enough to rebuild the game exactly."""
        return {
            "players": [
                {
                    "id": p["id"],
                    "name": p["name"],
                    "tokens": dict(p["tokens"]),
                    "bonuses": dict(p["bonuses"]),
                    "cards": list(p["cards"]),
                    "reserved": list(p["reserved"]),
                    "nobles": list(p["nobles"]),
                }
                for p in self.players
            ],
            "bank": dict(self.bank),
            "decks": {str(t): list(self.decks[t]) for t in (1, 2, 3)},
            "board": {str(t): list(self.board[t]) for t in (1, 2, 3)},
            "nobles": list(self.nobles),
            "turn": self.turn,
            "firstPlayer": self.first_player,
            "finalRound": self.final_round,
            "pendingNoble": (
                {
                    "player": self.pending_noble["player"],
                    "options": list(self.pending_noble["options"]),
                }
                if self.pending_noble
                else None
            ),
            "finished": self.finished,
            "winner": self.winner,
            "scores": self.scores,
            "log": list(self.log),
        }

    @classmethod
    def from_checkpoint(cls, data):
        """Rebuild a game from :meth:`to_checkpoint` output.

        Raises ValueError when the data is missing fields or inconsistent.
        """
        try:
            raw_players = data["players"]
            if not (2 <= len(raw_players) <= 4):
                raise ValueError("needs 2 to 4 players")

            game = cls.__new__(cls)
            game.rng = random.Random()
            game.n = len(raw_players)
            game.player_ids = [int(p["id"]) for p in raw_players]
            if len(set(game.player_ids)) != game.n:
                raise ValueError("duplicate player ids")
            game.index_by_id = {pid: i for i, pid in enumerate(game.player_ids)}

            game.players = []
            for p in raw_players:
                tokens = {c: int(p["tokens"][c]) for c in COLORS}
                tokens["gold"] = int(p["tokens"]["gold"])
                cards = [int(cid) for cid in p["cards"]]
                reserved = [int(cid) for cid in p["reserved"]]
                nobles = [int(nid) for nid in p["nobles"]]
                if any(cid not in CARD_BY_ID for cid in cards + reserved):
                    raise ValueError("unknown card")
                if any(nid not in NOBLE_BY_ID for nid in nobles):
                    raise ValueError("unknown noble")
                game.players.append(
                    {
                        "id": int(p["id"]),
                        "name": str(p["name"]),
                        "tokens": tokens,
                        "bonuses": {c: int(p["bonuses"][c]) for c in COLORS},
                        "cards": cards,
                        "reserved": reserved,
                        "nobles": nobles,
                    }
                )

            game.bank = {c: int(data["bank"][c]) for c in COLORS}
            game.bank["gold"] = int(data["bank"]["gold"])

            game.decks = {}
            game.board = {}
            for t in (1, 2, 3):
                deck = [int(cid) for cid in data["decks"][str(t)]]
                row = [
                    None if cid is None else int(cid)
                    for cid in data["board"][str(t)]
                ]
                if any(cid not in CARD_BY_ID for cid in deck):
                    raise ValueError("unknown card")
                if any(cid is not None and cid not in CARD_BY_ID for cid in row):
                    raise ValueError("unknown card")
                game.decks[t] = deck
                game.board[t] = row

            game.nobles = [int(nid) for nid in data["nobles"]]
            if any(nid not in NOBLE_BY_ID for nid in game.nobles):
                raise ValueError("unknown noble")

            game.turn = int(data["turn"])
            game.first_player = int(data["firstPlayer"])
            if not (0 <= game.turn < game.n and 0 <= game.first_player < game.n):
                raise ValueError("bad turn")
            game.final_round = bool(data["finalRound"])

            pending = data.get("pendingNoble")
            if pending:
                options = [int(nid) for nid in pending["options"]]
                owner = int(pending["player"])
                if not (0 <= owner < game.n) or not options:
                    raise ValueError("bad noble choice")
                if any(nid not in NOBLE_BY_ID for nid in options):
                    raise ValueError("unknown noble")
                game.pending_noble = {"player": owner, "options": options}
            else:
                game.pending_noble = None

            game.finished = bool(data["finished"])
            game.winner = data.get("winner")
            game.scores = data.get("scores")
            game.log = [str(line) for line in data.get("log", [])]
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Invalid checkpoint: {exc}") from exc
        return game

    # ------------------------------------------------------------ serialize
    def to_state(self, viewer_index):
        players = []
        for i, p in enumerate(self.players):
            players.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "points": self.points(i),
                    "tokens": dict(p["tokens"]),
                    "bonuses": dict(p["bonuses"]),
                    "cardCount": len(p["cards"]),
                    "reservedCount": len(p["reserved"]),
                    "cards": [CARD_BY_ID[cid] for cid in p["cards"]],
                    "nobles": [NOBLE_BY_ID[nid] for nid in p["nobles"]],
                    "isYou": i == viewer_index,
                }
            )

        me = self.players[viewer_index]
        return {
            "bank": dict(self.bank),
            "board": {
                str(t): [CARD_BY_ID[cid] if cid is not None else None for cid in self.board[t]]
                for t in (1, 2, 3)
            },
            "decks": {str(t): len(self.decks[t]) for t in (1, 2, 3)},
            "nobles": [NOBLE_BY_ID[nid] for nid in self.nobles],
            "players": players,
            "turn": self.turn,
            "firstPlayer": self.first_player,
            "finalRound": self.final_round,
            "pendingNoble": (
                {
                    "player": self.pending_noble["player"],
                    "options": [NOBLE_BY_ID[nid] for nid in self.pending_noble["options"]],
                }
                if self.pending_noble
                else None
            ),
            "you": {
                "tokens": dict(me["tokens"]),
                "bonuses": dict(me["bonuses"]),
                "cards": [CARD_BY_ID[cid] for cid in me["cards"]],
                "reserved": [CARD_BY_ID[cid] for cid in me["reserved"]],
                "points": self.points(viewer_index),
                "nobles": [NOBLE_BY_ID[nid] for nid in me["nobles"]],
                "canPass": not self.has_legal_move(viewer_index),
            },
            "log": list(self.log),
            "finished": self.finished,
            "winner": self.winner,
            "scores": self.scores,
        }
