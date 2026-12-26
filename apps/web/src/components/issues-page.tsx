import type { IssueSummary, Plan } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { IssueRow, PlanProgress } from "@kubyx-studio/ui/components/issue";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	Page,
	PageHeader,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PlanCard } from "@kubyx-studio/ui/components/plan-card";
import { AgentIcon } from "@kubyx-studio/ui/components/provider-icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { AddIcon, IssueIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { Reorder, useDragControls } from "motion/react";
import * as React from "react";
import { useThreads } from "@/lib/overview";
import {
	blockersOf,
	changeIssue,
	isClosed,
	isForAgents,
	useIsWorkReady,
	usePrepareThread,
	useWork,
	useWorkOnPlan,
} from "@/lib/work";
import { NewIssue, PlanDialog } from "./issue-dialogs";
import { IssuesView } from "./issues-view";

/** The Thread that's on it, or was last. */
function Agent({ threadId }: { threadId: string }) {
	const threads = useThreads();
	const navigate = useNavigate();
	const thread = threads.find(({ id }) => id === threadId);
	if (!thread) return null;
	return (
		<button
			type="button"
			title={thread.title}
			onClick={() =>
				void navigate({ to: "/threads/$threadId", params: { threadId } })
			}
			className="text-muted-foreground hover:text-foreground hover:bg-selected flex h-6 max-w-44 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs transition-colors duration-100"
		>
			<AgentIcon
				provider={thread.provider}
				isKubyx={thread.agent === "kubyx"}
			/>
			<span className="truncate">{thread.title}</span>
		</button>
	);
}

function Row({
	issue,
	plan,
	onGrab,
}: {
	issue: IssueSummary;
	/** Which plan it's in, where that isn't clear. */
	plan?: string;
	onGrab?: (event: React.PointerEvent) => void;
}) {
	const { issues } = useWork();
	const threads = useThreads();
	const navigate = useNavigate();
	const { id, threadId } = issue;
	return (
		<IssueRow
			{...issue}
			isWorking={threads.some(
				(thread) => thread.id === threadId && thread.status === "working",
			)}
			blockedBy={blockersOf(issue, issues).map(({ number }) => number)}
			aside={
				plan ? (
					<span className="text-soft pointer-events-none max-w-48 truncate text-xs">
						{plan}
					</span>
				) : (
					threadId && <Agent threadId={threadId} />
				)
			}
			onGrab={onGrab}
			onOpen={() =>
				void navigate({ to: "/issues/$issueId", params: { issueId: id } })
			}
		/>
	);
}

function MovableRow({
	issue,
	onDrop,
}: {
	issue: IssueSummary;
	onDrop: () => void;
}) {
	const controls = useDragControls();
	return (
		<Reorder.Item
			as="div"
			value={issue.id}
			dragListener={false}
			dragControls={controls}
			onDragEnd={onDrop}
			whileDrag={{ backgroundColor: "#26252b", zIndex: 1 }}
			className="relative first:rounded-t-2xl last:rounded-b-2xl"
		>
			<Row issue={issue} onGrab={(event) => controls.start(event)} />
		</Reorder.Item>
	);
}

/** Open issues in the order agents take them. Dragging one changes it. Closed ones are folded away. */
export function IssueList({ issues }: { issues: IssueSummary[] }) {
	const open = issues.filter((issue) => !isClosed(issue));
	const closed = issues.filter(isClosed);
	const [showsClosed, setShowsClosed] = React.useState(false);
	const ids = open.map(({ id }) => id);
	const key = ids.join();
	const [order, setOrder] = React.useState(ids);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the server has the last word.
	React.useEffect(() => setOrder(ids), [key]);
	const shown = order.flatMap(
		(id) => open.find((issue) => issue.id === id) ?? [],
	);
	return (
		<div className="inset-ring-divider rounded-2xl bg-[#1c1b20] inset-ring">
			<Reorder.Group
				as="div"
				axis="y"
				values={order}
				onReorder={setOrder}
				className="divide-divider flex flex-col divide-y"
			>
				{shown.map((issue) => (
					<MovableRow
						key={issue.id}
						issue={issue}
						onDrop={() => {
							const next = order[order.indexOf(issue.id) + 1] ?? null;
							if (order.join() !== key) {
								void changeIssue({ id: issue.id, before: next });
							}
						}}
					/>
				))}
			</Reorder.Group>
			{closed.length > 0 && (
				<div
					className={cn(
						"flex flex-col",
						open.length > 0 && "border-divider border-t",
					)}
				>
					<Button
						variant="ghost"
						className="h-9 justify-start rounded-2xl px-6 font-normal"
						onClick={() => setShowsClosed(!showsClosed)}
					>
						{showsClosed ? "Hide" : "Show"} {closed.length} closed
					</Button>
					{showsClosed &&
						closed.map((issue) => <Row key={issue.id} issue={issue} />)}
				</div>
			)}
			{issues.length === 0 && (
				<p className="text-soft px-6 py-3.5 text-sm">No issues in it yet.</p>
			)}
		</div>
	);
}

const countOf = (issues: IssueSummary[]) => ({
	done: issues.filter(isClosed).length,
	total: issues.length,
});

/** A brief's first line of plain text. */
const firstLine = (brief: string) =>
	brief
		.split("\n")
		.map((line) => line.replace(/^[#>*\-\s]+|[*`_]/g, "").trim())
		.find(Boolean);

/** Nobody but the user can go on with these. */
const isForUser = ({ status }: IssueSummary) =>
	status === "needs-info" || status === "ready-for-human";

/** What holds agents up, from all plans together. */
function WaitingForYou({
	issues,
	plans,
}: {
	issues: IssueSummary[];
	plans: Plan[];
}) {
	const [showsAll, setShowsAll] = React.useState(false);
	const shown = showsAll ? issues : issues.slice(0, 4);
	return (
		<PageSection title="Waits for you" count={issues.length}>
			{shown.map((issue) => (
				<Row
					key={issue.id}
					issue={issue}
					plan={plans.find(({ id }) => id === issue.planId)?.title}
				/>
			))}
			{issues.length > shown.length && (
				<Button
					variant="ghost"
					className="h-9 justify-start rounded-2xl px-6 font-normal"
					onClick={() => setShowsAll(true)}
				>
					Show {issues.length - shown.length} more
				</Button>
			)}
		</PageSection>
	);
}

/** Plans side by side, each with just enough to know how it's going. */
function PlanGrid({ title, plans }: { title: string; plans: Plan[] }) {
	const { issues } = useWork();
	const threads = useThreads();
	const navigate = useNavigate();
	const workOn = useWorkOnPlan();
	if (plans.length === 0) return null;
	return (
		<section className="flex flex-col gap-2.5">
			<h2 className="text-2sm flex items-baseline gap-2 px-1 font-medium">
				{title}
				<span className="text-soft font-normal tabular-nums">
					{plans.length}
				</span>
			</h2>
			<div className="grid grid-cols-2 gap-3">
				{plans.map((plan) => {
					const own = issues.filter(({ planId }) => planId === plan.id);
					const current = own.find(({ status }) => status === "in-progress");
					const next = own.find(
						(issue) =>
							issue.status === "ready-for-agent" &&
							blockersOf(issue, issues).length === 0,
					);
					const forUser = own.filter(isForUser).length;
					const busy = threads.filter(
						({ id, status }) =>
							status === "working" &&
							(id === plan.threadId ||
								own.some(
									(issue) =>
										issue.threadId === id && issue.status === "in-progress",
								)),
					);
					return (
						<PlanCard
							key={plan.id}
							title={plan.title}
							kind={plan.kind}
							brief={firstLine(plan.brief)}
							statuses={own.map(({ status }) => status)}
							next={
								current
									? `Now #${current.number} ${current.title}`
									: next
										? `Next #${next.number} ${next.title}`
										: forUser > 0 && "Waits for you"
							}
							agents={busy.slice(0, 4).map(({ id, provider, agent, title }) => (
								<span
									key={id}
									title={title}
									className="text-foreground flex items-center gap-1.5"
								>
									<PixelIcon name="working" />
									<AgentIcon provider={provider} isKubyx={agent === "kubyx"} />
								</span>
							))}
							onOpen={() =>
								void navigate({
									to: "/issues/plan/$planId",
									params: { planId: plan.id },
								})
							}
						>
							{own.some(isForAgents) && busy.length === 0 && (
								<Button
									variant="secondary"
									size="sm"
									onClick={() => void workOn(plan)}
								>
									Work on it
								</Button>
							)}
						</PlanCard>
					);
				})}
			</div>
		</section>
	);
}

/** Everything there is to do in the Project, plan by plan. */
export function IssuesPage() {
	const { plans, issues } = useWork();
	const isReady = useIsWorkReady();
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const [kind, setKind] = React.useState<"all" | "feature" | "work">("all");
	const [showsFinished, setShowsFinished] = React.useState(false);
	const [adding, setAdding] = React.useState<"issue" | "plan">();
	const dialogs = (
		<>
			<NewIssue
				open={adding === "issue"}
				planId={null}
				onClose={() => setAdding(undefined)}
			/>
			<PlanDialog
				open={adding === "plan"}
				onClose={() => setAdding(undefined)}
			/>
		</>
	);
	if (!isReady) return <Loading title="Opening the issues" />;
	if (plans.length + issues.length === 0) {
		return (
			<Empty>
				<EmptyMedia icon={IssueIcon} />
				<EmptyHeader>
					<EmptyTitle>Nothing to do yet</EmptyTitle>
					<EmptyDescription>
						Tell an agent what you have in mind, and it makes a plan with
						issues. Later, another one works through them.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button
						onClick={() =>
							void prepare({
								text: "Make a plan with issues for this, and ask me first if something isn’t clear: ",
							})
						}
					>
						Plan with an agent
					</Button>
					<Button variant="secondary" onClick={() => setAdding("plan")}>
						New plan
					</Button>
					<Button variant="ghost" onClick={() => setAdding("issue")}>
						New issue
					</Button>
				</EmptyContent>
				{dialogs}
			</Empty>
		);
	}
	const inPlan = (id: string | null) =>
		issues.filter(({ planId }) => planId === id);
	const isOver = ({ id }: Plan) => {
		const own = inPlan(id);
		return own.length > 0 && own.every(isClosed);
	};
	const loose = inPlan(null);
	const waiting = issues.filter(isForUser);
	const shown = plans.filter((plan) => kind === "all" || plan.kind === kind);
	const finished = shown.filter(isOver);
	const going = shown.filter(
		(plan) =>
			!isOver(plan) &&
			inPlan(plan.id).some(
				(issue) => issue.status === "in-progress" || isClosed(issue),
			),
	);
	const later = shown.filter(
		(plan) => !finished.includes(plan) && !going.includes(plan),
	);
	const open = issues.filter((issue) => !isClosed(issue)).length;
	return (
		<Page>
			<PageHeader
				title="Issues"
				detail={`${open} open in ${plans.length} ${plans.length === 1 ? "plan" : "plans"}`}
			>
				<IssuesView />
				<Button variant="secondary" onClick={() => setAdding("plan")}>
					New plan
				</Button>
				<Button onClick={() => setAdding("issue")}>
					<Icon icon={AddIcon} size={14} />
					New issue
				</Button>
			</PageHeader>
			{waiting.length > 0 && <WaitingForYou issues={waiting} plans={plans} />}
			{plans.length > 6 && (
				<SegmentedControl
					aria-label="Which plans"
					value={kind}
					onValueChange={(next) => setKind(next as typeof kind)}
					className="-mb-3"
				>
					<SegmentedControlItem value="all" className="px-3">
						All
					</SegmentedControlItem>
					<SegmentedControlItem value="feature" className="px-3">
						Features
					</SegmentedControlItem>
					<SegmentedControlItem value="work" className="px-3">
						Plans
					</SegmentedControlItem>
				</SegmentedControl>
			)}
			<PlanGrid title="Going on" plans={going} />
			<PlanGrid title={going.length > 0 ? "Later" : "Plans"} plans={later} />
			{finished.length > 0 && (
				<div className="flex flex-col gap-4">
					<Button
						variant="ghost"
						className="-ml-2.5 w-fit"
						onClick={() => setShowsFinished(!showsFinished)}
					>
						{showsFinished ? "Hide" : "Show"} {finished.length} finished
					</Button>
					{showsFinished && <PlanGrid title="Finished" plans={finished} />}
				</div>
			)}
			{loose.length > 0 && (
				<section className="flex flex-col gap-2.5">
					<h2 className="px-1 text-base font-medium">Without a plan</h2>
					<IssueList issues={loose} />
				</section>
			)}
			{dialogs}
		</Page>
	);
}

/** One plan: its brief, and its issues in order. */
export function PlanPage({ id }: { id: string }) {
	const { plans, issues } = useWork();
	const isReady = useIsWorkReady();
	const navigate = useNavigate();
	const workOn = useWorkOnPlan();
	const [open, setOpen] = React.useState<"edit" | "issue">();
	const plan = plans.find((one) => one.id === id);
	const goBack = () => void navigate({ to: "/issues" });
	if (!plan) {
		return isReady ? (
			<Empty>
				<EmptyMedia icon={IssueIcon} />
				<EmptyHeader>
					<EmptyTitle>This plan is gone</EmptyTitle>
				</EmptyHeader>
				<Button variant="secondary" onClick={goBack}>
					All issues
				</Button>
			</Empty>
		) : (
			<Loading title="Opening the plan" />
		);
	}
	const own = issues.filter(({ planId }) => planId === id);
	const close = () => setOpen(undefined);
	return (
		<Page>
			<PageHeader
				back={{ label: "Issues", onClick: goBack }}
				title={plan.title}
				detail={plan.kind === "feature" ? "Feature" : "Plan"}
			>
				{own.length > 0 && <PlanProgress {...countOf(own)} className="w-24" />}
				<IssuesView planId={id} />
				<Button variant="ghost" onClick={() => setOpen("edit")}>
					Edit
				</Button>
				<Button variant="secondary" onClick={() => setOpen("issue")}>
					New issue
				</Button>
				<Button
					disabled={!own.some(isForAgents)}
					title={
						own.some(isForAgents)
							? undefined
							: "There’s nothing in it that an agent can do right now"
					}
					onClick={() => void workOn(plan)}
				>
					Work on it
				</Button>
			</PageHeader>
			{plan.brief ? (
				<Markdown className="text-prose px-1 text-sm select-text">
					{plan.brief}
				</Markdown>
			) : (
				<p className="text-soft px-1 text-sm">
					It has no brief yet. Say what the goal is, how to go about it, and
					what it depends on. Every agent that works on it reads that first.
				</p>
			)}
			<IssueList issues={own} />
			<PlanDialog open={open === "edit"} plan={plan} onClose={close} />
			<NewIssue open={open === "issue"} planId={id} onClose={close} />
		</Page>
	);
}
