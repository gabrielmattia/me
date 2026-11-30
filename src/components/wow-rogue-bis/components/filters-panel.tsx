// biome-ignore-all lint/a11y/noLabelWithoutControl: os controles (Switch/Checkbox radix) ficam aninhados nos labels
import { RotateCcw } from "lucide-react";
import { useId, useMemo } from "react";
import { NumericInput } from "@/components/wow-rogue-bis/components/numeric-input";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { Checkbox } from "@/components/wow-rogue-bis/components/ui/checkbox";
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
import { itemZones } from "@/components/wow-rogue-bis/lib/scoring";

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
	const { filters, setFilters, resetFilters, items, cls } = useApp();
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

			<div className="space-y-2">
				<label className="flex items-center justify-between gap-2 text-xs">
					<span>Esconder itens com origem não verificada</span>
					<Switch
						checked={filters.hideUnverified}
						onCheckedChange={(c) => upd({ hideUnverified: c })}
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
