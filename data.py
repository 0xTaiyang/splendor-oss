"""Custom deck and patrons for this variant of Srivar’s MIT-licensed LAN game."""

COLORS = ["diamond", "sapphire", "emerald", "ruby", "onyx"]

# (tier, bonus, points, diamond, sapphire, emerald, ruby, onyx)
CARD_ROWS = [
    # ---- Tier 1 (40 cards) ----
    (1, "diamond", 0, 0, 1, 1, 1, 1),
    (1, "diamond", 0, 0, 2, 1, 1, 0),
    (1, "diamond", 0, 0, 2, 2, 0, 0),
    (1, "diamond", 0, 0, 3, 1, 0, 0),
    (1, "diamond", 0, 0, 3, 0, 0, 0),
    (1, "diamond", 0, 0, 2, 1, 0, 0),
    (1, "diamond", 0, 0, 1, 1, 1, 0),
    (1, "diamond", 1, 0, 4, 0, 0, 0),
    (1, "sapphire", 0, 1, 0, 1, 1, 1),
    (1, "sapphire", 0, 0, 0, 2, 1, 1),
    (1, "sapphire", 0, 0, 0, 2, 2, 0),
    (1, "sapphire", 0, 0, 0, 3, 1, 0),
    (1, "sapphire", 0, 0, 0, 3, 0, 0),
    (1, "sapphire", 0, 0, 0, 2, 1, 0),
    (1, "sapphire", 0, 0, 0, 1, 1, 1),
    (1, "sapphire", 1, 0, 0, 4, 0, 0),
    (1, "emerald", 0, 1, 1, 0, 1, 1),
    (1, "emerald", 0, 1, 0, 0, 2, 1),
    (1, "emerald", 0, 0, 0, 0, 2, 2),
    (1, "emerald", 0, 0, 0, 0, 3, 1),
    (1, "emerald", 0, 0, 0, 0, 3, 0),
    (1, "emerald", 0, 0, 0, 0, 2, 1),
    (1, "emerald", 0, 1, 0, 0, 1, 1),
    (1, "emerald", 1, 0, 0, 0, 4, 0),
    (1, "ruby", 0, 1, 1, 1, 0, 1),
    (1, "ruby", 0, 1, 1, 0, 0, 2),
    (1, "ruby", 0, 2, 0, 0, 0, 2),
    (1, "ruby", 0, 1, 0, 0, 0, 3),
    (1, "ruby", 0, 0, 0, 0, 0, 3),
    (1, "ruby", 0, 1, 0, 0, 0, 2),
    (1, "ruby", 0, 1, 1, 0, 0, 1),
    (1, "ruby", 1, 0, 0, 0, 0, 4),
    (1, "onyx", 0, 1, 1, 1, 1, 0),
    (1, "onyx", 0, 2, 1, 1, 0, 0),
    (1, "onyx", 0, 2, 2, 0, 0, 0),
    (1, "onyx", 0, 3, 1, 0, 0, 0),
    (1, "onyx", 0, 3, 0, 0, 0, 0),
    (1, "onyx", 0, 2, 1, 0, 0, 0),
    (1, "onyx", 0, 1, 1, 1, 0, 0),
    (1, "onyx", 1, 4, 0, 0, 0, 0),
    # ---- Tier 2 (30 cards) ----
    (2, "diamond", 1, 0, 3, 2, 2, 0),
    (2, "diamond", 1, 0, 2, 2, 2, 0),
    (2, "diamond", 2, 0, 5, 0, 0, 0),
    (2, "diamond", 2, 0, 4, 2, 1, 0),
    (2, "diamond", 3, 0, 6, 0, 0, 0),
    (2, "diamond", 3, 0, 5, 3, 0, 0),
    (2, "sapphire", 1, 0, 0, 3, 2, 2),
    (2, "sapphire", 1, 0, 0, 2, 2, 2),
    (2, "sapphire", 2, 0, 0, 5, 0, 0),
    (2, "sapphire", 2, 0, 0, 4, 2, 1),
    (2, "sapphire", 3, 0, 0, 6, 0, 0),
    (2, "sapphire", 3, 0, 0, 5, 3, 0),
    (2, "emerald", 1, 2, 0, 0, 3, 2),
    (2, "emerald", 1, 2, 0, 0, 2, 2),
    (2, "emerald", 2, 0, 0, 0, 5, 0),
    (2, "emerald", 2, 1, 0, 0, 4, 2),
    (2, "emerald", 3, 0, 0, 0, 6, 0),
    (2, "emerald", 3, 0, 0, 0, 5, 3),
    (2, "ruby", 1, 2, 2, 0, 0, 3),
    (2, "ruby", 1, 2, 2, 0, 0, 2),
    (2, "ruby", 2, 0, 0, 0, 0, 5),
    (2, "ruby", 2, 2, 1, 0, 0, 4),
    (2, "ruby", 3, 0, 0, 0, 0, 6),
    (2, "ruby", 3, 3, 0, 0, 0, 5),
    (2, "onyx", 1, 3, 2, 2, 0, 0),
    (2, "onyx", 1, 2, 2, 2, 0, 0),
    (2, "onyx", 2, 5, 0, 0, 0, 0),
    (2, "onyx", 2, 4, 2, 1, 0, 0),
    (2, "onyx", 3, 6, 0, 0, 0, 0),
    (2, "onyx", 3, 5, 3, 0, 0, 0),
    # ---- Tier 3 (20 cards) ----
    (3, "diamond", 3, 0, 3, 3, 3, 5),
    (3, "diamond", 4, 0, 7, 0, 0, 0),
    (3, "diamond", 4, 0, 6, 3, 3, 0),
    (3, "diamond", 5, 0, 7, 3, 0, 0),
    (3, "sapphire", 3, 5, 0, 3, 3, 3),
    (3, "sapphire", 4, 0, 0, 7, 0, 0),
    (3, "sapphire", 4, 0, 0, 6, 3, 3),
    (3, "sapphire", 5, 0, 0, 7, 3, 0),
    (3, "emerald", 3, 3, 5, 0, 3, 3),
    (3, "emerald", 4, 0, 0, 0, 7, 0),
    (3, "emerald", 4, 3, 0, 0, 6, 3),
    (3, "emerald", 5, 0, 0, 0, 7, 3),
    (3, "ruby", 3, 3, 3, 5, 0, 3),
    (3, "ruby", 4, 0, 0, 0, 0, 7),
    (3, "ruby", 4, 3, 3, 0, 0, 6),
    (3, "ruby", 5, 3, 0, 0, 0, 7),
    (3, "onyx", 3, 3, 3, 3, 5, 0),
    (3, "onyx", 4, 7, 0, 0, 0, 0),
    (3, "onyx", 4, 6, 3, 3, 0, 0),
    (3, "onyx", 5, 7, 3, 0, 0, 0),
]

CARDS = []
for _i, _row in enumerate(CARD_ROWS):
    _tier, _bonus, _points, *_costs = _row
    CARDS.append(
        {
            "id": _i,
            "tier": _tier,
            "bonus": _bonus,
            "points": _points,
            "cost": {_c: _costs[_j] for _j, _c in enumerate(COLORS)},
        }
    )

CARD_BY_ID = {_c["id"]: _c for _c in CARDS}

# (name, diamond, sapphire, emerald, ruby, onyx)
NOBLE_ROWS = [
    ("The Ivory Archivist", 4, 4, 0, 0, 0),
    ("The Verdant Broker", 0, 4, 4, 0, 0),
    ("The Ember Cartographer", 0, 0, 4, 4, 0),
    ("The Night Auditor", 0, 0, 0, 4, 4),
    ("The Pale Magistrate", 4, 0, 0, 0, 4),
    ("The Cobalt Curator", 3, 3, 3, 0, 0),
    ("The Jade Envoy", 0, 3, 3, 3, 0),
    ("The Crimson Assessor", 0, 0, 3, 3, 3),
    ("The Obsidian Clerk", 3, 0, 0, 3, 3),
    ("The Alabaster Factor", 3, 3, 0, 0, 3),
]

NOBLES = []
for _i, _row in enumerate(NOBLE_ROWS):
    _name, *_req = _row
    NOBLES.append(
        {
            "id": _i,
            "name": _name,
            "points": 3,
            "requirement": {_c: _req[_j] for _j, _c in enumerate(COLORS)},
        }
    )

NOBLE_BY_ID = {_n["id"]: _n for _n in NOBLES}
