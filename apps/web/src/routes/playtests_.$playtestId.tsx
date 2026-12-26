import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/playtests_/$playtestId")({
	component: () => null,
});
