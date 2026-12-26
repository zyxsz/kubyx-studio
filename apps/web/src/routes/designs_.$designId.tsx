import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/designs_/$designId")({
	component: () => null,
});
