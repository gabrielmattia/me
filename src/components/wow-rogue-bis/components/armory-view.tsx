import {
	CheckCircle2,
	ChevronRight,
	Crosshair,
	Eraser,
	Lightbulb,
	Lock,
	TriangleAlert,
	Wand2,
} from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { Input } from "@/components/wow-rogue-bis/components/ui/input";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/wow-rogue-bis/components/ui/sheet";
import {
	ARMOR_LABEL,
	dualWieldLevel,
	preferredArmor,
	rangedLabel,
	STAT_SHORT,
	WEAPON_LABEL,
	weaponRules,
} from "@/components/wow-rogue-bis/data/classes";
import {
	QUALITY_COLOR,
	SOURCE_META,
	SOURCE_TYPES,
} from "@/components/wow-rogue-bis/data/meta";
import type {
	ClassDef,
	ItemSource,
	PositionId,
	Role,
	SpecDef,
} from "@/components/wow-rogue-bis/data/types";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import type { LoadoutEntry } from "@/components/wow-rogue-bis/lib/loadout";
import { sumLoadout } from "@/components/wow-rogue-bis/lib/loadout";
import { unusableReason } from "@/components/wow-rogue-bis/lib/presets";
import type { RankedItem } from "@/components/wow-rogue-bis/lib/scoring";
import { cn } from "@/components/wow-rogue-bis/lib/utils";
import { ConfidenceWeightsBadge } from "./class-picker";
import type { WeaponKind } from "./hero-silhouette";
import { HeroSilhouette } from "./hero-silhouette";
import { BisBadge, ItemIcon, UnconfirmedBadge } from "./item-bits";
import { ItemTooltip } from "./item-tooltip";
import { SetBar } from "./set-bar";
import { SlotCard } from "./slot-card";

type EntryVariant = "left" | "right" | "center";

function shortSource(s: ItemSource | undefined) {
	if (!s)
		return {
			label: "Desconhecida",
			where: null as string | null,
			color: "text-zinc-400",
		};
	const meta =
		SOURCE_META[s.type] ?? SOURCE_TYPES.find((t) => t.key === "unknown")!;
	return {
		label: meta.label,
		where: s.detail ?? s.zone,
		color: meta.color.split(" ")[0] ?? "",
	};
}

function SlotEntry({
	entry,
	variant,
	weapon,
	onOpen,
}: {
	entry: LoadoutEntry;
	variant: EntryVariant;
	/** weapon row: tooltip opens upwards */
	weapon?: boolean;
	onOpen: () => void;
}) {
	const { obtained, hunts, mark } = useApp();
	const pick = entry.pick;
	const pr = entry.preset;
	const suggestion = pr?.kind === "empty" ? pr.suggestion : null;
	const item = pick?.item ?? null;
	const isObt = item ? obtained.includes(item.id) : false;
	const isHunt = item ? hunts.includes(item.id) : false;
	const src = shortSource(pick?.sources[0]);
	const qColor = item ? (QUALITY_COLOR[item.quality] ?? "#fff") : undefined;
	const blocked = !!entry.blockedBy2H;
	const isBis = pr?.kind === "bis" || (!pr && !!pick?.bis);

	return (
		<ItemTooltip
			item={item ?? suggestion?.item ?? null}
			score={pick?.score ?? suggestion?.score}
			sources={pick?.sources ?? suggestion?.sources}
			side={
				weapon || variant === "center"
					? "top"
					: variant === "left"
						? "right"
						: "left"
			}
			align={weapon ? "center" : "start"}
		>
			<button
				type="button"
				onClick={onOpen}
				aria-label={
					item
						? `${entry.label}: ${item.name}`
						: blocked
							? `${entry.label}: bloqueado pela arma de duas mãos`
							: `${entry.label}: vazio${suggestion ? `, sugestão ${suggestion.item.name}` : ""}`
				}
				className={cn(
					"group flex w-full min-w-0 items-center gap-3 rounded-md p-1.5 text-left transition-colors hover:bg-white/[0.05] focus-visible:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold/50",
					variant === "right" && "lg:flex-row-reverse lg:text-right",
					variant === "center" && "lg:flex-col lg:gap-1.5 lg:text-center",
				)}
			>
				<span className="relative shrink-0">
					{item ? (
						<ItemIcon
							item={item}
							size={44}
							className="rounded-[5px] transition-transform group-hover:scale-[1.04]"
						/>
					) : blocked ? (
						<span className="flex size-11 items-center justify-center rounded-[5px] border border-gold-dim/30 bg-black/60 text-gold-dim/70">
							<Lock className="size-4" />
						</span>
					) : suggestion ? (
						<span className="relative block size-11 overflow-hidden rounded-[5px] border border-dashed border-gold-dim/50">
							<ItemIcon
								item={suggestion.item}
								size={44}
								className="opacity-35 grayscale"
							/>
						</span>
					) : (
						<span className="block size-11 rounded-[5px] border border-dashed border-gold-dim/40 bg-black/40" />
					)}
					{isObt && (
						<CheckCircle2
							className="absolute -right-1.5 -bottom-1.5 size-4 rounded-full bg-black text-emerald-400"
							aria-label="Obtido"
						/>
					)}
					{isHunt && !isObt && (
						<Crosshair
							className="absolute -right-1.5 -bottom-1.5 size-4 rounded-full bg-black text-amber-300"
							aria-label="Na lista de hunts"
						/>
					)}
					{isBis && (
						<BisBadge
							short
							mark={mark}
							className="absolute -top-1.5 -left-1.5 bg-black/90"
						/>
					)}
					{pick && item && (
						<UnconfirmedBadge
							id={item.id}
							icon
							className="absolute -top-1.5 -right-1.5"
						/>
					)}
				</span>
				<span
					className={cn(
						"min-w-0 flex-1",
						variant === "center" && "lg:w-full lg:flex-none",
					)}
				>
					{pick && item ? (
						<>
							<span
								className="block truncate text-[13px] leading-tight font-semibold"
								style={{ color: qColor }}
							>
								{item.name}
							</span>
							<span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
								<span className={src.color}>{src.label}</span>
								{src.where ? `: ${src.where}` : ""}
							</span>
							{pr?.kind === "fallback" && (
								<span
									className="block truncate text-[10px] text-sky-300/90"
									title={pr.note ?? pr.reason}
								>
									calculado · {pr.reason}
								</span>
							)}
							{pr?.enchant && (
								<span
									className="flex items-center gap-1 truncate text-[10px] text-emerald-300/90 lg:inline-flex"
									title={`Encantamento: ${pr.enchant} (informativo, não pontuado)`}
								>
									<Wand2 className="size-3 shrink-0" aria-hidden />
									<span className="truncate">{pr.enchant}</span>
								</span>
							)}
							{pick.unusable && (
								<span
									className="flex items-center gap-1 truncate text-[10px] text-amber-300 lg:inline-flex"
									title={pick.unusable}
								>
									<TriangleAlert className="size-3 shrink-0" aria-hidden />
									<span className="truncate">{pick.unusable}</span>
								</span>
							)}
							{pr?.warning && pr.kind === "bis" && (
								<span
									className="flex items-center gap-1 truncate text-[10px] text-amber-300/90 lg:inline-flex"
									title={pr.note}
								>
									<TriangleAlert className="size-3 shrink-0" aria-hidden />
									<span className="truncate">aviso no WoWSims</span>
								</span>
							)}
							{pick.filterIssues?.map((t) => (
								<span
									key={t}
									className="flex items-center gap-1 truncate text-[10px] text-amber-300 lg:inline-flex"
									title={`Item do set mantido no slot, mas escondido pelo filtro: ${t}`}
								>
									<TriangleAlert className="size-3 shrink-0" aria-hidden />
									<span className="truncate">{t}</span>
								</span>
							))}
							{pick.outOfFilter && !pick.filterIssues && (
								<span className="block truncate text-[10px] text-muted-foreground">
									fora dos filtros atuais
								</span>
							)}
							{pick.lowerArmor && (
								<span className="block truncate text-[10px] text-amber-300/90">
									armadura inferior (sem opção melhor)
								</span>
							)}
							<span className="block text-[10px] text-muted-foreground/80 tabular-nums">
								{entry.label} · iLvl {item.ilvl ?? "?"} ·{" "}
								<span className="text-gold">{pick.score}</span>
							</span>
						</>
					) : (
						<>
							<span className="block text-[13px] text-muted-foreground">
								{entry.label}
							</span>
							<span className="block text-[11px] text-muted-foreground/70">
								{blocked
									? "Bloqueado: arma de duas mãos"
									: pr?.kind === "empty"
										? `Vazio no set${pr.reason && pr.reason !== "vazio no set" ? ` (${pr.reason})` : ""}`
										: "Nenhum item com esses filtros"}
							</span>
							{suggestion && (
								<span className="block truncate text-[10px] text-sky-300/90">
									sugestão: {suggestion.item.name} · {suggestion.score}
								</span>
							)}
						</>
					)}
				</span>
			</button>
		</ItemTooltip>
	);
}

function weaponKindFor(
	spec: SpecDef,
	loadout: Array<LoadoutEntry>,
): WeaponKind {
	const mh = loadout.find((e) => e.id === "mainHand")?.pick?.item;
	const oh = loadout.find((e) => e.id === "offHand")?.pick?.item;
	if (spec.role === "ranged") return "bow";
	if (oh?.slot === "shield") return "swordShield";
	if (
		mh?.weaponType === "staff" ||
		spec.role === "caster" ||
		spec.role === "healer"
	)
		return "staff";
	if (mh && (mh.slot === "two-hand" || mh.twoHanded)) return "greatsword";
	if (oh?.weaponType && oh.weaponType !== "shield") return "daggers";
	return spec.role === "tank" ? "swordShield" : "greatsword";
}

/** Slot sheet body while a user set is shown: equip, clear, enchant. */
function UserSlotEditor({ entry }: { entry: LoadoutEntry }) {
	const { active, equipInSet, setEnchant, cls, filters } = useApp();
	const [notices, setNotices] = useState<Array<string>>([]);
	const enchantId = useId();
	if (active.kind !== "user") return null;
	const pos = entry.id as PositionId;
	const pick = entry.pick;
	const suggestion =
		entry.preset?.kind === "empty" ? entry.preset.suggestion : null;
	const enchant = active.set.enchants?.[pos] ?? "";

	const equip = (r: RankedItem) => {
		const warn = unusableReason(r.item, entry.slot, cls, filters.level);
		const n = equipInSet(pos, r.item);
		setNotices([
			`${r.item.name} agora está em ${entry.label}.`,
			...(warn ? [`Atenção: ${warn}.`] : []),
			...n,
		]);
	};

	return (
		<div className="space-y-3">
			<div className="space-y-2 rounded-md border border-white/[0.06] bg-black/25 p-2.5">
				<div className="flex flex-wrap items-center gap-1.5">
					<Button
						size="sm"
						variant="outline"
						disabled={!pick}
						onClick={() => {
							equipInSet(pos, null);
							setNotices([`${entry.label} limpo no set.`]);
						}}
					>
						<Eraser /> Limpar slot
					</Button>
					{!pick && suggestion && (
						<Button
							size="sm"
							variant="secondary"
							onClick={() => equip(suggestion)}
						>
							<Lightbulb /> Usar sugestão
						</Button>
					)}
				</div>
				<div className="space-y-1">
					<label
						htmlFor={enchantId}
						className="text-[11px] text-muted-foreground"
					>
						Encantamento (texto livre, não entra no score)
					</label>
					<Input
						id={enchantId}
						defaultValue={enchant}
						maxLength={60}
						placeholder="ex.: Crusader, +8 Agility"
						className="h-8"
						onBlur={(e) => {
							const v = e.target.value.trim();
							if (v !== enchant) setEnchant(pos, v);
						}}
						onKeyDown={(e) => {
							if (e.key === "Enter") e.currentTarget.blur();
						}}
					/>
				</div>
				{notices.length > 0 && (
					<ul
						aria-live="polite"
						className="space-y-0.5 text-[11px] text-emerald-300"
					>
						{notices.map((n) => (
							<li
								key={n}
								className={
									n.startsWith("Atenção") ? "text-amber-300" : undefined
								}
							>
								{n}
							</li>
						))}
					</ul>
				)}
			</div>
			<SlotCard
				bare
				slot={entry.slot}
				label={entry.label}
				ranked={entry.ranked}
				topN={10}
				highlightId={pick?.item.id ?? suggestion?.item.id}
				tooltipSide="left"
				onEquip={equip}
				equippedId={pick?.item.id ?? null}
			/>
		</div>
	);
}

export function ArmoryView({ loadout }: { loadout: Array<LoadoutEntry> }) {
	const { cls, spec, active } = useApp();
	const [openId, setOpenId] = useState<string | null>(null);
	const open = loadout.find((e) => e.id === openId) ?? null;
	const left = loadout.filter((e) => e.side === "left");
	const right = loadout.filter((e) => e.side === "right");
	const bottom = loadout.filter((e) => e.side === "bottom");
	const bottomVariant: Array<EntryVariant> = ["right", "center", "left"];

	return (
		<div className="space-y-4">
			<SetBar />
			<section className="armory-stage relative overflow-hidden rounded-xl p-3 sm:p-4 lg:p-6">
				<div className="grid gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_minmax(200px,260px)_minmax(0,1fr)]">
					<div className="order-2 flex min-w-0 flex-col gap-1 lg:order-1 lg:justify-around">
						{left.map((e) => (
							<SlotEntry
								key={e.id}
								entry={e}
								variant="left"
								onOpen={() => setOpenId(e.id)}
							/>
						))}
					</div>
					<div className="pointer-events-none order-1 flex h-56 items-center justify-center sm:h-72 lg:order-2 lg:h-[30rem]">
						<HeroSilhouette
							color={cls.color}
							weaponKind={weaponKindFor(spec, loadout)}
							label={`Silhueta de ${cls.name} ${spec.name}`}
						/>
					</div>
					<div className="order-3 flex min-w-0 flex-col gap-1 lg:justify-between">
						{right.map((e) => (
							<SlotEntry
								key={e.id}
								entry={e}
								variant="right"
								onOpen={() => setOpenId(e.id)}
							/>
						))}
					</div>
				</div>
				<div className="mx-auto mt-1 grid max-w-3xl gap-1 lg:mt-3 lg:grid-cols-3 lg:gap-4">
					{bottom.map((e, i) => (
						<SlotEntry
							key={e.id}
							entry={e}
							variant={bottomVariant[i] ?? "center"}
							weapon
							onOpen={() => setOpenId(e.id)}
						/>
					))}
				</div>
			</section>

			<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
				<StatsPanel loadout={loadout} />
				<SpecPanel loadout={loadout} />
			</div>

			<Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
				<SheetContent
					side="right"
					className="armory-sheet w-[92vw] overflow-y-auto p-4 sm:max-w-md"
				>
					{open && (
						<>
							<SheetHeader className="p-0">
								<SheetTitle className="font-display text-gold">
									{open.label}
								</SheetTitle>
								<SheetDescription>
									{open.preset?.kind === "bis" && (
										<span className="mb-1 block text-gold">
											Slot do set {active.label}.
											{open.preset.enchant
												? ` Encantamento: ${open.preset.enchant}.`
												: ""}
											{open.preset.note ? ` ${open.preset.note}` : ""}
										</span>
									)}
									{open.preset?.kind === "empty" && (
										<span className="mb-1 block text-sky-300">
											Slot vazio no set {active.label}
											{open.preset.suggestion
												? `: sugestão do calculado é ${open.preset.suggestion.item.name}.`
												: "."}
										</span>
									)}
									{open.preset?.kind === "fallback" && (
										<span className="mb-1 block text-sky-300">
											Preset sem item utilizável ({open.preset.reason}): usando
											o melhor calculado.
											{open.preset.enchant
												? ` Encantamento do preset: ${open.preset.enchant}.`
												: ""}
										</span>
									)}
									{open.blockedBy2H
										? "A main hand do set é de duas mãos. Opções caso use uma arma de uma mão:"
										: "Alternativas ranqueadas pelos seus pesos. Clique para ver detalhes e origem."}
								</SheetDescription>
							</SheetHeader>
							{active.kind === "user" ? (
								<UserSlotEditor key={open.id} entry={open} />
							) : (
								<SlotCard
									bare
									slot={open.slot}
									label={open.label}
									ranked={open.ranked}
									topN={10}
									highlightId={open.pick?.item.id}
									tooltipSide="left"
								/>
							)}
						</>
					)}
				</SheetContent>
			</Sheet>
		</div>
	);
}

/* ---------- stats ---------- */

interface StatRow {
	label: string;
	value: number;
	suffix?: string;
	decimals?: number;
	/** hide when zero */
	optional?: boolean;
	hint?: string;
	/** cap to show next to the value (same unit) */
	cap?: number;
}

function fmt(r: StatRow) {
	const d = Number.isInteger(r.value) ? 0 : (r.decimals ?? 0);
	return `${r.value.toFixed(d)}${r.suffix ?? ""}`;
}

function StatGroup({ title, rows }: { title: string; rows: Array<StatRow> }) {
	const shown = rows.filter((r) => !r.optional || r.value);
	if (!shown.length) return null;
	return (
		<div>
			<h4 className="mb-1 font-display text-xs tracking-wider text-gold uppercase">
				{title}
			</h4>
			<dl className="divide-y divide-white/[0.04] rounded-md border border-white/[0.05] bg-black/25">
				{shown.map((r) => {
					const over = r.cap != null && r.value > r.cap + 1e-9;
					return (
						<div
							key={r.label}
							className="flex items-center justify-between gap-3 px-2.5 py-1 text-[13px]"
							title={r.hint}
						>
							<dt className="text-foreground/80">{r.label}</dt>
							<dd
								className={cn(
									"font-semibold tabular-nums",
									over
										? "text-amber-300"
										: r.value
											? "text-emerald-300"
											: "text-muted-foreground/60",
								)}
							>
								{fmt(r)}
								{r.cap != null && (
									<span className="ml-1 text-[11px] font-normal text-muted-foreground">
										/ {+r.cap.toFixed(1)}
										{r.suffix ?? ""}
									</span>
								)}
							</dd>
						</div>
					);
				})}
			</dl>
		</div>
	);
}

/** Amount gear must provide to reach the cap (cap minus talents/base). */
function gearCap(
	spec: SpecDef,
	key: string,
	level: number,
): number | undefined {
	const c = spec.caps[key];
	if (!c) return undefined;
	const base = key === "defense" ? level * 5 : (c.fromTalents ?? 0);
	return Math.max(0, c.cap - base);
}

const SKILL_ROWS: Array<[string, string]> = [
	["skill_dagger", "Daggers skill"],
	["skill_sword", "Swords skill"],
	["skill_sword2h", "2H Swords skill"],
	["skill_mace", "Maces skill"],
	["skill_mace2h", "2H Maces skill"],
	["skill_axe", "Axes skill"],
	["skill_axe2h", "2H Axes skill"],
	["skill_fist", "Fist Weapons skill"],
	["skill_polearm", "Polearms skill"],
	["skill_staff", "Staves skill"],
	["skill_ranged", "Ranged skill"],
	["skill_feral", "Feral skill"],
];

function roleGroups(
	role: Role,
	spec: SpecDef,
	level: number,
	s: (k: string) => number,
	t: ReturnType<typeof sumLoadout>,
): Array<{ title: string; rows: Array<StatRow> }> {
	const cap = (k: string) => gearCap(spec, k, level);
	const pct = { suffix: "%", decimals: 1 };
	const caster = role === "caster" || role === "healer";
	const attrs: Array<StatRow> = caster
		? [
				{ label: "Intellect", value: s("int") },
				{ label: "Spirit", value: s("spi") },
				{ label: "Stamina", value: s("sta") },
				{ label: "Strength", value: s("str"), optional: true },
				{ label: "Agility", value: s("agi"), optional: true },
			]
		: [
				{ label: "Strength", value: s("str") },
				{ label: "Agility", value: s("agi") },
				{ label: "Stamina", value: s("sta") },
				{ label: "Intellect", value: s("int"), optional: role !== "ranged" },
				{ label: "Spirit", value: s("spi"), optional: true },
			];
	const tank = role === "tank";
	const defense: Array<StatRow> = [
		{ label: "Armor", value: t.armor },
		{
			label: "Defense",
			value: s("defense"),
			optional: !tank,
			cap: tank ? cap("defense") : undefined,
			hint: `Defense dos itens. Cap 440 com a base ${level * 5} do nível.`,
		},
		{ label: "Dodge", value: s("dodge"), ...pct, optional: !tank },
		{ label: "Parry", value: s("parry"), ...pct, optional: !tank },
		{ label: "Block", value: s("block"), ...pct, optional: !tank },
		{ label: "Block Value", value: s("blockValue"), optional: !tank },
		{ label: "Stealth", value: s("stealth"), optional: true },
	];
	const hitRow: StatRow = {
		label: "Hit",
		value: s("hit"),
		...pct,
		cap: cap("hit"),
		hint: spec.caps.hit?.fromTalents
			? `Cap ${spec.caps.hit.cap}% (−${spec.caps.hit.fromTalents}% de talentos)`
			: undefined,
	};
	const skills = SKILL_ROWS.map(([k, label]) => ({
		label,
		value: s(k),
		optional: true,
	}));

	if (role === "caster")
		return [
			{ title: "Atributos", rows: attrs },
			{
				title: "Magia",
				rows: [
					{ label: "Spell Power", value: s("spellPower") },
					{ label: "Fire SP", value: s("spFire"), optional: true },
					{ label: "Frost SP", value: s("spFrost"), optional: true },
					{ label: "Shadow SP", value: s("spShadow"), optional: true },
					{ label: "Arcane SP", value: s("spArcane"), optional: true },
					{ label: "Nature SP", value: s("spNature"), optional: true },
					{ label: "Holy SP", value: s("spHoly"), optional: true },
					hitRow,
					{ label: "Crit", value: s("crit"), ...pct },
					{ label: "Haste", value: s("haste"), ...pct, optional: true },
					{ label: "MP5", value: s("mp5") },
					{ label: "Spell Pen", value: s("spellPen"), optional: true },
				],
			},
			{ title: "Defesa", rows: defense },
		];
	if (role === "healer")
		return [
			{ title: "Atributos", rows: attrs },
			{
				title: "Cura",
				rows: [
					{ label: "Healing", value: s("healing") },
					{ label: "Spell Power", value: s("spellPower"), optional: true },
					{ label: "MP5", value: s("mp5") },
					{ label: "Crit", value: s("crit"), ...pct },
					{ label: "Haste", value: s("haste"), ...pct, optional: true },
					{ label: "Hit", value: s("hit"), ...pct, optional: true },
				],
			},
			{ title: "Defesa", rows: defense },
		];
	if (tank)
		return [
			{ title: "Atributos", rows: attrs },
			{ title: "Defesa", rows: defense },
			{
				title: "Ameaça",
				rows: [
					{ label: "Attack Power", value: s("ap") },
					{ label: "Feral AP", value: s("feralAp"), optional: true },
					hitRow,
					{
						label: "Expertise",
						value: s("exppct"),
						...pct,
						cap: cap("exppct"),
					},
					{ label: "Crit", value: s("crit"), ...pct, optional: true },
					...skills,
					{
						label: "DPS Main Hand",
						value: t.mhDps,
						decimals: 1,
						optional: true,
					},
				],
			},
		];
	const ranged = role === "ranged";
	return [
		{ title: "Atributos", rows: attrs },
		{
			title: "Ataque",
			rows: [
				{ label: "Attack Power", value: s("ap") },
				{ label: "Ranged AP", value: s("rap"), optional: !ranged },
				{ label: "Feral AP", value: s("feralAp"), optional: true },
				hitRow,
				{ label: "Crit", value: s("crit"), ...pct },
				{
					label: "Expertise",
					value: s("exppct"),
					...pct,
					optional: ranged,
					cap: cap("exppct"),
					hint: "Redução de dodge/parry",
				},
				{ label: "Haste", value: s("haste"), ...pct, optional: true },
				{ label: "Armor Pen", value: s("arpen"), optional: true },
				...skills,
				{
					label: "DPS Main Hand",
					value: t.mhDps,
					decimals: 1,
					optional: ranged,
				},
				{ label: "DPS Off Hand", value: t.ohDps, decimals: 1, optional: true },
				{
					label: "DPS Ranged",
					value: t.rangedDps,
					decimals: 1,
					optional: !ranged,
				},
			],
		},
		{ title: "Defesa", rows: defense },
	];
}

function StatsPanel({ loadout }: { loadout: Array<LoadoutEntry> }) {
	const { spec, filters } = useApp();
	const t = sumLoadout(loadout);
	const s = (k: string) => t.stats[k] ?? 0;
	const groups = roleGroups(spec.role, spec, filters.level, s, t);
	const [first, ...rest] = groups;

	return (
		<section className="armory-card rounded-xl p-4">
			<header className="mb-3 flex items-baseline justify-between gap-2">
				<h3 className="font-display text-base text-gold">Atributos do set</h3>
				<span className="text-[11px] text-muted-foreground">
					soma dos itens (sem base de classe/talentos)
				</span>
			</header>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-4">
					{first && <StatGroup title={first.title} rows={first.rows} />}
					{rest.slice(1).map((g) => (
						<StatGroup key={g.title} title={g.title} rows={g.rows} />
					))}
				</div>
				{rest[0] && <StatGroup title={rest[0].title} rows={rest[0].rows} />}
			</div>
		</section>
	);
}

/* ---------- spec / sources ---------- */

const SOURCE_BAR: Record<string, string> = {
	quest: "#fcd34d",
	dungeon: "#7dd3fc",
	drop: "#fda4af",
	"world-drop": "#f9a8d4",
	vendor: "#6ee7b7",
	craft: "#fdba74",
	reputation: "#c4b5fd",
	pvp: "#fca5a5",
	raid: "#f0abfc",
	unknown: "#a1a1aa",
};

function ClassRules({ cls, level }: { cls: ClassDef; level: number }) {
	const pref = preferredArmor(cls, level);
	const weapons = Array.from(weaponRules(cls).values()).filter(
		(w) =>
			![
				"misc",
				"shield",
				"spear",
				"wand",
				"thrown",
				"bow",
				"gun",
				"crossbow",
			].includes(w.type),
	);
	const dw = dualWieldLevel(cls);
	const a = cls.armor;
	return (
		<div className="space-y-1 text-[12px] text-foreground/80">
			<p>
				<span className="text-muted-foreground">Armadura: </span>
				<span className="font-semibold text-foreground">
					{ARMOR_LABEL[pref]}
				</span>
				{a.upgradeTo && a.upgradeAt != null && (
					<span className="text-muted-foreground">
						{" "}
						({ARMOR_LABEL[a.base]} até {a.upgradeAt - 1},{" "}
						{ARMOR_LABEL[a.upgradeTo]} a partir do {a.upgradeAt})
					</span>
				)}
			</p>
			<p>
				<span className="text-muted-foreground">Armas: </span>
				{weapons.map((w, i) => (
					<span
						key={w.type}
						className={level < w.level ? "text-muted-foreground/60" : undefined}
					>
						{i > 0 && ", "}
						{WEAPON_LABEL[w.type]}
						{w.level > 1 ? ` (${w.level})` : ""}
						{w.note ? "*" : ""}
					</span>
				))}
			</p>
			<p>
				<span className="text-muted-foreground">Off hand: </span>
				{[
					cls.shield ? "escudo" : null,
					dw != null ? `dual wield a partir do ${dw}` : null,
					'itens "held in off-hand"',
				]
					.filter(Boolean)
					.join(" · ")}
				{typeof cls.dualWield === "string" && (
					<span className="text-amber-300/80">
						{" "}
						· dual wield: {cls.dualWield}
					</span>
				)}
			</p>
			<p>
				<span className="text-muted-foreground">Slot ranged: </span>
				{rangedLabel(cls)}
			</p>
		</div>
	);
}

function SpecPanel({ loadout }: { loadout: Array<LoadoutEntry> }) {
	const { weights, obtained, spec, cls, filters } = useApp();
	const filled = loadout.filter((e) => e.pick);
	const owned = filled.filter((e) => obtained.includes(e.pick!.item.id)).length;

	const counts = new Map<string, number>();
	for (const e of filled) {
		const type = e.pick!.sources[0]?.type ?? "unknown";
		const key = SOURCE_META[type] ? type : "unknown";
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const sourceRows = SOURCE_TYPES.filter((t) => counts.get(t.key)).map((t) => ({
		...t,
		n: counts.get(t.key)!,
	}));
	const topWeights = [
		...spec.priority,
		...Object.keys(spec.weights).filter((k) => !spec.priority.includes(k)),
	]
		.filter((k) => weights[k])
		.slice(0, 8);

	return (
		<section className="armory-card rounded-xl p-4">
			<header className="mb-3 flex items-baseline justify-between gap-2">
				<h3 className="font-display text-base text-gold">
					{spec.name} · Prioridade
				</h3>
				<span className="text-[11px] text-muted-foreground">
					Obtidos{" "}
					<span className="font-semibold text-emerald-300">{owned}</span>/
					{filled.length}
				</span>
			</header>

			<div className="space-y-3">
				<div>
					<ConfidenceWeightsBadge spec={spec} />
					{spec.priority.length > 0 && (
						<ol className="mt-1.5 flex flex-wrap items-center gap-1">
							{spec.priority.map((stat, i) => (
								<li key={stat} className="flex items-center gap-1">
									{i > 0 && <ChevronRight className="size-3 text-gold-dim" />}
									<span className="talent-chip rounded px-1.5 py-0.5 text-[12px] font-medium">
										{STAT_SHORT[stat] ?? stat}
									</span>
								</li>
							))}
						</ol>
					)}
				</div>

				<div>
					<h4 className="mb-1 font-display text-xs tracking-wider text-gold uppercase">
						Pesos (EP)
					</h4>
					<div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
						{topWeights.map((k) => (
							<div
								key={k}
								className="rounded-md border border-white/[0.05] bg-black/25 px-2 py-1"
							>
								<div className="truncate text-[10px] text-muted-foreground">
									{STAT_SHORT[k] ?? k}
								</div>
								<div className="font-semibold text-emerald-300 tabular-nums">
									{+(weights[k] ?? 0).toFixed(2)}
								</div>
							</div>
						))}
					</div>
				</div>

				<div>
					<h4 className="mb-1 font-display text-xs tracking-wider text-gold uppercase">
						Equipamento de {cls.name}
					</h4>
					<ClassRules cls={cls} level={filters.level} />
				</div>

				<div>
					<h4 className="mb-1.5 font-display text-xs tracking-wider text-gold uppercase">
						Fontes do set
					</h4>
					{filled.length > 0 ? (
						<>
							<div className="mb-2 flex h-2 overflow-hidden rounded-full bg-black/40">
								{sourceRows.map((r) => (
									<span
										key={r.key}
										className="h-full border-r border-black/60 last:border-r-0"
										style={{
											width: `${(r.n / filled.length) * 100}%`,
											background: SOURCE_BAR[r.key] ?? "#71717a",
										}}
										title={`${r.label}: ${r.n}`}
									/>
								))}
							</div>
							<ul className="flex flex-wrap gap-1.5">
								{sourceRows.map((r) => (
									<li
										key={r.key}
										className={cn(
											"rounded border px-1.5 py-0.5 text-[11px] font-medium",
											r.color,
										)}
									>
										{r.label}{" "}
										<span className="tabular-nums opacity-80">×{r.n}</span>
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="text-xs text-muted-foreground">
							Nenhum item com esses filtros.
						</p>
					)}
				</div>
			</div>
		</section>
	);
}
