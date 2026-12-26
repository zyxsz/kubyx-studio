import type { MemoryState } from "@kubyx-studio/api/contract";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api } from "./api";
import { MemoryContext } from "./contexts";
import { isBusy, useProject, useThreads } from "./overview";
import type { QuietThread } from "./overview-store";

/** Keeps what agents remember about the open Project up to date. */
export function MemoryProvider({ children }: { children: React.ReactNode }) {
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{
		id: string;
		state: MemoryState;
	}>();
	React.useEffect(() => {
		if (!id) return;
		const { unsubscribe } = api.memory.watch.subscribe(
			{ id },
			{ onData: (state) => setFound({ id, state }) },
		);
		return unsubscribe;
	}, [id]);
	useReviewNews(found && found.id === id ? found : undefined);
	return (
		<MemoryContext value={found && found.id === id ? found.state : null}>
			{children}
		</MemoryContext>
	);
}

/** Every note is covered, and the agent doesn't improve its suggestions anymore. */
export const isReady = (
	sync: MemoryState["sync"] | undefined,
	threads: QuietThread[],
) =>
	Boolean(sync && sync.covered >= sync.total) &&
	!threads.some((thread) => thread.id === sync?.threadId && isBusy(thread));

/** Its Thread settles by itself, so this says that the suggestions are ready. */
function useReviewNews(found: { id: string; state: MemoryState } | undefined) {
	const threads = useThreads();
	const navigate = useNavigate();
	const before = React.useRef<{ id: string; isComplete: boolean }>(null);
	const sync = found?.state.sync;
	const isComplete = isReady(sync, threads);
	const id = found?.id;
	const kept = sync?.kept ?? 0;
	React.useEffect(() => {
		if (!id) return;
		const last = before.current;
		before.current = { id, isComplete };
		if (!isComplete || last?.id !== id || last.isComplete) return;
		notify({
			kind: "success",
			title: `${kept} ${kept === 1 ? "memory" : "memories"} to look at`,
			description: "Opus went through all of Claude’s notes.",
			action: {
				label: "Review",
				onClick: () => void navigate({ to: "/memory/review" }),
			},
		});
	}, [id, isComplete, kept, navigate]);
}

/** `null` until the server answered. */
export const useMemory = () => React.use(MemoryContext);
