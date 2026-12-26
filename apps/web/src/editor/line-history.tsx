import type { LineChange } from "@kubyx-studio/api/editor";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { BranchIcon, ClaudeIcon, CodexIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import { formatWhen } from "@/lib/time";
import { type EditorSession, useSession } from "./session";

/** Who wrote the lines the cursor is in: agents in their Threads, and commits. */
export function LineHistory({
	session,
	onOpenThread,
	onClose,
}: {
	session: EditorSession;
	onOpenThread: (id: string) => void;
	onClose: () => void;
}) {
	const { active, status } = useSession(session);
	const [found, setFound] = React.useState<LineChange[] | null>(null);
	const box = React.useRef<HTMLDivElement>(null);
	const { from = status.line, to = from } = session.selection() ?? {};

	React.useEffect(() => {
		if (!active) return;
		let isCurrent = true;
		setFound(null);
		// Moving through the lines with the arrow keys shouldn't ask for each one.
		const timer = setTimeout(() => {
			api.editor.history
				.mutate({
					id: session.projectId,
					path: active,
					text: session.textOf(active),
					from,
					to,
				})
				.then(
					(next) => isCurrent && setFound(next),
					() => isCurrent && setFound([]),
				);
		}, 200);
		return () => {
			isCurrent = false;
			clearTimeout(timer);
		};
	}, [session, active, from, to]);
	React.useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			onClose();
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [onClose]);

	return (
		<div
			ref={box}
			role="dialog"
			aria-label="Who wrote this"
			data-slot="line-history"
			className="bg-popover shadow-float inset-ring-border animate-in fade-in slide-in-from-bottom-1 absolute right-3 bottom-9 z-20 flex max-h-90 w-92 flex-col rounded-2xl p-1.5 inset-ring duration-150"
		>
			<p className="text-soft px-2.5 pt-1.5 pb-1 text-xs tabular-nums">
				Who wrote {from === to ? `line ${from}` : `lines ${from}–${to}`}
			</p>
			{found === null && (
				<div className="grid h-16 place-items-center">
					<Spinner />
				</div>
			)}
			{found?.length === 0 && (
				<p className="text-muted-foreground text-2sm px-2.5 pt-1 pb-2.5 text-pretty">
					Nobody the app knows of. It isn’t in a commit yet, and no agent in the
					app wrote it.
				</p>
			)}
			<div className="min-h-0 overflow-y-auto">
				{found?.map((change) => {
					const isThread = change.kind === "thread";
					const inside = (
						<>
							<Icon
								icon={
									!isThread
										? BranchIcon
										: change.provider === "claude"
											? ClaudeIcon
											: CodexIcon
								}
								size={15}
								className="text-muted-foreground mt-0.5 shrink-0"
							/>
							<span className="min-w-0 flex-1">
								<span className="text-2sm block truncate">{change.title}</span>
								<span className="text-soft block truncate text-xs tabular-nums">
									{isThread
										? "An agent in this Thread"
										: `${change.author} · ${change.hash.slice(0, 7)}`}
									{` · ${formatWhen(change.at)}`}
								</span>
							</span>
						</>
					);
					const row = "flex w-full gap-2.5 rounded-lg px-2.5 py-1.5 text-left";
					return isThread ? (
						<button
							key={change.threadId}
							type="button"
							title="Open this Thread"
							onClick={() => onOpenThread(change.threadId)}
							className={cn(row, "hover:bg-selected cursor-pointer", focusRing)}
						>
							{inside}
						</button>
					) : (
						<div key={change.hash} title={change.title} className={row}>
							{inside}
						</div>
					);
				})}
			</div>
		</div>
	);
}
