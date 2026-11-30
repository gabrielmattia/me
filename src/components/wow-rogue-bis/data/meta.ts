import type { SourceType } from "./types";

export type DisplaySlot =
	| "head"
	| "neck"
	| "shoulder"
	| "back"
	| "chest"
	| "wrist"
	| "hands"
	| "waist"
	| "legs"
	| "feet"
	| "finger"
	| "trinket"
	| "mainHand"
	| "offHand"
	| "ranged";

export const DISPLAY_SLOTS: Array<{
	key: DisplaySlot;
	label: string;
	side: "left" | "right" | "bottom";
}> = [
	{ key: "head", label: "Cabeça", side: "left" },
	{ key: "neck", label: "Pescoço", side: "left" },
	{ key: "shoulder", label: "Ombros", side: "left" },
	{ key: "back", label: "Capa", side: "left" },
	{ key: "chest", label: "Peito", side: "left" },
	{ key: "wrist", label: "Pulsos", side: "left" },
	{ key: "hands", label: "Mãos", side: "right" },
	{ key: "waist", label: "Cintura", side: "right" },
	{ key: "legs", label: "Pernas", side: "right" },
	{ key: "feet", label: "Pés", side: "right" },
	{ key: "finger", label: "Anéis", side: "right" },
	{ key: "trinket", label: "Trinkets", side: "right" },
	{ key: "mainHand", label: "Main Hand", side: "bottom" },
	{ key: "offHand", label: "Off Hand", side: "bottom" },
	{ key: "ranged", label: "Ranged", side: "bottom" },
];

export const SLOT_LABEL: Record<string, string> = {
	head: "Cabeça",
	neck: "Pescoço",
	shoulder: "Ombros",
	back: "Capa",
	chest: "Peito",
	wrist: "Pulsos",
	hands: "Mãos",
	waist: "Cintura",
	legs: "Pernas",
	feet: "Pés",
	finger: "Anel",
	trinket: "Trinket",
	"one-hand": "One-Hand",
	"main-hand": "Main Hand",
	"off-hand": "Off Hand",
	"two-hand": "Two-Hand",
	shield: "Escudo",
	held: "Off-hand (Held)",
	ranged: "Ranged",
	wand: "Varinha",
	thrown: "Arremesso",
	relic: "Relíquia",
};

export const SOURCE_TYPES: Array<{
	key: SourceType;
	label: string;
	color: string;
}> = [
	{
		key: "quest",
		label: "Quest",
		color: "text-amber-300 border-amber-500/40 bg-amber-500/10",
	},
	{
		key: "dungeon",
		label: "Dungeon",
		color: "text-sky-300 border-sky-500/40 bg-sky-500/10",
	},
	{
		key: "drop",
		label: "Drop / Rare",
		color: "text-rose-300 border-rose-500/40 bg-rose-500/10",
	},
	{
		key: "world-drop",
		label: "World drop",
		color: "text-pink-300 border-pink-500/40 bg-pink-500/10",
	},
	{
		key: "vendor",
		label: "Vendor",
		color: "text-emerald-300 border-emerald-500/40 bg-emerald-500/10",
	},
	{
		key: "craft",
		label: "Craft",
		color: "text-orange-300 border-orange-500/40 bg-orange-500/10",
	},
	{
		key: "reputation",
		label: "Reputação",
		color: "text-violet-300 border-violet-500/40 bg-violet-500/10",
	},
	{
		key: "pvp",
		label: "PvP (Honor)",
		color: "text-red-300 border-red-500/40 bg-red-500/10",
	},
	{
		key: "raid",
		label: "Raid",
		color: "text-fuchsia-300 border-fuchsia-500/40 bg-fuchsia-500/10",
	},
	{
		key: "unknown",
		label: "Desconhecida",
		color: "text-zinc-400 border-zinc-500/40 bg-zinc-500/10",
	},
];

export const SOURCE_META: Record<string, (typeof SOURCE_TYPES)[number]> =
	Object.fromEntries(SOURCE_TYPES.map((s) => [s.key, s]));

export const DUNGEONS = [
	"Hall of Thanes",
	"Ruins of Lordaeron",
	"City of Dalaran",
	"Krol'dok",
	"Alcaz Prison",
	"Drowned City",
	"Ragefire Chasm",
	"Wailing Caverns",
	"Deadmines",
	"Shadowfang Keep",
	"Blackfathom Deeps",
	"Stockade",
	"Gnomeregan",
	"Razorfen Kraul",
	"Scarlet Monastery",
	"Razorfen Downs",
	"Uldaman",
	"Zul'Farrak",
	"Maraudon",
	"Sunken Temple",
	"Blackrock Depths",
	"Blackrock Spire",
	"Dire Maul",
	"Scholomance",
	"Stratholme",
];

export const GUIDES: Record<
	string,
	{ name: string; url: string; note: string }
> = {
	gearquest: {
		name: "GearQuest Forever (addon)",
		url: "https://www.curseforge.com/wow/addons/gearquest-forever",
		note: "Base de itens, instruções de como pegar e pesos internos do addon. Principal fonte do catálogo multiclasse.",
	},
	tooltip: {
		name: "Wowhead (Forever) — tooltip",
		url: "https://www.wowhead.com/forever",
		note: "Stats, iLvl, nível requerido, drop do tooltip oficial do Forever.",
	},
	timesaver: {
		name: "timesaver.gg — Subtlety leveling gear 1-60",
		url: "https://timesaver.gg/tools/wow-forever/leveling-gear/rogue/subtlety",
		note: "Lista por faixa de nível (5…60) com links Wowhead Forever. Principal fonte de origem dos itens.",
	},
	wowgg: {
		name: "wow.gg — WoW Forever Subtlety Rogue",
		url: "https://wow.gg/guides/wow-forever-subtlety-rogue",
		note: "BiS + alternativas com IDs; prioridade de stats.",
	},
	mythicsim: {
		name: "MythicSim — Subtlety Rogue pre-raid BiS",
		url: "https://mythicsim.com/wow-forever/bis/subtlety-rogue",
		note: 'Marcado como "Provisional"; algumas armas "drop unconfirmed".',
	},
	wowtbc: {
		name: "wowtbc.gg — Warcraft Forever Subtlety BiS",
		url: "https://wowtbc.gg/warcraftforever/bis-list/subtlety-rogue/",
		note: '"work-in-progress"; trinkets TBD.',
	},
	wfbis: {
		name: "wowforeverbislist.com — pre-raid BiS",
		url: "https://wowforeverbislist.com/preraid/",
		note: "BiS/alternativas pre-raid por spec + EP (WoWSims) usados nos pesos.",
	},
	skycoach: {
		name: "Skycoach — Forever pre-raid BiS",
		url: "https://skycoach.gg/blog/wow-forever/articles/forever-pre-raid-bis-gear-guide",
		note: "Citado em agregadores; usado só para ranged.",
	},
	search: {
		name: "Wowhead (Forever)",
		url: "https://www.wowhead.com/forever",
		note: "Resolução de nome→ID e requisitos (reputação) via Wowhead.",
	},
	discover: {
		name: "Wowhead (Forever) — descoberta",
		url: "https://www.wowhead.com/forever",
		note: "Item encontrado por busca por palavra-chave no Wowhead; origem detalhada NÃO verificada em guia.",
	},
};

export const QUALITY_COLOR: Record<number, string> = {
	0: "#9d9d9d",
	1: "#ffffff",
	2: "#1eff00",
	3: "#0070dd",
	4: "#a335ee",
	5: "#ff8000",
};

export const STAT_LABEL: Record<string, string> = {
	agi: "Agility",
	str: "Strength",
	sta: "Stamina",
	int: "Intellect",
	spi: "Spirit",
	armor: "Armor",
	hit: "Hit %",
	crit: "Crit %",
	ap: "Attack Power",
	rap: "Ranged AP",
	feralAp: "Feral AP (formas)",
	exppct: "Expertise (dodge/parry %)",
	expertise: "Expertise",
	haste: "Haste %",
	arpen: "Armor Pen",
	weaponDamage: "Weapon Damage",
	spellPower: "Spell Power",
	healing: "Healing",
	spFire: "Fire Spell Damage",
	spFrost: "Frost Spell Damage",
	spShadow: "Shadow Spell Damage",
	spArcane: "Arcane Spell Damage",
	spNature: "Nature Spell Damage",
	spHoly: "Holy Spell Damage",
	mp5: "MP5",
	hp5: "HP5",
	spellPen: "Spell Penetration",
	defense: "Defense",
	dodge: "Dodge %",
	parry: "Parry %",
	block: "Block %",
	blockValue: "Block Value",
	resFire: "Fire Resistance",
	resFrost: "Frost Resistance",
	resShadow: "Shadow Resistance",
	resArcane: "Arcane Resistance",
	resNature: "Nature Resistance",
	skill_dagger: "Daggers skill",
	skill_sword: "Swords skill",
	skill_sword2h: "Two-Handed Swords skill",
	skill_mace: "Maces skill",
	skill_mace2h: "Two-Handed Maces skill",
	skill_axe: "Axes skill",
	skill_axe2h: "Two-Handed Axes skill",
	skill_fist: "Fist Weapons skill",
	skill_polearm: "Polearms skill",
	skill_staff: "Staves skill",
	skill_ranged: "Ranged skill",
	skill_feral: "Feral Combat skill",
	stealth: "Stealth level",
	mhDps: "DPS Main Hand",
	ohDps: "DPS Off Hand",
	rangedDps: "DPS Ranged",
};

/** Stats measured in % (rendered with a % sign). */
export const PCT_STATS = new Set([
	"hit",
	"crit",
	"exppct",
	"haste",
	"dodge",
	"parry",
	"block",
	"spellHit",
	"spellCrit",
]);

export const FALLBACK_ICON =
	"https://wow.zamimg.com/images/wow/icons/medium/inv_misc_questionmark.jpg";

/** Numeric icon ids (Forever-only file ids) have no zamimg name: use the fallback. */
export const ICON_URL = (icon: string | null) =>
	!icon || /^\d+$/.test(icon)
		? FALLBACK_ICON
		: `https://wow.zamimg.com/images/wow/icons/medium/${icon}.jpg`;
