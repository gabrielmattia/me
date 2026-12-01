import {
	CheckCircle2,
	Crosshair,
	ExternalLink,
	Layers,
	RotateCw,
} from "lucide-react";
import { useState } from "react";
import { ErrorBoundary } from "@/components/wow-rogue-bis/components/error-boundary";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/wow-rogue-bis/components/ui/dialog";
import { Separator } from "@/components/wow-rogue-bis/components/ui/separator";
import {
	bisGuideLabel,
	bisPageUrl,
	sourceUrl,
} from "@/components/wow-rogue-bis/data/catalog";
import { CLASS_BY_ID } from "@/components/wow-rogue-bis/data/classes";
import {
	GUIDES,
	PCT_STATS,
	SLOT_LABEL,
	STAT_LABEL,
} from "@/components/wow-rogue-bis/data/meta";
import type { BisEntry, Item } from "@/components/wow-rogue-bis/data/types";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import {
	candidatePositions,
	unusableReason,
} from "@/components/wow-rogue-bis/lib/presets";
import { eligibility } from "@/components/wow-rogue-bis/lib/scoring";
import {
	ConfidenceBadge,
	describeSource,
	ItemIcon,
	ItemName,
	SourceBadge,
} from "./item-bits";

function fmtStat(k: string, v: number) {
	const sign = v < 0 ? "" : "+";
	return PCT_STATS.has(k) ? `${sign}${v}%` : `${sign}${v}`;
}

function dedupeBis(list: Array<BisEntry>): Array<BisEntry> {
	const seen = new Set<string>();
	return list.filter((b) => {
		const k = `${b.guide}:${b.spec}:${b.rank}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

/** Item detail wrapped in an error boundary: a broken item shows a message instead of crashing the page. */
export function ItemDetailDialog() {
	const { selected, openItem } = useApp();
	return (
		<ErrorBoundary
			key={selected?.id ?? "none"}
			name="item-detail"
			fallback={(error, reset) => (
				<Dialog
					open={!!selected}
					onOpenChange={(o) => {
						if (!o) {
							reset();
							openItem(null);
						}
					}}
				>
					<DialogContent className="wow-frame sm:max-w-md">
						<DialogHeader>
							<DialogTitle>Não foi possível mostrar este item</DialogTitle>
							<DialogDescription>
								Ocorreu um erro ao montar o detalhe
								{selected ? ` de ${selected.name}` : ""}. O resto da página
								continua funcionando.
							</DialogDescription>
						</DialogHeader>
						<p className="rounded bg-black/30 p-2 font-mono text-xs text-muted-foreground">
							{error.message}
						</p>
						<div className="flex flex-wrap gap-2">
							<Button
								size="sm"
								variant="secondary"
								onClick={() => window.location.reload()}
							>
								<RotateCw /> Recarregar
							</Button>
							<Button
								size="sm"
								variant="outline"
								onClick={() => {
									reset();
									openItem(null);
								}}
							>
								Fechar
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}
		>
			<ItemDetailContent />
		</ErrorBoundary>
	);
}

function ItemDetailContent() {
	const {
		selected: item,
		openItem,
		obtained,
		hunts,
		toggleObtained,
		toggleHunt,
		explain,
		cls,
		spec,
		filters,
	} = useApp();
	const score = item ? explain(item) : null;
	const usable = item ? eligibility(item, cls, 60) : null;
	const usableNow = item ? eligibility(item, cls, filters.level) : null;
	const bis = dedupeBis(item?.bis?.filter((b) => b.class === cls.id) ?? []);
	const isObt = item ? obtained.includes(item.id) : false;
	const isHunt = item ? hunts.includes(item.id) : false;

	return (
		<Dialog open={!!item} onOpenChange={(o) => !o && openItem(null)}>
			<DialogContent className="wow-frame max-h-[92dvh] overflow-y-auto sm:max-w-lg">
				{item && (
					<>
						<DialogHeader>
							<div className="flex items-start gap-3">
								<ItemIcon item={item} size={52} />
								<div className="min-w-0 text-left">
									<DialogTitle asChild>
										<h2 className="text-lg">
											<ItemName item={item} />
										</h2>
									</DialogTitle>
									<DialogDescription className="mt-0.5 text-xs">
										{SLOT_LABEL[item.slot] ?? item.slot}
										{item.subclass ? ` · ${item.subclass}` : ""} · iLvl{" "}
										{item.ilvl ?? "?"} · Req. nível {item.reqLevel}
										{item.bind ? ` · ${item.bind}` : ""}
										{item.unique ? " · Unique" : ""}
									</DialogDescription>
								</div>
							</div>
						</DialogHeader>

						{(item.classes.length > 0 ||
							!usable ||
							!usableNow ||
							bis.length > 0) && (
							<div className="space-y-1 text-xs">
								{item.classes.length > 0 && (
									<p className="text-muted-foreground">
										Classes:{" "}
										{item.classes
											.map((c) => CLASS_BY_ID.get(c)?.name ?? c)
											.join(", ")}
									</p>
								)}
								{!usable && (
									<p className="text-rose-300">
										⚠ {cls.name} não pode usar este item.
									</p>
								)}
								{usable && !usableNow && (
									<p className="text-amber-300">
										⚠ {cls.name} só pode usar este tipo a partir de um nível
										maior que {filters.level}.
									</p>
								)}
								{bis.length > 0 && (
									<p className="flex flex-wrap gap-1">
										{bis.map((b) => {
											const href = bisPageUrl(b);
											const specName =
												cls.specs.find((x) => x.id === b.spec)?.name ?? b.spec;
											const label = `${b.rank === "bis" ? "BiS" : "Alt"} · ${specName} · ${bisGuideLabel(b.guide)}`;
											const cn = `rounded border px-1.5 py-0.5 font-medium ${b.spec === spec.id ? "border-gold/60 text-gold" : "border-white/15 text-foreground/80"}`;
											const key = `${b.guide}:${b.spec}:${b.rank}`;
											return href ? (
												<a
													key={key}
													href={href}
													target="_blank"
													rel="noreferrer"
													className={`${cn} hover:underline`}
												>
													{label}
												</a>
											) : (
												<span key={key} className={cn}>
													{label}
												</span>
											);
										})}
									</p>
								)}
							</div>
						)}

						<div className="space-y-1 text-sm">
							{item.dps != null && (
								<div className="flex justify-between text-foreground/90">
									<span>
										{item.dmgMin}–{item.dmgMax} dano
									</span>
									<span>Speed {item.speed?.toFixed(2)}</span>
									<span className="text-gold">{item.dps} DPS</span>
								</div>
							)}
							{item.dmgBonus && (
								<div className="text-foreground/80">
									+ {item.dmgBonus.min}–{item.dmgBonus.max}{" "}
									{item.dmgBonus.school} dano
								</div>
							)}
							{item.armor ? (
								<div className="text-foreground/80">{item.armor} Armor</div>
							) : null}
							{Object.entries(item.stats)
								.filter(([k]) => k !== "armor")
								.map(([k, v]) => (
									<div key={k} className="text-emerald-300">
										{fmtStat(k, v ?? 0)} {STAT_LABEL[k] ?? k}
									</div>
								))}
							{item.effects.map((e) => (
								<div key={e} className="text-xs text-emerald-400/80">
									{e}{" "}
									<span className="text-muted-foreground">(não pontuado)</span>
								</div>
							))}
							{item.setBonuses.length > 0 && (
								<div className="pt-1 text-xs text-muted-foreground">
									{item.setBonuses.map((s) => (
										<div key={s}>{s}</div>
									))}
								</div>
							)}
						</div>

						{score && (
							<div className="rounded-md bg-black/30 p-2 text-xs">
								<div className="mb-1 font-semibold text-gold">
									Score bruto: {score.total.toFixed(1)} EP · {spec.name}
								</div>
								<div className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
									{score.parts.map((p) => (
										<span
											key={p.key}
											className={p.capped ? "text-sky-300/90" : undefined}
										>
											{STAT_LABEL[p.key] ?? p.key}: {p.value} ×{" "}
											{+p.weight.toFixed(3)} = {p.points.toFixed(1)}
											{p.capped ? " (cap)" : ""}
										</span>
									))}
									{score.parts.length === 0 && (
										<span>Nenhum stat com peso nesta spec.</span>
									)}
								</div>
							</div>
						)}

						<Separator />

						<div className="space-y-2">
							<h3 className="font-display text-sm text-gold">Onde pegar</h3>
							{item.sources.length === 0 && (
								<p className="text-sm text-muted-foreground">
									Sem origem registrada.
								</p>
							)}
							{item.sources.map((s, i) => (
								<div
									// biome-ignore lint/suspicious/noArrayIndexKey: lista estática do item, sem id próprio
									key={i}
									className="rounded-md border border-border/60 bg-black/20 p-2 text-sm"
								>
									<div className="flex flex-wrap items-center gap-2">
										<SourceBadge source={s} />
										<ConfidenceBadge level={s.confidence} />
									</div>
									<div className="mt-1">{describeSource(s)}</div>
									{s.howTo && (
										<p className="mt-1 text-xs text-muted-foreground">
											{s.howTo}
										</p>
									)}
									{s.repReq && (
										<p className="mt-1 text-xs text-violet-300">
											Reputação: {s.repReq}
										</p>
									)}
									{sourceUrl(s) && (
										<a
											href={sourceUrl(s) ?? undefined}
											target="_blank"
											rel="noreferrer"
											className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
										>
											Fonte: {GUIDES[s.ref]?.name ?? s.ref}{" "}
											<ExternalLink className="size-3" />
										</a>
									)}
								</div>
							))}
							{item.droppedBy && (
								<p className="text-xs text-muted-foreground">
									Wowhead: dropa de{" "}
									<span className="text-foreground">{item.droppedBy}</span>
									{item.dropChance != null ? ` (${item.dropChance}%)` : ""}
								</p>
							)}
							{item.wowheadSummary && (
								<p className="text-xs text-muted-foreground">
									Wowhead: {item.wowheadSummary}
								</p>
							)}
							{item.reqRep && (
								<p className="text-xs text-violet-300">
									Requer {item.reqRep.faction} — {item.reqRep.standing}
								</p>
							)}
							{item.reqSkill && (
								<p className="text-xs text-orange-300">
									Requer {item.reqSkill.skill} ({item.reqSkill.value})
								</p>
							)}
							{item.randomSuffixes && item.randomSuffixes.length > 0 && (
								<div className="text-xs text-muted-foreground">
									Sufixos aleatórios (não pontuados):
									<ul className="mt-0.5 list-inside list-disc">
										{item.randomSuffixes.map((r) => (
											<li key={r.suffix}>
												{r.suffix} ({r.chance}%): {r.statsText}
											</li>
										))}
									</ul>
								</div>
							)}
							{item.notes.map((n) => (
								<p key={n} className="text-xs text-amber-300">
									⚠ {n}
								</p>
							))}
							{item.guides.length > 0 && (
								<p className="text-xs text-muted-foreground">
									Recomendado em:{" "}
									{item.guides
										.map((g) => GUIDES[g]?.name.split(" — ")[0] ?? g)
										.join(", ")}
								</p>
							)}
						</div>

						<EquipInSet key={item.id} item={item} />

						<div className="flex flex-wrap gap-2 pt-1">
							<Button
								variant={isObt ? "default" : "secondary"}
								size="sm"
								onClick={() => toggleObtained(item.id)}
							>
								<CheckCircle2 /> {isObt ? "Obtido" : "Marcar obtido"}
							</Button>
							<Button
								variant={isHunt ? "default" : "secondary"}
								size="sm"
								onClick={() => toggleHunt(item.id)}
							>
								<Crosshair />{" "}
								{isHunt ? "Na lista de hunts" : "Adicionar ao hunt"}
							</Button>
							<Button variant="outline" size="sm" asChild>
								<a href={item.wowhead} target="_blank" rel="noreferrer">
									Wowhead <ExternalLink />
								</a>
							</Button>
						</div>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}

/** "Equipar no set" actions while a user set is shown (one per valid position). */
function EquipInSet({ item }: { item: Item }) {
	const { active, cls, filters, equipInSet, loadout } = useApp();
	const [notices, setNotices] = useState<Array<string>>([]);
	if (active.kind !== "user") return null;
	const positions = candidatePositions(item, cls);
	if (!positions.length)
		return (
			<p className="text-xs text-muted-foreground">
				Este item não vai em nenhum slot de {cls.name}.
			</p>
		);
	const first = positions[0];
	const warn = first
		? unusableReason(item, first.slot, cls, filters.level)
		: null;
	const inPos = new Set(
		loadout.filter((e) => e.pick?.item.id === item.id).map((e) => e.id),
	);

	return (
		<div className="space-y-1.5 rounded-md border border-gold-dim/30 bg-black/25 p-2.5">
			<p className="flex items-center gap-1.5 text-xs font-semibold text-gold">
				<Layers className="size-3.5" aria-hidden /> Equipar no set{" "}
				{active.label}
			</p>
			{warn && (
				<p className="text-xs text-amber-300">
					⚠ {warn}. Você pode equipar assim mesmo: o slot fica marcado com o
					aviso.
				</p>
			)}
			<div className="flex flex-wrap gap-1.5">
				{positions.map((p) => (
					<Button
						key={p.id}
						size="sm"
						variant={inPos.has(p.id) ? "default" : "outline"}
						disabled={inPos.has(p.id)}
						onClick={() =>
							setNotices([
								`${item.name} agora está em ${p.label}.`,
								...equipInSet(p.id, item),
							])
						}
					>
						{inPos.has(p.id) ? `Em ${p.label}` : `Equipar em ${p.label}`}
					</Button>
				))}
			</div>
			{notices.length > 0 && (
				<ul
					aria-live="polite"
					className="space-y-0.5 text-[11px] text-emerald-300"
				>
					{notices.map((n) => (
						<li key={n}>{n}</li>
					))}
				</ul>
			)}
		</div>
	);
}
