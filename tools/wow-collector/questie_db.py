"""Load the QuestieDB *Forever* flavor (raw tables + Static Corrections) into plain python dicts.

Input: shallow/sparse git checkouts made by ``build_where.py --fetch`` (or by hand):
  out/cache/questiedb   github.com/Questie/QuestieDB  (data/Forever, src/corrections, support/Forever)
  out/cache/questie     github.com/Questie/Questie    (Localization/lookups/lookupZones.lua)

Static layering, same order QuestieDB documents in docs/forever.md:
  raw base (data/Forever/*DB.lua)
  -> inherited legacy Corrections (src/corrections/Forever/legacy/classic*Fixes.lua, Load())
  -> generated delta-base (generated/foreverBase*.lua)  [adds Forever-new entities, id > 200000]
  -> generated traces (traces/forever*Traces.lua, then foreverQuestRelationTraces.lua)
  -> authored Forever Corrections (forever*Fixes.lua, Load())
Dynamic / faction Corrections (LoadDynamic, LoadFactionFixes) depend on the player character and
are NOT applied; fields we could not evaluate (UNRESOLVED) are skipped and counted.

Field-key operations follow src/corrections/tablePatch.lua: key = field (replace),
field + 1000 (``_add``) or field - 1000 (``_remove``). Grouped shapes merge per group:
questgivers (startedBy/finishedBy: {npcs, objects, items}) and spawn lists ({[zone] = coords}).

Output entities are dicts keyed by field *name* (e.g. q["preQuestSingle"]). Tables keep the
Lua shape as python dict/list: lists for sequences, dicts for zone maps.
"""
import os
import re
from collections import Counter

from questie_lua import UNRESOLVED, find_tables, parse_long_string_table, seq

OFFSET = 1000
KINDS = ("quest", "npc", "item", "object")
RAW_VAR = {"quest": "QuestieDB.questData", "npc": "QuestieDB.npcData",
           "item": "QuestieDB.itemData", "object": "QuestieDB.objectData"}
RAW_FILE = {"quest": "foreverQuestDB.lua", "npc": "foreverNpcDB.lua",
            "item": "foreverItemDB.lua", "object": "foreverObjectDB.lua"}
KEYS_VAR = {"quest": "questKeys", "npc": "npcKeys", "item": "itemKeys", "object": "objectKeys"}
LAYERS = {
    "quest": ["legacy/classicQuestFixes.lua", "generated/foreverBaseQuest.lua",
              "traces/foreverQuestTraces.lua", "traces/foreverQuestRelationTraces.lua",
              "foreverQuestFixes.lua"],
    "npc": ["legacy/classicNPCFixes.lua", "generated/foreverBaseNpc.lua",
            "traces/foreverNpcTraces.lua", "foreverNPCFixes.lua"],
    "item": ["legacy/classicItemFixes.lua", "generated/foreverBaseItem.lua",
             "traces/foreverItemTraces.lua", "foreverItemFixes.lua"],
    "object": ["legacy/classicObjectFixes.lua", "generated/foreverBaseObject.lua",
               "traces/foreverObjectTraces.lua", "foreverObjectFixes.lua"],
}
GROUPED = {"startedBy", "finishedBy"}          # list of groups (lists)
SPAWNS = {"spawns", "waypoints"}               # {[zone] = list of coords}

# Forever race masks (src/corrections/enum/expansions.lua, byExpansion.Forever.raceKeys)
RACE = {"HUMAN": 1, "ORC": 2, "DWARF": 4, "NIGHT_ELF": 8, "UNDEAD": 16, "TAUREN": 32, "GNOME": 64,
        "TROLL": 128, "GOBLIN": 256, "SKYBORNE_ALLIANCE": 1 << 32, "SKYBORNE_HORDE": 1 << 33}
RACE["ALL_ALLIANCE"] = RACE["HUMAN"] + RACE["DWARF"] + RACE["NIGHT_ELF"] + RACE["GNOME"] + RACE["SKYBORNE_ALLIANCE"]
RACE["ALL_HORDE"] = RACE["ORC"] + RACE["UNDEAD"] + RACE["TAUREN"] + RACE["TROLL"] + RACE["SKYBORNE_HORDE"]
RACE["NONE"] = 0
# Classic classKeys / npcFlags (enum/expansions.lua byExpansion.Classic; Forever falls back to them)
CLASS_KEYS = {"NONE": 0, "WARRIOR": 1, "PALADIN": 2, "HUNTER": 4, "ROGUE": 8, "PRIEST": 16, "DEATH_KNIGHT": 32,
              "SHAMAN": 64, "MAGE": 128, "WARLOCK": 256, "MONK": 512, "DRUID": 1024, "ALL_CLASSES": 1503}
NPC_FLAGS = {"NONE": 0, "GOSSIP": 1, "QUEST_GIVER": 2, "VENDOR": 4, "FLIGHT_MASTER": 8, "TRAINER": 16,
             "SPIRIT_HEALER": 32, "SPIRIT_GUIDE": 64, "INNKEEPER": 128, "BANKER": 256, "PETITIONER": 512,
             "TABARD_DESIGNER": 1024, "BATTLEMASTER": 2048, "AUCTIONEER": 4096, "STABLEMASTER": 8192,
             "REPAIR": 16384, "BARBER": 33554432, "TRANSMOGRIFIER": 536870912}
CLASSIC_ALLIANCE = 1 + 4 + 8 + 64
CLASSIC_HORDE = 2 + 16 + 32 + 128


def _read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def _keys_from_raw(src, var):
    m = re.search(r"QuestieDB\." + var + r"\s*=\s*\{(.*?)\n\}", src, re.S)
    keys = {}
    for name, idx in re.findall(r"^\s*\['(\w+)'\]\s*=\s*(\d+)", m.group(1), re.M):
        keys[name] = int(idx)
    return keys


def _enum_tables(enum_dir):
    """constants.<name> = { ... } from src/corrections/enum/*.lua (only literal tables)."""
    out = {}
    for fn in sorted(os.listdir(enum_dir)):
        if not fn.endswith(".lua"):
            continue
        for _, name, val in find_tables(_read(os.path.join(enum_dir, fn))):
            if name and name.startswith("constants."):
                out[name.split(".", 1)[1]] = val
    return out


def _to_py(v):
    """Lua dict-table -> list when it is a pure 1..n sequence (holes kept as None)."""
    if isinstance(v, dict):
        if v and all(isinstance(k, int) and not isinstance(k, bool) and k > 0 for k in v):
            mx = max(v)
            if mx <= 2 * len(v) + 4:  # dense-ish sequence
                return [_to_py(v.get(i)) for i in range(1, mx + 1)]
        if not v:
            return []
        return {k: _to_py(x) for k, x in v.items()}
    return v


def _conv(field, v):
    """Field-aware conversion: spawn maps keep zone keys even when they look like a sequence."""
    if field in SPAWNS and isinstance(v, dict):
        return {z: _to_py(pts) for z, pts in v.items()}
    return _to_py(v)


def _has_unresolved(v):
    if v is UNRESOLVED:
        return True
    if isinstance(v, dict):
        return any(_has_unresolved(x) for x in v.values())
    if isinstance(v, list):
        return any(_has_unresolved(x) for x in v)
    return False


def _union(a, b):
    a = list(a or [])
    for x in b or []:
        if x not in a:
            a.append(x)
    return a


def _minus(a, b):
    return [x for x in (a or []) if x not in (b or [])]


def _apply_op(field, cur, operand, op):
    if field in GROUPED:
        cur = list(cur or [])
        operand = operand if isinstance(operand, list) else []
        while len(cur) < len(operand):
            cur.append(None)
        for gi, grp in enumerate(operand):
            if grp is None:
                continue
            cur[gi] = (_union if op == "add" else _minus)(cur[gi], grp)
        return cur
    if field in SPAWNS:
        cur = dict(cur) if isinstance(cur, dict) else {}
        if isinstance(operand, dict):
            for z, pts in operand.items():
                cur[z] = (_union if op == "add" else _minus)(cur.get(z), pts)
                if not cur[z]:
                    del cur[z]
        return cur
    if isinstance(cur, dict) or isinstance(operand, dict):
        return operand if op == "add" and not cur else cur
    return (_union if op == "add" else _minus)(cur, operand if isinstance(operand, list) else [])


class QuestieForever:
    def __init__(self, dbroot, questie_root=None):
        self.root = dbroot
        self.questie_root = questie_root
        self.stats = Counter()
        self.keys = {}
        self.names = {}
        self.data = {}
        enum = _enum_tables(os.path.join(dbroot, "src", "corrections", "enum"))
        self.zone_ids = enum.get("zoneIDs", {})
        self.sort_keys = enum.get("sortKeys", {})
        self.env_common = {
            "zoneIDs": self.zone_ids, "sortKeys": self.sort_keys, "raceIDs": RACE, "raceKeys": RACE,
            "classIDs": CLASS_KEYS, "classKeys": CLASS_KEYS,
            "npcFlags": NPC_FLAGS,
            "specialFlags": enum.get("specialFlags", {}), "questFlags": enum.get("questFlags", {}),
            "factionIDs": enum.get("factionIDs", {}), "npcRanks": enum.get("npcRanks", {}),
            "profKeys": enum.get("professionKeys", {}), "specKeys": enum.get("specializationKeys", {}),
            "rankKeys": enum.get("rankNames", {}),
        }
        for kind in KINDS:
            self._load_kind(kind)

    def _load_kind(self, kind):
        src = _read(os.path.join(self.root, "data", "Forever", RAW_FILE[kind]))
        keys = _keys_from_raw(src, KEYS_VAR[kind])
        self.keys[kind] = keys
        names = {v: k for k, v in keys.items()}
        self.names[kind] = names
        raw = parse_long_string_table(src, RAW_VAR[kind])
        data = {}
        for eid, row in raw.items():
            data[eid] = {names[i]: _conv(names[i], v) for i, v in row.items() if i in names}
        self.stats[f"{kind}.raw"] = len(data)
        # operation keys for the correction env
        opkeys = dict(keys)
        for k, v in keys.items():
            opkeys[k + "_add"] = v + OFFSET
            opkeys[k + "_remove"] = v - OFFSET
        env = dict(self.env_common)
        env[KEYS_VAR[kind]] = opkeys
        for rel in LAYERS[kind]:
            path = os.path.join(self.root, "src", "corrections", "Forever", rel)
            if not os.path.exists(path):
                self.stats[f"{kind}.missing_layer:{rel}"] += 1
                continue
            for func, local, tbl in find_tables(_read(path), env):
                if func != "Load" or local is not None:
                    continue  # Dynamic / faction tables are character dependent
                self._apply(kind, data, tbl, names, rel)
        self.data[kind] = data

    def _apply(self, kind, data, tbl, names, rel):
        for eid, fields in tbl.items():
            if not isinstance(eid, int) or not isinstance(fields, dict):
                continue
            ent = data.setdefault(eid, {})
            if not ent:
                self.stats[f"{kind}.new_from:{rel}"] += 1
            for fk, val in fields.items():
                if not isinstance(fk, int):
                    continue
                if _has_unresolved(val):
                    self.stats[f"{kind}.unresolved_field"] += 1
                    fname = names.get(fk if 0 < fk < OFFSET else (fk - OFFSET if fk >= OFFSET else fk + OFFSET))
                    self.stats[f"{kind}.unresolved:{fname}"] += 1
                    continue
                if fk >= OFFSET or fk <= 0:
                    op = "add" if fk >= OFFSET else "remove"
                    field = names.get(fk - OFFSET if fk >= OFFSET else fk + OFFSET)
                    if field is None:
                        continue
                    ent[field] = _apply_op(field, ent.get(field), _conv(field, val), op)
                else:
                    field = names.get(fk)
                    if field is None:
                        continue
                    ent[field] = _conv(field, val)

    # -- convenience
    @property
    def quests(self):
        return self.data["quest"]

    @property
    def npcs(self):
        return self.data["npc"]

    @property
    def items(self):
        return self.data["item"]

    @property
    def objects(self):
        return self.data["object"]

    def zone_names(self):
        """AreaID -> name: Questie l10n.zoneLookup (flattened), plus enum symbols for the rest."""
        names = {}
        if self.questie_root:
            p = os.path.join(self.questie_root, "Localization", "lookups", "lookupZones.lua")
            if os.path.exists(p):
                for _, name, val in find_tables(_read(p)):
                    if name == "l10n.zoneLookup":
                        for cont in val.values():
                            if isinstance(cont, dict):
                                for zid, zn in cont.items():
                                    if isinstance(zn, str):
                                        names.setdefault(zid, zn)
        for sym, zid in self.zone_ids.items():
            if isinstance(zid, int) and zid not in names:
                names[zid] = sym.replace("_FOREVER", "").replace("_", " ").title()
        return names

    def support_table(self, rel, var):
        """A literal table from support/Forever/<rel> (e.g. Zones/dungeons.lua, 'dungeons')."""
        p = os.path.join(self.root, "support", "Forever", rel)
        env = {"ZoneDB": {"zoneIDs": self.zone_ids}, "isHorde": UNRESOLVED}
        for _, name, val in find_tables(_read(p), env):
            if name == var:
                return val
        return None


def faction_of_races(mask):
    """requiredRaces bitmask -> 'Alliance' / 'Horde' / None (both or unrestricted)."""
    if not mask:
        return None
    a = bool(mask & RACE["ALL_ALLIANCE"])
    h = bool(mask & RACE["ALL_HORDE"])
    if a and not h:
        return "Alliance"
    if h and not a:
        return "Horde"
    return None
