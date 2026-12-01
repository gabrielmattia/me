import json, os, re, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
from collect import search, pin_source
import levels
import faction
from overrides import FACTION_OVERRIDES

OUT = os.path.join(os.path.dirname(__file__), "out")
DEST = sys.argv[1]

REFS = {
    "timesaver": "https://timesaver.gg/tools/wow-forever/leveling-gear/rogue/subtlety",
    "wowgg": "https://wow.gg/guides/wow-forever-subtlety-rogue",
    "mythicsim": "https://mythicsim.com/wow-forever/bis/subtlety-rogue",
    "wowtbc": "https://wowtbc.gg/warcraftforever/bis-list/subtlety-rogue/",
    "wfbis": "https://wowforeverbislist.com/preraid/rogue/",
    "skycoach": "https://skycoach.gg/blog/wow-forever/articles/forever-pre-raid-bis-gear-guide",
    "search": "https://www.wowhead.com/forever",
    "discover": "https://www.wowhead.com/forever",
}
DUNGEONS = [
    "Hall of Thanes", "Ruins of Lordaeron", "City of Dalaran", "Krol'dok", "Alcaz Prison", "Drowned City",
    "Wailing Caverns", "Deadmines", "Shadowfang Keep", "Blackfathom Deeps", "Stockade", "Gnomeregan",
    "Razorfen Kraul", "Scarlet Monastery", "Razorfen Downs", "Uldaman", "Zul'Farrak", "Maraudon",
    "Sunken Temple", "Atal'Hakkar", "Blackrock Depths", "Blackrock Spire", "Dire Maul", "Scholomance",
    "Stratholme", "Ragefire Chasm",
]

ARMOR_OK = {None, "Leather", "Cloth", "Miscellaneous"}
WEAP_OK = {"Axe", "Dagger", "Sword", "Mace", "Fist Weapon", "Bow", "Gun", "Crossbow", "Thrown"}
SLOT_OK = {"head", "neck", "shoulder", "back", "chest", "wrist", "hands", "waist", "legs", "feet",
           "finger", "trinket", "one-hand", "main-hand", "off-hand", "ranged"}
PHYS = {"agi", "str", "hit", "crit", "ap", "exppct", "haste", "skill_dagger", "skill_sword",
        "skill_mace", "skill_fist", "skill_ranged", "rap"}

raw = json.load(open(os.path.join(OUT, "raw_items.json")))
# fix Off Hand items whose slot was not parsed
for it in raw:
    if it["slot"] is None and it.get("dmgMin"):
        t = json.load(open(os.path.join(OUT, "cache", f"t_{it['id']}.json")))["tooltip"]
        for k, v in [("Off Hand", "off-hand"), ("Main Hand", "main-hand"), ("One-Hand", "one-hand"), ("Ranged", "ranged"), ("Thrown", "ranged")]:
            if k in t:
                it["slot"] = v
                m = re.search(r"<span class=\"q1\">([^<]+)</span>", t)
                it["subclass"] = m.group(1) if m else it["subclass"]
                break


def usable(it):
    if it["slot"] not in SLOT_OK:
        return False
    if it.get("dmgMin") or it["slot"] in ("one-hand", "main-hand", "off-hand", "ranged"):
        if it["subclass"] not in WEAP_OK:
            return False
    elif it["subclass"] not in ARMOR_OK:
        return False
    if it["classes"] and not any("Rogue" in c for c in it["classes"]):
        return False
    seeded = any(s["ref"] not in ("discover",) for s in it["sources"])
    has_phys = any(k in it["stats"] for k in PHYS) or it.get("dps")
    if it["subclass"] == "Cloth" and not has_phys:
        return False
    if not seeded and not has_phys:
        return False
    return True


items = [it for it in raw if usable(it)]

# pins for items that lack them (to cross-check source type)
need = [it for it in items if not it.get("pin")]
def pin_for(it):
    r = search(it["name"])
    if not r:
        return None
    for h in r["results"]:
        if h["type"] == 3 and h["id"] == it["id"]:
            return h.get("pinDescription")
    return None
with ThreadPoolExecutor(8) as ex:
    for it, p in zip(need, ex.map(pin_for, need)):
        it["pin"] = p

ALLI = ["Grand Marshal", "Field Marshal", "Marshal's", "Commander's", "Lieutenant Commander", "Knight-Champion", "Knight-Captain", "Knight-Lieutenant", "Sergeant Major", "Master Sergeant", "Corporal", "Private's"]
HORDE = ["High Warlord", "Warlord's", "General's", "Lieutenant General", "Champion's", "Centurion", "Legionnaire", "Blood Guard", "Stone Guard", "First Sergeant", "Senior Sergeant", "Grunt's", "Scout's"]
def pvp_faction(name):
    for a in ALLI:
        if name.startswith(a) or name.startswith("Premier " + a) : return "Alliance"
    for h in HORDE:
        if name.startswith(h) or name.startswith("Premier " + h): return "Horde"
    if name.startswith("Sergeant's"): return "both"
    return None

RAID_BOSSES = ["Nefarian", "Ragnaros", "Onyxia", "Hakkar", "C'Thun", "Kel'Thuzad", "Vaelastrasz", "Broodlord", "Firemaw",
    "Ebonroc", "Flamegor", "Chromaggus", "Razorgore", "Majordomo", "Golemagg", "Garr", "Lucifron", "Magmadar", "Gehennas",
    "Baron Geddon", "Shazzrah", "Sulfuron", "Jin'do", "Bloodlord Mandokir", "High Priest", "Gahz'ranka", "Ossirian", "Viscidus",
    "Huhuran", "Twin Emperors", "Ouro", "Sartura", "Fankriss", "Patchwerk", "Loatheb", "Azuregos", "Kazzak", "Ysondre",
    "Lethon", "Emeriss", "Taerar"]
from collections import defaultdict
LEVEL_STATS = defaultdict(list)
FACTION_STATS = []
out = []
for it in items:
    guided = any(s["ref"] not in ("discover", "search") for s in it["sources"])
    db = it.get("droppedBy") or ""
    if not guided and (any(b in db for b in RAID_BOSSES) or (it.get("ilvl") or 0) >= 66):
        it["sources"] = [{"type": "raid", "detail": ("Raid boss: " + db) if db else "Item de nível de raid", "zone": None,
                          "faction": None, "ref": "discover"}]
        it.setdefault("_notes", []).append("Item de raid (iLvl %s). No Forever só Barrow Deeps/Hyjal Summit/Onyxia estão previstas (09/12/2026); pode não estar disponível." % it.get("ilvl"))
    pf = pvp_faction(it["name"])
    if pf:
        it["_notes"] = ["Recompensa de rank PvP alto (Honor system de 14 ranks)."]
        it["sources"] = [{"type": "pvp", "detail": "Honor system — vendor de rank PvP", "zone": None,
                          "faction": None if pf == "both" else pf, "ref": "search"}]
    pin = it.get("pin") or ""
    pin_types = pin_source(pin)
    srcs = []
    guide_refs = sorted({s["ref"] for s in it["sources"] if s["ref"] not in ("discover", "search")})
    notes = list(it.get("_notes", []))
    for s in it["sources"]:
        if s["ref"] == "discover" and guide_refs:
            continue
        typ, det, zone = s["type"], s["detail"], s["zone"]
        conf = "medium" if s["ref"] not in ("discover",) else "low"
        if typ == "pvp":
            conf = "medium"
        if typ == "raid":
            conf = "low"
        if typ is None:
            if it["droppedBy"]:
                typ, det = "drop", it["droppedBy"]
            elif pin_types:
                typ = pin_types[0]
                det = None
            else:
                typ = "unknown"
            conf = "low"
        if typ == "drop" and zone and any(d.lower() in zone.lower() for d in DUNGEONS):
            typ = "dungeon"
        # cross-validation against Wowhead
        if typ == "dungeon" and it["droppedBy"]:
            if det and det.lower() in it["droppedBy"].lower():
                conf = "high"
            elif det:
                notes.append(f"Wowhead lists drop from '{it['droppedBy']}' (guide says '{det}')")
        elif typ == "craft" and "craft" in pin_types:
            conf = "high"
        elif typ == "quest" and "quest" in pin_types:
            conf = "high"
        elif typ == "vendor" and "vendor" in pin_types:
            conf = "high"
        elif typ in ("dungeon", "drop") and pin_types and "drop" not in pin_types and "quest" in pin_types:
            notes.append("Wowhead summary says quest reward, guide says drop")
        srcs.append({
            "type": typ, "detail": det, "zone": zone, "faction": s["faction"],
            "ref": s["ref"], "refUrl": REFS.get(s["ref"]), "confidence": conf,
        })
    # faction: official (a) > guide (b) > zone heuristic (c); overrides (d) last
    resolved = []
    for s in srcs:
        for fs, strat, ev in faction.resolve(s):
            resolved.append([fs, strat, ev])
    for rule in FACTION_OVERRIDES.get(it["id"], []):
        for r in resolved:
            if rule["match"] is None or rule["match"].lower() in (r[0]["detail"] or "").lower():
                r[0] = dict(r[0], faction=rule["faction"])
                r[1], r[2] = "d", rule["why"]
    srcs = []
    for fs, strat, ev in resolved:
        srcs.append(fs)
        FACTION_STATS.append({"id": it["id"], "name": it["name"], "type": fs["type"], "detail": fs["detail"],
                              "zone": fs["zone"], "faction": fs["faction"], "strategy": strat, "evidence": ev})
        if strat == "c":
            notes.append(f"Facção da fonte ({fs['faction']}) estimada pela zona {fs['zone']}; confirme no jogo.")
    # dedupe
    seen, ded = set(), []
    for s in srcs:
        k = (s["type"], s["detail"], s["zone"], s["faction"])
        if k in seen:
            continue
        seen.add(k); ded.append(s)
    if it.get("reqRep") and not any(s["type"] == "reputation" for s in ded):
        ded.append({"type": "reputation", "detail": it["reqRep"], "zone": None, "faction": None,
                    "ref": "search", "refUrl": REFS["search"], "confidence": "high"})
    req, strat, req_note, req_detail = levels.resolve(it, ded)
    LEVEL_STATS[strat].append({"id": it["id"], "name": it["name"], "ilvl": it.get("ilvl"), "reqLevel": req, **req_detail})
    if req_note:
        notes.append(req_note)
    best = max(ded, key=lambda s: {"high": 2, "medium": 1, "low": 0}[s["confidence"]]) if ded else None
    slot = it["slot"]
    o = {
        "id": it["id"], "name": it["name"], "quality": it["quality"] or 1, "icon": it["icon"],
        "ilvl": it["ilvl"], "reqLevel": req, "slot": slot, "subclass": it["subclass"],
        "armor": it.get("armor"), "stats": it["stats"],
        "dmgMin": it.get("dmgMin"), "dmgMax": it.get("dmgMax"), "speed": it.get("speed"), "dps": it.get("dps"),
        "effects": it["effects"], "setBonuses": it["setBonuses"],
        "droppedBy": it["droppedBy"], "dropChance": it["dropChance"],
        "bind": it["bind"], "unique": it["unique"],
        "sources": ded, "guides": guide_refs,
        "wowheadSummary": re.sub(r"<[^>]+>", "", pin) or None,
        "confidence": best["confidence"] if best else "low",
        "notes": notes,
        "wowhead": f"https://www.wowhead.com/forever/item={it['id']}",
    }
    out.append(o)

out.sort(key=lambda o: (o["slot"], -(o["reqLevel"] or 0), o["name"]))
print("usable", len(out))
from collections import Counter
print(Counter(o["slot"] for o in out))
print(Counter(o["confidence"] for o in out))
for o in out:
    if o["notes"]:
        print("NOTE", o["id"], o["name"], o["notes"])

print("reqLevel strategy", {k: len(v) for k, v in sorted(LEVEL_STATS.items())})
json.dump(LEVEL_STATS, open(os.path.join(OUT, "req_level_report.json"), "w"), indent=1, ensure_ascii=False)
fc = Counter((r["strategy"], r["faction"]) for r in FACTION_STATS)
print("faction strategy", {f"{k[0]}/{k[1]}": v for k, v in sorted(fc.items(), key=lambda x: (str(x[0][0]), str(x[0][1])))})
json.dump(FACTION_STATS, open(os.path.join(OUT, "faction_report.json"), "w"), indent=1, ensure_ascii=False)

ts = "/* AUTO-GENERATED by scratchpad collector (wowhead Forever tooltip API dataEnv=16 + guides). */\n"
ts += "import type { Item } from './types'\n\n"
ts += "export const ITEMS_FETCHED_AT = '2026-11-17'\n\n"
ts += "export const ITEMS: Array<Item> = " + json.dumps(out, ensure_ascii=False, indent=1) + "\n"
open(DEST, "w").write(ts)
