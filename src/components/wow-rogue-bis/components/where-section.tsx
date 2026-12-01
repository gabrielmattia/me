import { ChevronDown, ExternalLink, Loader2, RotateCw } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { sourceUrl } from "@/components/wow-rogue-bis/data/catalog";
import { GUIDES } from "@/components/wow-rogue-bis/data/meta";
import type { Item, ItemSource } from "@/components/wow-rogue-bis/data/types";
import {
	getWhere,
	useWhereDetails,
	whereSummary,
} from "@/components/wow-rogue-bis/data/where";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { ConfidenceBadge, describeSource, SourceBadge } from "./item-bits";

/** The detailed view is its own chunk: only items with where data ever load it. */
const importView = () => import("./where-details");
const WhereDetailsView = lazy(importView);

/* ---------- entry point ---------- */

/**
 * "Onde pegar" of the item detail dialog. Items with an entry in where/<slot>.json
 * get the detailed view (bosses, instances, quest chains, vendors, coordinates);
 * the others keep the catalog source list exactly as before.
 */
export function WhereSection({ item }: { item: Item }) {
	const { filters } = useApp();
	const w = getWhere(item);
	const st = useWhereDetails(!!w);
	// fetch the view chunk in parallel with the data files
	useEffect(() => {
		if (w) void importView();
	}, [w]);

	if (!w) return <CatalogSources sources={item.sources} />;

	return (
		<div className="space-y-2">
			{st.data ? (
				<Suspense fallback={<Loading w={w} />}>
					<WhereDetailsView
						item={item}
						w={w}
						d={st.data}
						faction={filters.faction}
					/>
				</Suspense>
			) : st.error ? (
				<div className="rounded-md border border-rose-400/40 bg-rose-400/10 p-2 text-xs text-rose-200">
					<p>Não foi possível carregar os detalhes de localização.</p>
					<button
						type="button"
						onClick={st.retry}
						className="mt-1 inline-flex items-center gap-1 text-rose-100 underline underline-offset-2"
					>
						<RotateCw className="size-3" aria-hidden /> Tentar de novo
					</button>
				</div>
			) : (
				<Loading w={w} />
			)}

			<details className="group text-xs" open={!!st.error || undefined}>
				<summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
					Fontes do catálogo ({item.sources.length})
					<ChevronDown
						className="size-3.5 transition-transform group-open:rotate-180"
						aria-hidden
					/>
				</summary>
				<div className="mt-1 space-y-2">
					<CatalogSources sources={item.sources} />
				</div>
			</details>
		</div>
	);
}

function Loading({ w }: { w: NonNullable<ReturnType<typeof getWhere>> }) {
	return (
		<p
			className="flex items-center gap-2 rounded-md border border-border/60 bg-black/20 p-2 text-xs text-muted-foreground"
			aria-live="polite"
		>
			<Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
			Carregando localização… {whereSummary(w, null) ?? ""}
		</p>
	);
}

/** The catalog source cards (previous "Onde pegar" behaviour). */
export function CatalogSources({ sources }: { sources: Array<ItemSource> }) {
	return (
		<>
			{sources.length === 0 && (
				<p className="text-sm text-muted-foreground">Sem origem registrada.</p>
			)}
			{sources.map((s, i) => (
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
						<p className="mt-1 text-xs text-muted-foreground">{s.howTo}</p>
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
		</>
	);
}
