import type { ReactNode } from "react";
import { useRef, useState } from "react";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@/components/wow-rogue-bis/components/ui/hover-card";
import {
	isUnconfirmed,
	UNCONFIRMED_TEXT,
} from "@/components/wow-rogue-bis/data/catalog";
import {
	QUALITY_COLOR,
	SOURCE_META,
	SOURCE_TYPES,
} from "@/components/wow-rogue-bis/data/meta";
import type { Item, ItemSource } from "@/components/wow-rogue-bis/data/types";
import {
	getWhere,
	usePeekWhereDetails,
	whereSummary,
} from "@/components/wow-rogue-bis/data/where";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { cn } from "@/components/wow-rogue-bis/lib/utils";

/* ---------- game-style text helpers ---------- */

const SLOT_EN: Record<string, string> = {
	head: "Head",
	neck: "Neck",
	shoulder: "Shoulder",
	back: "Back",
	chest: "Chest",
	wrist: "Wrist",
	hands: "Hands",
	waist: "Waist",
	legs: "Legs",
	feet: "Feet",
	finger: "Finger",
	trinket: "Trinket",
	"one-hand": "One-Hand",
	"main-hand": "Main Hand",
	"off-hand": "Off Hand",
	"two-hand": "Two-Hand",
	shield: "Off Hand",
	held: "Held In Off-hand",
	ranged: "Ranged",
	wand: "Ranged",
	thrown: "Thrown",
	relic: "Relic",
};

const PRIMARY: Array<[string, string]> = [
	["str", "Strength"],
	["agi", "Agility"],
	["sta", "Stamina"],
	["int", "Intellect"],
	["spi", "Spirit"],
	["resFire", "Fire Resistance"],
	["resFrost", "Frost Resistance"],
	["resShadow", "Shadow Resistance"],
	["resArcane", "Arcane Resistance"],
	["resNature", "Nature Resistance"],
];

const SKILL_EN: Record<string, string> = {
	skill_dagger: "Daggers",
	skill_sword: "Swords",
	skill_sword2h: "Two-handed Swords",
	skill_mace: "Maces",
	skill_mace2h: "Two-handed Maces",
	skill_axe: "Axes",
	skill_axe2h: "Two-handed Axes",
	skill_fist: "Fist Weapons",
	skill_polearm: "Polearms",
	skill_staff: "Staves",
	skill_ranged: "Ranged Weapons",
	skill_feral: "Feral Combat",
};

const SCHOOL: Record<string, string> = {
	spFire: "Fire",
	spFrost: "Frost",
	spShadow: "Shadow",
	spArcane: "Arcane",
	spNature: "Nature",
	spHoly: "Holy",
};

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Secondary stats rendered as green "Equip:" lines, like the in-game tooltip. */
function equipLine(k: string, v: number): string | null {
	const n = num(v);
	switch (k) {
		case "hit":
			return `Equip: Improves your chance to hit by ${n}%.`;
		case "crit":
			return `Equip: Improves your chance to get a critical strike by ${n}%.`;
		case "ap":
			return `Equip: +${n} Attack Power.`;
		case "rap":
			return `Equip: +${n} ranged Attack Power.`;
		case "exppct":
			return `Equip: Reduces the chance for your attacks to be dodged or parried by ${n}%.`;
		case "haste":
			return `Equip: Increases your attack speed by ${n}%.`;
		case "dodge":
			return `Equip: Increases your chance to dodge an attack by ${n}%.`;
		case "arpen":
			return `Equip: Your attacks ignore ${n} of your opponent's armor.`;
		case "stealth":
			return `Equip: Increases your effective stealth level by ${n}.`;
		case "feralAp":
			return `Equip: +${n} Attack Power in Cat, Bear, and Dire Bear forms only.`;
		case "spellPower":
			return `Equip: Increases damage done by magical spells and effects by up to ${n}.`;
		case "healing":
			return `Equip: Increases healing done by spells and effects by up to ${n}.`;
		case "mp5":
			return `Equip: Restores ${n} mana per 5 sec.`;
		case "hp5":
			return `Equip: Restores ${n} health per 5 sec.`;
		case "spellPen":
			return `Equip: Decreases the magical resistances of your spell targets by ${n}.`;
		case "defense":
			return `Equip: Increased Defense +${n}.`;
		case "parry":
			return `Equip: Increases your chance to parry an attack by ${n}%.`;
		case "block":
			return `Equip: Increases your chance to block attacks with a shield by ${n}%.`;
		case "blockValue":
			return `Equip: Increases the block value of your shield by ${n}.`;
		case "weaponDamage":
			return `Equip: +${n} Weapon Damage.`;
		default:
			if (k in SCHOOL)
				return `Equip: Increases damage done by ${SCHOOL[k]} spells and effects by up to ${n}.`;
			if (k in SKILL_EN) return `Equip: Increased ${SKILL_EN[k]} +${n}.`;
			return null;
	}
}

function sourceLine(s: ItemSource, item: Item) {
	const meta =
		SOURCE_META[s.type] ?? SOURCE_TYPES.find((t) => t.key === "unknown")!;
	const where = [s.detail, s.zone].filter(Boolean).join(" — ");
	const chance =
		item.dropChance != null && item.droppedBy && s.detail === item.droppedBy
			? item.dropChance
			: null;
	return {
		label: meta.label,
		color: meta.color.split(" ")[0] ?? "",
		where: where || "Origem não detalhada",
		faction: s.faction,
		chance,
	};
}

/* ---------- the tooltip body ---------- */

export function ItemTooltipCard({
	item,
	score,
	sources,
}: {
	item: Item;
	/** 0–100 relative score (omit when not meaningful) */
	score?: number | null;
	/** sources to show (defaults to all item sources) */
	sources?: Array<ItemSource>;
}) {
	const { filters } = useApp();
	const qColor = QUALITY_COLOR[item.quality] ?? "#fff";
	const slotEn = SLOT_EN[item.slot] ?? item.slot;
	const isWeapon = item.dmgMin != null && item.dmgMax != null;
	const stats = item.stats;
	const primary = PRIMARY.filter(([k]) => stats[k]);
	const equips = Object.entries(stats)
		.map(([k, v]) => (v ? equipLine(k, v) : null))
		.filter((x): x is string => !!x);
	const tooHigh = item.reqLevel > filters.level;
	const srcs = sources ?? item.sources;
	const dropMatched = srcs.some(
		(s) => item.droppedBy && s.detail === item.droppedBy,
	);
	// "Onde pegar" detalhado: full line once the dialog loaded the shared files,
	// otherwise a hint from where/<slot>.json only (no heavy load from a hover)
	const where = getWhere(item);
	const whereDetails = usePeekWhereDetails();
	const whereLine = where
		? whereSummary(where, whereDetails, filters.faction)
		: null;

	return (
		<div className="wow-tooltip text-[12px] leading-[1.35]">
			<div className="space-y-px px-2.5 pt-2 pb-2">
				<div className="text-[14px] font-semibold" style={{ color: qColor }}>
					{item.name}
				</div>
				{isUnconfirmed(item.id) && (
					<div className="text-[11px] font-semibold text-orange-300">
						Não confirmado no WoW Forever (Wowhead)
					</div>
				)}
				{item.bind === "BoP" && <div>Binds when picked up</div>}
				{item.bind === "BoE" && <div>Binds when equipped</div>}
				{item.unique && <div>Unique</div>}
				{item.classes.length > 0 && (
					<div>
						Classes:{" "}
						{item.classes
							.map((c) => c.charAt(0).toUpperCase() + c.slice(1))
							.join(", ")}
					</div>
				)}
				<div className="flex justify-between gap-6">
					<span>{slotEn}</span>
					{item.subclass && <span>{item.subclass}</span>}
				</div>
				{isWeapon && (
					<>
						<div className="flex justify-between gap-6">
							<span>
								{item.dmgMin} - {item.dmgMax} Damage
							</span>
							{item.speed != null && <span>Speed {item.speed.toFixed(2)}</span>}
						</div>
						{item.dps != null && <div>({num(item.dps)} damage per second)</div>}
					</>
				)}
				{item.armor ? <div>{item.armor} Armor</div> : null}
				{primary.map(([k, label]) => (
					<div key={k}>
						{(stats[k] ?? 0) < 0 ? "" : "+"}
						{num(stats[k] ?? 0)} {label}
					</div>
				))}
				{item.randomEnchant && (
					<div className="text-[#1eff00]">&lt;Random enchantment&gt;</div>
				)}
				{(item.reqLevel > 1 || item.ilvl != null) && (
					<div className="pt-0.5">
						{item.reqLevel > 1 && (
							<div className={tooHigh ? "text-[#ff2020]" : undefined}>
								Requires Level {item.reqLevel}
							</div>
						)}
						{item.ilvl != null && (
							<div className="text-[#ffd100]">Item Level {item.ilvl}</div>
						)}
					</div>
				)}
				{(equips.length > 0 || item.effects.length > 0) && (
					<div className="pt-0.5 text-[#1eff00]">
						{equips.map((l) => (
							<div key={l}>{l}</div>
						))}
						{[...new Set(item.effects)].map((e) => (
							<div key={e}>{e}</div>
						))}
					</div>
				)}
				{item.setBonuses.length > 0 && (
					<div className="pt-1.5 text-[#9d9d9d]">
						{item.setBonuses.map((s) => (
							<div key={s}>{s.replace(" Set :", " Set:")}</div>
						))}
					</div>
				)}
			</div>

			<div className="space-y-1.5 border-t border-white/10 bg-black/30 px-2.5 pt-1.5 pb-2 text-[11px]">
				<div>
					<div className="mb-0.5 text-[10px] tracking-wider text-[#ffd100]/80 uppercase">
						Onde pegar
					</div>
					{srcs.length === 0 && (
						<div className="text-zinc-400">Sem origem registrada.</div>
					)}
					{srcs.slice(0, 4).map((s, i) => {
						const l = sourceLine(s, item);
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: lista estática do item, sem id próprio
							<div key={i} className="text-zinc-200">
								<span className={cn("font-semibold", l.color)}>{l.label}</span>
								<span className="text-zinc-500">: </span>
								{l.where}
								{l.faction && (
									<span className="text-zinc-400"> ({l.faction})</span>
								)}
								{l.chance != null && (
									<span className="text-[#ffd100]"> · {num(l.chance)}%</span>
								)}
							</div>
						);
					})}
					{srcs.length > 4 && (
						<div className="text-zinc-500">+{srcs.length - 4} outras</div>
					)}
					{whereLine && <div className="text-[#ffd100]/90">» {whereLine}</div>}
					{item.droppedBy && !dropMatched && (
						<div className="text-zinc-300">
							<span className="text-zinc-500">Drop: </span>
							{item.droppedBy}
							{item.dropChance != null && (
								<span className="text-[#ffd100]">
									{" "}
									· {num(item.dropChance)}%
								</span>
							)}
						</div>
					)}
				</div>
				{score != null && (
					<div className="flex items-center gap-2">
						<span className="text-zinc-400">Score</span>
						<div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
							<div
								className="score-bar h-full rounded-full"
								style={{ width: `${score}%` }}
							/>
						</div>
						<span className="w-7 text-right font-mono tabular-nums text-[#ffd100]">
							{score}
						</span>
					</div>
				)}
				{isUnconfirmed(item.id) && (
					<div className="text-orange-300/90">{UNCONFIRMED_TEXT}</div>
				)}
				{item.notes.length > 0 && (
					<div className="space-y-0.5 text-amber-300/90">
						{item.notes.map((n) => (
							<div key={n}>{n}</div>
						))}
					</div>
				)}
				<div className="text-[10px] text-zinc-500">
					Clique para ver detalhes
				</div>
			</div>
		</div>
	);
}

/* ---------- hover wrapper ---------- */

/**
 * Wraps a clickable element (button) with a WoW-style item tooltip on mouse hover.
 * Only opens for real mouse hover: touch taps and focus restored after a dialog
 * closes never open it, so taps keep opening the Sheet/Dialog as before.
 */
export function ItemTooltip({
	item,
	score,
	sources,
	side = "right",
	align = "start",
	alignOffset,
	children,
}: {
	item: Item | null | undefined;
	score?: number | null;
	sources?: Array<ItemSource>;
	side?: "top" | "right" | "bottom" | "left";
	align?: "start" | "center" | "end";
	alignOffset?: number;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const mouseOver = useRef(false);

	if (!item) return <>{children}</>;

	return (
		<HoverCard
			open={open}
			onOpenChange={(next) => setOpen(next && mouseOver.current)}
			openDelay={150}
			closeDelay={0}
		>
			<HoverCardTrigger
				asChild
				onPointerEnter={(e) => {
					mouseOver.current = e.pointerType === "mouse";
				}}
				onPointerLeave={() => {
					mouseOver.current = false;
				}}
				onPointerDown={() => {
					mouseOver.current = false;
					setOpen(false);
				}}
			>
				{children}
			</HoverCardTrigger>
			<HoverCardContent
				side={side}
				align={align}
				alignOffset={alignOffset}
				sideOffset={8}
				collisionPadding={12}
				avoidCollisions
				className="pointer-events-none w-[300px] rounded-md border-0 bg-transparent p-0 shadow-none"
			>
				<ItemTooltipCard item={item} score={score} sources={sources} />
			</HoverCardContent>
		</HoverCard>
	);
}
