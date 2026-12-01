import { useEffect, useMemo, useState } from "react";
import rawIndex from "./items/index.json";
import type {
	BisEntry,
	Item,
	ItemIndex,
	ItemSlot,
	ItemSource,
	RawItem,
} from "./types";
import rawUnconfirmed from "./unconfirmed.json";
import { loadWhereSlot } from "./where";

export const ITEM_INDEX = rawIndex as unknown as ItemIndex;

/** One lazy chunk per slot file (index.json is imported statically above). */
const LOADERS = import.meta.glob<{ default: Array<RawItem> }>([
	"./items/*.json",
	"!./items/index.json",
]);

/** Wowhead Forever "Unconfirmed" ids (unconfirmed.json, build_unconfirmed.py). */
const UNCONFIRMED: ReadonlySet<number> = new Set(
	(rawUnconfirmed as { ids: Array<number> }).ids,
);

/**
 * Item marked "Unconfirmed in Forever" on Wowhead: present in the game data but
 * not confirmed in game (may be unavailable or have different stats).
 */
export function isUnconfirmed(id: number): boolean {
	return UNCONFIRMED.has(id);
}

export const UNCONFIRMED_TEXT =
	"Ainda não confirmado no WoW Forever segundo o Wowhead — pode não estar disponível ou ter atributos diferentes.";

export function wowheadItemUrl(id: number): string {
	return `https://www.wowhead.com/forever/item=${id}`;
}

export function sourceUrl(
	s: Pick<ItemSource, "ref" | "refUrl">,
): string | null {
	return s.refUrl ?? ITEM_INDEX.refs[s.ref] ?? null;
}

/** Guide page of a bis[] entry (index.bisPages["{guide}:{class}:{spec}"]), or null if unknown. */
export function bisPageUrl(
	b: Pick<BisEntry, "guide" | "class" | "spec">,
): string | null {
	return ITEM_INDEX.bisPages[`${b.guide}:${b.class}:${b.spec}`] ?? null;
}

const BIS_GUIDE_LABEL: Record<string, string> = {
	wfbis: "wowforeverbislist",
	wowgg: "wow.gg",
};

export function bisGuideLabel(guide: string): string {
	return BIS_GUIDE_LABEL[guide] ?? guide;
}

function normalizeSource(s: RawItem["sources"][number]): ItemSource {
	return {
		...s,
		type: s.type,
		detail: s.detail ?? null,
		zone: s.zone ?? null,
		faction: s.faction ?? null,
		ref: s.ref,
		refUrl: s.refUrl ?? null,
		confidence: s.confidence ?? "low",
	};
}

export function normalizeItem(r: RawItem): Item {
	return {
		...r,
		icon: r.icon ?? null,
		ilvl: r.ilvl ?? null,
		subclass: r.subclass ?? null,
		// stats is always present per schema, but tolerate partial files
		stats: r.stats ?? {},
		effects: r.effects ?? [],
		setBonuses: r.setBonuses ?? [],
		guides: r.guides ?? [],
		notes: r.notes ?? [],
		classes: r.classes ?? [],
		usableBy: r.usableBy ?? [],
		droppedBy: r.droppedBy ?? null,
		dropChance: r.dropChance ?? null,
		wowheadSummary: r.wowheadSummary ?? null,
		bind: r.bind ?? null,
		unique: !!r.unique,
		sources: (r.sources.length
			? r.sources
			: [{ type: "unknown", ref: "discover", confidence: "low" as const }]
		).map(normalizeSource),
	};
}

/**
 * Recipes ("Pattern: X", "Plans: X"...) come with the crafted item's tooltip but
 * are not equippable: keep them out of the recommendations.
 */
const RECIPE_RE = /^(Pattern|Plans|Schematic|Formula|Recipe|Design|Manual):/;

export function isEquippable(r: RawItem): boolean {
	return !RECIPE_RE.test(r.name);
}

/* ---------- cache ---------- */

const cache = new Map<ItemSlot, Array<Item>>();
const pending = new Map<ItemSlot, Promise<Array<Item>>>();
const failed = new Set<ItemSlot>();

export function slotAvailable(slot: ItemSlot): boolean {
	return !!ITEM_INDEX.files[slot];
}

function loaderFor(slot: ItemSlot) {
	const file = ITEM_INDEX.files[slot];
	if (!file) return null;
	return LOADERS[`./items/${file}`] ?? null;
}

export function loadSlot(slot: ItemSlot): Promise<Array<Item>> {
	const hit = cache.get(slot);
	if (hit) return Promise.resolve(hit);
	const p = pending.get(slot);
	if (p) return p;
	const loader = loaderFor(slot);
	if (!loader) {
		cache.set(slot, []);
		return Promise.resolve([]);
	}
	// where/<slot>.json ("Onde pegar" detalhado) comes with the items file; it never rejects
	const file = ITEM_INDEX.files[slot] ?? "";
	const promise = Promise.all([loader(), loadWhereSlot(slot, file)])
		.then(([m]) => {
			const list = Array.isArray(m.default)
				? m.default.filter(isEquippable).map(normalizeItem)
				: [];
			cache.set(slot, list);
			failed.delete(slot);
			return list;
		})
		.catch((err: unknown) => {
			// catalog is regenerated in place; a half-written file must not break the page
			console.warn(`[catalog] falha ao carregar ${slot}`, err);
			failed.add(slot);
			cache.set(slot, []);
			return [] as Array<Item>;
		})
		.finally(() => pending.delete(slot));
	pending.set(slot, promise);
	return promise;
}

/** Item by id among the slot files already loaded (never triggers a load). */
export function findLoadedItem(id: number): Item | null {
	for (const list of cache.values()) {
		const hit = list.find((x) => x.id === id);
		if (hit) return hit;
	}
	return null;
}

/**
 * Item by id anywhere in the catalog: loaded slots first, then the other slot
 * files one by one (`prefer` first). Only called on user action.
 */
export async function findItem(
	id: number,
	prefer?: ItemSlot,
): Promise<Item | null> {
	const hit = findLoadedItem(id);
	if (hit) return hit;
	const order = [
		...(prefer ? [prefer] : []),
		...ITEM_INDEX.slotOrder.filter((s) => s !== prefer),
	];
	for (const slot of order) {
		if (cache.has(slot)) continue;
		const list = await loadSlot(slot);
		const found = list.find((x) => x.id === id);
		if (found) return found;
	}
	return null;
}

export interface CatalogState {
	/** items of the requested slots that are already loaded */
	items: Array<Item>;
	loading: boolean;
	failedSlots: Array<ItemSlot>;
}

/**
 * Loads only the requested slot files (cached across calls/class switches).
 * Renders whatever is already cached immediately.
 */
export function useCatalog(slots: Array<ItemSlot>): CatalogState {
	const key = [...slots].sort().join(",");
	const [version, setVersion] = useState(0);

	useEffect(() => {
		let alive = true;
		const missing = key
			.split(",")
			.filter(Boolean)
			.filter((s) => !cache.has(s as ItemSlot)) as Array<ItemSlot>;
		if (!missing.length) return;
		Promise.all(missing.map(loadSlot)).then(() => {
			if (alive) setVersion((v) => v + 1);
		});
		return () => {
			alive = false;
		};
	}, [key]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` força recomputar após o lazy-load dos slots
	return useMemo(() => {
		const list = key.split(",").filter(Boolean) as Array<ItemSlot>;
		const items: Array<Item> = [];
		let loading = false;
		for (const s of list) {
			const c = cache.get(s);
			if (c) items.push(...c);
			else loading = true;
		}
		return {
			items,
			loading,
			failedSlots: list.filter((s) => failed.has(s)),
		};
		// version: re-read the module cache after loads finish
	}, [key, version]);
}
