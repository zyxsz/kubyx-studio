import type { IssueSummary, Plan } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { SidePanel } from "@kubyx-studio/ui/components/side-panel";
import { dismiss } from "@kubyx-studio/ui/components/sonner";
import {
	AddIcon,
	BackIcon,
	FitIcon,
	MinimizeIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import {
	Background,
	BackgroundVariant,
	type Connection,
	ReactFlow,
	ReactFlowProvider,
	useNodesState,
	useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	type Area,
	CARD,
	comesBefore,
	freeSpot,
	INDENT,
	placePlans,
} from "@/lib/canvas";
import { readCanvas, saveCanvas, type ThreadCard } from "@/lib/canvas-state";
import { changeDraft, emptyDraft } from "@/lib/drafts";
import { isBusy, useOverview, useProject, useThreads } from "@/lib/overview";
import {
	changeIssue,
	isClosed,
	isForAgents,
	refOf,
	useIsWorkReady,
	useWork,
} from "@/lib/work";
import {
	CanvasContext,
	type CanvasEdge,
	type CanvasNode,
	edgeTypes,
	nodeTypes,
	orchestratorOf,
	planNode,
	toEdges,
	toNodes,
} from "./canvas-nodes";
import { NewIssue } from "./issue-dialogs";
import { IssuePage } from "./issue-page";
import { IssuesPage, PlanPage } from "./issues-page";
import { IssuesView } from "./issues-view";

/** What an orchestrator is asked to do. The user can change it before sending. */
const orchestration = ({ title }: Plan) =>
	`Run the plan “${title}”. Don’t do its issues yourself: hand each one to a Delegate with its number, and choose the model and effort that fit it. Issues that don’t block each other and don’t change the same files can run at the same time, three at most. When one reports back, check the result before you start what waited for it. When an issue needs a decision from me, ask me with your question tool once nothing else can go on, write my answer into the issue, and go on with it. Go on until every issue is done.`;

/** Each open conversation holds a connection to the server, and the web view only has six. */
const MOST_CARDS = 3;
const GAP = 40;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 1.6;
/** How wide a conversation is until the user changes it. */
const THREAD_WIDTH = 460;

function Board({ planId }: { planId?: string }) {
	const { plans: allPlans, issues: allIssues } = useWork();
	const { plans, issues } = React.useMemo(
		() =>
			planId
				? {
						plans: allPlans.filter(({ id }) => id === planId),
						issues: allIssues.filter((issue) => issue.planId === planId),
					}
				: { plans: allPlans, issues: allIssues },
		[allPlans, allIssues, planId],
	);
	const navigate = useNavigate();
	const { settings } = useOverview();
	const threads = useThreads();
	const project = useProject();
	const { fitView, zoomIn, zoomOut, setCenter, setViewport, getViewport } =
		useReactFlow();
	const canvasId = planId ?? project?.id ?? "";
	const [isAdding, setIsAdding] = React.useState(false);
	const [issueId, setIssueId] = React.useState<string | null>(null);
	/** Closed ones too, so they come back where they were. */
	const [allCards, setCards] = React.useState(() =>
		readCanvas(canvasId).cards.filter((card) =>
			threads.some(({ id }) => id === card.threadId),
		),
	);
	const cards = React.useMemo(
		() => allCards.filter(({ isOpen }) => isOpen),
		[allCards],
	);
	React.useEffect(
		() => saveCanvas(canvasId, { cards: allCards }),
		[canvasId, allCards],
	);
	const [showsFinished, setShowsFinished] = React.useState(false);
	const [selected, setSelected] = React.useState<string>();
	const isDragging = React.useRef(false);
	const pane = React.useRef<HTMLDivElement>(null);

	/** Plans that have an orchestrator, or work for one. */
	const runnable = plans
		.filter(
			(plan) =>
				orchestratorOf(plan, issues, threads).thread ||
				issues.some((issue) => issue.planId === plan.id && isForAgents(issue)),
		)
		.map(({ id }) => id)
		.join();
	const placed = React.useMemo(() => {
		const isOver = (plan: Plan) => {
			const own = issues.filter((issue) => issue.planId === plan.id);
			return own.length > 0 && own.every(isClosed);
		};
		const shown =
			planId || showsFinished ? plans : plans.filter((plan) => !isOver(plan));
		const ids = new Set(shown.map(({ id }) => id));
		return placePlans(
			shown,
			issues.filter((issue) =>
				issue.planId === null
					? showsFinished || !isClosed(issue)
					: ids.has(issue.planId),
			),
			new Set(runnable.split(",")),
		);
	}, [plans, issues, showsFinished, planId, runnable]);
	const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(
		toNodes(placed, cards),
	);
	React.useEffect(() => {
		// Nothing jumps out of the user's hand.
		if (isDragging.current) return;
		setNodes((before) => {
			const known = new Map(before.map((node) => [node.id, node]));
			return toNodes(placed, cards).map((node) => ({
				...node,
				measured: known.get(node.id)?.measured,
			}));
		});
	}, [placed, cards, setNodes]);
	const edges = React.useMemo(
		() => toEdges(placed, threads, cards, selected),
		[placed, threads, cards, selected],
	);

	/** Shows a card with what it belongs to, or just the card if there's no room for both. */
	const lookAt = (card: Area, owner: Area | undefined) => {
		const { clientWidth = 1000, clientHeight = 800 } = pane.current ?? {};
		const all = owner ? [card, owner] : [card];
		const left = Math.min(...all.map(({ x }) => x));
		const top = Math.min(...all.map(({ y }) => y));
		const width = Math.max(...all.map((one) => one.x + one.width)) - left;
		const height = Math.max(...all.map((one) => one.y + one.height)) - top;
		const zoom = Math.min(
			1,
			(clientWidth - 40) / width,
			(clientHeight - 80) / height,
		);
		const fits = zoom >= 0.85;
		void setCenter(
			fits ? left + width / 2 : card.x + card.width / 2,
			// The buttons on top take some room.
			(fits ? top + height / 2 : card.y + card.height / 2) - 16,
			{ zoom: fits ? zoom : 1, duration: 350 },
		);
	};
	/** Where the work that a conversation is about stands, and the free place next to it. */
	const placeFor = (
		threadId: string | null,
		forPlan?: string,
		from?: string,
	) => {
		const height = Math.max(
			380,
			Math.min(620, (pane.current?.clientHeight ?? 700) - 90),
		);
		const size = { width: THREAD_WIDTH, height };
		const spot = (x: number, y: number) => freeSpot({ x, y, ...size }, cards);
		for (const area of placed) {
			const isRunner =
				area.plan !== null &&
				(area.plan.id === forPlan ||
					(threadId !== null &&
						orchestratorOf(area.plan, issues, threads).thread?.id ===
							threadId));
			if (isRunner) {
				// The issues stay in view while the user talks to their orchestrator.
				const owner = { ...area, width: Math.min(area.width, 340) };
				return { at: spot(area.x - THREAD_WIDTH - GAP, area.y), owner };
			}
			const issue = area.issues.find((one) => one.threadId === threadId);
			const place = threadId && issue && area.places.get(issue.id);
			if (place) {
				const x = area.x + INDENT + place.x;
				const owner = { x, y: area.y + area.top + place.y, ...CARD };
				return { at: spot(x, area.y + area.height + GAP), owner };
			}
		}
		const beside = cards.find(({ key }) => key === from);
		const at = beside
			? spot(beside.x + beside.width + 24, beside.y)
			: spot(0, -height - GAP);
		return { at, owner: undefined };
	};
	const openCard = (
		threadId: string | null,
		{ forPlan, from }: { forPlan?: string; from?: string } = {},
	) => {
		// What it wanted to say is in front of the user now.
		if (threadId) dismiss(`thread-${threadId}`);
		const z = Math.max(0, ...allCards.map((card) => card.z)) + 1;
		const known = allCards.find(
			(card) =>
				card.threadId === threadId && (threadId || card.planId === forPlan),
		);
		const kept = cards
			.filter((card) => card !== known)
			.sort((a, b) => b.z - a.z)
			.slice(0, MOST_CARDS - 1);
		const others = allCards
			.filter((card) => card !== known)
			.map((card) => ({ ...card, isOpen: kept.includes(card) }));
		if (known) {
			setCards([...others, { ...known, isOpen: true, z }]);
			lookAt(known, undefined);
			return;
		}
		const { at, owner } = placeFor(threadId, forPlan, from);
		const card: ThreadCard = {
			...at,
			key: `thread-${threadId ?? `new-${Date.now()}`}`,
			threadId,
			planId: forPlan,
			isOpen: true,
			z,
		};
		setCards([...others, card]);
		lookAt(at, owner);
	};
	const changeCard = React.useCallback(
		(key: string, change: Partial<ThreadCard>) =>
			setCards((all) =>
				all.map((card) => (card.key === key ? { ...card, ...change } : card)),
			),
		[],
	);
	const start = async (issue: IssueSummary) => {
		if (!project) return;
		const { model, effort, fast, accessMode } = settings;
		const started = await attempt(
			api.thread.start.mutate({
				projectId: project.id,
				text: "Work on this issue.",
				images: [],
				work: [refOf(issue)],
				model,
				effort,
				fast,
				accessMode,
			}),
		);
		if (!started) return;
		// Its card opens next to the issue, which has to know about it first.
		await changeIssue({ id: issue.id, threadId: started.id });
		latest.current.openCard(started.id);
	};
	const orchestrate = (plan: Plan) => {
		if (!project) return;
		changeDraft(`new-${project.id}`, {
			...emptyDraft,
			text: orchestration(plan),
			work: [refOf(plan)],
		});
		openCard(null, { forPlan: plan.id });
	};
	const onStarted = (key: string, threadId: string) => {
		const card = cards.find((one) => one.key === key);
		changeCard(key, { threadId });
		if (!project || !card?.planId) return;
		void attempt(
			api.work.savePlan.mutate({
				projectId: project.id,
				id: card.planId,
				threadId,
			}),
		);
	};
	// The cards on the canvas aren't drawn again whenever one of these changes.
	const latest = React.useRef({ openCard, start, orchestrate, onStarted });
	React.useEffect(() => {
		latest.current = { openCard, start, orchestrate, onStarted };
	});
	const context = React.useMemo(
		() => ({
			onlyId: planId,
			issueId,
			cards,
			openThread: (id: string, from?: string) =>
				latest.current.openCard(id, { from }),
			closeCard: (key: string) => changeCard(key, { isOpen: false }),
			resizeCard: changeCard,
			onStarted: (key: string, id: string) => latest.current.onStarted(key, id),
			start: (issue: IssueSummary) => void latest.current.start(issue),
			orchestrate: (plan: Plan) => latest.current.orchestrate(plan),
		}),
		[planId, issueId, cards, changeCard],
	);

	/** Begins where the user left it, or else with what's going on, large enough to read. The rest is a scroll away. */
	const lookAtWork = () => {
		const { viewport } = readCanvas(canvasId);
		if (viewport) return setViewport(viewport);
		const isGoing = (id?: string | null) =>
			threads.some((thread) => thread.id === id && isBusy(thread));
		const going = placed.filter(
			({ plan, issues: own }) =>
				isGoing(plan?.threadId) ||
				own.some(
					({ status, threadId }) =>
						status === "in-progress" || isGoing(threadId),
				),
		);
		const first = going.length > 0 ? going : placed.slice(0, 4);
		return fitView({
			nodes: first.map(({ id }) => ({ id: planNode(id) })),
			// One plan has the window to itself.
			padding: planId ? { x: 32, y: 72 } : 72,
			minZoom: 0.55,
			maxZoom: 1,
		});
	};
	const canConnect = ({ source, target }: Connection | CanvasEdge) =>
		issues.some(({ id }) => id === source) &&
		issues.some(({ id }) => id === target) &&
		!comesBefore(allIssues, source, target);
	// The wheel scrolls a conversation, and with Ctrl it zooms there too.
	React.useEffect(() => {
		const onWheel = (event: WheelEvent) => {
			const target = event.target as HTMLElement;
			if (!event.ctrlKey || !target.closest(".nowheel")) return;
			event.preventDefault();
			event.stopPropagation();
			const area = pane.current?.getBoundingClientRect();
			if (!area) return;
			const before = getViewport();
			const zoom = Math.min(
				MAX_ZOOM,
				Math.max(MIN_ZOOM, before.zoom * 2 ** (-event.deltaY * 0.002)),
			);
			const x = event.clientX - area.x;
			const y = event.clientY - area.y;
			const grown = zoom / before.zoom;
			void setViewport({
				x: x - (x - before.x) * grown,
				y: y - (y - before.y) * grown,
				zoom,
			});
		};
		const area = pane.current;
		const how = { capture: true, passive: false };
		area?.addEventListener("wheel", onWheel, how);
		return () => area?.removeEventListener("wheel", onWheel, how);
	}, [getViewport, setViewport]);
	const wasMoved =
		issues.some(({ canvas }) => canvas) ||
		(!planId && plans.some(({ canvas }) => canvas));
	const tidy = async () => {
		if (!project) return;
		await Promise.all([
			...issues
				.filter(({ canvas }) => canvas)
				.map(({ id }) => changeIssue({ id, canvas: null })),
			...plans
				// Where a plan stands among the others isn't seen here.
				.filter(({ canvas }) => canvas && !planId)
				.map(({ id }) =>
					attempt(
						api.work.savePlan.mutate({
							projectId: project.id,
							id,
							canvas: null,
						}),
					),
				),
		]);
		setTimeout(() => void fitView({ padding: 48, duration: 400 }), 250);
	};
	/** Keeps what the user moved where it was dropped. */
	const keep = (node: CanvasNode) => {
		const x = Math.round(node.position.x);
		const y = Math.round(node.position.y);
		if (node.type === "issue") {
			const canvas = { x: x - INDENT, y: y - node.data.top };
			void changeIssue({ id: node.id, canvas });
		} else if (node.type === "thread") {
			changeCard(node.id, { x, y });
		} else if (node.type === "plan" && node.data.placed.plan && project) {
			void attempt(
				api.work.savePlan.mutate({
					projectId: project.id,
					id: node.data.placed.plan.id,
					canvas: { x, y },
				}),
			);
		}
	};

	return (
		<CanvasContext value={context}>
			<div className="absolute inset-0 top-11 flex gap-2.5 pr-2.5 pb-2.5">
				<div ref={pane} className="relative min-w-0 flex-1">
					<ReactFlow
						nodes={nodes}
						edges={edges}
						nodeTypes={nodeTypes}
						edgeTypes={edgeTypes}
						onNodesChange={(changes) => {
							for (const change of changes) {
								if (
									change.type === "dimensions" &&
									change.resizing !== undefined
								)
									isDragging.current = change.resizing;
							}
							onNodesChange(changes);
						}}
						onMoveEnd={(event, viewport) => {
							// What the app chose by itself isn't worth coming back to.
							if (event || cards.length > 0) saveCanvas(canvasId, { viewport });
						}}
						onNodeDragStart={() => {
							isDragging.current = true;
						}}
						onNodeDragStop={(_, node) => {
							isDragging.current = false;
							keep(node);
						}}
						onNodeClick={(_, node) => {
							setSelected(undefined);
							if (node.type === "issue") setIssueId(node.id);
						}}
						onEdgeClick={(_, edge) =>
							edge.type === "blocks" && setSelected(edge.id)
						}
						onPaneClick={() => {
							setSelected(undefined);
							setIssueId(null);
						}}
						isValidConnection={canConnect}
						onConnect={({ source, target }) => {
							const issue = issues.find(({ id }) => id === target);
							if (!issue) return;
							void changeIssue({
								id: target,
								blockedBy: [...issue.blockedBy, source],
							});
						}}
						connectionLineStyle={{ stroke: "#cfcbd8", strokeWidth: 2 }}
						panOnDrag={[0, 1]}
						zoomOnDoubleClick={false}
						// A selected issue would cover the conversations.
						elevateNodesOnSelect={false}
						minZoom={MIN_ZOOM}
						maxZoom={MAX_ZOOM}
						onInit={() => void lookAtWork()}
						deleteKeyCode={null}
						forceColorMode="dark"
						proOptions={{ hideAttribution: true }}
						className="bg-transparent!"
					>
						<Background
							variant={BackgroundVariant.Dots}
							gap={22}
							size={1.5}
							color="rgb(220 216 232 / 13%)"
							bgColor="transparent"
						/>
					</ReactFlow>
					<div className="pointer-events-none absolute inset-x-4 top-1 flex items-center gap-2 *:pointer-events-auto">
						{planId && (
							<Button
								variant="ghost"
								className="-ml-2 gap-1 pr-3 pl-2"
								onClick={() => void navigate({ to: "/issues" })}
							>
								<Icon icon={BackIcon} size={14} />
								All plans
							</Button>
						)}
						<IssuesView planId={planId} />
						{!planId && (
							<Button
								variant="ghost"
								aria-pressed={showsFinished}
								onClick={() => setShowsFinished(!showsFinished)}
							>
								{showsFinished ? "Hide finished" : "Show finished"}
							</Button>
						)}
						{wasMoved && (
							<Button variant="ghost" onClick={() => void tidy()}>
								Tidy up
							</Button>
						)}
						<Button
							variant="secondary"
							className="ml-auto"
							onClick={() => setIsAdding(true)}
						>
							New issue
						</Button>
					</div>
					<div className="bg-popover/80 inset-ring-border absolute bottom-3 left-4 flex rounded-full p-0.5 inset-ring">
						{[
							{ label: "Zoom out", icon: MinimizeIcon, run: zoomOut },
							{ label: "Zoom in", icon: AddIcon, run: zoomIn },
							{
								label: "Show everything",
								icon: FitIcon,
								run: () => fitView({ padding: 48, duration: 300, maxZoom: 1 }),
							},
						].map(({ label, icon, run }) => (
							<Button
								key={label}
								variant="ghost"
								size="icon"
								title={label}
								aria-label={label}
								onClick={() => void run()}
							>
								<Icon icon={icon} size={14} />
							</Button>
						))}
					</div>
				</div>
				{issueId && (
					<div className="flex w-[min(480px,46%)] shrink-0">
						<SidePanel key={issueId} className="flex-1">
							<IssuePage id={issueId} onClose={() => setIssueId(null)} />
						</SidePanel>
					</div>
				)}
			</div>
			<NewIssue
				open={isAdding}
				planId={planId ?? null}
				onClose={() => setIsAdding(false)}
			/>
		</CanvasContext>
	);
}

/** Every plan as a map, or just one: what comes first, what's being done, and by whom. */
export function IssuesCanvas({ planId }: { planId?: string }) {
	const isReady = useIsWorkReady();
	const { plans, issues } = useWork();
	if (!isReady) return <Loading title="Opening the canvas" />;
	// There's nothing to draw yet, and it says how to begin.
	if (plans.length + issues.length === 0) return <IssuesPage />;
	// It says that the plan is gone.
	if (planId && !plans.some(({ id }) => id === planId)) {
		return <PlanPage id={planId} />;
	}
	return (
		<ReactFlowProvider>
			<Board planId={planId} />
		</ReactFlowProvider>
	);
}
