import rawSpecs from "./class-specs.json";
import type {
	ArmorType,
	ClassDef,
	ClassId,
	ClassSpecsFile,
	RelicType,
	Role,
	SpecDef,
	WeaponType,
} from "./types";

export const CLASS_SPECS = rawSpecs as unknown as ClassSpecsFile;
export const CLASSES: Array<ClassDef> = CLASS_SPECS.classes;

export const DEFAULT_CLASS: ClassId = "rogue";
export const DEFAULT_SPEC = "subtlety";

export const CLASS_BY_ID = new Map<ClassId, ClassDef>(
	CLASSES.map((c) => [c.id, c]),
);

export function getClass(id: string): ClassDef {
	return CLASS_BY_ID.get(id as ClassId) ?? CLASS_BY_ID.get(DEFAULT_CLASS)!;
}

export function getSpec(cls: ClassDef, specId: string): SpecDef {
	return cls.specs.find((s) => s.id === specId) ?? cls.specs[0]!;
}

export const ROLE_LABEL: Record<Role, string> = {
	tank: "Tank",
	healer: "Healer",
	melee: "Melee DPS",
	ranged: "Ranged DPS",
	caster: "Caster DPS",
};

/* ---------- armor ---------- */

export const ARMOR_TIER: Record<ArmorType, number> = {
	cloth: 0,
	leather: 1,
	mail: 2,
	plate: 3,
};

export const ARMOR_LABEL: Record<ArmorType, string> = {
	cloth: "Tecido",
	leather: "Couro",
	mail: "Malha",
	plate: "Placa",
};

/** Best armor type the class can wear at this level (plate/mail unlock at 40). */
export function preferredArmor(cls: ClassDef, level: number): ArmorType {
	const a = cls.armor;
	if (a.upgradeTo && a.upgradeAt != null && level >= a.upgradeAt)
		return a.upgradeTo;
	return a.base;
}

/* ---------- weapons ---------- */

const WEAPON_KEY: Record<string, WeaponType> = {
	"1h-axe": "axe1h",
	"2h-axe": "axe2h",
	"1h-mace": "mace1h",
	"2h-mace": "mace2h",
	"1h-sword": "sword1h",
	"2h-sword": "sword2h",
	dagger: "dagger",
	fist: "fist",
	polearm: "polearm",
	staff: "staff",
	bow: "bow",
	gun: "gun",
	crossbow: "crossbow",
	thrown: "thrown",
	wand: "wand",
};

export const WEAPON_LABEL: Record<WeaponType, string> = {
	dagger: "Adaga",
	fist: "Punho",
	axe1h: "Machado 1H",
	axe2h: "Machado 2H",
	mace1h: "Maça 1H",
	mace2h: "Maça 2H",
	sword1h: "Espada 1H",
	sword2h: "Espada 2H",
	polearm: "Haste (polearm)",
	staff: "Cajado",
	spear: "Lança",
	bow: "Arco",
	gun: "Arma de fogo",
	crossbow: "Besta",
	thrown: "Arremesso",
	wand: "Varinha",
	shield: "Escudo",
	misc: "Diversos",
};

export interface WeaponRule {
	type: WeaponType;
	/** minimum level (polearm 20) */
	level: number;
	note: string | null;
}

const weaponCache = new Map<ClassId, Map<WeaponType, WeaponRule>>();

/**
 * Parses class.weapons strings like "polearm(20) (NOVO no Forever)" or
 * "2h-axe (baseline no Forever)" into a map weaponType → rule.
 */
export function weaponRules(cls: ClassDef): Map<WeaponType, WeaponRule> {
	const hit = weaponCache.get(cls.id);
	if (hit) return hit;
	const m = new Map<WeaponType, WeaponRule>();
	for (const raw of cls.weapons) {
		const match = /^([a-z0-9-]+)(?:\((\d+)\))?\s*(?:\((.+)\))?/i.exec(
			raw.trim(),
		);
		if (!match) continue;
		const type = WEAPON_KEY[match[1]!.toLowerCase()];
		if (!type) continue;
		// polearms require level 20 for everyone in Forever
		const level = match[2] ? Number(match[2]) : type === "polearm" ? 20 : 1;
		m.set(type, { type, level, note: match[3] ?? null });
	}
	if (m.has("polearm") && !m.has("spear"))
		m.set("spear", { type: "spear", level: 20, note: null });
	m.set("misc", { type: "misc", level: 1, note: null });
	if (cls.shield) m.set("shield", { type: "shield", level: 1, note: null });
	weaponCache.set(cls.id, m);
	return m;
}

/** Level from which the class can dual wield (null = never). */
export function dualWieldLevel(cls: ClassDef): number | null {
	return typeof cls.dualWield === "number" ? cls.dualWield : null;
}

export type RangedKind = "ranged" | "wand" | "relic";

export function rangedKind(cls: ClassDef): RangedKind {
	if (cls.rangedSlot.startsWith("relic")) return "relic";
	if (cls.rangedSlot.startsWith("wand")) return "wand";
	return "ranged";
}

export function relicType(cls: ClassDef): RelicType | null {
	const m = /^relic:(\w+)/.exec(cls.rangedSlot);
	return m ? (m[1] as RelicType) : null;
}

export const RELIC_LABEL: Record<RelicType, string> = {
	libram: "Libram",
	idol: "Idol",
	totem: "Totem",
};

export function rangedLabel(cls: ClassDef): string {
	const k = rangedKind(cls);
	if (k === "wand") return "Varinha";
	if (k === "relic") {
		const r = relicType(cls);
		return r ? `Relíquia (${RELIC_LABEL[r]})` : "Relíquia";
	}
	return "Ranged";
}

/* ---------- leveling multipliers (GearQuest GQ.ScoringLeveling) ---------- */

export function levelingMultipliers(): {
	untilLevel: number;
	mult: Record<string, number>;
} {
	const g = CLASS_SPECS.gearquestLevelingMultipliers;
	const mult: Record<string, number> = {};
	for (const [k, v] of Object.entries(g)) {
		if (k === "note" || k === "untilLevel") continue;
		if (typeof v === "number") mult[k] = v;
	}
	return { untilLevel: g.untilLevel, mult };
}

/* ---------- labels / icons ---------- */

export const STAT_SHORT: Record<string, string> = {
	ap: "AP",
	rap: "Ranged AP",
	feralAp: "Feral AP",
	agi: "Agility",
	str: "Strength",
	sta: "Stamina",
	int: "Intellect",
	spi: "Spirit",
	hit: "Hit %",
	crit: "Crit %",
	haste: "Haste %",
	exppct: "Expertise %",
	expertise: "Expertise",
	arpen: "Armor Pen",
	skill: "Weapon Skill",
	spellPower: "Spell Power",
	healing: "Healing",
	spellPen: "Spell Pen",
	spFire: "Fire SP",
	spFrost: "Frost SP",
	spShadow: "Shadow SP",
	spArcane: "Arcane SP",
	spNature: "Nature SP",
	spHoly: "Holy SP",
	mp5: "MP5",
	hp5: "HP5",
	spellHit: "Spell Hit %",
	spellCrit: "Spell Crit %",
	defense: "Defense",
	block: "Block %",
	blockValue: "Block Value",
	dodge: "Dodge %",
	parry: "Parry %",
	armor: "Armor",
	mhDps: "DPS Main Hand",
	ohDps: "DPS Off Hand",
	rangedDps: "DPS Ranged",
	weaponDamage: "Weapon Damage",
};
