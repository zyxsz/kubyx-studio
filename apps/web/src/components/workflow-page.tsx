import type { Workflow, WorkflowRun } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	Page,
	PageHeader,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	AddIcon,
	ArrowDownIcon,
	CloseIcon,
	DeleteIcon,
	EditIcon,
	FeatureIcon,
	MoreIcon,
	PlayIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useProject, useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { usePrepareThread } from "@/lib/work";
import {
	categoriesOf,
	stepAt,
	tagOf,
	useRunWorkflow,
	useWorkflows,
} from "@/lib/workflows";
import { Category, StepBars, StepNode, threadLine } from "./workflow-parts";

type EditedStep = { key: string; title: string; text: string };
type Edited = Pick<Workflow, "title" | "about" | "categories"> & {
	steps: EditedStep[];
};

const newStep = (): EditedStep => ({
	key: crypto.randomUUID(),
	title: "",
	text: "",
});

const toEdited = (workflow: Workflow | undefined): Edited => ({
	title: workflow?.title ?? "",
	about: workflow?.about ?? "",
	categories: workflow?.categories ?? [],
	steps: workflow?.steps.map((step) => ({ ...newStep(), ...step })) ?? [
		newStep(),
	],
});

/** Chips that are typed. Enter or a comma ends one, and the ones other workflows have are offered. */
function Categories({
	value,
	known,
	onChange,
}: {
	value: string[];
	known: string[];
	onChange: (value: string[]) => void;
}) {
	const [text, setText] = React.useState("");
	const has = (name: string) =>
		value.some((one) => one.toLowerCase() === name.toLowerCase());
	const add = (name: string) => {
		const clean = name.trim().slice(0, 30);
		if (clean && !has(clean) && value.length < 5) onChange([...value, clean]);
		setText("");
	};
	const offered = known.filter(
		(name) => !has(name) && name.toLowerCase().includes(text.toLowerCase()),
	);
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{value.map((name) => (
				<Category key={name} className="gap-1 pr-1">
					{name}
					<button
						type="button"
						aria-label={`Remove ${name}`}
						onClick={() => onChange(value.filter((one) => one !== name))}
						className={cn(
							"hover:text-foreground grid size-4 cursor-pointer place-items-center rounded-full",
							focusRing,
						)}
					>
						<Icon icon={CloseIcon} size={10} />
					</button>
				</Category>
			))}
			{value.length < 5 && (
				<>
					<Input
						aria-label="Add a category"
						placeholder="Add a category"
						value={text}
						onChange={({ target }) => setText(target.value)}
						onBlur={() => add(text)}
						onKeyDown={(event) => {
							if (event.key === "Enter" || event.key === ",") {
								event.preventDefault();
								add(text);
							} else if (event.key === "Backspace" && !text) {
								onChange(value.slice(0, -1));
							}
						}}
						className="h-7 w-36"
					/>
					{offered.slice(0, 6).map((name) => (
						<button
							key={name}
							type="button"
							// Before the box loses the cursor and adds what's typed.
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => add(name)}
							className={cn(
								"text-soft hover:text-foreground inset-ring-foreground/12 h-5.5 cursor-pointer rounded-full px-2.5 text-xs inset-ring transition-colors duration-100",
								focusRing,
							)}
						>
							{name}
						</button>
					))}
				</>
			)}
		</div>
	);
}

function Editor({
	workflow,
	projectId,
	known,
	onDone,
}: {
	/** Left out for a new one. */
	workflow?: Workflow;
	projectId: string;
	known: string[];
	/** With the id once it's saved. */
	onDone: (id?: string) => void;
}) {
	const [edited, setEdited] = React.useState(() => toEdited(workflow));
	const [isSaving, setIsSaving] = React.useState(false);
	const list = React.useRef<HTMLOListElement>(null);
	const change = (next: Partial<Edited>) =>
		setEdited((before) => ({ ...before, ...next }));
	const { title, about, categories, steps } = edited;
	const setStep = (key: string, next: Partial<EditedStep>) =>
		change({
			steps: steps.map((step) =>
				step.key === key ? { ...step, ...next } : step,
			),
		});
	const move = (index: number, by: number) => {
		const next = [...steps];
		const [step] = next.splice(index, 1);
		if (step) next.splice(index + by, 0, step);
		change({ steps: next });
	};
	const add = (index: number) => {
		const step = newStep();
		change({ steps: steps.toSpliced(index, 0, step) });
		requestAnimationFrame(() =>
			list.current
				?.querySelector<HTMLInputElement>(`[data-step="${step.key}"] input`)
				?.focus(),
		);
	};
	const written = steps.filter((step) => step.title.trim());
	const isReady = Boolean(title.trim()) && written.length > 0;
	const save = async () => {
		if (!isReady || isSaving) return;
		setIsSaving(true);
		const saved = await attempt(
			api.workflow.save.mutate({
				id: projectId,
				workflow: workflow?.id,
				title,
				about,
				categories,
				steps: written.map(({ title, text }) => ({ title, text })),
			}),
		);
		setIsSaving(false);
		if (saved) onDone(saved.id);
	};
	return (
		<Page>
			<form
				className="flex flex-col gap-7"
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<div className="-mt-2 flex min-h-8 items-center gap-2">
					<h1 className="text-soft flex-1 text-sm">
						{workflow ? "Edit the workflow" : "New workflow"}
					</h1>
					<Button type="button" variant="ghost" onClick={() => onDone()}>
						Cancel
					</Button>
					<Button type="submit" loading={isSaving} disabled={!isReady}>
						{workflow ? "Save" : "Create"}
					</Button>
				</div>
				<div className="flex flex-col gap-3">
					<Input
						autoFocus={!workflow}
						aria-label="Title"
						placeholder="Name, such as Pet pace"
						value={title}
						maxLength={80}
						onChange={({ target }) => change({ title: target.value })}
						className="h-11 rounded-xl text-lg font-medium"
					/>
					<Textarea
						aria-label="Description"
						placeholder="When to use it, and what comes out"
						value={about}
						maxLength={400}
						onChange={({ target }) => change({ about: target.value })}
					/>
					<Categories
						value={categories}
						known={known}
						onChange={(categories) => change({ categories })}
					/>
				</div>
				<ol ref={list} className="flex flex-col">
					{steps.map(({ key, title, text }, index) => (
						<li
							key={key}
							data-step={key}
							className={cn("group/step relative flex gap-4 pb-5", threadLine)}
						>
							<StepNode number={index + 1} />
							<div className="flex min-w-0 flex-1 flex-col gap-1.5">
								<div className="flex items-center gap-0.5">
									<Input
										aria-label={`Step ${index + 1}`}
										placeholder="What this step does"
										value={title}
										maxLength={80}
										onChange={({ target }) =>
											setStep(key, { title: target.value })
										}
										onKeyDown={(event) => {
											if (event.key !== "Enter") return;
											event.preventDefault();
											add(index + 1);
										}}
										className="mr-1 font-medium"
									/>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label="Move up"
										disabled={index === 0}
										onClick={() => move(index, -1)}
									>
										<Icon
											icon={ArrowDownIcon}
											size={14}
											className="rotate-180"
										/>
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label="Move down"
										disabled={index === steps.length - 1}
										onClick={() => move(index, 1)}
									>
										<Icon icon={ArrowDownIcon} size={14} />
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label="Remove this step"
										disabled={steps.length === 1}
										onClick={() =>
											change({ steps: steps.filter((one) => one.key !== key) })
										}
									>
										<Icon icon={DeleteIcon} size={14} />
									</Button>
								</div>
								<Textarea
									aria-label={`How step ${index + 1} is done`}
									placeholder="How it’s done: files, tools, what to watch out for, and what you decide"
									value={text}
									maxLength={6000}
									onChange={({ target }) =>
										setStep(key, { text: target.value })
									}
								/>
							</div>
						</li>
					))}
				</ol>
				<Button
					type="button"
					variant="secondary"
					onClick={() => add(steps.length)}
					className="-mt-7 ml-10 self-start"
				>
					<Icon icon={AddIcon} size={14} />
					Add a step
				</Button>
			</form>
		</Page>
	);
}

const stateNames: Record<WorkflowRun["state"], string> = {
	running: "Running",
	done: "Finished",
	stopped: "Ended early",
};

function RunRow({ run }: { run: WorkflowRun }) {
	const navigate = useNavigate();
	const threads = useThreads();
	const thread = threads.find(({ id }) => id === run.threadId);
	return (
		<button
			type="button"
			disabled={!thread}
			onClick={() =>
				void navigate({
					to: "/threads/$threadId",
					params: { threadId: run.threadId },
				})
			}
			className={cn(
				"hover:bg-hover flex min-h-12 cursor-pointer items-center gap-4 px-4 py-2 text-left text-sm transition-colors duration-100 first:rounded-t-2xl last:rounded-b-2xl disabled:cursor-default disabled:hover:bg-transparent",
				focusRing,
			)}
		>
			<span className="min-w-0 flex-1 truncate">
				{thread?.title ?? "A Thread that’s gone"}
			</span>
			<StepBars
				steps={run.steps}
				isActive={run.state === "running" && thread?.status === "working"}
				className="w-28 shrink-0"
			/>
			<span className="text-muted-foreground w-24 shrink-0 text-xs">
				{run.state === "running"
					? `Step ${stepAt(run) + 1} of ${run.steps.length}`
					: stateNames[run.state]}
			</span>
			<span className="text-soft w-32 shrink-0 text-right text-xs tabular-nums">
				{formatWhen(run.endedAt ?? run.startedAt)}
			</span>
		</button>
	);
}

const SHOWN_RUNS = 8;

/** One workflow: what it's for, its steps, and when it ran. */
export function WorkflowPage({ id }: { id: string }) {
	const all = useWorkflows();
	const project = useProject();
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const start = useRunWorkflow();
	const threads = useThreads();
	const [isEditing, setIsEditing] = React.useState(false);
	const [isAsking, setIsAsking] = React.useState(false);
	const goBack = () => void navigate({ to: "/workflows" });
	const isNew = id === "new";
	const workflow = all?.workflows.find((one) => one.id === id);
	const isGone = all !== null && !workflow && !isNew;
	React.useEffect(() => {
		// One that was just made may not be in the list yet.
		if (!isGone) return;
		const timer = setTimeout(() => void navigate({ to: "/workflows" }), 1500);
		return () => clearTimeout(timer);
	}, [isGone, navigate]);
	if (!all || !project || isGone) {
		return <Loading title="Opening the workflow" />;
	}
	const known = categoriesOf(all.workflows);
	if (!workflow || isEditing) {
		return (
			<Editor
				key={id}
				workflow={workflow}
				projectId={project.id}
				known={known}
				onDone={(saved) => {
					setIsEditing(false);
					if (!isNew) return;
					if (!saved) goBack();
					else {
						void navigate({
							to: "/workflows/$workflowId",
							params: { workflowId: saved },
							replace: true,
						});
					}
				}}
			/>
		);
	}
	const runs = all.runs.filter(({ workflowId }) => workflowId === id);
	const running = runs.find(({ state }) => state === "running");
	const isActive =
		threads.find((thread) => thread.id === running?.threadId)?.status ===
		"working";
	return (
		<Page>
			<PageHeader
				title={workflow.title}
				detail={workflow.about}
				back={{ label: "Workflows", onClick: goBack }}
			>
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={<Button variant="ghost" size="icon" aria-label="More" />}
					>
						<Icon icon={MoreIcon} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem
							onClick={() =>
								void prepare({
									text: `Change the workflow ${tagOf(workflow)}, without running it: `,
								})
							}
						>
							<Icon icon={FeatureIcon} className="text-muted-foreground" />
							Change it with an agent
						</DropdownMenuItem>
						<DropdownMenuItem
							variant="destructive"
							onClick={() => setIsAsking(true)}
						>
							<Icon icon={DeleteIcon} />
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
				<Button variant="secondary" onClick={() => setIsEditing(true)}>
					<Icon icon={EditIcon} size={14} />
					Edit
				</Button>
				<Button
					title="Writes it into a new Thread, where you add what it’s for"
					onClick={() => start(workflow)}
				>
					<Icon icon={PlayIcon} size={13} />
					Run
				</Button>
			</PageHeader>
			{workflow.categories.length > 0 && (
				<div className="-mt-3 flex flex-wrap gap-1.5">
					{workflow.categories.map((name) => (
						<Category key={name}>{name}</Category>
					))}
				</div>
			)}
			<ol className="flex flex-col">
				{workflow.steps.map(({ title, text }, index) => {
					const step = running?.steps[index];
					return (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: two steps may have the same title.
							key={index}
							className={cn("relative flex gap-4 pb-6", threadLine)}
						>
							<StepNode
								number={index + 1}
								state={step?.state}
								isActive={isActive}
							/>
							<div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
								<h2 className="text-sm font-medium">{title}</h2>
								{text && (
									<Markdown className="text-muted-foreground text-sm select-text">
										{text}
									</Markdown>
								)}
								{step?.note && (
									<p className="text-lavender text-xs text-pretty">
										{step.note}
									</p>
								)}
							</div>
						</li>
					);
				})}
			</ol>
			{runs.length > 0 && (
				<PageSection title="Runs" count={runs.length}>
					{runs.slice(0, SHOWN_RUNS).map((run) => (
						<RunRow key={run.id} run={run} />
					))}
				</PageSection>
			)}
			<Dialog
				open={isAsking}
				onOpenChange={setIsAsking}
				title={`Delete the workflow “${workflow.title}”?`}
				description="Its file goes from the Project. Threads that ran it stay."
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setIsAsking(false)}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={() => {
							goBack();
							void attempt(
								api.workflow.delete.mutate({ id: project.id, workflow: id }),
							);
						}}
					>
						Delete
					</Button>
				</DialogFooter>
			</Dialog>
		</Page>
	);
}
