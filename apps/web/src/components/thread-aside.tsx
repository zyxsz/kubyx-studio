import type {
	GitFacts,
	Job,
	MachineFacts,
	Thread,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import { ProviderIcon } from "@kubyx-studio/ui/components/provider-icon";
import { ScrollArea } from "@kubyx-studio/ui/components/scroll-area";
import { StudioStatus } from "@kubyx-studio/ui/components/studio-status";
import {
	CodexNewsLine,
	PlanLines,
} from "@kubyx-studio/ui/components/usage-breakdown";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	ArrowRightIcon,
	AssetIcon,
	BranchIcon,
	CodeIcon,
	DelegateIcon,
	DesignIcon,
	GoalIcon,
	MoreIcon,
	ScheduleIcon,
	StopIcon,
	StudioIcon,
	UploadIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { formatTokens } from "@kubyx-studio/ui/lib/tokens";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { askForSettings } from "@/lib/background";
import { PIECES, useDesigns } from "@/lib/designs";
import { changeDraft, draftOf } from "@/lib/drafts";
import { stateOf, useModels } from "@/lib/models-3d";
import {
	isBusy,
	useChildren,
	useOverview,
	useOverviewPart,
} from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { formatNext } from "@/lib/schedules";
import { useThreadStudio } from "@/lib/studios";
import { marksOf, openStep } from "@/lib/trail";
import { plansOf } from "@/lib/usage";
import { useWorkflowRun } from "@/lib/workflows";

// What belongs to a Thread but isn't said in it, beside the conversation: its files, its helpers, its limits and this PC.

const parts = {
	changes: "Branch and changes",
	goal: "Goal",
	workflow: "Workflow",
	steps: "Steps",
	agents: "Sub-agents",
	jobs: "Background jobs",
	schedules: "Scheduled tasks",
	designs: "Designs",
	models: "3D models",
	studio: "Studio",
	limits: "Usage limits",
	context: "Context",
	machine: "This PC",
} as const;
type PartName = keyof typeof parts;
const names = Object.keys(parts) as PartName[];

const HIDDEN = "details-hidden";

function useHiddenParts() {
	const [hidden, setHidden] = React.useState<PartName[]>(() => {
		const saved = (localStorage.getItem(HIDDEN) ?? "").split(",");
		return names.filter((name) => saved.includes(name));
	});
	return [
		hidden,
		(name: PartName, isShown: boolean) => {
			const next = isShown
				? hidden.filter((one) => one !== name)
				: [...hidden, name];
			setHidden(next);
			localStorage.setItem(HIDDEN, next.join());
		},
	] as const;
}

/** Asks again and again, but only while somebody can see the answer. */
function useAsked<Answer>(
	ask: () => Promise<Answer>,
	every: number,
	key: string,
) {
	const [answer, setAnswer] = React.useState<Answer>();
	const latest = React.useRef(ask);
	latest.current = ask;
	// biome-ignore lint/correctness/useExhaustiveDependencies: another key means another answer.
	React.useEffect(() => {
		let isCurrent = true;
		let timer: ReturnType<typeof setTimeout>;
		const run = async () => {
			if (!document.hidden) {
				const next = await latest.current().catch(() => undefined);
				if (!isCurrent) return;
				if (next !== undefined) setAnswer(next);
			}
			timer = setTimeout(run, every);
		};
		void run();
		return () => {
			isCurrent = false;
			clearTimeout(timer);
		};
	}, [every, key]);
	return answer;
}

function Part({
	title,
	aside,
	children,
}: {
	/** Left out where the rows say it themselves. */
	title?: React.ReactNode;
	aside?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<section className="border-divider flex flex-col border-t px-1.5 py-2 first:border-t-0">
			{title && (
				<h3 className="text-soft flex items-center gap-1.5 px-2.5 pt-0.5 pb-1 text-xs">
					{typeof title === "string" ? (
						<span className="min-w-0 truncate" title={title}>
							{title}
						</span>
					) : (
						title
					)}
					{aside && (
						<span className="ml-auto shrink-0 tabular-nums">{aside}</span>
					)}
				</h3>
			)}
			{children}
		</section>
	);
}

const rowStyle =
	"text-2sm flex h-8 w-full min-w-0 items-center gap-2.5 rounded-[9px] px-2.5 text-left";

/** One line: what it is on the left, what's new about it on the right. */
function Row({
	icon,
	media,
	children,
	aside,
	title,
	onClick,
}: {
	icon?: IconShape;
	media?: React.ReactNode;
	children: React.ReactNode;
	aside?: React.ReactNode;
	title?: string;
	onClick?: () => void;
}) {
	const content = (
		<>
			<span className="text-muted-foreground grid size-4 shrink-0 place-items-center">
				{icon ? <Icon icon={icon} size={15} /> : media}
			</span>
			<span className="min-w-0 flex-1 truncate">{children}</span>
			{aside && (
				<span className="text-soft flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
					{aside}
				</span>
			)}
		</>
	);
	return onClick ? (
		<button
			type="button"
			title={title}
			onClick={onClick}
			className={cn(
				rowStyle,
				"hover:bg-hover cursor-pointer transition-colors duration-100",
				focusRing,
			)}
		>
			{content}
		</button>
	) : (
		<div title={title} className={rowStyle}>
			{content}
		</div>
	);
}

/** A name, how full it is, and the number. All of them line up, whatever they measure. */
function Level({
	name,
	value,
	said,
}: {
	name: string;
	value: number;
	said: string;
}) {
	return (
		<div className="flex h-6 items-center gap-2.5 px-2.5 text-xs">
			<span className="text-muted-foreground w-18 shrink-0">{name}</span>
			<PixelMeter value={value} rows={3} label={name} />
			<span className="min-w-21 text-right tabular-nums">{said}</span>
		</div>
	);
}

const number = (value: number) =>
	value.toLocaleString(locale(), { maximumFractionDigits: 0 });

function Changes({ thread }: { thread: Thread }) {
	const { openView } = usePanelActions();
	const git = useAsked<GitFacts | null>(
		() => api.facts.git.query({ id: thread.projectId }),
		8000,
		`${thread.projectId} ${thread.status}`,
	);
	if (!git) return null;
	const { branch, ahead, behind, files, added, removed, hasRemote } = git;
	const canPush = files > 0 || (hasRemote && ahead > 0);
	const ask = () => {
		const { text } = draftOf(thread.id);
		const wish =
			files > 0
				? "Commit what's changed, with a clear message, and push it."
				: "Push the commits that are only on this PC.";
		changeDraft(thread.id, {
			text: text.trim() ? `${text.trimEnd()}\n\n${wish}` : wish,
		});
	};
	return (
		<Part>
			<Row
				icon={BranchIcon}
				aside={
					(ahead > 0 || behind > 0) && (
						<span
							title={`${ahead} commits only here, ${behind} only on the other side`}
						>
							{ahead > 0 && `↑${ahead}`} {behind > 0 && `↓${behind}`}
						</span>
					)
				}
			>
				{branch}
			</Row>
			<Row
				icon={CodeIcon}
				title="What the last turn changed"
				onClick={() => openView("changes")}
				aside={
					files > 0 ? (
						<span className="font-mono font-medium">
							<span className="text-success">+{number(added)}</span>{" "}
							<span className="text-destructive">−{number(removed)}</span>
						</span>
					) : (
						"None"
					)
				}
			>
				{files > 0
					? files === 1
						? "1 changed file"
						: `${files} changed files`
					: "Changes"}
			</Row>
			{canPush && (
				<Row
					icon={UploadIcon}
					title="Puts the request into the message box, for you to send"
					onClick={ask}
				>
					{files > 0 ? "Commit and push" : "Push"}
				</Row>
			)}
		</Part>
	);
}

/** The parts that are on the screen, by their Thread, so the message box doesn't say the same again. */
const beside = new Set<string>();
const listeners = new Set<() => void>();

/** While it's on the screen, this part of a Thread is here. */
function useShown(threadId: string, part: PartName, isShown: boolean) {
	React.useLayoutEffect(() => {
		if (!isShown) return;
		const key = `${threadId} ${part}`;
		const tell = () => {
			for (const listen of listeners) listen();
		};
		beside.add(key);
		tell();
		return () => {
			beside.delete(key);
			tell();
		};
	}, [threadId, part, isShown]);
}

/** Whether the details beside a Thread already show this part of it. */
export const useIsBeside = (threadId: string | null, part: PartName) =>
	React.useSyncExternalStore(
		(listen) => {
			listeners.add(listen);
			return () => listeners.delete(listen);
		},
		() => beside.has(`${threadId} ${part}`),
	);

type Look = "done" | "working" | "waiting" | "todo";
const blocks: Record<Look, string> = {
	done: "bg-success/75",
	working: "bg-lavender",
	waiting: "bg-warning/80",
	todo: "bg-foreground/12",
};

/** One block for each step, and the words of the one it's at. */
function Way({
	steps,
	now,
	onOpen,
}: {
	steps: { title: string; look: Look }[];
	now: string | undefined;
	onOpen: (index: number) => void;
}) {
	return (
		<>
			<div className="flex gap-1 px-2.5 pt-1 pb-1.5">
				{steps.map(({ title, look }, index) => (
					<button
						// biome-ignore lint/suspicious/noArrayIndexKey: they never change places.
						key={index}
						type="button"
						title={title}
						aria-label={title}
						onClick={() => onOpen(index)}
						className={cn(
							"h-2 min-w-0 flex-1 cursor-pointer rounded-[2.5px] transition-opacity duration-100 hover:opacity-70",
							blocks[look],
							focusRing,
						)}
					/>
				))}
			</div>
			<p className="text-2sm truncate px-2.5 pb-1" title={now}>
				{now ?? "All done"}
			</p>
		</>
	);
}

function Steps({ thread }: { thread: Thread }) {
	const { trail } = thread;
	useShown(thread.id, "steps", trail !== null);
	if (!trail) return null;
	const looks = marksOf(trail, thread).map(({ title, look }) => ({
		title,
		look:
			look === "done" || look === "todo"
				? look
				: look === "needs-you" || look === "waiting"
					? ("waiting" as const)
					: ("working" as const),
	}));
	const done = looks.filter(({ look }) => look === "done").length;
	const now =
		looks.find(({ look }) => look === "working" || look === "waiting") ??
		looks.find(({ look }) => look === "todo");
	return (
		<Part title="Steps" aside={`${done} of ${looks.length}`}>
			<Way
				steps={looks}
				now={now?.title}
				onOpen={(index) => openStep(thread.id, index)}
			/>
		</Part>
	);
}

function Workflow({ thread }: { thread: Thread }) {
	const navigate = useNavigate();
	const run = useWorkflowRun(thread.id);
	useShown(thread.id, "workflow", run !== undefined && run !== null);
	if (!run) return null;
	const { title, steps, workflowId } = run;
	const over = steps.filter(
		({ state }) => state === "done" || state === "skipped",
	).length;
	return (
		<Part title={title} aside={`${over} of ${steps.length}`}>
			<Way
				steps={steps.map(({ title, state }) => ({
					title,
					look:
						state === "running"
							? "working"
							: state === "waiting"
								? "todo"
								: "done",
				}))}
				now={
					steps.find(({ state }) => state === "running" || state === "waiting")
						?.title
				}
				onOpen={() =>
					void navigate({
						to: "/workflows/$workflowId",
						params: { workflowId },
					})
				}
			/>
		</Part>
	);
}

/** What the user wants to be true in the end. A click opens all of it, and the way out of it. */
function GoalPart({ thread }: { thread: Thread }) {
	const { goal } = thread;
	const [isOpen, setIsOpen] = React.useState(false);
	useShown(thread.id, "goal", goal !== null);
	if (!goal) return null;
	const { text, checks, reason } = goal;
	return (
		<Part
			title="Goal"
			aside={
				checks > 0 &&
				(checks === 1 ? "Checked once" : `Checked ${checks} times`)
			}
		>
			<button
				type="button"
				aria-expanded={isOpen}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"hover:bg-hover text-2sm flex cursor-pointer gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left transition-colors duration-100",
					focusRing,
				)}
			>
				<Icon
					icon={GoalIcon}
					size={15}
					className="text-lavender mt-0.5 shrink-0"
				/>
				<span
					className={cn(
						"min-w-0 [overflow-wrap:anywhere]",
						!isOpen && "line-clamp-2",
					)}
				>
					<Markdown inline>{text}</Markdown>
				</span>
			</button>
			{isOpen && (
				<div className="flex flex-col items-start gap-2 px-2.5 pt-1 pb-1.5">
					{reason && (
						<p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
							<span className="text-soft block">Still missing</span>
							{reason}
						</p>
					)}
					<Button
						variant="secondary"
						size="sm"
						title="The agent goes on, but stops when it thinks it’s done"
						onClick={() =>
							void attempt(api.thread.endGoal.mutate({ id: thread.id }))
						}
					>
						End the goal
					</Button>
				</div>
			)}
		</Part>
	);
}

function Since({ at }: { at: number }) {
	return formatDuration(useElapsed(at, true, 5000));
}

/** The rest is a click away, in the side panel. */
const MOST = 3;

function More({
	count,
	onClick,
	children = <>See all {count}</>,
}: {
	count: number;
	onClick: () => void;
	children?: React.ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"text-soft hover:text-foreground cursor-pointer rounded-md px-1 text-xs transition-colors duration-100",
				focusRing,
			)}
		>
			{children}
		</button>
	);
}

function Agents({ thread }: { thread: Thread }) {
	const { openDelegate, openView } = usePanelActions();
	const children = useChildren(thread.id);
	const isActive = (one: Thread) => one.status === "needs-you" || isBusy(one);
	// Whoever is done says nothing new, and would push the others out.
	const sorted = children
		.filter(isActive)
		.toSorted(
			(a, b) =>
				Number(b.status === "needs-you") - Number(a.status === "needs-you"),
		);
	useShown(thread.id, "agents", children.length > 0);
	if (children.length === 0) return null;
	if (sorted.length === 0) {
		return (
			<Part>
				<Row
					icon={DelegateIcon}
					onClick={() => openView("agents")}
					aside={<Icon icon={ArrowRightIcon} size={13} />}
				>
					{children.length === 1
						? "See the finished sub-agent"
						: `See all ${children.length} finished sub-agents`}
				</Row>
			</Part>
		);
	}
	const done = children.length - sorted.length;
	return (
		<Part
			title="Sub-agents"
			aside={
				sorted.length > MOST ? (
					<More count={children.length} onClick={() => openView("agents")} />
				) : done > 0 ? (
					<More count={done} onClick={() => openView("agents")}>
						{`See ${done} finished`}
					</More>
				) : (
					sorted.length
				)
			}
		>
			{thread.reason === "delegates" && (
				<div className="flex items-center">
					<Row media={<PixelIcon name="waiting" />}>
						<span className="text-muted-foreground">Waits for them</span>
					</Row>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Stop"
						title="Stop"
						onClick={() =>
							void attempt(api.thread.stop.mutate({ id: thread.id }))
						}
					>
						<Icon icon={StopIcon} size={14} />
					</Button>
				</div>
			)}
			{sorted.slice(0, MOST).map((child) => (
				<Row
					key={child.id}
					title={child.title}
					media={
						<PixelIcon
							name={
								child.status === "needs-you"
									? "needs-you"
									: child.status === "working"
										? "working"
										: "waiting"
							}
						/>
					}
					aside={<Since at={child.statusSince} />}
					onClick={() => openDelegate(child.id)}
				>
					{child.title}
				</Row>
			))}
		</Part>
	);
}

/** What runs in the background. The command is always there, and a click shows all of it. */
function JobRow({
	job: { id, title, command, share, startedAt },
	onStop,
}: {
	job: Job;
	onStop: () => void;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const said = command?.trim();
	const isSame = said === title;
	return (
		<div className="flex items-start">
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={isOpen ? `job-${id}` : undefined}
				disabled={!said}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"text-2sm enabled:hover:bg-hover flex min-w-0 flex-1 gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left transition-colors duration-100 enabled:cursor-pointer",
					focusRing,
				)}
			>
				<span className="grid h-5 w-4 shrink-0 place-items-center">
					<PixelIcon name="working" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="flex min-w-0 items-baseline gap-2">
						<span
							className={cn(
								"min-w-0 flex-1",
								isOpen ? "[overflow-wrap:anywhere]" : "truncate",
								isSame && "font-mono text-xs",
							)}
						>
							{title}
						</span>
						<span className="text-soft shrink-0 text-xs tabular-nums">
							{typeof share === "number" ? (
								`${Math.round(share * 100)}%`
							) : (
								<Since at={startedAt} />
							)}
						</span>
					</span>
					{said && !isSame && (
						<code
							id={`job-${id}`}
							className={cn(
								"text-soft block pt-0.5 font-mono text-xs",
								isOpen
									? "max-h-48 overflow-y-auto [overflow-wrap:anywhere] whitespace-pre-wrap"
									: "truncate",
							)}
						>
							{isOpen ? said : said.replace(/\s+/g, " ")}
						</code>
					)}
				</span>
			</button>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Stop this job"
				title="Stop this job"
				onClick={onStop}
			>
				<Icon icon={StopIcon} size={14} />
			</Button>
		</div>
	);
}

function Jobs({ thread }: { thread: Thread }) {
	const all = useOverviewPart(({ jobs }) => jobs);
	const jobs = all.filter(({ threadId }) => threadId === thread.id);
	useShown(thread.id, "jobs", jobs.length > 0);
	if (jobs.length === 0) return null;
	return (
		<Part title="In the background">
			{jobs.map((job) => (
				<JobRow
					key={job.id}
					job={job}
					onStop={() =>
						void attempt(
							api.thread.stopJob.mutate({ id: thread.id, jobId: job.id }),
						)
					}
				/>
			))}
		</Part>
	);
}

/** What comes back to this Thread by itself, or was set up in it. */
function Scheduled({ thread }: { thread: Thread }) {
	const all = useOverviewPart(({ schedules }) => schedules);
	const own = all
		.filter(
			({ threadId, madeBy, isOn }) =>
				isOn && (threadId === thread.id || madeBy?.threadId === thread.id),
		)
		.toSorted((a, b) => (a.nextAt ?? 0) - (b.nextAt ?? 0));
	if (own.length === 0) return null;
	const open = () => askForSettings("schedules");
	return (
		<Part
			title="Scheduled"
			aside={
				own.length > MOST ? (
					<More count={own.length} onClick={open} />
				) : (
					own.length
				)
			}
		>
			{own.slice(0, MOST).map(({ id, title, prompt, when, nextAt, last }) => (
				<Row
					key={id}
					icon={ScheduleIcon}
					title={prompt}
					onClick={open}
					aside={
						last === "running"
							? "Runs now"
							: last === "waiting"
								? "Waits"
								: nextAt
									? formatNext(nextAt)
									: when.type === "request" && "Listens"
					}
				>
					{title}
				</Row>
			))}
		</Part>
	);
}

function Designs({ thread }: { thread: Thread }) {
	const { openDesign } = usePanelActions();
	const children = useChildren(thread.id);
	const makers = new Set([thread.id, ...children.map(({ id }) => id)]);
	const own = (useDesigns()?.designs ?? [])
		.filter(
			({ id, threads }) =>
				id !== PIECES && threads.some((one) => makers.has(one)),
		)
		.toSorted((a, b) => b.updatedAt - a.updatedAt);
	if (own.length === 0) return null;
	return (
		<Part
			title="Designs"
			aside={
				own.length > MOST ? (
					<More count={own.length} onClick={() => openDesign(undefined)} />
				) : (
					own.length
				)
			}
		>
			{own
				.slice(0, MOST)
				.map(({ id, title, openComments, chosen, variants }) => (
					<Row
						key={id}
						icon={DesignIcon}
						title={title}
						onClick={() => openDesign(id)}
						aside={
							openComments > 0
								? openComments === 1
									? "1 comment"
									: `${openComments} comments`
								: chosen
									? "Chosen"
									: variants.length > 1
										? `${variants.length} variants`
										: undefined
						}
					>
						{title}
					</Row>
				))}
		</Part>
	);
}

function Models({ thread }: { thread: Thread }) {
	const { openModel } = usePanelActions();
	const children = useChildren(thread.id);
	const makers = new Set([thread.id, ...children.map(({ id }) => id)]);
	const urgency = { review: 0, exporting: 1, working: 1, stopped: 2, ready: 3 };
	const own = (useModels()?.models ?? [])
		.filter(({ threadId }) => threadId && makers.has(threadId))
		.toSorted(
			(a, b) =>
				urgency[stateOf(a)] - urgency[stateOf(b)] || b.updatedAt - a.updatedAt,
		);
	if (own.length === 0) return null;
	return (
		<Part
			title="3D models"
			aside={
				own.length > MOST ? (
					<More count={own.length} onClick={() => openModel(undefined)} />
				) : (
					own.length
				)
			}
		>
			{own.slice(0, MOST).map((model) => {
				const state = stateOf(model);
				return (
					<Row
						key={model.id}
						icon={AssetIcon}
						title={model.title}
						onClick={() => openModel({ id: model.id })}
						aside={
							state === "review" ? (
								<span className="text-warning">Look at it</span>
							) : state === "ready" ? (
								"Ready"
							) : state === "stopped" ? (
								"Stopped"
							) : model.share > 0 ? (
								`${Math.round(model.share * 100)}%`
							) : (
								"Being made"
							)
						}
					>
						{model.title}
					</Row>
				);
			})}
		</Part>
	);
}

function Studio({ thread }: { thread: Thread }) {
	const navigate = useNavigate();
	const found = useThreadStudio(thread.id);
	if (!found) return null;
	const { studio, isWaiting } = found;
	return (
		<Part>
			<Row
				icon={StudioIcon}
				title="See all Studios"
				onClick={() => void navigate({ to: "/studios" })}
				aside={<StudioStatus state={isWaiting ? "waiting" : studio.state} />}
			>
				{studio.name}
			</Row>
		</Part>
	);
}

function Limits({ thread }: { thread: Thread }) {
	const { usage, codexNews } = useOverview();
	const plan = plansOf(usage).find(
		({ provider }) => provider === thread.provider,
	);
	if (!plan) return null;
	return (
		<Part
			title={
				<>
					<ProviderIcon
						provider={plan.provider}
						size={13}
						className="text-muted-foreground"
					/>
					Usage limits
				</>
			}
			aside={plan.plan}
		>
			<div className="flex flex-col gap-2 px-2.5 pt-0.5 pb-1 text-xs">
				<PlanLines plan={plan} />
				{thread.provider === "codex" && codexNews && (
					<CodexNewsLine news={codexNews} isShort />
				)}
			</div>
		</Part>
	);
}

function Context({ thread }: { thread: Thread }) {
	const { tokens, tokenLimit } = thread;
	if (tokens === 0) return null;
	const limit = tokens > tokenLimit ? 1_000_000 : tokenLimit;
	return (
		<Level
			name="Context"
			value={tokens / limit}
			said={`${formatTokens(tokens)} / ${formatTokens(limit)}`}
		/>
	);
}

function Machine({ thread }: { thread: Thread }) {
	const facts = useAsked<MachineFacts>(
		() => api.facts.machine.query({ id: thread.projectId }),
		2500,
		thread.projectId,
	);
	if (!facts) return null;
	const { cpu, memory, disk } = facts;
	const of = ({ used, all }: { used: number; all: number }) =>
		`${number(used)} / ${number(all)} GB`;
	return (
		<>
			<Level name="Processor" value={cpu} said={`${Math.round(cpu * 100)}%`} />
			<Level name="Memory" value={memory.used / memory.all} said={of(memory)} />
			{disk && (
				<Level name="Disk" value={disk.used / disk.all} said={of(disk)} />
			)}
		</>
	);
}

/** The slim card beside a Thread. It steps aside for the side panel. */
export function ThreadAside({ thread }: { thread: Thread }) {
	const [hidden, show] = useHiddenParts();
	const has = (name: PartName) => !hidden.includes(name);
	return (
		<aside
			data-slot="thread-aside"
			aria-label="Details"
			className="glass-panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-[17px]"
		>
			<div className="flex h-10 shrink-0 items-center pr-1.5 pl-4">
				<h2 className="text-2sm font-medium">Details</h2>
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label="Choose what's shown"
								title="Choose what’s shown"
								className="ml-auto"
							/>
						}
					>
						<Icon icon={MoreIcon} size={15} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuGroup>
							<DropdownMenuLabel>
								Shown when there’s something
							</DropdownMenuLabel>
							{names.map((name) => (
								<DropdownMenuCheckboxItem
									key={name}
									checked={has(name)}
									closeOnClick={false}
									onCheckedChange={(isOn) => show(name, isOn)}
								>
									{parts[name]}
								</DropdownMenuCheckboxItem>
							))}
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			<ScrollArea className="border-divider border-t">
				<div className="flex flex-col">
					{has("changes") && <Changes thread={thread} />}
					{has("goal") && <GoalPart thread={thread} />}
					{has("workflow") && <Workflow thread={thread} />}
					{has("steps") && <Steps thread={thread} />}
					{has("agents") && <Agents thread={thread} />}
					{has("jobs") && <Jobs thread={thread} />}
					{has("schedules") && <Scheduled thread={thread} />}
					{has("designs") && <Designs thread={thread} />}
					{has("models") && <Models thread={thread} />}
					{has("studio") && <Studio thread={thread} />}
					{has("limits") && <Limits thread={thread} />}
					{(has("context") || has("machine")) && (
						<Part>
							{has("context") && <Context thread={thread} />}
							{has("machine") && <Machine thread={thread} />}
						</Part>
					)}
				</div>
			</ScrollArea>
		</aside>
	);
}
