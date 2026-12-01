import { LayoutGrid, SlidersHorizontal, UserRound } from "lucide-react";
import type React from "react";
import { useMemo } from "react";
import { ArmoryView } from "@/components/wow-rogue-bis/components/armory-view";
import {
	ClassSpecPicker,
	ConfidenceWeightsBadge,
	RoleBadge,
} from "@/components/wow-rogue-bis/components/class-picker";
import {
	FiltersPanel,
	LevelControl,
} from "@/components/wow-rogue-bis/components/filters-panel";
import { HuntsTab } from "@/components/wow-rogue-bis/components/hunts-tab";
import {
	ItemIcon,
	UnconfirmedBadge,
} from "@/components/wow-rogue-bis/components/item-bits";
import { ItemDetailDialog } from "@/components/wow-rogue-bis/components/item-detail";
import { LookupTab } from "@/components/wow-rogue-bis/components/lookup-tab";
import { SlotCard } from "@/components/wow-rogue-bis/components/slot-card";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/components/wow-rogue-bis/components/ui/sheet";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/wow-rogue-bis/components/ui/tabs";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@/components/wow-rogue-bis/components/ui/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/wow-rogue-bis/components/ui/tooltip";
import { WeightsTab } from "@/components/wow-rogue-bis/components/weights-tab";
import { ROLE_LABEL } from "@/components/wow-rogue-bis/data/classes";
import {
	AppStateProvider,
	useApp,
} from "@/components/wow-rogue-bis/lib/app-state";
import { averageIlvl } from "@/components/wow-rogue-bis/lib/loadout";
import { useLocalStorage } from "@/components/wow-rogue-bis/lib/storage";
import { WrbThemeScope } from "@/components/wow-rogue-bis/theme-scope";

export function WowRogueBisPage() {
	return (
		<WrbThemeScope>
			<AppStateProvider>
				<TooltipProvider delayDuration={200}>
					<App />
					<ItemDetailDialog />
				</TooltipProvider>
			</AppStateProvider>
		</WrbThemeScope>
	);
}

function App() {
	const {
		filters,
		hunts,
		openItem,
		rec,
		loadout,
		showingSet,
		active,
		cls,
		spec,
		loading,
		failedSlots,
	} = useApp();
	const [topN, setTopN] = useLocalStorage("wrb:topn:v1", 3);
	const [tab, setTab] = useLocalStorage("wrb:tab:v1", "slots");
	const [view, setView] = useLocalStorage<"armory" | "list">(
		"wrb:view:v1",
		"armory",
	);

	const { ranked } = rec;
	const ilvl = useMemo(() => averageIlvl(loadout), [loadout]);
	const asideFilters = tab === "slots" && view === "list";

	return (
		<div
			className="mx-auto max-w-7xl px-4 pb-16"
			style={{ "--class-color": cls.color } as React.CSSProperties}
		>
			<header className="flex flex-col gap-4 pt-6 pb-5 sm:flex-row sm:items-end sm:justify-between">
				<div className="min-w-0 space-y-2">
					<p className="font-display text-[11px] tracking-[0.18em] text-gold-dim uppercase">
						Shadow Ledger · WoW Forever
					</p>
					<h1 className="font-display text-3xl leading-tight text-foreground sm:text-5xl">
						{spec.name.replace(/\s*\(.*\)$/, "")}{" "}
						<span style={{ color: cls.color }}>{cls.name}</span>
					</h1>
					<p className="class-color text-sm font-semibold sm:text-base">
						Nível {filters.level} {cls.name} {spec.name}{" "}
						<span className="text-foreground/60">
							· {ROLE_LABEL[spec.role]} · PvE
						</span>
					</p>
					<ClassSpecPicker />
					<div className="flex flex-wrap items-center gap-1.5">
						<RoleBadge role={spec.role} />
						<ConfidenceWeightsBadge spec={spec} />
					</div>
				</div>
				<div className="flex w-full flex-col gap-3 sm:w-80 sm:items-end">
					<div className="flex items-end gap-3 sm:flex-col sm:items-end sm:gap-0">
						<span className="font-display text-4xl leading-none text-gold tabular-nums sm:text-5xl">
							{ilvl.avg != null ? ilvl.avg.toFixed(1) : "—"}
						</span>
						<span className="pb-1 text-[11px] text-muted-foreground sm:pt-1 sm:pb-0">
							iLvl médio do set{showingSet ? ` ${active.label}` : ""} ·{" "}
							{ilvl.filled}/{ilvl.total} slots
						</span>
					</div>
					<div className="w-full">
						<LevelControl />
					</div>
				</div>
			</header>

			<Tabs value={tab} onValueChange={setTab} className="gap-4">
				<div className="flex items-center gap-2">
					<TabsList className="h-9 flex-1 overflow-x-auto sm:flex-none">
						<TabsTrigger value="slots">Armory</TabsTrigger>
						<TabsTrigger value="lookup">Lookup</TabsTrigger>
						<TabsTrigger value="hunts">
							Hunts{hunts.length ? ` (${hunts.length})` : ""}
						</TabsTrigger>
						<TabsTrigger value="weights">
							<span className="sm:hidden">Pesos</span>
							<span className="hidden sm:inline">Pesos &amp; Fontes</span>
						</TabsTrigger>
					</TabsList>
					<Sheet>
						<SheetTrigger asChild>
							<Button
								variant="outline"
								size="sm"
								className={asideFilters ? "lg:hidden" : ""}
							>
								<SlidersHorizontal /> Filtros
							</Button>
						</SheetTrigger>
						<SheetContent
							side="right"
							className="w-[88vw] max-w-sm overflow-y-auto p-4"
						>
							<SheetHeader className="p-0">
								<SheetTitle className="font-display text-gold">
									Filtros
								</SheetTitle>
								<SheetDescription>
									Estilo de jogo, fontes e facção.
								</SheetDescription>
							</SheetHeader>
							<FiltersPanel topN={topN} setTopN={setTopN} />
						</SheetContent>
					</Sheet>
				</div>

				{(loading || failedSlots.length > 0) && (
					// biome-ignore lint/a11y/useSemanticElements: live region textual; <output> mudaria a semântica de formulário
					<p
						role="status"
						className="rounded-md border border-gold-dim/30 bg-black/30 px-3 py-2 text-xs text-muted-foreground"
					>
						{loading
							? "Carregando catálogo dos slots desta classe…"
							: `Não foi possível ler: ${failedSlots.join(", ")} (catálogo sendo regenerado). Recarregue a página mais tarde.`}
					</p>
				)}
				<TabsContent value="slots" className="space-y-3">
					<div className="flex items-center justify-between gap-2">
						<p className="text-[11px] text-muted-foreground">
							{view === "armory"
								? showingSet
									? active.kind === "user"
										? `Set ${active.label}. Clique num slot para trocar, limpar ou anotar o encantamento.`
										: `Set ${active.label}. Clique num slot para ver alternativas calculadas.`
									: "Melhor item por slot com os filtros atuais. Clique num slot para ver alternativas."
								: "Top itens por slot."}
						</p>
						<ToggleGroup
							type="single"
							variant="outline"
							size="sm"
							value={view}
							onValueChange={(v) => v && setView(v as "armory" | "list")}
							aria-label="Modo de visualização"
						>
							<ToggleGroupItem value="armory" aria-label="Visão Armory">
								<UserRound /> <span className="hidden sm:inline">Armory</span>
							</ToggleGroupItem>
							<ToggleGroupItem value="list" aria-label="Visão em lista">
								<LayoutGrid /> <span className="hidden sm:inline">Lista</span>
							</ToggleGroupItem>
						</ToggleGroup>
					</div>
					{view === "armory" ? (
						<ArmoryView loadout={loadout} />
					) : (
						<div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
							<aside className="wow-frame hidden h-fit rounded-lg p-4 lg:sticky lg:top-4 lg:block">
								<FiltersPanel topN={topN} setTopN={setTopN} />
							</aside>
							<div className="space-y-4">
								{/* paperdoll strip: best item per slot */}
								<div className="wow-frame rounded-lg p-3">
									<div className="mb-2 flex items-baseline justify-between">
										<h2 className="font-display text-sm text-gold">
											Melhor por slot · nível {filters.level}
										</h2>
									</div>
									<div className="flex flex-wrap gap-1.5">
										{ranked.map((s) => {
											const best = s.ranked[0];
											return (
												<Tooltip key={s.key}>
													<TooltipTrigger asChild>
														<button
															type="button"
															onClick={() =>
																best ? openItem(best.item) : undefined
															}
															className="relative rounded-md focus-visible:ring-2 focus-visible:ring-ring"
															aria-label={`${s.label}: ${best?.item.name ?? "vazio"}`}
														>
															{best ? (
																<>
																	<ItemIcon item={best.item} size={38} />
																	<UnconfirmedBadge
																		id={best.item.id}
																		icon
																		className="absolute -top-1 -right-1"
																	/>
																</>
															) : (
																<span className="block size-[38px] rounded-md border border-dashed border-border bg-black/30" />
															)}
														</button>
													</TooltipTrigger>
													<TooltipContent>
														{s.label}: {best?.item.name ?? "—"}
													</TooltipContent>
												</Tooltip>
											);
										})}
									</div>
								</div>
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
									{ranked.map((s) => (
										<SlotCard
											key={s.key}
											slot={s.key}
											label={s.label}
											ranked={s.ranked}
											topN={
												s.key === "finger" || s.key === "trinket"
													? Math.max(topN, 2)
													: topN
											}
										/>
									))}
								</div>
							</div>
						</div>
					)}
				</TabsContent>
				<TabsContent value="lookup">
					<LookupTab />
				</TabsContent>
				<TabsContent value="hunts">
					<HuntsTab />
				</TabsContent>
				<TabsContent value="weights">
					<WeightsTab />
				</TabsContent>
			</Tabs>

			<footer className="mt-10 text-center text-[11px] text-muted-foreground">
				Dados: Wowhead (WoW Forever) + guias da comunidade. Projeto pessoal, sem
				afiliação com a Blizzard.
			</footer>
		</div>
	);
}
