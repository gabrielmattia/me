/**
 * Detailed "Onde pegar" view (lazy chunk, loaded by where-section.tsx together
 * with the shared QuestieDB files): bosses/instances, world drops, quests with
 * the step-by-step chain, vendors, crafts and coordinates with /way.
 */
import {
	Check,
	ChevronDown,
	Copy,
	ExternalLink,
	ListOrdered,
	Loader2,
	MapPin,
} from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import {
	findItem,
	findLoadedItem,
	sourceUrl,
} from "@/components/wow-rogue-bis/data/catalog";
import { CLASS_BY_ID } from "@/components/wow-rogue-bis/data/classes";
import { GUIDES } from "@/components/wow-rogue-bis/data/meta";
import type { Item, ItemSource } from "@/components/wow-rogue-bis/data/types";
import {
	chainVariants,
	type Entrance,
	fmtCoord,
	type Instance,
	type Npc,
	type Quest,
	type Where,
	type WhereBase,
	type WhereDetails,
	type WhereDrop,
	wayCommand,
	whereUrl,
	zoneName,
} from "@/components/wow-rogue-bis/data/where";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { cn } from "@/components/wow-rogue-bis/lib/utils";
import { ConfidenceBadge } from "./item-bits";

type FactionFilter = "both" | "Alliance" | "Horde";

/** Kind of a top-level "way to obtain" card (chips of the header). */
type WayKind =
	| "quest"
	| "drop"
	| "world-drop"
	| "object"
	| "vendor"
	| "container"
	| "craft"
	| "reputation"
	| "pvp"
	| "unknown";

const WAY_LABEL: Record<WayKind, string> = {
	quest: "Quest",
	drop: "Drop",
	"world-drop": "Drop no mundo",
	object: "Objeto",
	vendor: "Vendedor",
	container: "Dentro de item",
	craft: "Craft",
	reputation: "Reputação",
	pvp: "PvP",
	unknown: "Outra",
};

const WAY_ORDER: Array<WayKind> = [
	"drop",
	"world-drop",
	"quest",
	"vendor",
	"reputation",
	"pvp",
	"craft",
	"object",
	"container",
	"unknown",
];

export default function WhereDetailsView({
	item,
	w,
	d,
	faction,
}: {
	item: Item;
	w: Where;
	d: WhereDetails;
	faction: FactionFilter;
}) {
	return (
		<>
			<WhereBody item={item} w={w} d={d} faction={faction} />
			{(w.usedIn?.length ?? 0) > 0 && (
				<UsedIn ids={w.usedIn ?? []} item={item} d={d} faction={faction} />
			)}
			<Attribution d={d} />
		</>
	);
}

/* ---------- catalog sources not covered by where ---------- */

/** where field that covers each catalog source type (absent = never covered). */
const COVERED_BY: Partial<Record<string, (w: Where) => boolean>> = {
	quest: (w) => !!w.quests?.length,
	dungeon: (w) => !!(w.drops?.length || w.dropCount),
	raid: (w) => !!(w.drops?.length || w.dropCount),
	drop: (w) => !!(w.drops?.length || w.dropCount),
	"world-drop": (w) => !!(w.drops?.length || w.dropCount),
	vendor: (w) => !!w.vendors?.length,
	craft: (w) => !!w.recipe,
};

const KIND_OF_SOURCE: Record<string, WayKind> = {
	quest: "quest",
	dungeon: "drop",
	raid: "drop",
	drop: "drop",
	"world-drop": "world-drop",
	vendor: "vendor",
	craft: "craft",
	reputation: "reputation",
	pvp: "pvp",
};

function norm(s: string | null | undefined): string {
	return (s ?? "").trim().toLowerCase();
}

/**
 * Catalog sources with no equivalent in `where` (reputation, pvp and unknown are
 * never covered). Duplicates inside the catalog (same type + detail) are dropped.
 */
function uncoveredSources(
	sources: Array<ItemSource>,
	w: Where,
): Array<ItemSource> {
	const seen = new Set<string>();
	return sources.filter((s) => {
		if (COVERED_BY[s.type]?.(w)) return false;
		const k = `${KIND_OF_SOURCE[s.type] ?? "unknown"}|${norm(s.detail)}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

/** name -> ids indexes of the shared files (built once per data object). */
const nameIdx = new WeakMap<
	WhereDetails,
	{ npcs: Map<string, Array<number>>; quests: Map<string, Array<number>> }
>();

function names(d: WhereDetails) {
	let x = nameIdx.get(d);
	if (!x) {
		const build = (rec: Record<string, { name: string }>) => {
			const m = new Map<string, Array<number>>();
			for (const [id, v] of Object.entries(rec)) {
				const k = norm(v.name);
				const arr = m.get(k);
				if (arr) arr.push(Number(id));
				else m.set(k, [Number(id)]);
			}
			return m;
		};
		x = { npcs: build(d.npcs.npcs), quests: build(d.quests) };
		nameIdx.set(d, x);
	}
	return x;
}

/** Single NPC with that exact name (ambiguous or missing = null). */
function npcByName(d: WhereDetails, name: string | null): number | null {
	if (!name) return null;
	const ids = names(d).npcs.get(norm(name));
	return ids?.length === 1 ? ids[0] : null;
}

/** Quest with that exact name, compatible with the source faction (unique). */
function questByName(
	d: WhereDetails,
	name: string | null,
	faction: string | null,
): number | null {
	if (!name) return null;
	const ids = (names(d).quests.get(norm(name)) ?? []).filter((id) => {
		const f = d.quests[String(id)]?.faction;
		return !faction || !f || f === faction;
	});
	return ids.length === 1 ? ids[0] : null;
}

function sourceOtherFaction(s: ItemSource, f: FactionFilter): boolean {
	return !!s.faction && f !== "both" && s.faction !== f;
}

/* ---------- header (N ways + chips) ---------- */

function WaysHeader({
	kinds,
	other,
	rootRef,
}: {
	kinds: Array<WayKind>;
	other: number;
	rootRef: React.RefObject<HTMLDivElement | null>;
}) {
	const counts = new Map<WayKind, number>();
	for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
	const total = kinds.length;
	const go = (k: WayKind) => {
		const el = rootRef.current?.querySelector<HTMLElement>(`[data-way="${k}"]`);
		el?.scrollIntoView({ behavior: "smooth", block: "start" });
	};
	return (
		<div className="flex flex-wrap items-center gap-1.5 text-xs">
			<span className="font-semibold text-foreground/90">
				{total} {total === 1 ? "forma" : "formas"} de obter
				{other > 0 && (
					<span className="font-normal text-muted-foreground">
						{" "}
						(+{other} da outra facção)
					</span>
				)}
			</span>
			{WAY_ORDER.filter((k) => counts.has(k)).map((k) => (
				<button
					key={k}
					type="button"
					onClick={() => go(k)}
					className="rounded-full border border-gold/30 bg-gold/5 px-2 py-0.5 text-[11px] text-gold/90 hover:border-gold/60 hover:bg-gold/10"
				>
					{WAY_LABEL[k]}
					{(counts.get(k) ?? 0) > 1 ? ` ×${counts.get(k)}` : ""}
				</button>
			))}
		</div>
	);
}

/* ---------- body ---------- */

function WhereBody({
	item,
	w,
	d,
	faction,
}: {
	item: Item;
	w: Where;
	d: WhereDetails;
	faction: FactionFilter;
}) {
	const craft = item.sources.find((s) => s.type === "craft");
	const rootRef = useRef<HTMLDivElement>(null);
	const extras = uncoveredSources(item.sources, w);
	const extraOwn = extras.filter((s) => !sourceOtherFaction(s, faction));
	const extraOther = extras.filter((s) => sourceOtherFaction(s, faction));

	// top-level cards, same order as rendered (for the header)
	const drops = w.drops ?? [];
	const instCount = drops.filter(
		(x) => d.npcs.npcs[String(x.npc)]?.inst,
	).length;
	const quests = (w.quests ?? []).filter((id) => d.quests[String(id)]);
	const own: Array<WayKind> = [];
	let other = 0;
	for (const id of quests) {
		if (isOtherFaction(d.quests[String(id)], faction)) other++;
		else own.push("quest");
	}
	if (instCount) own.push("drop");
	if (drops.length > instCount || w.dropCount) own.push("world-drop");
	if (w.objects?.length) own.push("object");
	if (w.vendors?.length) own.push("vendor");
	if (w.containers?.length) own.push("container");
	if (w.recipe) own.push("craft");
	for (const s of extraOwn) own.push(KIND_OF_SOURCE[s.type] ?? "unknown");
	other += extraOther.length;

	return (
		<div ref={rootRef} className="space-y-2">
			{own.length + other > 1 && (
				<WaysHeader kinds={own} other={other} rootRef={rootRef} />
			)}
			<WhereBlocks w={w} d={d} faction={faction} />
			{w.recipe && (
				<Card title="Craft" via={null} way="craft">
					<p className="text-sm">
						{craft?.detail || item.reqSkill?.skill ? (
							<span className="text-orange-300">
								{craft?.detail ?? item.reqSkill?.skill}
							</span>
						) : (
							<span className="text-muted-foreground">Profissão</span>
						)}
						{item.reqSkill ? (
							<span className="text-muted-foreground">
								{" "}
								· skill {item.reqSkill.value}
							</span>
						) : null}
					</p>
					<p className="text-xs text-muted-foreground">
						Receita:{" "}
						<WLink href={whereUrl(d.index, "item", w.recipe.item)}>
							{d.npcs.items[String(w.recipe.item)]?.name ??
								`Item ${w.recipe.item}`}
						</WLink>
					</p>
					{hasAny(w.recipe) ? (
						<div className="mt-1.5 space-y-2 border-l-2 border-orange-300/30 pl-2">
							<p className="text-[11px] tracking-wide text-orange-200/80 uppercase">
								De onde vem a receita
							</p>
							<WhereBlocks w={w.recipe} d={d} faction={faction} nested />
						</div>
					) : (
						<p className="text-xs text-muted-foreground">
							Origem da receita não registrada no Questie.
						</p>
					)}
				</Card>
			)}
			{[...extraOwn, ...extraOther].map((s, i) => (
				<CatalogWay
					// biome-ignore lint/suspicious/noArrayIndexKey: fontes do item, sem id próprio
					key={i}
					s={s}
					item={item}
					w={w}
					d={d}
					faction={faction}
				/>
			))}
		</div>
	);
}

/** Card of a catalog source that `where` does not cover, in the same style. */
function CatalogWay({
	s,
	item,
	w,
	d,
	faction,
}: {
	s: ItemSource;
	item: Item;
	w: Where;
	d: WhereDetails;
	faction: FactionFilter;
}) {
	const otherFaction = sourceOtherFaction(s, faction);
	// other-faction cards start collapsed; a filter change re-derives it
	const [expanded, setOpen] = useState(false);
	const open = !otherFaction || expanded;
	const kind = KIND_OF_SOURCE[s.type] ?? "unknown";

	// quest found by name in Questie: full quest card (chain, starter, coordinates)
	const qid = s.type === "quest" ? questByName(d, s.detail, s.faction) : null;
	if (qid != null)
		return (
			<QuestCard
				id={qid}
				d={d}
				faction={faction}
				via="name"
				otherFaction={isOtherFaction(d.quests[String(qid)], faction)}
				fromCatalog
			/>
		);

	const npcId =
		s.type === "vendor" ||
		s.type === "drop" ||
		s.type === "dungeon" ||
		s.type === "raid"
			? npcByName(d, s.detail)
			: null;
	const url = sourceUrl(s);

	return (
		<Card
			title={catalogTitle(s)}
			via={npcId != null ? "name" : null}
			way={kind}
			extra={
				<>
					<CatalogTag />
					<ConfidenceBadge
						level={s.confidence}
						className="font-normal tracking-normal normal-case"
					/>
				</>
			}
		>
			{otherFaction && (
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
				>
					Outra facção ({s.faction}; filtro {faction})
					<ChevronDown
						className={cn("size-3 transition-transform", open && "rotate-180")}
						aria-hidden
					/>
				</button>
			)}
			{open && (
				<div className="space-y-1 text-sm">
					{npcId != null ? (
						<NpcBlock id={npcId} d={d} />
					) : (
						<CatalogBody s={s} item={item} w={w} />
					)}
					{s.howTo && !isRedundantHowTo(s) && (
						<p className="text-xs text-muted-foreground">{s.howTo}</p>
					)}
					{s.repReq && (
						<p className="text-xs text-violet-300">Reputação: {s.repReq}</p>
					)}
					{url && (
						<a
							href={url}
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
						>
							Fonte: {GUIDES[s.ref]?.name ?? s.ref}
							<ExternalLink className="size-3" aria-hidden />
						</a>
					)}
				</div>
			)}
		</Card>
	);
}

function catalogTitle(s: ItemSource): string {
	switch (s.type) {
		case "quest":
			return "Quest";
		case "dungeon":
			return "Drop de boss";
		case "raid":
			return "Drop de raid";
		case "drop":
			return "Drop";
		case "world-drop":
			return "Drop no mundo";
		case "vendor":
			return "Vendedor";
		case "craft":
			return "Craft";
		case "reputation":
			return "Reputação";
		case "pvp":
			return "PvP (Honor)";
		default:
			return "Outra origem";
	}
}

/** howTo that only repeats the detail ("Drops from X.", "World drop around level…"). */
function isRedundantHowTo(s: ItemSource): boolean {
	const h = norm(s.howTo);
	if (!h) return true;
	if (s.type === "world-drop") return h.startsWith("world drop around level");
	const det = norm(s.detail);
	return !!det && (h === `drops from ${det}.` || h === `bought from ${det}.`);
}

function CatalogBody({ s, item, w }: { s: ItemSource; item: Item; w: Where }) {
	const fac = s.faction ? (
		<>
			{" "}
			· <FactionTag faction={s.faction as "Alliance" | "Horde"} />
		</>
	) : null;
	const hasVendor = !!w.vendors?.length;

	if (s.type === "reputation") {
		const [rep, standing] = parseRep(s.detail, item);
		return (
			<>
				<p>
					<span className="font-semibold text-violet-300">
						{rep ?? "Facção não informada"}
					</span>
					{fac}
				</p>
				{standing && (
					<p className="text-xs text-muted-foreground">
						Nível exigido:{" "}
						<span className="text-foreground/90">{standing}</span>
					</p>
				)}
				<p className="text-xs text-muted-foreground">
					{hasVendor
						? `Compra ${s.faction ? "do vendedor de facção" : "do vendedor"} acima ao atingir ${standing ?? "a reputação exigida"}.`
						: "Comprado no intendente da facção com a reputação exigida."}
				</p>
			</>
		);
	}

	if (s.type === "world-drop") {
		const m = /(\d+)\s*[-–]\s*(\d+)/.exec(s.detail ?? s.howTo ?? "");
		return (
			<>
				<p>
					{m ? (
						<>
							Mobs de nível{" "}
							<span className="font-semibold text-foreground">
								{m[1]}–{m[2]}
							</span>
						</>
					) : (
						(s.detail ?? "Drop aleatório de mobs")
					)}
					{fac}
				</p>
				<p className="text-xs text-muted-foreground">
					{s.zone ? (
						<>
							Zona: <span className="text-foreground/90">{s.zone}</span>{" "}
							(qualquer mob da faixa pode dropar)
						</>
					) : (
						"Qualquer zona com mobs da faixa."
					)}
				</p>
			</>
		);
	}

	if (s.type === "pvp")
		return (
			<>
				<p>
					{s.detail ?? "Honor system"}
					{fac}
				</p>
				{hasVendor && (
					<p className="text-xs text-muted-foreground">
						Comprado com Honor no vendedor acima (exige o rank PvP).
					</p>
				)}
			</>
		);

	const parts = [s.detail, s.zone].filter(Boolean);
	return (
		<p>
			{parts.length ? (
				parts.join(" — ")
			) : (
				<span className="text-muted-foreground">
					{UNDETAILED[s.type] ?? "Origem não detalhada"}
				</span>
			)}
			{s.questLevel != null && (
				<span className="text-xs text-muted-foreground">
					{" "}
					· nv {s.questLevel}
				</span>
			)}
			{fac}
		</p>
	);
}

/** Text for catalog sources without name/zone. */
const UNDETAILED: Record<string, string> = {
	quest: "Recompensa de quest (o catálogo não diz qual)",
	vendor: "Vendido por NPC (o catálogo não diz qual)",
	drop: "Drop de NPC (o catálogo não diz qual)",
	dungeon: "Drop em dungeon (o catálogo não diz onde)",
	raid: "Drop em raid (o catálogo não diz onde)",
	craft: "Feito por profissão",
	unknown: "Origem ainda não registrada",
};

/** "Warsong Outriders - Revered" (or item.reqRep) -> [faction, standing]. */
function parseRep(
	detail: string | null,
	item: Item,
): [string | null, string | null] {
	if (detail) {
		const i = detail.lastIndexOf(" - ");
		if (i > 0) return [detail.slice(0, i), detail.slice(i + 3)];
		return [detail, item.reqRep?.standing ?? null];
	}
	return [item.reqRep?.faction ?? null, item.reqRep?.standing ?? null];
}

function CatalogTag() {
	return (
		<span
			className="rounded border border-white/15 px-1 text-[9px] font-normal tracking-normal text-muted-foreground normal-case"
			title="Fonte do catálogo (guias/Wowhead) sem correspondente nos dados do Questie"
		>
			catálogo
		</span>
	);
}

/* ---------- used in (quest objectives) ---------- */

function UsedIn({
	ids,
	item,
	d,
	faction,
}: {
	ids: Array<number>;
	item: Item;
	d: WhereDetails;
	faction: FactionFilter;
}) {
	const groups = groupCopies(
		ids.filter((id) => d.quests[String(id)]),
		d,
	);
	const list = sortByFaction(
		groups.map((g) => g.main),
		d,
		faction,
	);
	const copiesOf = new Map(groups.map((g) => [g.main, g.copies]));
	if (!list.length) return null;
	return (
		<section className="min-w-0 space-y-2 rounded-md border border-indigo-300/25 bg-indigo-400/5 p-2">
			<h4 className="text-[11px] font-semibold tracking-wide text-indigo-200 uppercase">
				Usado em {list.length > 1 ? `${list.length} quests` : "quest"}
			</h4>
			<p className="-mt-1.5 text-[11px] text-muted-foreground">
				Não é forma de obter: a quest pede este item como objetivo.
			</p>
			{list.map((id) => (
				<UsedInQuest
					key={id}
					id={id}
					copies={copiesOf.get(id) ?? []}
					item={item}
					d={d}
					faction={faction}
				/>
			))}
		</section>
	);
}

/** How complete a quest entry is (to pick the main one of same-name copies). */
function questScore(q: Quest): number {
	return (
		(q.chain?.length ? 4 : 0) +
		(q.start ? 2 : 0) +
		(q.faction ? 1 : 0) +
		(q.rewardVia ? 0 : 1) -
		(q.foreverNew ? 1 : 0)
	);
}

/**
 * Same-name quests (Classic quest + its Forever copies 84xxx) become one entry:
 * one main per faction (the most complete); faction-less copies join the first.
 */
function groupCopies(
	ids: Array<number>,
	d: WhereDetails,
): Array<{ main: number; copies: Array<number> }> {
	const byName = new Map<string, Array<number>>();
	for (const id of ids) {
		const k = norm(d.quests[String(id)]?.name);
		const arr = byName.get(k);
		if (arr) arr.push(id);
		else byName.set(k, [id]);
	}
	const out: Array<{ main: number; copies: Array<number> }> = [];
	for (const group of byName.values()) {
		const q = (id: number) => d.quests[String(id)] as Quest;
		const factions = [
			...new Set(group.map((id) => q(id).faction).filter(Boolean)),
		];
		const buckets = factions.length
			? factions.map((f) => group.filter((id) => q(id).faction === f))
			: [group];
		const loose = factions.length ? group.filter((id) => !q(id).faction) : [];
		buckets.forEach((b, i) => {
			const all = i === 0 ? [...b, ...loose] : b;
			const main = [...all].sort(
				(a, c) => questScore(q(c)) - questScore(q(a)),
			)[0];
			out.push({ main, copies: all.filter((x) => x !== main) });
		});
	}
	return out;
}

function UsedInQuest({
	id,
	copies,
	item,
	d,
	faction,
}: {
	id: number;
	copies: Array<number>;
	item: Item;
	d: WhereDetails;
	faction: FactionFilter;
}) {
	const q = d.quests[String(id)];
	const otherFaction = isOtherFaction(q, faction);
	// other-faction cards start collapsed; a filter change re-derives it
	const [expanded, setOpen] = useState(false);
	const open = !otherFaction || expanded;
	if (!q) return null;
	const rewards = q.rewardItems ?? [];
	// a faction quest follows its own path; neutral ones follow the filter
	const variants = chainVariants(q, q.faction ?? faction);
	return (
		<div className="min-w-0 space-y-1 border-t border-white/10 pt-1.5 first-of-type:border-0 first-of-type:pt-0">
			<div className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
				<WLink href={whereUrl(d.index, "quest", id)} strong>
					{q.name}
				</WLink>
				<QuestMeta q={q} />
			</div>
			{otherFaction && (
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
				>
					Outra facção (filtro {faction})
					<ChevronDown
						className={cn("size-3 transition-transform", open && "rotate-180")}
						aria-hidden
					/>
				</button>
			)}
			{open && (
				<div className="space-y-1 text-xs">
					{!q.stub && (
						<div>
							<span className="text-muted-foreground">Quem inicia: </span>
							<Starter q={q} d={d} withCoords />
						</div>
					)}
					{q.objectives && (
						<p className="rounded bg-black/25 px-2 py-1 text-foreground/85">
							<span className="text-muted-foreground">Pede: </span>
							{q.objectives}
						</p>
					)}
					<PrereqNotes q={q} d={d} />
					{copies.length > 0 && (
						<p className="text-[11px] text-muted-foreground">
							Mesma quest com outro id:{" "}
							{copies.map((c, i) => (
								<span key={c}>
									{i > 0 && ", "}
									<WLink href={whereUrl(d.index, "quest", c)}>{c}</WLink>
									{d.quests[String(c)]?.foreverNew ? " (Forever)" : ""}
								</span>
							))}
						</p>
					)}
					{variants.length > 0 && (
						<ChainView
							variants={variants}
							q={q}
							d={d}
							finalNote="pede este item"
							defaultOpen={false}
							wowheadHref={whereUrl(d.index, "quest", id)}
						/>
					)}
					<div>
						<span className="text-muted-foreground">Recompensa: </span>
						{rewards.length ? (
							<>
								{rewards.map((rid, i) => (
									<span key={rid}>
										{i > 0 && (
											<span className="text-muted-foreground"> · </span>
										)}
										<RewardItem id={rid} item={item} d={d} />
									</span>
								))}
								{q.rewardVia && (
									<>
										{" "}
										<Inferred
											label={
												q.rewardVia === "name"
													? "inferido pelo nome"
													: "via quest gêmea"
											}
											title={
												q.rewardVia === "name"
													? "Recompensa inferida pelo nome da quest no catálogo: confiança menor"
													: "Recompensa copiada de uma quest com o mesmo nome e objetivos"
											}
										/>
									</>
								)}
							</>
						) : (
							<span className="text-muted-foreground">não registrada</span>
						)}
					</div>
				</div>
			)}
		</div>
	);
}

/** Reward item: opens its detail in the app when it is in the catalog. */
function RewardItem({
	id,
	item,
	d,
}: {
	id: number;
	item: Item;
	d: WhereDetails;
}) {
	const { openItem } = useApp();
	const [state, setState] = useState<"idle" | "busy" | "missing">("idle");
	const loaded = findLoadedItem(id);
	const name = loaded?.name ?? d.npcs.items[String(id)]?.name ?? `Item ${id}`;
	const open = async () => {
		if (loaded) return openItem(loaded);
		setState("busy");
		const found = await findItem(id, item.slot);
		if (found) openItem(found);
		else setState("missing");
	};
	return (
		<span className="inline-flex flex-wrap items-baseline gap-x-1">
			{state === "missing" ? (
				<span className="text-foreground/90">{name}</span>
			) : (
				<button
					type="button"
					onClick={open}
					disabled={state === "busy"}
					className="font-semibold text-gold underline-offset-2 hover:underline disabled:opacity-70"
					title="Abrir o detalhe deste item"
				>
					{name}
				</button>
			)}
			{state === "busy" && (
				<Loader2
					className="size-3 animate-spin text-muted-foreground"
					aria-hidden
				/>
			)}
			{state === "missing" && (
				<span className="text-[11px] text-muted-foreground">
					(fora do catálogo)
				</span>
			)}
			<a
				href={whereUrl(d.index, "item", id)}
				target="_blank"
				rel="noreferrer"
				className="text-muted-foreground hover:text-foreground"
				aria-label={`${name} no Wowhead`}
				title="Wowhead"
			>
				<ExternalLink className="inline size-3" aria-hidden />
			</a>
		</span>
	);
}

function hasAny(w: WhereBase): boolean {
	return !!(
		w.quests?.length ||
		w.drops?.length ||
		w.vendors?.length ||
		w.objects?.length ||
		w.containers?.length
	);
}

function WhereBlocks({
	w,
	d,
	faction,
	nested,
}: {
	w: WhereBase;
	d: WhereDetails;
	faction: FactionFilter;
	nested?: boolean;
}) {
	const drops = w.drops ?? [];
	const instDrops = drops.filter((x) => d.npcs.npcs[String(x.npc)]?.inst);
	const worldDrops = drops.filter((x) => !d.npcs.npcs[String(x.npc)]?.inst);
	const quests = sortByFaction(
		(w.quests ?? []).filter((id) => d.quests[String(id)]),
		d,
		faction,
	);

	return (
		<>
			{quests.map((id) => (
				<QuestCard
					key={id}
					id={id}
					d={d}
					faction={faction}
					via={w.questsVia ?? null}
					otherFaction={isOtherFaction(d.quests[String(id)], faction)}
					nested={nested}
				/>
			))}
			{instDrops.length > 0 && (
				<Card
					title={instDrops.length > 1 ? "Drop de bosses" : "Drop de boss"}
					via={w.dropsVia ?? null}
					nested={nested}
					way={nested ? undefined : "drop"}
				>
					<div className="space-y-2.5">
						{instDrops.map((x) => (
							<InstanceDrop key={x.npc} drop={x} d={d} />
						))}
					</div>
				</Card>
			)}
			{(worldDrops.length > 0 || w.dropCount) && (
				<WorldDrops
					drops={worldDrops}
					w={w}
					d={d}
					nested={nested}
					instCount={instDrops.length}
				/>
			)}
			{(w.objects?.length ?? 0) > 0 && (
				<Card
					title="Em objeto / baú"
					via={null}
					nested={nested}
					way={nested ? undefined : "object"}
				>
					<ListMore
						items={w.objects ?? []}
						initial={3}
						total={w.objectCount}
						render={(id) => {
							const o = d.npcs.objects[String(id)];
							if (!o) return null;
							const inst = o.inst ? d.instances[o.inst] : null;
							return (
								<div key={id} className="text-sm">
									<WLink href={whereUrl(d.index, "object", id)}>{o.name}</WLink>
									{inst ? (
										<span className="text-xs text-muted-foreground">
											{" "}
											· em {inst.name}
										</span>
									) : (
										<Coords d={d} zone={o.zone} pts={o.pts} />
									)}
								</div>
							);
						}}
					/>
				</Card>
			)}
			{(w.vendors?.length ?? 0) > 0 && (
				<Card
					title={(w.vendors?.length ?? 0) > 1 ? "Vendedores" : "Vendedor"}
					via={w.vendorsVia ?? null}
					nested={nested}
					way={nested ? undefined : "vendor"}
				>
					<ListMore
						items={w.vendors ?? []}
						initial={4}
						total={w.vendorCount}
						render={(id) => <NpcBlock key={id} id={id} d={d} />}
					/>
				</Card>
			)}
			{(w.containers?.length ?? 0) > 0 && (
				<Card
					title="Dentro de"
					via={null}
					nested={nested}
					way={nested ? undefined : "container"}
				>
					<p className="text-sm">
						{(w.containers ?? []).map((id, i) => (
							<span key={id}>
								{i > 0 && ", "}
								<WLink href={whereUrl(d.index, "item", id)}>
									{d.npcs.items[String(id)]?.name ?? `Item ${id}`}
								</WLink>
							</span>
						))}
					</p>
				</Card>
			)}
		</>
	);
}

function isOtherFaction(q: Quest | undefined, f: FactionFilter): boolean {
	return !!q?.faction && f !== "both" && q.faction !== f;
}

function sortByFaction(
	ids: Array<number>,
	d: WhereDetails,
	f: FactionFilter,
): Array<number> {
	if (f === "both") return ids;
	return [...ids].sort(
		(a, b) =>
			Number(isOtherFaction(d.quests[String(a)], f)) -
			Number(isOtherFaction(d.quests[String(b)], f)),
	);
}

/* ---------- instance drops ---------- */

function InstanceDrop({ drop, d }: { drop: WhereDrop; d: WhereDetails }) {
	const npc = d.npcs.npcs[String(drop.npc)];
	if (!npc) return null;
	const inst = npc.inst ? d.instances[npc.inst] : null;
	const wing = inst && npc.wing != null ? inst.wings?.[npc.wing] : null;
	const total = wing?.bosses?.length ?? 0;
	const entrances: Array<Entrance> = wing?.entrances ?? inst?.entrances ?? [];

	return (
		<div className="space-y-0.5 text-sm">
			<div className="flex flex-wrap items-baseline gap-x-1.5">
				<WLink href={whereUrl(d.index, "npc", drop.npc)} strong>
					{npc.name}
				</WLink>
				<NpcMeta npc={npc} />
				<Chance drop={drop} />
			</div>
			{inst ? (
				<>
					<p className="text-xs">
						<span className="text-gold">{inst.name}</span>
						<span className="text-muted-foreground">
							{" "}
							· {instTypeLabel(inst)}
							{wing?.name ? ` · ala ${wing.name}` : ""}
						</span>
					</p>
					<p className="text-xs text-muted-foreground">
						{inst.ordered && npc.order && total ? (
							<span className="text-foreground/90">
								Boss {npc.order} de {total}
								{" · "}
							</span>
						) : null}
						{npc.bossRole === "rare" && (
							<span className="text-violet-300">boss raro · </span>
						)}
						{npc.bossRole === "summon" && (
							<span className="text-violet-300">invocado · </span>
						)}
						{inst.minLevel != null && <>nível mín. {inst.minLevel}</>}
						{inst.mobLevels && (
							<>
								{inst.minLevel != null ? " · " : ""}mobs {inst.mobLevels[0]}–
								{inst.mobLevels[1]}
							</>
						)}
					</p>
					{wing?.orderNote && (
						<p className="text-[11px] text-muted-foreground italic">
							{wing.orderNote}
						</p>
					)}
					{entrances.length > 0 && (
						<div className="text-xs">
							<span className="text-muted-foreground">
								{entrances.length > 1 ? "Entradas:" : "Entrada:"}
							</span>
							<div className="mt-0.5 space-y-0.5">
								{entrances.map((e) => (
									<CoordLine
										key={`${e.zone}:${e.x}:${e.y}`}
										zone={zoneName(d.index, e.zone)}
										x={e.x}
										y={e.y}
									/>
								))}
							</div>
						</div>
					)}
				</>
			) : (
				<p className="text-xs text-muted-foreground">Instância desconhecida.</p>
			)}
		</div>
	);
}

function instTypeLabel(inst: Instance): string {
	if (inst.type === "raid")
		return inst.size ? `Raid ${inst.size} jogadores` : "Raid";
	return inst.size ? `Dungeon ${inst.size} jogadores` : "Dungeon";
}

/* ---------- world drops ---------- */

function WorldDrops({
	drops,
	w,
	d,
	nested,
	instCount,
}: {
	drops: Array<WhereDrop>;
	w: WhereBase;
	d: WhereDetails;
	nested?: boolean;
	instCount: number;
}) {
	const rare = drops.some((x) => {
		const r = d.npcs.npcs[String(x.npc)]?.rank;
		return r === "rare" || r === "rareelite";
	});
	return (
		<Card
			title={rare && drops.length === 1 ? "Drop de rare" : "Drop no mundo"}
			via={instCount ? null : (w.dropsVia ?? null)}
			nested={nested}
			way={nested ? undefined : "world-drop"}
		>
			{w.dropCount && w.dropZones ? (
				<Expander
					label={`Dropa de ${w.dropCount} NPCs em ${w.dropZones.length}${w.dropZones.length >= 6 ? "+" : ""} zonas`}
					className="text-sm"
				>
					<ul className="space-y-0.5 text-xs text-muted-foreground">
						{w.dropZones.map((z) => (
							<li key={z.zone}>
								<span className="text-foreground/90">
									{zoneName(d.index, z.zone)}
								</span>{" "}
								· {z.npcs} NPCs
							</li>
						))}
					</ul>
					{drops.length > 0 && (
						<p className="mt-1 text-[11px] text-muted-foreground">Exemplos:</p>
					)}
				</Expander>
			) : null}
			<ListMore
				items={drops}
				initial={3}
				render={(x) => <NpcBlock key={x.npc} id={x.npc} d={d} drop={x} />}
			/>
		</Card>
	);
}

/* ---------- npc ---------- */

function NpcBlock({
	id,
	d,
	drop,
}: {
	id: number;
	d: WhereDetails;
	drop?: WhereDrop;
}) {
	const npc = d.npcs.npcs[String(id)];
	if (!npc) return null;
	const inst = npc.inst ? d.instances[npc.inst] : null;
	return (
		<div className="space-y-0.5 text-sm">
			<div className="flex flex-wrap items-baseline gap-x-1.5">
				<WLink href={whereUrl(d.index, "npc", id)}>{npc.name}</WLink>
				{npc.sub && (
					<span className="text-xs text-muted-foreground">
						&lt;{npc.sub}&gt;
					</span>
				)}
				<NpcMeta npc={npc} />
				{drop && <Chance drop={drop} />}
			</div>
			{inst ? (
				<p className="text-xs text-muted-foreground">
					Em <span className="text-gold">{inst.name}</span>
				</p>
			) : (
				<Coords d={d} zone={npc.zone} pts={npc.pts} />
			)}
		</div>
	);
}

function lvlText(lvl: Npc["lvl"]): string | null {
	if (lvl == null) return null;
	if (Array.isArray(lvl))
		return lvl[0] === lvl[1] ? `${lvl[0]}` : `${lvl[0]}–${lvl[1]}`;
	return String(lvl);
}

const RANK_LABEL: Record<string, string> = {
	elite: "elite",
	rareelite: "rare elite",
	rare: "rare",
	boss: "boss",
};

function NpcMeta({ npc }: { npc: Npc }) {
	const lvl = lvlText(npc.lvl);
	return (
		<span className="text-xs text-muted-foreground">
			{lvl && <>nv {lvl}</>}
			{npc.rank && (
				<span
					className={cn(
						"ml-1",
						npc.rank === "rare" || npc.rank === "rareelite"
							? "text-violet-300"
							: "text-amber-200/90",
					)}
				>
					{RANK_LABEL[npc.rank] ?? npc.rank}
				</span>
			)}
			{npc.react && (
				<span className="ml-1">
					· <FactionTag react={npc.react} />
				</span>
			)}
		</span>
	);
}

function FactionTag({
	react,
	faction,
}: {
	react?: "A" | "H" | "AH";
	faction?: "Alliance" | "Horde";
}) {
	const f =
		faction ??
		(react === "A" ? "Alliance" : react === "H" ? "Horde" : undefined);
	if (react === "AH")
		return <span className="text-emerald-300/90">neutro (A e H)</span>;
	if (!f) return null;
	return (
		<span className={f === "Alliance" ? "text-sky-300" : "text-rose-300"}>
			{f}
		</span>
	);
}

function Chance({ drop }: { drop: WhereDrop }) {
	if (drop.chance == null) return null;
	return (
		<span
			className="text-xs text-gold"
			title={
				drop.chanceSource === "wowhead"
					? "Chance de drop segundo o Wowhead"
					: "Chance de drop segundo o QuestieDB"
			}
		>
			{+drop.chance.toFixed(2)}%
			<span className="text-muted-foreground">
				{" "}
				({drop.chanceSource ?? "?"})
			</span>
		</span>
	);
}

/* ---------- quests ---------- */

function QuestCard({
	id,
	d,
	faction,
	via,
	otherFaction,
	nested,
	fromCatalog,
}: {
	id: number;
	d: WhereDetails;
	faction: FactionFilter;
	via: "name" | null;
	otherFaction: boolean;
	nested?: boolean;
	/** linked from a catalog source (quest name), not from where.quests */
	fromCatalog?: boolean;
}) {
	const q = d.quests[String(id)];
	// other-faction cards start collapsed; a filter change re-derives it
	const [expanded, setOpen] = useState(false);
	const open = !otherFaction || expanded;
	if (!q) return null;
	const variants = chainVariants(q, faction);

	return (
		<Card
			title="Quest"
			via={via}
			nested={nested}
			way={nested ? undefined : "quest"}
			extra={fromCatalog ? <CatalogTag /> : undefined}
		>
			<div className="flex flex-wrap items-baseline gap-x-1.5">
				<WLink href={whereUrl(d.index, "quest", id)} strong>
					{q.name}
				</WLink>
				<QuestMeta q={q} />
			</div>
			{otherFaction && (
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
				>
					Outra facção (filtro {faction})
					<ChevronDown
						className={cn("size-3 transition-transform", open && "rotate-180")}
						aria-hidden
					/>
				</button>
			)}
			{open && (
				<div className="mt-1 space-y-1.5">
					<QuestDetails q={q} d={d} />
					{variants.length > 0 && <ChainView variants={variants} q={q} d={d} />}
					{variants.length === 0 && !q.stub && (
						<p className="text-[11px] text-muted-foreground">
							Não precisa de outra quest antes.
						</p>
					)}
				</div>
			)}
		</Card>
	);
}

function questLevel(q: Quest): string | null {
	if (q.level == null && q.minLevel == null) return null;
	if (q.level == null) return `mín. ${q.minLevel}`;
	return q.minLevel != null && q.minLevel !== q.level
		? `nv ${q.level} (mín. ${q.minLevel})`
		: `nv ${q.level}`;
}

function QuestMeta({ q }: { q: Quest }) {
	const lvl = questLevel(q);
	return (
		<span className="text-xs text-muted-foreground">
			{lvl}
			{q.faction && (
				<>
					{lvl ? " · " : ""}
					<FactionTag faction={q.faction} />
				</>
			)}
			{q.classes?.length ? (
				<span className="text-amber-200/90">
					{" "}
					· {q.classes.map((c) => CLASS_BY_ID.get(c)?.name ?? c).join(", ")}
				</span>
			) : null}
			{q.races?.length ? <> · {q.races.join(", ")}</> : null}
			{q.repeatable && " · repetível"}
		</span>
	);
}

function QuestDetails({ q, d }: { q: Quest; d: WhereDetails }) {
	if (q.stub)
		return (
			<p className="text-[11px] text-muted-foreground">
				Sem detalhes no Questie.
			</p>
		);
	const zone = q.zone != null ? zoneName(d.index, q.zone) : null;
	return (
		<div className="space-y-1 text-xs">
			{(zone || q.category) && (
				<p className="text-muted-foreground">
					{zone ? `Zona: ${zone}` : `Categoria: ${q.category}`}
				</p>
			)}
			<div>
				<span className="text-muted-foreground">Quem inicia: </span>
				<Starter q={q} d={d} withCoords />
			</div>
			{q.objectives && (
				<p className="rounded bg-black/25 px-2 py-1 text-foreground/85">
					<span className="text-muted-foreground">Objetivo: </span>
					{q.objectives}
				</p>
			)}
			{(q.end?.npcs?.length || q.end?.objects?.length) && (
				<div>
					<span className="text-muted-foreground">Entregar a: </span>
					<RefList
						npcs={q.end?.npcs}
						objects={q.end?.objects}
						d={d}
						withCoords
					/>
				</div>
			)}
			<PrereqNotes q={q} d={d} />
		</div>
	);
}

function PrereqNotes({ q, d }: { q: Quest; d: WhereDetails }) {
	const name = (id: number) => d.quests[String(id)]?.name ?? `Quest ${id}`;
	return (
		<>
			{(q.pre?.length ?? 0) > 1 && (
				<p className="text-[11px] text-sky-200/90">
					Requer <b>uma</b> de: {q.pre?.map(name).join(" · ")}
				</p>
			)}
			{(q.preAll?.length ?? 0) > 1 && (
				<p className="text-[11px] text-sky-200/90">
					Requer <b>todas</b>: {q.preAll?.map(name).join(" · ")}
				</p>
			)}
			{(q.exclusive?.length ?? 0) > 0 && (
				<p className="text-[11px] text-amber-300">
					⚠ Exclusiva com: {q.exclusive?.map(name).join(" · ")} (fazer uma
					bloqueia a outra)
				</p>
			)}
		</>
	);
}

/** Who starts the quest: NPC / object / item (first one, compact). */
function Starter({
	q,
	d,
	withCoords,
}: {
	q: Quest;
	d: WhereDetails;
	withCoords?: boolean;
}) {
	const s = q.start;
	if (!s || (!s.npcs?.length && !s.objects?.length && !s.items?.length))
		return <span className="text-muted-foreground">não registrado</span>;
	return (
		<RefList
			npcs={s.npcs}
			objects={s.objects}
			items={s.items}
			d={d}
			withCoords={withCoords}
		/>
	);
}

function RefList({
	npcs,
	objects,
	items,
	d,
	withCoords,
}: {
	npcs?: Array<number>;
	objects?: Array<number>;
	items?: Array<number>;
	d: WhereDetails;
	withCoords?: boolean;
}) {
	const parts: Array<{ k: string; node: ReactNode }> = [];
	for (const id of npcs ?? []) {
		const n = d.npcs.npcs[String(id)];
		if (!n) continue;
		const inst = n.inst ? d.instances[n.inst] : null;
		parts.push({
			k: `n${id}`,
			node: (
				<span>
					<WLink href={whereUrl(d.index, "npc", id)}>{n.name}</WLink>
					{inst ? (
						<span className="text-muted-foreground"> (em {inst.name})</span>
					) : withCoords ? (
						<Coords d={d} zone={n.zone} pts={n.pts} max={1} />
					) : n.zone != null ? (
						<span className="text-muted-foreground">
							{" "}
							· {zoneName(d.index, n.zone)}
							{n.pts?.[0] ? ` ${fmtCoord(n.pts[0][0], n.pts[0][1])}` : ""}
						</span>
					) : null}
				</span>
			),
		});
	}
	for (const id of objects ?? []) {
		const o = d.npcs.objects[String(id)];
		if (!o) continue;
		parts.push({
			k: `o${id}`,
			node: (
				<span>
					<WLink href={whereUrl(d.index, "object", id)}>{o.name}</WLink>
					<span className="text-muted-foreground"> (objeto)</span>
					{withCoords && <Coords d={d} zone={o.zone} pts={o.pts} max={1} />}
				</span>
			),
		});
	}
	for (const id of items ?? []) {
		parts.push({
			k: `i${id}`,
			node: (
				<span>
					<WLink href={whereUrl(d.index, "item", id)}>
						{d.npcs.items[String(id)]?.name ?? `Item ${id}`}
					</WLink>
					<span className="text-muted-foreground"> (item que inicia)</span>
				</span>
			),
		});
	}
	if (!parts.length)
		return <span className="text-muted-foreground">não registrado</span>;
	return (
		<span className="inline">
			{parts.map((p, i) => (
				<span key={p.k}>
					{i > 0 && <span className="text-muted-foreground"> ou </span>}
					{p.node}
				</span>
			))}
		</span>
	);
}

/** Numbered step-by-step of the prerequisite chain (+ the quest itself). */
function ChainView({
	variants,
	q,
	d,
	finalNote = "dá o item",
	defaultOpen,
	wowheadHref,
}: {
	variants: Array<{ label: string | null; steps: Array<number> }>;
	q: Quest;
	d: WhereDetails;
	/** note next to the last step (the quest itself) */
	finalNote?: string;
	/** starts expanded (default: only short chains) */
	defaultOpen?: boolean;
	/** secondary external link (whole chain on Wowhead) */
	wowheadHref?: string;
}) {
	const [vi, setVi] = useState(0);
	const v = variants[Math.min(vi, variants.length - 1)];
	const steps = v?.steps ?? [];
	const [open, setOpen] = useState(defaultOpen ?? steps.length <= 4);
	const listId = useId();
	if (!v) return null;
	const n = steps.length;
	const noun = n > 1 ? "quests antes" : "quest antes";

	return (
		<div className="min-w-0 rounded-md border border-sky-300/25 bg-sky-300/5 p-1.5">
			<div className="flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					aria-controls={listId}
					className={cn(
						"group inline-flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors",
						"border-sky-300/40 bg-sky-400/15 text-sky-100 hover:border-sky-200/70 hover:bg-sky-400/25",
						"focus-visible:ring-2 focus-visible:ring-sky-300/70 focus-visible:outline-none",
					)}
				>
					<ListOrdered className="size-3.5 shrink-0 text-sky-200" aria-hidden />
					<span className="min-w-0 text-left">
						{open ? "Ocultar" : "Ver"} {n > 1 ? "as" : "a"} {n} {noun}
					</span>
					<span
						className="shrink-0 whitespace-nowrap rounded-full bg-sky-300/25 px-1.5 text-[10px] tabular-nums text-sky-50"
						aria-hidden
					>
						{n + 1} passos
					</span>
					<ChevronDown
						className={cn(
							"size-3.5 shrink-0 transition-transform",
							open && "rotate-180",
						)}
						aria-hidden
					/>
				</button>
				{variants.length > 1 && (
					<div
						role="tablist"
						aria-label="Caminho por facção"
						className="inline-flex overflow-hidden rounded border border-white/15 text-[11px]"
					>
						{variants.map((x, i) => (
							<button
								key={x.label ?? i}
								type="button"
								role="tab"
								aria-selected={i === vi}
								onClick={() => setVi(i)}
								className={cn(
									"px-2 py-0.5",
									i === vi
										? x.label === "Horde"
											? "bg-rose-400/20 text-rose-200"
											: "bg-sky-400/20 text-sky-200"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								Caminho {x.label}
							</button>
						))}
					</div>
				)}
				{wowheadHref && (
					<a
						href={wowheadHref}
						target="_blank"
						rel="noreferrer"
						className="ml-auto inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-foreground"
					>
						cadeia no Wowhead
						<ExternalLink className="size-2.5" aria-hidden />
					</a>
				)}
			</div>
			{variants.length === 1 && v.label && (
				<p className="mt-0.5 text-[11px] text-muted-foreground">
					Caminho {v.label} (facção)
				</p>
			)}
			{open && (
				<ol id={listId} className="mt-1.5 space-y-1.5 px-0.5">
					{steps.map((id, i) => (
						<ChainStep key={id} n={i + 1} id={id} d={d} />
					))}
					<li className="flex gap-2 text-xs">
						<StepNum n={n + 1} final />
						<span className="sr-only">Passo {n + 1}: </span>
						<span className="min-w-0 pt-px">
							<span className="font-semibold text-gold">{q.name}</span>
							<span className="text-muted-foreground"> · {finalNote}</span>
						</span>
					</li>
				</ol>
			)}
		</div>
	);
}

function StepNum({ n, final }: { n: number; final?: boolean }) {
	return (
		<span
			className={cn(
				"inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold tabular-nums",
				final
					? "border-gold/60 bg-gold/15 text-gold"
					: "border-sky-300/40 text-sky-200",
			)}
			aria-hidden
		>
			{n}
		</span>
	);
}

function ChainStep({ n, id, d }: { n: number; id: number; d: WhereDetails }) {
	const q = d.quests[String(id)];
	return (
		<li className="flex gap-2 text-xs">
			<StepNum n={n} />
			<span className="sr-only">Passo {n}: </span>
			<div className="min-w-0 space-y-0.5 pt-px">
				<div className="flex flex-wrap items-baseline gap-x-1.5">
					<WLink href={whereUrl(d.index, "quest", id)}>
						{q?.name ?? `Quest ${id}`}
					</WLink>
					{q && <QuestMeta q={q} />}
				</div>
				{q && !q.stub && (
					<div className="text-[11px]">
						<span className="text-muted-foreground">Inicia: </span>
						<Starter q={q} d={d} withCoords />
					</div>
				)}
				{q && <PrereqNotes q={q} d={d} />}
			</div>
		</li>
	);
}

/* ---------- coordinates ---------- */

function Coords({
	d,
	zone,
	pts,
	max = 3,
}: {
	d: WhereDetails;
	zone?: number;
	pts?: Array<[number, number]>;
	max?: number;
}) {
	const z = zoneName(d.index, zone);
	if (!pts?.length)
		return z ? (
			<span className="block text-xs text-muted-foreground">
				{z} <span className="italic">(sem coordenada)</span>
			</span>
		) : null;
	return (
		<span className="block space-y-0.5 text-xs">
			{pts.slice(0, max).map(([x, y]) => (
				<CoordLine key={`${x}:${y}`} zone={z} x={x} y={y} />
			))}
		</span>
	);
}

function CoordLine({ zone, x, y }: { zone: string; x: number; y: number }) {
	return (
		<span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
			<MapPin className="size-3 shrink-0 text-gold/70" aria-hidden />
			<span className="text-foreground/90">{zone}</span>
			<span className="font-mono tabular-nums">{fmtCoord(x, y)}</span>
			<CopyWay cmd={wayCommand(zone, x, y)} />
		</span>
	);
}

/** Clipboard API, falling back to execCommand (blocked API in iframes/insecure origins). */
async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.setAttribute("readonly", "");
		ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
		// inside the dialog so the focus trap does not swallow the selection
		const host =
			document.activeElement?.closest("[role=dialog]") ?? document.body;
		host.appendChild(ta);
		ta.select();
		let ok = false;
		try {
			ok = document.execCommand("copy");
		} catch {
			ok = false;
		}
		ta.remove();
		return ok;
	}
}

function CopyWay({ cmd }: { cmd: string }) {
	const [done, setDone] = useState(false);
	return (
		<button
			type="button"
			onClick={async () => {
				if (await copyText(cmd)) {
					setDone(true);
					window.setTimeout(() => setDone(false), 1500);
				}
			}}
			title={`Copiar ${cmd} (TomTom)`}
			aria-label={`Copiar comando ${cmd}`}
			className="inline-flex items-center gap-0.5 rounded border border-white/10 px-1 py-px text-[10px] text-muted-foreground hover:border-gold/40 hover:text-gold"
		>
			{done ? (
				<Check className="size-3 text-emerald-400" aria-hidden />
			) : (
				<Copy className="size-3" aria-hidden />
			)}
			{done ? "copiado" : "/way"}
		</button>
	);
}

/* ---------- small building blocks ---------- */

function Card({
	title,
	via,
	nested,
	way,
	extra,
	children,
}: {
	title: string;
	via: "name" | null;
	nested?: boolean;
	/** top-level "way to obtain" kind: target of the header chips */
	way?: WayKind;
	extra?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section
			data-way={way}
			className={cn(
				way && "scroll-mt-2",
				"min-w-0 rounded-md border p-2",
				nested ? "border-white/10 bg-black/10" : "border-border/60 bg-black/20",
			)}
		>
			<h4 className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gold/90 uppercase">
				{title}
				{via === "name" && <Inferred />}
				{extra}
			</h4>
			{children}
		</section>
	);
}

function Inferred({
	label = "inferido pelo nome",
	title = "Ligação inferida pelo nome (o Questie não liga este item diretamente): confiança menor",
}: {
	label?: string;
	title?: string;
}) {
	return (
		<span
			className="rounded border border-white/15 px-1 text-[9px] font-normal tracking-normal text-muted-foreground normal-case italic"
			title={title}
		>
			{label}
		</span>
	);
}

function WLink({
	href,
	strong,
	children,
}: {
	href: string;
	strong?: boolean;
	children: ReactNode;
}) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			className={cn(
				"break-words underline-offset-2 hover:underline",
				strong ? "font-semibold text-foreground" : "text-foreground/95",
			)}
		>
			{children}
		</a>
	);
}

function Expander({
	label,
	defaultOpen = false,
	className,
	children,
}: {
	label: string;
	defaultOpen?: boolean;
	className?: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<div className={className}>
			<button
				type="button"
				onClick={() => setOpen((o) => !o)}
				aria-expanded={open}
				className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
			>
				{label}
				<ChevronDown
					className={cn("size-3.5 transition-transform", open && "rotate-180")}
					aria-hidden
				/>
			</button>
			{open && <div className="mt-1 space-y-2">{children}</div>}
		</div>
	);
}

function ListMore<T>({
	items,
	initial,
	total,
	render,
}: {
	items: Array<T>;
	initial: number;
	/** real total when the data file kept only a sample */
	total?: number;
	render: (x: T) => ReactNode;
}) {
	const [all, setAll] = useState(false);
	const shown = all ? items : items.slice(0, initial);
	const hidden = items.length - shown.length;
	const beyond = total && total > items.length ? total - items.length : 0;
	return (
		<div className="space-y-1.5">
			{shown.map(render)}
			{hidden > 0 && (
				<button
					type="button"
					onClick={() => setAll(true)}
					className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
				>
					Mostrar mais {hidden}
				</button>
			)}
			{beyond > 0 && (all || hidden === 0) && (
				<p className="text-[11px] text-muted-foreground">
					+{beyond} outros não listados
				</p>
			)}
		</div>
	);
}

function Attribution({ d }: { d: WhereDetails }) {
	const q = d.index.source.questiedb;
	const ver = q?.commit
		? `${q.commit.slice(0, 7)}${q.date ? ` (${q.date.slice(0, 10)})` : ""}`
		: null;
	return (
		<p className="text-[10px] text-muted-foreground/80">
			Dados de localização:{" "}
			<a
				href={q?.repo ?? "https://github.com/Questie/QuestieDB"}
				target="_blank"
				rel="noreferrer"
				className="underline underline-offset-2"
			>
				Questie/QuestieDB
			</a>{" "}
			(GPL-3.0){ver ? ` · QuestieDB ${q?.flavor ?? ""} ${ver}` : ""}. Nomes em
			inglês, como no jogo.
		</p>
	);
}
