import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/places_/$placeId")({
	component: () => null,
});
