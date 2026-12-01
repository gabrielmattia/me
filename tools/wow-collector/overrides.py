"""Manual faction overrides, applied last by build.py (strategy "d").

item id -> list of rules. A rule applies to every source of the item whose detail contains
`match` (case-insensitive); `match: None` applies to all sources. `faction` is "Alliance",
"Horde" or None (explicitly both sides). `why` documents the evidence.
"""
FACTION_OVERRIDES = {
    279879: [  # Rune-Etched Epaulets
        {"match": "The Web of Magic", "faction": "Alliance",
         "why": "Confirmado pelo usuário; Wowhead Forever quest 95798 side=1"},
    ],
}
