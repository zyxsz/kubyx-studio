import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/issues_/plan/$planId")({
	component: () => null,
});
