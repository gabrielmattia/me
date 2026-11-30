import type { ReactNode } from "react";
import {
	createContext,
	useCallback,
	useContext,
	useDeferredValue,
	useEffect,
	useMemo,
	useState,
} from "react";
import { useCatalog } from "@/components/wow-rogue-bis/data/catalog";
import {
	DEFAULT_CLASS,
	DEFAULT_SPEC,
	getClass,
	getSpec,
} from "@/components/wow-rogue-bis/data/classes";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import { DISPLAY_SLOTS } from "@/components/wow-rogue-bis/data/meta";
import type {
	BisPreset,
	ClassDef,
	ClassId,
	Item,
	ItemSlot,
	SpecDef,
} from "@/components/wow-rogue-bis/data/types";
import type { LoadoutEntry, Recommendation } from "./loadout";
import { groupBySlot, recommend } from "./loadout";
import type { BisMode } from "./presets";
import {
	buildPresetLoadout,
	findPreset,
	markPresetRanked,
	withRanked,
} from "./presets";
import type { Filters, ScorePart } from "./scoring";
import {
	acceptedItemSlots,
	buildScoreContext,
	classItemSlots,
	DEFAULT_FILTERS,
	rawScore,
} from "./scoring";
import { readStored, useLocalStorage } from "./storage";

export interface ClassSelection {
	classId: ClassId;
	specId: string;
}

interface AppState {
	/** loaded items usable-slot-wise by the selected class (partial while loading) */
	items: Array<Item>;
	itemsBySlot: Map<ItemSlot, Array<Item>>;
	itemsById: Map<number, Item>;
	loading: boolean;
	failedSlots: Array<ItemSlot>;
	cls: ClassDef;
	spec: SpecDef;
	setClassSpec: (classId: ClassId, specId?: string) => void;
	filters: Filters;
	setFilters: (f: Filters | ((f: Filters) => Filters)) => void;
	resetFilters: () => void;
	/** spec weights + user overrides (before leveling multipliers) */
	weights: Record<string, number>;
	weightOverrides: Record<string, number>;
	setWeight: (key: string, value: number) => void;
	resetWeights: () => void;
	/** calculated recommendation (ranked lists carry the BiS preset marks) */
	rec: Recommendation;
	/** curated preset for this class/spec (any level) */
	preset: BisPreset | null;
	/** preset applies at the current level */
	presetActive: boolean;
	bisMode: BisMode;
	setBisMode: (m: BisMode) => void;
	/** set shown in the Armory: preset (with fallbacks) or calculated */
	loadout: Array<LoadoutEntry>;
	/** true when `loadout` is the preset set */
	showingPreset: boolean;
	explain: (item: Item) => {
		slot: DisplaySlot;
		total: number;
		parts: Array<ScorePart>;
	} | null;
	obtained: Array<number>;
	hunts: Array<number>;
	toggleObtained: (id: number) => void;
	toggleHunt: (id: number) => void;
	selected: Item | null;
	openItem: (item: Item | null) => void;
}

const Ctx = createContext<AppState | null>(null);

const DEFAULT_SELECTION: ClassSelection = {
	classId: DEFAULT_CLASS,
	specId: DEFAULT_SPEC,
};

/** v1 (Rogue-only) obtained/hunts lists move into the rogue namespace once. */
function migrateLegacy() {
	try {
		const ls = window.localStorage;
		for (const k of ["obtained", "hunts"]) {
			const v2 = `wrb:${k}:v2:rogue`;
			if (ls.getItem(v2) == null) {
				const old = readStored<Array<number>>(`wrb:${k}:v1`);
				if (Array.isArray(old) && old.length)
					ls.setItem(v2, JSON.stringify(old));
			}
		}
		// filters v1 predate the "world-drop" source type: enable it once
		const f = readStored<Partial<Filters> & { rev?: number }>("wrb:filters:v1");
		if (f && f.rev !== 2) {
			const types = f.sourceTypes ?? [];
			if (types.includes("drop") && !types.includes("world-drop"))
				types.push("world-drop");
			ls.setItem(
				"wrb:filters:v1",
				JSON.stringify({ ...f, sourceTypes: types, rev: 2 }),
			);
		}
	} catch {
		/* storage unavailable */
	}
}

/** First paperdoll slot that accepts the item for this class. */
export function primarySlot(item: Item, cls: ClassDef): DisplaySlot | null {
	return (
		DISPLAY_SLOTS.find((d) =>
			acceptedItemSlots(d.key, cls, 60).includes(item.slot),
		)?.key ?? null
	);
}

export function AppStateProvider({ children }: { children: ReactNode }) {
	// must run before the storage hooks below read their keys
	useEffect(migrateLegacy, []);

	const [selection, setSelection] = useLocalStorage<ClassSelection>(
		"wrb:class:v1",
		DEFAULT_SELECTION,
	);
	const cls = getClass(selection.classId);
	const spec = getSpec(cls, selection.specId);

	const [filters, setFilters, resetFilters] = useLocalStorage<Filters>(
		"wrb:filters:v1",
		DEFAULT_FILTERS,
	);
	const [weightOverrides, setOverrides, resetWeights] = useLocalStorage<
		Record<string, number>
	>(`wrb:weights:v2:${cls.id}:${spec.id}`, {});
	const [obtained, setObtained] = useLocalStorage<Array<number>>(
		`wrb:obtained:v2:${cls.id}`,
		[],
	);
	const [hunts, setHunts] = useLocalStorage<Array<number>>(
		`wrb:hunts:v2:${cls.id}`,
		[],
	);
	const [selected, setSelected] = useState<Item | null>(null);

	const setClassSpec = useCallback(
		(classId: ClassId, specId?: string) => {
			const c = getClass(classId);
			setSelection({ classId: c.id, specId: getSpec(c, specId ?? "").id });
		},
		[setSelection],
	);

	const setWeight = useCallback(
		(key: string, value: number) =>
			setOverrides((o) => ({ ...o, [key]: value })),
		[setOverrides],
	);

	const toggle = (set: typeof setObtained) => (id: number) =>
		set((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
	// biome-ignore lint/correctness/useExhaustiveDependencies: `toggle` é puro (não captura estado)
	const toggleObtained = useMemo(() => toggle(setObtained), [setObtained]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `toggle` é puro (não captura estado)
	const toggleHunt = useMemo(() => toggle(setHunts), [setHunts]);

	const slots = useMemo(() => classItemSlots(cls), [cls]);
	const { items, loading, failedSlots } = useCatalog(slots);
	const itemsBySlot = useMemo(() => groupBySlot(items), [items]);
	const itemsById = useMemo(
		() => new Map(items.map((i) => [i.id, i])),
		[items],
	);

	const weights = useMemo(
		() => ({ ...spec.weights, ...weightOverrides }),
		[spec, weightOverrides],
	);

	// heavy work follows the deferred values so sliders/selects stay responsive
	const dFilters = useDeferredValue(filters);
	const dWeights = useDeferredValue(weights);
	const ctx = useMemo(
		() =>
			buildScoreContext(
				cls,
				spec,
				dWeights,
				dFilters.level,
				dFilters.levelingWeights,
			),
		[cls, spec, dWeights, dFilters.level, dFilters.levelingWeights],
	);
	const rawRec = useMemo(
		() => recommend(itemsBySlot, dFilters, ctx),
		[itemsBySlot, dFilters, ctx],
	);

	const [bisModeState, setBisModeState] = useLocalStorage<{ mode: BisMode }>(
		"wrb:bismode:v1",
		{ mode: "preset" },
	);
	const bisMode = bisModeState.mode;
	const setBisMode = useCallback(
		(mode: BisMode) => setBisModeState({ mode }),
		[setBisModeState],
	);
	const preset = useMemo(() => findPreset(cls.id, spec.id), [cls.id, spec.id]);
	const presetActive = !!preset && dFilters.level >= preset.minLevel;

	const view = useMemo(() => {
		if (!preset || !presetActive)
			return { rec: rawRec, calc: rawRec.loadout, presetLoadout: null };
		const ranked = markPresetRanked(
			rawRec.ranked,
			preset,
			itemsById,
			dFilters,
			rawRec.ctx,
			rawRec.others,
		);
		const calc = withRanked(rawRec.loadout, ranked);
		return {
			rec: { ...rawRec, ranked, loadout: calc },
			calc,
			presetLoadout: buildPresetLoadout(calc, preset),
		};
	}, [rawRec, preset, presetActive, itemsById, dFilters]);
	const rec = view.rec;
	const presetLoadout = bisMode === "preset" ? view.presetLoadout : null;
	const showingPreset = !!presetLoadout;
	const loadout = presetLoadout ?? view.calc;

	const explain = useCallback(
		(item: Item) => {
			const slot = primarySlot(item, cls);
			if (!slot) return null;
			return { slot, ...rawScore(item, slot, rec.ctx, rec.others[slot]) };
		},
		[cls, rec],
	);

	const value: AppState = {
		items,
		itemsBySlot,
		itemsById,
		loading,
		failedSlots,
		cls,
		spec,
		setClassSpec,
		filters,
		setFilters,
		resetFilters,
		weights,
		weightOverrides,
		setWeight,
		resetWeights,
		rec,
		preset,
		presetActive,
		bisMode,
		setBisMode,
		loadout,
		showingPreset,
		explain,
		obtained,
		hunts,
		toggleObtained,
		toggleHunt,
		selected,
		openItem: setSelected,
	};
	return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
	const v = useContext(Ctx);
	if (!v) throw new Error("useApp outside provider");
	return v;
}
