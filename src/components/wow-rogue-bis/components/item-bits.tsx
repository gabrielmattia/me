import {
	CheckCircle2,
	CircleAlert,
	CircleHelp,
	Crosshair,
	ExternalLink,
} from "lucide-react";
import {
	isUnconfirmed,
	UNCONFIRMED_TEXT,
	wowheadItemUrl,
} from "@/components/wow-rogue-bis/data/catalog";
import {
	FALLBACK_ICON,
	ICON_URL,
	QUALITY_COLOR,
	SOURCE_META,
	SOURCE_TYPES,
} from "@/components/wow-rogue-bis/data/meta";
import type { Item, ItemSource } from "@/components/wow-rogue-bis/data/types";
import { cn } from "@/components/wow-rogue-bis/lib/utils";

export function ItemIcon({
	item,
	size = 36,
	className,
}: {
	item: Item;
	size?: number;
	className?: string;
}) {
	return (
		<img
			src={ICON_URL(item.icon)}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			onError={(e) => {
				if (e.currentTarget.src !== FALLBACK_ICON)
					e.currentTarget.src = FALLBACK_ICON;
			}}
			className={cn("item-icon shrink-0 rounded-md bg-black", className)}
			style={{
				color: QUALITY_COLOR[item.quality] ?? "#fff",
				width: size,
				height: size,
			}}
		/>
	);
}

export function ItemName({
	item,
	className,
}: {
	item: Item;
	className?: string;
}) {
	return (
		<span
			className={cn("font-semibold leading-tight", className)}
			style={{ color: QUALITY_COLOR[item.quality] ?? "#fff" }}
		>
			{item.name}
		</span>
	);
}

export function SourceBadge({
	source,
	compact,
}: {
	source: ItemSource;
	compact?: boolean;
}) {
	const meta =
		SOURCE_META[source.type] ?? SOURCE_TYPES.find((s) => s.key === "unknown")!;
	return (
		<span
			className={cn(
				"inline-flex max-w-full items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[11px] font-medium",
				meta.color,
			)}
			title={describeSource(source)}
		>
			{meta.label}
			{!compact && source.faction && (
				<span className="opacity-70">
					· {source.faction === "Alliance" ? "A" : "H"}
				</span>
			)}
		</span>
	);
}

export function describeSource(s: ItemSource) {
	const parts = [s.detail, s.zone].filter(Boolean);
	const base = parts.length ? parts.join(" — ") : "Origem não detalhada";
	return s.faction ? `${base} (${s.faction})` : base;
}

export function ConfidenceBadge({
	level,
	className,
}: {
	level: "high" | "medium" | "low";
	className?: string;
}) {
	if (level === "high")
		return (
			<span
				className={cn(
					"inline-flex items-center gap-1 text-[11px] text-emerald-400",
					className,
				)}
				title="Origem do guia confirmada no Wowhead Forever"
			>
				<CheckCircle2 className="size-3" /> verificado
			</span>
		);
	if (level === "medium")
		return (
			<span
				className={cn(
					"inline-flex items-center gap-1 text-[11px] text-amber-300",
					className,
				)}
				title="Origem vem de guia, mas não foi possível cruzar com o Wowhead"
			>
				<CircleAlert className="size-3" /> só guia
			</span>
		);
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1 text-[11px] text-rose-300",
				className,
			)}
			title="Item descoberto via busca no Wowhead; origem não verificada"
		>
			<CircleAlert className="size-3" /> não verificado
		</span>
	);
}

export function StatusMarks({
	obtained,
	hunt,
}: {
	obtained: boolean;
	hunt: boolean;
}) {
	return (
		<>
			{obtained && (
				<CheckCircle2
					className="size-4 shrink-0 text-emerald-400"
					aria-label="Obtido"
				/>
			)}
			{hunt && !obtained && (
				<Crosshair
					className="size-4 shrink-0 text-amber-300"
					aria-label="Na lista de hunts"
				/>
			)}
		</>
	);
}

export function ScoreBar({ score }: { score: number }) {
	return (
		<div className="flex items-center gap-2">
			<div className="h-1.5 w-full overflow-hidden rounded-full bg-black/50">
				<div
					className="score-bar h-full rounded-full"
					style={{ width: `${Math.min(100, score)}%` }}
				/>
			</div>
			<span className="w-8 text-right font-mono text-xs tabular-nums text-gold">
				{score}
			</span>
		</div>
	);
}

/** Marks an item of the curated BiS preset (WoWSims). */
export function BisBadge({
	className,
	short,
	mark,
}: {
	className?: string;
	short?: boolean;
	/** texts of the shown set (defaults to the BiS WoWSims wording) */
	mark?: { short: string; long: string; title: string } | null;
}) {
	return (
		<span
			className={cn(
				"inline-flex shrink-0 items-center rounded border border-gold/50 bg-gold/15 px-1 py-px text-[9px] leading-none font-bold tracking-wide text-gold uppercase",
				className,
			)}
			title={mark?.title ?? "Item do set BiS do WoWSims Forever (Phase 1)"}
		>
			{short ? (mark?.short ?? "BiS") : (mark?.long ?? "BiS (WoWSims)")}
		</span>
	);
}

/**
 * "Não confirmado" mark (Wowhead "Unconfirmed in Forever"). Renders nothing for
 * confirmed/uncovered items. `icon` = tiny mark for the armory slot; default =
 * short pill. Both are safe inside buttons (native title tooltip, no link);
 * the link lives in UnconfirmedNotice (detail dialog / lookup).
 */
export function UnconfirmedBadge({
	id,
	icon,
	className,
}: {
	id: number;
	icon?: boolean;
	className?: string;
}) {
	if (!isUnconfirmed(id)) return null;
	if (icon)
		return (
			<span
				className={cn(
					"inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-black text-orange-300",
					className,
				)}
				title={`Não confirmado — ${UNCONFIRMED_TEXT}`}
				role="img"
				aria-label="Não confirmado no WoW Forever"
			>
				<CircleHelp className="size-3.5" aria-hidden />
			</span>
		);
	return (
		<span
			className={cn(
				"inline-flex shrink-0 items-center gap-0.5 rounded border border-orange-400/50 bg-orange-400/10 px-1 py-px text-[9px] leading-none font-semibold tracking-wide whitespace-nowrap text-orange-300 uppercase",
				className,
			)}
			title={UNCONFIRMED_TEXT}
		>
			<CircleHelp className="size-2.5" aria-hidden />
			Não confirmado
		</span>
	);
}

/** Full "não confirmado" warning with the Wowhead link (outside buttons only). */
export function UnconfirmedNotice({
	id,
	className,
}: {
	id: number;
	className?: string;
}) {
	if (!isUnconfirmed(id)) return null;
	return (
		<div
			className={cn(
				"flex items-start gap-2 rounded-md border border-orange-400/40 bg-orange-400/10 px-2.5 py-2 text-xs text-orange-200",
				className,
			)}
			role="note"
		>
			<CircleHelp
				className="mt-px size-4 shrink-0 text-orange-300"
				aria-hidden
			/>
			<p className="min-w-0">
				<span className="font-semibold text-orange-300">Não confirmado.</span>{" "}
				{UNCONFIRMED_TEXT}{" "}
				<a
					href={wowheadItemUrl(id)}
					target="_blank"
					rel="noreferrer"
					className="inline-flex items-center gap-0.5 whitespace-nowrap text-orange-300 underline underline-offset-2 hover:text-orange-200"
				>
					Ver no Wowhead <ExternalLink className="size-3" aria-hidden />
				</a>
			</p>
		</div>
	);
}
