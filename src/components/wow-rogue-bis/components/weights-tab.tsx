// biome-ignore-all lint/a11y/noLabelWithoutControl: os controles (Switch/Checkbox radix) ficam aninhados nos labels
import { ExternalLink, RotateCcw } from "lucide-react";
import { NumericInput } from "@/components/wow-rogue-bis/components/numeric-input";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { Slider } from "@/components/wow-rogue-bis/components/ui/slider";
import { Switch } from "@/components/wow-rogue-bis/components/ui/switch";
import { ITEM_INDEX } from "@/components/wow-rogue-bis/data/catalog";
import {
	CLASS_SPECS,
	levelingMultipliers,
	STAT_SHORT,
} from "@/components/wow-rogue-bis/data/classes";
import { GUIDES } from "@/components/wow-rogue-bis/data/meta";
import type { SpecDef } from "@/components/wow-rogue-bis/data/types";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { cn } from "@/components/wow-rogue-bis/lib/utils";
import { ConfidenceWeightsBadge, RoleBadge } from "./class-picker";

const ALIASES = new Set(["spellHit", "spellCrit"]);

function sliderRange(def: number) {
	const max =
		def >= 10
			? Math.ceil(def * 2.5)
			: def >= 1
				? Math.max(3, Math.ceil(def * 3))
				: 2;
	const step = def >= 10 ? 0.5 : def >= 1 ? 0.05 : 0.01;
	return { max, step };
}

function capText(spec: SpecDef, key: string) {
	const c = spec.caps[key];
	if (!c) return null;
	const unit = key === "defense" ? "" : "%";
	let t = `Cap ${c.cap}${unit}`;
	if (c.fromTalents) t += ` (${c.fromTalents}${unit} de talentos)`;
	t += `; acima do cap vale ${c.afterCap}`;
	if (c.secondCap != null)
		t += `, até ${c.secondCap}${unit}; depois ${c.afterSecondCap ?? 0}`;
	return t + ".";
}

function WeightRow({ k, isDefault }: { k: string; isDefault: boolean }) {
	const { spec, weights, setWeight } = useApp();
	const def = spec.weights[k] ?? 0;
	const value = weights[k] ?? 0;
	const { max, step } = sliderRange(def || value);
	const estimated = spec.estimatedKeys?.includes(k);
	const cap = capText(spec, k);
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<label htmlFor={`w-${k}`} className="text-sm font-medium">
					{STAT_SHORT[k] ?? k}
					{estimated && (
						<span className="ml-1.5 text-[10px] font-normal text-amber-300/90">
							estimado
						</span>
					)}
				</label>
				<NumericInput
					id={`w-${k}`}
					decimal
					min={0}
					maxLength={8}
					value={value}
					onValueChange={(n) => setWeight(k, n)}
					className={cn(
						"h-7 w-20 text-right font-mono text-xs",
						!isDefault && "border-gold/60 text-gold",
					)}
				/>
			</div>
			<Slider
				value={[Math.min(value, max)]}
				min={0}
				max={max}
				step={step}
				onValueChange={(v) => setWeight(k, v[0] ?? 0)}
				aria-label={STAT_SHORT[k] ?? k}
			/>
			<p className="text-[11px] text-muted-foreground">
				{CLASS_SPECS.statKeys[k] ?? ""}{" "}
				<span className="opacity-70">(padrão {def})</span>
				{cap && <span className="block text-sky-300/80">{cap}</span>}
			</p>
		</div>
	);
}

export function WeightsTab() {
	const {
		cls,
		spec,
		weightOverrides,
		resetWeights,
		items,
		filters,
		setFilters,
	} = useApp();
	const counts = {
		high: items.filter((i) => i.confidence === "high").length,
		medium: items.filter((i) => i.confidence === "medium").length,
		low: items.filter((i) => i.confidence === "low").length,
	};
	const specKeys = Object.keys(spec.weights);
	const ordered = [
		...spec.priority.filter((k) => specKeys.includes(k)),
		...specKeys.filter((k) => !spec.priority.includes(k)),
	];
	const others = Object.keys(CLASS_SPECS.statKeys).filter(
		(k) => !specKeys.includes(k) && !ALIASES.has(k),
	);
	const edited = Object.keys(weightOverrides).filter(
		(k) => weightOverrides[k] !== (spec.weights[k] ?? 0),
	);
	const lm = levelingMultipliers();
	const multText = Object.entries(lm.mult)
		.filter(([k]) => k in STAT_SHORT)
		.map(([k, m]) => `${STAT_SHORT[k]} ×${m}`)
		.join(", ");

	return (
		<div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
			<section className="wow-frame rounded-lg p-4">
				<div className="mb-3 flex items-start justify-between gap-2">
					<div className="min-w-0">
						<h2 className="font-display text-base text-gold">
							Pesos · {spec.name}{" "}
							<span style={{ color: cls.color }}>{cls.name}</span>
						</h2>
						<p className="text-xs text-muted-foreground">
							EP por ponto (stats em % valem por 1%). Salvo por spec no seu
							navegador
							{edited.length ? ` · ${edited.length} alterado(s)` : ""}.
						</p>
					</div>
					<Button
						variant="ghost"
						size="sm"
						onClick={resetWeights}
						disabled={!Object.keys(weightOverrides).length}
					>
						<RotateCcw /> Padrão
					</Button>
				</div>

				<label className="mb-4 flex items-start justify-between gap-3 rounded-md border border-white/[0.06] bg-black/25 p-2.5 text-xs">
					<span>
						<span className="font-medium text-foreground">
							Ajuste de leveling (GearQuest)
						</span>
						<span className="block text-muted-foreground">
							Abaixo do nível {lm.untilLevel}: {multText}.
							{filters.level >= lm.untilLevel && " Inativo no nível 60."}
						</span>
					</span>
					<Switch
						checked={filters.levelingWeights}
						onCheckedChange={(c) =>
							setFilters((f) => ({ ...f, levelingWeights: c }))
						}
						aria-label="Ajuste de leveling"
					/>
				</label>

				<div className="space-y-4">
					{ordered.map((k) => (
						<WeightRow key={k} k={k} isDefault={!edited.includes(k)} />
					))}
				</div>
				<details className="mt-5 rounded-md border border-white/[0.06] bg-black/20 p-2.5">
					<summary className="cursor-pointer text-xs text-muted-foreground">
						Outros stats (peso 0 nesta spec) · {others.length}
					</summary>
					<div className="mt-3 space-y-4">
						{others.map((k) => (
							<WeightRow key={k} k={k} isDefault={!edited.includes(k)} />
						))}
					</div>
				</details>
			</section>

			<div className="space-y-4">
				<section className="wow-frame rounded-lg p-4 text-sm">
					<h2 className="font-display text-base text-gold">
						Prioridade e fontes da spec
					</h2>
					<div className="mt-2 flex flex-wrap gap-1.5">
						<RoleBadge role={spec.role} />
						<ConfidenceWeightsBadge spec={spec} />
					</div>
					{spec.priority.length > 0 && (
						<p className="mt-2 text-gold">
							{spec.priority.map((k) => STAT_SHORT[k] ?? k).join(" > ")}
						</p>
					)}
					<ul className="mt-3 space-y-3">
						{spec.sources.map((s) => (
							<li key={s.url}>
								<a
									href={s.url}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1 font-medium hover:underline"
								>
									{s.title} <ExternalLink className="size-3" />
								</a>
								{s.note && (
									<div className="text-xs text-muted-foreground">{s.note}</div>
								)}
							</li>
						))}
					</ul>
					<p className="mt-3 text-[11px] text-muted-foreground">
						{CLASS_SPECS.scale}
					</p>
				</section>

				<section className="wow-frame rounded-lg p-4 text-sm">
					<h2 className="font-display text-base text-gold">Dados e fontes</h2>
					<p className="mt-1 text-xs text-muted-foreground">
						Catálogo: {ITEM_INDEX.count} itens (todas as classes), coletado em{" "}
						{ITEM_INDEX.fetchedAt}. {items.length} carregados nos slots que{" "}
						{cls.name} usa. Stats, iLvl, nível e drops vêm do Wowhead (WoW
						Forever); a origem vem do GearQuest e dos guias abaixo.
					</p>
					<div className="mt-2 flex flex-wrap gap-3 text-xs">
						<span className="text-emerald-400">{counts.high} verificados</span>
						<span className="text-amber-300">{counts.medium} uma fonte</span>
						<span className="text-rose-300">{counts.low} não verificados</span>
					</div>
					<ul className="mt-3 space-y-2">
						{Object.entries(GUIDES).map(([k, g]) => (
							<li key={k} className="text-xs">
								<a
									href={g.url}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
								>
									{g.name} <ExternalLink className="size-3" />
								</a>
								<div className="text-muted-foreground">{g.note}</div>
							</li>
						))}
					</ul>
					<p className="mt-3 text-[11px] text-muted-foreground">
						Não pontuados: procs (Chance on hit), efeitos de Use, bônus de set,
						sufixos aleatórios e bônus condicionais (ex.: "against Beasts").
						Eles aparecem no detalhe do item.
					</p>
				</section>
			</div>
		</div>
	);
}
