import { rangedLabel } from "@/components/wow-rogue-bis/data/classes";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import { DISPLAY_SLOTS } from "@/components/wow-rogue-bis/data/meta";
import type {
	Item,
	ItemSlot,
	WeaponType,
} from "@/components/wow-rogue-bis/data/types";
import type { Filters, RankedItem, ScoreContext } from "./scoring";
import { rankSlot, skillKeysFor } from "./scoring";

export type LoadoutSide = "left" | "right" | "bottom";

export interface LoadoutEntry {
	/** unique position id (finger1, finger2, trinket1…) */
	id: string;
	slot: DisplaySlot;
	label: string;
	side: LoadoutSide;
	/** full ranking of the underlying display slot */
	ranked: Array<RankedItem>;
	pick: RankedItem | null;
	/** off hand locked by a two-handed main hand */
	blockedBy2H?: boolean;
	/** set only when a named set (built-in or user) is shown */
	preset?: {
		/** bis: item of the set · fallback: built-in gap filled by the calculated pick · empty: user set slot left empty */
		kind: "bis" | "fallback" | "empty";
		/** enchant written in the set (informative, not scored) */
		enchant?: string;
		/** empty user slot: best calculated item, shown as a suggestion only */
		suggestion?: RankedItem | null;
		note?: string;
		/** flagged with a warning icon in the source */
		warning?: boolean;
		/** why the position fell back to the calculated pick */
		reason?: string;
		missingName?: string;
	};
}

export interface Position {
	id: string;
	slot: DisplaySlot;
	label: string;
	side: LoadoutSide;
	/** pick the next best item not already used by these position ids */
	excludeFrom?: Array<string>;
}

export const POSITIONS: Array<Position> = [
	{ id: "head", slot: "head", label: "Cabeça", side: "left" },
	{ id: "neck", slot: "neck", label: "Pescoço", side: "left" },
	{ id: "shoulder", slot: "shoulder", label: "Ombros", side: "left" },
	{ id: "back", slot: "back", label: "Capa", side: "left" },
	{ id: "chest", slot: "chest", label: "Peito", side: "left" },
	{ id: "wrist", slot: "wrist", label: "Pulsos", side: "left" },
	{ id: "hands", slot: "hands", label: "Mãos", side: "right" },
	{ id: "waist", slot: "waist", label: "Cintura", side: "right" },
	{ id: "legs", slot: "legs", label: "Pernas", side: "right" },
	{ id: "feet", slot: "feet", label: "Pés", side: "right" },
	{ id: "finger1", slot: "finger", label: "Anel 1", side: "right" },
	{
		id: "finger2",
		slot: "finger",
		label: "Anel 2",
		side: "right",
		excludeFrom: ["finger1"],
	},
	{ id: "trinket1", slot: "trinket", label: "Trinket 1", side: "right" },
	{
		id: "trinket2",
		slot: "trinket",
		label: "Trinket 2",
		side: "right",
		excludeFrom: ["trinket1"],
	},
	{ id: "mainHand", slot: "mainHand", label: "Main Hand", side: "bottom" },
	// one-hand weapons can fill both hands: never recommend the same copy twice
	{
		id: "offHand",
		slot: "offHand",
		label: "Off Hand",
		side: "bottom",
		excludeFrom: ["mainHand"],
	},
	{ id: "ranged", slot: "ranged", label: "Ranged", side: "bottom" },
];

const isTwoHand = (r: RankedItem | null | undefined) =>
	!!r && (r.item.slot === "two-hand" || !!r.item.twoHanded);

/**
 * Builds the recommended set (one item per equipment position). Rings, trinkets
 * and MH/OH pick distinct items, so Unique items are never doubled. A two-hander
 * is chosen only when it beats the best main hand + off hand combined.
 */
export function buildLoadout(
	ranked: Array<{ key: DisplaySlot; ranked: Array<RankedItem> }>,
	rangedName = "Ranged",
): Array<LoadoutEntry> {
	const bySlot = new Map(ranked.map((r) => [r.key, r.ranked]));
	const mh = bySlot.get("mainHand") ?? [];
	const oh = bySlot.get("offHand") ?? [];
	const best2H = mh.find(isTwoHand) ?? null;
	const best1H = mh.find((r) => !isTwoHand(r)) ?? null;
	const bestOH = oh.find((r) => r.item.id !== best1H?.item.id) ?? null;
	const use2H =
		!!best2H && best2H.raw > (best1H?.raw ?? 0) + (bestOH?.raw ?? 0);

	const picked = new Map<string, number>();
	return POSITIONS.map((p) => {
		const list = bySlot.get(p.slot) ?? [];
		const used = new Set(
			(p.excludeFrom ?? [])
				.map((id) => picked.get(id))
				.filter((x): x is number => x != null),
		);
		let pick: RankedItem | null;
		let blockedBy2H = false;
		if (p.id === "mainHand") pick = use2H ? best2H : best1H;
		else if (p.id === "offHand") {
			blockedBy2H = use2H;
			pick = use2H ? null : (list.find((r) => !used.has(r.item.id)) ?? null);
		} else pick = list.find((r) => !used.has(r.item.id)) ?? null;
		if (pick) picked.set(p.id, pick.item.id);
		return {
			id: p.id,
			slot: p.slot,
			label: p.id === "ranged" ? rangedName : p.label,
			side: p.side,
			ranked: list,
			pick,
			blockedBy2H,
		};
	});
}

export interface StatTotals {
	stats: Record<string, number>;
	armor: number;
	mhDps: number;
	ohDps: number;
	rangedDps: number;
}

export function sumLoadout(entries: Array<LoadoutEntry>): StatTotals {
	const stats: Record<string, number> = {};
	let mhDps = 0;
	let ohDps = 0;
	let rangedDps = 0;
	for (const e of entries) {
		const it = e.pick?.item;
		if (!it) continue;
		for (const [k, v] of Object.entries(it.stats)) {
			if (v == null) continue;
			stats[k] = (stats[k] ?? 0) + v;
		}
		if (it.dps && it.slot !== "shield") {
			if (e.id === "mainHand") mhDps = it.dps;
			else if (e.id === "offHand") ohDps = it.dps;
			else if (e.id === "ranged") rangedDps = it.dps;
		}
	}
	// stats.armor already includes base + bonus armor (schema v2)
	return { stats, armor: stats.armor ?? 0, mhDps, ohDps, rangedDps };
}

export function averageIlvl(entries: Array<LoadoutEntry>): {
	avg: number | null;
	filled: number;
	total: number;
} {
	const active = entries.filter((e) => !e.blockedBy2H);
	const lv = active
		.map((e) => e.pick?.item.ilvl)
		.filter((x): x is number => x != null);
	const filled = active.filter((e) => e.pick).length;
	return {
		avg: lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : null,
		filled,
		total: active.length,
	};
}

/* ---------- full recommendation (2 passes for caps / weapon skill) ---------- */

export interface Recommendation {
	ranked: Array<{ key: DisplaySlot; label: string; ranked: Array<RankedItem> }>;
	loadout: Array<LoadoutEntry>;
	/** capped-stat amount provided by the rest of the set, per paperdoll slot */
	others: Partial<Record<DisplaySlot, Record<string, number>>>;
	ctx: ScoreContext;
}

export function groupBySlot(items: Array<Item>): Map<ItemSlot, Array<Item>> {
	const m = new Map<ItemSlot, Array<Item>>();
	for (const it of items) {
		const l = m.get(it.slot);
		if (l) l.push(it);
		else m.set(it.slot, [it]);
	}
	return m;
}

function rankAllOnce(
	bySlot: Map<ItemSlot, Array<Item>>,
	f: Filters,
	ctx: ScoreContext,
	others?: Partial<Record<DisplaySlot, Record<string, number>>>,
) {
	return DISPLAY_SLOTS.map((d) => ({
		key: d.key,
		label: d.key === "ranged" ? rangedLabel(ctx.cls) : d.label,
		ranked: rankSlot(bySlot, d.key, f, ctx, others?.[d.key]),
	}));
}

/**
 * Pass 1 ranks every slot valuing capped stats from zero gear. Pass 2 re-ranks
 * each slot with the capped stats provided by the *other* picks of pass 1, so
 * hit/expertise/defense above the cap drop to their afterCap value, and weapon
 * skill only counts for the weapon types actually recommended.
 */
export function recommend(
	bySlot: Map<ItemSlot, Array<Item>>,
	f: Filters,
	ctx: ScoreContext,
): Recommendation {
	const rangedName = rangedLabel(ctx.cls);
	const pass1 = rankAllOnce(bySlot, f, ctx);
	const load1 = buildLoadout(pass1, rangedName);
	const capKeys = Object.keys(ctx.caps);

	const totals: Record<string, number> = {};
	const perSlot = new Map<DisplaySlot, Record<string, number>>();
	for (const e of load1) {
		const it = e.pick?.item;
		if (!it) continue;
		const own = perSlot.get(e.slot) ?? {};
		for (const k of capKeys) {
			const v = it.stats[k] ?? 0;
			if (!v) continue;
			totals[k] = (totals[k] ?? 0) + v;
			own[k] = (own[k] ?? 0) + v;
		}
		perSlot.set(e.slot, own);
	}
	const others: Partial<Record<DisplaySlot, Record<string, number>>> = {};
	for (const d of DISPLAY_SLOTS) {
		const own = perSlot.get(d.key) ?? {};
		const o: Record<string, number> = {};
		for (const k of capKeys)
			o[k] = Math.max(0, (totals[k] ?? 0) - (own[k] ?? 0));
		others[d.key] = o;
	}

	const weaponTypes: Array<WeaponType> = [];
	for (const e of load1) {
		const wt = e.pick?.item.weaponType;
		if (wt && (e.id === "mainHand" || e.id === "offHand" || e.id === "ranged"))
			weaponTypes.push(wt);
	}
	const ctx2: ScoreContext = weaponTypes.length
		? { ...ctx, skillKeys: skillKeysFor(weaponTypes, ctx.spec) }
		: ctx;

	const pass2 = rankAllOnce(bySlot, f, ctx2, others);
	return {
		ranked: pass2,
		loadout: buildLoadout(pass2, rangedName),
		others,
		ctx: ctx2,
	};
}
