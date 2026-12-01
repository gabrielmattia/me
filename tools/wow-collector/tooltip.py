"""Full parser for Wowhead Forever item tooltips (nether.wowhead.com/tooltip/item/ID?dataEnv=16).

parse(item_id, tooltip_json) -> dict with name, quality, icon, ilvl, reqLevel (official only),
itemClass/subclass ids, armorType, weaponType, slot (normalized), equipSlots, relicType, stats,
damage, effects, set info, classes, bind, unique, reqRep, reqSkill, randomEnchant, droppedBy...
See SCHEMA.md for the meaning of every field and stat key.

Stat semantics (keys match data/class-specs.json statKeys):
  spellPower  bonus to spell DAMAGE for all schools ("damage and healing done by magical spells" N
              -> spellPower N and healing N; "healing by up to N and damage by up to M" -> healing N,
              spellPower M). Healers weight `healing`, casters weight `spellPower`: never both.
  healing     total healing bonus.
  hit / crit  unified (Forever): melee, ranged and spell lines all go to hit/crit; when an item lists
              both a physical and a spell line we keep the max, never the sum.
  armor       base armor + bonus armor (top-level `armor` keeps the base armor only).
"""
import html as _html
import re

ITEM_CLASS = {2: "weapon", 4: "armor"}
ARMOR_SUB = {0: "misc", 1: "cloth", 2: "leather", 3: "mail", 4: "plate", 5: "cosmetic", 6: "shield",
             7: "libram", 8: "idol", 9: "totem"}
WEAPON_SUB = {0: "axe1h", 1: "axe2h", 2: "bow", 3: "gun", 4: "mace1h", 5: "mace2h", 6: "polearm",
              7: "sword1h", 8: "sword2h", 10: "staff", 13: "fist", 14: "misc", 15: "dagger",
              16: "thrown", 17: "spear", 18: "crossbow", 19: "wand", 20: "fishingPole"}
# raw slot text -> normalized slot
SLOT_RAW = {
    "Head": "head", "Neck": "neck", "Shoulder": "shoulder", "Back": "back", "Chest": "chest",
    "Robe": "chest", "Wrist": "wrist", "Hands": "hands", "Waist": "waist", "Legs": "legs",
    "Feet": "feet", "Finger": "finger", "Trinket": "trinket", "One-Hand": "one-hand",
    "Main Hand": "main-hand", "Off Hand": "off-hand", "Two-Hand": "two-hand",
    "Held In Off-hand": "held", "Held In Off-Hand": "held", "Ranged": "ranged", "Thrown": "thrown",
    "Relic": "relic", "Shirt": "shirt", "Tabard": "tabard", "Projectile": "ammo", "Ammo": "ammo",
    "Bag": "bag", "Quiver": "quiver",
}
# normalized slot -> paper-doll slots it can occupy
EQUIP_SLOTS = {
    "head": ["head"], "neck": ["neck"], "shoulder": ["shoulder"], "back": ["back"], "chest": ["chest"],
    "wrist": ["wrist"], "hands": ["hands"], "waist": ["waist"], "legs": ["legs"], "feet": ["feet"],
    "finger": ["finger1", "finger2"], "trinket": ["trinket1", "trinket2"],
    "one-hand": ["mainHand", "offHand"], "main-hand": ["mainHand"], "off-hand": ["offHand"],
    "two-hand": ["mainHand"], "shield": ["offHand"], "held": ["offHand"],
    "ranged": ["ranged"], "wand": ["ranged"], "thrown": ["ranged"], "relic": ["ranged"],
}
EQUIPPABLE = set(EQUIP_SLOTS)

SCHOOLS = {"Fire": "spFire", "Frost": "spFrost", "Shadow": "spShadow", "Arcane": "spArcane",
           "Nature": "spNature", "Holy": "spHoly"}
RES = {"Fire": "resFire", "Frost": "resFrost", "Shadow": "resShadow", "Arcane": "resArcane",
       "Nature": "resNature"}
BASE_STATS = {"Agility": "agi", "Strength": "str", "Stamina": "sta", "Intellect": "int", "Spirit": "spi"}

N = r"(\d+(?:\.\d+)?)"
# (regex, key) or (regex, callable(match)->dict). Matched against each text line with any leading
# "Equip: " removed. First match wins per line.
LINE_RULES = [
    (rf"^([+-]){N} (Agility|Strength|Stamina|Intellect|Spirit)$",
     lambda m: {BASE_STATS[m.group(3)]: (-1 if m.group(1) == "-" else 1) * float(m.group(2))}),
    (rf"^\+{N} Armor$", "armorBonus"),
    (rf"^\+{N} (Fire|Frost|Shadow|Arcane|Nature) Resistance$", lambda m: {RES[m.group(2)]: float(m.group(1))}),
    (rf"^\+{N} All Resistances?\.?$", lambda m: {k: float(m.group(1)) for k in RES.values()}),
    (rf"^\+{N} Block Value\.?$", "blockValue"),
    (rf"^{N} Block$", "blockValue"),
    (rf"^Increases the block value of your shield by {N}\.?$", "blockValue"),
    (rf"^Increases your chance to block attacks with a shield by {N}%\.?$", "block"),
    (rf"^Increases your chance to [Pp]arry an attack by {N}%\.?$", "parry"),
    (rf"^Increases your chance to [Dd]odge an attack by {N}%\.?$", "dodge"),
    (rf"^Increased Defense \+{N}\.?$", "defense"),
    (rf"^\+{N} Defense( Rating)?\.?$", "defense"),
    (rf"^Improves your chance to hit with spells by {N}%\.?$", "_spellHit"),
    (rf"^Improves your chance to get a critical strike with spells by {N}%\.?$", "_spellCrit"),
    (rf"^Improves your chance to hit(?: with all spells and attacks)? by {N}%\.?$", "hit"),
    (rf"^Improves your chance to get a critical strike(?: with all spells and attacks)? by {N}%\.?$", "crit"),
    (rf"^Increases your (?:melee and ranged )?attack speed by {N}%\.?$", "haste"),
    (rf"^Increases (?:your )?(?:melee |attack |spell casting |casting )?(?:and spell )?(?:haste|speed)[^\d]*by {N}%\.?$", "haste"),
    (rf"^Increases your haste by {N}%\.?$", "haste"),
    (rf"^Reduces (?:the )?chance (?:for your attacks )?to be [Dd]odged or [Pp]arried by {N}%\.?$", "exppct"),
    (rf"^Reduces the chance (?:for )?your attacks (?:to be|being) (?:dodged|parried)[^\d]*by {N}%\.?$", "exppct"),
    (rf"^Increases your expertise by {N}%\.?$", "exppct"),
    (rf"^(?:\+{N} Expertise|Increases your expertise(?: rating)? by {N})\.?$", "expertise"),
    (rf"^Your attacks ignore {N} of (?:your opponent's|the target's) armor\.?$", "arpen"),
    (rf"^\+{N} Armor Penetration\.?$", "arpen"),
    (rf"^\+{N} Attack Power in Cat, Bear,.*forms? only\.?$", "feralAp"),
    (rf"^\+{N} Attack Power(?:\.|, doubled against .*)?$", "ap"),
    (rf"^\+{N} Weapon Damage\.?$", "weaponDamage"),
    (rf"^Increases damage done by magical spells and effects by up to {N}\.?$", "spellPower"),
    (rf"^\+{N} ranged Attack Power\.?$", "rap"),
    (rf"^Increases damage and healing done by magical spells and effects by up to {N}\.?$",
     lambda m: {"spellPower": float(m.group(1)), "healing": float(m.group(1))}),
    (rf"^Increases healing done by (?:spells and effects by )?up to {N} and damage done by up to {N} for all magical spells and effects\.?$",
     lambda m: {"healing": float(m.group(1)), "spellPower": float(m.group(2))}),
    (rf"^Increases healing done by (?:magical )?(?:spells and effects )?(?:by )?up to {N}\.?$", "healing"),
    (rf"^Increases damage done by (Fire|Frost|Shadow|Arcane|Nature|Holy) spells and effects by up to {N}\.?$",
     lambda m: {SCHOOLS[m.group(1)]: float(m.group(2))}),
    (rf"^\+{N} (Fire|Frost|Shadow|Arcane|Nature|Holy) Spell Damage\.?$", lambda m: {SCHOOLS[m.group(2)]: float(m.group(1))}),
    (rf"^\+{N} Spell (?:Damage|Power)(?: and Healing)?\.?$", lambda m: {"spellPower": float(m.group(1)), "healing": float(m.group(1))}),
    (rf"^\+{N} Healing(?: Spells)?\.?$", "healing"),
    (rf"^Restores {N} mana per 5 sec\.?$", "mp5"),
    (rf"^\+{N} mana every 5 sec\.?$", "mp5"),
    (rf"^Restores {N} health per 5 sec\.?$", "hp5"),
    (rf"^Restores {N} health every 5 sec\.?$", "hp5"),
    (rf"^(?:Your spells pierce {N} Magical Resistance|Decreases the magical resistances of your spell targets by {N})\.?$", "spellPen"),
    (rf"^Increases your effective stealth level by {N}\.?$", "stealth"),
    (rf"^Increased ([A-Za-z\- ]+?) \+{N}\.?$", "_skill"),
]
_RULES = [(re.compile(rx), k) for rx, k in LINE_RULES]
SKILL_KEYS = {"Daggers": "skill_dagger", "Swords": "skill_sword", "Two-handed Swords": "skill_sword2h",
              "Maces": "skill_mace", "Two-handed Maces": "skill_mace2h", "Axes": "skill_axe",
              "Two-handed Axes": "skill_axe2h", "Fist Weapons": "skill_fist", "Bows": "skill_ranged",
              "Guns": "skill_ranged", "Crossbows": "skill_ranged", "Polearms": "skill_polearm",
              "Staves": "skill_staff", "Thrown": "skill_ranged", "Feral Combat": "skill_feral",
              "Defense": "defense"}


def text_lines(t):
    t = re.sub(r"<!--.*?-->", "", t)
    t = re.sub(r"<br\s*/?>|</?tr>|</?table[^>]*>|</div>|</?td>|</?th>|<div[^>]*>", "\n", t)
    t = re.sub(r"<[^>]+>", "", t)
    t = _html.unescape(t).replace("\xa0", " ")
    return [re.sub(r"\s+", " ", l).strip() for l in t.split("\n") if l.strip()]


def _num(x):
    return int(x) if float(x).is_integer() else round(float(x), 2)


def parse(item_id, d):
    raw = d["tooltip"]
    lines = text_lines(raw)
    joined = "\n".join(lines)
    it = {"id": item_id, "name": d.get("name"), "quality": d.get("quality"), "icon": d.get("icon")}
    m = re.search(r"<!--ilvl-->(\d+)", raw)
    it["ilvl"] = int(m.group(1)) if m else None
    m = re.search(r"<!--rlvl-->(\d+)", raw) or re.search(r"<!--i\?\d+:\d+:\d+:(\d+)-->", raw)
    it["reqLevel"] = int(m.group(1)) if m and int(m.group(1)) > 1 else None

    # class / subclass / slot
    m = re.search(r"<!--scstart(-?\d+):(-?\d+)-->", raw)
    cls_id, sub_id = (int(m.group(1)), int(m.group(2))) if m else (None, None)
    it["itemClass"] = ITEM_CLASS.get(cls_id, cls_id)
    it["itemSubclass"] = sub_id
    m = re.search(r'<table width="100%"><tr><td>([^<]+)</td><th>', raw)
    slot_raw = m.group(1).strip() if m else None
    if slot_raw is None:
        for k in SLOT_RAW:
            if re.search(r"(?:>|-->)" + re.escape(k) + r"<", raw):
                slot_raw = k
                break
    it["slotRaw"] = slot_raw
    armor_type = weapon_type = relic = None
    if cls_id == 4 and sub_id is not None and sub_id >= 0:
        sub = ARMOR_SUB.get(sub_id)
        if sub in ("cloth", "leather", "mail", "plate"):
            armor_type = sub
        elif sub in ("libram", "idol", "totem"):
            relic = sub
        elif sub == "shield":
            weapon_type = "shield"
    elif cls_id == 2:
        weapon_type = WEAPON_SUB.get(sub_id, f"sub{sub_id}")
    it["armorType"] = armor_type
    it["weaponType"] = weapon_type
    it["relicType"] = relic
    m = re.search(r'<!--scstart[^>]*--><span class="q1">([^<]*)</span>', raw)
    it["subclass"] = (m.group(1).strip() if m else None) or None

    slot = SLOT_RAW.get(slot_raw or "")
    if weapon_type == "shield":
        slot = "shield"
    elif weapon_type == "wand":
        slot = "wand"
    elif weapon_type == "thrown":
        slot = "thrown"
    elif relic:
        slot = "relic"
    it["slot"] = slot
    it["equipSlots"] = EQUIP_SLOTS.get(slot, [])
    it["twoHanded"] = slot == "two-hand"

    # weapon damage
    m = re.search(r"(\d+) - (\d+)(?: (\w+))? Damage", joined)
    if m and (cls_id == 2 or "Speed" in joined):
        it["dmgMin"], it["dmgMax"] = int(m.group(1)), int(m.group(2))
        if m.group(3) and m.group(3) not in ("Damage",):
            it["dmgSchool"] = m.group(3)
        m2 = re.search(r"\+\s?(\d+) - (\d+) (\w+) Damage", joined)
        if m2:
            it["dmgBonus"] = {"min": int(m2.group(1)), "max": int(m2.group(2)), "school": m2.group(3)}
    if "dmgMin" in it and it["weaponType"] is None and slot in ("one-hand", "main-hand", "off-hand", "two-hand", "ranged"):
        it["weaponType"] = "misc"  # tools / unclassified weapons (Skinning Knife...): any class
    m = re.search(r"Speed ([\d.]+)", joined)
    if m and "dmgMin" in it:
        it["speed"] = float(m.group(1))
    m = re.search(r"\(([\d.]+) damage per second\)", joined)
    if m:
        it["dps"] = float(m.group(1))
    m = re.search(r"<!--amr-->(\d+) Armor", raw) or re.search(r"(?:^|\n)(\d+) Armor(?:\n|$)", joined)
    it["armor"] = int(m.group(1)) if m else None

    stats, effects, sets, unparsed = {}, [], [], []
    spell_hit = spell_crit = 0.0
    in_set_list = False
    for l in lines:
        if re.match(r"^\(\d\) Set ?:", l):
            sets.append(re.sub(r"\s*\(Proc chance: [^)]*\)", "", l))
            continue
        body = l[len("Equip: "):] if l.startswith("Equip: ") else l
        cond = re.match(r"^(.*?\.) This effect is (?:doubled|tripled) .*$", body)
        if cond:  # zone-conditional bonus: count the base value, keep the text as an effect
            body = cond.group(1)
            effects.append(l)
        hit_rule = False
        for rx, k in _RULES:
            mm = rx.match(body)
            if not mm:
                continue
            if k == "_skill":
                sk = SKILL_KEYS.get(mm.group(1).strip())
                if not sk:
                    break  # profession skill (Herbalism...) -> effect text
                stats[sk] = stats.get(sk, 0) + float(mm.group(2))
            elif k == "_spellHit":
                spell_hit += float(mm.group(1))
            elif k == "_spellCrit":
                spell_crit += float(mm.group(1))
            elif callable(k):
                for kk, vv in k(mm).items():
                    stats[kk] = stats.get(kk, 0) + vv
            else:
                v = next(g for g in mm.groups() if g is not None and re.fullmatch(N, g))
                stats[k] = stats.get(k, 0) + float(v)
            hit_rule = True
            break
        if hit_rule:
            continue
        if l.startswith(("Equip:", "Use:", "Chance on hit:")):
            effects.append(l)
    if spell_hit:
        stats["hit"] = max(stats.get("hit", 0), spell_hit)
    if spell_crit:
        stats["crit"] = max(stats.get("crit", 0), spell_crit)
    if "armorBonus" in stats or it["armor"]:
        stats["armor"] = (it["armor"] or 0) + stats.pop("armorBonus", 0)
    if weapon_type == "shield" and it["armor"] is None:
        pass
    it["stats"] = {k: _num(v) for k, v in sorted(stats.items()) if v}
    it["effects"] = effects
    it["setBonuses"] = sets
    m = re.search(r'item-set=(\d+)(?:/[^"]*)?"[^>]*>([^<]+)</a>', raw)
    it["itemSet"] = int(m.group(1)) if m else None
    it["setName"] = _html.unescape(m.group(2)) if m else None
    it["setItems"] = [int(x) for x in re.findall(r"<!--si(\d+)-->", raw)]
    m = re.search(r"Dropped by: ([^<]+)</div>", raw)
    it["droppedBy"] = _html.unescape(m.group(1).strip()) if m else None
    m = re.search(r"Drop Chance: ([\d.]+)%", raw)
    it["dropChance"] = float(m.group(1)) if m else None
    m = re.search(r"Classes: ([^\n]+)", joined)
    it["classes"] = [c.strip().lower().replace(" ", "") for c in m.group(1).split(",")] if m else []
    m = re.search(r"Races: ([^\n]+)", joined)
    it["races"] = [c.strip() for c in m.group(1).split(",")] if m else []
    m = re.search(r"Requires (.+?) - (Friendly|Honored|Revered|Exalted)", joined)
    it["reqRep"] = {"faction": m.group(1).strip(), "standing": m.group(2)} if m else None
    m = re.search(r"Requires ((?!Level)[A-Z][A-Za-z ]+) \((\d+)\)", joined)
    it["reqSkill"] = {"skill": m.group(1).strip(), "value": int(m.group(2))} if m else None
    it["unique"] = bool(re.search(r"(?:^|\n)Unique(?:-Equipped)?(?:\n|$|\s\()", joined))
    it["bind"] = ("BoP" if "Binds when picked up" in raw else "BoE" if "Binds when equipped" in raw
                  else "BoU" if "Binds when used" in raw else "Quest" if "Quest Item" in raw else None)
    it["randomEnchant"] = "Random enchantment" in joined
    return it
