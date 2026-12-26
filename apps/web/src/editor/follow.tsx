import type { AgentEdit } from "@kubyx-studio/api/editor";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { FollowIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import { isBusy, useThreads } from "@/lib/overview";
import { type EditorSession, useSession } from "./session";

/** Long enough to see what happened, before the next file comes. */
const STAY = 1200;

/** The Thread, and everyone who works for it. */
function useFamily(threadId: string | null) {
	const threads = useThreads();
	return React.useMemo(() => {
		if (threadId === null) return null;
		const family = new Set([threadId]);
		// Those that work for others were always started later.
		for (const { id, parentId } of threads.toSorted(
			(a, b) => a.createdAt - b.createdAt,
		)) {
			if (parentId && family.has(parentId)) family.add(id);
		}
		return family;
	}, [threads, threadId]);
}

/**
 * Goes along with the agent: each file it writes opens, right where it writes. Without an open Thread, that's any agent of
 * the Project. Going somewhere else yourself ends it.
 */
export function FollowButton({
	session,
	threadId,
}: {
	session: EditorSession;
	threadId: string | null;
}) {
	const { isFollowing } = useSession(session);
	const threads = useThreads();
	const family = useFamily(threadId);
	const latest = React.useRef(family);
	latest.current = family;
	const [who, setWho] = React.useState<string | null>(null);

	React.useEffect(() => {
		if (!isFollowing) return;
		let waiting: AgentEdit | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let shownAt = 0;
		let shown = "";
		const show = async () => {
			timer = undefined;
			const edit = waiting;
			waiting = null;
			if (!edit) return;
			shownAt = Date.now();
			shown = edit.path;
			setWho(edit.threadId);
			await session.follow(edit);
		};
		const { unsubscribe } = api.editor.edits.subscribe(
			{ id: session.projectId },
			{
				onData: (edit) => {
					if (latest.current && !latest.current.has(edit.threadId)) return;
					waiting = edit;
					// More of the same file doesn't have to wait.
					const wait = edit.path === shown ? 150 : shownAt + STAY - Date.now();
					timer ??= setTimeout(() => void show(), Math.max(0, wait));
				},
			},
		);
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [session, isFollowing]);

	const thread = threads.find(({ id }) => id === (who ?? threadId));
	const isWorking = threads.some(
		(one) =>
			isBusy(one) &&
			one.projectId === session.projectId &&
			(!family || family.has(one.id)),
	);
	return (
		<button
			type="button"
			aria-pressed={isFollowing}
			title={
				isFollowing
					? "Stop following"
					: "Opens each file while an agent writes it"
			}
			onClick={() => session.setFollowing(!isFollowing)}
			className={cn(
				"text-muted-foreground hover:text-foreground hover:bg-hover aria-pressed:text-foreground aria-pressed:bg-selected text-2sm flex h-7 max-w-72 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 transition-colors duration-100",
				focusRing,
			)}
		>
			{isFollowing && isWorking ? (
				<PixelIcon name="working" />
			) : (
				<Icon icon={FollowIcon} size={15} />
			)}
			<span className="truncate">
				{!isFollowing
					? "Follow"
					: thread
						? `Following ${thread.title}`
						: "Following"}
			</span>
		</button>
	);
}
