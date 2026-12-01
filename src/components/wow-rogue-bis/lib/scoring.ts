import { isUnconfirmed } from "@/components/wow-rogue-bis/data/catalog";
import {
	ARMOR_TIER,
	dualWieldLevel,
	levelingMultipliers,
	preferredArmor,
	rangedKind,
	relicType,
	weaponRules,
} from "@/components/wow-rogue-bis/data/classes";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import { DISPLAY_SLOTS, DUNGEONS } from "@/components/wow-rogue-bis/data/meta";
import type {
	ClassDef,
	Faction,
	Item,
	ItemSlot,
	ItemSource,
	SpecDef,
	StatCap,
	WeaponType,
} from "@/components/wow-rogue-bis/data/types";

export type PlayStyle =
	| "all"
	| "noDungeons"
	| "dungeonEnjoyer"
	| "buyIt"
	| "focusZone";

export interface Filters {
	level: number;
	faction: "both" | Faction;
	style: PlayStyle;
	focusZone: string | null;
	sourceTypes: Array<string>;
	/** hide sources without a verified origin (see isUnverifiedSource) */
	hideUnverified: boolean;
	/** hide items Wowhead marks "Unconfirmed in Forever" (isUnconfirmed) */
	hideUnconfirmed: boolean;
	/** item level range (null = no limit); inverted values are swapped (ilvlRange) */
	ilvlMin: number | null;
	ilvlMax: number | null;
	/** Rogue: only daggers in the main hand (Backstab/Ambush) */
	daggerMainHand: boolean;
	/** allow armor below the class' preferred type (e.g. mail for a level 45 Warrior) */
	allowLowerArmor: boolean;
	/** GearQuest leveling multipliers below 60 (Sta/Armor/Int/Spi/MP5) */
	levelingWeights: boolean;
	/** storage revision (migrations) */
	rev: number;
}

export const ALL_SOURCE_TYPES = [
	"quest",
	"dungeon",
	"drop",
	"world-drop",
	"vendor",
	"craft",
	"reputation",
	"pvp",
	"raid",
	"unknown",
];

export const DEFAULT_FILTERS: Filters = {
	level: 60,
	faction: "both",
	style: "all",
	focusZone: null,
	sourceTypes: ALL_SOURCE_TYPES.filter((t) => t !== "pvp" && t !== "raid"),
	hideUnverified: false,
	hideUnconfirmed: false,
	ilvlMin: null,
	ilvlMax: null,
	daggerMainHand: false,
	allowLowerArmor: false,
	levelingWeights: true,
	rev: 2,
};

/* ---------- eligibility ---------- */

const ARMOR_SLOTS = new Set<ItemSlot>([
	"head",
	"shoulder",
	"chest",
	"wrist",
	"hands",
	"waist",
	"legs",
	"feet",
]);

/** Item slots that can go in a paperdoll position for this class at this level. */
export function acceptedItemSlots(
	slot: DisplaySlot,
	cls: ClassDef,
	level: number,
): Array<ItemSlot> {
	switch (slot) {
		case "mainHand":
			return ["one-hand", "main-hand", "two-hand"];
		case "offHand": {
			const out: Array<ItemSlot> = ["held"];
			if (cls.shield) out.push("shield");
			const dw = dualWieldLevel(cls);
			if (dw != null && level >= dw) out.push("one-hand", "off-hand");
			return out;
		}
		case "ranged": {
			const k = rangedKind(cls);
			if (k === "wand") return ["wand"];
			if (k === "relic") return ["relic"];
			return ["ranged", "thrown"];
		}
		default:
			return [slot];
	}
}

/** Every item slot the class may use (drives which JSON chunks get loaded). */
export function classItemSlots(cls: ClassDef): Array<ItemSlot> {
	const set = new Set<ItemSlot>();
	const slots: Array<DisplaySlot> = [
		"head",
		"neck",
		"shoulder",
		"back",
		"chest",
		"wrist",
		"hands",
		"waist",
		"legs",
		"feet",
		"finger",
		"trinket",
		"mainHand",
		"offHand",
		"ranged",
	];
	for (const s of slots)
		for (const i of acceptedItemSlots(s, cls, 60)) set.add(i);
	return Array.from(set);
}

export type Eligibility = "ok" | "lowerArmor" | null;

/**
 * Can this class use the item at this level?
 * - usableBy (proficiency ∩ "Classes:" restriction, built by the collector)
 * - level gates the collector leaves to the frontend: plate/mail at 40, polearm at 20
 * - relic must match the class relic type
 * Returns 'lowerArmor' when the armor is below the preferred type for the level.
 */
export function eligibility(
	item: Item,
	cls: ClassDef,
	level: number,
): Eligibility {
	if (item.usableBy.length) {
		if (!item.usableBy.includes(cls.id)) return null;
	} else if (item.classes.length && !item.classes.includes(cls.id)) return null;

	if (item.armorType && ARMOR_SLOTS.has(item.slot)) {
		const pref = preferredArmor(cls, level);
		const tier = ARMOR_TIER[item.armorType];
		if (tier > ARMOR_TIER[pref]) return null;
		if (tier < ARMOR_TIER[pref]) return "lowerArmor";
	}

	if (item.weaponType) {
		const rules = weaponRules(cls);
		const rule = rules.get(item.weaponType);
		if (!rule && !item.usableBy.length) return null;
		if (rule && level < rule.level) return null;
	}

	if (item.slot === "relic") {
		const rt = relicType(cls);
		if (!rt || (item.relicType && item.relicType !== rt)) return null;
	}
	if (item.slot === "shield" && !cls.shield) return null;
	return "ok";
}

/* ---------- weights / caps ---------- */

const SKILL_WEAPON: Record<string, Array<WeaponType> | "ranged" | "feral"> = {
	skill_dagger: ["dagger"],
	skill_sword: ["sword1h"],
	skill_sword2h: ["sword2h"],
	skill_mace: ["mace1h"],
	skill_mace2h: ["mace2h"],
	skill_axe: ["axe1h"],
	skill_axe2h: ["axe2h"],
	skill_fist: ["fist"],
	skill_polearm: ["polearm", "spear"],
	skill_staff: ["staff"],
	skill_ranged: "ranged",
	skill_feral: "feral",
};

const RANGED_WEAPONS = new Set<WeaponType>([
	"bow",
	"gun",
	"crossbow",
	"thrown",
]);

/** Which "skill_*" keys count, given the weapon types in use. */
export function skillKeysFor(
	weaponTypes: Iterable<WeaponType>,
	spec: SpecDef,
): Set<string> {
	const types = new Set(weaponTypes);
	const out = new Set<string>();
	for (const [k, v] of Object.entries(SKILL_WEAPON)) {
		if (v === "feral") {
			if (spec.id.startsWith("feral")) out.add(k);
		} else if (v === "ranged") {
			if ([...types].some((t) => RANGED_WEAPONS.has(t))) out.add(k);
		} else if (v.some((t) => types.has(t))) out.add(k);
	}
	return out;
}

export interface ResolvedCap extends StatCap {
	/** amount already present without gear (talents, base defense) */
	base: number;
}

export interface ScoreContext {
	cls: ClassDef;
	spec: SpecDef;
	level: number;
	/** effective weights (spec defaults + user overrides + leveling multipliers) */
	w: Record<string, number>;
	/** weights before leveling multipliers (shown in the UI) */
	baseWeights: Record<string, number>;
	levelingApplied: Record<string, number> | null;
	caps: Record<string, ResolvedCap>;
	/** skill_* keys that count (pass 1: any usable weapon; pass 2: recommended weapons) */
	skillKeys: Set<string>;
}

export function buildScoreContext(
	cls: ClassDef,
	spec: SpecDef,
	weights: Record<string, number>,
	level: number,
	leveling: boolean,
): ScoreContext {
	const w = { ...weights };
	let levelingApplied: Record<string, number> | null = null;
	const lm = levelingMultipliers();
	if (leveling && level < lm.untilLevel) {
		levelingApplied = lm.mult;
		for (const [k, m] of Object.entries(lm.mult)) if (w[k]) w[k] = w[k] * m;
	}
	const caps: Record<string, ResolvedCap> = {};
	for (const [k, c] of Object.entries(spec.caps)) {
		if (!c) continue;
		const base = k === "defense" ? level * 5 : (c.fromTalents ?? 0);
		caps[k] = { ...c, base };
	}
	return {
		cls,
		spec,
		level,
		w,
		baseWeights: weights,
		levelingApplied,
		caps,
		skillKeys: skillKeysFor(weaponRules(cls).keys(), spec),
	};
}

/** Value of having `total` of a capped stat (talents/base included). */
function capValue(total: number, weight: number, c: ResolvedCap) {
	const first = Math.min(total, c.cap);
	let v = first * weight;
	if (total > c.cap) {
		const second = c.secondCap ?? Infinity;
		v += (Math.min(total, second) - c.cap) * c.afterCap;
		if (total > second)
			v += (total - second) * (c.afterSecondCap ?? c.afterCap);
	}
	return v;
}

/** Marginal value of adding `amount` of a capped stat on top of `other` gear. */
export function cappedPoints(
	amount: number,
	other: number,
	weight: number,
	c: ResolvedCap,
) {
	const from = c.base + other;
	return capValue(from + amount, weight, c) - capValue(from, weight, c);
}

export interface ScorePart {
	key: string;
	value: number;
	weight: number;
	points: number;
	capped?: boolean;
}

const ALIAS: Record<string, string> = { spellHit: "hit", spellCrit: "crit" };

/**
 * Raw score (spec EP) of an item placed in a paperdoll slot.
 * `other` = amount of each capped stat already provided by the rest of the set.
 */
export function rawScore(
	item: Item,
	slot: DisplaySlot,
	ctx: ScoreContext,
	other?: Record<string, number>,
): { total: number; parts: Array<ScorePart> } {
	const parts: Array<ScorePart> = [];
	const { w } = ctx;
	for (const [rawKey, v] of Object.entries(item.stats)) {
		if (!v) continue;
		let k = ALIAS[rawKey] ?? rawKey;
		if (k.startsWith("skill_")) {
			const ownWeapon =
				item.weaponType && SKILL_WEAPON[k] !== "feral"
					? skillKeysFor([item.weaponType], ctx.spec).has(k)
					: false;
			if (!ownWeapon && !ctx.skillKeys.has(k)) continue;
			k = "skill";
		}
		const weight = w[k];
		if (!weight) continue;
		const cap = ctx.caps[k];
		if (cap) {
			const pts = cappedPoints(v, other?.[k] ?? 0, weight, cap);
			parts.push({
				key: rawKey,
				value: v,
				weight,
				points: pts,
				capped: Math.abs(pts - v * weight) > 1e-6,
			});
		} else parts.push({ key: rawKey, value: v, weight, points: v * weight });
	}
	if (item.dps && item.slot !== "shield") {
		const wk =
			slot === "offHand" ? "ohDps" : slot === "ranged" ? "rangedDps" : "mhDps";
		const weight = w[wk] ?? 0;
		if (weight)
			parts.push({
				key: wk,
				value: item.dps,
				weight,
				points: item.dps * weight,
			});
	}
	const total = parts.reduce((s, p) => s + p.points, 0);
	return { total, parts };
}

/* ---------- sources / play styles ---------- */

export function isDungeonSource(s: ItemSource) {
	if (s.type === "dungeon") return true;
	const z = s.zone ?? "";
	return DUNGEONS.some((d) => z.toLowerCase().includes(d.toLowerCase()));
}

export function itemZones(item: Item): Array<string> {
	return Array.from(
		new Set(item.sources.map((s) => s.zone).filter((z): z is string => !!z)),
	);
}

const SOURCE_KEYS = new Set(ALL_SOURCE_TYPES);

/** Item level bounds of the iLvl filter. */
export const ILVL_LIMITS = { min: 1, max: 100 } as const;

/**
 * Unverified origin: low confidence, or no known origin (type "unknown" or a
 * type the UI doesn't know). Used by the "hide unverified" switch.
 */
export function isUnverifiedSource(s: ItemSource) {
	return (
		s.confidence === "low" || !SOURCE_KEYS.has(s.type) || s.type === "unknown"
	);
}

/** Effective iLvl range [min, max] (null = open end); swaps inverted bounds. */
export function ilvlRange(f: Filters): [number | null, number | null] {
	const lo = f.ilvlMin ?? null;
	const hi = f.ilvlMax ?? null;
	if (lo != null && hi != null && lo > hi) return [hi, lo];
	return [lo, hi];
}

/** Why the item is outside the iLvl range (null = inside or no range). */
export function ilvlIssue(item: Item, f: Filters): string | null {
	const [lo, hi] = ilvlRange(f);
	if (lo == null && hi == null) return null;
	const il = item.ilvl;
	if (il == null) return "iLvl desconhecido";
	if (lo != null && il < lo) return `iLvl ${il} abaixo de ${lo}`;
	if (hi != null && il > hi) return `iLvl ${il} acima de ${hi}`;
	return null;
}

/** Labels of the active filters that hide this item (set items get them as badges). */
export function filterIssues(item: Item, f: Filters): Array<string> {
	const out: Array<string> = [];
	if (f.hideUnverified && !item.sources.some((s) => !isUnverifiedSource(s)))
		out.push("origem não verificada");
	if (f.hideUnconfirmed && isUnconfirmed(item.id)) out.push("não confirmado");
	const il = ilvlIssue(item, f);
	if (il) out.push(`fora do range de iLvl (${il})`);
	return out;
}

/** Returns the subset of an item's sources that pass the filters (empty = item hidden). */
export function visibleSources(item: Item, f: Filters): Array<ItemSource> {
	let srcs = item.sources;
	if (f.faction !== "both")
		srcs = srcs.filter((s) => !s.faction || s.faction === f.faction);
	srcs = srcs.filter((s) =>
		f.sourceTypes.includes(SOURCE_KEYS.has(s.type) ? s.type : "unknown"),
	);
	if (f.hideUnverified) srcs = srcs.filter((s) => !isUnverifiedSource(s));
	switch (f.style) {
		case "noDungeons":
			srcs = srcs.filter((s) => !isDungeonSource(s));
			break;
		case "dungeonEnjoyer":
			srcs = srcs.filter((s) => isDungeonSource(s));
			break;
		case "buyIt":
			srcs = srcs.filter(
				(s) => s.type === "vendor" || s.type === "craft" || item.bind === "BoE",
			);
			break;
		case "focusZone":
			if (f.focusZone)
				srcs = srcs.filter((s) => (s.zone ?? "") === f.focusZone);
			break;
	}
	return srcs;
}

/* ---------- ranking ---------- */

export interface RankedItem {
	item: Item;
	raw: number;
	score: number;
	sources: Array<ItemSource>;
	/** shown only because no item of the preferred armor type exists */
	lowerArmor?: boolean;
	/** item of the curated BiS preset (bis-presets.json) */
	bis?: boolean;
	/** BiS item hidden by the current filters, shown only because of the preset */
	outOfFilter?: boolean;
	/** user-set item the class can't use at the current level (why) */
	unusable?: string;
	/** set item hidden by the unverified/iLvl filters: why (shown as warnings) */
	filterIssues?: Array<string>;
}

export function rankSlot(
	bySlot: Map<ItemSlot, Array<Item>>,
	slot: DisplaySlot,
	f: Filters,
	ctx: ScoreContext,
	other?: Record<string, number>,
): Array<RankedItem> {
	const ok: Array<RankedItem> = [];
	const lower: Array<RankedItem> = [];
	for (const s of acceptedItemSlots(slot, ctx.cls, f.level)) {
		for (const item of bySlot.get(s) ?? []) {
			if (item.reqLevel > f.level) continue;
			if (ilvlIssue(item, f)) continue;
			if (f.hideUnconfirmed && isUnconfirmed(item.id)) continue;
			if (
				slot === "mainHand" &&
				f.daggerMainHand &&
				ctx.cls.id === "rogue" &&
				item.weaponType !== "dagger"
			)
				continue;
			const el = eligibility(item, ctx.cls, f.level);
			if (!el) continue;
			const sources = visibleSources(item, f);
			if (!sources.length) continue;
			const r: RankedItem = {
				item,
				raw: rawScore(item, slot, ctx, other).total,
				score: 0,
				sources,
			};
			if (el === "lowerArmor") {
				r.lowerArmor = true;
				lower.push(r);
			} else ok.push(r);
		}
	}
	// lower armor: only when allowed, or as a fallback for an empty slot
	const out = f.allowLowerArmor || ok.length === 0 ? [...ok, ...lower] : ok;
	if (f.allowLowerArmor) for (const r of out) r.lowerArmor = false;
	out.sort((a, b) => b.raw - a.raw || b.item.reqLevel - a.item.reqLevel);
	const max = out[0]?.raw ?? 0;
	for (const r of out)
		r.score = max > 0 ? Math.max(0, Math.round((r.raw / max) * 100)) : 0;
	return out;
}

export interface HiddenCount {
	/** hidden because no source has a verified origin */
	unverified: number;
	/** hidden because the item level is outside the range */
	ilvl: number;
	/** hidden because Wowhead marks it "Unconfirmed in Forever" */
	unconfirmed: number;
	/** distinct items hidden by either filter */
	total: number;
}

/**
 * Items the class could see in some slot with the other filters that the
 * "hide unverified"/"hide unconfirmed" switches and the iLvl range remove (distinct items).
 */
export function countHidden(
	bySlot: Map<ItemSlot, Array<Item>>,
	f: Filters,
	cls: ClassDef,
): HiddenCount {
	const out: HiddenCount = { unverified: 0, ilvl: 0, unconfirmed: 0, total: 0 };
	const [lo, hi] = ilvlRange(f);
	if (!f.hideUnverified && !f.hideUnconfirmed && lo == null && hi == null)
		return out;
	const open: Filters = {
		...f,
		hideUnverified: false,
		hideUnconfirmed: false,
		ilvlMin: null,
		ilvlMax: null,
	};
	const itemSlots = new Set<ItemSlot>();
	for (const d of DISPLAY_SLOTS)
		for (const s of acceptedItemSlots(d.key, cls, f.level)) itemSlots.add(s);
	for (const s of itemSlots) {
		for (const item of bySlot.get(s) ?? []) {
			if (item.reqLevel > f.level) continue;
			const el = eligibility(item, cls, f.level);
			if (!el || (el === "lowerArmor" && !f.allowLowerArmor)) continue;
			if (!visibleSources(item, open).length) continue;
			const unv = f.hideUnverified && !visibleSources(item, f).length;
			const il = !!ilvlIssue(item, f);
			const unc = f.hideUnconfirmed && isUnconfirmed(item.id);
			if (unv) out.unverified++;
			if (il) out.ilvl++;
			if (unc) out.unconfirmed++;
			if (unv || il || unc) out.total++;
		}
	}
	return out;
}
