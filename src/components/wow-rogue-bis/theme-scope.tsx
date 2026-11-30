import type React from "react";
import { useEffect } from "react";

/**
 * Wrapper que ativa o tema do Shadow Ledger só nesta rota.
 * - `.wrb-theme` liga as variáveis via `html:has(.wrb-theme)` (wrb.css), o que
 *   cobre também os portals do radix renderizados no body.
 * - `.dark` no wrapper habilita as variantes `dark:` (custom-variant `.dark *`)
 *   no SSR; para os portals (filhos diretos do body) a classe é posta no body
 *   enquanto a rota está montada.
 */
export function WrbThemeScope({ children }: { children: React.ReactNode }) {
	useEffect(() => {
		const body = document.body;
		if (body.classList.contains("dark")) return;
		body.classList.add("dark");
		return () => body.classList.remove("dark");
	}, []);

	return <div className="wrb-theme dark min-h-dvh">{children}</div>;
}
