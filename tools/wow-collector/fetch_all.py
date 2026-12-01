"""Multiclass collection run (resumable, safe to interrupt and restart).

Two independent streams, one per host, each rate-limited by net.py (>= 1.5s between requests):
  nether.wowhead.com  item tooltips (stats, slot, type, level...) for every candidate id
  www.wowhead.com     search: quest names (-> quest Level: N and side), guide alternative names
                      (-> item id) and discovery terms (-> extra item ids, mostly Forever-only)
Candidates (out/candidates.json):
  - every item in GearQuest Forever's hunts (data/gq_facts.json, quality >= 1), all 9 classes
  - pre-raid BiS + alternatives of the 37 wowforeverbislist.com spec pages (data/guides_wfbis.json)
    and of the 27 wow.gg Forever spec guides (data/guides_wowgg.json)
  - the rogue catalogue already collected (out/raw_items.json)
  - "New in Forever" ids from GearQuest not in its hunts (data/gq_forever_new.json)
  - armor/weapon items (quality >= 2) found by the discovery searches
Order: uncommon/rare first, then epic, then white, then unknown ids, so a partial run is usable.
Progress: out/fetch_progress.json (rewritten every 50 requests) and stdout.
"""
import json, os, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import net

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
DATA = os.path.join(HERE, "data")

DISCOVER = [
    # Forever dungeons / raids / zones
    "Hall of Thanes", "Ruins of Lordaeron", "Excavation Site", "City of Dalaran", "Drowned City",
    "Krol'dok", "Alcaz Prison", "Blackmaw Hold", "Shaper's Terrace", "Barrow Deeps", "Hyjal Summit",
    "Zephras", "Riverglades", "Thanes", "Lordaeron", "Dalaran", "Alcaz", "Blackmaw", "Shaper",
    "Theramore", "Kul Tiras", "Gilneas", "Stromgarde", "Tol Barad", "Grim Batol", "Karazhan",
    # relics / class-specific / weapon types
    "Libram", "Idol", "Totem", "Wand", "Staff", "Polearm", "Halberd", "Spear", "Glaive", "Shield",
    "Buckler", "Aegis", "Bulwark", "Orb", "Tome", "Scepter", "Rod", "Lantern", "Greatsword",
    "Greataxe", "Maul", "Warhammer", "Claymore", "Throwing Axe", "Throwing Knife", "Bludgeon",
    # caster / healer / tank vocab
    "Robe", "Vestments", "Raiment", "Cowl", "Circlet", "Crown", "Slippers", "Sandals", "Wraps",
    "Mantle", "Amice", "Sash", "Cord", "Breastplate", "Hauberk", "Chain", "Scale", "Plate",
    "Greaves", "Sabatons", "Gauntlets", "Vambraces", "Legplates", "Helm", "Visor", "Faceguard",
    "Pauldrons", "Chestguard", "Coif", "Spellweaver", "Arcane", "Frost", "Fire", "Shadow",
    "Holy", "Nature", "Healing", "Mending", "Restoration", "Divine", "Prophet", "Magister",
    "Sorcerer", "Devout", "Elements", "Five Thunders", "Beaststalker", "Wildheart", "Valor",
    "Lightforge", "Dreadmist", "Battlegear", "Earthshaker", "Felheart", "Cenarion", "Arcanist",
    "Giantstalker", "Lawbringer", "Might", "Vindicator", "Stormcaller", "Ironweave", "Mooncloth",
    "Runecloth", "Felcloth", "Enchanted Thorium", "Imperial Plate", "Dark Iron", "Thorium",
    "Truesilver", "Mithril", "Ornate", "Dragonscale", "Black Dragonscale", "Volcanic",
    "Timbermaw", "Argent Dawn", "Zandalar", "Cenarion Circle", "Hydraxian", "Bloodsail",
    # random-suffix families
    "of the Monkey", "of the Eagle", "of the Owl", "of the Bear", "of the Tiger", "of the Gorilla",
    "of the Boar", "of the Wolf", "of the Whale", "of the Falcon", "of Healing", "of Defense",
    "of Fiery Wrath", "of Frozen Wrath", "of Shadow Wrath", "of Arcane Wrath", "of Nature's Wrath",
    "of Sorcery", "of Power", "of Agility", "of Intellect", "of Spirit", "of Stamina", "of Strength",
    "of Blocking", "of the Sun",
]


def load_json(p, default):
    return json.load(open(p)) if os.path.exists(p) else default


def candidates():
    gq = load_json(os.path.join(DATA, "gq_facts.json"), {"items": {}})["items"]
    guides = load_json(os.path.join(DATA, "guides_wfbis.json"), [])
    raw = load_json(os.path.join(OUT, "raw_items.json"), [])
    fnew = load_json(os.path.join(DATA, "gq_forever_new.json"), [])
    pri = {}

    def add(i, p):
        i = int(i)
        pri[i] = min(pri.get(i, 99), p)

    qrank = {2: 0, 3: 0, 4: 1, 5: 1, 1: 2}
    for k, v in gq.items():
        q = v.get("quality", 1)
        if q >= 1:
            add(k, qrank.get(q, 2))
    for r in guides + load_json(os.path.join(DATA, "guides_wowgg.json"), []):
        if r.get("id"):
            add(r["id"], 0)
    for it in raw:
        add(it["id"], 0)
    for i in fnew:
        add(i, 3)
    return pri


def discovered_ids():
    """Armor/weapon items, quality >= 2, from cached discovery / guide-name searches."""
    out = {}
    names = [r["name"] for r in load_json(os.path.join(DATA, "guides_wfbis.json"), []) if not r.get("id")]
    for q in DISCOVER + names:
        d = net.cached(net.search_key(q))
        if not d or d.get("_missing"):
            continue
        for h in d.get("results", []):
            if h.get("type") == 3 and (h.get("pinBreadcrumb") or [None])[0] in ("Armor", "Weapon") and (h.get("quality") or 0) >= 2:
                out[h["id"]] = q
    return out


def quest_names():
    gq = load_json(os.path.join(DATA, "gq_facts.json"), {"items": {}})["items"]
    qs = {v["questName"] for v in gq.values() if v.get("questName") and v.get("quality", 0) >= 1}
    try:
        from seeds import SEEDS
        for s in SEEDS:
            if s[1] == "quest" and s[2]:
                for part in s[2].split(" / "):
                    qs.add(part.split(" (")[0].strip())
    except Exception:
        pass
    return sorted(qs)


state = {"started": time.strftime("%Y-%m-%d %H:%M:%S"), "tooltip": {}, "search": {}}


def save_state():
    state["net"] = dict(net.stats)
    state["blocked"] = dict(net.blocked)
    state["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
    json.dump(state, open(os.path.join(OUT, "fetch_progress.json"), "w"), indent=1)


def run_tooltips(ids, label):
    todo = [i for i in ids if not os.path.exists(net.cache_path(f"t_{i}"))]
    st = state["tooltip"].setdefault(label, {})
    st.update(total=len(ids), todo=len(todo), done=0)
    for n, i in enumerate(todo, 1):
        if "nether.wowhead.com" in net.blocked:
            st["stopped"] = net.blocked["nether.wowhead.com"]
            break
        net.tooltip(i)
        st["done"] = n
        if n % 50 == 0:
            save_state()
            print(f"[tooltip:{label}] {n}/{len(todo)}", flush=True)
    save_state()


def run_searches(qs, label):
    todo = [q for q in qs if not os.path.exists(net.cache_path(net.search_key(q)))]
    st = state["search"].setdefault(label, {})
    st.update(total=len(qs), todo=len(todo), done=0)
    for n, q in enumerate(todo, 1):
        if "www.wowhead.com" in net.blocked:
            st["stopped"] = net.blocked["www.wowhead.com"]
            break
        net.search(q)
        st["done"] = n
        if n % 50 == 0:
            save_state()
            print(f"[search:{label}] {n}/{len(todo)}", flush=True)
    save_state()


def main():
    pri = candidates()
    ordered = sorted(pri, key=lambda i: (pri[i], -i if i > 200000 else i))
    json.dump({str(i): pri[i] for i in ordered}, open(os.path.join(OUT, "candidates.json"), "w"))
    print("candidates", len(ordered), flush=True)

    def search_stream():
        guide_names = sorted({r["name"] for r in load_json(os.path.join(DATA, "guides_wfbis.json"), []) if not r.get("id")})
        run_searches(guide_names, "guide-names")
        run_searches(DISCOVER, "discover")
        run_searches(quest_names(), "quests")
        # item names still without any source after a build (build_multiclass.py writes this file)
        run_searches(load_json(os.path.join(OUT, "unsourced_names.json"), []), "unsourced")

    t = threading.Thread(target=search_stream)
    t.start()
    run_tooltips(ordered, "candidates")
    t.join()
    extra = [i for i in discovered_ids() if i not in pri]
    print("discovered extra ids", len(extra), flush=True)
    run_tooltips(extra, "discovered")
    cand = json.load(open(os.path.join(OUT, "candidates.json")))
    for i in extra:
        cand[str(i)] = 4
    json.dump(cand, open(os.path.join(OUT, "candidates.json"), "w"))
    save_state()
    print("DONE", json.dumps(state), flush=True)


if __name__ == "__main__":
    main()
