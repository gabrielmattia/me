"""Build the multiclass item catalogue: src/data/items/<slot>.json + src/data/items/index.json.

Runs fully OFFLINE from out/cache (fill the cache with fetch_all.py first). Inputs:
  out/candidates.json          ids to consider (fetch_all.py)
  out/cache/t_<id>.json         Wowhead Forever tooltips (stats etc. — the source of truth)
  out/cache/s_<q>.json          Wowhead Forever searches (quest level/side, item summaries)
  data/gq_facts.json            GearQuest Forever item facts (source hints, classes) — gq_extract.py
  data/gq_quest_faction.json    GearQuest exclusive quest rewards (item id -> faction)
  data/gq_random_suffixes.json  random-enchant suffixes per item (GearQuest)
  data/guides_wfbis.json        wowforeverbislist.com pre-raid BiS per spec — guides_extract.py
  data/class-specs.json         armor/weapon proficiencies per class (usableBy)
  data/legacy_rogue_items.ts    legacy rogue catalogue snapshot from build.py (hand-curated sources are reused)
Usage: python3 build_multiclass.py [dest_dir=../../src/components/wow-rogue-bis/data/items]
"""
import json, os, re, sys
from collections import Counter, defaultdict

os.environ["WOWHEAD_OFFLINE"] = "1"  # build never touches the network
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import net  # noqa: E402
net.OFFLINE = True
import tooltip  # noqa: E402
import levels  # noqa: E402
import faction  # noqa: E402
from overrides import FACTION_OVERRIDES  # noqa: E402

OUT = os.path.join(HERE, "out")
DATA = os.path.join(HERE, "data")
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DEST = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, "src", "components", "wow-rogue-bis", "data", "items")
FETCHED_AT = "2026-11-17"
GQ_URL = "https://www.curseforge.com/wow/addons/gearquest-forever"
WH = "https://www.wowhead.com/forever"

REFS = {
    "gearquest": GQ_URL,
    "wfbis": "https://wowforeverbislist.com/preraid/",
    "search": WH, "discover": WH, "tooltip": WH,
    "timesaver": "https://timesaver.gg/tools/wow-forever/leveling-gear/rogue/subtlety",
    "wowgg": "https://wow.gg/guides/wow-forever-subtlety-rogue",
    "mythicsim": "https://mythicsim.com/wow-forever/bis/subtlety-rogue",
    "wowtbc": "https://wowtbc.gg/warcraftforever/bis-list/subtlety-rogue/",
    "wfbis-rogue": "https://wowforeverbislist.com/preraid/rogue/",
    "wowgg-forever": "https://wow.gg/guides/",
}
DUNGEONS = [
    "Hall of Thanes", "Ruins of Lordaeron", "City of Dalaran", "Krol'dok", "Alcaz Prison", "Drowned City",
    "Excavation Site", "Blackmaw Hold", "Shaper's Terrace", "Wailing Caverns", "Deadmines", "Shadowfang Keep",
    "Blackfathom Deeps", "Stockade", "Gnomeregan", "Razorfen Kraul", "Scarlet Monastery", "Razorfen Downs",
    "Uldaman", "Zul'Farrak", "Maraudon", "Sunken Temple", "Atal'Hakkar", "Temple of Atal", "Blackrock Depths",
    "Blackrock Spire", "Dire Maul", "Scholomance", "Stratholme", "Ragefire Chasm",
]
RAIDS = ["Molten Core", "Blackwing Lair", "Onyxia", "Zul'Gurub", "Ahn'Qiraj", "Naxxramas", "Barrow Deeps",
         "Hyjal Summit"]
GQ_TYPE = {"quest_reward": "quest", "vendor": "vendor", "profession": "craft", "boss_drop": "drop",
           "rare_npc": "drop", "world_drop": "world-drop", "raid_trash": "raid", "object_drop": "drop",
           "container": "drop", "fishing": "drop", "unsourced": "unknown"}
CONF_RANK = {"high": 2, "medium": 1, "low": 0}
ARMOR_RANK = {"cloth": 1, "leather": 2, "mail": 3, "plate": 4}
WEAPON_KEY = {"axe1h": "1h-axe", "axe2h": "2h-axe", "mace1h": "1h-mace", "mace2h": "2h-mace",
              "sword1h": "1h-sword", "sword2h": "2h-sword", "polearm": "polearm", "staff": "staff",
              "dagger": "dagger", "fist": "fist", "bow": "bow", "crossbow": "crossbow", "gun": "gun",
              "thrown": "thrown", "wand": "wand", "spear": "polearm"}
RELIC_CLASS = {"libram": "paladin", "idol": "druid", "totem": "shaman"}
SLOT_ORDER = ["head", "neck", "shoulder", "back", "chest", "wrist", "hands", "waist", "legs", "feet",
              "finger", "trinket", "one-hand", "main-hand", "off-hand", "two-hand", "shield", "held",
              "ranged", "wand", "thrown", "relic"]


def load(p, default=None):
    p = os.path.join(DATA, p) if not os.path.isabs(p) else p
    return json.load(open(p)) if os.path.exists(p) else default


GQ = load("gq_facts.json", {"items": {}})["items"]
GQ_QF = {int(k): v for k, v in (load("gq_quest_faction.json", {}) or {}).items()}
GQ_RND = load("gq_random_suffixes.json", {}) or {}
GUIDES = (load("guides_wfbis.json", []) or []) + (load("guides_wowgg.json", []) or [])
PROFESSIONS = ["Leatherworking", "Blacksmithing", "Tailoring", "Engineering", "Enchanting", "Alchemy",
               "Jewelcrafting", "Armorsmithing", "Weaponsmithing", "Gnomish Engineering", "Goblin Engineering"]
SPECS = load("class-specs.json")


# ---------- class usability ----------
def class_profs():
    out = {}
    for c in SPECS["classes"]:
        w = set()
        for s in c["weapons"]:
            k = re.sub(r"\(.*?\)", "", s).strip().split(" ")[0]
            w.add(k)
        a = c["armor"]
        out[c["id"]] = {"armorMax": ARMOR_RANK[a.get("upgradeTo") or a["base"]], "weapons": w,
                        "shield": bool(c.get("shield")), "armorUpgradeAt": a.get("upgradeAt")}
    return out


PROFS = class_profs()


def usable_by(it):
    res = []
    for cid, p in PROFS.items():
        ok = True
        if it["slot"] == "relic":
            ok = RELIC_CLASS.get(it.get("relicType")) == cid
        elif it["slot"] == "shield":
            ok = p["shield"]
        elif it.get("weaponType") and it["weaponType"] != "misc" and it["slot"] not in ("held",):
            ok = WEAPON_KEY.get(it["weaponType"]) in p["weapons"]
        elif it.get("armorType"):
            ok = ARMOR_RANK[it["armorType"]] <= p["armorMax"]
        if ok and it.get("classes"):
            ok = cid in it["classes"]
        if ok:
            res.append(cid)
    return res


# ---------- sources ----------
def zone_kind(zone):
    z = (zone or "").lower()
    if any(r.lower() in z for r in RAIDS):
        return "raid"
    if any(d.lower() in z for d in DUNGEONS):
        return "dungeon"
    return None


def gq_source(f):
    st = f.get("sourceType")
    typ = GQ_TYPE.get(st, "unknown")
    zone = f.get("zone")
    if typ == "drop" and zone_kind(zone):
        typ = zone_kind(zone)
    if st == "raid_trash":
        typ = "raid"
    detail = {"quest": f.get("questName"), "vendor": f.get("npc"), "craft": f.get("profession")}.get(typ)
    if detail is None and typ in ("drop", "dungeon", "raid"):
        detail = f.get("npc")
        if st == "rare_npc" and detail:
            detail += " (rare)"
        elif st == "fishing":
            detail = "Fishing"
    if typ == "world-drop":
        m = re.search(r"around level (\d+-\d+)", f.get("instructions") or "")
        detail = f"World drop (nível {m.group(1)})" if m else "World drop"
        if f.get("npc"):
            detail = f.get("npc")
            typ = "dungeon" if zone_kind(zone) == "dungeon" else "drop"
    if f.get("reqRep"):
        typ = "reputation" if typ in ("vendor", "unknown") else typ
    s = {"type": typ, "detail": detail, "zone": zone, "faction": None, "ref": "gearquest",
         "refUrl": GQ_URL, "confidence": "medium", "howTo": f.get("instructions")}
    if f.get("reqRep"):
        s["repReq"] = f["reqRep"] if isinstance(f["reqRep"], str) else str(f["reqRep"])
    return s


def wowgg_source(r):
    """wow.gg source cell: '**Dungeon Set 2**, Quest [X]' / '[Boss](npc), **Stratholme**' / '**Leatherworking**'."""
    src, bold = r.get("source") or "", r.get("sourceBold") or []
    zone = next((b for b in bold if zone_kind(b)), None)
    if r.get("sourceQuest"):
        return {"type": "quest", "detail": r["sourceQuest"], "zone": zone}
    prof = next((p for p in PROFESSIONS if p.lower() in src.lower()), None)
    if prof:
        return {"type": "craft", "detail": prof, "zone": None}
    if re.search(r"\bvendor\b|sold by|purchase", src, re.I):
        return {"type": "reputation" if re.search(r"rep|honored|revered|exalted", src, re.I) else "vendor",
                "detail": r.get("sourceNpc") or src, "zone": zone}
    if re.search(r"Dungeon Set 2", src):
        return {"type": "quest", "detail": "Dungeon Set 2 upgrade", "zone": None}
    if r.get("sourceNpc") or zone:
        return {"type": zone_kind(zone) or "drop", "detail": r.get("sourceNpc"), "zone": zone}
    return {"type": "unknown", "detail": src or None, "zone": None}


def guide_source(r):
    """'Drop: Boss (Zone)' / 'Quest: Name (Zone)' / 'Vendor: NPC (Zone)' / 'Crafted (Tailoring)' / 'Drop (Dire Maul)'."""
    src = r.get("source") or ""
    m = re.match(r"^(Drop|Quest|Vendor|Crafted|Reputation|PvP|Raid|World Drop)(?::\s*(.*?))?(?:\s*\(([^()]*(?:\([^()]*\))?[^()]*)\))?$", src)
    if not m:
        return {"type": "unknown", "detail": src or None, "zone": None}
    kind, det, par = m.group(1), m.group(2), m.group(3)
    typ = {"Drop": "drop", "Quest": "quest", "Vendor": "vendor", "Crafted": "craft", "Reputation": "reputation",
           "PvP": "pvp", "Raid": "raid", "World Drop": "world-drop"}[kind]
    zone = None
    if typ == "craft":
        det = par or det
    else:
        zone = par
    if typ == "drop" and zone_kind(zone):
        typ = zone_kind(zone)
    return {"type": typ, "detail": det.strip() if det else None, "zone": zone}


def legacy_items():
    # snapshot of the old rogue catalogue (python3 build.py data/legacy_rogue_items.ts); the
    # src/data/items.ts it used to live in was removed when the frontend migrated to items/*.json
    p = next((x for x in (os.path.join(HERE, "data", "legacy_rogue_items.ts"), os.path.join(ROOT, "src", "data", "items.ts"))
              if os.path.exists(x)), None)
    if not p:
        return {}
    t = open(p).read()
    arr = json.loads(t[t.index("export const ITEMS: Array<Item> = ") + len("export const ITEMS: Array<Item> = "):].strip())
    return {o["id"]: o for o in arr}


LEGACY = legacy_items()


def search_pins():
    """item id -> pinDescription from any cached search."""
    pins = {}
    import glob
    for f in glob.glob(os.path.join(OUT, "cache", "s_*.json")):
        try:
            d = json.load(open(f))
        except Exception:
            continue
        if not isinstance(d, dict):
            continue
        for r in d.get("results", []):
            if r.get("type") == 3 and r.get("pinDescription"):
                pins[r["id"]] = r["pinDescription"]
    return pins


PINS = search_pins()


def pin_types(desc):
    d = (desc or "").lower()
    s = set()
    if "crafted" in d: s.add("craft")
    if "quest reward" in d or "rewarded" in d: s.add("quest")
    if "sold by" in d or "purchased" in d: s.add("vendor")
    if "looted" in d or "drop" in d: s.update({"drop", "dungeon", "raid", "world-drop"})
    return s


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


FAMILY = {"dungeon": "drop", "raid": "drop", "drop": "drop"}
TYPE_RANK = {"raid": 2, "dungeon": 2, "drop": 1}


def merge_sources(srcs):
    """Dedupe sources from different refs into one when they describe the same thing:
    same family (drop/dungeon/raid are one family), same detail (or one has none), compatible
    zone (equal or one missing; ignored for craft/world-drop) and compatible faction (equal, or
    one side-less). Merged sources become confidence high and list the other refs in alsoRefs;
    missing detail/zone/howTo/questLevel are filled and drop -> dungeon/raid is upgraded."""
    def rich(s):
        return (bool(s.get("detail")), bool(s.get("zone")), bool(s.get("faction")), CONF_RANK[s["confidence"]])

    def compat(a, b):
        if FAMILY.get(a["type"], a["type"]) != FAMILY.get(b["type"], b["type"]):
            return False
        da, db = norm(a.get("detail")), norm(b.get("detail"))
        if da and db and da != db and not (da in db or db in da):
            return False
        if a["type"] not in ("craft", "world-drop"):
            za, zb = norm(a.get("zone")).removeprefix("the "), norm(b.get("zone")).removeprefix("the ")
            if za and zb and za != zb:
                return False
        fa, fb = a.get("faction"), b.get("faction")
        return not (fa and fb and fa != fb)

    def absorb(k, e):
        if k["ref"] != e["ref"]:
            k["confidence"] = "high"
            also = k.setdefault("alsoRefs", [])
            for r in [e["ref"]] + e.get("alsoRefs", []):
                if r != k["ref"] and r not in also:
                    also.append(r)
        elif CONF_RANK[e["confidence"]] > CONF_RANK[k["confidence"]]:
            k["confidence"] = e["confidence"]
        for f in ("detail", "zone", "howTo", "questLevel", "repReq", "faction"):
            if not k.get(f) and e.get(f):
                k[f] = e[f]
        if TYPE_RANK.get(e["type"], 0) > TYPE_RANK.get(k["type"], 0):
            k["type"] = e["type"]

    kept = []
    for e in sorted((dict(s) for s in srcs), key=rich, reverse=True):
        matches = [k for k in kept if compat(k, e)]
        if not matches:
            kept.append(e)
            continue
        if e.get("faction"):
            matches = [k for k in matches if k.get("faction") == e["faction"]] or matches[:1]
        else:
            matches = [k for k in matches if k.get("faction")] or matches[:1]
        for k in matches:
            absorb(k, e)
    return kept


# ---------- build ----------
def compact(o, top=True):
    """Drop null / empty / false fields recursively (SCHEMA.md: absent == null/empty/false).
    `unique` is always kept at top level for compatibility with the legacy Item type."""
    if isinstance(o, dict):
        r = {}
        for k, v in o.items():
            v = compact(v, False)
            if v in (None, [], {}, "") or v is False:
                if not (top and k in ("unique", "stats", "sources")):
                    continue
            r[k] = v
        return r
    if isinstance(o, list):
        return [compact(x, False) for x in o]
    return o


def main():
    cand = json.load(open(os.path.join(OUT, "candidates.json")))
    ids = sorted(int(i) for i in cand)
    guide_by_id = defaultdict(list)
    names_to_id = {}
    for k, f in GQ.items():
        names_to_id.setdefault(f["name"].lower(), int(k))
    for r in GUIDES:
        iid = r.get("id")
        if not iid:
            iid = names_to_id.get(r["name"].lower())
            if not iid:
                d = net.cached(net.search_key(r["name"]))
                hits = [h for h in (d or {}).get("results", []) if h.get("type") == 3 and h["name"].lower() == r["name"].lower()]
                iid = hits[0]["id"] if hits else None
        if iid:
            guide_by_id[int(iid)].append(r)
            if int(iid) not in cand:
                ids.append(int(iid))
    ids = sorted(set(ids))

    stats = Counter()
    level_rows, faction_rows = defaultdict(list), []
    items, unsourced = [], []
    for i in ids:
        d = net.cached(f"t_{i}")
        if not d or "tooltip" not in d:
            stats["no-tooltip"] += 1
            continue
        it = tooltip.parse(i, d)
        if it["slot"] not in tooltip.EQUIPPABLE:
            stats["not-equippable"] += 1
            continue
        if (it["quality"] or 0) < 1:
            stats["poor-quality"] += 1
            continue
        if ("Conjured Item" in d["tooltip"] or (it["itemClass"] == "armor" and it["itemSubclass"] == 5)
                or (it["slot"] in ("one-hand", "main-hand", "off-hand", "two-hand", "ranged", "wand", "thrown") and not it.get("dps"))):
            stats["toy-or-cosmetic"] += 1  # conjured toys, cosmetic armor, weapons without damage
            continue
        if it.get("weaponType") == "fishingPole" or re.match(r"^(Monster - |Tim's Test|Test |\[PH\]|zz)", it["name"] or ""):
            stats["test-or-tool"] += 1  # fishing poles, NPC-only "Monster -" models, dev test items
            continue
        if it["slot"] == "back":
            it["armorType"] = None  # cloaks are cloth-typed but wearable by everyone
        gq = GQ.get(str(i), {})
        it["gqReqLevel"] = gq.get("reqLevel")
        srcs = []
        leg = LEGACY.get(i)
        if leg:
            for s in leg["sources"]:
                srcs.append(dict(s))
        if gq:
            srcs.append(gq_source(gq))
        for r in guide_by_id.get(i, []):
            if r["rank"] != "bis" and not r.get("source"):
                continue  # wow.gg alternatives carry no source text
            g = wowgg_source(r) if r.get("guide") == "wowgg" else guide_source(r)
            if g["type"] == "unknown" and srcs:
                continue
            srcs.append({**g, "faction": None, "ref": r.get("guide", "wfbis"), "refUrl": r["ref"], "confidence": "medium"})
        if not srcs:
            srcs.append({"type": "drop" if it["droppedBy"] else "unknown", "detail": it["droppedBy"], "zone": None,
                         "faction": None, "ref": "tooltip", "refUrl": f"{WH}/item={i}", "confidence": "low"})
        if it["reqRep"] and not any(s["type"] == "reputation" for s in srcs):
            srcs.append({"type": "reputation", "detail": f'{it["reqRep"]["faction"]} - {it["reqRep"]["standing"]}', "zone": None,
                         "faction": None, "ref": "tooltip", "refUrl": f"{WH}/item={i}", "confidence": "high"})
        # cross-check with Wowhead (tooltip droppedBy / search summary)
        pin = PINS.get(i) or (leg or {}).get("wowheadSummary")
        pts = pin_types(pin)
        for s in srcs:
            if s["ref"] == "gearquest":
                if s["type"] in ("drop", "dungeon", "raid") and it["droppedBy"] and s["detail"] and norm(s["detail"].replace(" (rare)", "")) in norm(it["droppedBy"]):
                    s["confidence"] = "high"
                elif s["type"] in pts:
                    s["confidence"] = "high"
            if s["type"] == "quest":
                for q in re.split(r"\s*/\s*", s.get("detail") or ""):
                    ql = levels.QUEST_LEVEL.get(re.sub(r"\s*\((?:A|H)\)$", "", q).lower())
                    if ql:
                        s["questLevel"] = ql
                        break
        # faction: guide/legacy (b) > GearQuest exclusive quest (gq) > Wowhead quest side (a) > zone (c); overrides (d)
        resolved = []
        for s in srcs:
            if not s.get("faction") and s["type"] == "quest" and i in GQ_QF and s["ref"] == "gearquest":
                resolved.append([dict(s, faction=GQ_QF[i]), "gq", "GearQuest questFaction"])
                continue
            for fs, strat, ev in faction.resolve(s):
                resolved.append([fs, strat, ev])
        for rule in FACTION_OVERRIDES.get(i, []):
            for r in resolved:
                if rule["match"] is None or rule["match"].lower() in (r[0]["detail"] or "").lower():
                    r[0] = dict(r[0], faction=rule["faction"])
                    r[1], r[2] = "d", rule["why"]
        notes = list((leg or {}).get("notes", []))
        notes = [n for n in notes if not n.startswith("Nível mínimo")]
        srcs = []
        for fs, strat, ev in resolved:
            srcs.append(fs)
            faction_rows.append({"id": i, "type": fs["type"], "detail": fs["detail"], "zone": fs["zone"],
                                 "faction": fs["faction"], "strategy": strat, "evidence": ev})
            if strat == "c":
                n = f"Facção da fonte ({fs['faction']}) estimada pela zona {fs['zone']}; confirme no jogo."
                if n not in notes:
                    notes.append(n)
        srcs = merge_sources(srcs)
        if all(s["type"] == "unknown" for s in srcs):  # e.g. GearQuest "unsourced": fall back to Wowhead
            z = next((s.get("zone") for s in srcs if s.get("zone")), None)
            if it["droppedBy"]:
                srcs = [{"type": zone_kind(z) or "drop", "detail": it["droppedBy"], "zone": z, "faction": None,
                         "ref": "tooltip", "refUrl": f"{WH}/item={i}", "confidence": "medium"}]
            else:
                pt = [t for t in ("craft", "quest", "vendor") if t in pts] or (["drop"] if "drop" in pts else [])
                if pt:
                    srcs = [{"type": pt[0], "detail": None, "zone": z, "faction": None, "ref": "search",
                             "confidence": "low"}]
        elif any(s["type"] == "unknown" for s in srcs):
            srcs = [s for s in srcs if s["type"] != "unknown"]
        if any(s["type"] == "raid" for s in srcs) and not any(s["type"] != "raid" for s in srcs):
            n = "Item de raid. No Forever só Barrow Deeps/Hyjal Summit/Onyxia estão previstas; pode não estar disponível."
            if n not in notes:
                notes.append(n)
        req, strat, req_note, req_detail = levels.resolve(it, srcs)
        if req > 60:
            stats["above-60"] += 1
            continue
        level_rows[strat].append({"id": i, "name": it["name"], "ilvl": it["ilvl"], "reqLevel": req, **req_detail})
        if req_note:
            notes.append(req_note)
        best = max(srcs, key=lambda s: CONF_RANK[s["confidence"]])
        bis = sorted({(r["class"], r["spec"], r["rank"], r.get("guide", "wfbis")) for r in guide_by_id.get(i, [])})
        bis = [{"class": c, "spec": sp, "rank": rk, "guide": g} for c, sp, rk, g in bis]
        for s in srcs:  # default ref URLs live in index.json "refs"
            if s.get("refUrl") == REFS.get(s["ref"]):
                s.pop("refUrl")
        guides = sorted({s["ref"] for s in srcs} | {b["guide"] for b in bis})
        o = {
            "id": i, "name": it["name"], "quality": it["quality"] or 1, "icon": it["icon"],
            "ilvl": it["ilvl"], "reqLevel": req,
            "levelInfo": {**req_detail, "official": it["reqLevel"]},
            "slot": it["slot"], "twoHanded": it["twoHanded"] or None,
            "subclass": it["subclass"], "armorType": it["armorType"], "weaponType": it["weaponType"],
            "relicType": it["relicType"], "classes": it["classes"], "usableBy": usable_by(it),
            "armor": it["armor"], "stats": it["stats"],
            "dmgMin": it.get("dmgMin"), "dmgMax": it.get("dmgMax"), "speed": it.get("speed"), "dps": it.get("dps"),
            "dmgBonus": it.get("dmgBonus"),
            "effects": it["effects"], "setBonuses": it["setBonuses"],
            "itemSet": it["itemSet"], "setName": it["setName"], "setItems": it["setItems"],
            "randomEnchant": it["randomEnchant"] or None,
            "randomSuffixes": GQ_RND.get(str(i)) if it["randomEnchant"] else None,
            "droppedBy": it["droppedBy"], "dropChance": it["dropChance"],
            "bind": it["bind"], "unique": it["unique"], "reqRep": it["reqRep"], "reqSkill": it["reqSkill"],
            "sources": srcs, "guides": guides, "bis": bis,
            "gqClasses": gq.get("gqClasses"),
            "foreverNew": i > 200000 or None,
            "wowheadSummary": re.sub(r"<[^>]+>", "", pin) if pin else None,
            "confidence": best["confidence"], "notes": notes,
            "wowhead": f"{WH}/item={i}",
        }
        items.append(o)
        stats["kept"] += 1
        if all(s["type"] == "unknown" for s in srcs):
            unsourced.append(it["name"])

    # ---------- write ----------
    os.makedirs(DEST, exist_ok=True)
    by_slot = defaultdict(list)
    for o in items:
        by_slot[o["slot"]].append(o)
    files, sizes = {}, {}
    for slot in SLOT_ORDER:
        arr = sorted(by_slot.get(slot, []), key=lambda o: (o["reqLevel"], -(o["ilvl"] or 0), o["name"]))
        if not arr:
            continue
        txt = json.dumps([compact(o) for o in arr], ensure_ascii=False, separators=(",", ":"))
        fn = f"{slot}.json"
        open(os.path.join(DEST, fn), "w").write(txt)
        files[slot] = fn
        sizes[slot] = len(txt.encode())
    index = {
        "schemaVersion": 2, "fetchedAt": FETCHED_AT, "generatedBy": "scripts/collector/build_multiclass.py",
        "count": len(items), "files": files, "counts": {s: len(by_slot[s]) for s in files},
        "bytes": sizes,
        "slotOrder": [s for s in SLOT_ORDER if s in files],
        "equipSlotsBySlot": {s: tooltip.EQUIP_SLOTS[s] for s in SLOT_ORDER},
        "refs": REFS,
        "wowheadItemUrl": WH + "/item={id}",
        "bisPages": {f'{r.get("guide", "wfbis")}:{r["class"]}:{r["spec"]}': r["ref"] for r in GUIDES},
    }
    json.dump(index, open(os.path.join(DEST, "index.json"), "w"), indent=1)
    json.dump(sorted(set(unsourced)), open(os.path.join(OUT, "unsourced_names.json"), "w"), indent=0)
    json.dump(level_rows, open(os.path.join(OUT, "req_level_report_multiclass.json"), "w"), indent=0, ensure_ascii=False)
    json.dump(faction_rows, open(os.path.join(OUT, "faction_report_multiclass.json"), "w"), indent=0, ensure_ascii=False)
    print("build", dict(stats), "total bytes", sum(sizes.values()))
    print("reqLevel strategy", {k: len(v) for k, v in sorted(level_rows.items())})
    fc = Counter((r["strategy"], r["faction"]) for r in faction_rows)
    print("faction strategy", {f"{k[0]}/{k[1]}": v for k, v in sorted(fc.items(), key=lambda x: (str(x[0][0]), str(x[0][1])))})


if __name__ == "__main__":
    main()
