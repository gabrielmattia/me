import { createFileRoute } from "@tanstack/react-router";
import { WowRogueBisError } from "@/components/wow-rogue-bis/route-error";
import wrbCss from "@/components/wow-rogue-bis/wrb.css?url";

export const Route = createFileRoute("/wow-rogue-bis")({
	head: () => ({
		meta: [
			{ name: "theme-color", content: "#14151c" },
			{ title: "Shadow Ledger — Sub Rogue BiS (WoW Forever)" },
			{
				name: "description",
				content:
					"Melhores itens por slot para Rogue Subtlety PvE no WoW Forever, ranqueados por stat weights.",
			},
		],
		links: [
			{ rel: "preconnect", href: "https://fonts.googleapis.com" },
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Manrope:wght@400;500;600;700&display=swap",
			},
			{ rel: "stylesheet", href: wrbCss },
		],
	}),
	errorComponent: WowRogueBisError,
});
