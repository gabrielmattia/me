import type { LucideIcon } from "lucide-react";
import {
	BadgeCheck,
	CircleAlert,
	Cross,
	ExternalLink,
	HeartPulse,
	Leaf,
	Shield,
	ShieldPlus,
	Skull,
	Sparkles,
	Sword,
	Swords,
	Target,
	VenetianMask,
	WandSparkles,
	Zap,
} from "lucide-react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/wow-rogue-bis/components/ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/wow-rogue-bis/components/ui/select";
import {
	CLASSES,
	ROLE_LABEL,
	STAT_SHORT,
} from "@/components/wow-rogue-bis/data/classes";
import type {
	ClassId,
	Role,
	SpecDef,
} from "@/components/wow-rogue-bis/data/types";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import { cn } from "@/components/wow-rogue-bis/lib/utils";

export const CLASS_ICON: Record<ClassId, LucideIcon> = {
	warrior: Swords,
	paladin: ShieldPlus,
	hunter: Target,
	rogue: VenetianMask,
	priest: Cross,
	shaman: Zap,
	mage: Sparkles,
	warlock: Skull,
	druid: Leaf,
};

export const ROLE_ICON: Record<Role, LucideIcon> = {
	tank: Shield,
	healer: HeartPulse,
	melee: Sword,
	ranged: Target,
	caster: WandSparkles,
};

export function ClassIcon({
	classId,
	color,
	className,
}: {
	classId: ClassId;
	color: string;
	className?: string;
}) {
	const Icon = CLASS_ICON[classId];
	return (
		<span
			className={cn(
				"inline-flex size-6 shrink-0 items-center justify-center rounded-md border",
				className,
			)}
			style={{
				color,
				borderColor: `color-mix(in oklab, ${color} 45%, transparent)`,
				background: `color-mix(in oklab, ${color} 14%, transparent)`,
			}}
			aria-hidden
		>
			<Icon className="size-3.5" />
		</span>
	);
}

export function RoleBadge({
	role,
	className,
}: {
	role: Role;
	className?: string;
}) {
	const Icon = ROLE_ICON[role];
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-medium text-foreground/80",
				className,
			)}
		>
			<Icon className="size-3" /> {ROLE_LABEL[role]}
		</span>
	);
}

export function ConfidenceWeightsBadge({ spec }: { spec: SpecDef }) {
	const published = spec.weightsConfidence === "published";
	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className={cn(
						"inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors hover:bg-white/5",
						published
							? "border-emerald-500/40 text-emerald-300"
							: "border-amber-500/40 text-amber-300",
					)}
					aria-label="Fontes dos pesos"
				>
					{published ? (
						<BadgeCheck className="size-3" />
					) : (
						<CircleAlert className="size-3" />
					)}
					{published ? "Pesos publicados" : "Pesos estimados"}
				</button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-[min(22rem,90vw)] text-xs">
				<p className="mb-2 text-muted-foreground">
					{published
						? "EP numérico publicado (presets do WoWSims Forever via wowforeverbislist.com)."
						: "Sem sim publicado para esta spec: números estimados a partir das fontes abaixo."}
					{spec.simPreset ? ` Preset: ${spec.simPreset}.` : ""}
					{spec.talentBuild ? ` Talentos: ${spec.talentBuild}.` : ""}
				</p>
				{spec.estimatedKeys && spec.estimatedKeys.length > 0 && (
					<p className="mb-2 text-amber-300/90">
						Estimados mesmo assim:{" "}
						{spec.estimatedKeys.map((k) => STAT_SHORT[k] ?? k).join(", ")}.
					</p>
				)}
				<ul className="space-y-1.5">
					{spec.sources.map((s) => (
						<li key={s.url}>
							<a
								href={s.url}
								target="_blank"
								rel="noreferrer"
								className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
							>
								{s.title} <ExternalLink className="size-3" />
							</a>
							{s.note && <div className="text-muted-foreground">{s.note}</div>}
						</li>
					))}
				</ul>
			</PopoverContent>
		</Popover>
	);
}

export function ClassSpecPicker({ className }: { className?: string }) {
	const { cls, spec, setClassSpec } = useApp();
	return (
		<div className={cn("flex flex-wrap items-center gap-2", className)}>
			<Select value={cls.id} onValueChange={(v) => setClassSpec(v as ClassId)}>
				<SelectTrigger
					className="h-9 w-[10.5rem] font-semibold"
					aria-label="Classe"
					style={{ color: cls.color }}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{CLASSES.map((c) => (
						<SelectItem key={c.id} value={c.id}>
							<ClassIcon classId={c.id} color={c.color} className="size-5" />
							<span style={{ color: c.color }} className="font-semibold">
								{c.name}
							</span>
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Select value={spec.id} onValueChange={(v) => setClassSpec(cls.id, v)}>
				<SelectTrigger
					className="h-9 min-w-0 flex-1 sm:w-[15rem] sm:flex-none"
					aria-label="Spec"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{cls.specs.map((s) => {
						const Icon = ROLE_ICON[s.role];
						return (
							<SelectItem key={s.id} value={s.id}>
								<Icon className="size-3.5 text-muted-foreground" />
								<span>{s.name}</span>
								<span className="text-[10px] text-muted-foreground">
									{ROLE_LABEL[s.role]}
									{s.weightsConfidence !== "published" ? " · estimado" : ""}
								</span>
							</SelectItem>
						);
					})}
				</SelectContent>
			</Select>
		</div>
	);
}
