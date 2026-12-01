"""Minimum level resolution for items whose Wowhead Forever tooltip has no "Requires Level".

Many quest rewards, set pieces and BoP items in the Forever tooltip API (dataEnv=16) come
without the "Requires Level" line, which the build used to turn into reqLevel=1 — making the
site recommend e.g. Bloodseeker (Alterac Valley, ilvl 63) to a level 42 character.

reqLevel = max(obtain, equip), each resolved separately (first hit wins):
  equip:  a > a2 > a3 > d   obtain: b > c > none
  a   official "Requires Level" (<!--rlvl-->N, or the <!--i?id:min:max:N--> marker, which
      matched rlvl on 191/191 cached tooltips that have both)
  a2  official level of another piece of the same item set (mode of the siblings' levels)
  a3  RequiredLevel from the GearQuest Forever addon item facts (game DB; estimated=True)
  b   level of the rewarding quest: QUEST_MIN_LEVEL (manual, exact min level) first, else the
      quest "Level: N" of the Wowhead Forever search (pinFooterText, cached s_<quest>.json) minus
      QUEST_LEVEL_SLACK. That N is the QUEST level, not the minimum to accept it (the API does not
      expose the minimum; quest pages are 403) — Classic quests can usually be taken ~5 levels
      below their level, hence the slack. Same-named quests: the lowest level wins.
  c   minimum level of the instance / battleground named in the item source
  d   estimate from item level: clamp(ilvl - 5, 1, 60)
A note (shown on the site) explains both numbers when equip is estimated or obtain > equip.
"""
import glob, json, os, re
from collections import Counter

CACHE = os.path.join(os.path.dirname(__file__), "out", "cache")

ZOCKIFY = "zockify.com/forever/dungeons"
BLIZZ_NEW = "Blizzard (anúncio das novas dungeons do Forever; via icy-veins/warcrafttavern)"
# name (lowercase substring of the source zone) -> (min level, source)
INSTANCE_MIN_LEVEL = [
    ("ragefire chasm", 10, ZOCKIFY),
    ("deadmines", 10, ZOCKIFY),
    ("wailing caverns", 10, ZOCKIFY),
    ("hall of thanes", 13, BLIZZ_NEW),
    ("shadowfang keep", 14, ZOCKIFY),
    ("ruins of lordaeron", 15, BLIZZ_NEW),
    ("blackfathom deeps", 15, ZOCKIFY),
    ("stockade", 15, ZOCKIFY),
    ("gnomeregan", 19, ZOCKIFY),
    ("razorfen kraul", 20, ZOCKIFY),
    ("scarlet monastery", 20, ZOCKIFY),
    ("excavation site", 24, BLIZZ_NEW),
    ("city of dalaran", 28, BLIZZ_NEW),
    ("razorfen downs", 28, ZOCKIFY),
    ("uldaman", 30, ZOCKIFY),
    ("drowned city", 35, BLIZZ_NEW),
    ("zul'farrak", 35, ZOCKIFY),
    ("maraudon", 35, ZOCKIFY),
    ("sunken temple", 35, ZOCKIFY),
    ("atal'hakkar", 35, ZOCKIFY),
    ("krol'dok", 40, BLIZZ_NEW),
    ("blackrock depths", 40, ZOCKIFY),
    ("upper blackrock spire", 48, ZOCKIFY),
    ("blackrock spire", 44, ZOCKIFY),
    ("alcaz prison", 48, BLIZZ_NEW),
    ("dire maul", 52, ZOCKIFY),
    ("stratholme", 45, ZOCKIFY),
    ("scholomance", 45, ZOCKIFY),
    ("blackmaw hold", 55, ZOCKIFY + " (nível recomendado)"),
    ("shaper's terrace", 60, ZOCKIFY + " (nível recomendado)"),
    ("alterac valley", 51, "Blizzard (Alterac Valley: nível mínimo 51)"),
    ("molten core", 55, "Classic (Molten Core: attunement/nível recomendado 55+)"),
    ("onyxia", 55, "Classic (Onyxia's Lair: nível recomendado 55+)"),
    ("blackwing lair", 60, "Classic (Blackwing Lair: nível 60)"),
    ("zul'gurub", 55, "Classic (Zul'Gurub: nível recomendado 55+)"),
    ("ahn'qiraj", 60, "Classic (Ahn'Qiraj: nível 60)"),
    ("naxxramas", 60, "Classic (Naxxramas: nível 60)"),
    ("barrow deeps", 60, "Blizzard (raid do Forever, nível 60)"),
    ("hyjal summit", 60, "Blizzard (raid do Forever, nível 60)"),
    ("arathi basin", 20, "Blizzard (Arathi Basin: nível mínimo 20)"),
    ("warsong gulch", 10, "Blizzard (Warsong Gulch: nível mínimo 10)"),
]

# quest name (lowercase) -> (min level to accept the quest, source). Empty: quest pages are
# blocked for the collector (see module docstring).
QUEST_MIN_LEVEL: dict[str, tuple[int, str]] = {}
QUEST_LEVEL_SLACK = 5
SEARCH_REF = "Wowhead Forever search (quest Level: N)"


def _load_quest_levels():
    """quest name (lowercase) -> lowest quest level seen in cached Wowhead searches."""
    out = {}
    for f in glob.glob(os.path.join(CACHE, "s_*.json")):
        try:
            d = json.load(open(f))
        except Exception:
            continue
        for r in (d or {}).get("results", []) if isinstance(d, dict) else []:
            if r.get("type") != 5:
                continue
            m = re.match(r"Level: (\d+)", r.get("pinFooterText") or "")
            if m and int(m.group(1)) > 0:
                k = (r.get("name") or "").strip().lower()
                out[k] = min(out.get(k, 99), int(m.group(1)))
    return out


QUEST_LEVEL = _load_quest_levels()

_OFFICIAL = [re.compile(r"<!--rlvl-->(\d+)"), re.compile(r"<!--i\?\d+:\d+:\d+:(\d+)-->")]


def official_level(tooltip):
    for rx in _OFFICIAL:
        m = rx.search(tooltip)
        if m and int(m.group(1)) > 1:
            return int(m.group(1))
    return None


def _set_levels():
    by_set = {}
    for f in glob.glob(os.path.join(CACHE, "t_*.json")):
        t = (json.load(open(f)) or {}).get("tooltip") or ""
        s = re.search(r"item-set=(\d+)", t)
        lvl = official_level(t)
        if s and lvl:
            by_set.setdefault(int(s.group(1)), []).append(lvl)
    out = {}
    for k, v in by_set.items():
        c = Counter(v).most_common()
        top = c[0][1]
        out[k] = max(l for l, n in c if n == top)
    return out


SET_LEVEL = _set_levels()


def item_set(item_id):
    p = os.path.join(CACHE, f"t_{item_id}.json")
    if not os.path.exists(p):
        return None
    m = re.search(r"item-set=(\d+)", json.load(open(p)).get("tooltip") or "")
    return int(m.group(1)) if m else None


def equip_level(it):
    """Level to USE the item: (level, strategy, label, estimated). a > a2 > d."""
    if it.get("reqLevel"):
        return it["reqLevel"], "a", "oficial", False
    s = it.get("itemSet") or item_set(it["id"])
    if s in SET_LEVEL:
        return SET_LEVEL[s], "a2", "set", True
    if it.get("gqReqLevel") and it["gqReqLevel"] > 1:
        return it["gqReqLevel"], "a3", "GearQuest (DB do jogo)", True
    ilvl = it.get("ilvl")
    if ilvl:
        lvl = max(1, min(60, ilvl - 5))
        return lvl, "d", f"estimado pelo ilvl {ilvl}", lvl > 1
    return 1, "d", "sem dados", False


def _quest_levels(src):
    for q in re.split(r"\s*/\s*", src.get("detail") or ""):
        q = re.sub(r"\s*\((?:A|H)\)$", "", q).lower()
        if q in QUEST_MIN_LEVEL:
            lvl, ref = QUEST_MIN_LEVEL[q]
            yield lvl, "b", f"quest '{src['detail']}'", ref
        elif q in QUEST_LEVEL:
            ql = QUEST_LEVEL[q]
            yield max(1, ql - QUEST_LEVEL_SLACK), "b", f"quest '{src['detail']}' (nível {ql} − {QUEST_LEVEL_SLACK})", SEARCH_REF


def _instance_level(src):
    zone = (src.get("zone") or "").lower()
    if not zone:
        return None
    for name, lvl, ref in INSTANCE_MIN_LEVEL:
        if name in zone:
            return lvl, "c", src["zone"], ref
    return None


def obtain_level(sources):
    """Level to GET the item: (level, strategy, label, ref) or None. b > c per source; when
    several sources have a known level the lowest wins (easiest way to get the item)."""
    found = []
    for src in sources:
        q = list(_quest_levels(src)) if src.get("type") == "quest" else []
        if q:
            found.append(min(q))
            continue
        c = _instance_level(src)
        if c:
            found.append(c)
    return min(found, key=lambda x: x[0]) if found else None


def resolve(it, sources):
    """Return (reqLevel, strategy, note|None, detail). `sources` are the final ItemSource dicts.

    reqLevel = max(obtain, equip): the item can only be used once the character can both get it
    (quest / instance / BG minimum level) and equip it (Requires Level, or estimate).
    """
    e_lvl, e_strat, e_label, e_est = equip_level(it)
    ob = obtain_level(sources)
    o_lvl = ob[0] if ob else None
    req = max(e_lvl, o_lvl or 0)
    strat = f"equip:{e_strat}/obtain:{ob[1] if ob else '-'}"
    detail = {"equip": e_lvl, "equipVia": e_strat, "obtain": o_lvl,
              "obtainVia": (ob[1] + ":" + ob[2]) if ob else None, "obtainRef": ob[3] if ob else None}
    note = None
    if e_est or (o_lvl and o_lvl > e_lvl):
        if ob:
            note = f"Nível mínimo {req} = max(conseguir: {o_lvl} via {ob[2]}, equipar: {e_lvl} via {e_label})."
        else:
            note = f"Nível mínimo {req} = equipar: {e_lvl} via {e_label} (fonte sem nível mínimo conhecido)."
    return req, strat, note, detail
