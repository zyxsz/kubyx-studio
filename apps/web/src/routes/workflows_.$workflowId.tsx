import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/workflows_/$workflowId")({
	component: () => null,
});
