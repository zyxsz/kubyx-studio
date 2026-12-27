import {
	type MemoryPage as MemoryInfo,
	type MemoryKind,
	type MemoryState,
	memoryKinds,
	type Project,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Label } from "@kubyx-studio/ui/components/label";
import { Loading, LoadingLine } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { MemoryItem } from "@kubyx-studio/ui/components/memory-item";
import { PageNotice, PageSection } from "@kubyx-studio/ui/components/page";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	AddIcon,
	DeleteIcon,
	MemoryIcon,
	SendIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { isReady, useMemory } from "@/lib/memory";
import { isBusy, useProject, useThreads } from "@/lib/overview";
import { KindMark, MemoryMap, MemoryReader, useLinks } from "./memory-map";

export const kindNames: Record<
	MemoryKind,
	{ one: string; many: string; detail?: string }
> = {
	rule: {
		one: "Rule",
		many: "Rules",
		detail: "Every agent reads these before it starts",
	},
	fact: { one: "Good to know", many: "Good to know" },
	plan: { one: "Plan", many: "Plans" },
};

const plural = (count: number, one: string, many = `${one}s`) =>
	`${count} ${count === 1 ? one : many}`;

/** How this PC shows them. */
const LOOK = "kubyx.memory.look";

type Editing = { path?: string; title: string; kind: MemoryKind; text: string };

/** The user says what to change, and an agent does it. The result only shows up in the editor. */
function AskAgent({
	projectId,
	memory,
	onChange,
	onBusy,
}: {
	projectId: string;
	memory: Editing;
	onChange: (memory: Editing) => void;
	onBusy: (isBusy: boolean) => void;
}) {
	const [wish, setWish] = React.useState("");
	const [before, setBefore] = React.useState<Editing>();
	const [work, setWork] = React.useState<AbortController>();
	// Closing the editor also stops the agent.
	React.useEffect(() => () => work?.abort(), [work]);
	const isEmpty = !memory.title && !memory.text;
	const ask = async () => {
		if (!wish.trim() || work) return;
		const controller = new AbortController();
		setWork(controller);
		onBusy(true);
		const { title, kind, text } = memory;
		try {
			const changed = await api.memory.rewrite.mutate(
				{ id: projectId, title, kind, text, wish },
				{ signal: controller.signal },
			);
			setBefore(memory);
			onChange({ ...memory, ...changed });
			setWish("");
		} catch (error) {
			if (!controller.signal.aborted) {
				notify({
					kind: "error",
					title: "The agent couldn’t change it",
					description: error instanceof Error ? error.message : undefined,
				});
			}
		}
		setWork(undefined);
		onBusy(false);
	};
	return (
		<div className="bg-foreground/4 inset-ring-border focus-within:inset-ring-foreground/40 flex items-end gap-1 rounded-xl p-1 inset-ring transition-shadow duration-100">
			<Textarea
				rows={1}
				aria-label="Tell an agent what to change"
				placeholder={
					isEmpty
						? "Describe it, and an agent writes it"
						: "Tell an agent what to change"
				}
				className="max-h-32 min-h-8 overflow-y-auto bg-transparent py-1.5 inset-ring-0"
				maxLength={4000}
				readOnly={work !== undefined}
				value={wish}
				onChange={({ target }) => setWish(target.value)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || event.shiftKey) return;
					event.preventDefault();
					void ask();
				}}
			/>
			{before && !work && (
				<Button
					type="button"
					variant="ghost"
					onClick={() => {
						onChange(before);
						setBefore(undefined);
					}}
				>
					Undo
				</Button>
			)}
			{work ? (
				<Button type="button" variant="ghost" onClick={() => work.abort()}>
					<Spinner />
					Stop
				</Button>
			) : (
				<Button
					type="button"
					size="icon"
					variant={wish.trim() ? "default" : "ghost"}
					aria-label="Ask the agent"
					disabled={!wish.trim()}
					onClick={() => void ask()}
				>
					<Icon icon={SendIcon} />
				</Button>
			)}
		</div>
	);
}

/** Reads, changes or removes one memory, or writes a new one. */
function MemoryDialog({
	projectId,
	page,
	onClose,
}: {
	projectId: string;
	/** `new` for a new one. */
	page: MemoryInfo | "new" | undefined;
	onClose: () => void;
}) {
	const [memory, setMemory] = React.useState<Editing>();
	/** How it was when it was opened. */
	const [known, setKnown] = React.useState<Editing>();
	const [isReading, setIsReading] = React.useState(false);
	const [busy, setBusy] = React.useState<"save" | "forget" | "agent">();
	const path = page === "new" ? undefined : page?.path;
	React.useEffect(() => {
		setMemory(undefined);
		setIsReading(false);
		const begin = (one: Editing | undefined) => {
			setMemory(one);
			setKnown(one);
		};
		if (page === "new") begin({ title: "", kind: "rule", text: "" });
		else if (path) {
			void attempt(api.memory.read.query({ id: projectId, path })).then(begin);
		}
	}, [page, path, projectId]);
	const run = async (what: "save" | "forget", work: Promise<unknown>) => {
		setBusy(what);
		const isDone = await attempt(work.then(() => true));
		setBusy(undefined);
		if (isDone) onClose();
	};
	const isReady = Boolean(memory?.title.trim() && memory.text.trim());
	const isChanged =
		JSON.stringify(memory) !== JSON.stringify(known) && memory !== undefined;
	const save = () => {
		if (!memory || !isReady || !isChanged || busy) return;
		void run("save", api.memory.save.mutate({ id: projectId, ...memory }));
	};
	return (
		<Dialog
			open={page !== undefined}
			onOpenChange={onClose}
			title={page === "new" ? "New memory" : "Edit the memory"}
			isBare
			initialFocus={page === "new" ? undefined : false}
			className="h-170 w-200 overflow-hidden rounded-3xl"
		>
			{!memory ? (
				<div className="flex flex-1 items-center justify-center">
					<LoadingLine>Opening it</LoadingLine>
				</div>
			) : (
				<form
					className="flex min-h-0 flex-1 flex-col"
					onKeyDown={(event) => {
						if (!event.ctrlKey || event.key.toLowerCase() !== "s") return;
						event.preventDefault();
						event.stopPropagation();
						save();
					}}
					onSubmit={(event) => {
						event.preventDefault();
						save();
					}}
				>
					<div className="flex shrink-0 items-center gap-1 pt-4 pr-14 pl-6">
						<div
							role="radiogroup"
							aria-label="Kind"
							className="-ml-2.5 flex flex-1 gap-0.5"
						>
							{memoryKinds.map((kind) => (
								// biome-ignore lint/a11y/useSemanticElements: it's a button that looks like a tab.
								<button
									key={kind}
									type="button"
									role="radio"
									aria-checked={memory.kind === kind}
									title={kindNames[kind].detail}
									disabled={busy !== undefined}
									onClick={() => setMemory({ ...memory, kind })}
									className={cn(
										"text-soft hover:text-foreground aria-checked:bg-foreground/8 aria-checked:text-foreground flex h-8 cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-xs font-medium transition-colors duration-100",
										focusRing,
									)}
								>
									<KindMark
										kind={kind}
										className={cn(
											"size-2 transition-opacity",
											memory.kind !== kind && "opacity-45",
										)}
									/>
									{kindNames[kind].one}
								</button>
							))}
						</div>
						<SegmentedControl<"write" | "read">
							aria-label="How it’s shown"
							value={isReading ? "read" : "write"}
							onValueChange={(next) => setIsReading(next === "read")}
						>
							<SegmentedControlItem value="write" className="px-3">
								Write
							</SegmentedControlItem>
							<SegmentedControlItem value="read" className="px-3">
								Read
							</SegmentedControlItem>
						</SegmentedControl>
					</div>
					<div
						className={cn(
							"flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pt-4 pb-6 transition-opacity duration-200",
							busy === "agent" && "opacity-50",
						)}
					>
						{isReading ? (
							<>
								<h2 className="pb-3 text-xl font-medium tracking-tight text-pretty">
									{memory.title || "It has no title yet"}
								</h2>
								<Markdown className="rich-page text-sm leading-relaxed select-text">
									{memory.text}
								</Markdown>
							</>
						) : (
							<>
								<textarea
									rows={1}
									aria-label="Title"
									placeholder="Say it in one sentence"
									maxLength={140}
									readOnly={busy !== undefined}
									value={memory.title}
									onChange={({ target }) =>
										setMemory({
											...memory,
											title: target.value.replace(/\n/g, " "),
										})
									}
									className="placeholder:text-faint field-sizing-content w-full shrink-0 resize-none pb-3 text-xl font-medium tracking-tight text-pretty outline-none"
								/>
								<textarea
									aria-label="Details"
									placeholder="The details, and why. Markdown works."
									readOnly={busy !== undefined}
									value={memory.text}
									onChange={({ target }) =>
										setMemory({ ...memory, text: target.value })
									}
									className="placeholder:text-faint text-prose field-sizing-content min-h-40 w-full flex-1 resize-none text-sm leading-relaxed outline-none"
								/>
							</>
						)}
					</div>
					<div className="flex shrink-0 flex-col gap-3 px-4 pb-4">
						<AskAgent
							projectId={projectId}
							memory={memory}
							onChange={setMemory}
							onBusy={(isBusy) => setBusy(isBusy ? "agent" : undefined)}
						/>
						<div className="flex items-center gap-2 px-1">
							{path && (
								<Button
									type="button"
									variant="ghost"
									className="hover:text-destructive -ml-2 gap-1.5"
									title="No agent remembers it after that"
									loading={busy === "forget"}
									disabled={busy !== undefined}
									onClick={() =>
										void run(
											"forget",
											api.memory.forget.mutate({ id: projectId, path }),
										)
									}
								>
									<Icon icon={DeleteIcon} size={14} />
									Forget it
								</Button>
							)}
							<span className="text-soft flex-1 text-right text-xs tabular-nums">
								{isChanged && path && "Not saved yet"}
							</span>
							<Button
								type="button"
								variant="ghost"
								disabled={busy === "save" || busy === "forget"}
								onClick={onClose}
							>
								Cancel
							</Button>
							<Button
								type="submit"
								title="Ctrl S"
								loading={busy === "save"}
								disabled={!isReady || !isChanged || busy !== undefined}
							>
								Save
							</Button>
						</div>
					</div>
				</form>
			)}
		</Dialog>
	);
}

/** Starts an agent that goes through Claude's notes. It uses the user's plan, so it asks first. */
function useSync(project: Project, memory: MemoryState) {
	const [isAsking, setIsAsking] = React.useState(false);
	const [isStarting, setIsStarting] = React.useState(false);
	const [bestPractices, setBestPractices] = React.useState(true);
	const switchId = React.useId();
	const { notes, isOn } = memory;
	const start = async () => {
		setIsAsking(false);
		setIsStarting(true);
		await attempt(api.memory.sync.mutate({ id: project.id, bestPractices }));
		setIsStarting(false);
	};
	return {
		ask: () => setIsAsking(true),
		isStarting,
		dialog: (
			<Dialog
				open={isAsking}
				onOpenChange={setIsAsking}
				title={`Go through ${plural(notes.fresh, "note")}?`}
				description={`Opus reads what Claude wrote down about ${project.name}, puts together what belongs together, and leaves out what’s outdated. You look at everything before it’s saved. Claude’s own notes stay as they are.`}
			>
				<p className="text-muted-foreground text-pretty">
					It works in its own Thread with high effort, and counts toward your
					Claude limit.
					{!isOn &&
						" First, the app downloads the memory engine once (about 120 MB). Everything is saved on this PC."}
				</p>
				<div className="inset-ring-divider flex items-start gap-3 rounded-xl bg-black/20 px-3.5 py-3 inset-ring">
					<div className="flex-1">
						<Label htmlFor={switchId} className="text-sm">
							Follow the best practices for Opus 5.6
						</Label>
						<p className="text-muted-foreground text-2sm pt-0.5 text-pretty">
							Memories say what counts as good instead of every step, habits of
							older models are left out, and Opus reads its suggestions once
							more. It takes a little longer.{" "}
							<button
								type="button"
								className={cn(
									"hover:text-foreground cursor-pointer rounded-[4px] underline underline-offset-3",
									focusRing,
								)}
								onClick={() =>
									openOutside(
										"https://claude.dev/blog/getting-the-most-out-of-opus-5-6/",
									)
								}
							>
								Read them
							</button>
						</p>
					</div>
					<Switch
						id={switchId}
						className="mt-1"
						checked={bestPractices}
						onCheckedChange={setBestPractices}
					/>
				</div>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setIsAsking(false)}>
						Cancel
					</Button>
					<Button onClick={() => void start()}>Start</Button>
				</DialogFooter>
			</Dialog>
		),
	};
}

/** What an agent does with Claude's notes right now, or that it's the user's turn. */
function SyncNotice({
	project,
	memory,
}: {
	project: Project;
	memory: MemoryState;
}) {
	const threads = useThreads();
	const navigate = useNavigate();
	const { sync } = memory;
	if (!sync) return null;
	const thread = threads.find(({ id }) => id === sync.threadId);
	const isWorking = thread !== undefined && isBusy(thread);
	const isComplete = isReady(sync, threads);
	const isImproving = isWorking && sync.covered >= sync.total;
	const openThread = thread && (
		<Button
			variant="secondary"
			onClick={() =>
				void navigate({
					to: "/threads/$threadId",
					params: { threadId: thread.id },
				})
			}
		>
			Open the Thread
		</Button>
	);
	if (isWorking && !isComplete) {
		return (
			<PageNotice
				icon="working"
				title={
					isImproving
						? "Opus reads its suggestions once more."
						: `Opus went through ${sync.covered} of ${sync.total} notes.`
				}
				detail="You can keep working meanwhile."
			>
				{openThread}
			</PageNotice>
		);
	}
	return (
		<PageNotice
			title={
				isComplete
					? `${plural(sync.kept, "memory", "memories")} to look at.`
					: `Opus stopped after ${sync.covered} of ${sync.total} notes.`
			}
			detail={
				isComplete
					? "Nothing is saved until you say so."
					: "Tell it to go on, or start over."
			}
		>
			{isComplete ? (
				<>
					{openThread}
					<Button onClick={() => void navigate({ to: "/memory/review" })}>
						Review
					</Button>
				</>
			) : (
				<>
					<Button
						variant="ghost"
						onClick={() =>
							void attempt(api.memory.discard.mutate({ id: project.id }))
						}
					>
						Give up
					</Button>
					{openThread}
				</>
			)}
		</PageNotice>
	);
}

/** Memories whose title says it, and then what the engine finds inside the others. */
function useResults(projectId: string, pages: MemoryInfo[], query: string) {
	const words = query.trim().toLowerCase();
	const [found, setFound] = React.useState<{
		words: string;
		hits: { path: string; snippet: string }[];
	}>();
	React.useEffect(() => {
		if (words.length < 3) return;
		const timer = setTimeout(() => {
			api.memory.search.query({ id: projectId, query: words }).then(
				(hits) => setFound({ words, hits }),
				() => {},
			);
		}, 200);
		return () => clearTimeout(timer);
	}, [projectId, words]);
	if (!words) return null;
	const byTitle = pages.filter(({ title }) =>
		title.toLowerCase().includes(words),
	);
	const known = new Set(byTitle.map(({ path }) => path));
	const inside = (found?.words === words ? found.hits : []).flatMap(
		({ path, snippet }) => {
			const page = pages.find((candidate) => candidate.path === path);
			return page && !known.has(path) ? [{ ...page, snippet }] : [];
		},
	);
	return [
		...byTitle.map((page) => ({ ...page, snippet: undefined })),
		...inside,
	];
}

const formatDay = (at: number) =>
	new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" });

/** What agents remember about the open Project. */
export function MemoryPage() {
	const project = useProject();
	const memory = useMemory();
	if (!project) return null;
	if (!memory) return <Loading title="Opening the memory" />;
	return <MemoryView key={project.id} project={project} memory={memory} />;
}

function MemoryView({
	project,
	memory,
}: {
	project: Project;
	memory: MemoryState;
}) {
	const [open, setOpen] = React.useState<MemoryInfo | "new">();
	const [query, setQuery] = React.useState("");
	const [chosenPath, setChosen] = React.useState<string | null>(null);
	const [hidden, setHidden] = React.useState<ReadonlySet<MemoryKind>>(
		new Set(),
	);
	const [look, setLook] = React.useState<"map" | "list">(() =>
		localStorage.getItem(LOOK) === "list" ? "list" : "map",
	);
	const changeLook = (next: "map" | "list") => {
		setLook(next);
		localStorage.setItem(LOOK, next);
	};
	const toggle = (kind: MemoryKind) =>
		setHidden((before) => {
			const next = new Set(before);
			if (!next.delete(kind)) next.add(kind);
			return next;
		});
	const { isOn, install, problem, pages, notes, sync } = memory;
	const start = useSync(project, memory);
	const results = useResults(project.id, pages, query);
	const links = useLinks(project.id, pages);
	const found = results?.map(({ path }) => path).join();
	const matches = React.useMemo(
		() => (found === undefined ? null : new Set(found.split(","))),
		[found],
	);
	// It may have been forgotten meanwhile.
	const chosen = pages.find(({ path }) => path === chosenPath);
	React.useEffect(() => {
		if (!chosenPath) return;
		const onKey = (event: KeyboardEvent) => {
			// A dialog in front of it closes first.
			if (event.key !== "Escape" || event.defaultPrevented || open) return;
			setChosen(null);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [chosenPath, open]);
	const dialogs = (
		<>
			{start.dialog}
			<MemoryDialog
				projectId={project.id}
				page={open}
				onClose={() => setOpen(undefined)}
			/>
		</>
	);
	if (install !== null) {
		return (
			<Empty>
				<EmptyMedia icon={MemoryIcon} />
				<EmptyHeader>
					<EmptyTitle>Setting up the memory</EmptyTitle>
					<EmptyDescription>
						This happens once. You can keep working meanwhile.
					</EmptyDescription>
				</EmptyHeader>
				<PixelMeter
					className="w-60"
					value={install * 0.89}
					label={`${Math.round(install * 100)}% downloaded`}
				/>
			</Empty>
		);
	}
	if (pages.length === 0 && !sync) {
		return (
			<Empty>
				<EmptyMedia icon={MemoryIcon} />
				<EmptyHeader>
					<EmptyTitle>
						{isOn ? "Nothing remembered yet" : "One memory for every agent"}
					</EmptyTitle>
					<EmptyDescription>
						{problem ??
							(notes.fresh > 0
								? `Claude wrote down ${plural(notes.fresh, "note")} about ${project.name} that other agents can’t see. Turn the good ones into memories they share.`
								: `What one agent learns about ${project.name}, the next one knows too, whether it’s Claude, Codex or Gemini.`)}
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					{notes.fresh > 0 && (
						<Button loading={start.isStarting} onClick={start.ask}>
							Bring over Claude’s notes
						</Button>
					)}
					{isOn ? (
						<Button variant="secondary" onClick={() => setOpen("new")}>
							Write one yourself
						</Button>
					) : (
						<Button
							variant={notes.fresh > 0 ? "secondary" : "default"}
							title="Downloads about 120 MB once"
							onClick={() => void attempt(api.memory.setUp.mutate())}
						>
							{notes.fresh > 0 ? "Start empty" : "Set up"}
						</Button>
					)}
				</EmptyContent>
				{dialogs}
			</Empty>
		);
	}
	const isMap = look === "map";
	const words = query.trim();
	const reader = chosen && links && (
		<MemoryReader
			projectId={project.id}
			page={chosen}
			pages={pages}
			links={links}
			kind={kindNames[chosen.kind].one}
			onChoose={setChosen}
			onEdit={() => setOpen(chosen)}
		/>
	);
	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<header className="border-divider flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2.5 border-b px-6 py-3.5">
				<h1 className="pr-2 text-lg font-medium tracking-tight">Memory</h1>
				<div className="relative w-64">
					<Input
						aria-label="Search the memory"
						placeholder={`Search ${plural(pages.length, "memory", "memories")}`}
						value={query}
						onChange={({ target }) => setQuery(target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter" && results?.[0]) {
								setChosen(results[0].path);
							}
							if (event.key !== "Escape" || !query) return;
							event.stopPropagation();
							setQuery("");
						}}
						className="pr-16"
					/>
					{results && (
						<span className="text-soft pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-xs tabular-nums">
							{results.length} found
						</span>
					)}
				</div>
				<SegmentedControl<"map" | "list">
					aria-label="How they’re shown"
					value={look}
					onValueChange={changeLook}
				>
					<SegmentedControlItem value="map" className="px-3">
						Map
					</SegmentedControlItem>
					<SegmentedControlItem value="list" className="px-3">
						List
					</SegmentedControlItem>
				</SegmentedControl>
				<span className="flex-1" />
				{!sync && notes.fresh > 0 && (
					<Button
						variant="secondary"
						loading={start.isStarting}
						title="Notes Claude wrote or changed since the last time"
						onClick={start.ask}
					>
						Sync {plural(notes.fresh, "note")}
					</Button>
				)}
				<Button onClick={() => setOpen("new")}>
					<Icon icon={AddIcon} size={14} />
					Add
				</Button>
			</header>
			{sync && (
				<div className="px-6 pt-4">
					<SyncNotice project={project} memory={memory} />
				</div>
			)}
			<div className="flex min-h-0 flex-1">
				<div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
					{isMap ? (
						links ? (
							<MemoryMap
								pages={pages}
								links={links}
								hidden={hidden}
								matches={matches}
								chosen={chosen?.path ?? null}
								onChoose={setChosen}
							/>
						) : (
							<div className="grid flex-1 place-items-center">
								<LoadingLine>Looking for what belongs together</LoadingLine>
							</div>
						)
					) : (
						<div className="min-h-0 flex-1 overflow-y-auto">
							<div className="mx-auto flex max-w-200 flex-col gap-7 px-6 pt-5 pb-20">
								{results?.length === 0 && (
									<p className="text-muted-foreground py-10 text-center">
										Nothing about “{words}”.
									</p>
								)}
								{memoryKinds.map((kind) => {
									const list = (results ?? pages).filter(
										(page) => page.kind === kind && !hidden.has(kind),
									);
									return (
										list.length > 0 && (
											<PageSection
												key={kind}
												title={kindNames[kind].many}
												count={list.length}
												detail={kindNames[kind].detail}
											>
												{list.map((page) => (
													<MemoryItem
														key={page.path}
														title={page.title}
														detail={
															"snippet" in page &&
															typeof page.snippet === "string"
																? page.snippet
																: undefined
														}
														aside={formatDay(page.updatedAt)}
														onOpen={() => setChosen(page.path)}
													/>
												))}
											</PageSection>
										)
									);
								})}
							</div>
						</div>
					)}
					<div className="pointer-events-none absolute bottom-4 left-4 flex">
						<fieldset
							aria-label="Kinds that are shown"
							className="pointer-events-auto flex gap-0.5 rounded-xl bg-[#1c1b20] p-1"
						>
							{memoryKinds.map((kind) => {
								const many = pages.filter((page) => page.kind === kind).length;
								if (many === 0) return null;
								return (
									<button
										key={kind}
										type="button"
										aria-pressed={!hidden.has(kind)}
										title={kindNames[kind].detail}
										onClick={() => toggle(kind)}
										className={cn(
											"text-muted-foreground hover:bg-hover aria-[pressed=false]:text-faint flex h-7 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-xs tabular-nums transition-colors duration-100",
											hidden.has(kind) && "[&>:first-child]:opacity-30",
											focusRing,
										)}
									>
										<KindMark kind={kind} className="size-2" />
										{kindNames[kind].many}
										<span className="text-soft">{many}</span>
									</button>
								);
							})}
						</fieldset>
					</div>
				</div>
				{reader}
			</div>
			{dialogs}
		</div>
	);
}
