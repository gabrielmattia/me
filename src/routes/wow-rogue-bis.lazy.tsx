import { createLazyFileRoute } from "@tanstack/react-router";
import { WowRogueBisPage } from "@/components/wow-rogue-bis/page";

export const Route = createLazyFileRoute("/wow-rogue-bis")({
	component: WowRogueBisPage,
});
