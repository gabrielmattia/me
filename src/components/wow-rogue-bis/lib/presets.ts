import rawPresets from "@/components/wow-rogue-bis/data/bis-presets.json";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import type {
	BisPreset,
	BisPresetsFile,
	ClassId,
	Item,
	PositionId,
} from "@/components/wow-rogue-bis/data/types";
import type { LoadoutEntry, Recommendation } from "./loadout";
import type { Filters, RankedItem, ScoreContext } from "./scoring";
import {
	acceptedItemSlots,
	eligibility,
	rawScore,
	visibleSources,
} from "./scoring";

export const BIS_PRESETS: Array<BisPreset> = (
	rawPresets as unknown as BisPresetsFile
).presets;

export type BisMode = "preset" | "calc";

/** Curated preset for a class/spec (any level). */
export function findPreset(classId: ClassId, specId: string): BisPreset | null {
	return (
		BIS_PRESETS.find(
			(p) => p.classId === classId && p.specIds.includes(specId),
		) ?? null
	);
}

/** Position id → display slot (finger1 → finger…). */
function positionSlot(id: string): DisplaySlot {
	return id.replace(/[12]$/, "") as DisplaySlot;
}

function presetIdsBySlot(p: BisPreset): Map<DisplaySlot, Set<number>> {
	const m = new Map<DisplaySlot, Set<number>>();
	for (const [pos, id] of Object.entries(p.slots)) {
		if (id == null) continue;
		const s = positionSlot(pos);
		const set = m.get(s) ?? new Set<number>();
		set.add(id);
		m.set(s, set);
	}
	return m;
}

/**
 * Marks the preset items in every ranked list. A preset item hidden by the
 * filters (source type, faction, zone…) is still scored and inserted in its
 * ranked position with `outOfFilter`, so its calculated score stays visible.
 */
export function markPresetRanked(
	ranked: Recommendation["ranked"],
	preset: BisPreset,
	itemsById: Map<number, Item>,
	f: Filters,
	ctx: ScoreContext,
	others: Recommendation["others"],
): Recommendation["ranked"] {
	const ids = presetIdsBySlot(preset);
	return ranked.map((s) => {
		const want = ids.get(s.key);
		if (!want) return s;
		const list: Array<RankedItem> = s.ranked.map((r) =>
			want.has(r.item.id) ? { ...r, bis: true } : r,
		);
		const max = s.ranked[0]?.raw ?? 0;
		for (const id of want) {
			if (list.some((r) => r.item.id === id)) continue;
			const item = itemsById.get(id);
			if (!item) continue;
			if (!acceptedItemSlots(s.key, ctx.cls, f.level).includes(item.slot))
				continue;
			if (item.reqLevel > f.level || !eligibility(item, ctx.cls, f.level))
				continue;
			const raw = rawScore(item, s.key, ctx, others[s.key]).total;
			const visible = visibleSources(item, f);
			const r: RankedItem = {
				item,
				raw,
				score: max > 0 ? Math.max(0, Math.round((raw / max) * 100)) : 0,
				sources: visible.length ? visible : item.sources,
				bis: true,
				outOfFilter: true,
			};
			const at = list.findIndex((x) => x.raw < raw);
			if (at < 0) list.push(r);
			else list.splice(at, 0, r);
		}
		return { ...s, ranked: list };
	});
}

/** Swaps each entry's ranking (and pick) for the BiS-marked version. */
export function withRanked(
	loadout: Array<LoadoutEntry>,
	ranked: Recommendation["ranked"],
): Array<LoadoutEntry> {
	const bySlot = new Map(ranked.map((r) => [r.key, r.ranked]));
	return loadout.map((e) => {
		const list = bySlot.get(e.slot) ?? e.ranked;
		const pick = e.pick
			? (list.find((r) => r.item.id === e.pick!.item.id) ?? e.pick)
			: null;
		return { ...e, ranked: list, pick };
	});
}

const isTwoHand = (it: Item | undefined) =>
	!!it && (it.slot === "two-hand" || !!it.twoHanded);

/**
 * Set shown in "BiS WoWSims" mode: preset items where available; empty,
 * missing or unusable positions fall back to the best calculated item not
 * already used by another position of the same slot.
 */
export function buildPresetLoadout(
	calc: Array<LoadoutEntry>,
	preset: BisPreset,
): Array<LoadoutEntry> {
	const used = new Map<DisplaySlot, Set<number>>();
	const use = (s: DisplaySlot, id: number) => {
		const set = used.get(s) ?? new Set<number>();
		set.add(id);
		used.set(s, set);
	};

	// pass 1: preset items
	const fromPreset = new Map<string, RankedItem>();
	for (const e of calc) {
		const id = preset.slots[e.id as PositionId];
		if (id == null) continue;
		const r = e.ranked.find((x) => x.item.id === id);
		if (r) {
			fromPreset.set(e.id, r);
			use(e.slot, id);
		}
	}
	const mh2H = isTwoHand(fromPreset.get("mainHand")?.item);

	// pass 2: fallbacks
	return calc.map((e) => {
		const pos = e.id as PositionId;
		const note = preset.notes?.[pos];
		const warning = preset.warnings?.includes(pos) ?? false;
		const bis = fromPreset.get(e.id);
		if (bis)
			return {
				...e,
				pick: bis,
				blockedBy2H: false,
				preset: { kind: "bis" as const, note, warning },
			};
		if (e.id === "offHand" && mh2H)
			return { ...e, pick: null, blockedBy2H: true };

		const id = preset.slots[pos];
		const missing = preset.missing?.[pos];
		const reason = missing
			? `${missing.name} não está no catálogo`
			: id != null
				? `${preset.names?.[pos] ?? `item ${id}`} indisponível neste nível/classe`
				: "vazio no preset";
		const taken = used.get(e.slot) ?? new Set<number>();
		const pick = e.ranked.find((r) => !taken.has(r.item.id)) ?? null;
		if (pick) use(e.slot, pick.item.id);
		return {
			...e,
			pick,
			blockedBy2H: false,
			preset: {
				kind: "fallback" as const,
				note,
				warning,
				reason,
				missingName: missing?.name,
			},
		};
	});
}
