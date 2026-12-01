import rawPresets from "@/components/wow-rogue-bis/data/bis-presets.json";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import type {
	BisPreset,
	BisPresetsFile,
	ClassDef,
	ClassId,
	Item,
	PositionId,
} from "@/components/wow-rogue-bis/data/types";
import type { LoadoutEntry, Recommendation } from "./loadout";
import { POSITIONS } from "./loadout";
import type { Filters, RankedItem, ScoreContext } from "./scoring";
import {
	acceptedItemSlots,
	eligibility,
	filterIssues,
	rawScore,
	visibleSources,
} from "./scoring";

export const BIS_PRESETS: Array<BisPreset> = (
	rawPresets as unknown as BisPresetsFile
).presets;

/** Preset the legacy `wrb:bismode:v1 = preset` maps to. */
export const DEFAULT_PRESET_ID = "wowsims-forever-rogue-p1";

/** Legacy toggle (wrb:bismode:v1). Read only for the migration to sets. */
export type BisMode = "preset" | "calc";

/** Curated presets of a class/spec (any level), in file order. */
export function presetsFor(classId: ClassId, specId: string): Array<BisPreset> {
	return BIS_PRESETS.filter(
		(p) => p.classId === classId && p.specIds.includes(specId),
	);
}

/* ---------- sets ---------- */

export type SetSlots = Partial<Record<PositionId, number | null>>;

/** Set created by the user (localStorage `wrb:sets:v1:<classId>`). */
export interface UserSet {
	id: string;
	name: string;
	classId: ClassId;
	/** spec the set was made for (informative) */
	specIds?: Array<string>;
	slots: SetSlots;
	/** free text per position (informative, not scored) */
	enchants?: Partial<Record<PositionId, string>>;
	notes?: string;
	/** set id it was created from (preset:… / user:… / calc) */
	basedOn?: string;
	createdAt: number;
	updatedAt: number;
}

/** Normalized view of a built-in preset or a user set. */
export interface SetSource {
	kind: "builtin" | "user";
	/** selection id: `preset:<id>` or `user:<id>` */
	id: string;
	label: string;
	slots: SetSlots;
	names?: BisPreset["names"];
	missing?: BisPreset["missing"];
	notes?: BisPreset["notes"];
	warnings?: BisPreset["warnings"];
	enchants?: BisPreset["enchants"];
}

export const CALC_ID = "calc";
export const presetSetId = (p: BisPreset) => `preset:${p.id}`;
export const userSetId = (s: UserSet) => `user:${s.id}`;

export function presetSource(p: BisPreset): SetSource {
	return {
		kind: "builtin",
		id: presetSetId(p),
		label: p.label,
		slots: p.slots,
		names: p.names,
		missing: p.missing,
		notes: p.notes,
		warnings: p.warnings,
		enchants: p.enchants,
	};
}

export function userSource(s: UserSet): SetSource {
	return {
		kind: "user",
		id: userSetId(s),
		label: s.name,
		slots: s.slots,
		enchants: s.enchants,
	};
}

export function newSetId(): string {
	try {
		return crypto.randomUUID();
	} catch {
		return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	}
}

/** "Set N" with the first N not used by the class sets. */
export function nextSetName(sets: Array<UserSet>, base = "Set"): string {
	const names = new Set(sets.map((s) => s.name.trim().toLowerCase()));
	for (let n = 1; ; n++) {
		const name = `${base} ${n}`;
		if (!names.has(name.toLowerCase())) return name;
	}
}

/** Copy name that doesn't clash: "X (cópia)", "X (cópia 2)"… */
export function copyName(sets: Array<UserSet>, name: string): string {
	const names = new Set(sets.map((s) => s.name.trim().toLowerCase()));
	const base = `${name} (cópia`;
	if (!names.has(`${base})`.toLowerCase())) return `${base})`;
	for (let n = 2; ; n++) {
		const c = `${base} ${n})`;
		if (!names.has(c.toLowerCase())) return c;
	}
}

/* ---------- ranking marks ---------- */

/** Position id → display slot (finger1 → finger…). */
function positionSlot(id: string): DisplaySlot {
	return id.replace(/[12]$/, "") as DisplaySlot;
}

function idsBySlot(slots: SetSlots): Map<DisplaySlot, Set<number>> {
	const m = new Map<DisplaySlot, Set<number>>();
	for (const [pos, id] of Object.entries(slots)) {
		if (id == null) continue;
		const s = positionSlot(pos);
		const set = m.get(s) ?? new Set<number>();
		set.add(id);
		m.set(s, set);
	}
	return m;
}

/** Why the class can't use the item at this level in this slot (null = usable). */
export function unusableReason(
	item: Item,
	slot: DisplaySlot,
	cls: ClassDef,
	level: number,
): string | null {
	if (!acceptedItemSlots(slot, cls, 60).includes(item.slot))
		return `não vai no slot ${slot}`;
	if (!eligibility(item, cls, 60)) return `${cls.name} não pode usar`;
	if (item.reqLevel > level) return `requer nível ${item.reqLevel}`;
	if (
		!acceptedItemSlots(slot, cls, level).includes(item.slot) ||
		!eligibility(item, cls, level)
	)
		return `não utilizável no nível ${level}`;
	return null;
}

/**
 * Marks the set items in every ranked list. A set item hidden by the filters
 * (source type, faction, zone…) is still scored and inserted in its ranked
 * position with `outOfFilter` (and `filterIssues` when the unverified/iLvl
 * filters are the reason), so its calculated score stays visible. User
 * sets also keep items the class can't use at the current level (`unusable`):
 * the user chose them, so they're shown with a warning instead of dropped.
 */
export function markSetRanked(
	ranked: Recommendation["ranked"],
	src: SetSource,
	itemsById: Map<number, Item>,
	f: Filters,
	ctx: ScoreContext,
	others: Recommendation["others"],
): Recommendation["ranked"] {
	const ids = idsBySlot(src.slots);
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
			let unusable: string | undefined;
			if (src.kind === "builtin") {
				if (!acceptedItemSlots(s.key, ctx.cls, f.level).includes(item.slot))
					continue;
				if (item.reqLevel > f.level || !eligibility(item, ctx.cls, f.level))
					continue;
			} else {
				if (!acceptedItemSlots(s.key, ctx.cls, 60).includes(item.slot))
					continue;
				unusable = unusableReason(item, s.key, ctx.cls, f.level) ?? undefined;
			}
			const raw = rawScore(item, s.key, ctx, others[s.key]).total;
			const visible = visibleSources(item, f);
			const issues = filterIssues(item, f);
			const r: RankedItem = {
				item,
				raw,
				score: max > 0 ? Math.max(0, Math.round((raw / max) * 100)) : 0,
				sources: visible.length ? visible : item.sources,
				bis: true,
				outOfFilter: !unusable,
				unusable,
				filterIssues: issues.length ? issues : undefined,
			};
			const at = list.findIndex((x) => x.raw < raw);
			if (at < 0) list.push(r);
			else list.splice(at, 0, r);
		}
		return { ...s, ranked: list };
	});
}

/** Swaps each entry's ranking (and pick) for the marked version. */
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

export const isTwoHand = (it: Item | undefined | null) =>
	!!it && (it.slot === "two-hand" || !!it.twoHanded);

/**
 * Set shown in the Armory.
 * - built-in: preset items where available; empty, missing or unusable
 *   positions fall back to the best calculated item not already used by
 *   another position of the same slot (`fallback`).
 * - user: set items (even unusable ones, flagged); empty positions stay empty
 *   (`empty`) and carry the best calculated item only as a `suggestion`, so
 *   stats and iLvl reflect exactly what the user put in the set.
 */
export function buildSetLoadout(
	calc: Array<LoadoutEntry>,
	src: SetSource,
): Array<LoadoutEntry> {
	const used = new Map<DisplaySlot, Set<number>>();
	const use = (s: DisplaySlot, id: number) => {
		const set = used.get(s) ?? new Set<number>();
		set.add(id);
		used.set(s, set);
	};

	// pass 1: set items
	const fromSet = new Map<string, RankedItem>();
	for (const e of calc) {
		const id = src.slots[e.id as PositionId];
		if (id == null) continue;
		const r = e.ranked.find((x) => x.item.id === id);
		if (r) {
			fromSet.set(e.id, r);
			use(e.slot, id);
		}
	}
	const mh2H = isTwoHand(fromSet.get("mainHand")?.item);

	// pass 2: gaps
	return calc.map((e) => {
		const pos = e.id as PositionId;
		const note = src.notes?.[pos];
		const warning = src.warnings?.includes(pos) ?? false;
		const enchant = src.enchants?.[pos] || undefined;
		const inSet = fromSet.get(e.id);
		if (inSet)
			return {
				...e,
				pick: inSet,
				blockedBy2H: false,
				preset: { kind: "bis" as const, note, warning, enchant },
			};
		if (e.id === "offHand" && mh2H)
			return { ...e, pick: null, blockedBy2H: true };

		const id = src.slots[pos];
		const missing = src.missing?.[pos];
		const taken = used.get(e.slot) ?? new Set<number>();
		const best = e.ranked.find((r) => !taken.has(r.item.id)) ?? null;

		if (src.kind === "user")
			return {
				...e,
				pick: null,
				blockedBy2H: false,
				preset: {
					kind: "empty" as const,
					enchant,
					suggestion: best,
					reason:
						id != null ? `item ${id} não está no catálogo` : "vazio no set",
				},
			};

		const reason = missing
			? `${missing.name} não está no catálogo`
			: id != null
				? `${src.names?.[pos] ?? `item ${id}`} indisponível neste nível/classe`
				: "vazio no preset";
		if (best) use(e.slot, best.item.id);
		return {
			...e,
			pick: best,
			blockedBy2H: false,
			preset: {
				kind: "fallback" as const,
				note,
				warning,
				enchant,
				reason,
				missingName: missing?.name,
			},
		};
	});
}

/* ---------- editing ---------- */

const PAIR: Partial<Record<PositionId, PositionId>> = {
	finger1: "finger2",
	finger2: "finger1",
	trinket1: "trinket2",
	trinket2: "trinket1",
	mainHand: "offHand",
	offHand: "mainHand",
};

const POS_LABEL = new Map(POSITIONS.map((p) => [p.id, p.label]));
const posLabel = (p: PositionId) => POS_LABEL.get(p) ?? p;

/** Positions the item can go to for this class (any level). */
export function candidatePositions(
	item: Item,
	cls: ClassDef,
): Array<{ id: PositionId; label: string; slot: DisplaySlot }> {
	return POSITIONS.filter((p) =>
		acceptedItemSlots(p.slot, cls, 60).includes(item.slot),
	).map((p) => ({ id: p.id as PositionId, label: p.label, slot: p.slot }));
}

/**
 * Puts `item` (or nothing) in `pos`, keeping the loadout rules:
 * a two-hander empties the off hand (and vice versa), a Unique item is moved
 * from the paired position instead of doubled. Returns what changed besides
 * `pos`, so the UI can tell the user.
 */
export function applyEquip(
	slots: SetSlots,
	pos: PositionId,
	item: Item | null,
	itemsById: Map<number, Item>,
): { slots: SetSlots; notices: Array<string> } {
	const next: SetSlots = { ...slots, [pos]: item?.id ?? null };
	const notices: Array<string> = [];
	if (!item) return { slots: next, notices };

	const pair = PAIR[pos];
	if (pair && next[pair] === item.id && item.unique) {
		next[pair] = null;
		notices.push(
			`${item.name} é Unique: saiu de ${posLabel(pair)} e foi para ${posLabel(pos)}.`,
		);
	}
	if (pos === "mainHand" && isTwoHand(item) && next.offHand != null) {
		const oh = itemsById.get(next.offHand);
		next.offHand = null;
		notices.push(
			`${item.name} é de duas mãos: off hand${oh ? ` (${oh.name})` : ""} removida.`,
		);
	}
	if (pos === "offHand" && next.mainHand != null) {
		const mh = itemsById.get(next.mainHand);
		if (isTwoHand(mh)) {
			next.mainHand = null;
			notices.push(
				`Main hand de duas mãos (${mh?.name}) removida para usar a off hand.`,
			);
		}
	}
	return { slots: next, notices };
}
