import type {
	AgentKind,
	Item,
	Preferences,
	Provider,
	Thread,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	ComposerNotice,
	QuestionRequest,
} from "@kubyx-studio/ui/components/composer-notice";
import {
	Conversation,
	type ConversationActions,
	type ConversationPosition,
} from "@kubyx-studio/ui/components/conversation";
import { JobList } from "@kubyx-studio/ui/components/job-list";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { ProviderIcon } from "@kubyx-studio/ui/components/provider-icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { StepList, StepThinking } from "@kubyx-studio/ui/components/step";
import { Trail, TrailStrip } from "@kubyx-studio/ui/components/trail";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { tr } from "@kubyx-studio/ui/lib/language";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	type Block,
	type ConversationStore,
	cacheOf,
	isSameMoment,
	isWaitingForAgents,
	isWorthShortening,
	keepSame,
	lastOf,
	splitUnread,
	thinkingKey,
	toBlocks,
	useConversationStore,
	usePart,
	withoutFirst,
} from "@/lib/conversation";
import { providerLooks } from "@/lib/models";
import {
	useChildren,
	useOverview,
	useOverviewPart,
	useProject,
	useThreadSummary,
	useThreads,
} from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { useQuestions } from "@/lib/questions";
import { useThreadStudio } from "@/lib/studios";
import { formatReset } from "@/lib/time";
import {
	bring,
	listenForSteps,
	marksOf,
	openStep,
	partsBetween,
	show,
} from "@/lib/trail";
import { useWorkflowRun } from "@/lib/workflows";
import { WayCard } from "@/new-project/way-card";
import { ApprovalView } from "./approval-view";
import { BlockView } from "./conversation-items";
import { Earlier, useNewest } from "./earlier";
import { GoalStrip } from "./goal-strip";
import { ImageModelRequest } from "./image-model-request";
import { MessageBox } from "./message-box";
import { QuoteSelection } from "./quote-selection";
import { ReviewRequest } from "./review-request";
import { RewindDialog } from "./rewind-dialog";
import { useIsBeside } from "./thread-aside";
import { WorkflowStrip } from "./workflow-parts";

/** Who the user is about to talk to: Kubyx, or the chosen model's own agent. */
function AgentSwitch({ provider }: { provider: Provider }) {
	const { settings } = useOverview();
	return (
		<SegmentedControl<AgentKind>
			aria-label="Who you talk to"
			value={settings.agent}
			onValueChange={(agent) =>
				void attempt(api.settings.change.mutate({ agent }))
			}
			// Solid, so the pixel light behind the message box doesn’t shine through.
			className="*:text-2sm mx-auto bg-[#0f0e12] [--secondary:#3b3941] *:h-8 *:gap-2 *:px-3.5"
		>
			<SegmentedControlItem
				value="kubyx"
				title="The app’s own game maker. It plans, builds, leads other agents, and tells you what it thinks."
			>
				<KubyxMark active={settings.agent === "kubyx"} />
				Kubyx
			</SegmentedControlItem>
			<SegmentedControlItem
				value="plain"
				title={`${providerLooks[provider].name} as it is`}
			>
				<ProviderIcon provider={provider} />
				{providerLooks[provider].name}
			</SegmentedControlItem>
		</SegmentedControl>
	);
}

function Welcome({ provider }: { provider: Provider }) {
	const project = useProject();
	const { settings } = useOverview();
	const isKubyx = settings.agent === "kubyx";
	return (
		<div className="relative z-1 flex flex-col pb-6 text-center">
			<h1 className="text-2xl font-medium tracking-tight">
				{isKubyx ? "What are we making?" : "What should we build?"}
			</h1>
			<p className="text-muted-foreground pt-1 pb-5 text-sm">
				In {project?.name}
			</p>
			<AgentSwitch provider={provider} />
		</div>
	);
}

function LimitNotice({
	provider,
	resumeAt,
	onStop,
}: {
	provider: Provider;
	resumeAt: number;
	onStop: () => void;
}) {
	const [since] = React.useState(() => Date.now());
	const left = (resumeAt - since) / 1000 - useElapsed(since);
	return (
		<ComposerNotice
			title={`${providerLooks[provider].name} is out of usage`}
			detail={`Continues by itself at ${formatReset(resumeAt)}, in ${formatDuration(left)}`}
		>
			<Button variant="secondary" onClick={onStop}>
				Don’t continue
			</Button>
		</ComposerNotice>
	);
}

/** What the sub-agents of this Thread need, or that its agent waits for them. */
function DelegatesNotice({
	thread,
	children,
	onStop,
}: {
	thread: Thread;
	children: Thread[];
	onStop: () => void;
}) {
	const { openDelegate, openView } = usePanelActions();
	const asking = children.find(({ status }) => status === "needs-you");
	if (asking) {
		return (
			<ComposerNotice
				icon="needs-you"
				title={asking.title}
				detail="This sub-agent needs an answer"
			>
				<Button onClick={() => openDelegate(asking.id)}>Open</Button>
			</ComposerNotice>
		);
	}
	const working = children.filter(
		({ status }) => status !== "idle" && status !== "done",
	);
	const [first] = working;
	if (!first) return null;
	return (
		<ComposerNotice
			title={
				working.length === 1
					? `Waiting for “${first.title}”`
					: `Waiting for ${working.length} sub-agents`
			}
			detail="Continues by itself"
		>
			<Button
				variant="ghost"
				onClick={() =>
					working.length === 1 ? openDelegate(first.id) : openView("agents")
				}
			>
				Show
			</Button>
			{/* While its turn is still open, the message box has the stop button. */}
			{thread.reason === "delegates" && (
				<Button variant="secondary" onClick={onStop}>
					Stop
				</Button>
			)}
		</ComposerNotice>
	);
}

/** Studio isn't ready for this Thread yet: another one uses it, it's still opening, or the PC needs memory first. */
function useStudioWait(threadId: string | null) {
	const threads = useThreads();
	const found = useThreadStudio(threadId);
	if (!found) return undefined;
	const { studio, isWaiting } = found;
	const { name, state, note } = studio;
	if (isWaiting) {
		const user = threads.find(({ id }) => id === studio.threadId);
		return {
			title: `Waiting for ${name}`,
			detail: user ? `“${user.title}” is using it` : "Someone else is using it",
		};
	}
	if (state === "waiting") {
		return {
			title: "Waiting for Studio",
			detail: (note && tr(note)) ?? "Its turn is next",
		};
	}
	if (state === "starting") {
		return { title: `Opening ${name}`, detail: "This takes about 15 seconds" };
	}
	return undefined;
}

const noItems: Item[] = [];

/** What the next message costs after a break: whether the cache is still warm, and how many tokens are worth summarizing. */
function useCache(thread: Thread | undefined, last: Item | undefined) {
	const items = last ? [last] : noItems;
	const [now, setNow] = React.useState(() => Date.now());
	React.useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 20_000);
		return () => clearInterval(timer);
	}, []);
	if (!thread) return {};
	const isIdle = thread.status === "idle" || thread.status === "done";
	return {
		cache: cacheOf(thread, items, Math.max(now, thread.statusSince)),
		compactable:
			isIdle && isWorthShortening(items, thread.tokens, now)
				? thread.tokens
				: undefined,
	};
}

/** Where the user was in each Thread, and how much of it was there. */
const places = new Map<
	string,
	{ position: ConversationPosition; hidden: number }
>();

type ShownItems = {
	/** How much isn't on the page yet. */
	hidden: () => number;
	/** Goes to what happened in this time, and lights it up. */
	show: (from: number, to: number) => void;
};

/** Everything that was said and done. It's the only part that hears of every change, and hands on only what changed. */
const Items = React.memo(function Items({
	ref,
	threadId,
	store,
	origin,
	isWorking,
	isBusy,
	onRewind,
}: {
	ref: React.Ref<ShownItems>;
	threadId: string | null;
	store: ConversationStore;
	origin: Thread["origin"] | undefined;
	isWorking: boolean;
	/** Its turn isn't over. */
	isBusy: boolean;
	onRewind: (itemId: string) => void;
}) {
	const all = usePart(store, (state) => state?.items ?? noItems);
	const isLoaded = usePart(store, (state) => state !== null);
	const { read: items, unread } = React.useMemo(() => splitUnread(all), [all]);
	const known = React.useRef<Block[]>([]);
	const blocks = React.useMemo(() => {
		known.current = keepSame(known.current, toBlocks(items));
		return known.current;
	}, [items]);
	const { hidden, total, setHidden, showAll } = useNewest(
		blocks,
		isLoaded,
		places.get(threadId ?? "")?.hidden,
	);
	const knownNewest = React.useRef<Block[]>([]);
	const newest = React.useMemo(() => {
		knownNewest.current = keepSame(
			knownNewest.current,
			withoutFirst(blocks, hidden),
		);
		return knownNewest.current;
	}, [blocks, hidden]);

	/** What's older isn't on the page yet, and in a long Thread it takes a moment. */
	const find = (elements: () => HTMLElement[] | null, isHere: boolean) =>
		new Promise<HTMLElement[]>((resolve) => {
			if (!isHere) showAll();
			const since = performance.now();
			const look = () => {
				const found = elements();
				if (found) resolve(found);
				else if (performance.now() - since < 4000) requestAnimationFrame(look);
			};
			look();
		});
	const goTo = React.useCallback(
		(itemId: string) => {
			const element = document.getElementById(itemId);
			if (element) return bring(element);
			showAll();
			const since = performance.now();
			const look = () => {
				const element = document.getElementById(itemId);
				if (element) bring(element);
				else if (performance.now() - since < 4000) requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		},
		[showAll],
	);
	React.useImperativeHandle(ref, () => ({
		hidden: () => hidden,
		show: (from, to) => {
			const parts = partsBetween(blocks, from, to);
			const isHere =
				hidden === 0 || partsBetween(newest, from, to).length === parts.length;
			void find(() => {
				const found = parts.flatMap(({ id, index }) => {
					const element = document.getElementById(id);
					const part = index === null ? element : element?.children[index];
					return part instanceof HTMLElement ? [part] : [];
				});
				return isHere || found.length === parts.length ? found : null;
			}, isHere).then(show);
		},
	}));

	const thinking = isWorking ? (thinkingKey(items) ?? undefined) : undefined;
	const isAfterSteps = blocks.at(-1)?.kind === "steps";
	return (
		<>
			<Earlier hidden={hidden} total={total} onChange={setHidden} />
			{threadId && origin !== "subagent" && (
				<QuoteSelection draftId={threadId} threadId={threadId} />
			)}
			{[
				...newest,
				// After whatever the agent is doing, until it gets to them.
				...(thinking && !isAfterSteps ? ["thinking" as const] : []),
				...unread,
			].map((block, index) => {
				if (block === "thinking") {
					return (
						<StepList key={block}>
							<StepThinking key={thinking} />
						</StepList>
					);
				}
				const before = newest[index - 1];
				const after = newest[index + 1];
				// A turn that only talked has nothing else to show at its end.
				const isEnd =
					block.kind === "agent" &&
					!block.streaming &&
					(after ? after.kind === "user" && !after.steered : !isBusy);
				return (
					<BlockView
						key={block.id}
						threadId={threadId ?? ""}
						block={block}
						isTask={
							block.kind === "user" &&
							(block.fromAgent ||
								origin === "subagent" ||
								(origin === "delegate" && block === blocks[0]))
						}
						isEnd={isEnd}
						answer={
							block.kind === "outcome" && before?.kind === "agent"
								? before
								: undefined
						}
						onRewind={onRewind}
						onGoTo={goTo}
						thinking={
							isAfterSteps && index === newest.length - 1 ? thinking : undefined
						}
					/>
				);
			})}
		</>
	);
});

/** What this Thread's agent runs in the background. */
function useJobs(threadId: string | null) {
	const all = useOverviewPart(({ jobs }) => jobs);
	return React.useMemo(
		() => all.filter((job) => job.threadId === threadId),
		[all, threadId],
	);
}

/** It's there in a moment, so it only says something when it isn't. */
function Opening() {
	const [isLate, setIsLate] = React.useState(false);
	React.useEffect(() => {
		const timer = setTimeout(() => setIsLate(true), 1200);
		return () => clearTimeout(timer);
	}, []);
	return isLate ? <Loading title="Opening the conversation" /> : null;
}

/** A Thread's conversation and its message box. Without a Thread yet, the box waits in the middle. */
export function ThreadView({
	threadId,
	onStarted,
}: {
	threadId: string | null;
	onStarted?: (id: string) => void;
}) {
	const { settings, signedIn, models } = useOverview();
	const project = useProject();
	const thread = useThreadSummary(threadId ?? "");
	const children = useChildren(threadId);
	const store = useConversationStore(threadId);
	const isLoaded = usePart(store, (state) => state !== null);
	const approval = usePart(store, (state) => state?.approval ?? null);
	const suggestion = usePart(store, (state) => state?.suggestion ?? undefined);
	const isWaiting = usePart(store, (state) =>
		isWaitingForAgents(state?.items ?? noItems),
	);
	const last = usePart(store, lastOf, isSameMoment);
	const shown = React.useRef<ShownItems>(null);
	const conversation = React.useRef<ConversationActions>(null);
	const studioWait = useStudioWait(threadId);
	const run = useWorkflowRun(threadId);
	const jobs = useJobs(threadId);
	// The view a Thread is started in is already there. Any other one appears once it has its messages, all at once.
	const [wasNew] = React.useState(threadId === null);
	const [hasRoom, setHasRoom] = React.useState(true);
	// What the details beside it say already only takes room above the message box.
	const isBeside = {
		steps: useIsBeside(threadId, "steps"),
		jobs: useIsBeside(threadId, "jobs"),
		goal: useIsBeside(threadId, "goal"),
		workflow: useIsBeside(threadId, "workflow"),
		agents: useIsBeside(threadId, "agents"),
	};
	const { cache, compactable } = useCache(thread, last);
	const [rewinding, setRewinding] = React.useState<string | null>(null);
	const [rewinds, setRewinds] = React.useState(0);

	const trail = thread?.trail ?? null;
	const openTrail = React.useEffectEvent((index: number) => {
		const step = trail?.steps[index];
		if (!step?.startedAt) return;
		shown.current?.show(
			step.startedAt,
			step.endedAt ?? Number.POSITIVE_INFINITY,
		);
	});
	React.useEffect(
		() =>
			threadId ? listenForSteps(threadId, (at) => openTrail(at)) : undefined,
		[threadId],
	);

	const asked = useQuestions(threadId, approval);

	if (!isLoaded && !wasNew) return <Opening />;

	const isLimited = thread?.reason === "limit";
	const working =
		thread?.status === "working" || thread?.status === "needs-you";
	const preferences: Preferences = thread ?? settings;
	const isKubyx = (thread ?? settings).agent === "kubyx";
	const provider =
		thread?.provider ??
		models.find(({ id }) => id === preferences.model)?.provider ??
		"claude";
	const stop = () => {
		if (threadId) void attempt(api.thread.stop.mutate({ id: threadId }));
	};
	const isHelped =
		thread?.reason === "delegates" ||
		(working && isWaiting) ||
		children.some(({ status }) => status === "needs-you");

	const notice = asked ? (
		asked.current && (
			<QuestionRequest
				key={asked.key}
				{...asked.current}
				position={asked.position}
				onAnswer={asked.answer}
				onSkip={asked.skip}
			/>
		)
	) : approval?.request.type === "review" && threadId ? (
		<ReviewRequest
			key={approval.id}
			request={approval.request}
			onLater={() =>
				void attempt(
					api.thread.answer.mutate({
						id: threadId,
						approvalId: approval.id,
						answer: "deny",
					}),
				)
			}
		/>
	) : approval?.request.type === "image-model" && threadId ? (
		<ImageModelRequest
			key={approval.id}
			request={approval.request}
			onAnswer={(model, isStandard) =>
				void attempt(
					api.thread.reply.mutate({
						id: threadId,
						approvalId: approval.id,
						answers: [model, ...(isStandard ? ["always"] : [])],
					}),
				)
			}
			onSkip={() =>
				void attempt(
					api.thread.answer.mutate({
						id: threadId,
						approvalId: approval.id,
						answer: "deny",
					}),
				)
			}
		/>
	) : approval && threadId ? (
		<ApprovalView
			key={approval.id}
			approval={approval}
			onAnswer={(answer) =>
				void attempt(
					api.thread.answer.mutate({
						id: threadId,
						approvalId: approval.id,
						answer,
					}),
				)
			}
		/>
	) : isLimited && thread.resumeAt ? (
		<LimitNotice provider={provider} resumeAt={thread.resumeAt} onStop={stop} />
	) : thread && studioWait && thread.reason !== "delegates" ? (
		<ComposerNotice {...studioWait} />
	) : thread?.reason === "studio" ? (
		<ComposerNotice title="Working in Studio" detail="Continues by itself">
			<Button variant="secondary" onClick={stop}>
				Stop
			</Button>
		</ComposerNotice>
	) : thread &&
		isHelped &&
		// Only what somebody has to answer is worth saying twice.
		(!isBeside.agents ||
			children.some(({ status }) => status === "needs-you")) ? (
		<DelegatesNotice thread={thread} onStop={stop}>
			{children}
		</DelegatesNotice>
	) : (
		signedIn[provider] === false && (
			<ComposerNotice
				icon="needs-you"
				title={`${providerLooks[provider].name} isn’t signed in`}
				detail={providerLooks[provider].signIn}
			/>
		)
	);

	const marks = trail && thread ? marksOf(trail, thread) : [];

	const view = (
		<Conversation
			key={rewinds}
			actions={conversation}
			data-thread={threadId ?? undefined}
			centered={threadId === null}
			position={places.get(threadId ?? "")?.position}
			onPosition={(position) => {
				if (!threadId) return;
				if (position)
					places.set(threadId, {
						position,
						hidden: shown.current?.hidden() ?? 0,
					});
				else places.delete(threadId);
			}}
			footer={
				// A Provider's own subagent can only be read.
				thread?.origin !== "subagent" && (
					<>
						<AnimatePresence initial={false} mode="popLayout">
							{threadId === null && (
								<motion.div
									key="welcome"
									exit={{ opacity: 0 }}
									transition={swift}
								>
									<Welcome provider={provider} />
								</motion.div>
							)}
						</AnimatePresence>
						<MessageBox
							draftId={threadId ?? `new-${project?.id}`}
							projectId={thread?.projectId ?? project?.id}
							provider={thread?.provider}
							working={working}
							suggestion={working || approval ? undefined : suggestion}
							isAnswer={approval !== null}
							placeholder={
								asked
									? "Or write your own answer"
									: approval
										? "Or say what to do instead"
										: isLimited
											? `Write now, and it’s sent when ${providerLooks[provider].name} is back`
											: threadId === null
												? isKubyx
													? "An idea, a problem, or a whole plan"
													: "Describe it, paste a picture, or type /, $ or !"
												: thread?.settledAt
													? "Send a message to bring this Thread back"
													: "Ask for a change"
							}
							above={
								<>
									{jobs.length > 0 && !isBeside.jobs && (
										<JobList
											jobs={jobs}
											waits={thread?.reason === "jobs"}
											onStop={(jobId) =>
												threadId &&
												void attempt(
													api.thread.stopJob.mutate({ id: threadId, jobId }),
												)
											}
										/>
									)}
									{notice}
								</>
							}
							workflow={
								run
									? !isBeside.workflow && (
											<WorkflowStrip
												run={run}
												isActive={thread?.status === "working"}
											/>
										)
									: trail &&
										!hasRoom &&
										!isBeside.steps && (
											<TrailStrip title={trail.title} marks={marks} />
										)
							}
							goal={
								thread?.goal &&
								!isBeside.goal && (
									<GoalStrip
										goal={thread.goal}
										onEnd={() =>
											void attempt(api.thread.endGoal.mutate({ id: thread.id }))
										}
									/>
								)
							}
							queued={thread?.queued}
							onUnqueue={(send) =>
								threadId &&
								void attempt(api.thread.unqueue.mutate({ id: threadId, send }))
							}
							preferences={preferences}
							onPreferencesChange={(change) =>
								void attempt(
									threadId
										? api.thread.configure.mutate({ id: threadId, ...change })
										: api.settings.change.mutate(change),
								)
							}
							onShorten={
								threadId &&
								(thread?.status === "idle" || thread?.status === "done")
									? () =>
											void attempt(api.thread.shorten.mutate({ id: threadId }))
									: undefined
							}
							compactable={compactable}
							cache={cache}
							onSend={async ({ text, images, ...how }) => {
								// With more than words, it's a message of its own.
								const { replyTo, playtest: session, work: refs } = how;
								if (
									asked?.current &&
									images.length === 0 &&
									!(replyTo || session || refs?.length || how.designs?.length)
								) {
									asked.answer(text);
									return true;
								}
								if (threadId) {
									conversation.current?.toEnd();
									const sent = await attempt(
										api.thread.send
											.mutate({ id: threadId, text, images, ...how })
											.then(() => true),
									);
									return sent ?? false;
								}
								if (!project) return false;
								const { playtest, work, designs } = how;
								const { model, effort, fast, accessMode } = preferences;
								const started = await attempt(
									api.thread.start.mutate({
										projectId: project.id,
										text,
										images,
										playtest,
										work,
										designs,
										model,
										effort,
										fast,
										accessMode,
									}),
								);
								if (started) onStarted?.(started.id);
								return started !== undefined;
							}}
							onStop={stop}
						/>
						{threadId === null && (
							// Out of the way, so the message box stays in the middle when it comes and goes.
							<div className="absolute inset-x-5 top-full z-1 flex justify-center pt-4">
								<WayCard className="max-w-124" />
							</div>
						)}
						{threadId && (
							<RewindDialog
								threadId={threadId}
								itemId={rewinding}
								onRewound={() => {
									setRewinding(null);
									// Most of it may be gone, so it's laid out again.
									setRewinds((before) => before + 1);
								}}
								onClose={() => setRewinding(null)}
							/>
						)}
					</>
				)
			}
		>
			<Items
				ref={shown}
				threadId={threadId}
				store={store}
				origin={thread?.origin}
				isWorking={thread?.status === "working"}
				isBusy={working}
				onRewind={setRewinding}
			/>
		</Conversation>
	);
	// Always around it: a conversation that moves to another place in the page is built anew, and loses where it was.
	return (
		<Trail
			name={threadId ?? ""}
			title={trail?.title ?? ""}
			marks={marks}
			onRoom={setHasRoom}
			onOpen={(index) => threadId && openStep(threadId, index)}
			wheel={(pixels) =>
				document
					.querySelector(`[data-thread="${threadId}"] [role=log]`)
					?.scrollBy({ top: pixels })
			}
		>
			{view}
		</Trail>
	);
}
