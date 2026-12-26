import type {
	ContextUsage,
	HistoryEntry,
	HistoryTurn,
	Thread,
	ThreadDetails,
	ToolGroup,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { ContextBreakdown } from "@kubyx-studio/ui/components/context-card";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Loading, LoadingLine } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { RecordData, RecordRow } from "@kubyx-studio/ui/components/record";
import { ScrollArea } from "@kubyx-studio/ui/components/scroll-area";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import {
	formatDuration,
	formatExactDuration,
} from "@kubyx-studio/ui/lib/duration";
import {
	AlertIcon,
	InfoIcon,
	RetryIcon,
	ThinkingIcon,
	ToolIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { formatTokens } from "@kubyx-studio/ui/lib/tokens";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { effortLooks, providerLooks } from "@/lib/models";
import { useChildren, useOverview, useThreadSummary } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { CopyButton } from "./copy-button";
import { accessLooks } from "./preference-pickers";

type View = "turns" | "tools" | "instructions";

const count = (many: number, one: string, more = `${one}s`) =>
	`${many.toLocaleString(locale())} ${many === 1 ? one : more}`;

/** The first words of something, on one line. */
const oneLine = (text: string) =>
	text.slice(0, 300).replace(/\s+/g, " ").trim();

/** What a call is about, without the names of its fields. */
function summarize(input: string, folder: string) {
	const inside = (text: string) =>
		oneLine(text.replaceAll(`${folder}\\`, "").replaceAll(`${folder}/`, ""));
	if (!input.startsWith("{")) return inside(input);
	try {
		const values = Object.values(JSON.parse(input) as Record<string, unknown>);
		const words = values.filter((value) => typeof value === "string");
		return inside(
			words.length > 0 ? words.join("  ") : values.map(String).join("  "),
		);
	} catch {
		return inside(input);
	}
}

/** The Project's folder, which paths don't need to repeat. */
const FolderContext = React.createContext("");

const clock = (at: number) =>
	new Date(at).toLocaleTimeString(locale(), {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});

const textsOf = (entry: HistoryEntry) =>
	entry.type === "call"
		? [entry.name, entry.server, entry.input, entry.output]
		: [entry.text, entry.type === "note" ? entry.title : undefined];

const matches = (texts: (string | undefined)[], words: string) =>
	texts.some((text) => text?.toLowerCase().includes(words));

function Entry({ entry }: { entry: HistoryEntry }) {
	const folder = React.use(FolderContext);
	const time = <span>{clock(entry.at)}</span>;
	switch (entry.type) {
		case "user":
		case "agent":
			return (
				<div className="flex flex-col gap-1 px-2 py-2.5 text-sm select-text">
					<span className="text-soft flex items-center gap-1 text-xs tabular-nums">
						{entry.type === "agent"
							? "Agent"
							: entry.isFromApp
								? "Kubyx Studio told the agent"
								: "You"}
						<span className="px-1">{clock(entry.at)}</span>
						<CopyButton value={entry.text} label="message" />
					</span>
					{entry.type === "agent" ? (
						<Markdown className="text-prose">{entry.text}</Markdown>
					) : (
						<p className="bg-muted w-fit max-w-full rounded-2xl px-3.5 py-2 [overflow-wrap:anywhere] whitespace-pre-wrap">
							{entry.text}
						</p>
					)}
				</div>
			);
		case "thinking":
			return (
				<RecordRow
					icon={ThinkingIcon}
					title={
						entry.seconds
							? `Thought for ${formatExactDuration(Math.max(1, entry.seconds))}`
							: "Thought"
					}
					detail={oneLine(entry.text)}
					aside={time}
				>
					{entry.text
						? () => <RecordData label="Thinking" text={entry.text} />
						: undefined}
				</RecordRow>
			);
		case "note":
			return (
				<RecordRow icon={InfoIcon} title={entry.title} aside={time}>
					{entry.text
						? () => <RecordData label="Text" text={entry.text ?? ""} />
						: undefined}
				</RecordRow>
			);
		case "call": {
			const { name, server, input, output, isFailed, at, endedAt, id } = entry;
			const seconds = endedAt ? (endedAt - at) / 1000 : undefined;
			return (
				<RecordRow
					icon={isFailed ? AlertIcon : ToolIcon}
					tone={isFailed ? "problem" : "quiet"}
					isMono
					title={name}
					detail={
						<>
							{server && <span className="text-faint pr-2">{server}</span>}
							{summarize(input, folder)}
						</>
					}
					aside={
						<>
							{output !== undefined && (
								<span>{count(output.length, "character")}</span>
							)}
							{seconds !== undefined && (
								<span className="w-10 text-right">
									{seconds < 1 ? "<1s" : formatDuration(seconds)}
								</span>
							)}
							{time}
						</>
					}
				>
					{() => (
						<>
							<RecordData
								label="Input"
								text={input}
								language={input.startsWith("{") ? "json" : "bash"}
								action={<CopyButton value={input} label="input" />}
							/>
							{output === undefined ? (
								<p className="text-soft pt-2.5 text-xs">
									{endedAt ? "It gave nothing back." : "No result yet."}
								</p>
							) : (
								<RecordData
									label={isFailed ? "What went wrong" : "Output"}
									text={output}
									action={<CopyButton value={output} label="output" />}
								/>
							)}
							<p className="text-faint pt-2 font-mono text-xs select-text">
								{id}
							</p>
						</>
					)}
				</RecordRow>
			);
		}
	}
}

/** Everything between one message of the user and the next. */
function Turn({
	turn,
	number,
	isFirst,
	words,
}: {
	turn: HistoryTurn;
	number: number;
	/** The newest one is open from the start. */
	isFirst: boolean;
	/** What the user searches for. Only entries that have it show. */
	words: string;
}) {
	const { entries, startedAt, endedAt, usage, model } = turn;
	const shown = words
		? entries.filter((entry) => matches(textsOf(entry), words))
		: entries;
	const calls = entries.filter(({ type }) => type === "call");
	const failed = calls.filter((call) => call.type === "call" && call.isFailed);
	const first = entries.find(({ type }) => type === "user" || type === "agent");
	return (
		<RecordRow
			key={words ? "found" : "all"}
			defaultOpen={isFirst || words !== ""}
			title={<span className="text-soft tabular-nums">{number}</span>}
			detail={
				<span className="text-foreground/90">
					{first && oneLine(textsOf(first)[0] ?? "")}
				</span>
			}
			aside={
				<>
					{words && <span>{count(shown.length, "match", "matches")}</span>}
					{failed.length > 0 && (
						<span className="text-destructive">{failed.length} failed</span>
					)}
					{calls.length > 0 && <span>{count(calls.length, "call")}</span>}
					<span>{formatDuration((endedAt - startedAt) / 1000)}</span>
					<span>{formatWhen(startedAt)}</span>
				</>
			}
		>
			{() => (
				<>
					{(usage || model) && (
						<p className="text-soft px-2 pb-1 text-xs tabular-nums">
							{[
								model,
								usage && count(usage.requests, "request"),
								usage && `${formatTokens(usage.output)} tokens written`,
								usage &&
									`${formatTokens(usage.input)} new and ${formatTokens(usage.read)} cached tokens read`,
							]
								.filter(Boolean)
								.join(" · ")}
						</p>
					)}
					{shown.map((entry, index) => (
						<Entry key={index} entry={entry} />
					))}
				</>
			)}
		</RecordRow>
	);
}

function Turns({ turns, words }: { turns: HistoryTurn[]; words: string }) {
	const found = turns
		.map((turn, index) => ({ turn, number: index + 1 }))
		.filter(
			({ turn }) =>
				!words || turn.entries.some((entry) => matches(textsOf(entry), words)),
		)
		.reverse();
	if (found.length === 0) {
		return (
			<Nothing>{words ? "Nothing matches." : "Nothing was said yet."}</Nothing>
		);
	}
	return found.map(({ turn, number }, index) => (
		<Turn
			key={`${turn.id}-${words !== ""}`}
			turn={turn}
			number={number}
			isFirst={index === 0}
			words={words}
		/>
	));
}

function Tools({ groups, words }: { groups: ToolGroup[]; words: string }) {
	const found = groups
		.map((group) => ({
			...group,
			tools: group.tools.filter(
				({ name, about }) =>
					!words || matches([name, about, group.name], words),
			),
		}))
		.filter(({ tools }) => !words || tools.length > 0);
	if (found.length === 0) {
		return (
			<Nothing>
				{words
					? "No tool matches."
					: "They’re known once the agent has answered for the first time."}
			</Nothing>
		);
	}
	return found.map(({ name, problem, tools }) => (
		<section key={name} className="pb-4">
			<h3 className="text-2sm flex items-baseline gap-2 px-2 pb-1 font-medium">
				{name}
				<span className="text-soft font-normal tabular-nums">
					{tools.length}
				</span>
				{problem && (
					<span className="text-destructive truncate text-xs font-normal">
						{problem}
					</span>
				)}
			</h3>
			{tools.map((tool) => (
				<RecordRow
					key={tool.name}
					icon={ToolIcon}
					isMono
					title={tool.name}
					detail={tool.about && oneLine(tool.about)}
					aside={tool.isOnDemand && "Loads when needed"}
				>
					{tool.about || tool.input
						? () => (
								<>
									{tool.about && (
										<RecordData
											label="What the agent is told"
											text={tool.about}
										/>
									)}
									{tool.input && (
										<RecordData
											label="What it takes"
											text={tool.input}
											language="json"
										/>
									)}
								</>
							)
						: undefined}
				</RecordRow>
			))}
		</section>
	));
}

function Nothing({ children }: { children: React.ReactNode }) {
	return (
		<p className="text-muted-foreground px-2 py-16 text-center text-sm">
			{children}
		</p>
	);
}

function Fact({
	label,
	value,
	canCopy = false,
}: {
	label: string;
	value: string | null | undefined;
	canCopy?: boolean;
}) {
	if (!value) return null;
	return (
		<div className="flex min-w-0 flex-col">
			<dt className="text-soft text-xs">{label}</dt>
			<dd className="text-2sm flex min-w-0 items-center gap-0.5 select-text">
				<span className="truncate" title={value}>
					{value}
				</span>
				{canCopy && <CopyButton value={value} label={label.toLowerCase()} />}
			</dd>
		</div>
	);
}

/** What the Thread is, beside what happened in it. */
function About({
	thread,
	details: { folder, sessionId, turns },
	context,
}: {
	thread: Thread;
	details: ThreadDetails;
	context: ContextUsage | null;
}) {
	const { models, projects } = useOverview();
	const children = useChildren(thread.id);
	const { provider, model, effort, fast, accessMode } = thread;
	const entries = turns.flatMap((turn) => turn.entries);
	const calls = entries.filter(({ type }) => type === "call");
	const failed = calls.filter((call) => call.type === "call" && call.isFailed);
	const worked = turns.reduce(
		(sum, { startedAt, endedAt }) => sum + (endedAt - startedAt),
		0,
	);
	const written = turns.reduce(
		(sum, { usage }) => sum + (usage?.output ?? 0),
		0,
	);
	return (
		<dl className="flex flex-col gap-3.5">
			{context && <ContextBreakdown context={context} className="text-xs" />}
			<div className="bg-divider h-px" />
			<Fact
				label="Model"
				value={[
					models.find(({ id }) => id === model)?.name ?? model,
					effortLooks[effort].label,
					fast && "Fast",
				]
					.filter(Boolean)
					.join(", ")}
			/>
			<Fact
				label="Access"
				value={accessLooks.find(({ value }) => value === accessMode)?.label}
			/>
			<Fact
				label="Happened so far"
				value={[
					count(turns.length, "turn"),
					count(calls.length, "tool call"),
					failed.length > 0 && `${failed.length} failed`,
				]
					.filter(Boolean)
					.join(", ")}
			/>
			<Fact
				label="Worked for"
				value={worked > 0 ? formatExactDuration(worked / 1000) : null}
			/>
			<Fact
				label="Written by the agent"
				value={written > 0 ? `${formatTokens(written)} tokens` : null}
			/>
			<Fact
				label="Sub-agents"
				value={children.map(({ title }) => title).join(", ")}
			/>
			<Fact label="Started" value={formatWhen(thread.createdAt)} />
			<Fact
				label="Project"
				value={projects.find(({ id }) => id === thread.projectId)?.name}
			/>
			<Fact label="Branch" value={thread.branch} />
			<Fact label="Folder" value={folder} canCopy />
			<Fact
				label={`${providerLooks[provider].name}’s id`}
				value={sessionId}
				canCopy
			/>
			<Fact label="Thread id" value={thread.id} canCopy />
		</dl>
	);
}

function Content({ thread }: { thread: Thread }) {
	const [details, setDetails] = React.useState<ThreadDetails>();
	const [tools, setTools] = React.useState<ToolGroup[]>();
	const [context, setContext] = React.useState<ContextUsage | null>(null);
	const [view, setView] = React.useState<View>("turns");
	const [query, setQuery] = React.useState("");
	const [isLoading, setIsLoading] = React.useState(false);
	const words = React.useDeferredValue(query.trim().toLowerCase());
	const { id } = thread;
	const load = React.useCallback(async () => {
		setIsLoading(true);
		// None of them waits for the others.
		void api.thread.context.query({ id }).then(setContext, () => {});
		void api.thread.tools.query({ id }).then(setTools, () => setTools([]));
		const found = await attempt(api.thread.details.query({ id }));
		if (found) setDetails(found);
		setIsLoading(false);
	}, [id]);
	React.useEffect(() => void load(), [load]);

	if (!details) {
		return <Loading title="Reading everything about this Thread" />;
	}
	const { turns, instructions, isPartial, folder } = details;
	const toolCount = tools?.reduce((sum, group) => sum + group.tools.length, 0);
	return (
		<div className="flex min-h-0 flex-1 gap-5">
			<aside className="flex w-64 shrink-0 flex-col max-[860px]:hidden">
				<ScrollArea className="pr-3">
					<About thread={thread} details={details} context={context} />
				</ScrollArea>
			</aside>
			<div className="flex min-w-0 flex-1 flex-col gap-3">
				<div className="flex shrink-0 items-center gap-2">
					<SegmentedControl
						value={view}
						onValueChange={(next) => setView(next as View)}
						aria-label="What to show"
					>
						<SegmentedControlItem value="turns" className="px-3">
							Turns
							<span className="text-soft tabular-nums">{turns.length}</span>
						</SegmentedControlItem>
						<SegmentedControlItem value="tools" className="px-3">
							Tools
							<span className="text-soft tabular-nums">{toolCount}</span>
						</SegmentedControlItem>
						<SegmentedControlItem value="instructions" className="px-3">
							Instructions
						</SegmentedControlItem>
					</SegmentedControl>
					<Input
						className="ml-auto w-56"
						aria-label="Search"
						placeholder={view === "tools" ? "Search the tools" : "Search"}
						hidden={view === "instructions"}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
					/>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Look again"
						title="Look again"
						loading={isLoading}
						className={view === "instructions" ? "ml-auto" : undefined}
						onClick={() => void load()}
					>
						<Icon icon={RetryIcon} size={14} />
					</Button>
				</div>
				<ScrollArea key={view} className="pr-3">
					{isPartial && view === "turns" && turns.length > 0 && (
						<p className="text-muted-foreground px-2 pb-3 text-xs">
							{providerLooks[thread.provider].name} doesn’t keep this
							conversation, so this is only what the app itself saved.
						</p>
					)}
					{view === "turns" && (
						<FolderContext value={folder}>
							<Turns turns={turns} words={words} />
						</FolderContext>
					)}
					{view === "tools" &&
						(tools ? (
							<Tools groups={tools} words={words} />
						) : (
							<LoadingLine className="px-2">
								Asking {providerLooks[thread.provider].name} and its MCP servers
							</LoadingLine>
						))}
					{view === "instructions" &&
						(instructions.length > 0 ? (
							instructions.map(({ name, text }) => (
								<RecordData
									key={name}
									label={name}
									text={text}
									action={<CopyButton value={text} label="instructions" />}
								/>
							))
						) : (
							<Nothing>
								They’re known once the agent has answered for the first time.
							</Nothing>
						))}
				</ScrollArea>
			</div>
		</div>
	);
}

/** Every single thing about a Thread, opened with Shift+I. */
export function ThreadDetailsDialog({
	threadId,
	onClose,
}: {
	/** `null` while it's closed. */
	threadId: string | null;
	onClose: () => void;
}) {
	const thread = useThreadSummary(threadId ?? "");
	// Keeps what it showed while it fades out.
	const last = React.useRef(thread);
	if (thread) last.current = thread;
	const shown = thread ?? last.current;
	return (
		<Dialog
			open={thread !== undefined}
			onOpenChange={(isOpen) => {
				if (!isOpen) onClose();
			}}
			title={shown?.title ?? ""}
			initialFocus={false}
			className="h-[calc(100vh-64px)] w-280 overflow-hidden"
		>
			{shown && <Content key={shown.id} thread={shown} />}
		</Dialog>
	);
}
