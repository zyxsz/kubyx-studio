import { providers } from "@kubyx-studio/api/contract";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { Peek } from "@kubyx-studio/ui/components/peek";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import {
	ProjectSwitcher,
	Sidebar,
	SidebarBody,
	SidebarContent,
	SidebarDrawer,
	SidebarFooter,
	SidebarItem,
	SidebarSection,
	SidebarSpace,
	ThreadItem,
	ThreadList,
} from "@kubyx-studio/ui/components/sidebar";
import { Usage } from "@kubyx-studio/ui/components/usage";
import { UsageBreakdown } from "@kubyx-studio/ui/components/usage-breakdown";
import {
	NewThreadIcon,
	RestoreIcon,
	SettleIcon,
} from "@kubyx-studio/ui/lib/icons";
import { Link, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useBegun } from "@/lib/drafts";
import { isBusy, useOverview, useProject, useThreads } from "@/lib/overview";
import type { QuietThread } from "@/lib/overview-store";
import { formatReset } from "@/lib/time";
import { plansOf } from "@/lib/usage";
import { useWork } from "@/lib/work";
import { WayRow } from "@/new-project/way-card";
import { ProjectImage, ProjectsDialog } from "./projects-dialog";
import { ThreadContextMenu } from "./thread-menu";

function Projects() {
	const { places } = useOverview();
	const threads = useThreads();
	const project = useProject();
	const [isOpen, setIsOpen] = React.useState(false);
	const own = threads.filter(({ projectId }) => projectId === project?.id);
	const count = own.filter(({ parentId }) => !parentId).length;
	const working = own.filter(({ status }) => status === "working").length;
	const isAsking = own.some(({ status }) => status === "needs-you");
	return (
		<>
			<ProjectSwitcher
				name={project?.name ?? "No Project"}
				title="All Projects"
				aria-haspopup="dialog"
				onClick={() => setIsOpen(true)}
				detail={
					!project ? (
						"Open a folder to start"
					) : isAsking ? (
						<>
							<PixelIcon name="needs-you" />
							Waiting for you
						</>
					) : working > 0 ? (
						<>
							<PixelIcon name="working" />
							{working} {working === 1 ? "agent works" : "agents work"}
						</>
					) : (
						`${count} ${count === 1 ? "Thread" : "Threads"}`
					)
				}
				image={<ProjectImage places={places} id={project?.id} />}
			/>
			<ProjectsDialog open={isOpen} onOpenChange={setIsOpen} />
		</>
	);
}

/** Long enough to see that it's done, before it moves to the other list. */
const JUST_DONE = 5000;

/** Threads that finished a moment ago. */
function useJustDone(threads: QuietThread[]) {
	const [seen, setSeen] = React.useState(() => ({
		threads,
		until: new Map<string, number>(),
	}));
	let { until } = seen;
	if (seen.threads !== threads) {
		const finished = threads.filter(
			({ id, status }) =>
				status === "done" &&
				seen.threads.some((before) => before.id === id && isBusy(before)),
		);
		if (finished.length > 0) {
			until = new Map([
				...until,
				...finished.map(({ id }) => [id, Date.now() + JUST_DONE] as const),
			]);
		}
		// Known before anything is drawn, so the row never jumps to the other list first.
		setSeen({ threads, until });
	}
	React.useEffect(() => {
		if (until.size === 0) return;
		const timer = setTimeout(
			() =>
				setSeen((before) => ({
					...before,
					until: new Map(
						[...before.until].filter(([, end]) => end > Date.now()),
					),
				})),
			Math.max(0, Math.min(...until.values()) - Date.now()) + 10,
		);
		return () => clearTimeout(timer);
	}, [until]);
	return until;
}

function Threads({ threadId }: { threadId: string | null }) {
	const navigate = useNavigate();
	const threads = useThreads();
	const project = useProject();
	const { issues } = useWork();
	const begun = useBegun();
	const all = threads.filter(({ projectId }) => projectId === project?.id);
	// A Thread also needs you when one of its sub-agents does, or one of theirs.
	const above = (id: string | null): string[] => {
		const thread = all.find((one) => one.id === id);
		return thread ? [thread.id, ...above(thread.parentId)] : [];
	};
	const asking = new Set(
		all.flatMap(({ status, parentId }) =>
			status === "needs-you" ? above(parentId) : [],
		),
	);
	const mine = all
		.filter(({ parentId }) => parentId === null)
		.map((thread) =>
			asking.has(thread.id)
				? { ...thread, status: "needs-you" as const }
				: thread,
		);
	const justDone = useJustDone(threads);
	const isWorking = (thread: QuietThread) =>
		isBusy(thread) || (justDone.has(thread.id) && !thread.settledAt);
	const working = mine.filter(isWorking);
	const rest = mine.filter((thread) => !isWorking(thread));
	const done = rest.filter(({ settledAt }) => settledAt === null);
	const settled = rest.filter(({ settledAt }) => settledAt !== null);

	const issueOf = (id: string) => {
		const issue = issues.find(
			({ threadId, status }) => threadId === id && status === "in-progress",
		);
		return issue && `#${issue.number} ${issue.title}`;
	};

	const originalOf = ({ forkedFrom }: QuietThread) => {
		const original = all.find(({ id }) => id === forkedFrom);
		return (
			original && {
				title: original.title,
				onClick: () =>
					void navigate({
						to: "/threads/$threadId",
						params: { threadId: original.id },
					}),
			}
		);
	};

	const row = (action?: "settle" | "restore") => (thread: QuietThread) => (
		<ThreadContextMenu thread={thread}>
			<ThreadItem
				provider={thread.provider}
				isKubyx={thread.agent === "kubyx"}
				forkedFrom={originalOf(thread)}
				branch={thread.branch ?? undefined}
				issue={issueOf(thread.id)}
				status={thread.status}
				since={thread.statusSince}
				justDone={isWorking(thread) && !isBusy(thread)}
				hasDraft={begun.has(thread.id)}
				reason={
					thread.reason === "limit"
						? "Waiting for the usage limit"
						: thread.reason === "delegates"
							? "Waiting for sub-agents"
							: thread.reason === "studio"
								? "Working in Studio"
								: thread.reason === "jobs"
									? "Running in the background"
									: undefined
				}
				aria-current={thread.id === threadId ? "page" : undefined}
				render={
					<Link to="/threads/$threadId" params={{ threadId: thread.id }} />
				}
				action={
					action && {
						icon: action === "settle" ? SettleIcon : RestoreIcon,
						label: action === "settle" ? "Settle" : "Bring back",
						onClick: () =>
							void attempt(
								api.thread.settle.mutate({
									id: thread.id,
									settled: action === "settle",
								}),
							),
					}
				}
			>
				{thread.title}
			</ThreadItem>
		</ThreadContextMenu>
	);

	if (mine.length === 0) {
		return (
			<SidebarContent>
				<SidebarSection title="Threads">
					<p className="text-faint text-2sm px-[11px] text-pretty">
						Every conversation with an agent shows up here.
					</p>
				</SidebarSection>
			</SidebarContent>
		);
	}
	return (
		<SidebarBody
			// Another Project has other Threads. Nothing glides between them.
			key={project?.id}
			comets={all.filter(({ status }) => status === "working").length}
		>
			<SidebarContent className="flex-initial">
				<SidebarSection
					title="Done"
					count={done.length}
					empty={done.length === 0}
				>
					<ThreadList threads={done}>{row("settle")}</ThreadList>
				</SidebarSection>
			</SidebarContent>
			<SidebarSpace />
			{/* Always in sight at the bottom. Only the finished ones scroll away. */}
			<SidebarContent className="max-h-1/2 flex-none">
				<SidebarSection
					title="Working"
					count={working.length}
					empty={working.length === 0}
				>
					<ThreadList threads={working}>{row()}</ThreadList>
				</SidebarSection>
			</SidebarContent>
			<SidebarDrawer
				title="Settled"
				count={settled.length}
				defaultOpen={settled.some(({ id }) => id === threadId)}
			>
				<ThreadList threads={settled}>{row("restore")}</ThreadList>
			</SidebarDrawer>
		</SidebarBody>
	);
}

/** The pages that aren't a Thread. */
export type PageName =
	| "issues"
	| "designs"
	| "design-kit"
	| "3d"
	| "places"
	| "playtests"
	| "studios"
	| "memory"
	| "memory-review"
	| "workflows";

export function AppSidebar({
	threadId,
	page,
	top,
}: {
	threadId: string | null;
	/** Which page is open instead of a Thread. */
	page?: PageName;
	/** Sits in the title bar, above the Project. */
	top: React.ReactNode;
}) {
	const { usage } = useOverview();
	const plans = plansOf(usage);
	const project = useProject();
	const navigate = useNavigate();
	const begun = useBegun();
	return (
		<Sidebar>
			<div
				data-tauri-drag-region
				className="-mx-2.5 flex h-11 shrink-0 items-center pl-3.5"
			>
				{top}
			</div>
			<Projects />
			<nav className="flex flex-col pt-2.5">
				<SidebarItem
					icon={NewThreadIcon}
					hint={<Kbd plain>Ctrl N</Kbd>}
					hasDraft={begun.has(`new-${project?.id}`)}
					disabled={!project}
					aria-current={
						project && threadId === null && !page ? "page" : undefined
					}
					onClick={() => void navigate({ to: "/" })}
				>
					New Thread
				</SidebarItem>
			</nav>
			<Threads threadId={threadId} />
			{/* The start page and the 3D page have a card for it. */}
			{(threadId || (page && page !== "3d")) && <WayRow />}
			{plans.length > 0 && (
				<SidebarFooter className="px-0 pt-1.5">
					<Peek
						label="How much of your plans is used"
						side="right"
						onOpen={() =>
							void api.settings.refreshUsage.mutate().catch(() => {})
						}
						card={<UsageBreakdown plans={plans} />}
						className="h-auto w-full flex-col items-stretch gap-2 rounded-xl px-[11px] py-2 text-left"
						cardClassName="w-84 p-4"
					>
						{providers.map((provider) => {
							const plan = usage[provider];
							return (
								plan && (
									<Usage
										key={provider}
										provider={provider}
										used={plan.used}
										resets={plan.resetsAt ? formatReset(plan.resetsAt) : ""}
									/>
								)
							);
						})}
					</Peek>
				</SidebarFooter>
			)}
		</Sidebar>
	);
}
