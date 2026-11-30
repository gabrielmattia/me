import type { ErrorComponentProps } from "@tanstack/react-router";
import { WrbThemeScope } from "@/components/wow-rogue-bis/theme-scope";

export function WowRogueBisError({ error, reset }: ErrorComponentProps) {
	const message = error instanceof Error ? error.message : String(error);
	return (
		<WrbThemeScope>
			<main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
				<h1 className="font-display text-xl text-gold">Algo deu errado</h1>
				<p className="text-sm text-muted-foreground">
					A página encontrou um erro inesperado. Recarregar costuma resolver;
					suas listas ficam salvas no navegador.
				</p>
				<p className="w-full break-words rounded bg-black/30 p-2 font-mono text-xs text-muted-foreground">
					{message}
				</p>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={() => window.location.reload()}
						className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
					>
						Recarregar
					</button>
					<button
						type="button"
						onClick={reset}
						className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-white/5"
					>
						Tentar de novo
					</button>
				</div>
			</main>
		</WrbThemeScope>
	);
}
