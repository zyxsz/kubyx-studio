import {
	type Issue,
	type IssueEvent,
	type IssuePriority,
	type IssueStatus,
	type IssueSummary,
	issueStatuses,
	SOMEONE,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import {
	Empty,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	IssueStatusMark,
	issuePriorityLabels,
	issueStatusLooks,
} from "@kubyx-studio/ui/components/issue";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	Page,
	PageHeader,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import { Picker, PickerOptions } from "@kubyx-studio/ui/components/picker";
import { formatClock } from "@kubyx-studio/ui/components/playtest";
import {
	AgentIcon,
	ProviderIcon,
} from "@kubyx-studio/ui/components/provider-icon";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	AddIcon,
	CloseIcon,
	DeleteIcon,
	EditIcon,
	IssueIcon,
	MoreIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attachmentUrl, attempt } from "@/lib/api";
import { useOverview, useThreadSummary, useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import {
	changeIssue,
	refOf,
	useIsWorkReady,
	usePrepareThread,
	useWork,
} from "@/lib/work";
import { PlanPicker, PriorityPicker } from "./issue-dialogs";

const NOBODY = "nobody";

/** Which Thread is on it. The user can put another one on it. */
function AgentPicker({ issue }: { issue: IssueSummary }) {
	const threads = useThreads();
	const current = threads.find(({ id }) => id === issue.threadId);
	const others = threads.filter(
		({ id, projectId, origin, settledAt }) =>
			projectId === issue.projectId &&
			origin !== "subagent" &&
			(id === issue.threadId || !settledAt),
	);
	return (
		<Picker
			label={current?.title.slice(0, 40) ?? "Nobody’s on it"}
			mark={
				current && <ProviderIcon key={current.id} provider={current.provider} />
			}
			side="bottom"
		>
			<PickerOptions
				title="Who’s on it"
				value={current?.id ?? NOBODY}
				onValueChange={(next) =>
					void changeIssue({
						id: issue.id,
						threadId: next === NOBODY ? null : next,
					})
				}
				options={[
					{ value: NOBODY, label: "Nobody" },
					...others.map(({ id, title, provider, parentId }) => ({
						value: id,
						label: title,
						media: <ProviderIcon provider={provider} />,
						...(parentId && { detail: "Sub-agent" }),
					})),
				]}
			/>
		</Picker>
	);
}

/** Other issues that this one has to do with. */
function Linked({
	issues,
	onRemove,
}: {
	issues: IssueSummary[];
	onRemove?: (id: string) => void;
}) {
	const navigate = useNavigate();
	return issues.map(({ id, number, title, status }) => (
		<div key={id} className="group/linked flex h-10 items-center gap-2.5 px-4">
			<IssueStatusMark status={status} />
			<button
				type="button"
				onClick={() =>
					void navigate({ to: "/issues/$issueId", params: { issueId: id } })
				}
				className="hover:text-bright min-w-0 cursor-pointer truncate text-sm"
			>
				<span className="text-soft pr-2 text-xs">#{number}</span>
				{title}
			</button>
			{onRemove && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="It doesn’t have to come first"
					className="ml-auto opacity-0 group-hover/linked:opacity-100 focus-visible:opacity-100"
					onClick={() => onRemove(id)}
				>
					<Icon icon={CloseIcon} size={12} />
				</Button>
			)}
		</div>
	));
}

const labelOf = (status?: string) =>
	issueStatusLooks[status as IssueStatus]?.label ?? status;

function said({ what, from, to }: IssueEvent) {
	switch (what) {
		case "created":
			return "created it";
		case "status":
			return `moved it from ${labelOf(from)} to ${labelOf(to)}`;
		case "priority":
			return to === "none"
				? "took its priority away"
				: `set the priority to ${issuePriorityLabels[to as IssuePriority]}`;
		case "plan":
			return to ? `moved it to “${to}”` : "took it out of its plan";
		case "title":
			return `renamed it from “${from}”`;
		case "spec":
			return "changed the spec";
		case "blocked":
			return "changed what comes first";
		case "thread":
			return to ? "put an agent on it" : "took the agent off it";
		case "note":
			return "wrote";
	}
}

function Event({ event }: { event: IssueEvent }) {
	const { threadId, at, text } = event;
	const thread = useThreadSummary(threadId ?? "");
	const navigate = useNavigate();
	return (
		<li className="flex flex-col gap-1.5 px-4 py-2.5 text-sm">
			<p className="text-muted-foreground flex min-w-0 items-center gap-1.5">
				{thread && threadId ? (
					<button
						type="button"
						onClick={() =>
							void navigate({
								to: "/threads/$threadId",
								params: { threadId },
							})
						}
						className="text-foreground hover:text-bright flex min-w-0 cursor-pointer items-center gap-1.5"
					>
						<AgentIcon
							provider={thread.provider}
							isKubyx={thread.agent === "kubyx"}
							active={thread.status === "working"}
							className="text-soft"
						/>
						<span className="max-w-60 truncate">{thread.title}</span>
					</button>
				) : (
					<span className="text-foreground">
						{threadId === SOMEONE
							? "Someone else"
							: threadId
								? "An agent"
								: "You"}
					</span>
				)}
				<span className="min-w-0 truncate">{said(event)}</span>
				<span className="text-soft ml-auto shrink-0 text-xs tabular-nums">
					{formatWhen(at)}
				</span>
			</p>
			{text && (
				<Markdown className="text-prose text-2sm select-text">{text}</Markdown>
			)}
		</li>
	);
}

function Spec({ issue }: { issue: Issue }) {
	const [isEditing, setIsEditing] = React.useState(false);
	const field = React.useRef<HTMLTextAreaElement>(null);
	const save = () => {
		setIsEditing(false);
		const spec = field.current?.value.trim() ?? issue.spec;
		if (spec !== issue.spec) void changeIssue({ id: issue.id, spec });
	};
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-2sm flex h-6 items-center gap-2 px-1 font-medium">
				Spec
				<Button
					variant="ghost"
					size="sm"
					onClick={() => (isEditing ? save() : setIsEditing(true))}
				>
					{isEditing ? "Save" : "Edit"}
				</Button>
				{isEditing && (
					<Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
						Cancel
					</Button>
				)}
			</h2>
			{isEditing ? (
				<Textarea
					ref={field}
					autoFocus
					aria-label="Spec"
					defaultValue={issue.spec}
					maxLength={30_000}
					className="min-h-60 text-sm"
					onKeyDown={(event) => {
						if (event.key === "Enter" && event.ctrlKey) save();
					}}
				/>
			) : issue.spec ? (
				<Markdown className="text-prose px-1 text-sm select-text">
					{issue.spec}
				</Markdown>
			) : (
				<p className="text-soft px-1 text-sm">
					Nobody wrote down yet what exactly has to happen.
				</p>
			)}
		</section>
	);
}

/** One issue, with everything that happened to it. */
export function IssuePage({
	id,
	onClose,
}: {
	id: string;
	/** It's open beside the canvas, and this closes it. */
	onClose?: () => void;
}) {
	const { plans, issues } = useWork();
	const isReady = useIsWorkReady();
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const { workRevision } = useOverview();
	const [issue, setIssue] = React.useState<Issue>();
	const [asking, setAsking] = React.useState<"rename" | "delete">();
	const summary = issues.find((one) => one.id === id);
	const isGone = isReady && !summary;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		if (isGone) return;
		void api.work.issue.query({ id }).then(setIssue, () => {});
	}, [id, isGone, workRevision]);
	const plan = plans.find((one) => one.id === summary?.planId);
	const goBack =
		onClose ??
		(() =>
			void navigate(
				plan
					? { to: "/issues/plan/$planId", params: { planId: plan.id } }
					: { to: "/issues" },
			));
	if (isGone) {
		return (
			<Empty>
				<EmptyMedia icon={IssueIcon} />
				<EmptyHeader>
					<EmptyTitle>This issue is gone</EmptyTitle>
				</EmptyHeader>
				<Button
					variant="secondary"
					onClick={() => void navigate({ to: "/issues" })}
				>
					All issues
				</Button>
			</Empty>
		);
	}
	if (!issue || !summary || issue.id !== id) {
		return <Loading title="Opening the issue" />;
	}
	const { status, number, title, blockedBy } = summary;
	const before = issues.filter((other) => blockedBy.includes(other.id));
	const after = issues.filter((other) => other.blockedBy.includes(id));
	const candidates = issues.filter(
		(other) =>
			other.id !== id &&
			!blockedBy.includes(other.id) &&
			!after.includes(other) &&
			other.status !== "done",
	);
	const isUnclear =
		status === "needs-triage" ||
		status === "needs-info" ||
		status === "ready-for-human";
	const talk = () =>
		void prepare({
			text: "Go through this issue with me. Ask what you need to know, one question at a time, then write the answers into its spec and set the right status.",
			work: [refOf(summary)],
		});
	const work = () =>
		void prepare({ text: "Work on this issue.", work: [refOf(summary)] });
	const close = () => setAsking(undefined);
	const { icon, label } = issueStatusLooks[status];
	return (
		<Page>
			<PageHeader
				back={{
					label: onClose ? "Canvas" : (plan?.title ?? "Issues"),
					onClick: goBack,
				}}
				title={title}
				number={`#${number}`}
			>
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={<Button variant="ghost" size="icon" aria-label="More" />}
					>
						<Icon icon={MoreIcon} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={() => setAsking("rename")}>
							<Icon icon={EditIcon} className="text-muted-foreground" />
							Rename
						</DropdownMenuItem>
						<DropdownMenuItem
							variant="destructive"
							onClick={() => setAsking("delete")}
						>
							<Icon icon={DeleteIcon} />
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
				<Button variant={isUnclear ? "default" : "secondary"} onClick={talk}>
					Talk it through
				</Button>
				<Button variant={isUnclear ? "secondary" : "default"} onClick={work}>
					Work on it
				</Button>
			</PageHeader>
			<div className="-mt-3 -ml-1.5 flex flex-wrap items-center">
				<Picker label={label} icon={icon} side="bottom">
					<PickerOptions
						title="Status"
						value={status}
						onValueChange={(next) => void changeIssue({ id, status: next })}
						options={issueStatuses.map((value) => ({
							value,
							label: issueStatusLooks[value].label,
							detail: issueStatusLooks[value].detail,
							media: <IssueStatusMark status={value} />,
						}))}
					/>
				</Picker>
				<PriorityPicker
					value={summary.priority}
					onChange={(priority) => void changeIssue({ id, priority })}
				/>
				<PlanPicker
					value={summary.planId}
					onChange={(planId) => void changeIssue({ id, planId })}
				/>
				<AgentPicker issue={summary} />
			</div>
			<Spec issue={issue} />
			{issue.sources.length > 0 && (
				<PageSection title="From your playtest" count={issue.sources.length}>
					{issue.sources.map(
						({ commentId, playtestId, second, text, image }) => (
							<div key={commentId} className="flex flex-col gap-2 px-4 py-3">
								<button
									type="button"
									title="See the playtest"
									onClick={() =>
										void navigate({
											to: "/playtests/$playtestId",
											params: { playtestId },
										})
									}
									className="text-soft hover:text-foreground w-fit cursor-pointer text-xs tabular-nums"
								>
									{formatClock(second)}
								</button>
								{text && <p className="text-sm select-text">{text}</p>}
								{image && (
									<ImageView
										src={attachmentUrl(image.id)}
										name="the picture"
										className="max-h-56 max-w-full"
									/>
								)}
							</div>
						),
					)}
				</PageSection>
			)}
			<div className="flex flex-col gap-2">
				{before.length > 0 && (
					<PageSection title="Has to be done first" count={before.length}>
						<Linked
							issues={before}
							onRemove={(other) =>
								void changeIssue({
									id,
									blockedBy: blockedBy.filter((one) => one !== other),
								})
							}
						/>
					</PageSection>
				)}
				{candidates.length > 0 && (
					<DropdownMenu modal={false}>
						<DropdownMenuTrigger
							render={
								<Button
									variant="ghost"
									size="sm"
									className={cn("w-fit", before.length === 0 && "-ml-1")}
								/>
							}
						>
							<Icon icon={AddIcon} size={12} />
							Something else has to come first
						</DropdownMenuTrigger>
						<DropdownMenuContent className="max-h-80 max-w-110">
							{candidates.map((other) => (
								<DropdownMenuItem
									key={other.id}
									onClick={() =>
										void changeIssue({
											id,
											blockedBy: [...blockedBy, other.id],
										})
									}
								>
									<IssueStatusMark status={other.status} />
									<span className="text-soft text-xs">#{other.number}</span>
									<span className="truncate">{other.title}</span>
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>
			{after.length > 0 && (
				<PageSection title="Waits for this one" count={after.length}>
					<Linked issues={after} />
				</PageSection>
			)}
			<PageSection title="Activity">
				<ul className="divide-divider flex flex-col divide-y">
					{issue.history.toReversed().map((event) => (
						<Event key={event.id} event={event} />
					))}
				</ul>
				<form
					className="p-2.5"
					onSubmit={(event) => {
						event.preventDefault();
						const form = event.currentTarget;
						const note = String(new FormData(form).get("note")).trim();
						if (!note) return;
						form.reset();
						void changeIssue({ id, note });
					}}
				>
					<Input
						name="note"
						aria-label="A note"
						placeholder="Write a note. Agents read it with the issue"
						maxLength={8000}
					/>
				</form>
			</PageSection>
			<Dialog
				open={asking === "rename"}
				onOpenChange={close}
				title="Rename this issue"
			>
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						const next = String(
							new FormData(event.currentTarget).get("title"),
						).trim();
						close();
						if (next) void changeIssue({ id, title: next });
					}}
				>
					<Input
						name="title"
						aria-label="Title"
						defaultValue={title}
						maxLength={140}
						onFocus={(event) => event.currentTarget.select()}
					/>
					<DialogFooter>
						<Button type="button" variant="ghost" onClick={close}>
							Cancel
						</Button>
						<Button type="submit">Rename</Button>
					</DialogFooter>
				</form>
			</Dialog>
			<Dialog
				open={asking === "delete"}
				onOpenChange={close}
				title={`Delete #${number}?`}
				description="Its spec and history are gone for good. To keep them, set it to Won’t fix instead."
			>
				<DialogFooter>
					<Button variant="ghost" onClick={close}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={() => {
							close();
							goBack();
							void attempt(api.work.delete.mutate({ id }));
						}}
					>
						Delete
					</Button>
				</DialogFooter>
			</Dialog>
		</Page>
	);
}
