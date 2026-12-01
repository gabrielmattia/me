"""Faction resolution for item sources (Alliance / Horde / None = both sides).

The site hides a source when its faction differs from the chosen one, so a None faction on a
one-sided quest (e.g. "The Web of Magic", Alliance only) leaks it into the Horde list.

Strategies, first hit wins per source (recorded in out/faction_report.json):
  a  official  — Wowhead Forever search (www.wowhead.com/forever/search/suggestions-template,
                 the same public endpoint the collector already uses; cached + rate-limited +
                 403 circuit breaker in collect.get). Quest results carry `side`
                 (1 Alliance, 2 Horde, 3 both) and a zone breadcrumb used to disambiguate
                 quests that share a name. side 3 = confirmed neutral.
  b  guide     — faction transcribed from the guide (seeds.py), "(A)" / "(H)" markers in the
                 guide's quest text, and side-locked reputations / battleground factions.
  c  zone      — heuristic: quest/vendor/reputation in a faction-only zone. Source confidence
                 is capped at medium and the item gets a note.
  d  override  — overrides.py, applied last (build.py).
A source naming quests of both sides ("X (A) / Y (H)", "Stormpike / Frostwolf") is split into
one source per side.
"""
import re

from collect import search

A, H = "Alliance", "Horde"
SIDE = {1: A, 2: H}

# Faction-only zones (vanilla starting zones + capitals). Contested zones stay None.
ZONE_FACTION = {
    "elwynn forest": A, "westfall": A, "dun morogh": A, "teldrassil": A, "darkshore": A,
    "loch modan": A, "redridge mountains": A, "duskwood": A, "stormwind city": A,
    "ironforge": A, "darnassus": A,
    "durotar": H, "mulgore": H, "tirisfal glades": H, "silverpine forest": H, "the barrens": H,
    "thunder bluff": H, "undercity": H, "orgrimmar": H,
}

# Side-locked reputations / battleground factions (substring of the source detail, lowercase).
REP_FACTION = [
    ("stormpike", A), ("silverwing", A), ("league of arathor", A), ("stormwind", A),
    ("ironforge", A), ("darnassus", A), ("gnomeregan exiles", A), ("wildhammer", A),
    ("frostwolf", H), ("warsong outriders", H), ("defilers", H), ("orgrimmar", H),
    ("thunder bluff", H), ("undercity", H), ("darkspear", H), ("revantusk", H),
]

QUEST_TYPES = {"quest"}
HEURISTIC_TYPES = {"quest", "vendor", "reputation"}


def _norm(s):
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def _zone(s):
    return re.sub(r"^the ", "", _norm(s))


def split_detail(detail):
    """'Rig Wars (H) / The Grand Betrayal (A)' -> [('Rig Wars', 'Horde'), ('The Grand Betrayal', 'Alliance')]."""
    parts = []
    for p in (detail or "").split(" / "):
        p = p.strip()
        m = re.search(r"\s*\((A|H)\)\s*$", p)
        side = None
        if m:
            side = A if m.group(1) == "A" else H
            p = p[: m.start()].strip()
        p = re.sub(r"\s*\((?:Dungeon Set \d|[^)]*rep[^)]*)\)\s*$", "", p).strip()
        if p:
            parts.append((p, side))
    return parts


def official_quest_side(name, zone=None):
    """Returns (faction, evidence) from Wowhead quest search, or (None, reason).

    faction is A/H, 'both' (side 3 / mixed sides = available to both) or None (unknown)."""
    r = search(name)
    if not r:
        return None, "search unavailable"
    hits = [x for x in r.get("results", []) if x.get("type") == 5 and _norm(x.get("name")) == _norm(name)]
    if not hits:
        return None, "quest not found"
    tag = ""
    if zone:
        z = _zone(zone)
        in_zone = [x for x in hits if any(_zone(b) == z for b in x.get("pinBreadcrumb") or [])]
        if in_zone:
            hits = in_zone
        else:
            crumbs = sorted({"/".join(x.get("pinBreadcrumb") or []) for x in hits})
            tag = f" (zone mismatch: wowhead {crumbs}, guide {zone})"
    sides = {x.get("side") for x in hits} - {None, 0}
    ids = ",".join(str(x["id"]) for x in hits[:4]) + tag
    if not sides:
        return None, f"quest {ids} without side (side=0)"
    if sides == {1}:
        return A, f"quest {ids} side=1"
    if sides == {2}:
        return H, f"quest {ids} side=2"
    # side 3, or same-named quests on both sides -> obtainable by both factions
    return "both", f"quest {ids} side={sorted(sides)}"


def rep_faction(detail):
    d = _norm(detail)
    hits = {f for k, f in REP_FACTION if k in d}
    return hits


def resolve(src):
    """Returns a list of (source_dict, strategy, evidence). May split one source into two."""
    typ, det, zone, fac = src["type"], src.get("detail"), src.get("zone"), src.get("faction")
    if fac:
        return [(src, "b", "guide faction")]

    # explicit two-sided details -> one source per side
    parts = split_detail(det) if typ in QUEST_TYPES else []
    if len(parts) > 1:
        out = []
        for name, side in parts:
            s = dict(src, detail=name)
            if side:
                out.append((dict(s, faction=side), "b", "guide (A)/(H) marker"))
                continue
            f, ev = official_quest_side(name, zone)
            if f in (A, H):
                out.append((dict(s, faction=f), "a", ev))
            elif f == "both":
                out.append((s, "a-neutral", ev))
            else:
                out.append((s, None, ev))
        return out

    reps = rep_faction(det) if typ in ("reputation", "vendor") or (zone or "").lower() == "alterac valley" else set()
    if typ == "reputation" and len(reps) == 2 and " / " in (det or ""):
        out = []
        for p in det.split(" / "):
            f = rep_faction(p)
            out.append((dict(src, detail=p.strip(), faction=next(iter(f)) if len(f) == 1 else None), "b", "side-locked reputation"))
        return out
    if len(reps) == 1:
        return [(dict(src, faction=next(iter(reps))), "b", "side-locked reputation")]

    ev = None
    if typ in QUEST_TYPES and parts:
        name, side = parts[0]
        if side:
            return [(dict(src, faction=side), "b", "guide (A)/(H) marker")]
        f, ev = official_quest_side(name, zone)
        if f in (A, H):
            return [(dict(src, faction=f), "a", ev)]
        if f == "both":
            return [(src, "a-neutral", ev)]

    if typ in HEURISTIC_TYPES and zone and _norm(zone) in ZONE_FACTION:
        f = ZONE_FACTION[_norm(zone)]
        s = dict(src, faction=f)
        if s.get("confidence") == "high":
            s["confidence"] = "medium"
        return [(s, "c", f"zone {zone}")]
    return [(src, None, ev or "no data")]
