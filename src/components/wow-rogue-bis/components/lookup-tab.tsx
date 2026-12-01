import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/wow-rogue-bis/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/wow-rogue-bis/components/ui/select";
import { rangedLabel } from "@/components/wow-rogue-bis/data/classes";
import type { DisplaySlot } from "@/components/wow-rogue-bis/data/meta";
import {
	DISPLAY_SLOTS,
	SLOT_LABEL,
} from "@/components/wow-rogue-bis/data/meta";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { recommend } from "@/components/wow-rogue-bis/lib/loadout";
import type { RankedItem } from "@/components/wow-rogue-bis/lib/scoring";
import {
	ALL_SOURCE_TYPES,
	buildScoreContext,
} from "@/components/wow-rogue-bis/lib/scoring";
import {
	ConfidenceBadge,
	describeSource,
	ItemIcon,
	ItemName,
	SourceBadge,
	StatusMarks,
	UnconfirmedBadge,
} from "./item-bits";
import { ItemTooltip } from "./item-tooltip";

export function LookupTab() {
	const {
		itemsBySlot,
		filters,
		weights,
		openItem,
		obtained,
		hunts,
		cls,
		spec,
	} = useApp();
	const [q, setQ] = useState("");
	const [slot, setSlot] = useState<"all" | DisplaySlot>("all");

	// Lookup ignores level/source/iLvl/unconfirmed filters (unconfirmed items get a badge): score is relative to the best item of
	// the slot at level 60 for the selected class/spec.
	const scored = useMemo(() => {
		const open = {
			...filters,
			level: 60,
			style: "all" as const,
			sourceTypes: ALL_SOURCE_TYPES,
			hideUnverified: false,
			hideUnconfirmed: false,
			ilvlMin: null,
			ilvlMax: null,
			faction: "both" as const,
			daggerMainHand: false,
		};
		const ctx = buildScoreContext(cls, spec, weights, 60, false);
		const rec = recommend(itemsBySlot, open, ctx);
		const best = new Map<number, RankedItem & { slotLabel: string }>();
		for (const d of rec.ranked) {
			if (slot !== "all" && d.key !== slot) continue;
			for (const r of d.ranked) {
				const prev = best.get(r.item.id);
				if (!prev || prev.score < r.score)
					best.set(r.item.id, { ...r, slotLabel: d.label });
			}
		}
		return Array.from(best.values());
	}, [itemsBySlot, filters, weights, cls, spec, slot]);

	const results = useMemo(() => {
		const t = q.trim().toLowerCase();
		const list = t
			? scored.filter(({ item }) =>
					[
						item.name,
						item.droppedBy ?? "",
						...item.sources.flatMap((s) => [s.detail ?? "", s.zone ?? ""]),
					].some((x) => x.toLowerCase().includes(t)),
				)
			: scored;
		return list
			.sort((a, b) => b.score - a.score || b.item.reqLevel - a.item.reqLevel)
			.slice(0, 150);
	}, [scored, q]);

	return (
		<div className="space-y-3">
			<div className="flex flex-col gap-2 sm:flex-row">
				<div className="relative flex-1">
					<Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						value={q}
						onChange={(e) => setQ(e.target.value)}
						placeholder="Buscar por item, boss, quest, zona…"
						className="pl-8"
						aria-label="Buscar item"
					/>
				</div>
				<Select value={slot} onValueChange={(v) => setSlot(v as typeof slot)}>
					<SelectTrigger className="w-full sm:w-44">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">Todos os slots</SelectItem>
						{DISPLAY_SLOTS.map((d) => (
							<SelectItem key={d.key} value={d.key}>
								{d.key === "ranged" ? rangedLabel(cls) : d.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<p className="text-xs text-muted-foreground">
				{results.length} resultados · itens que {cls.name} pode usar · score
				relativo ao melhor item do slot no nível 60 para {spec.name} (sem
				filtros de fonte).
			</p>
			<ul className="wow-frame divide-y divide-border/50 rounded-lg">
				{results.map(({ item, score, slotLabel }) => (
					<li key={item.id}>
						<ItemTooltip
							item={item}
							score={score}
							side="bottom"
							align="start"
							alignOffset={44}
						>
							<button
								type="button"
								onClick={() => openItem(item)}
								className="flex w-full items-center gap-3 p-2.5 text-left hover:bg-white/5"
							>
								<ItemIcon item={item} size={34} />
								<div className="min-w-0 flex-1">
									<div className="flex items-center gap-1.5">
										<ItemName item={item} className="truncate text-sm" />
										<StatusMarks
											obtained={obtained.includes(item.id)}
											hunt={hunts.includes(item.id)}
										/>
										<UnconfirmedBadge id={item.id} />
									</div>
									<div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
										<span>{SLOT_LABEL[item.slot] ?? slotLabel}</span>
										{item.subclass && <span>· {item.subclass}</span>}
										<span>· Nv {item.reqLevel}</span>
										{item.sources[0] && (
											<SourceBadge source={item.sources[0]} compact />
										)}
										<span className="max-w-[16rem] truncate">
											{item.sources[0] ? describeSource(item.sources[0]) : ""}
										</span>
										<ConfidenceBadge level={item.confidence} />
									</div>
								</div>
								<span className="w-9 text-right font-mono text-sm tabular-nums text-gold">
									{score}
								</span>
							</button>
						</ItemTooltip>
					</li>
				))}
			</ul>
		</div>
	);
}
