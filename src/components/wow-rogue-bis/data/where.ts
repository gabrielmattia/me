/**
 * "Onde pegar" detalhado: data/where/ (QuestieDB Forever, build_where.py).
 * Schema: tools/wow-collector/SCHEMA.md → "Onde pegar detalhado".
 *
 * Loading:
 * - where/<slot>.json: lazy, loaded together with items/<slot>.json (catalog.loadSlot).
 * - index.json + quests.json + npcs.json + instances.json: only when an "Onde pegar"
 *   panel opens (dynamic import, cached in memory).
 * Everything goes through import.meta.glob so no JSON lands in the initial bundle
 * and tsc does not infer types from the big files.
 */
import { useEffect, useState } from "react";
import type { ClassId, ItemSlot } from "./types";

/* ---------- types ---------- */

export type ChanceSource = "wowhead" | "questie";

export interface WhereDrop {
	npc: number;
	chance?: number;
	chanceSource?: ChanceSource;
}

export interface WhereBase {
	quests?: Array<number>;
	questsVia?: "name";
	drops?: Array<WhereDrop>;
	dropsVia?: "name";
	dropCount?: number;
	dropZones?: Array<{ zone: number; npcs: number }>;
	objects?: Array<number>;
	objectCount?: number;
	vendors?: Array<number>;
	vendorCount?: number;
	vendorsVia?: "name";
	containers?: Array<number>;
}

export interface Where extends WhereBase {
	recipe?: WhereBase & { item: number };
	/** quests that ask for this item as an objective (not a way to obtain it) */
	usedIn?: Array<number>;
}

export interface QuestRef {
	npcs?: Array<number>;
	objects?: Array<number>;
	items?: Array<number>;
}

export interface Quest {
	name: string;
	level?: number;
	minLevel?: number;
	maxLevel?: number;
	faction?: "Alliance" | "Horde";
	races?: Array<string>;
	classes?: Array<ClassId>;
	zone?: number;
	category?: string;
	start?: QuestRef;
	end?: Omit<QuestRef, "items">;
	objectives?: string;
	pre?: Array<number>;
	preAll?: Array<number>;
	preAllStrict?: Array<number>;
	exclusive?: Array<number>;
	next?: number;
	breadcrumbFor?: number;
	chain?: Array<number>;
	chainHorde?: Array<number>;
	repeatable?: true;
	skill?: { id: number; value: number };
	rep?: { factionId: number; value: number };
	sourceItem?: number;
	/** items the quest gives (inferred from the catalog) */
	rewardItems?: Array<number>;
	/**
	 * absent: direct (QuestieDB itemKeys.questRewards); "sibling": copied from a
	 * quest with the same name and objectives; "name": catalog quest-name match
	 */
	rewardVia?: "sibling" | "name";
	foreverNew?: true;
	stub?: true;
}

export type NpcRank = "elite" | "rareelite" | "boss" | "rare";

export interface Npc {
	name: string;
	sub?: string;
	lvl?: number | [number, number];
	rank?: NpcRank;
	/** friendly to: A, H or both (absent = hostile) */
	react?: "A" | "H" | "AH";
	zone?: number;
	/** up to 3 coordinates (0–100) on the map of `zone`; absent inside instances */
	pts?: Array<[number, number]>;
	inst?: string;
	wing?: number;
	order?: number;
	bossRole?: "rare" | "summon";
	vendor?: true;
}

export interface WorldObject {
	name: string;
	zone?: number;
	pts?: Array<[number, number]>;
	inst?: string;
}

export interface Entrance {
	zone: number;
	x: number;
	y: number;
}

export interface Wing {
	name: string | null;
	entrances?: Array<Entrance>;
	orderNote?: string;
	bosses?: Array<number | { npc: null; name: string }>;
	rare?: Array<number>;
	summon?: Array<number>;
}

export interface Instance {
	name: string;
	type: "dungeon" | "raid";
	size?: number;
	areaId: number;
	zone?: number;
	entrances?: Array<Entrance>;
	minLevel?: number;
	minLevelSource?: string;
	mobLevels?: [number, number];
	wings?: Array<Wing>;
	rare?: Array<number>;
	ordered?: boolean;
	dropNpcs?: Array<number>;
	foreverNew?: true;
}

export interface WhereSourceInfo {
	repo?: string;
	commit?: string;
	date?: string;
	flavor?: string;
	license?: string;
}

export interface WhereIndex {
	schemaVersion: 1;
	source: {
		questiedb?: WhereSourceInfo;
		questie?: WhereSourceInfo;
		[k: string]: unknown;
	};
	urls: { quest: string; npc: string; object: string; item: string };
	files: Partial<Record<ItemSlot, string>>;
	counts: Partial<Record<ItemSlot, number>>;
	totals: Record<string, number>;
	/** AreaID -> zone name */
	zones: Record<string, string>;
}

export interface NpcsFile {
	npcs: Record<string, Npc>;
	objects: Record<string, WorldObject>;
	items: Record<string, { name: string }>;
}

/** Everything the detailed panel needs besides the per-slot file. */
export interface WhereDetails {
	index: WhereIndex;
	quests: Record<string, Quest>;
	npcs: NpcsFile;
	instances: Record<string, Instance>;
}

/* ---------- per-slot files (loaded with items/<slot>.json) ---------- */

const SLOT_LOADERS = import.meta.glob<{ default: Record<string, Where> }>([
	"./where/*.json",
	"!./where/index.json",
	"!./where/quests.json",
	"!./where/npcs.json",
	"!./where/instances.json",
]);

const slotCache = new Map<ItemSlot, Record<string, Where>>();
const slotPending = new Map<ItemSlot, Promise<void>>();

/**
 * Loads where/<file> for a slot (same file name as items/<file>). Never rejects:
 * a missing/broken file just means "no detailed data" (UI falls back to item.sources).
 */
export function loadWhereSlot(slot: ItemSlot, file: string): Promise<void> {
	if (slotCache.has(slot)) return Promise.resolve();
	const p = slotPending.get(slot);
	if (p) return p;
	const loader = SLOT_LOADERS[`./where/${file}`];
	if (!loader) {
		slotCache.set(slot, {});
		return Promise.resolve();
	}
	const promise = loader()
		.then((m) => {
			slotCache.set(slot, m.default ?? {});
		})
		.catch((err: unknown) => {
			console.warn(`[where] falha ao carregar ${slot}`, err);
			slotCache.set(slot, {});
		})
		.finally(() => slotPending.delete(slot));
	slotPending.set(slot, promise);
	return promise;
}

/** Detailed "onde pegar" relations of an item, or null (use item.sources). */
export function getWhere(item: { id: number; slot: ItemSlot }): Where | null {
	return slotCache.get(item.slot)?.[String(item.id)] ?? null;
}

/* ---------- shared detail files (only when the panel opens) ---------- */

const DETAIL_LOADERS = import.meta.glob<{ default: unknown }>([
	"./where/index.json",
	"./where/quests.json",
	"./where/npcs.json",
	"./where/instances.json",
]);

let details: WhereDetails | null = null;
let detailsPending: Promise<WhereDetails> | null = null;
const listeners = new Set<() => void>();

function load(name: string): Promise<unknown> {
	const loader = DETAIL_LOADERS[`./where/${name}.json`];
	if (!loader) return Promise.reject(new Error(`where/${name}.json ausente`));
	return loader().then((m) => m.default);
}

export function loadWhereDetails(): Promise<WhereDetails> {
	if (details) return Promise.resolve(details);
	if (detailsPending) return detailsPending;
	detailsPending = Promise.all([
		load("index"),
		load("quests"),
		load("npcs"),
		load("instances"),
	])
		.then(([index, quests, npcs, instances]) => {
			details = {
				index: index as WhereIndex,
				quests: quests as Record<string, Quest>,
				npcs: npcs as NpcsFile,
				instances: instances as Record<string, Instance>,
			};
			for (const l of listeners) l();
			return details;
		})
		.finally(() => {
			detailsPending = null;
		});
	return detailsPending;
}

/** Details if already loaded (never triggers a load). */
export function peekWhereDetails(): WhereDetails | null {
	return details;
}

export interface WhereDetailsState {
	data: WhereDetails | null;
	loading: boolean;
	error: Error | null;
	retry: () => void;
}

/** Loads the shared detail files when `enabled` (cached across dialogs). */
export function useWhereDetails(enabled: boolean): WhereDetailsState {
	const [data, setData] = useState<WhereDetails | null>(details);
	const [error, setError] = useState<Error | null>(null);
	const [attempt, setAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` refaz o carregamento no "tentar de novo"
	useEffect(() => {
		if (!enabled || details) {
			if (details) setData(details);
			return;
		}
		let alive = true;
		setError(null);
		loadWhereDetails().then(
			(d) => {
				if (alive) setData(d);
			},
			(err: unknown) => {
				console.warn("[where] falha ao carregar detalhes", err);
				if (alive)
					setError(err instanceof Error ? err : new Error(String(err)));
			},
		);
		return () => {
			alive = false;
		};
	}, [enabled, attempt]);

	return {
		data,
		loading: enabled && !data && !error,
		error,
		retry: () => setAttempt((a) => a + 1),
	};
}

/** Re-renders when the details finish loading elsewhere (no load triggered). */
export function usePeekWhereDetails(): WhereDetails | null {
	const [d, setD] = useState<WhereDetails | null>(details);
	useEffect(() => {
		if (details) {
			setD(details);
			return;
		}
		const l = () => setD(details);
		listeners.add(l);
		return () => {
			listeners.delete(l);
		};
	}, []);
	return d;
}

/* ---------- helpers ---------- */

export function whereUrl(
	index: WhereIndex,
	kind: keyof WhereIndex["urls"],
	id: number,
): string {
	return index.urls[kind].replace("{id}", String(id));
}

export function zoneName(index: WhereIndex, zone?: number | null): string {
	if (zone == null) return "";
	return index.zones[String(zone)] ?? `Zona ${zone}`;
}

/** "69.7, 73.2" */
export function fmtCoord(x: number, y: number): string {
	return `${x.toFixed(1)}, ${y.toFixed(1)}`;
}

/** TomTom waypoint command. */
export function wayCommand(zone: string, x: number, y: number): string {
	return `/way ${zone} ${x.toFixed(1)} ${y.toFixed(1)}`;
}

/**
 * Quest chain to show for the faction filter.
 * Returns one or two labelled variants (two only when the quest is neutral, the
 * Horde path differs and the filter is "both").
 */
export function chainVariants(
	q: Quest,
	faction: "both" | "Alliance" | "Horde",
): Array<{ label: string | null; steps: Array<number> }> {
	const chain = q.chain ?? [];
	if (!q.chainHorde) return chain.length ? [{ label: null, steps: chain }] : [];
	if (faction === "Horde") return [{ label: "Horde", steps: q.chainHorde }];
	if (faction === "Alliance") return [{ label: "Alliance", steps: chain }];
	return [
		{ label: "Alliance", steps: chain },
		{ label: "Horde", steps: q.chainHorde },
	];
}

/**
 * One-line summary for tooltip/cards. Uses the loaded details when available;
 * otherwise a light hint from the per-slot file only (no heavy load).
 */
export function whereSummary(
	w: Where,
	d: WhereDetails | null,
	faction: "both" | "Alliance" | "Horde" = "both",
): string | null {
	if (d) {
		const qs = (w.quests ?? [])
			.map((id) => d.quests[String(id)])
			.filter((q): q is Quest => !!q);
		const q =
			qs.find(
				(x) => faction === "both" || !x.faction || x.faction === faction,
			) ?? qs[0];
		if (q) {
			const steps = chainVariants(q, faction)[0]?.steps.length ?? 0;
			return steps
				? `Quest ${q.name} · ${steps} ${steps > 1 ? "quests" : "quest"} antes`
				: `Quest ${q.name}`;
		}
		const drop = w.drops?.[0];
		const npc = drop ? d.npcs.npcs[String(drop.npc)] : null;
		if (npc) {
			const inst = npc.inst ? d.instances[npc.inst] : null;
			if (inst) return `${npc.name} · ${inst.name}`;
			const z = zoneName(d.index, npc.zone);
			return z ? `${npc.name} · ${z}` : npc.name;
		}
		const v = w.vendors?.[0];
		const vendor = v != null ? d.npcs.npcs[String(v)] : null;
		if (vendor) {
			const z = zoneName(d.index, vendor.zone);
			return `Vendedor ${vendor.name}${z ? ` · ${z}` : ""}`;
		}
		if (w.recipe) {
			const r = d.npcs.items[String(w.recipe.item)];
			if (r) return `Receita ${r.name}`;
		}
	}
	const nq = w.quests?.length ?? 0;
	if (nq)
		return nq > 1 ? `${nq} quests · passo a passo` : "Quest · passo a passo";
	if (w.dropCount && w.dropZones)
		return `Dropa de ${w.dropCount} NPCs em ${w.dropZones.length}${w.dropZones.length >= 6 ? "+" : ""} zonas`;
	const nd = w.drops?.length ?? 0;
	if (nd)
		return nd > 1 ? `Dropa de ${nd} NPCs · localização` : "Drop · localização";
	const nv = w.vendorCount ?? w.vendors?.length ?? 0;
	if (nv)
		return nv > 1 ? `${nv} vendedores · localização` : "Vendedor · localização";
	if (w.recipe) return "Receita · de onde vem";
	return null;
}
