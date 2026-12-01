"""Extract item facts from the GearQuest Forever addon into compact JSON (discovery + source hints).

GearQuest Forever (CurseForge project 1698950) ships per-class generated Lua tables with every
item its hunts consider for levels 1-60: name, quality, ilvl, sourceType, instructions, zone,
npc, questName, profession, reqRep... plus per-spec "picks". We use it as a DISCOVERY source
(which item ids matter for which class) and as a SOURCE hint ("how to get it"). Stats always
come from the Wowhead Forever tooltip (dataEnv=16), never from the addon.

Usage: python3 gq_extract.py <path to the unzipped addon folder containing GearQuestForever*/>
Writes data/gq_facts.json, data/gq_quest_faction.json, data/gq_forever_new.json,
data/gq_random_suffixes.json. Run once per addon release; the output is committed-friendly.
"""
import glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
KEEP = ("name", "quality", "ilvl", "reqLevel", "sourceType", "instructions", "zone", "npc",
        "questName", "profession", "reqRep", "reqSkills", "setPiece", "zoneOpen")

FIELD_RE = re.compile(r'(\w+)=("(?:[^"\\]|\\.)*"|true|false|-?[\d.]+)')
ROW_RE = re.compile(r'^\s+\[(\d+)\]=\{(.*)\},?\s*$')
PICK_RE = re.compile(r'^\s+\{(\d+),"([^"]+)",(\d+),(\d+),(\d+),"(\w+)","(\w+)",([\d.]+)')


def lua_val(v):
    if v.startswith('"'):
        return v[1:-1].replace('\\"', '"').replace("\\n", "\n").replace("\\\\", "\\")
    if v in ("true", "false"):
        return v == "true"
    return float(v) if "." in v else int(v)


def main(root):
    facts, picks = {}, {}
    for f in sorted(glob.glob(os.path.join(root, "GearQuestForever_*", "Data.*.generated.lua"))):
        cls = re.search(r"GearQuestForever_(\w+)", f).group(1).lower()
        for line in open(f, encoding="utf-8", errors="replace"):
            m = ROW_RE.match(line)
            if m:
                i = int(m.group(1))
                row = {k: lua_val(v) for k, v in FIELD_RE.findall(m.group(2)) if k in KEEP}
                cur = facts.setdefault(i, {})
                for k, v in row.items():
                    cur.setdefault(k, v)
                cur.setdefault("gqClasses", [])
                if cls not in cur["gqClasses"]:
                    cur["gqClasses"].append(cls)
                continue
            m = PICK_RE.match(line)
            if m:
                i, slot, lo, hi, rank, spec, fac = int(m.group(1)), m.group(2), int(m.group(3)), int(m.group(4)), int(m.group(5)), m.group(6), m.group(7)
                p = picks.setdefault(i, {})
                k = f"{cls}:{spec}"
                cur = p.get(k)
                # keep the level band where the item is picked and its best rank
                if cur is None:
                    p[k] = [lo, hi, rank, [fac]]
                else:
                    cur[0], cur[1], cur[2] = min(cur[0], lo), max(cur[1], hi), min(cur[2], rank)
                    if fac not in cur[3]:
                        cur[3].append(fac)
    for i, p in picks.items():
        if i in facts:
            facts[i]["gqPicks"] = {k: {"minLevel": v[0], "maxLevel": v[1], "bestRank": v[2], "factions": sorted(v[3])}
                                   for k, v in sorted(p.items())}
    gen = os.path.join(root, "GearQuestForever", "_generated")
    qf = {int(k): v for k, v in re.findall(r'\[(\d+)\] = "(\w+)"', open(os.path.join(gen, "Data.QuestFaction.generated.lua"), encoding="utf-8", errors="replace").read())}
    fn = sorted(int(x) for x in re.findall(r"\[(\d+)\] = true", open(os.path.join(gen, "Data.ForeverNew.generated.lua")).read()))
    audit = dict(re.findall(r'\n\s+\[(\d+)\]=\{status="(\w+)"', open(os.path.join(gen, "Data.ForeverAudit.generated.lua"), encoding="utf-8", errors="replace").read()))
    for i in facts:
        st = audit.get(str(i))
        if st:
            facts[i]["gqForeverAudit"] = st
    rnd = json.load(open(os.path.join(gen, "data", "items_random.classic.json")))
    rnd = {k: [{"suffix": e["suffix"], "chance": e.get("chance"), "statsText": e.get("statsText")} for e in v.get("enchants", [])]
           for k, v in rnd.items() if int(k) in facts}
    toc = open(os.path.join(root, "GearQuestForever", "GearQuestForever.toc"), encoding="utf-8", errors="replace").read()
    ver = (re.search(r"## Version: (\S+)", toc) or [None, None])[1]
    meta = {"source": "GearQuest Forever addon (CurseForge project 1698950)", "version": ver,
            "note": "Discovery + source hints only; stats come from Wowhead Forever tooltips."}
    os.makedirs(DATA, exist_ok=True)
    json.dump({"meta": meta, "items": {str(k): facts[k] for k in sorted(facts)}}, open(os.path.join(DATA, "gq_facts.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump({str(k): v for k, v in sorted(qf.items())}, open(os.path.join(DATA, "gq_quest_faction.json"), "w"), indent=0)
    json.dump(fn, open(os.path.join(DATA, "gq_forever_new.json"), "w"))
    json.dump(rnd, open(os.path.join(DATA, "gq_random_suffixes.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("facts", len(facts), "with picks", sum(1 for f in facts.values() if "gqPicks" in f),
          "questFaction", len(qf), "foreverNew", len(fn), "randomSuffix items", len(rnd), "version", ver)


if __name__ == "__main__":
    main(sys.argv[1])
