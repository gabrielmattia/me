// biome-ignore-all lint/a11y/noLabelWithoutControl: os controles (Switch/Checkbox radix) ficam aninhados nos labels
import { RotateCcw, TriangleAlert, X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useId, useMemo, useState } from "react";
import { NumericInput } from "@/components/wow-rogue-bis/components/numeric-input";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { Checkbox } from "@/components/wow-rogue-bis/components/ui/checkbox";
import { Input } from "@/components/wow-rogue-bis/components/ui/input";
import { Label } from "@/components/wow-rogue-bis/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/wow-rogue-bis/components/ui/select";
import { Slider } from "@/components/wow-rogue-bis/components/ui/slider";
import { Switch } from "@/components/wow-rogue-bis/components/ui/switch";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@/components/wow-rogue-bis/components/ui/toggle-group";
import { SOURCE_TYPES } from "@/components/wow-rogue-bis/data/meta";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import type {
	Filters,
	PlayStyle,
} from "@/components/wow-rogue-bis/lib/scoring";
import {
	ILVL_LIMITS,
	ilvlRange,
	itemZones,
} from "@/components/wow-rogue-bis/lib/scoring";

const STYLES: Array<{ key: PlayStyle; label: string; hint: string }> = [
	{ key: "all", label: "Tudo", hint: "Todas as fontes" },
	{
		key: "noDungeons",
		label: "Sem Dungeons",
		hint: "Só quests, vendors, craft, rep e drops de mundo",
	},
	{
		key: "dungeonEnjoyer",
		label: "Dungeon Enjoyer",
		hint: "Só drops e quests de dungeon",
	},
	{
		key: "buyIt",
		label: "Buy it",
		hint: "Vendor, craft e itens BoE (Auction House)",
	},
	{
		key: "focusZone",
		label: "Focus Zone",
		hint: "Só itens de uma zona/instância",
	},
];

export function LevelControl() {
	const { filters, setFilters } = useApp();
	const set = (level: number) =>
		setFilters((f) => ({ ...f, level: Math.min(60, Math.max(1, level || 1)) }));
	const lvlId = useId();
	return (
		<div className="flex items-center gap-3">
			<Label
				htmlFor={lvlId}
				className="shrink-0 font-display text-xs text-gold"
			>
				Nível
			</Label>
			<Slider
				value={[filters.level]}
				min={1}
				max={60}
				step={1}
				onValueChange={(v) => set(v[0] ?? 1)}
				className="w-full min-w-24"
				aria-label="Nível do personagem"
			/>
			<NumericInput
				id={lvlId}
				min={1}
				max={60}
				maxLength={2}
				value={filters.level}
				onValueChange={set}
				aria-label="Nível do personagem (1 a 60)"
				className="h-8 w-16 text-center"
			/>
			<IlvlChip />
		</div>
	);
}

/** Active iLvl range next to the level control (the range lives in Filtros). */
function IlvlChip() {
	const { filters, setFilters } = useApp();
	const [lo, hi] = ilvlRange(filters);
	if (lo == null && hi == null) return null;
	const label = `iLvl ${lo ?? "…"}–${hi ?? "…"}`;
	return (
		<span className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-gold-dim/40 bg-black/30 pr-0.5 pl-2 text-[11px] text-gold tabular-nums">
			<span title="Filtro de item level ativo (ajuste em Filtros)">
				{label}
			</span>
			<button
				type="button"
				onClick={() =>
					setFilters((f) => ({ ...f, ilvlMin: null, ilvlMax: null }))
				}
				className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-1 focus-visible:outline-gold"
				aria-label={`Limpar filtro ${label}`}
			>
				<X className="size-3.5" aria-hidden />
			</button>
		</span>
	);
}

const ILVL_RE = /^\d{0,3}$/;

/**
 * Optional iLvl bound: empty = no limit. Valid values apply while typing;
 * blur/Enter clamps to ILVL_LIMITS and hands the final value to `onCommit`.
 */
function IlvlField({
	id,
	label,
	value,
	onValueChange,
	onCommit,
}: {
	id: string;
	label: string;
	value: number | null;
	onValueChange: (v: number | null) => void;
	onCommit: (v: number | null) => void;
}) {
	const str = (v: number | null) => (v == null ? "" : String(v));
	const [draft, setDraft] = useState(() => str(value));
	const [synced, setSynced] = useState(value);
	if (value !== synced) {
		setSynced(value);
		if ((draft === "" ? null : Number(draft)) !== value) setDraft(str(value));
	}
	const { min, max } = ILVL_LIMITS;
	const commit = () => {
		if (draft === "") {
			onCommit(null);
			return;
		}
		const n = Math.min(max, Math.max(min, Number(draft)));
		setDraft(String(n));
		onCommit(n);
	};
	return (
		<Input
			id={id}
			type="text"
			inputMode="numeric"
			pattern="[0-9]*"
			autoComplete="off"
			maxLength={3}
			placeholder="—"
			value={draft}
			aria-label={`${label} (${min} a ${max}; vazio = sem limite)`}
			className="h-8 w-full text-center tabular-nums"
			onChange={(e) => {
				const next = e.target.value.trim();
				if (!ILVL_RE.test(next)) return;
				setDraft(next);
				if (next === "") onValueChange(null);
				else {
					const n = Number(next);
					if (n >= min && n <= max && n !== value) onValueChange(n);
				}
			}}
			onFocus={(e) => e.currentTarget.select()}
			onBlur={commit}
			onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
				if (e.key === "Enter") {
					commit();
					e.currentTarget.select();
				} else if (e.key === "Escape") {
					setDraft(str(value));
					e.currentTarget.select();
				}
			}}
		/>
	);
}

/** Min/max item level inputs with order validation and a clear action. */
function IlvlRangeControl() {
	const { filters, setFilters } = useApp();
	const minId = useId();
	const maxId = useId();
	const [note, setNote] = useState<string | null>(null);
	const lo = filters.ilvlMin ?? null;
	const hi = filters.ilvlMax ?? null;
	const inverted = lo != null && hi != null && lo > hi;

	const set = (patch: Partial<Filters>) => {
		setNote(null);
		setFilters((f) => ({ ...f, ...patch }));
	};
	// on commit, an inverted pair is swapped (and the user is told)
	const commit = (which: "min" | "max", v: number | null) => {
		const a = which === "min" ? v : lo;
		const b = which === "max" ? v : hi;
		if (a === lo && b === hi && !(a != null && b != null && a > b)) return;
		if (a != null && b != null && a > b) {
			setFilters((f) => ({ ...f, ilvlMin: b, ilvlMax: a }));
			setNote(`Mínimo era maior que o máximo: trocado para ${b}–${a}.`);
		} else {
			setFilters((f) => ({ ...f, ilvlMin: a, ilvlMax: b }));
		}
	};

	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<Label className="font-display text-xs text-gold">Item level</Label>
				{(lo != null || hi != null) && (
					<Button
						variant="ghost"
						size="sm"
						onClick={() => set({ ilvlMin: null, ilvlMax: null })}
						className="h-6 px-1.5 text-[11px] text-muted-foreground"
					>
						<X className="size-3" /> Limpar
					</Button>
				)}
			</div>
			<div className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-xs">
				<Label htmlFor={minId} className="text-xs text-muted-foreground">
					Mín.
				</Label>
				<IlvlField
					id={minId}
					label="Item level mínimo"
					value={lo}
					onValueChange={(v) => set({ ilvlMin: v })}
					onCommit={(v) => commit("min", v)}
				/>
				<Label htmlFor={maxId} className="text-xs text-muted-foreground">
					Máx.
				</Label>
				<IlvlField
					id={maxId}
					label="Item level máximo"
					value={hi}
					onValueChange={(v) => set({ ilvlMax: v })}
					onCommit={(v) => commit("max", v)}
				/>
			</div>
			<p className="text-[11px] text-muted-foreground" aria-live="polite">
				{inverted ? (
					<span className="flex items-center gap-1 text-amber-300">
						<TriangleAlert className="size-3 shrink-0" aria-hidden />
						Mínimo maior que o máximo: usando {hi}–{lo}.
					</span>
				) : (
					(note ??
					`${ILVL_LIMITS.min} a ${ILVL_LIMITS.max}. Vazio = sem limite. Itens de set fora do range ficam no slot com aviso.`)
				)}
			</p>
		</div>
	);
}

export function FiltersPanel({
	topN,
	setTopN,
}: {
	topN: number;
	setTopN: (n: number) => void;
}) {
	const { filters, setFilters, resetFilters, items, cls, hidden } = useApp();
	const zones = useMemo(
		() => Array.from(new Set(items.flatMap(itemZones))).sort(),
		[items],
	);
	const upd = (patch: Partial<Filters>) =>
		setFilters((f) => ({ ...f, ...patch }));

	return (
		<div className="space-y-4 text-sm">
			<div className="space-y-2">
				<Label className="font-display text-xs text-gold">Estilo de jogo</Label>
				<ToggleGroup
					type="single"
					variant="outline"
					size="sm"
					value={filters.style}
					onValueChange={(v) => v && upd({ style: v as PlayStyle })}
					className="flex w-full flex-wrap justify-start gap-1 *:data-[slot=toggle-group-item]:rounded-md! *:data-[slot=toggle-group-item]:border-l!"
				>
					{STYLES.map((s) => (
						<ToggleGroupItem
							key={s.key}
							value={s.key}
							title={s.hint}
							className="flex-none px-2.5 text-xs data-[state=on]:bg-primary/20 data-[state=on]:text-gold"
						>
							{s.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
				{filters.style === "focusZone" && (
					<Select
						value={filters.focusZone ?? ""}
						onValueChange={(v) => upd({ focusZone: v })}
					>
						<SelectTrigger className="w-full">
							<SelectValue placeholder="Escolha a zona/instância" />
						</SelectTrigger>
						<SelectContent>
							{zones.map((z) => (
								<SelectItem key={z} value={z}>
									{z}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</div>

			<div className="space-y-2">
				<Label className="font-display text-xs text-gold">Fontes</Label>
				<div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
					{SOURCE_TYPES.map((s) => {
						const on = filters.sourceTypes.includes(s.key);
						return (
							<label
								key={s.key}
								className="flex cursor-pointer items-center gap-2 text-xs"
							>
								<Checkbox
									checked={on}
									onCheckedChange={(c) =>
										upd({
											sourceTypes: c
												? [...filters.sourceTypes, s.key]
												: filters.sourceTypes.filter((x) => x !== s.key),
										})
									}
								/>
								{s.label}
							</label>
						);
					})}
				</div>
			</div>

			<div className="grid grid-cols-2 gap-3">
				<div className="space-y-1.5">
					<Label className="font-display text-xs text-gold">Facção</Label>
					<Select
						value={filters.faction}
						onValueChange={(v) => upd({ faction: v as Filters["faction"] })}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="both">Ambas</SelectItem>
							<SelectItem value="Alliance">Aliança</SelectItem>
							<SelectItem value="Horde">Horda</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label className="font-display text-xs text-gold">
						Itens por slot
					</Label>
					<Select
						value={String(topN)}
						onValueChange={(v) => setTopN(Number(v))}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{[1, 3, 5, 8].map((n) => (
								<SelectItem key={n} value={String(n)}>
									Top {n}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			<IlvlRangeControl />

			{hidden.total > 0 && (
				<p
					className="rounded-md border border-gold-dim/30 bg-black/25 px-2 py-1.5 text-[11px] text-muted-foreground"
					aria-live="polite"
				>
					<span className="text-gold tabular-nums">{hidden.total}</span>{" "}
					{hidden.total === 1 ? "item escondido" : "itens escondidos"}
					{[
						filters.hideUnverified &&
							`${hidden.unverified} origem não verificada`,
						(filters.ilvlMin != null || filters.ilvlMax != null) &&
							`${hidden.ilvl} fora do iLvl`,
						filters.hideUnconfirmed &&
							`${hidden.unconfirmed} não confirmado${hidden.unconfirmed === 1 ? "" : "s"}`,
					]
						.filter(Boolean)
						.map((t) => ` · ${t}`)
						.join("")}
				</p>
			)}

			<div className="space-y-2">
				<label className="flex items-center justify-between gap-2 text-xs">
					<span>
						Esconder itens com origem não verificada
						<span className="block text-[11px] text-muted-foreground">
							Ignora fontes de confiança baixa ou sem origem conhecida (tipo
							Desconhecida). Itens sem nenhuma fonte restante somem; item de set
							fica no slot com aviso.
						</span>
					</span>
					<Switch
						checked={filters.hideUnverified}
						onCheckedChange={(c) => upd({ hideUnverified: c })}
					/>
				</label>
				<label className="flex items-center justify-between gap-2 text-xs">
					<span>
						Esconder itens não confirmados
						<span className="block text-[11px] text-muted-foreground">
							Itens marcados no Wowhead como ainda não confirmados no WoW
							Forever (podem não estar disponíveis ou ter atributos diferentes).
							Item de set fica no slot com aviso.
						</span>
					</span>
					<Switch
						checked={filters.hideUnconfirmed}
						onCheckedChange={(c) => upd({ hideUnconfirmed: c })}
					/>
				</label>
				<label className="flex items-center justify-between gap-2 text-xs">
					<span>
						Permitir armadura inferior
						<span className="block text-[11px] text-muted-foreground">
							Ex.: malha num Warrior 40+ (que prefere placa). Desligado, ela só
							aparece se o slot ficar vazio.
						</span>
					</span>
					<Switch
						checked={filters.allowLowerArmor}
						onCheckedChange={(c) => upd({ allowLowerArmor: c })}
					/>
				</label>
				{cls.id === "rogue" && (
					<label className="flex items-center justify-between gap-2 text-xs">
						<span>Somente adagas na Main Hand (Backstab/Ambush)</span>
						<Switch
							checked={filters.daggerMainHand}
							onCheckedChange={(c) => upd({ daggerMainHand: c })}
						/>
					</label>
				)}
			</div>

			<Button
				variant="ghost"
				size="sm"
				onClick={resetFilters}
				className="text-muted-foreground"
			>
				<RotateCcw /> Resetar filtros
			</Button>
		</div>
	);
}
