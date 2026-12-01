import {
	Calculator,
	Copy,
	ExternalLink,
	Layers,
	Pencil,
	Plus,
	Sparkles,
	Trash2,
	X,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/wow-rogue-bis/components/ui/button";
import { Input } from "@/components/wow-rogue-bis/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@/components/wow-rogue-bis/components/ui/select";
import { useApp } from "@/components/wow-rogue-bis/lib/app-state";
import {
	CALC_ID,
	presetSetId,
	userSetId,
} from "@/components/wow-rogue-bis/lib/presets";

type Mode = null | "new" | "rename" | "delete";

/**
 * Set selector: Calculado, built-in presets of the class/spec (disabled below
 * their level) and the user's sets of the class, with inline management
 * (create, rename, duplicate, delete with inline confirmation).
 */
export function SetBar() {
	const {
		active,
		builtins,
		userSets,
		selectSet,
		createSet,
		duplicateSet,
		renameSet,
		deleteSet,
		setSetNotes,
		spec,
		cls,
		loadout,
	} = useApp();
	const [mode, setMode] = useState<Mode>(null);
	const [name, setName] = useState("");
	const nameId = useId();
	const notesId = useId();

	// leave edit modes when the shown set changes (class switch, select…)
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset só quando o set ativo muda
	useEffect(() => setMode(null), [active.id]);

	const isUser = active.kind === "user";
	const filled = loadout.filter((e) => e.pick).length;
	const close = () => {
		setMode(null);
		setName("");
	};

	return (
		<div className="armory-card space-y-2.5 rounded-xl px-3 py-2.5">
			<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
				<div className="flex min-w-0 flex-1 items-center gap-2">
					<Layers className="size-4 shrink-0 text-gold" aria-hidden />
					<Select value={active.id} onValueChange={(v) => selectSet(v)}>
						<SelectTrigger
							className="h-9 w-full min-w-0 sm:w-72"
							aria-label="Set exibido"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent position="popper" align="start">
							<SelectItem value={CALC_ID}>
								<Calculator className="text-sky-300" /> Calculado (pelos pesos)
							</SelectItem>
							{builtins.length > 0 && (
								<>
									<SelectSeparator />
									<SelectGroup>
										<SelectLabel>Embutidos · {spec.name}</SelectLabel>
										{builtins.map(({ preset, available }) => (
											<SelectItem
												key={preset.id}
												value={presetSetId(preset)}
												disabled={!available}
											>
												<Sparkles className="text-gold" /> {preset.label}
												{!available ? ` (nível ${preset.minLevel}+)` : ""}
											</SelectItem>
										))}
									</SelectGroup>
								</>
							)}
							{userSets.length > 0 && (
								<>
									<SelectSeparator />
									<SelectGroup>
										<SelectLabel>Meus sets · {cls.name}</SelectLabel>
										{userSets.map((s) => (
											<SelectItem key={s.id} value={userSetId(s)}>
												<Layers className="text-emerald-300" /> {s.name}
											</SelectItem>
										))}
									</SelectGroup>
								</>
							)}
						</SelectContent>
					</Select>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<Button
						size="sm"
						variant={mode === "new" ? "secondary" : "outline"}
						onClick={() => (mode === "new" ? close() : setMode("new"))}
						aria-expanded={mode === "new"}
					>
						<Plus /> Novo
					</Button>
					<Button
						size="sm"
						variant="outline"
						onClick={() => duplicateSet(active.id)}
						title={`Duplicar ${active.label} como set seu`}
					>
						<Copy /> Duplicar
					</Button>
					{isUser && (
						<>
							<Button
								size="sm"
								variant={mode === "rename" ? "secondary" : "outline"}
								onClick={() => {
									setName(active.label);
									setMode(mode === "rename" ? null : "rename");
								}}
								aria-expanded={mode === "rename"}
							>
								<Pencil /> Renomear
							</Button>
							<Button
								size="sm"
								variant="outline"
								className="text-rose-300 hover:text-rose-200"
								onClick={() => setMode(mode === "delete" ? null : "delete")}
								aria-expanded={mode === "delete"}
							>
								<Trash2 /> Excluir
							</Button>
						</>
					)}
				</div>
			</div>

			{mode === "new" && (
				<form
					className="flex flex-col gap-2 rounded-md border border-white/[0.06] bg-black/25 p-2.5 sm:flex-row sm:items-end"
					onSubmit={(e) => {
						e.preventDefault();
						createSet("current", name);
						close();
					}}
				>
					<div className="min-w-0 flex-1 space-y-1">
						<label
							htmlFor={nameId}
							className="text-[11px] text-muted-foreground"
						>
							Nome do novo set (opcional)
						</label>
						<Input
							id={nameId}
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="Set 1"
							maxLength={60}
							className="h-8"
						/>
					</div>
					<div className="flex flex-wrap gap-1.5">
						<Button type="submit" size="sm">
							Do set exibido
						</Button>
						<Button
							type="button"
							size="sm"
							variant="secondary"
							onClick={() => {
								createSet("empty", name);
								close();
							}}
						>
							Vazio
						</Button>
						<Button
							type="button"
							size="icon-sm"
							variant="ghost"
							onClick={close}
							aria-label="Cancelar"
						>
							<X />
						</Button>
					</div>
				</form>
			)}

			{mode === "rename" && isUser && (
				<form
					className="flex flex-col gap-2 rounded-md border border-white/[0.06] bg-black/25 p-2.5 sm:flex-row sm:items-end"
					onSubmit={(e) => {
						e.preventDefault();
						renameSet(active.id, name);
						close();
					}}
				>
					<div className="min-w-0 flex-1 space-y-1">
						<label
							htmlFor={nameId}
							className="text-[11px] text-muted-foreground"
						>
							Novo nome
						</label>
						<Input
							id={nameId}
							value={name}
							onChange={(e) => setName(e.target.value)}
							maxLength={60}
							className="h-8"
							autoFocus
						/>
					</div>
					<div className="flex gap-1.5">
						<Button type="submit" size="sm" disabled={!name.trim()}>
							Salvar
						</Button>
						<Button type="button" size="sm" variant="ghost" onClick={close}>
							Cancelar
						</Button>
					</div>
				</form>
			)}

			{mode === "delete" && isUser && (
				<div
					role="alert"
					className="flex flex-col gap-2 rounded-md border border-rose-400/30 bg-rose-950/30 p-2.5 text-[12px] sm:flex-row sm:items-center sm:justify-between"
				>
					<span>
						Excluir <strong>{active.label}</strong>? Isso não pode ser desfeito.
						Itens obtidos e hunts não são afetados.
					</span>
					<div className="flex shrink-0 gap-1.5">
						<Button
							size="sm"
							variant="destructive"
							onClick={() => {
								deleteSet(active.id);
								close();
							}}
						>
							<Trash2 /> Excluir
						</Button>
						<Button size="sm" variant="ghost" onClick={close}>
							Cancelar
						</Button>
					</div>
				</div>
			)}

			<SetInfo filled={filled} total={loadout.length} />

			{isUser && (
				<details className="group text-[12px]">
					<summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
						Notas do set
						{active.set.notes ? "" : " (vazio)"}
					</summary>
					<label htmlFor={notesId} className="sr-only">
						Notas do set {active.label}
					</label>
					<textarea
						id={notesId}
						key={active.id}
						defaultValue={active.set.notes ?? ""}
						onBlur={(e) => {
							if (e.target.value !== (active.set.notes ?? ""))
								setSetNotes(e.target.value);
						}}
						rows={3}
						maxLength={2000}
						placeholder="Rotação, consumíveis, prioridades de upgrade…"
						className="mt-1.5 w-full resize-y rounded-md border border-input bg-black/30 px-2.5 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
					/>
				</details>
			)}
		</div>
	);
}

function SetInfo({ filled, total }: { filled: number; total: number }) {
	const { active, builtins } = useApp();
	if (active.kind === "calc") {
		const locked = builtins.filter((b) => !b.available);
		return (
			<p className="text-[11px] leading-snug text-muted-foreground">
				Melhor item por slot pelos seus pesos e filtros.
				{locked.length > 0 &&
					` Sets embutidos (${locked.map((b) => b.preset.label).join(", ")}) a partir do nível ${Math.min(...locked.map((b) => b.preset.minLevel))}.`}
			</p>
		);
	}
	if (active.kind === "builtin") {
		const p = active.preset;
		return (
			<div className="text-[11px] leading-snug text-muted-foreground">
				<p>
					Embutido, somente leitura (duplique para editar). Fonte:{" "}
					<a
						href={p.source.url}
						target="_blank"
						rel="noreferrer"
						className="inline-flex items-center gap-0.5 text-gold underline-offset-2 hover:underline"
					>
						{p.source.name}
						<ExternalLink className="size-3" aria-hidden />
					</a>
					{p.source.phase ? ` · ${p.source.phase}` : ""} · {p.source.note}
				</p>
				{p.summary && <p className="text-foreground/80">{p.summary}</p>}
			</div>
		);
	}
	return (
		<p className="text-[11px] leading-snug text-muted-foreground">
			Set seu · {filled}/{total} slots preenchidos. Abra um slot para trocar ou
			limpar o item, ou use "Equipar no set" no detalhe do item. Slots vazios
			mostram a sugestão do calculado, mas não entram nos atributos.
		</p>
	);
}
