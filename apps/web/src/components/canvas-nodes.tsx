import type {
	IssueSummary,
	Plan,
	Shown,
	Thread,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	type CanvasAgent,
	CanvasIssue,
	CanvasOrchestrator,
	CanvasPlan,
	CanvasSlot,
	CanvasThread,
} from "@kubyx-studio/ui/components/canvas";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	SidePanelCanvas,
	SidePanelHeader,
} from "@kubyx-studio/ui/components/side-panel";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import {
	CloseIcon,
	OpenOutsideIcon,
	PlayIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import {
	BaseEdge,
	type Edge,
	EdgeLabelRenderer,
	type EdgeProps,
	getBezierPath,
	Handle,
	type Node,
	type NodeProps,
	NodeResizer,
	Position,
	useInternalNode,
	useViewportStore,
} from "@xyflow/react";
import * as React from "react";
import {
	AGENT,
	type Area,
	CARD,
	INDENT,
	type PlacedPlan,
	runPath,
	TRUNK,
	threadPath,
} from "@/lib/canvas";
import type { ThreadCard } from "@/lib/canvas-state";
import {
	isBusy,
	useProject,
	useThreadSummary,
	useThreads,
} from "@/lib/overview";
import type { QuietThread } from "@/lib/overview-store";
import { PanelProvider, type PanelState } from "@/lib/panel";
import { useOpenWhole } from "@/lib/thread-links";
import { changeIssue, isClosed, isForAgents, useWork } from "@/lib/work";
import { lookOf } from "./step-view";
import { ThreadView } from "./thread-view";

export const CanvasContext = React.createContext<{
	/** Set when the canvas shows just one plan. */
	onlyId?: string;
	/** The issue that's open beside the canvas. */
	issueId: string | null;
	/** Open conversations. */
	cards: ThreadCard[];
	openThread: (threadId: string, from?: string) => void;
	closeCard: (key: string) => void;
	resizeCard: (key: string, area: Area) => void;
	/** A new Thread got its first message. */
	onStarted: (key: string, threadId: string) => void;
	/** Puts a new agent on an issue right away. */
	start: (issue: IssueSummary) => void;
	/** Lets the user write the first message of a plan's orchestrator. */
	orchestrate: (plan: Plan) => void;
}>({
	issueId: null,
	cards: [],
	openThread: () => {},
	closeCard: () => {},
	resizeCard: () => {},
	onStarted: () => {},
	start: () => {},
	orchestrate: () => {},
});

type IssueNode = Node<{ issue: IssueSummary; top: number }, "issue">;
type PlanNode = Node<{ placed: PlacedPlan }, "plan">;
type AgentNode = Node<{ plan: Plan }, "agent">;
type ThreadNode = Node<{ card: ThreadCard }, "thread">;
export type CanvasNode = IssueNode | PlanNode | AgentNode | ThreadNode;
type Blocks = Edge<{ isDone: boolean }, "blocks">;
type Runs = Edge<{ isWorking: boolean }, "runs">;
/** From an issue or an orchestrator to its open conversation. */
type Talks = Edge<{ lane: number; isLowest: boolean }, "talks">;
export type CanvasEdge = Blocks | Runs | Talks;

export const planNode = (id: string | null) => `plan-${id ?? "loose"}`;
const agentNode = (id: string) => `agent-${id}`;

/** What an agent does, in the app's words. */
function toAgent(thread: Thread | undefined): CanvasAgent | undefined {
	if (!thread) return undefined;
	const { provider, agent, title, status, statusSince, activity } = thread;
	const look = activity?.doing && lookOf(activity.doing);
	return {
		provider,
		isKubyx: agent === "kubyx",
		title,
		status,
		since: statusSince,
		doing: look && (
			<>
				{look.verb[0]} {look.target}
			</>
		),
	};
}

/** The agent that runs a plan: the one the user started for it, or the one whose Delegates work on it. */
export function orchestratorOf(
	plan: Plan,
	issues: IssueSummary[],
	threads: QuietThread[],
) {
	const agents = issues
		.filter(({ planId }) => planId === plan.id)
		.flatMap(({ threadId }) => threads.find(({ id }) => id === threadId) ?? []);
	const id = plan.threadId ?? agents.find(({ parentId }) => parentId)?.parentId;
	const thread = threads.find((one) => one.id === id);
	const helpers = new Set(
		agents
			.filter((one) => one.parentId === id && isBusy(one))
			.map((one) => one.id),
	).size;
	return { thread, helpers };
}

const dot =
	"size-2.5! min-h-0! min-w-0! rounded-[3px]! border-0! bg-[#77747f]! opacity-0 transition-opacity duration-100 group-hover/node:opacity-100 hover:bg-lavender! [&.connectingto]:opacity-100";
/** Lines end at a card, not at the middle of its handle. */
const HANDLE = 5;

function IssueNodeView({ data: { issue } }: NodeProps<IssueNode>) {
	const { issueId, cards, openThread, start } = React.use(CanvasContext);
	const { issues } = useWork();
	const agent = useThreadSummary(issue.threadId ?? "");
	const openWhole = useOpenWhole();
	const isBlocked = issue.blockedBy.some((id) =>
		issues.some((other) => other.id === id && !isClosed(other)),
	);
	const isFree = !agent || !isBusy(agent) || issue.status !== "in-progress";
	return (
		<div className="group/node size-full">
			<Handle type="target" position={Position.Left} className={dot} />
			<CanvasIssue
				{...issue}
				isBlocked={isBlocked}
				isSelected={issueId === issue.id}
				isAgentOpen={cards.some(({ threadId }) => threadId === agent?.id)}
				agent={toAgent(agent)}
				onAgent={() => agent && openThread(agent.id)}
				onAgentMenu={agent && openWhole(agent.id)}
			>
				{isForAgents(issue) && !isBlocked && isFree && (
					<Button
						variant="secondary"
						size="icon-sm"
						title="Start an agent on it"
						aria-label="Start an agent on it"
						onClick={(event) => {
							event.stopPropagation();
							start(issue);
						}}
					>
						<Icon icon={PlayIcon} size={12} />
					</Button>
				)}
			</CanvasIssue>
			<Handle type="source" position={Position.Right} className={dot} />
		</div>
	);
}

/** Changes in steps, so a plan isn't drawn again for every bit of zoom. */
const titleScale = ({ transform: [, , zoom] }: { transform: number[] }) =>
	Math.round(Math.min(2.3, Math.max(1, 0.8 / (zoom ?? 1))) * 5) / 5;

function PlanNodeView({ data: { placed } }: NodeProps<PlanNode>) {
	const navigate = useNavigate();
	const { onlyId } = React.use(CanvasContext);
	const { plan, issues } = placed;
	const scale = useViewportStore(titleScale);
	return (
		<CanvasPlan
			title={plan?.title ?? "Without a plan"}
			kind={plan?.kind}
			statuses={issues.map(({ status }) => status)}
			scale={scale}
			hasOrchestrator={placed.agentY !== null}
			onOpen={
				plan && plan.id !== onlyId
					? () =>
							void navigate({
								to: "/issues/plan/$planId",
								params: { planId: plan.id },
							})
					: undefined
			}
		/>
	);
}

/** The agent that runs a plan, or the place for one. */
function AgentNodeView({ data: { plan } }: NodeProps<AgentNode>) {
	const { cards, openThread, orchestrate } = React.use(CanvasContext);
	const threads = useThreads();
	const { issues } = useWork();
	const { thread, helpers } = orchestratorOf(plan, issues, threads);
	const agent = toAgent(useThreadSummary(thread?.id ?? ""));
	const openWhole = useOpenWhole();
	return (
		<>
			{agent && thread ? (
				<CanvasOrchestrator
					agent={agent}
					helpers={helpers}
					isSelected={cards.some(({ threadId }) => threadId === thread.id)}
					onOpen={() => openThread(thread.id)}
					onContextMenu={openWhole(thread.id)}
				/>
			) : (
				<CanvasSlot onClick={() => orchestrate(plan)} />
			)}
			<Handle
				type="source"
				position={Position.Bottom}
				isConnectable={false}
				className="size-2.5! min-h-0! min-w-0! opacity-0!"
				style={{ left: TRUNK }}
			/>
		</>
	);
}

/** A whole conversation, right where the work is. It's moved by its header, and resized at its edges. */
function ThreadNodeView({ data: { card } }: NodeProps<ThreadNode>) {
	const { openThread, closeCard, resizeCard, onStarted } =
		React.use(CanvasContext);
	const navigate = useNavigate();
	const project = useProject();
	const { plans, issues } = useWork();
	const { key, threadId, planId } = card;
	const thread = useThreadSummary(threadId ?? "");
	const issue = issues.find((one) => threadId && one.threadId === threadId);
	const plan = plans.find(
		({ id, threadId: runs }) =>
			id === planId || (threadId && runs === threadId),
	);
	const actions = React.useMemo(
		() => ({
			// There is no room for it here, so it shows in the whole Thread.
			openView: () =>
				threadId &&
				void navigate({ to: "/threads/$threadId", params: { threadId } }),
			openDelegate: (id: string) => openThread(id, key),
			openChanges: (id: string) =>
				void navigate({ to: "/threads/$threadId", params: { threadId: id } }),
			openDesign: (id?: string) =>
				id &&
				void navigate({ to: "/designs/$designId", params: { designId: id } }),
			openModel: (open: PanelState["model"]) =>
				void (open?.id
					? navigate({ to: "/3d/$modelId", params: { modelId: open.id } })
					: navigate({ to: "/3d" })),
			openShown: (kind: "design" | "model", { id }: Shown) =>
				void (kind === "design"
					? navigate({ to: "/designs/$designId", params: { designId: id } })
					: navigate({ to: "/3d/$modelId", params: { modelId: id } })),
			besideOf: () => threadId ?? "new",
		}),
		[navigate, openThread, key, threadId],
	);
	if (!threadId && !project) return null;
	return (
		<PanelProvider value={actions}>
			<Handle
				type="target"
				position={Position.Top}
				isConnectable={false}
				className="pointer-events-none! opacity-0!"
			/>
			<CanvasThread>
				<SidePanelHeader
					className="thread-handle cursor-grab active:cursor-grabbing"
					title={thread?.title ?? "New orchestrator"}
					kind={issue ? `#${issue.number}` : plan && `for “${plan.title}”`}
				>
					{thread && (
						<ThreadStatus
							status={thread.status}
							since={thread.statusSince}
							className="pr-1.5"
						/>
					)}
					<span className="nodrag flex shrink-0">
						{thread && (
							<Button
								variant="ghost"
								size="icon"
								title="Open the whole Thread"
								aria-label="Open the whole Thread"
								onClick={() =>
									void navigate({
										to: "/threads/$threadId",
										params: { threadId: thread.id },
									})
								}
							>
								<Icon icon={OpenOutsideIcon} size={15} />
							</Button>
						)}
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close"
							onClick={() => closeCard(key)}
						>
							<Icon icon={CloseIcon} />
						</Button>
					</span>
				</SidePanelHeader>
				<SidePanelCanvas
					plain
					className="nodrag nopan nowheel nokey mb-2 cursor-auto"
				>
					<ThreadView
						threadId={threadId}
						onStarted={(id) => onStarted(key, id)}
					/>
				</SidePanelCanvas>
			</CanvasThread>
			<NodeResizer
				// Narrower than this, the send button has no room.
				minWidth={420}
				minHeight={320}
				lineStyle={{ borderWidth: 5, borderColor: "transparent" }}
				handleStyle={{ width: 18, height: 18, opacity: 0 }}
				onResizeEnd={(_, { x, y, width, height }) =>
					resizeCard(key, { x, y, width, height })
				}
			/>
		</PanelProvider>
	);
}

/** From what has to be done first to what waits for it. */
function BlocksEdge(props: EdgeProps<Blocks>) {
	const { source, target, selected, data } = props;
	const { issues } = useWork();
	const [path, x, y] = getBezierPath({
		...props,
		sourceX: props.sourceX - HANDLE,
		targetX: props.targetX + HANDLE,
	});
	const remove = () => {
		const issue = issues.find(({ id }) => id === target);
		if (!issue) return;
		void changeIssue({
			id: target,
			blockedBy: issue.blockedBy.filter((id) => id !== source),
		});
	};
	return (
		<>
			<BaseEdge
				path={path}
				interactionWidth={22}
				style={{
					stroke: selected
						? "#cfcbd8"
						: data?.isDone
							? "rgb(207 203 216 / 16%)"
							: "rgb(207 203 216 / 42%)",
					strokeWidth: selected ? 2 : 1.5,
				}}
			/>
			{selected && (
				<EdgeLabelRenderer>
					<div
						className="nodrag nopan pointer-events-auto absolute"
						style={{
							transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
						}}
					>
						<Button
							variant="secondary"
							size="icon-sm"
							title="It doesn’t have to come first"
							aria-label="Remove this connection"
							className="bg-[#3a3841]"
							onClick={remove}
						>
							<Icon icon={CloseIcon} size={12} />
						</Button>
					</div>
				</EdgeLabelRenderer>
			)}
		</>
	);
}

/** From the orchestrator to what its agents are on. They share one trunk, and a light runs along it while they work. */
function RunsEdge({
	sourceX,
	sourceY,
	targetX,
	targetY,
	data,
}: EdgeProps<Runs>) {
	const path = runPath(
		{ x: sourceX, y: sourceY - HANDLE },
		{ x: targetX + HANDLE, y: targetY },
	);
	return (
		<>
			<BaseEdge
				path={path}
				interactionWidth={0}
				style={{ stroke: "#4b4852", strokeWidth: 1.5 }}
			/>
			{data?.isWorking && (
				<path
					d={path}
					fill="none"
					stroke="#f7f5fb"
					strokeWidth={1.5}
					strokeLinecap="round"
					className="canvas-flow"
				/>
			)}
		</>
	);
}

/** Where a node is right now, also while it's being dragged. */
function useArea(id: string) {
	const node = useInternalNode(id);
	if (!node) return undefined;
	const { width = 0, height = 0 } = node.measured;
	return { ...node.internals.positionAbsolute, width, height };
}

/** Ties a conversation to what it's about. */
function TalksEdge({ source, target, data }: EdgeProps<Talks>) {
	const from = useArea(source);
	const to = useArea(target);
	if (!from?.width || !to?.width) return null;
	// An issue's begins at its agent, on the last row. An orchestrator's in the middle.
	const isRunner = from.height <= AGENT.height;
	const exit = isRunner ? from.height / 2 : from.height - 24;
	const { path, start, end } = threadPath(
		from,
		to,
		exit,
		data?.lane ?? 0,
		isRunner ? "left" : data?.isLowest ? "bottom" : "side",
	);
	return (
		<>
			<BaseEdge
				path={path}
				interactionWidth={0}
				style={{ stroke: "#a5a1b0", strokeWidth: 1.5 }}
			/>
			{[start, end].map(({ x, y }, index) => (
				<circle
					key={index === 0 ? "start" : "end"}
					cx={x}
					cy={y}
					r={3}
					fill="#cfcbd8"
				/>
			))}
		</>
	);
}

export const nodeTypes = {
	issue: IssueNodeView,
	plan: PlanNodeView,
	agent: AgentNodeView,
	thread: ThreadNodeView,
};
export const edgeTypes = {
	blocks: BlocksEdge,
	runs: RunsEdge,
	talks: TalksEdge,
};

export function toNodes(
	placed: PlacedPlan[],
	cards: ThreadCard[],
): CanvasNode[] {
	const plans = placed.flatMap((area): CanvasNode[] => {
		const { id, plan, issues, places, x, y, width, height, top } = area;
		return [
			{
				id: planNode(id),
				type: "plan",
				position: { x, y },
				data: { placed: area },
				// Only its title can be pointed at. Everywhere else, the canvas itself is moved.
				style: { width, height, pointerEvents: "none" },
				dragHandle: ".plan-handle",
				draggable: plan !== null,
				selectable: false,
				deletable: false,
				connectable: false,
				zIndex: 0,
			},
			...(plan && area.agentY !== null
				? [
						{
							id: agentNode(plan.id),
							type: "agent" as const,
							parentId: planNode(id),
							position: { x: 0, y: area.agentY },
							data: { plan },
							style: { width: AGENT.width, height: AGENT.height },
							draggable: false,
							deletable: false,
							selectable: false,
							zIndex: 1,
						},
					]
				: []),
			...issues.map((issue): IssueNode => {
				const at = places.get(issue.id) ?? { x: 0, y: 0 };
				return {
					id: issue.id,
					type: "issue",
					parentId: planNode(id),
					position: { x: INDENT + at.x, y: top + at.y },
					data: { issue, top },
					style: CARD,
					deletable: false,
					zIndex: 1,
				};
			}),
		];
	});
	return [
		...plans,
		...cards.map(
			(card): ThreadNode => ({
				id: card.key,
				type: "thread",
				position: { x: card.x, y: card.y },
				data: { card },
				width: card.width,
				height: card.height,
				dragHandle: ".thread-handle",
				selectable: false,
				deletable: false,
				connectable: false,
				zIndex: 10 + card.z,
			}),
		),
	];
}

export function toEdges(
	placed: PlacedPlan[],
	threads: QuietThread[],
	cards: ThreadCard[],
	selected: string | undefined,
): CanvasEdge[] {
	const shown = placed.flatMap((area) => area.issues);
	const blocks = shown.flatMap((issue) =>
		issue.blockedBy.flatMap((from): CanvasEdge[] => {
			const blocker = shown.find(({ id }) => id === from);
			if (!blocker) return [];
			const id = `${from}>${issue.id}`;
			return [
				{
					id,
					type: "blocks",
					source: from,
					target: issue.id,
					data: { isDone: isClosed(blocker) },
					selected: selected === id,
					zIndex: 0,
				},
			];
		}),
	);
	const runs = placed.flatMap(({ plan, issues }) => {
		const runner = plan && orchestratorOf(plan, issues, threads).thread;
		if (!plan || !runner) return [];
		return issues.flatMap((issue): CanvasEdge[] => {
			const thread = threads.find(({ id }) => id === issue.threadId);
			// Closed ones would only be lines from the past.
			if (thread?.parentId !== runner.id || isClosed(issue)) return [];
			return [
				{
					id: `run-${issue.id}`,
					type: "runs",
					source: agentNode(plan.id),
					target: issue.id,
					data: { isWorking: thread.status === "working" },
					selectable: false,
					zIndex: 0,
				},
			];
		});
	});
	const talks = cards.flatMap(
		({ key, threadId, planId }, lane): CanvasEdge[] => {
			const runs = placed.find(
				({ plan, issues }) =>
					plan &&
					(plan.id === planId ||
						(threadId &&
							orchestratorOf(plan, issues, threads).thread?.id === threadId)),
			);
			const issue = shown.find((one) => threadId && one.threadId === threadId);
			const source =
				runs?.plan && runs.agentY !== null
					? agentNode(runs.plan.id)
					: issue?.id;
			if (!source) return [];
			const area = placed.find(({ issues }) => issue && issues.includes(issue));
			const at = issue && area?.places.get(issue.id);
			// Nothing stands between it and what's further down.
			const isLowest =
				at !== undefined &&
				[...(area?.places.values() ?? [])].every(
					({ x, y }) => y <= at.y || Math.abs(x - at.x) >= CARD.width,
				);
			return [
				{
					id: `talk-${key}`,
					type: "talks",
					source,
					target: key,
					data: { lane, isLowest },
					selectable: false,
					zIndex: 5,
				},
			];
		},
	);
	return [...runs, ...blocks, ...talks];
}
