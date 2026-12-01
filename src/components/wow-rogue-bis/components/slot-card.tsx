import { Check, ChevronDown, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import type { RankedItem } from "@/components/wow-rogue-bis/lib/scoring";
import { cn } from "@/components/wow-rogue-bis/lib/utils";
import {
	BisBadge,
	describeSource,
	ItemIcon,
	ItemName,
	ScoreBar,
	SourceBadge,
	StatusMarks,
	UnconfirmedBadge,
} from "./item-bits";
import { ItemTooltip } from "./item-tooltip";

export function SlotCard({
	label,
	ranked,
	topN,
	bare,
	highlightId,
	tooltipSide = "right",
	onEquip,
	equippedId,
}: {
	slot: DisplaySlot;
	label: string;
	ranked: Array<RankedItem>;
	topN: number;
	/** render without frame/title (used inside the Armory slot sheet) */
	bare?: boolean;
	/** item to highlight instead of the #1 (e.g. second ring) */
	highlightId?: number;
	/** side where the hover tooltip opens */
	tooltipSide?: "left" | "right";
	/** user set active: "Usar neste set" action per row */
	onEquip?: (r: RankedItem) => void;
	/** item currently in the set position (shown as equipped) */
	equippedId?: number | null;
}) {
	const { openItem, obtained, hunts, mark } = useApp();
	const [expanded, setExpanded] = useState(false);
	const top = ranked.slice(0, expanded ? 25 : topN);
	// BiS preset items stay visible even when ranked below the cut
	const pinned = ranked.filter((r) => r.bis && !top.includes(r));
	const shown = [...top, ...pinned];
	const bestOwned = ranked.find((r) => obtained.includes(r.item.id));

	return (
		<section
			className={cn("flex flex-col", !bare && "wow-frame rounded-lg p-3")}
		>
			<header className="mb-2 flex items-baseline justify-between gap-2">
				{!bare && <h3 className="font-display text-sm text-gold">{label}</h3>}
				<span className="text-[11px] text-muted-foreground">
					{ranked.length} itens
					{bestOwned ? ` · seu: ${bestOwned.score}` : ""}
				</span>
			</header>
			{shown.length === 0 && (
				<p className="py-4 text-center text-xs text-muted-foreground">
					Nenhum item com esses filtros/nível.
				</p>
			)}
			<ol className="space-y-1.5">
				{shown.map((r, idx) => {
					const pos = ranked.indexOf(r) + 1;
					const src = r.sources[0];
					const isObt = obtained.includes(r.item.id);
					const hl =
						highlightId != null ? r.item.id === highlightId : idx === 0;
					return (
						<li
							key={r.item.id}
							className={cn(
								"flex items-center gap-1",
								idx === top.length &&
									"mt-2 border-t border-dashed border-white/10 pt-2",
							)}
						>
							<ItemTooltip
								item={r.item}
								score={r.score}
								sources={r.sources}
								side={tooltipSide}
							>
								<button
									type="button"
									onClick={() => openItem(r.item)}
									className={cn(
										"flex w-full min-w-0 items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-white/5 focus-visible:bg-white/5",
										hl && "bg-white/[0.04] ring-1 ring-gold/30",
										isObt && "ring-1 ring-emerald-500/40",
									)}
								>
									<ItemIcon item={r.item} size={idx === 0 ? 40 : 32} />
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-1.5">
											<ItemName
												item={r.item}
												className={cn(
													"truncate",
													idx === 0 ? "text-sm" : "text-[13px]",
												)}
											/>
											<StatusMarks
												obtained={isObt}
												hunt={hunts.includes(r.item.id)}
											/>
											{r.bis && <BisBadge mark={mark} />}
											<UnconfirmedBadge id={r.item.id} />
										</div>
										<div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
											{src && <SourceBadge source={src} compact />}
											<span className="truncate">
												{src ? describeSource(src) : ""}
											</span>
										</div>
										<div className="mt-1 flex items-center gap-2">
											<span className="shrink-0 text-[10px] text-muted-foreground">
												{r.bis ? `#${pos} · ` : ""}Nv {r.item.reqLevel}
												{r.item.ilvl != null ? ` · iLvl ${r.item.ilvl}` : ""}
												{r.lowerArmor ? " · arm. inferior" : ""}
												{r.outOfFilter && !r.filterIssues
													? " · fora dos filtros"
													: ""}
											</span>
											{r.filterIssues?.map((t) => (
												<span
													key={t}
													className="flex min-w-0 items-center gap-0.5 text-[10px] text-amber-300"
													title={`Item do set escondido pelo filtro: ${t}`}
												>
													<TriangleAlert
														className="size-3 shrink-0"
														aria-hidden
													/>
													<span className="truncate">{t}</span>
												</span>
											))}
											{r.unusable && (
												<span
													className="flex shrink-0 items-center gap-0.5 text-[10px] text-amber-300"
													title={r.unusable}
												>
													<TriangleAlert className="size-3" aria-hidden />
													{r.unusable}
												</span>
											)}

											<div className="flex-1">
												<ScoreBar score={r.score} />
											</div>
										</div>
									</div>
								</button>
							</ItemTooltip>
							{onEquip &&
								(equippedId === r.item.id ? (
									<span
										className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] text-emerald-300"
										title="Item atual deste slot no set"
									>
										<Check className="size-3.5" aria-hidden /> No set
									</span>
								) : (
									<button
										type="button"
										onClick={() => onEquip(r)}
										aria-label={`Usar ${r.item.name} neste set`}
										title="Usar neste set"
										className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-gold-dim/40 px-2 text-[11px] text-gold transition-colors hover:bg-gold/10 focus-visible:ring-1 focus-visible:ring-gold/50 focus-visible:outline-none"
									>
										<Plus className="size-3.5" aria-hidden /> Usar
									</button>
								))}
						</li>
					);
				})}
			</ol>
			{ranked.length > topN && (
				<button
					type="button"
					onClick={() => setExpanded((e) => !e)}
					className="mt-2 inline-flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"
				>
					{expanded
						? "Mostrar menos"
						: `Ver mais (${Math.min(ranked.length, 25) - topN})`}
					<ChevronDown
						className={cn(
							"size-3 transition-transform",
							expanded && "rotate-180",
						)}
					/>
				</button>
			)}
		</section>
	);
}
