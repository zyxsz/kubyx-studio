import { createFileRoute } from "@tanstack/react-router";

// The Shell draws every page, so the window around them never restarts. See __root.tsx.
export const Route = createFileRoute("/")({ component: () => null });
