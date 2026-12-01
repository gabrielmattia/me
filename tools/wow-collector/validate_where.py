"""Validate the "where to get it" data written by build_where.py (read-only, offline).

Usage: python3 -I validate_where.py [where_dir] [items_dir] [--json out/validate_where_report.json]

Errors (exit 1):
  - every id referenced by a slot file / quest / instance exists in quests.json / npcs.json / instances.json
  - quest chains (chain, chainHorde) are acyclic, contain only known quests, never contain the quest itself
    and are in a valid order (each step's required prereqs appear before it)
  - every prereq (pre / preAll) of a full (non-stub) quest is present in quests.json
  - usedIn: each quest exists as a full (non-stub) quest whose chain is resolved; rewardItems exist in the
    catalogue or in npcs.json items; rewardVia only "sibling" / "name"
  - the pre/preAll graph over quests.json has no cycle
  - slot files only contain ids that exist in the matching items/<slot>.json
  - coordinates are within 0..100, zones referenced have a name in index.zones
Warnings: quests without starter NPC/object/item, NPCs without coordinates (non-instance), stubs.
Prints coverage by source type of the catalogue (same definitions as build_where's report).
"""
import json
import os
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.join(HERE, "..", "..", "src", "components", "wow-rogue-bis", "data")
SHARED = {"index.json", "quests.json", "npcs.json", "instances.json"}


def pct(a, b):
    return f"{100 * a / b:.1f}%" if b else "-"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    wdir = os.path.abspath(args[0]) if args else os.path.join(BASE, "where")
    idir = os.path.abspath(args[1]) if len(args) > 1 else os.path.join(BASE, "items")
    jout = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else os.path.join(HERE, "out", "validate_where_report.json")
    errors, warns = [], []
    index = json.load(open(os.path.join(wdir, "index.json")))
    quests = {int(k): v for k, v in json.load(open(os.path.join(wdir, "quests.json"))).items()}
    ent = json.load(open(os.path.join(wdir, "npcs.json")))
    npcs = {int(k): v for k, v in ent["npcs"].items()}
    objs = {int(k): v for k, v in ent["objects"].items()}
    items_ref = {int(k): v for k, v in ent["items"].items()}
    insts = json.load(open(os.path.join(wdir, "instances.json")))
    zones = {int(k) for k in index["zones"]}
    cat_index = json.load(open(os.path.join(idir, "index.json")))

    def need(cond, msg):
        if not cond:
            errors.append(msg)

    def check_zone(z, ctx):
        if z is not None and z not in zones:
            errors.append(f"{ctx}: zone {z} without name")

    def check_pts(pts, ctx):
        for p in pts or []:
            if not (len(p) == 2 and 0 <= p[0] <= 100 and 0 <= p[1] <= 100):
                errors.append(f"{ctx}: bad coord {p}")

    # --- slot files
    where, catalog = {}, {}
    for slot, fn in cat_index["files"].items():
        arr = json.load(open(os.path.join(idir, fn)))
        ids = {o["id"] for o in arr}
        for o in arr:
            catalog[o["id"]] = o
        p = os.path.join(wdir, fn)
        if not os.path.exists(p):
            errors.append(f"missing where/{fn}")
            continue
        data = json.load(open(p))
        need(len(data) == index["counts"].get(slot), f"{fn}: count {len(data)} != index {index['counts'].get(slot)}")
        for k, w in data.items():
            iid = int(k)
            need(iid in ids, f"{fn}: item {iid} not in items/{fn}")
            where[iid] = w

            def chk(w, ctx):
                for q in w.get("quests", []):
                    need(q in quests, f"{ctx}: quest {q} missing")
                for d in w.get("drops", []):
                    need(d["npc"] in npcs, f"{ctx}: npc {d['npc']} missing")
                    if "chance" in d:
                        need(0 < d["chance"] <= 100, f"{ctx}: chance {d['chance']}")
                for v in w.get("vendors", []):
                    need(v in npcs, f"{ctx}: vendor {v} missing")
                for o in w.get("objects", []):
                    need(o in objs, f"{ctx}: object {o} missing")
                for c in w.get("containers", []):
                    need(c in items_ref, f"{ctx}: container {c} missing")
                for z in w.get("dropZones", []):
                    check_zone(z["zone"], ctx)
            chk(w, f"{fn}:{iid}")
            for q in w.get("usedIn", []):
                need(q in quests and not quests[q].get("stub"), f"{fn}:{iid}: usedIn quest {q} missing or stub")
            if "usedIn" in w:
                need(w["usedIn"] == sorted(set(w["usedIn"])) and w["usedIn"], f"{fn}:{iid}: usedIn not sorted/unique")
            if w.get("recipe"):
                need(w["recipe"]["item"] in items_ref, f"{fn}:{iid}: recipe item missing")
                chk(w["recipe"], f"{fn}:{iid}:recipe")

    # --- quests
    for qid, q in quests.items():
        ctx = f"quest {qid}"
        need(bool(q.get("name")), f"{ctx}: no name")
        check_zone(q.get("zone"), ctx)
        if q.get("stub"):
            continue
        for i in q.get("rewardItems", []):
            need(i in catalog or i in items_ref, f"{ctx}: reward item {i} missing")
        need(q.get("rewardVia") in (None, "sibling", "name"), f"{ctx}: rewardVia {q.get('rewardVia')}")
        need(not q.get("rewardVia") or q.get("rewardItems"), f"{ctx}: rewardVia without rewardItems")
        st = q.get("start") or {}
        for n in st.get("npcs", []) + (q.get("end") or {}).get("npcs", []):
            need(n in npcs, f"{ctx}: npc {n} missing")
        for o in st.get("objects", []) + (q.get("end") or {}).get("objects", []):
            need(o in objs, f"{ctx}: object {o} missing")
        for i in st.get("items", []):
            need(i in items_ref, f"{ctx}: start item {i} missing")
        if not st:
            warns.append(f"{ctx}: no starter")
        for k in ("pre", "preAll"):
            for p in q.get(k, []):
                need(p in quests, f"{ctx}: {k} {p} unresolved")
        for k in ("exclusive",):
            for p in q.get(k, []):
                if p not in quests:
                    warns.append(f"{ctx}: {k} {p} not in quests.json")
        for k in ("chain", "chainHorde"):
            ch = q.get(k)
            if ch is None:
                continue
            need(len(ch) == len(set(ch)), f"{ctx}: {k} has duplicates")
            need(qid not in ch, f"{ctx}: {k} contains itself")
            pos = {c: i for i, c in enumerate(ch)}
            for c in ch:
                need(c in quests, f"{ctx}: {k} step {c} missing")
                cq = quests.get(c, {})
                for p in cq.get("preAll", []):
                    if p in pos:
                        need(pos[p] < pos[c], f"{ctx}: {k} order {p} after {c}")
                if cq.get("pre") and not any(p in pos and pos[p] < pos[c] for p in cq["pre"]):
                    errors.append(f"{ctx}: {k} step {c} has none of its pre {cq['pre']} before it")
            if q.get("pre"):
                need(any(p in pos for p in q["pre"]), f"{ctx}: {k} misses all of pre {q['pre']}")
            for p in q.get("preAll", []):
                need(p in pos, f"{ctx}: {k} misses preAll {p}")

    # cycle check over the whole prereq graph (pre + preAll)
    color = {}

    def dfs(u, stack):
        color[u] = 1
        q = quests.get(u, {})
        for v in q.get("pre", []) + q.get("preAll", []):
            if v not in quests:
                continue
            if color.get(v) == 1:
                errors.append(f"prereq cycle: {stack + [u, v]}")
            elif not color.get(v):
                dfs(v, stack + [u])
        color[u] = 2

    sys.setrecursionlimit(10000)
    for qid in quests:
        if not color.get(qid):
            dfs(qid, [])

    # --- entities
    for nid, n in npcs.items():
        ctx = f"npc {nid}"
        check_zone(n.get("zone"), ctx)
        check_pts(n.get("pts"), ctx)
        need(n.get("inst") is None or n["inst"] in insts, f"{ctx}: instance {n.get('inst')} unknown")
        if not n.get("pts") and not n.get("inst"):
            warns.append(f"{ctx} {n.get('name')}: no coordinates")
    for oid, o in objs.items():
        check_zone(o.get("zone"), f"object {oid}")
        check_pts(o.get("pts"), f"object {oid}")
    for key, i in insts.items():
        ctx = f"instance {key}"
        check_zone(i.get("zone"), ctx)
        for e in i.get("entrances", []):
            check_zone(e["zone"], ctx)
            check_pts([[e["x"], e["y"]]], ctx)
        for w in i.get("wings", []):
            for role in ("bosses", "rare", "summon"):
                for b in w.get(role, []):
                    if isinstance(b, int):
                        need(b in npcs, f"{ctx}: boss {b} missing in npcs.json")
                    else:
                        warns.append(f"{ctx}: unresolved boss {b.get('name')}")
        for b in i.get("dropNpcs", []):
            need(b in npcs, f"{ctx}: npc {b} missing")

    # --- coverage by catalogue source type
    tot, ok = Counter(), Counter()
    for iid, o in catalog.items():
        w = where.get(iid) or {}
        types = {s["type"] for s in o["sources"]}
        if "quest" in types:
            tot["quest"] += 1
            qs = w.get("quests", [])
            if qs and all(q in quests and not quests[q].get("stub") for q in qs):
                ok["quest"] += 1
                if all(all(c in quests for c in quests[q].get("chain", [])) for q in qs):
                    ok["quest_chain"] += 1
                if any(quests[q].get("chain") for q in qs):
                    ok["quest_has_prereqs"] += 1
                if w.get("questsVia") == "name":
                    ok["quest_via_name"] += 1
        if types & {"dungeon", "raid"}:
            tot["instance"] += 1
            if any(npcs[d["npc"]].get("inst") and insts[npcs[d["npc"]]["inst"]].get("entrances")
                   for d in w.get("drops", [])):
                ok["instance"] += 1
                if any(npcs[d["npc"]].get("order") for d in w.get("drops", [])):
                    ok["instance_order"] += 1
                if any(d.get("chance") for d in w.get("drops", [])):
                    ok["instance_chance"] += 1
                if w.get("dropsVia") == "name":
                    ok["instance_via_name"] += 1
        if types & {"drop", "world-drop"}:
            tot["worlddrop"] += 1
            if w.get("drops"):
                ok["worlddrop"] += 1
        if "vendor" in types:
            tot["vendor"] += 1
            if any(npcs[v].get("pts") for v in w.get("vendors", [])):
                ok["vendor"] += 1
            if w.get("vendors"):
                ok["vendor_any"] += 1
        if "craft" in types:
            tot["craft"] += 1
            if w.get("recipe"):
                ok["craft"] += 1
        if w.get("usedIn"):
            ok["usedIn"] += 1
            if any(quests[q].get("rewardItems") for q in w["usedIn"]):
                ok["usedIn_reward"] += 1
        tot["all"] += 1
        if w:
            ok["all"] += 1
    cov = {
        "items_with_where": f"{ok['all']}/{tot['all']} {pct(ok['all'], tot['all'])}",
        "quest_items_with_quest": f"{ok['quest']}/{tot['quest']} {pct(ok['quest'], tot['quest'])}",
        "quest_items_chain_resolved": f"{ok['quest_chain']}/{tot['quest']} {pct(ok['quest_chain'], tot['quest'])}",
        "quest_items_with_prereq_steps": f"{ok['quest_has_prereqs']}/{tot['quest']} {pct(ok['quest_has_prereqs'], tot['quest'])}",
        "quest_items_linked_by_name": ok["quest_via_name"],
        "instance_items_boss_instance_entrance": f"{ok['instance']}/{tot['instance']} {pct(ok['instance'], tot['instance'])}",
        "instance_items_with_boss_order": f"{ok['instance_order']}/{tot['instance']} {pct(ok['instance_order'], tot['instance'])}",
        "instance_items_with_chance": f"{ok['instance_chance']}/{tot['instance']} {pct(ok['instance_chance'], tot['instance'])}",
        "instance_items_linked_by_name": ok["instance_via_name"],
        "worlddrop_items_with_npcs": f"{ok['worlddrop']}/{tot['worlddrop']} {pct(ok['worlddrop'], tot['worlddrop'])}",
        "vendor_items_with_vendor": f"{ok['vendor_any']}/{tot['vendor']} {pct(ok['vendor_any'], tot['vendor'])}",
        "vendor_items_with_coords": f"{ok['vendor']}/{tot['vendor']} {pct(ok['vendor'], tot['vendor'])}",
        "items_with_usedIn": ok["usedIn"],
        "items_with_usedIn_and_reward": ok["usedIn_reward"],
        "quests_with_rewardItems": sum(1 for q in quests.values() if q.get("rewardItems")),
        "quests_reward_via_sibling": sum(1 for q in quests.values() if q.get("rewardVia") == "sibling"),
        "quests_reward_via_name": sum(1 for q in quests.values() if q.get("rewardVia") == "name"),
        "craft_items_with_recipe_item": f"{ok['craft']}/{tot['craft']} {pct(ok['craft'], tot['craft'])}",
    }
    sizes = {fn: os.path.getsize(os.path.join(wdir, fn)) for fn in sorted(os.listdir(wdir)) if fn.endswith(".json")}
    print("## coverage")
    for k, v in cov.items():
        print(f"  {k:<40} {v}")
    print(f"\n## files: {len(sizes)}  total {sum(sizes.values())} bytes; quests {sizes.get('quests.json')} npcs {sizes.get('npcs.json')}")
    wc = Counter(w.split(":")[0].split(" ")[0] for w in warns)
    print(f"\n## warnings: {len(warns)} {dict(wc)}")
    for w in warns[:8]:
        print("  WARN", w)
    print(f"\n## errors: {len(errors)}")
    for e in errors[:40]:
        print("  ERROR", e)
    os.makedirs(os.path.dirname(jout), exist_ok=True)
    with open(jout, "w", encoding="utf-8") as f:
        json.dump({"coverage": cov, "sizes": sizes, "errors": errors, "warnings": warns}, f, ensure_ascii=False, indent=1)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
