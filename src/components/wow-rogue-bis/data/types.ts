/**
 * Item catalog types — schema v2 (scripts/collector/SCHEMA.md).
 * The JSON files are compacted: a missing field means null / [] / {} / false.
 * `normalizeItem` (catalog.ts) fills the array/null defaults used by the UI.
 */

export type ItemSlot =
	| "head"
	| "neck"
	| "shoulder"
	| "back"
	| "chest"
	| "wrist"
	| "hands"
	| "waist"
	| "legs"
	| "feet"
	| "finger"
	| "trinket"
	| "one-hand"
	| "main-hand"
	| "off-hand"
	| "two-hand"
	| "shield"
	| "held"
	| "ranged"
	| "wand"
	| "thrown"
	| "relic";

export type PaperdollSlot =
	| "head"
	| "neck"
	| "shoulder"
	| "back"
	| "chest"
	| "wrist"
	| "hands"
	| "waist"
	| "legs"
	| "feet"
	| "finger1"
	| "finger2"
	| "trinket1"
	| "trinket2"
	| "mainHand"
	| "offHand"
	| "ranged";

export type ArmorType = "cloth" | "leather" | "mail" | "plate";

export type WeaponType =
	| "dagger"
	| "fist"
	| "axe1h"
	| "axe2h"
	| "mace1h"
	| "mace2h"
	| "sword1h"
	| "sword2h"
	| "polearm"
	| "staff"
	| "spear"
	| "bow"
	| "gun"
	| "crossbow"
	| "thrown"
	| "wand"
	| "shield"
	| "misc";

export type RelicType = "libram" | "idol" | "totem";

export type ClassId =
	| "warrior"
	| "paladin"
	| "hunter"
	| "rogue"
	| "priest"
	| "shaman"
	| "mage"
	| "warlock"
	| "druid";

export type SourceType =
	| "quest"
	| "dungeon"
	| "drop"
	| "world-drop"
	| "vendor"
	| "craft"
	| "reputation"
	| "pvp"
	| "raid"
	| "unknown";

export type Confidence = "high" | "medium" | "low";

export type Faction = "Alliance" | "Horde";

export interface ItemSource {
	type: SourceType | string;
	/** boss / quest name / vendor / profession */
	detail: string | null;
	/** zone or instance */
	zone: string | null;
	faction: Faction | null;
	/** key of the guide/reference the source info came from */
	ref: string;
	/** only when it differs from index.refs[ref] (use sourceUrl()) */
	refUrl: string | null;
	confidence: Confidence;
	alsoRefs?: Array<string>;
	/** GearQuest text instructions */
	howTo?: string;
	questLevel?: number;
	repReq?: string;
}

export type StatKey =
	| "agi"
	| "str"
	| "sta"
	| "int"
	| "spi"
	| "armor"
	| "hit"
	| "crit"
	| "haste"
	| "exppct"
	| "expertise"
	| "ap"
	| "rap"
	| "feralAp"
	| "arpen"
	| "weaponDamage"
	| "spellPower"
	| "healing"
	| "spFire"
	| "spFrost"
	| "spShadow"
	| "spArcane"
	| "spNature"
	| "spHoly"
	| "mp5"
	| "hp5"
	| "spellPen"
	| "defense"
	| "dodge"
	| "parry"
	| "block"
	| "blockValue"
	| "resFire"
	| "resFrost"
	| "resShadow"
	| "resArcane"
	| "resNature"
	| "stealth"
	| `skill_${string}`;

export interface LevelInfo {
	equip: number;
	/** a = official, a2 = official from set piece, a3 = GearQuest DB, d = estimate */
	equipVia?: string;
	official?: number;
	obtain?: number;
	obtainVia?: string;
	obtainRef?: string;
}

/** wfbis = wowforeverbislist.com pre-raid, wowgg = wow.gg Forever guides */
export type BisGuide = "wfbis" | "wowgg";

export interface BisEntry {
	class: ClassId;
	spec: string;
	rank: "bis" | "alt";
	guide: BisGuide | string;
}

export interface RandomSuffix {
	suffix: string;
	chance: number;
	statsText: string;
}

/** Item as stored in src/data/items/<slot>.json (compact). */
export interface RawItem {
	id: number;
	name: string;
	quality: number;
	icon?: string;
	ilvl?: number;
	reqLevel: number;
	levelInfo?: LevelInfo;
	slot: ItemSlot;
	twoHanded?: boolean;
	subclass?: string;
	armorType?: ArmorType;
	weaponType?: WeaponType;
	relicType?: RelicType;
	classes?: Array<ClassId>;
	usableBy?: Array<ClassId>;
	armor?: number;
	/** always present per SCHEMA.md (optional here only to tolerate partial files) */
	stats?: Partial<Record<string, number>>;
	dmgMin?: number;
	dmgMax?: number;
	speed?: number;
	dps?: number;
	dmgBonus?: { min: number; max: number; school: string };
	effects?: Array<string>;
	setBonuses?: Array<string>;
	itemSet?: number;
	setName?: string;
	setItems?: Array<number>;
	randomEnchant?: boolean;
	randomSuffixes?: Array<RandomSuffix>;
	droppedBy?: string;
	dropChance?: number;
	bind?: "BoP" | "BoE" | "BoU" | "Quest" | string;
	unique: boolean;
	reqRep?: { faction: string; standing: string };
	reqSkill?: { skill: string; value: number };
	sources: Array<Partial<ItemSource> & { type: string; ref: string }>;
	guides?: Array<string>;
	bis?: Array<BisEntry>;
	gqClasses?: Array<ClassId>;
	foreverNew?: boolean;
	wowheadSummary?: string;
	confidence: Confidence;
	notes?: Array<string>;
	wowhead: string;
}

/** Normalized item used by the UI (arrays always present, absent scalars = null). */
export interface Item
	extends Omit<
		RawItem,
		| "icon"
		| "ilvl"
		| "subclass"
		| "effects"
		| "setBonuses"
		| "guides"
		| "notes"
		| "sources"
		| "classes"
		| "usableBy"
		| "droppedBy"
		| "dropChance"
		| "wowheadSummary"
		| "bind"
		| "stats"
	> {
	stats: Partial<Record<string, number>>;
	icon: string | null;
	ilvl: number | null;
	subclass: string | null;
	effects: Array<string>;
	setBonuses: Array<string>;
	guides: Array<string>;
	notes: Array<string>;
	sources: Array<ItemSource>;
	classes: Array<ClassId>;
	usableBy: Array<ClassId>;
	droppedBy: string | null;
	dropChance: number | null;
	wowheadSummary: string | null;
	bind: string | null;
}

export interface ItemIndex {
	schemaVersion: number;
	fetchedAt: string;
	count: number;
	files: Partial<Record<ItemSlot, string>>;
	counts: Partial<Record<ItemSlot, number>>;
	slotOrder: Array<ItemSlot>;
	equipSlotsBySlot: Partial<Record<ItemSlot, Array<PaperdollSlot>>>;
	refs: Record<string, string>;
	wowheadItemUrl: string;
	/** guide page per bis[] entry, key "{guide}:{class}:{spec}" */
	bisPages: Record<string, string>;
	generatedBy?: string;
	bytes?: Partial<Record<ItemSlot, number>>;
}

/* ---------- class-specs.json ---------- */

export type Role = "tank" | "healer" | "melee" | "ranged" | "caster";

export interface StatCap {
	cap: number;
	afterCap: number;
	secondCap?: number;
	afterSecondCap?: number;
	/** % already provided by talents (reduces what gear must provide) */
	fromTalents?: number;
}

export interface SpecSource {
	url: string;
	title: string;
	note?: string;
}

export interface SpecDef {
	id: string;
	name: string;
	role: Role;
	weights: Record<string, number>;
	priority: Array<string>;
	caps: Partial<Record<string, StatCap>>;
	weightsConfidence: "published" | "derived" | string;
	estimatedKeys?: Array<string>;
	talentBuild?: string;
	simPreset?: string;
	variantOf?: string;
	sources: Array<SpecSource>;
}

export interface ClassDef {
	id: ClassId;
	name: string;
	color: string;
	armor: { base: ArmorType; upgradeAt?: number; upgradeTo?: ArmorType };
	weapons: Array<string>;
	dualWield: number | string | null;
	shield: boolean;
	rangedSlot: string;
	specs: Array<SpecDef>;
}

export interface ClassSpecsFile {
	generatedAt: string;
	game: string;
	scale: string;
	statKeys: Record<string, string>;
	gearquestLevelingMultipliers: {
		note: string;
		untilLevel: number;
	} & Record<string, number | string>;
	globalCaps: Record<string, number>;
	classes: Array<ClassDef>;
}

/* ---------- curated BiS presets (src/data/bis-presets.json) ---------- */

/** Paperdoll position ids used by the loadout (finger1/2, trinket1/2…). */
export type PositionId =
	| "head"
	| "neck"
	| "shoulder"
	| "back"
	| "chest"
	| "wrist"
	| "hands"
	| "waist"
	| "legs"
	| "feet"
	| "finger1"
	| "finger2"
	| "trinket1"
	| "trinket2"
	| "mainHand"
	| "offHand"
	| "ranged";

export interface BisPreset {
	id: string;
	classId: ClassId;
	/** specs of the class the preset applies to */
	specIds: Array<string>;
	/** preset is used only at/above this level */
	minLevel: number;
	label: string;
	source: { name: string; url: string; phase?: string; note: string };
	/** item id per position; null = empty in the source (falls back to calculated) */
	slots: Partial<Record<PositionId, number | null>>;
	/** item names as written in the source (sanity check against the catalog) */
	names?: Partial<Record<PositionId, string>>;
	/** items of the source that are not in the catalog */
	missing?: Partial<Record<PositionId, { name: string; ilvl?: number }>>;
	notes?: Partial<Record<PositionId, string>>;
	/** positions flagged with a warning icon in the source */
	warnings?: Array<PositionId>;
	/** enchant per position as written in the source (informative, not scored) */
	enchants?: Partial<Record<PositionId, string>>;
	/** set-level note (e.g. reference simulation) */
	summary?: string;
}

export interface BisPresetsFile {
	version: number;
	presets: Array<BisPreset>;
}
