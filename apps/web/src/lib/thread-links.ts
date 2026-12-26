import { useNavigate } from "@tanstack/react-router";
import type * as React from "react";
import { useThreads } from "./overview";
import type { QuietThread } from "./overview-store";

/** A right click on a sub-agent, or a click with Ctrl, opens its Thread on its own, instead of beside the one it works for. */
export function useOpenWhole() {
	const navigate = useNavigate();
	return (threadId: string) => (event: React.MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
		void navigate({ to: "/threads/$threadId", params: { threadId } });
	};
}

/** The Threads that this one belongs to: whom it works for, and what it's a copy of. */
export function useThreadLinks({ parentId, forkedFrom }: QuietThread) {
	const threads = useThreads();
	const navigate = useNavigate();
	const find = (id: string | null) => threads.find((one) => one.id === id);
	const toLead = ({ id, title }: QuietThread) => ({
		id,
		title,
		onClick: () =>
			void navigate({ to: "/threads/$threadId", params: { threadId: id } }),
	});
	const above = (id: string | null): QuietThread[] => {
		const thread = find(id);
		return thread ? [...above(thread.parentId), thread] : [];
	};
	const original = find(forkedFrom);
	return {
		parents: above(parentId).map(toLead),
		forkedFrom: original && toLead(original),
	};
}
