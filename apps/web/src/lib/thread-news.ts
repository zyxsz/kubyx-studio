import type { ThreadStatus } from "@kubyx-studio/api/contract";
import { dismiss, notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { alertUser } from "./desktop";
import { useThreads } from "./overview";

/** Says when a Thread you're not looking at finishes, or needs you. */
export function useThreadNews(
	currentId: string | null,
	/** Shows a sub-agent beside the Thread it works for. */
	onOpenDelegate: (id: string, parentId: string) => void,
) {
	const threads = useThreads();
	const navigate = useNavigate();
	const openDelegate = React.useRef(onOpenDelegate);
	openDelegate.current = onOpenDelegate;
	const before = React.useRef<Map<string, ThreadStatus>>(null);
	const told = React.useRef<Map<string, string | undefined>>(null);
	// What an agent wanted to be noticed. It's shown wherever the user is, also in its own Thread.
	React.useEffect(() => {
		const known = told.current;
		told.current = new Map(threads.map(({ id, alert }) => [id, alert?.id]));
		if (!known) return;
		for (const { id, alert } of threads) {
			if (!alert || known.get(id) === alert.id) continue;
			void alertUser(alert.title, alert.text).catch(() => {});
			notify(
				{
					title: alert.title,
					description: alert.text,
					action: {
						label: "Open",
						onClick: () =>
							void navigate({
								to: "/threads/$threadId",
								params: { threadId: id },
							}),
					},
				},
				{ id: `alert-${id}`, stays: true },
			);
		}
	}, [threads, navigate]);
	React.useEffect(() => {
		if (!currentId) return;
		dismiss(`thread-${currentId}`);
		dismiss(`alert-${currentId}`);
	}, [currentId]);
	React.useEffect(() => {
		const known = before.current;
		before.current = new Map(threads.map(({ id, status }) => [id, status]));
		if (!known) return;
		for (const { id, parentId, title, status } of threads) {
			const previous = known.get(id);
			if (!previous || previous === status) continue;
			if (previous === "needs-you") dismiss(`thread-${id}`);
			if (status === "needs-you") {
				void alertUser(title, "Waiting for you").catch(() => {});
			}
			if (id === currentId) continue;
			if (status !== "done" && status !== "needs-you") continue;
			// Its own Thread already says what a sub-agent does.
			if (parentId && (status === "done" || parentId === currentId)) continue;
			notify(
				{
					kind: status === "done" ? "success" : "warning",
					title,
					description: status === "done" ? "Finished" : "Waiting for you",
					action: {
						label: "Open",
						onClick: () => {
							if (parentId) openDelegate.current(id, parentId);
							void navigate({
								to: "/threads/$threadId",
								params: { threadId: parentId ?? id },
							});
						},
					},
				},
				// The agent can't go on without the user, so this one doesn't go away by itself.
				{ id: `thread-${id}`, stays: status === "needs-you" },
			);
		}
	}, [threads, currentId, navigate]);
}
