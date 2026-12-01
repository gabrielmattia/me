"""Build the detailed "where to get it" data (src/components/wow-rogue-bis/data/where/*.json).

Source of facts: QuestieDB, Forever flavor (github.com/Questie/QuestieDB, GPL-3.0) + zone names from
Questie (github.com/Questie/Questie, GPL-3.0). We only extract facts (ids, names, levels, coordinates,
relations); no code is copied. Loaded and layered by questie_db.py. Curated instance table:
data/instances.json. The item catalog (data/items/*.json) is only READ, never rewritten.

Usage:
  python3 build_where.py --fetch      # 1x: shallow + sparse git clones into out/cache (network)
  python3 -I build_where.py [items_dir] [out_dir]   # offline, deterministic, ~15 s

Outputs (out_dir, default ../../src/components/wow-rogue-bis/data/where):
  index.json      versions, url templates, files, counts, zone names (AreaID -> name), sort categories
  <slot>.json     {itemId: Where} for the items of data/items/<slot>.json that Questie knows
  quests.json     {questId: Quest} every quest referenced (rewards, usedIn, chains, prereqs; rewardItems)
  npcs.json       {"npcs": {...}, "objects": {...}, "items": {...}} only the referenced entities
  instances.json  {key: Instance} curated + entrances (QuestieDB dungeons.lua) + resolved boss ids
Report (not shipped): out/where_report.json (coverage, catalog divergences, unresolved names).
"""
import json
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from questie_db import CLASSIC_ALLIANCE, CLASSIC_HORDE, RACE, QuestieForever, faction_of_races  # noqa: E402
from questie_lua import parse_long_string_table  # noqa: E402
import levels  # noqa: E402

CACHE = os.path.join(HERE, "out", "cache")
QDB = os.path.join(CACHE, "questiedb")
QUESTIE = os.path.join(CACHE, "questie")
ITEMS_DIR = os.path.join(HERE, "..", "..", "src", "components", "wow-rogue-bis", "data", "items")
OUT_DIR = os.path.join(HERE, "..", "..", "src", "components", "wow-rogue-bis", "data", "where")
REPORT = os.path.join(HERE, "out", "where_report.json")

MAX_DROPS = 8          # NPCs listed per item; above this the item is a "wide drop" (dropCount + dropZones)
MAX_VENDORS = 8
MAX_PTS = 3            # representative coordinates per NPC / object
RANKS = {1: "elite", 2: "rareelite", 3: "boss", 4: "rare"}
CLASS_BITS = [(1, "warrior"), (2, "paladin"), (4, "hunter"), (8, "rogue"), (16, "priest"), (64, "shaman"),
              (128, "mage"), (256, "warlock"), (1024, "druid")]
RACE_NAMES = [("HUMAN", "Human"), ("ORC", "Orc"), ("DWARF", "Dwarf"), ("NIGHT_ELF", "Night Elf"),
              ("UNDEAD", "Undead"), ("TAUREN", "Tauren"), ("GNOME", "Gnome"), ("TROLL", "Troll"),
              ("GOBLIN", "Goblin"), ("SKYBORNE_ALLIANCE", "Skyborne (Alliance)"),
              ("SKYBORNE_HORDE", "Skyborne (Horde)")]
RECIPE_PREFIX = ("Pattern: ", "Plans: ", "Schematic: ", "Formula: ", "Recipe: ", "Design: ", "Manual: ")
CRAFT_PROF = {"Leatherworking": "Pattern: ", "Tailoring": "Pattern: ", "Blacksmithing": "Plans: ",
              "Engineering": "Schematic: ", "Enchanting": "Formula: ", "Alchemy": "Recipe: ",
              "Cooking": "Recipe: ", "First Aid": "Manual: ", "Jewelcrafting": "Design: "}

SPARSE = {
    "questiedb": ("https://github.com/Questie/QuestieDB.git",
                  ["/data/Forever/", "/src/corrections/Forever/", "/src/corrections/enum/",
                   "/src/corrections/tablePatch.lua", "/support/Forever/", "/docs/*.md", "/*.md"]),
    "questie": ("https://github.com/Questie/Questie.git", ["/Localization/lookups/", "/LICENSE.md"]),
}


# ---------------------------------------------------------------- fetch / versions
def fetch():
    os.makedirs(CACHE, exist_ok=True)
    for name, (url, paths) in SPARSE.items():
        dest = os.path.join(CACHE, name)
        if os.path.isdir(os.path.join(dest, ".git")):
            print(f"{name}: already cloned ({git_rev(dest)[0]}); delete {dest} to refresh")
            continue
        subprocess.run(["git", "clone", "--depth", "1", "--filter=blob:none", "--no-checkout", url, dest], check=True)
        subprocess.run(["git", "-C", dest, "sparse-checkout", "init", "--no-cone"], check=True)
        subprocess.run(["git", "-C", dest, "sparse-checkout", "set", *paths], check=True)
        subprocess.run(["git", "-C", dest, "checkout"], check=True)
        print(f"{name}: {git_rev(dest)}")


def git_rev(path):
    try:
        out = subprocess.run(["git", "-C", path, "log", "-1", "--format=%H %cI"], capture_output=True,
                             text=True, check=True).stdout.split()
        return out[0], out[1]
    except Exception:
        return None, None


# ---------------------------------------------------------------- helpers
def jdump(path, obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
    with open(path, "w", encoding="utf-8") as f:
        f.write(s + "\n")
    return len(s) + 1


def r1(v):
    return round(float(v), 1)


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def pick_points(pts, k=MAX_PTS):
    """Deterministic farthest-point sample of up to k coordinates (spread of the spawn area)."""
    pts = [p for p in pts if isinstance(p, list) and len(p) >= 2 and p[0] is not None and p[0] >= 0]
    if len(pts) <= k:
        return [[r1(p[0]), r1(p[1])] for p in pts]
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    first = min(pts, key=lambda p: ((p[0] - cx) ** 2 + (p[1] - cy) ** 2, p[0], p[1]))
    chosen = [first]
    while len(chosen) < k:
        nxt = max(pts, key=lambda p: (min((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 for c in chosen), -p[0], -p[1]))
        chosen.append(nxt)
    return [[r1(p[0]), r1(p[1])] for p in chosen]


def seq_ids(v):
    return [x for x in (v or []) if isinstance(x, int)]


def objective_items(obj):
    """questKeys.objectives = {creature, object, item, reputation, killCredit, spell}: item ids of group 3."""
    grp = obj[2] if isinstance(obj, list) and len(obj) > 2 else obj.get(3) if isinstance(obj, dict) else None
    if isinstance(grp, dict):
        grp = [grp[k] for k in sorted(grp)]
    out = []
    for e in grp or []:
        iid = e[0] if isinstance(e, list) and e else e.get(1) if isinstance(e, dict) else None
        if isinstance(iid, int) and iid not in out:
            out.append(iid)
    return out


def group(v, i):
    """questgivers {npcs, objects, items}: group i as list of ids."""
    if not isinstance(v, list) or len(v) <= i:
        return []
    return seq_ids(v[i])


# ---------------------------------------------------------------- catalogue
def load_catalogue(items_dir):
    index = json.load(open(os.path.join(items_dir, "index.json")))
    by_slot = {}
    for slot, fn in index["files"].items():
        by_slot[slot] = json.load(open(os.path.join(items_dir, fn)))
    return index, by_slot


# ---------------------------------------------------------------- instances
class Instances:
    def __init__(self, db, zone_names, report):
        cur = json.load(open(os.path.join(HERE, "data", "instances.json")))["instances"]
        dung = db.support_table("Zones/dungeons.lua", "dungeons") or {}
        self.by_area = {}       # any AreaID inside an instance -> (key, wingIndex|None)
        self.out = {}
        self.boss_of = {}       # npcId -> (key, wingIndex, order|None, role)
        self.name_alias = {}    # normalized catalogue zone name -> key
        self.db = db
        min_levels = levels.INSTANCE_MIN_LEVEL
        for inst in cur:
            key, area = inst["key"], inst["areaId"]
            d = dung.get(area) or {}
            alts = [a for a in (d.get(2) or {}).values()] if isinstance(d.get(2), dict) else []
            ents = []
            for loc in (d.get(4) or {}).values() if isinstance(d.get(4), dict) else []:
                if isinstance(loc, dict) and all(isinstance(loc.get(i), (int, float)) for i in (1, 2, 3)):
                    ents.append({"zone": loc[1], "x": r1(loc[2]), "y": r1(loc[3])})
            for a in [area] + alts:
                self.by_area[a] = (key, None)
            o = {"name": inst["name"], "type": inst["type"], "areaId": area}
            if inst.get("size"):
                o["size"] = inst["size"]
            if d.get(3):
                o["zone"] = d[3]
            if ents:
                o["entrances"] = ents
            else:
                report["instance_no_entrance"].append(inst["name"])
            ml = next(((lv, src) for sub, lv, src in min_levels if sub in inst["name"].lower()
                       or any(sub in a.lower() for a in inst.get("aliases", []))), None)
            if ml:
                o["minLevel"], o["minLevelSource"] = ml
            if inst.get("foreverNew"):
                o["foreverNew"] = True
            wings_out = []
            for wi, w in enumerate(inst.get("wings") or []):
                wo = {"name": w.get("name")}
                for a in w.get("areaIds") or []:
                    self.by_area[a] = (key, wi)
                wa = w.get("areaIds") or []
                if wa:
                    wents = []
                    for a in wa:
                        dd = dung.get(a) or {}
                        for loc in (dd.get(4) or {}).values() if isinstance(dd.get(4), dict) else []:
                            e = {"zone": loc[1], "x": r1(loc[2]), "y": r1(loc[3])}
                            if e not in wents:
                                wents.append(e)
                    if wents:
                        wo["entrances"] = wents
                elif "entranceIndex" in w and len(ents) > w["entranceIndex"]:
                    wo["entrances"] = [ents[w["entranceIndex"]]]
                if w.get("orderNote"):
                    wo["orderNote"] = w["orderNote"]
                for role in ("bosses", "rare", "summon"):
                    lst = []
                    for oi, bname in enumerate(w.get(role) or []):
                        nid = self._resolve(bname, [area] + alts + wa)
                        if nid is None:
                            report["boss_unresolved"].append(f"{inst['name']}: {bname}")
                        lst.append({"npc": nid, "name": bname} if nid is None else nid)
                        if nid is not None and nid not in self.boss_of:
                            self.boss_of[nid] = (key, wi, oi + 1 if role == "bosses" else None, role)
                    if lst:
                        wo[role] = lst
                wings_out.append(wo)
            extra = []
            for bname in inst.get("rare") or []:
                nid = self._resolve(bname, [area] + alts)
                if nid is not None:
                    extra.append(nid)
                    self.boss_of.setdefault(nid, (key, None, None, "rare"))
            if extra:
                o["rare"] = extra
            if wings_out:
                o["wings"] = wings_out
                o["ordered"] = True
            self.out[key] = o
            for nm in [inst["name"]] + inst.get("aliases", []):
                self.name_alias[norm(nm)] = key
        # mob level range = levels of NPCs spawning inside (Questie data; 9999 = scripted)
        # hostile NPCs only (no friendlyToFaction), 5th..100th percentile to drop critters/triggers
        lv = defaultdict(list)
        for nid, n in db.npcs.items():
            if n.get("friendlyToFaction"):
                continue
            keys = {self.by_area[z][0] for z in (n.get("spawns") or {}) if z in self.by_area}
            for key in keys:
                for k in ("minLevel", "maxLevel"):
                    v = n.get(k)
                    if isinstance(v, int) and 0 < v < 100:
                        lv[key].append(v)
        for key, vals in lv.items():
            vals.sort()
            self.out[key]["mobLevels"] = [vals[int(len(vals) * 0.05)], vals[-1]]

    def _resolve(self, name, areas):
        cands = [nid for nid, n in self.db.npcs.items() if n.get("name") == name]
        inside = [nid for nid in cands if any(z in areas for z in (self.db.npcs[nid].get("spawns") or {}))]
        if inside:
            return min(inside)
        zoned = [nid for nid in cands if self.db.npcs[nid].get("zoneID") in areas]
        if zoned:
            return min(zoned)
        # summoned / event bosses often have no spawn in the DB: accept a spawnless NPC of that name
        unspawned = [nid for nid in cands if not self.db.npcs[nid].get("spawns")
                     and not self.db.npcs[nid].get("zoneID") and (self.db.npcs[nid].get("minLevel") or 0) < 100]
        return min(unspawned) if unspawned else None

    def locate(self, npc):
        """npc dict -> (key, wingIndex) when it spawns inside an instance."""
        for z in (npc.get("spawns") or {}):
            if z in self.by_area:
                return self.by_area[z]
        z = npc.get("zoneID")
        return self.by_area.get(z)


# ---------------------------------------------------------------- main build
class Builder:
    def __init__(self, db, items_dir):
        self.db = db
        self.report = defaultdict(list)
        self.zone_names = db.zone_names()
        self.inst = Instances(db, self.zone_names, self.report)
        self.sort_names = {v: k.replace("_", " ").title() for k, v in db.sort_keys.items() if isinstance(v, int)}
        self.npcs_used, self.objs_used, self.items_used, self.quests_used = set(), set(), set(), set()
        self.chain_roots = set()
        self.used_in_roots = set()
        self.zones_used = set()
        p = os.path.join(QDB, "support", "Forever", "DropTables", "classicItemDrops.lua")
        src = open(p, encoding="utf-8").read()
        self.drop_rates = parse_long_string_table(src, "QuestieClassicItemDrops.wowheadData")
        self.item_by_name = defaultdict(list)
        for iid, it in db.items.items():
            if it.get("name"):
                self.item_by_name[it["name"]].append(iid)
        self.index, self.by_slot = load_catalogue(items_dir)
        self.npc_by_name = defaultdict(list)
        for nid, n in db.npcs.items():
            if n.get("name"):
                self.npc_by_name[norm(n["name"])].append(nid)
        self.quest_by_name = defaultdict(list)
        for qid, q in db.quests.items():
            if q.get("name"):
                self.quest_by_name[norm(q["name"])].append(qid)
        # item -> quests whose item objective asks for it (questKeys.objectives[3], Forever fixes applied)
        self.used_in = defaultdict(set)
        for qid, q in db.quests.items():
            for iid in objective_items(q.get("objectives")):
                if iid in db.items:
                    self.used_in[iid].add(qid)
        # quest -> items it rewards (itemKeys.questRewards, reverse relation)
        self.rewards_of = defaultdict(set)
        for iid, it in db.items.items():
            for qid in seq_ids(it.get("questRewards")):
                self.rewards_of[qid].add(iid)
        self.catalog_by_id = {c["id"]: c for arr in self.by_slot.values() for c in arr}
        self.catalog_ids = set(self.catalog_by_id)

    # -- per item
    def where(self, cat):
        iid = cat["id"]
        it = self.db.items.get(iid) or {}
        w = {}
        q = [x for x in seq_ids(it.get("questRewards")) if x in self.db.quests]
        if q:
            w["quests"] = sorted(q)
            self.chain_roots.update(q)
        drops = self.drops(cat, it)
        if drops:
            w.update(drops)
        objs = [o for o in seq_ids(it.get("objectDrops")) if o in self.db.objects]
        if objs:
            w["objects"] = sorted(objs)[:MAX_DROPS]
            if len(objs) > MAX_DROPS:
                w["objectCount"] = len(objs)
            self.objs_used.update(w["objects"])
        vend = [v for v in seq_ids(it.get("vendors")) if v in self.db.npcs]
        if vend:
            vend.sort(key=lambda v: (not self._has_pts(self.db.npcs[v]), v))
            w["vendors"] = vend[:MAX_VENDORS]
            if len(vend) > MAX_VENDORS:
                w["vendorCount"] = len(vend)
            self.npcs_used.update(w["vendors"])
        cont = [c for c in seq_ids(it.get("itemDrops")) if c in self.db.items]
        if cont:
            w["containers"] = sorted(cont)[:MAX_DROPS]
            self.items_used.update(w["containers"])
        rec = self.recipe(cat)
        if rec:
            w["recipe"] = rec
        self.by_name_fallback(cat, w)
        return w or None

    # -- catalogue-name fallback (Questie has no relation for this item, but the catalogue names the
    #    boss / quest / vendor): link to the Questie entity of that name. Marked with *Via = "name".
    def _npcs_named(self, name, zone=None):
        name = re.sub(r"\s*\((rare|elite)\)$", "", name or "", flags=re.I)
        name = re.sub(r"^raid boss:\s*", "", name, flags=re.I)
        cands = self.npc_by_name.get(norm(name), [])
        if not cands:
            return []
        key = self.inst.name_alias.get(norm(zone)) if zone else None
        if key:
            inside = [c for c in cands if (self.inst.locate(self.db.npcs[c]) or (None,))[0] == key
                      or (self.inst.boss_of.get(c) or (None,))[0] == key]
            if inside:
                return [min(inside)]
        real = [c for c in cands if (self.db.npcs[c].get("minLevel") or 0) < 100]
        return [min(real or cands)] if len(set(real or cands)) <= 3 else []

    def by_name_fallback(self, cat, w):
        for s in cat.get("sources", []):
            t, det = s["type"], s.get("detail")
            if not det:
                continue
            if t in ("dungeon", "raid", "drop") and not w.get("drops"):
                ids = self._npcs_named(det, s.get("zone"))
                if ids:
                    d = {"npc": ids[0]}
                    if cat.get("dropChance") and norm(cat.get("droppedBy")) == norm(self.db.npcs[ids[0]]["name"]):
                        d["chance"], d["chanceSource"] = cat["dropChance"], "wowhead"
                    w["drops"] = [d]
                    w["dropsVia"] = "name"
                    self.npcs_used.add(ids[0])
            elif t == "quest" and not w.get("quests"):
                cands = self.quest_by_name.get(norm(det), [])
                fac = s.get("faction")
                cands = [q for q in cands if self.quest_faction(q) in (None, fac) or fac is None]
                if 0 < len(cands) <= 3:
                    w["quests"] = sorted(cands)
                    w["questsVia"] = "name"
                    self.chain_roots.update(cands)
            elif t == "vendor" and not w.get("vendors"):
                ids = [c for c in self.npc_by_name.get(norm(det), []) if (self.db.npcs[c].get("npcFlags") or 0) & 4]
                if 0 < len(ids) <= 3:
                    w["vendors"] = sorted(ids)
                    w["vendorsVia"] = "name"
                    self.npcs_used.update(ids)

    def _has_pts(self, n):
        return any(p and p[0] is not None and p[0] >= 0 for pts in (n.get("spawns") or {}).values() for p in pts)

    def drops(self, cat, it):
        ids = [n for n in seq_ids(it.get("npcDrops")) if n in self.db.npcs]
        if not ids:
            return None
        rates = self.drop_rates.get(cat["id"]) or {}
        dropped_by = norm(cat.get("droppedBy"))

        def chance(nid):
            n = self.db.npcs[nid]
            if dropped_by and norm(n.get("name")) == dropped_by and cat.get("dropChance"):
                return cat["dropChance"], "wowhead"
            r = rates.get(nid)
            return (round(float(r), 2), "questie") if isinstance(r, (int, float)) else (None, None)

        def prio(nid):
            n = self.db.npcs[nid]
            boss = nid in self.inst.boss_of
            return (0 if norm(n.get("name")) == dropped_by and dropped_by else 1, 0 if boss else 1,
                    -(RANKS.get(n.get("rank")) is not None), -(chance(nid)[0] or 0), nid)

        ids.sort(key=prio)
        out = {"drops": []}
        for nid in ids[:MAX_DROPS]:
            c, src = chance(nid)
            d = {"npc": nid}
            if c is not None:
                d["chance"] = c
                d["chanceSource"] = src
            out["drops"].append(d)
            self.npcs_used.add(nid)
        if len(ids) > MAX_DROPS:
            out["dropCount"] = len(ids)
            zc = Counter()
            for nid in ids:
                z = self._main_zone(self.db.npcs[nid])
                if z:
                    zc[z] += 1
            out["dropZones"] = [{"zone": z, "npcs": n} for z, n in sorted(zc.items(), key=lambda x: (-x[1], x[0]))[:6]]
            self.zones_used.update(z["zone"] for z in out["dropZones"])
        return out

    def recipe(self, cat):
        crafts = [s for s in cat.get("sources", []) if s["type"] == "craft"]
        if not crafts:
            return None
        cands = []
        for s in crafts:
            pref = CRAFT_PROF.get(s.get("detail") or "")
            prefs = [pref] if pref else list(RECIPE_PREFIX)
            for p in prefs:
                cands += self.item_by_name.get(p + cat["name"], [])
        for rid in sorted(set(cands)):
            r = self.db.items[rid]
            o = {"item": rid}
            self.items_used.add(rid)
            sub = self.where({"id": rid, "name": r.get("name"), "sources": []}) or {}
            o.update({k: v for k, v in sub.items() if k != "recipe"})
            return o
        return None

    # -- entities
    def _main_zone(self, ent):
        sp = ent.get("spawns") or {}
        z = ent.get("zoneID")
        if z in sp or (z and not sp):
            return z
        if sp:
            return max(sp, key=lambda k: (len(sp[k]), -k))
        return z or None

    def npc_out(self, nid):
        n = self.db.npcs[nid]
        o = {"name": n.get("name")}
        if n.get("subName"):
            o["sub"] = n["subName"]
        lo, hi = n.get("minLevel"), n.get("maxLevel")
        if isinstance(lo, int) and 0 < lo < 100:
            o["lvl"] = [lo, hi] if isinstance(hi, int) and hi != lo and hi < 100 else lo
        if RANKS.get(n.get("rank")):
            o["rank"] = RANKS[n["rank"]]
        if n.get("friendlyToFaction"):
            o["react"] = n["friendlyToFaction"]
        loc = self.inst.locate(n)
        if not loc and nid in self.inst.boss_of:
            loc = (self.inst.boss_of[nid][0], self.inst.boss_of[nid][1])
        if loc:
            o["inst"] = loc[0]
            b = self.inst.boss_of.get(nid)
            if b and b[0] == loc[0]:
                if b[1] is not None:
                    o["wing"] = b[1]
                if b[2] is not None:
                    o["order"] = b[2]
                if b[3] != "bosses":
                    o["bossRole"] = b[3]
            elif loc[1] is not None:
                o["wing"] = loc[1]
        z = self._main_zone(n)
        if z:
            o["zone"] = z
            self.zones_used.add(z)
            pts = pick_points((n.get("spawns") or {}).get(z) or [])
            if pts:
                o["pts"] = pts
        flags = n.get("npcFlags") or 0
        if flags & 4:
            o["vendor"] = True
        return o

    def obj_out(self, oid):
        ob = self.db.objects[oid]
        o = {"name": ob.get("name")}
        z = self._main_zone(ob)
        loc = None
        for zz in (ob.get("spawns") or {}):
            if zz in self.inst.by_area:
                loc = self.inst.by_area[zz]
        if loc:
            o["inst"] = loc[0]
        if z:
            o["zone"] = z
            self.zones_used.add(z)
            pts = pick_points((ob.get("spawns") or {}).get(z) or [])
            if pts:
                o["pts"] = pts
        return o

    # -- quests
    def quest_faction(self, qid):
        q = self.db.quests.get(qid) or {}
        return faction_of_races(q.get("requiredRaces"))

    def chain(self, root, pref):
        """Topologically ordered prerequisites of `root` (root excluded).
        preQuestGroup = all required; preQuestSingle = any one: pick one compatible with `pref`
        (faction), preferring one already in the chain, then the lowest id. Returns (ids, issues)."""
        order, done, issues = [], set(), []

        def visit(qid, stack):
            if qid in done:
                return
            if qid in stack:
                issues.append(("cycle", stack[stack.index(qid):] + [qid]))
                return
            q = self.db.quests.get(qid)
            if q is None:
                issues.append(("missing", qid))
                return
            stack = stack + [qid]
            reqs = [abs(x) for x in seq_ids(q.get("preQuestGroup"))]
            single = seq_ids(q.get("preQuestSingle"))
            if single:
                ok = [p for p in single if self.quest_faction(p) in (None, pref)] or single
                inchain = [p for p in ok if p in done]
                known = [p for p in ok if p in self.db.quests]
                reqs.append(inchain[0] if inchain else (min(known) if known else min(ok)))
            for p in reqs:
                visit(p, stack)
            done.add(qid)
            order.append(qid)

        visit(root, [])
        return [x for x in order if x != root], issues

    def quest_out(self, qid):
        q = self.db.quests[qid]
        o = {"name": q.get("name")}
        if isinstance(q.get("questLevel"), int) and q["questLevel"] > 0:
            o["level"] = q["questLevel"]
        if isinstance(q.get("requiredLevel"), int) and q["requiredLevel"] > 0:
            o["minLevel"] = q["requiredLevel"]
        if isinstance(q.get("requiredMaxLevel"), int) and q["requiredMaxLevel"] > 0:
            o["maxLevel"] = q["requiredMaxLevel"]
        races = q.get("requiredRaces") or 0
        fac = faction_of_races(races)
        if fac:
            o["faction"] = fac
        if races and races not in (RACE["ALL_ALLIANCE"], RACE["ALL_HORDE"], CLASSIC_ALLIANCE, CLASSIC_HORDE,
                                   RACE["ALL_ALLIANCE"] | RACE["ALL_HORDE"], CLASSIC_ALLIANCE | CLASSIC_HORDE):
            rn = [nm for k, nm in RACE_NAMES if races & RACE[k]]
            if rn and len(rn) < 4:
                o["races"] = rn
        cl = q.get("requiredClasses") or 0
        if cl:
            cn = [nm for b, nm in CLASS_BITS if cl & b]
            if 0 < len(cn) < 9:
                o["classes"] = cn
        zs = q.get("zoneOrSort")
        if isinstance(zs, int) and zs > 0:
            o["zone"] = zs
            self.zones_used.add(zs)
        elif isinstance(zs, int) and zs < 0:
            o["category"] = self.sort_names.get(zs, str(zs))
        st = q.get("startedBy")
        start = {}
        for gi, k in enumerate(("npcs", "objects", "items")):
            ids = group(st, gi)
            ids = [i for i in ids if i in (self.db.npcs, self.db.objects, self.db.items)[gi]]
            if ids:
                start[k] = ids[:6]
                (self.npcs_used, self.objs_used, self.items_used)[gi].update(start[k])
        if start:
            o["start"] = start
        fin = q.get("finishedBy")
        end = {}
        for gi, k in enumerate(("npcs", "objects")):
            ids = [i for i in group(fin, gi) if i in (self.db.npcs, self.db.objects)[gi]]
            if ids:
                end[k] = ids[:6]
                (self.npcs_used, self.objs_used)[gi].update(end[k])
        if end:
            o["end"] = end
        txt = [t for t in (q.get("objectivesText") or []) if isinstance(t, str) and t.strip()]
        if txt:
            o["objectives"] = " ".join(t.strip() for t in txt)
        for src, dst in (("preQuestSingle", "pre"), ("preQuestGroup", "preAll"), ("exclusiveTo", "exclusive")):
            ids = seq_ids(q.get(src))
            if src == "preQuestGroup" and any(x < 0 for x in ids):
                # Questie: a negative id must be completed itself (its exclusiveTo quests do not count)
                o["preAllStrict"] = sorted(abs(x) for x in ids if x < 0)
                ids = [abs(x) for x in ids]
            if ids:
                o[dst] = ids
        if isinstance(q.get("nextQuestInChain"), int) and q["nextQuestInChain"] > 0:
            o["next"] = q["nextQuestInChain"]
        if isinstance(q.get("breadcrumbForQuestId"), int) and q["breadcrumbForQuestId"] > 0:
            o["breadcrumbFor"] = q["breadcrumbForQuestId"]
        if (q.get("specialFlags") or 0) & 1:
            o["repeatable"] = True
        rs = q.get("requiredSkill")
        if isinstance(rs, list) and len(rs) >= 2:
            o["skill"] = {"id": rs[0], "value": rs[1]}
        rr = q.get("requiredMinRep")
        if isinstance(rr, list) and len(rr) >= 2:
            o["rep"] = {"factionId": rr[0], "value": rr[1]}
        if isinstance(q.get("sourceItemId"), int) and q["sourceItemId"] in self.db.items:
            o["sourceItem"] = q["sourceItemId"]
            self.items_used.add(q["sourceItemId"])
        if qid >= 200000 or qid in self.db.forever_new_quests:
            o["foreverNew"] = True
        return o

    def quest_rewards(self, qid, o):
        """rewardItems of a quest that uses a catalogue item. 1) QuestieDB itemKeys.questRewards (direct);
        2) else a quest with the same name and the same objective items that has direct rewards
        (Forever copies of Classic quests): rewardVia = "sibling".
        3) else catalogue items whose quest source has detail == quest name, with compatible faction and
        class (catalogue classes/gqClasses vs quest classes): rewardVia = "name"."""
        direct = sorted(self.rewards_of.get(qid, ()))
        if direct:
            o["rewardItems"] = direct
            self.items_used.update(i for i in direct if i not in self.catalog_ids)
            return
        # 2) sibling: same name + same objective items (Forever copies of Classic quests) with direct rewards
        objs = sorted(objective_items(self.db.quests[qid].get("objectives")))
        sib = set()
        for oq in self.quest_by_name.get(norm(o.get("name")), []):
            if oq != qid and self.rewards_of.get(oq) and objs \
                    and sorted(objective_items(self.db.quests[oq].get("objectives"))) == objs:
                sib |= self.rewards_of[oq]
        if sib:
            o["rewardItems"] = sorted(sib)
            o["rewardVia"] = "sibling"
            self.items_used.update(i for i in sib if i not in self.catalog_ids)
            return
        qn, qf, qc = norm(o.get("name")), o.get("faction"), set(o.get("classes") or [])
        if not qc:  # Forever copies have no requiredClasses: use the classes of the objective items
            for iid in objective_items(self.db.quests[qid].get("objectives")):
                c = self.catalog_by_id.get(iid) or {}
                qc |= set(c.get("classes") or c.get("gqClasses") or [])
        found = set()
        for arr in self.by_slot.values():
            for cat in arr:
                cc = set(cat.get("classes") or cat.get("gqClasses") or [])
                if qc and cc and not (qc & cc):
                    continue
                for s in cat.get("sources", []):
                    if s["type"] == "quest" and norm(s.get("detail")) == qn and qn \
                            and (qf is None or s.get("faction") in (None, qf)):
                        found.add(cat["id"])
        if found:
            o["rewardItems"] = sorted(found)
            o["rewardVia"] = "name"
        else:
            self.report["usedin_quest_without_reward"].append({"quest": qid, "name": o.get("name")})

    def quest_stub(self, qid):
        """Quest only referenced (alternative prereq, exclusive, next, breadcrumb): name + level + faction."""
        full = self.quest_out(qid)
        o = {k: full[k] for k in ("name", "level", "minLevel", "faction", "zone", "category", "classes", "races")
             if k in full}
        o["stub"] = True
        return o

    # -- run
    def run(self, out_dir):
        os.makedirs(out_dir, exist_ok=True)
        stats = Counter()
        files, counts, sizes = {}, {}, {}
        cover = defaultdict(Counter)
        where_all = {}
        for slot, arr in self.by_slot.items():
            data = {}
            for cat in arr:
                w = self.where(cat) or {}
                used = sorted(self.used_in.get(cat["id"], ()))
                if used:
                    w["usedIn"] = used
                    self.chain_roots.update(used)
                    self.used_in_roots.update(used)
                if w:
                    data[str(cat["id"])] = w
                    where_all[cat["id"]] = (cat, w)
            files[slot] = self.index["files"][slot]
            counts[slot] = len(data)
            self._slot_data = getattr(self, "_slot_data", {})
            self._slot_data[slot] = data
        # quests: roots + chains + prereq/exclusive references
        quests = {}
        chains = {}
        for root in sorted(self.chain_roots):
            fac = self.quest_faction(root)
            ca, ia = self.chain(root, fac or "Alliance")
            ch, ih = self.chain(root, fac or "Horde")
            for kind, val in ia + ih:
                self.report["chain_" + kind].append({"root": root, "value": val})
            chains[root] = (ca, ch if (fac is None and ch != ca) else None)
            self.quests_used.add(root)
            self.quests_used.update(ca)
            self.quests_used.update(ch)
        for qid in sorted(self.quests_used):
            if qid in self.db.quests:
                quests[qid] = self.quest_out(qid)
        # second pass: referenced prereq/exclusive ids that exist but were not in a chain
        for qid in list(quests):
            for k in ("pre", "preAll", "exclusive", "next", "breadcrumbFor"):
                v = quests[qid].get(k)
                for ref in (v if isinstance(v, list) else [v] if v else []):
                    if ref not in quests and ref in self.db.quests:
                        quests[ref] = self.quest_stub(ref)
                    elif ref not in self.db.quests:
                        self.report["quest_ref_missing"].append({"quest": qid, "field": k, "ref": ref})
        for root, (ca, ch) in chains.items():
            if ca:
                quests[root]["chain"] = ca
            if ch is not None:
                quests[root]["chainHorde"] = ch
        for qid in sorted(self.used_in_roots):
            if qid in quests:
                self.quest_rewards(qid, quests[qid])
        # entities
        npcs = {str(n): self.npc_out(n) for n in sorted(self.npcs_used | self._boss_ids())}
        objs = {str(o): self.obj_out(o) for o in sorted(self.objs_used)}
        items = {str(i): {"name": self.db.items[i].get("name")} for i in sorted(self.items_used)}
        for inst in self.inst.out.values():
            if inst.get("zone"):
                self.zones_used.add(inst["zone"])
            for e in inst.get("entrances", []):
                self.zones_used.add(e["zone"])
            for w in inst.get("wings", []):
                for e in w.get("entrances", []):
                    self.zones_used.add(e["zone"])
            self.zones_used.add(inst["areaId"])
        self._forever_bosses(npcs)
        zones = {str(z): self.zone_names[z] for z in sorted(self.zones_used) if z in self.zone_names}
        for z in sorted(self.zones_used):
            if z not in self.zone_names:
                self.report["zone_without_name"].append(z)

        # write
        for slot, data in self._slot_data.items():
            sizes[files[slot]] = jdump(os.path.join(out_dir, files[slot]), data)
        sizes["quests.json"] = jdump(os.path.join(out_dir, "quests.json"), {str(k): v for k, v in sorted(quests.items())})
        sizes["npcs.json"] = jdump(os.path.join(out_dir, "npcs.json"), {"npcs": npcs, "objects": objs, "items": items})
        sizes["instances.json"] = jdump(os.path.join(out_dir, "instances.json"), self.inst.out)
        qrev, qdate = git_rev(QDB)
        lrev, ldate = git_rev(QUESTIE)
        index = {
            "schemaVersion": 1,
            "source": {
                "questiedb": {"repo": "https://github.com/Questie/QuestieDB", "commit": qrev, "date": qdate,
                              "flavor": "Forever", "license": "GPL-3.0"},
                "questie": {"repo": "https://github.com/Questie/Questie", "commit": lrev, "date": ldate,
                            "files": ["Localization/lookups/lookupZones.lua"], "license": "GPL-3.0"},
                "curated": "tools/wow-collector/data/instances.json",
            },
            "urls": {"quest": "https://www.wowhead.com/forever/quest={id}",
                     "npc": "https://www.wowhead.com/forever/npc={id}",
                     "object": "https://www.wowhead.com/forever/object={id}",
                     "item": "https://www.wowhead.com/forever/item={id}"},
            "files": files,
            "counts": counts,
            "totals": {"items": sum(counts.values()), "quests": len(quests), "npcs": len(npcs),
                       "objects": len(objs), "items_ref": len(items), "instances": len(self.inst.out)},
            "zones": zones,
        }
        jdump(os.path.join(out_dir, "index.json"), index)
        sizes["index.json"] = os.path.getsize(os.path.join(out_dir, "index.json"))
        self.coverage(where_all, quests, npcs)
        self.report["sizes"] = sizes
        return index, sizes

    def _boss_ids(self):
        ids = set()
        for inst in self.inst.out.values():
            for w in inst.get("wings", []):
                for role in ("bosses", "rare", "summon"):
                    ids.update(x for x in w.get(role, []) if isinstance(x, int))
            ids.update(inst.get("rare", []))
        return ids

    def _forever_bosses(self, npcs):
        """Forever-new instances: list the item-dropping NPCs found inside (no curated order)."""
        for key, inst in self.inst.out.items():
            if not inst.get("foreverNew"):
                continue
            found = sorted(int(n) for n, o in npcs.items() if o.get("inst") == key)
            if found:
                inst["dropNpcs"] = found  # bosses AND trash that drop catalogue items; no order known
                inst["ordered"] = False

    def coverage(self, where_all, quests, npcs):
        rep = self.report
        tot = Counter()
        ok = Counter()
        div = []
        for slot, arr in self.by_slot.items():
            for cat in arr:
                types = {s["type"] for s in cat["sources"]}
                w = (where_all.get(cat["id"]) or (None, {}))[1] or {}
                fn = "forever" if cat.get("foreverNew") else "classic"
                if "quest" in types:
                    tot["quest"] += 1
                    tot[f"quest.{fn}"] += 1
                    qs = w.get("quests") or []
                    if qs:
                        ok["quest.has"] += 1
                        ok[f"quest.has.{fn}"] += 1
                        if all(q in quests and all(c in quests for c in quests[q].get("chain", [])) for q in qs):
                            ok["quest.chainResolved"] += 1
                        if any(quests[q].get("chain") for q in qs if q in quests):
                            ok["quest.withChain"] += 1
                        if all(quests.get(q, {}).get("start", {}).get("npcs") or quests.get(q, {}).get("start") for q in qs):
                            ok["quest.withStarter"] += 1
                        names = {norm(quests[q]["name"]) for q in qs if q in quests}
                        for s in cat["sources"]:
                            if s["type"] == "quest" and s.get("detail") and norm(s["detail"]) not in names:
                                div.append({"item": cat["id"], "name": cat["name"], "catalog": s["detail"],
                                            "questie": sorted(quests[q]["name"] for q in qs if q in quests)})
                if types & {"dungeon", "raid"}:
                    tot["instance"] += 1
                    tot[f"instance.{fn}"] += 1
                    ds = [d["npc"] for d in w.get("drops", [])]
                    if ds:
                        ok["instance.hasDrop"] += 1
                    full = [n for n in ds if npcs.get(str(n), {}).get("inst")
                            and self.inst.out[npcs[str(n)]["inst"]].get("entrances")]
                    if full:
                        ok["instance.bossInstanceEntrance"] += 1
                        ok[f"instance.bossInstanceEntrance.{fn}"] += 1
                        if any(npcs[str(n)].get("order") for n in full):
                            ok["instance.withOrder"] += 1
                        if any(d.get("chance") for d in w.get("drops", [])):
                            ok["instance.withChance"] += 1
                    for s in cat["sources"]:
                        if s["type"] in ("dungeon", "raid") and s.get("detail") and ds:
                            nm = {norm(npcs[str(n)]["name"]) for n in ds}
                            det = norm(re.sub(r"^raid boss:\s*|\s*\(rare\)$", "", s["detail"], flags=re.I))
                            if det not in nm and not w.get("dropCount"):
                                rep["divergence_boss"].append({"item": cat["id"], "name": cat["name"],
                                                               "catalog": s["detail"], "questie": sorted(nm)})
                if "drop" in types or "world-drop" in types:
                    tot["worlddrop"] += 1
                    if w.get("drops"):
                        ok["worlddrop.has"] += 1
                if "vendor" in types:
                    tot["vendor"] += 1
                    tot[f"vendor.{fn}"] += 1
                    vs = w.get("vendors") or []
                    if vs:
                        ok["vendor.has"] += 1
                    if any(npcs.get(str(v), {}).get("pts") for v in vs):
                        ok["vendor.withCoords"] += 1
                        ok[f"vendor.withCoords.{fn}"] += 1
                if "craft" in types:
                    tot["craft"] += 1
                    if w.get("recipe"):
                        ok["craft.recipeItem"] += 1
                if w.get("usedIn"):
                    ok["usedIn"] += 1
                if w:
                    ok["any"] += 1
                tot["all"] += 1
        rep["divergence_quest"] = div
        pct = lambda a, b: round(100 * a / b, 1) if b else None  # noqa: E731
        rep["coverage"] = {
            "items_total": tot["all"], "items_with_where": ok["any"],
            "quest_items": tot["quest"], "quest_with_questie_quest": ok["quest.has"],
            "quest_pct": pct(ok["quest.has"], tot["quest"]),
            "quest_pct_classic": pct(ok["quest.has.classic"], tot["quest.classic"]),
            "quest_pct_forever": pct(ok["quest.has.forever"], tot["quest.forever"]),
            "quest_chain_resolved_pct": pct(ok["quest.chainResolved"], tot["quest"]),
            "quest_with_prereq_chain": ok["quest.withChain"],
            "quest_with_starter_pct": pct(ok["quest.withStarter"], tot["quest"]),
            "instance_items": tot["instance"],
            "instance_boss_instance_entrance_pct": pct(ok["instance.bossInstanceEntrance"], tot["instance"]),
            "instance_pct_classic": pct(ok["instance.bossInstanceEntrance.classic"], tot["instance.classic"]),
            "instance_pct_forever": pct(ok["instance.bossInstanceEntrance.forever"], tot["instance.forever"]),
            "instance_with_boss_order": ok["instance.withOrder"],
            "instance_with_chance": ok["instance.withChance"],
            "worlddrop_items": tot["worlddrop"], "worlddrop_with_npcs_pct": pct(ok["worlddrop.has"], tot["worlddrop"]),
            "vendor_items": tot["vendor"], "vendor_with_coords_pct": pct(ok["vendor.withCoords"], tot["vendor"]),
            "vendor_pct_classic": pct(ok["vendor.withCoords.classic"], tot["vendor.classic"]),
            "vendor_pct_forever": pct(ok["vendor.withCoords.forever"], tot["vendor.forever"]),
            "craft_items": tot["craft"], "craft_with_recipe_item_pct": pct(ok["craft.recipeItem"], tot["craft"]),
            "items_with_usedIn": ok["usedIn"],
            "usedin_quests": len(self.used_in_roots),
            "usedin_quests_with_reward": sum(1 for q in self.used_in_roots if quests.get(q, {}).get("rewardItems")),
            "usedin_quests_reward_via_sibling": sum(1 for q in self.used_in_roots
                                                    if quests.get(q, {}).get("rewardVia") == "sibling"),
            "usedin_quests_reward_via_name": sum(1 for q in self.used_in_roots
                                                 if quests.get(q, {}).get("rewardVia") == "name"),
            "divergence_quest_names": len(div), "divergence_boss_names": len(rep["divergence_boss"]),
        }


def main():
    if "--fetch" in sys.argv:
        fetch()
        return
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    items_dir = os.path.abspath(args[0]) if args else ITEMS_DIR
    out_dir = os.path.abspath(args[1]) if len(args) > 1 else OUT_DIR
    if not os.path.isdir(QDB):
        sys.exit(f"missing {QDB}: run `python3 build_where.py --fetch` first")
    db = QuestieForever(QDB, QUESTIE)
    raw_quests = set(parse_long_string_table(open(os.path.join(QDB, "data", "Forever", "foreverQuestDB.lua"),
                                                  encoding="utf-8").read(), "QuestieDB.questData"))
    db.forever_new_quests = set(db.quests) - raw_quests
    b = Builder(db, items_dir)
    index, sizes = b.run(out_dir)
    b.report["questie_stats"] = dict(sorted(db.stats.items()))
    os.makedirs(os.path.dirname(REPORT), exist_ok=True)
    with open(REPORT, "w", encoding="utf-8") as f:
        json.dump(b.report, f, ensure_ascii=False, indent=1, default=list)
    print(json.dumps(b.report["coverage"], indent=1))
    print("totals", index["totals"])
    print("bytes", sum(sizes.values()), {k: v for k, v in sorted(sizes.items(), key=lambda x: -x[1])[:6]})
    for k in ("boss_unresolved", "instance_no_entrance", "chain_cycle", "chain_missing", "quest_ref_missing",
              "zone_without_name"):
        print(k, len(b.report.get(k, [])))


if __name__ == "__main__":
    main()
