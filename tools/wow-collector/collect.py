import json, re, sys, time, threading, urllib.error, urllib.request, urllib.parse, os
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
from seeds import SEEDS, NAMED, DISCOVER

UA = {"User-Agent": "wow-rogue-bis-collector/1.0 (personal, low-rate)"}
OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)
CACHE = os.path.join(OUT, "cache")
os.makedirs(CACHE, exist_ok=True)


# Politeness: Wowhead already returned 403 to bursts of requests. Every network call goes
# through a global lock with a minimum interval; a 403 trips a per-host circuit breaker so
# the rest of the run uses only the local cache. WOWHEAD_OFFLINE=1 never touches the network.
MIN_INTERVAL = float(os.environ.get("WOWHEAD_MIN_INTERVAL", "1.5"))
OFFLINE = os.environ.get("WOWHEAD_OFFLINE") == "1"
_lock = threading.Lock()
_last = [0.0]
_blocked = set()


def get(url, key):
    p = os.path.join(CACHE, key + ".json")
    if os.path.exists(p):
        return json.load(open(p))
    host = urllib.parse.urlparse(url).netloc
    if OFFLINE or host in _blocked:
        return None
    for attempt in range(3):
        try:
            with _lock:
                wait = _last[0] + MIN_INTERVAL - time.time()
                if wait > 0:
                    time.sleep(wait)
                _last[0] = time.time()
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                d = json.loads(r.read().decode())
            json.dump(d, open(p, "w"))
            return d
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                print(f"[wowhead] {e.code} from {host}; using cache only for this host", file=sys.stderr)
                _blocked.add(host)
                return None
            time.sleep(1 + attempt)
        except Exception:
            time.sleep(1 + attempt)
    return None


def search(q):
    return get(
        "https://www.wowhead.com/forever/search/suggestions-template?q=" + urllib.parse.quote(q),
        "s_" + re.sub(r"\W", "_", q),
    )


def tooltip(i):
    return get(f"https://nether.wowhead.com/tooltip/item/{i}?dataEnv=16&locale=0", f"t_{i}")


def pin_source(desc):
    d = (desc or "").lower()
    s = []
    if "crafted" in d: s.append("craft")
    if "quest reward" in d: s.append("quest")
    if "sold by" in d or "purchased" in d: s.append("vendor")
    if "drops from" in d or "dropped" in d or "drop" in d: s.append("drop")
    return s


def text(t):
    t = re.sub(r"<!--.*?-->", "", t)
    t = re.sub(r"<br\s*/?>|</tr>|</table>|</div>|</td>|</th>", "\n", t)
    t = re.sub(r"<[^>]+>", "", t)
    t = t.replace("&nbsp;", " ").replace("&#39;", "'").replace("&quot;", '"').replace("&amp;", "&")
    return [l.strip() for l in t.split("\n") if l.strip()]


SLOTS = {
    "Head": "head", "Neck": "neck", "Shoulder": "shoulder", "Back": "back", "Chest": "chest",
    "Robe": "chest", "Wrist": "wrist", "Hands": "hands", "Waist": "waist", "Legs": "legs",
    "Feet": "feet", "Finger": "finger", "Trinket": "trinket", "One-Hand": "one-hand",
    "Main Hand": "main-hand", "Off Hand": "off-hand", "Ranged": "ranged", "Thrown": "ranged",
    "Two-Hand": "two-hand", "Held In Off-hand": "held", "Shirt": "shirt", "Tabard": "tabard",
    "Relic": "relic", "Projectile": "ammo",
}
SUBS = ["Cloth", "Leather", "Mail", "Plate", "Dagger", "Sword", "Mace", "Axe", "Fist Weapon",
        "Bow", "Gun", "Crossbow", "Thrown", "Shield", "Polearm", "Staff", "Wand", "Idol", "Libram", "Totem", "Miscellaneous"]

STAT_RE = [
    (r"^\+(\d+) Agility", "agi"), (r"^\+(\d+) Strength", "str"), (r"^\+(\d+) Stamina", "sta"),
    (r"^\+(\d+) Intellect", "int"), (r"^\+(\d+) Spirit", "spi"),
    (r"Improves your chance to hit by ([\d.]+)%", "hit"),
    (r"Improves your chance to get a critical strike by ([\d.]+)%", "crit"),
    (r"^Equip: \+(\d+) Attack Power\.?$", "ap"),
    (r"^Equip: \+(\d+) Attack Power, doubled against", "ap"),
    (r"^Equip: \+(\d+) ranged Attack Power", "rap"),
    (r"[Ee]xpertise[^\d]*by (\d+)", "exp"),
    (r"^Equip: \+(\d+) Expertise", "exp"),
    (r"Increases your expertise by (\d+)", "exp"),
    (r"reduces the chance (?:for )?your attacks (?:to be|being) (?:dodged|parried)[^\d]*by ([\d.]+)%", "exppct"),
    (r"Reduces chance to be Dodged or Parried by ([\d.]+)%", "exppct"),
    (r"Increases your effective stealth level by (\d+)", "stealth"),
    (r"Increases your attack speed by ([\d.]+)%", "haste"),
    (r"Increases (?:your )?(?:melee |attack )?haste[^\d]*by ([\d.]+)%", "haste"),
    (r"Increased Daggers \+(\d+)", "skill_dagger"), (r"Increased Swords \+(\d+)", "skill_sword"),
    (r"Increased Maces \+(\d+)", "skill_mace"), (r"Increased Fist Weapons \+(\d+)", "skill_fist"),
    (r"Increased Bows \+(\d+)", "skill_ranged"), (r"Increased Guns \+(\d+)", "skill_ranged"),
    (r"Increased Crossbows \+(\d+)", "skill_ranged"),
    (r"Increases your chance to Dodge an attack by ([\d.]+)%", "dodge"),
    (r"Increases your chance to dodge an attack by ([\d.]+)%", "dodge"),
    (r"armor penetration[^\d]*(\d+)|Your attacks ignore (\d+) of your opponent's armor", "arpen"),
]


def parse(i, d):
    lines = text(d["tooltip"])
    raw = d["tooltip"]
    it = {"id": i, "name": d["name"], "quality": d.get("quality"), "icon": d.get("icon")}
    m = re.search(r"<!--ilvl-->(\d+)", raw); it["ilvl"] = int(m.group(1)) if m else None
    m = re.search(r"<!--rlvl-->(\d+)", raw); it["reqLevel"] = int(m.group(1)) if m else None
    if it["reqLevel"] is None:
        m = re.search(r"<!--i\?\d+:\d+:\d+:(\d+)-->", raw)
        if m and int(m.group(1)) > 1:
            it["reqLevel"] = int(m.group(1))
    # slot/sub
    m = re.search(r"<table width=\"100%\"><tr><td>([^<]+)</td><th>(?:<!--scstart[^>]*-->)?(?:<span[^>]*>)?([^<]*)", raw)
    slot = sub = None
    if m:
        slot, sub = m.group(1).strip(), m.group(2).strip()
    else:
        for k in SLOTS:
            if re.search(r">" + re.escape(k) + r"<", raw) or re.search(r"-->" + re.escape(k) + r"<", raw):
                slot = k; break
    it["slotRaw"] = slot; it["subclass"] = sub or None
    it["slot"] = SLOTS.get(slot or "", None)
    m = re.search(r"(\d+)\s*-\s*(\d+) Damage", " ".join(lines))
    if m:
        it["dmgMin"], it["dmgMax"] = int(m.group(1)), int(m.group(2))
    m = re.search(r"Speed ([\d.]+)", " ".join(lines))
    if m: it["speed"] = float(m.group(1))
    m = re.search(r"\(([\d.]+) damage per second\)", " ".join(lines))
    if m: it["dps"] = float(m.group(1))
    m = re.search(r"(\d+) Armor", " ".join(lines))
    if m: it["armor"] = int(m.group(1))
    stats, other, sets = {}, [], []
    for l in lines:
        hit = False
        if re.match(r"^\(\d\) Set", l):
            sets.append(l); continue
        for rx, k in STAT_RE:
            mm = re.search(rx, l)
            if mm:
                v = float(next(g for g in mm.groups() if g))
                stats[k] = round(stats.get(k, 0) + v, 2); hit = True; break
        if not hit and (l.startswith("Equip:") or l.startswith("Use:") or l.startswith("Chance on hit:")):
            other.append(l)
    it["stats"] = stats
    it["effects"] = other
    it["setBonuses"] = sets
    m = re.search(r"Dropped by: ([^<]+)</div>", raw)
    it["droppedBy"] = m.group(1).strip() if m else None
    m = re.search(r"Drop Chance: ([\d.]+)%", raw)
    it["dropChance"] = float(m.group(1)) if m else None
    it["classes"] = re.findall(r"Classes: ([^<]+)", " ".join(lines))
    m = re.search(r"Requires ([^<\n]+ - (?:Friendly|Honored|Revered|Exalted))", "\n".join(lines))
    it["reqRep"] = m.group(1) if m else None
    it["unique"] = any(l.startswith("Unique") for l in lines)
    m = re.search(r"item-set=(\d+)", raw)
    it["itemSet"] = int(m.group(1)) if m else None
    it["bind"] = "BoP" if "Binds when picked up" in raw else ("BoE" if "Binds when equipped" in raw else None)
    return it


def main():
    meta = {}  # id -> list of source records
    def add(i, rec):
        meta.setdefault(i, []).append(rec)
    for (i, st, det, zone, fac, ref) in SEEDS:
        add(i, {"type": st, "detail": det, "zone": zone, "faction": fac, "ref": ref})
    for (name, st, det, zone, fac, ref) in NAMED:
        r = search(name)
        if not r: print("search fail", name); continue
        hits = [x for x in r["results"] if x["type"] == 3 and x["name"].lower() == name.lower()]
        if not hits: print("not found", name); continue
        for h in hits[:2]:
            add(h["id"], {"type": st or (pin_source(h.get("pinDescription")) or [None])[0], "detail": det, "zone": zone, "faction": fac, "ref": ref, "pin": h.get("pinDescription")})
    pins = {}
    def disc(q):
        return q, search(q)
    with ThreadPoolExecutor(8) as ex:
        for q, r in ex.map(disc, DISCOVER):
            if not r: continue
            for h in r["results"]:
                if h["type"] != 3: continue
                pins[h["id"]] = h.get("pinDescription")
                if h["id"] not in meta:
                    add(h["id"], {"type": None, "detail": None, "zone": None, "faction": None, "ref": "discover", "pin": h.get("pinDescription")})
    ids = sorted(meta)
    with ThreadPoolExecutor(10) as ex:
        tts = dict(zip(ids, ex.map(tooltip, ids)))
    items = []
    for i in ids:
        d = tts[i]
        if not d or "tooltip" not in d:
            print("no tooltip", i); continue
        it = parse(i, d)
        it["sources"] = meta[i]
        it["pin"] = pins.get(i) or next((s.get("pin") for s in meta[i] if s.get("pin")), None)
        items.append(it)
    json.dump(items, open(os.path.join(OUT, "raw_items.json"), "w"), indent=1)
    print("items", len(items))


if __name__ == "__main__":
    main()
