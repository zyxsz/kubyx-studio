import type { Thread } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { ContextUsage } from "@kubyx-studio/ui/components/context-card";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { IssueStatusMark } from "@kubyx-studio/ui/components/issue";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import { StudioLink } from "@kubyx-studio/ui/components/studio-status";
import { ThreadHeader } from "@kubyx-studio/ui/components/thread-header";
import { TrailPeek } from "@kubyx-studio/ui/components/trail";
import { AloneIcon, SidePanelIcon } from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import { api, attempt } from "@/lib/api";
import { useOverviewPart, useThreadSummary, useThreads } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { useThreadStudio } from "@/lib/studios";
import { useThreadLinks } from "@/lib/thread-links";
import { marksOf, openStep } from "@/lib/trail";
import { useIssueOf } from "@/lib/work";
import { useThreadMenu } from "./thread-menu";

/** The title bar of the Thread that's open. */
export function ThreadBar({ threadId }: { threadId: string | null }) {
	const thread = useThreadSummary(threadId ?? "");
	return thread ? (
		<OpenThreadBar key={thread.id} thread={thread} />
	) : (
		<ThreadHeader />
	);
}

function OpenThreadBar({ thread }: { thread: Thread }) {
	const navigate = useNavigate();
	const studio = useThreadStudio(thread.id);
	const { items, dialogs } = useThreadMenu(thread);
	const { title, branch, tokens } = thread;
	const threads = useThreads();
	const known = useOverviewPart(({ threads }) =>
		Math.max(
			0,
			...threads
				.filter(({ model }) => model === thread.model)
				.map((one) => one.tokenLimit),
		),
	);
	const { openDelegate } = usePanelActions();
	const parent = threads.find(({ id }) => id === thread.parentId);
	// A model only says how much it holds after a turn. Until then, what it said in another Thread counts.
	const tokenLimit = Math.max(
		thread.tokenLimit,
		tokens > thread.tokenLimit ? 1_000_000 : 0,
		known,
	);
	const issue = useIssueOf(thread.id);
	const { parents, forkedFrom } = useThreadLinks(thread);
	return (
		<>
			<ThreadHeader
				title={title}
				media={
					thread.agent === "kubyx" && (
						<KubyxMark active={thread.status === "working"} />
					)
				}
				parents={parents}
				forkedFrom={forkedFrom}
				branch={branch ?? undefined}
				menu={items}
			>
				{parent && (
					<Button
						variant="secondary"
						title={`Go back to “${parent.title}”, with this sub-agent beside it`}
						onClick={() => {
							openDelegate(thread.id, parent.id);
							void navigate({
								to: "/threads/$threadId",
								params: { threadId: parent.id },
							});
						}}
					>
						<Icon icon={SidePanelIcon} size={14} />
						Beside the Thread
					</Button>
				)}
				{thread.alone && (
					<Button
						variant="ghost"
						title="It decides by itself, and nothing waits for you. Click when you’re back."
						onClick={() =>
							void attempt(
								api.thread.alone.mutate({ id: thread.id, on: false }),
							)
						}
						className="rounded-[9px] px-2 font-normal"
					>
						<Icon icon={AloneIcon} size={14} />
						Works alone
					</Button>
				)}
				{issue && (
					<Button
						variant="ghost"
						title={`Works on #${issue.number} ${issue.title}`}
						onClick={() =>
							void navigate({
								to: "/issues/$issueId",
								params: { issueId: issue.id },
							})
						}
						className="max-w-64 min-w-0 shrink rounded-[9px] px-2 font-normal"
					>
						<IssueStatusMark
							status={issue.status}
							isWorking={thread.status === "working"}
						/>
						<span className="tabular-nums">#{issue.number}</span>
						<span className="truncate @max-[760px]:hidden">{issue.title}</span>
					</Button>
				)}
				{studio && (
					<StudioLink
						name={studio.studio.name}
						state={studio.isWaiting ? "waiting" : studio.studio.state}
						title="See all Studios"
						onClick={() => void navigate({ to: "/studios" })}
					/>
				)}
				{thread.trail && (
					<TrailPeek
						title={thread.trail.title}
						marks={marksOf(thread.trail, thread)}
						onOpen={(index) => openStep(thread.id, index)}
					/>
				)}
				{tokens > 0 && (
					<ContextUsage
						tokens={tokens}
						limit={tokenLimit}
						load={() =>
							api.thread.context.query({ id: thread.id }).catch(() => null)
						}
					/>
				)}
			</ThreadHeader>
			{dialogs}
		</>
	);
}
