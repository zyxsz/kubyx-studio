import type { Workflow, WorkflowRun } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Loading } from "@kubyx-studio/ui/components/loading";
import {
	AssetIcon,
	EditIcon,
	PlayIcon,
	PlaytestIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { usePrepareThread } from "@/lib/work";
import {
	categoriesOf,
	findWorkflows,
	stepAt,
	useRunWorkflow,
	useWorkflows,
} from "@/lib/workflows";
import { Category, StepNode, threadLine } from "./workflow-parts";

const SHOWN_STEPS = 4;
/** With fewer than these, everything is in view anyway. */
const WORTH_SEARCHING = 6;

export const steps = (count: number) =>
	`${count} ${count === 1 ? "step" : "steps"}`;

function WorkflowCard({
	workflow,
	runs,
	onOpen,
}: {
	workflow: Workflow;
	runs: WorkflowRun[];
	onOpen: () => void;
}) {
	const threads = useThreads();
	const start = useRunWorkflow();
	const running = runs.find(({ state }) => state === "running");
	const thread = threads.find(({ id }) => id === running?.threadId);
	const last = runs[0];
	const isActive = thread?.status === "working";
	// While it runs, the steps around the one it's on say more than the first ones.
	const from = running
		? Math.min(
				Math.max(0, stepAt(running) - 1),
				Math.max(0, workflow.steps.length - SHOWN_STEPS),
			)
		: 0;
	const more = workflow.steps.length - from - SHOWN_STEPS;
	return (
		<article
			data-slot="workflow-card"
			className="group/card inset-ring-divider hover:inset-ring-foreground/18 relative flex flex-col rounded-[20px] bg-[#1c1b20] p-1.5 inset-ring transition-shadow duration-150"
		>
			<header className="flex flex-col gap-1 px-3.5 pt-3 pb-3.5">
				<h2 className="flex min-w-0 items-baseline gap-3 text-base font-medium tracking-tight">
					{/* The whole card opens it. What's above it stays its own button. */}
					<button
						type="button"
						onClick={onOpen}
						className={cn(
							"min-w-0 flex-1 cursor-pointer truncate rounded-md text-left after:absolute after:inset-0 after:rounded-[20px]",
							focusRing,
						)}
					>
						{workflow.title}
					</button>
					<span className="text-soft shrink-0 text-xs font-normal tracking-normal tabular-nums">
						{steps(workflow.steps.length)}
					</span>
				</h2>
				{workflow.about && (
					<p className="text-muted-foreground text-2sm line-clamp-2 min-h-[2lh] text-pretty">
						{workflow.about}
					</p>
				)}
			</header>
			<ol
				className={cn(
					"relative flex flex-1 flex-col overflow-hidden rounded-[14px] bg-[#141317] px-3.5 pt-3.5",
					more > 0
						? "[mask:linear-gradient(#000_calc(100%-46px),rgb(0_0_0/20%))]"
						: "pb-1",
				)}
			>
				{workflow.steps
					.slice(from, from + SHOWN_STEPS)
					.map(({ title }, index) => {
						const state = running?.steps[from + index]?.state;
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: two steps may have the same title.
								key={index}
								className={cn(
									"relative flex min-h-9 items-start gap-3",
									threadLine,
								)}
							>
								<StepNode
									number={from + index + 1}
									state={state}
									isActive={isActive}
								/>
								<span
									className={cn(
										"text-foreground/85 text-2sm min-w-0 truncate pt-0.5",
										state === "running" && "text-foreground font-medium",
										state === "waiting" && "text-muted-foreground",
									)}
								>
									{title}
								</span>
							</li>
						);
					})}
			</ol>
			<footer className="flex min-h-12 items-center gap-2 pt-1.5 pr-1 pl-3.5">
				{running ? (
					<p className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
						Step {stepAt(running) + 1} of {running.steps.length}
						{thread && ` in “${thread.title}”`}
					</p>
				) : (
					<>
						<span className="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
							{workflow.categories.map((name) => (
								<Category key={name}>{name}</Category>
							))}
						</span>
						{last && (
							<span className="text-faint shrink-0 text-xs">
								Ran {formatWhen(last.endedAt ?? last.startedAt)}
							</span>
						)}
					</>
				)}
				<Button
					variant="secondary"
					title="Start it in a new Thread"
					onClick={() => start(workflow)}
					className="z-1 shrink-0"
				>
					<Icon icon={PlayIcon} size={13} />
					Run
				</Button>
			</footer>
		</article>
	);
}

const ideas = [
	{
		icon: AssetIcon,
		title: "A new pet, from idea to game",
		detail: "Ideas, model, animations, paces, review",
		text: "Make a workflow with me for adding a new pet, from the first idea until it’s in the game. Look at how we did it before, and ask me what always has to happen.",
	},
	{
		icon: PlaytestIcon,
		title: "Check the game before publishing",
		detail: "What to play, what to look at, what to fix first",
		text: "Make a workflow with me for checking the game before I publish it. Look at what usually breaks, and ask me what always has to be tested.",
	},
	{
		icon: EditIcon,
		title: "Something else",
		detail: "Describe it, or let the agent learn from a Thread",
		text: "Make a workflow with me for ",
	},
];

/** Everything that's written down as steps, for the user and for agents. */
export function WorkflowsPage() {
	const all = useWorkflows();
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const [search, setSearch] = React.useState("");
	const [category, setCategory] = React.useState<string | null>(null);
	if (!all) return <Loading title="Opening the workflows" />;
	const { workflows, runs } = all;
	const make = () =>
		void navigate({
			to: "/workflows/$workflowId",
			params: { workflowId: "new" },
		});
	if (workflows.length === 0) {
		return (
			<Empty>
				<EmptyMedia icon={WorkflowIcon} />
				<EmptyHeader>
					<EmptyTitle>No workflows yet</EmptyTitle>
					<EmptyDescription>
						A workflow is work you do again and again, written down as steps.
						Type ! and its name in a message, and the agent knows everything it
						has to do.
					</EmptyDescription>
				</EmptyHeader>
				<EmptySuggestions>
					{ideas.map(({ icon, title, detail, text }) => (
						<EmptySuggestion
							key={title}
							icon={icon}
							detail={detail}
							onClick={() => void prepare({ text })}
						>
							{title}
						</EmptySuggestion>
					))}
				</EmptySuggestions>
				<Button variant="ghost" onClick={make} className="mt-3">
					Write one yourself
				</Button>
			</Empty>
		);
	}
	const categories = categoriesOf(workflows);
	const chosen = category && categories.includes(category) ? category : null;
	const shown = findWorkflows(workflows, search, chosen);
	return (
		<div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
			<div className="mx-auto flex w-full max-w-240 flex-col gap-6 px-8 pt-8 pb-14">
				<header className="flex flex-wrap items-end gap-4">
					<div className="min-w-60 flex-1">
						<h1 className="text-2xl font-medium tracking-tight">Workflows</h1>
						<p className="text-muted-foreground pt-1 text-sm text-pretty">
							Type ! and a name in a message, and the agent follows its steps.
						</p>
					</div>
					<div className="flex gap-2">
						<Button variant="secondary" onClick={make}>
							Write one
						</Button>
						<Button
							onClick={() =>
								void prepare({ text: "Make a workflow with me for " })
							}
						>
							Make one with an agent
						</Button>
					</div>
				</header>
				{(categories.length > 0 || workflows.length >= WORTH_SEARCHING) && (
					<div className="flex flex-wrap items-center gap-2">
						{workflows.length >= WORTH_SEARCHING && (
							<Input
								aria-label="Search the workflows"
								placeholder="Search"
								value={search}
								onChange={({ target }) => setSearch(target.value)}
								className="w-52"
							/>
						)}
						{categories.length > 0 && (
							<div
								role="radiogroup"
								aria-label="Category"
								className="flex flex-wrap gap-1"
							>
								{[null, ...categories].map((name) => (
									// biome-ignore lint/a11y/useSemanticElements: it's a button that looks like a tab.
									<button
										key={name ?? ""}
										type="button"
										role="radio"
										aria-checked={chosen === name}
										onClick={() => setCategory(name)}
										className={cn(
											"text-muted-foreground hover:bg-hover aria-checked:bg-secondary aria-checked:text-foreground h-7 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors duration-100",
											focusRing,
										)}
									>
										{name ?? "All"}
									</button>
								))}
							</div>
						)}
					</div>
				)}
				{shown.length > 0 ? (
					<div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4">
						{shown.map((workflow) => (
							<WorkflowCard
								key={workflow.id}
								workflow={workflow}
								runs={runs.filter(
									({ workflowId }) => workflowId === workflow.id,
								)}
								onOpen={() =>
									void navigate({
										to: "/workflows/$workflowId",
										params: { workflowId: workflow.id },
									})
								}
							/>
						))}
					</div>
				) : (
					<p className="text-muted-foreground py-10 text-center text-sm">
						Nothing here fits that.
					</p>
				)}
			</div>
		</div>
	);
}
