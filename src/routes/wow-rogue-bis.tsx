import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Rota antiga (já em produção): redirect permanente para /wow-itens,
 * preservando query string e hash.
 */
export const Route = createFileRoute("/wow-rogue-bis")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/wow-itens",
			search: location.search,
			hash: location.hash || undefined,
			statusCode: 301,
			replace: true,
		});
	},
});
