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
	PositionId,
	SpecDef,
} from "@/components/wow-rogue-bis/data/types";
import type { LoadoutEntry, Recommendation } from "./loadout";
import { groupBySlot, recommend } from "./loadout";
import type { BisMode, SetSource, UserSet } from "./presets";
import {
	applyEquip,
	buildSetLoadout,
	CALC_ID,
	copyName,
	DEFAULT_PRESET_ID,
	markSetRanked,
	newSetId,
	nextSetName,
	presetSetId,
	presetSource,
	presetsFor,
	userSetId,
	userSource,
	withRanked,
} from "./presets";
import type { Filters, HiddenCount, ScorePart } from "./scoring";
import {
	acceptedItemSlots,
	buildScoreContext,
	classItemSlots,
	countHidden,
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
	/** items removed by the unverified switch / iLvl range (other filters applied) */
	hidden: HiddenCount;
	/** spec weights + user overrides (before leveling multipliers) */
	weights: Record<string, number>;
	weightOverrides: Record<string, number>;
	setWeight: (key: string, value: number) => void;
	resetWeights: () => void;
	/** calculated recommendation (ranked lists carry the marks of the shown set) */
	rec: Recommendation;
	/** built-in presets of this class/spec (any level) */
	builtins: Array<{ preset: BisPreset; available: boolean }>;
	/** user sets of this class */
	userSets: Array<UserSet>;
	/** set shown (resolved; falls back to calc when the selection is unavailable) */
	active: ActiveSet;
	selectSet: (id: string) => void;
	/** creates a user set (empty or copy of the shown loadout) and selects it */
	createSet: (from: "empty" | "current", name?: string) => void;
	/** copies any set (built-in, user or calc) into a new user set and selects it */
	duplicateSet: (id: string) => void;
	renameSet: (id: string, name: string) => void;
	deleteSet: (id: string) => void;
	/** edits the active user set; returns notices about side effects */
	equipInSet: (pos: PositionId, item: Item | null) => Array<string>;
	setEnchant: (pos: PositionId, text: string) => void;
	setSetNotes: (text: string) => void;
	/** marks shown on set items (badge text/title) */
	mark: { short: string; long: string; title: string } | null;
	/** set shown in the Armory: set items (+ fallbacks/empties) or calculated */
	loadout: Array<LoadoutEntry>;
	/** true when `loadout` is a named set (built-in or user) */
	showingSet: boolean;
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

export type ActiveSet =
	| { kind: "calc"; id: string; label: string }
	| { kind: "builtin"; id: string; label: string; preset: BisPreset }
	| { kind: "user"; id: string; label: string; set: UserSet };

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

	const hidden = useMemo(
		() => countHidden(itemsBySlot, dFilters, cls),
		[itemsBySlot, dFilters, cls],
	);

	// legacy toggle: read only, decides the default selection (migration)
	const [bisModeState] = useLocalStorage<{ mode: BisMode }>("wrb:bismode:v1", {
		mode: "preset",
	});
	const [userSets, setUserSets] = useLocalStorage<Array<UserSet>>(
		`wrb:sets:v1:${cls.id}`,
		[],
	);
	const [activeSel, setActiveSel] = useLocalStorage<{ id: string | null }>(
		`wrb:activeset:v1:${cls.id}`,
		{ id: null },
	);

	const builtins = useMemo(
		() =>
			presetsFor(cls.id, spec.id).map((preset) => ({
				preset,
				available: dFilters.level >= preset.minLevel,
			})),
		[cls.id, spec.id, dFilters.level],
	);

	const active = useMemo<ActiveSet>(() => {
		const calc: ActiveSet = { kind: "calc", id: CALC_ID, label: "Calculado" };
		const want =
			activeSel.id ??
			(bisModeState.mode === "calc" ? CALC_ID : `preset:${DEFAULT_PRESET_ID}`);
		if (want === CALC_ID) return calc;
		const avail = builtins.filter((b) => b.available);
		if (want.startsWith("preset:")) {
			const b =
				avail.find((x) => presetSetId(x.preset) === want) ??
				// legacy "preset" mode: any built-in of the class/spec
				(activeSel.id == null ? avail[0] : undefined);
			return b
				? {
						kind: "builtin",
						id: presetSetId(b.preset),
						label: b.preset.label,
						preset: b.preset,
					}
				: calc;
		}
		const u = userSets.find((x) => userSetId(x) === want);
		return u ? { kind: "user", id: want, label: u.name, set: u } : calc;
	}, [activeSel.id, bisModeState.mode, builtins, userSets]);

	// the calc view still marks the default built-in (as the old toggle did)
	const markSrc = useMemo<SetSource | null>(() => {
		if (active.kind === "builtin") return presetSource(active.preset);
		if (active.kind === "user") return userSource(active.set);
		const b = builtins.find((x) => x.available);
		return b ? presetSource(b.preset) : null;
	}, [active, builtins]);

	const view = useMemo(() => {
		if (!markSrc)
			return { rec: rawRec, calc: rawRec.loadout, setLoadout: null };
		const ranked = markSetRanked(
			rawRec.ranked,
			markSrc,
			itemsById,
			dFilters,
			rawRec.ctx,
			rawRec.others,
		);
		const calc = withRanked(rawRec.loadout, ranked);
		return {
			rec: { ...rawRec, ranked, loadout: calc },
			calc,
			setLoadout:
				active.kind === "calc" ? null : buildSetLoadout(calc, markSrc),
		};
	}, [rawRec, markSrc, active.kind, itemsById, dFilters]);
	const rec = view.rec;
	const showingSet = !!view.setLoadout;
	const loadout = view.setLoadout ?? view.calc;

	const mark = useMemo(() => {
		if (!markSrc) return null;
		if (markSrc.kind === "user")
			return {
				short: "Set",
				long: `Set: ${markSrc.label}`,
				title: `Item do seu set "${markSrc.label}"`,
			};
		const p = builtins.find(
			(b) => presetSetId(b.preset) === markSrc.id,
		)?.preset;
		const src = p
			? `${p.source.name}${p.source.phase ? ` · ${p.source.phase}` : ""}`
			: "";
		const isBis = markSrc.label.startsWith("BiS");
		return {
			short: isBis ? "BiS" : "Set",
			long: isBis ? "BiS (WoWSims)" : markSrc.label,
			title: `Item do set ${markSrc.label} (${src})`,
		};
	}, [markSrc, builtins]);

	/* ----- set CRUD ----- */

	const selectSet = useCallback(
		(id: string) => setActiveSel({ id }),
		[setActiveSel],
	);

	const addSet = useCallback(
		(s: Omit<UserSet, "id" | "createdAt" | "updatedAt" | "classId">) => {
			const now = Date.now();
			const set: UserSet = {
				...s,
				id: newSetId(),
				classId: cls.id,
				createdAt: now,
				updatedAt: now,
			};
			setUserSets((xs) => [...xs, set]);
			setActiveSel({ id: userSetId(set) });
		},
		[cls.id, setUserSets, setActiveSel],
	);

	const createSet = useCallback(
		(from: "empty" | "current", name?: string) => {
			const slots: UserSet["slots"] = {};
			const enchants: NonNullable<UserSet["enchants"]> = {};
			if (from === "current")
				for (const e of loadout) {
					const pos = e.id as PositionId;
					slots[pos] = e.pick?.item.id ?? null;
					if (e.pick && e.preset?.enchant) enchants[pos] = e.preset.enchant;
				}
			addSet({
				name: name?.trim() || nextSetName(userSets),
				specIds: [spec.id],
				slots,
				enchants,
				basedOn: from === "current" ? active.id : undefined,
			});
		},
		[addSet, loadout, userSets, spec.id, active.id],
	);

	const duplicateSet = useCallback(
		(id: string) => {
			if (id === CALC_ID) {
				const slots: UserSet["slots"] = {};
				for (const e of view.calc)
					slots[e.id as PositionId] = e.pick?.item.id ?? null;
				addSet({
					name: copyName(userSets, "Calculado"),
					specIds: [spec.id],
					slots,
					basedOn: id,
				});
				return;
			}
			const b = builtins.find((x) => presetSetId(x.preset) === id)?.preset;
			if (b) {
				const p = b.source;
				addSet({
					name: copyName(userSets, b.label),
					specIds: [spec.id],
					slots: { ...b.slots },
					enchants: { ...b.enchants },
					notes: [
						`Cópia de ${b.label} (${p.name}${p.phase ? ` · ${p.phase}` : ""}).`,
						b.summary,
					]
						.filter(Boolean)
						.join(" "),
					basedOn: id,
				});
				return;
			}
			const u = userSets.find((x) => userSetId(x) === id);
			if (u)
				addSet({
					name: copyName(userSets, u.name),
					specIds: u.specIds,
					slots: { ...u.slots },
					enchants: { ...u.enchants },
					notes: u.notes,
					basedOn: id,
				});
		},
		[addSet, builtins, userSets, view.calc, spec.id],
	);

	const patchSet = useCallback(
		(id: string, fn: (s: UserSet) => UserSet) =>
			setUserSets((xs) =>
				xs.map((s) =>
					userSetId(s) === id ? { ...fn(s), updatedAt: Date.now() } : s,
				),
			),
		[setUserSets],
	);

	const renameSet = useCallback(
		(id: string, name: string) => {
			const n = name.trim();
			if (n) patchSet(id, (s) => ({ ...s, name: n }));
		},
		[patchSet],
	);

	const deleteSet = useCallback(
		(id: string) => {
			setUserSets((xs) => xs.filter((s) => userSetId(s) !== id));
			if (activeSel.id === id) setActiveSel({ id: CALC_ID });
		},
		[setUserSets, activeSel.id, setActiveSel],
	);

	const activeUserSet = active.kind === "user" ? active.set : null;

	const equipInSet = useCallback(
		(pos: PositionId, item: Item | null) => {
			if (!activeUserSet) return [];
			const r = applyEquip(activeUserSet.slots, pos, item, itemsById);
			patchSet(userSetId(activeUserSet), (s) => ({ ...s, slots: r.slots }));
			return r.notices;
		},
		[activeUserSet, itemsById, patchSet],
	);

	const setEnchant = useCallback(
		(pos: PositionId, text: string) => {
			if (!activeUserSet) return;
			patchSet(userSetId(activeUserSet), (s) => {
				const enchants = { ...s.enchants };
				if (text) enchants[pos] = text;
				else delete enchants[pos];
				return { ...s, enchants };
			});
		},
		[activeUserSet, patchSet],
	);

	const setSetNotes = useCallback(
		(text: string) => {
			if (activeUserSet)
				patchSet(userSetId(activeUserSet), (s) => ({ ...s, notes: text }));
		},
		[activeUserSet, patchSet],
	);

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
		hidden,
		weights,
		weightOverrides,
		setWeight,
		resetWeights,
		rec,
		builtins,
		userSets,
		active,
		selectSet,
		createSet,
		duplicateSet,
		renameSet,
		deleteSet,
		equipInSet,
		setEnchant,
		setSetNotes,
		mark,
		loadout,
		showingSet,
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
