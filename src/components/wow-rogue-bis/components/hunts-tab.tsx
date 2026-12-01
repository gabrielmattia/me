import { CheckCircle2, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { SLOT_LABEL } from "@/components/wow-rogue-bis/data/meta";
import type { Item } from "@/components/wow-rogue-bis/data/types";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { ItemIcon, ItemName, SourceBadge, UnconfirmedBadge } from "./item-bits";
import { ItemTooltip } from "./item-tooltip";

function groupKey(item: Item) {
	const s = item.sources[0];
	return (
		s?.zone ??
		(s?.type === "craft"
			? "Crafting"
			: s?.type === "vendor"
				? "Vendors"
				: "Outros")
	);
}

export function HuntsTab() {
	const { hunts, obtained, itemsById, toggleHunt, toggleObtained, openItem } =
		useApp();

	const groups = useMemo(() => {
		const m = new Map<string, Array<Item>>();
		for (const id of hunts) {
			const it = itemsById.get(id);
			if (!it) continue;
			const k = groupKey(it);
			m.set(k, [...(m.get(k) ?? []), it]);
		}
		return Array.from(m.entries()).sort((a, b) => b[1].length - a[1].length);
	}, [hunts, itemsById]);

	const obtainedItems = obtained
		.map((id) => itemsById.get(id))
		.filter((x): x is Item => !!x);

	return (
		<div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
			<section className="space-y-3">
				<h2 className="font-display text-base text-gold">
					Lista de hunts ({hunts.length})
				</h2>
				{groups.length === 0 && (
					<p className="wow-frame rounded-lg p-4 text-sm text-muted-foreground">
						Abra um item e clique em{" "}
						<span className="text-gold">Adicionar ao hunt</span>. A lista fica
						agrupada por zona/instância para você planejar a rota.
					</p>
				)}
				{groups.map(([zone, list]) => (
					<div key={zone} className="wow-frame rounded-lg p-3">
						<h3 className="mb-2 text-sm font-semibold">
							{zone}{" "}
							<span className="text-xs text-muted-foreground">
								({list.length})
							</span>
						</h3>
						<ul className="space-y-1.5">
							{list.map((it) => {
								const done = obtained.includes(it.id);
								return (
									<li key={it.id} className="flex items-center gap-2">
										<ItemTooltip item={it} side="right" align="start">
											<button
												type="button"
												onClick={() => openItem(it)}
												className="flex min-w-0 flex-1 items-center gap-2 rounded p-1 text-left hover:bg-white/5"
											>
												<ItemIcon
													item={it}
													size={28}
													className={done ? "opacity-50" : ""}
												/>
												<div className="min-w-0">
													<ItemName
														item={it}
														className={`block truncate text-[13px] ${done ? "line-through opacity-60" : ""}`}
													/>
													<div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
														<span>{SLOT_LABEL[it.slot] ?? it.slot}</span>
														<UnconfirmedBadge id={it.id} />
														{it.sources[0] && (
															<SourceBadge source={it.sources[0]} compact />
														)}
														<span className="truncate">
															{it.sources[0]?.detail ?? ""}
														</span>
													</div>
												</div>
											</button>
										</ItemTooltip>
										<Button
											size="icon"
											variant="ghost"
											aria-label="Marcar obtido"
											onClick={() => toggleObtained(it.id)}
										>
											<CheckCircle2
												className={
													done ? "text-emerald-400" : "text-muted-foreground"
												}
											/>
										</Button>
										<Button
											size="icon"
											variant="ghost"
											aria-label="Remover do hunt"
											onClick={() => toggleHunt(it.id)}
										>
											<Trash2 className="text-muted-foreground" />
										</Button>
									</li>
								);
							})}
						</ul>
					</div>
				))}
			</section>
			<section className="space-y-3">
				<h2 className="font-display text-base text-gold">
					Obtidos ({obtainedItems.length})
				</h2>
				<ul className="wow-frame divide-y divide-border/50 rounded-lg">
					{obtainedItems.length === 0 && (
						<li className="p-4 text-sm text-muted-foreground">
							Nada marcado ainda.
						</li>
					)}
					{obtainedItems.map((it) => (
						<li key={it.id}>
							<ItemTooltip item={it} side="left" align="start">
								<button
									type="button"
									onClick={() => openItem(it)}
									className="flex w-full items-center gap-2 p-2 text-left hover:bg-white/5"
								>
									<ItemIcon item={it} size={26} />
									<ItemName item={it} className="truncate text-[13px]" />
									<span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
										{SLOT_LABEL[it.slot] ?? it.slot}
									</span>
								</button>
							</ItemTooltip>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
