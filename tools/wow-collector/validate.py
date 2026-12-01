"""Validate and summarize the multiclass catalogue (src/data/items/*.json).

Usage: python3 validate.py [items_dir=../../src/components/wow-rogue-bis/data/items] [--json out/validate_report.json]
Prints counts by armorType / weaponType / slot / quality / level band / class, % with known
source, % official vs estimated reqLevel, % with faction, and coherence errors. Exit code 1 if
any ERROR was found (warnings do not fail).
"""
import json, os, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else os.path.join(HERE, "..", "..", "src", "components", "wow-rogue-bis", "data", "items")
SLOTS = {"head", "neck", "shoulder", "back", "chest", "wrist", "hands", "waist", "legs", "feet", "finger",
         "trinket", "one-hand", "main-hand", "off-hand", "two-hand", "shield", "held", "ranged", "wand",
         "thrown", "relic"}
ARMOR_SLOTS = {"head", "shoulder", "chest", "wrist", "hands", "waist", "legs", "feet"}
WEAPON_SLOTS = {"one-hand", "main-hand", "off-hand", "two-hand", "ranged", "wand", "thrown"}
SOURCE_TYPES = {"quest", "dungeon", "drop", "world-drop", "vendor", "craft", "reputation", "pvp", "raid", "unknown"}
CLASSES = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]
QUAL = {0: "poor", 1: "common", 2: "uncommon", 3: "rare", 4: "epic", 5: "legendary"}


def pct(a, b):
    return f"{100 * a / b:.1f}%" if b else "-"


def table(title, c, total=None):
    print(f"\n## {title}")
    for k, v in sorted(c.items(), key=lambda x: (-x[1], str(x[0]))):
        print(f"  {str(k):<22} {v:>6}" + (f"  {pct(v, total)}" if total else ""))


def main():
    index = json.load(open(os.path.join(DIR, "index.json")))
    items, errors, warns = [], [], []
    for slot, fn in index["files"].items():
        arr = json.load(open(os.path.join(DIR, fn)))
        if len(arr) != index["counts"][slot]:
            errors.append(f"{fn}: count {len(arr)} != index {index['counts'][slot]}")
        for o in arr:
            if o.get("slot") != slot:
                errors.append(f"{o['id']} in {fn} has slot {o.get('slot')}")
            items.append(o)
    n = len(items)
    ids = Counter(o["id"] for o in items)
    for i, c in ids.items():
        if c > 1:
            errors.append(f"duplicate id {i}")
    for o in items:
        i = f"{o['id']} {o.get('name')}"
        for f in ("id", "name", "quality", "reqLevel", "slot", "sources", "confidence", "stats"):
            if f not in o:
                errors.append(f"{i}: missing {f}")
        if o.get("slot") not in SLOTS:
            errors.append(f"{i}: bad slot {o.get('slot')}")
        if not (1 <= o.get("reqLevel", 0) <= 60):
            errors.append(f"{i}: reqLevel {o.get('reqLevel')}")
        for k, v in (o.get("stats") or {}).items():
            if not isinstance(v, (int, float)):
                errors.append(f"{i}: stat {k}={v!r} not numeric")
            elif v < 0 and k not in ("spi", "agi", "str", "sta", "int"):
                warns.append(f"{i}: negative stat {k}={v}")
            elif k in ("hit", "crit", "dodge", "parry", "block", "haste", "exppct") and v > 10:
                warns.append(f"{i}: suspicious % stat {k}={v}")
        if o["slot"] in ARMOR_SLOTS and not o.get("armorType") and o.get("quality", 0) >= 1:
            warns.append(f"{i}: armor slot without armorType ({o.get('subclass')})")
        if o["slot"] in WEAPON_SLOTS and not o.get("weaponType"):
            errors.append(f"{i}: weapon slot without weaponType")
        if o["slot"] in WEAPON_SLOTS and not o.get("dps"):
            warns.append(f"{i}: weapon without dps")
        if o["slot"] == "relic" and o.get("relicType") not in ("libram", "idol", "totem"):
            errors.append(f"{i}: relic without relicType")
        if not o.get("usableBy"):
            warns.append(f"{i}: usable by no class")
        for s in o.get("sources", []):
            if s.get("type") not in SOURCE_TYPES:
                errors.append(f"{i}: source type {s.get('type')}")
            if s.get("faction") not in (None, "Alliance", "Horde"):
                errors.append(f"{i}: faction {s.get('faction')}")
        li = o.get("levelInfo") or {}
        if o.get("reqLevel", 0) < max(li.get("equip") or 0, li.get("obtain") or 0):
            errors.append(f"{i}: reqLevel below equip/obtain")

    print(f"# Catálogo multiclasse — {n} itens ({DIR})")
    print(f"fetchedAt {index['fetchedAt']}, bytes total {sum(index['bytes'].values()):,}")
    table("Por slot", Counter(o["slot"] for o in items), n)
    table("Por armorType (slots de armadura)", Counter(o.get("armorType") or "—" for o in items if o["slot"] in ARMOR_SLOTS), None)
    table("Por weaponType", Counter(o.get("weaponType") or o.get("relicType") for o in items if o.get("weaponType") or o.get("relicType")))
    table("Por qualidade", Counter(QUAL.get(o["quality"], o["quality"]) for o in items), n)
    bands = Counter()
    for o in items:
        r = o["reqLevel"]
        bands["01-09" if r < 10 else f"{r // 10 * 10:02d}-{r // 10 * 10 + 9:02d}" if r < 60 else "60"] += 1
    table("Por faixa de nível (reqLevel)", bands, n)
    table("Usável por classe (usableBy)", Counter(c for o in items for c in o.get("usableBy", [])), n)
    table("Restrito por classe (Classes:)", Counter(c for o in items for c in o.get("classes", [])))
    table("Tipo da fonte (todas)", Counter(s["type"] for o in items for s in o["sources"]))
    known = sum(1 for o in items if any(s["type"] != "unknown" for s in o["sources"]))
    with_zone = sum(1 for o in items if any(s.get("zone") for s in o["sources"]))
    print(f"\n## Fonte\n  com fonte conhecida   {known:>6}  {pct(known, n)}\n  com zona              {with_zone:>6}  {pct(with_zone, n)}")
    table("Confiança (melhor fonte)", Counter(o["confidence"] for o in items), n)
    off = sum(1 for o in items if (o.get("levelInfo") or {}).get("equipVia") == "a")
    table("Nível: estratégia equip", Counter((o.get("levelInfo") or {}).get("equipVia") for o in items), n)
    table("Nível: estratégia obtain", Counter(((o.get("levelInfo") or {}).get("obtainVia") or "-").split(":")[0] for o in items), n)
    print(f"\n  reqLevel oficial (Requires Level do tooltip): {off} ({pct(off, n)}); estimado/derivado: {n - off} ({pct(n - off, n)})")
    srcs = [s for o in items for s in o["sources"]]
    wf = sum(1 for s in srcs if s.get("faction"))
    itf = sum(1 for o in items if any(s.get("faction") for s in o["sources"]))
    print(f"\n## Facção\n  fontes com facção {wf}/{len(srcs)} ({pct(wf, len(srcs))}); itens com alguma fonte de facção {itf} ({pct(itf, n)})")
    table("Facção das fontes", Counter(s.get("faction") or "ambas/desconhecida" for s in srcs), len(srcs))
    fn = sum(1 for o in items if o.get("foreverNew"))
    bis = sum(1 for o in items if o.get("bis"))
    print(f"\n## Outros\n  itens Forever (id > 200000): {fn} ({pct(fn, n)})\n  itens em listas BiS (wfbis): {bis}\n  random enchant: {sum(1 for o in items if o.get('randomEnchant'))}\n  com set: {sum(1 for o in items if o.get('itemSet'))}")
    print(f"\n## Coerência: {len(errors)} erros, {len(warns)} avisos")
    for e in errors[:40]:
        print("  ERROR", e)
    wc = Counter(w.split(": ", 1)[1].split(" (")[0].split("=")[0] for w in warns)
    for k, v in wc.most_common():
        print(f"  WARN  {v:>5} × {k}")
    if "--json" in sys.argv:
        p = sys.argv[sys.argv.index("--json") + 1]
        json.dump({"n": n, "errors": errors, "warnings": warns}, open(p, "w"), indent=1, ensure_ascii=False)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
