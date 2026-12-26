import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/issues_/$issueId")({
	component: () => null,
});
