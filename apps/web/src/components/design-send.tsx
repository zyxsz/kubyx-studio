import type {
	DesignComment,
	DesignSummary,
	Project,
	Thread,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { ProviderIcon } from "@kubyx-studio/ui/components/provider-icon";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import {
	CheckIcon,
	NewThreadIcon,
	SearchIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	changeDraft,
	type Draft,
	draftOf,
	emptyDraft,
	isEmpty,
} from "@/lib/drafts";
import { setFullDesign } from "@/lib/live-design";
import { isBusy, useOverview, useProject } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";

const NEW = "new";
/** With fewer, everything is in view anyway. */
const MANY = 4;

const count = (many: number, one: string) =>
	`${many} ${one}${many === 1 ? "" : "s"}`;

const draftIdOf = (chosen: string, project: Project) =>
	chosen === NEW ? `new-${project.id}` : chosen;

type Props = {
	design: DesignSummary;
	/** The ones to send. */
	comments: DesignComment[];
	/** The Thread it's open beside. */
	threadId: string | null;
};

/**
 * Asks who works on the comments, and puts them into that Thread's message box, where the user can add to them. When
 * something is written there already, it asks once more.
 */
export function DesignSend({
	open,
	onOpenChange,
	design,
	comments,
	threadId,
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
	const { threads, settings } = useOverview();
	const project = useProject();
	const navigate = useNavigate();
	const { openDesign } = usePanelActions();
	const [chosen, setChosen] = React.useState<string | null>(null);
	const [isAsking, setIsAsking] = React.useState(false);
	const [isSending, setIsSending] = React.useState(false);
	if (!project) return null;

	const many =
		comments.length === 1 ? "comment" : count(comments.length, "comment");
	const message = {
		text: `Work on my ${many} on “${design.title}”.`,
		designs: [
			{
				id: design.id,
				title: design.title.slice(0, 200),
				comments: comments.map(({ id }) => id),
			},
		],
	};
	const thread = threads.find(({ id }) => id === chosen);

	/** Shows the Thread, with the Design beside it. */
	const goTo = (id: string) => {
		onOpenChange(false);
		setIsAsking(false);
		setFullDesign(false);
		if (id === threadId) return;
		openDesign(design.id, undefined, id);
		void (id === NEW
			? navigate({ to: "/" })
			: navigate({ to: "/threads/$threadId", params: { threadId: id } }));
	};
	const write = (id: string) => {
		changeDraft(draftIdOf(id, project), { ...emptyDraft, ...message });
		goTo(id);
	};
	const choose = (id: string) => {
		setChosen(id);
		if (isOurs(draftOf(draftIdOf(id, project)), design)) return write(id);
		onOpenChange(false);
		setIsAsking(true);
	};
	const sendNow = async () => {
		setIsSending(true);
		const { model, effort, fast, accessMode } = settings;
		const id = await attempt(
			thread
				? api.thread.send
						.mutate({
							id: thread.id,
							images: [],
							mode: isBusy(thread) ? "steer" : "send",
							...message,
						})
						.then(() => thread.id)
				: api.thread.start
						.mutate({
							projectId: project.id,
							images: [],
							model,
							effort,
							fast,
							accessMode,
							...message,
						})
						.then((started) => started.id),
		);
		setIsSending(false);
		if (id) goTo(id);
	};

	return (
		<>
			<Dialog
				open={open}
				onOpenChange={onOpenChange}
				initialFocus={false}
				title={
					comments.length === 1
						? "Send the comment"
						: `Send ${count(comments.length, "comment")}`
				}
				description="They go into the message box of the Thread you choose, so you can still add to them."
				className="w-124"
			>
				{open && (
					<Choices
						design={design}
						threadId={threadId}
						onChoose={choose}
						onCancel={() => onOpenChange(false)}
					/>
				)}
			</Dialog>
			<Dialog
				open={isAsking}
				onOpenChange={setIsAsking}
				initialFocus={false}
				title="Something is written there already"
				description={
					thread
						? `You didn’t send this in “${thread.title}” yet. The comments would take its place.`
						: "You didn’t send this in the new Thread yet. The comments would take its place."
				}
				className="w-124"
			>
				{chosen && <Written draft={draftOf(draftIdOf(chosen, project))} />}
				<DialogFooter>
					<Button
						variant="ghost"
						className="mr-auto"
						onClick={() => {
							setIsAsking(false);
							onOpenChange(true);
						}}
					>
						Back
					</Button>
					<Button
						variant="destructive-soft"
						onClick={() => chosen && write(chosen)}
					>
						Replace it
					</Button>
					<Button
						loading={isSending}
						// Its answer or its waiting message would be lost.
						disabled={thread?.status === "needs-you" || Boolean(thread?.queued)}
						onClick={() => void sendNow()}
					>
						Keep it, and send now
					</Button>
				</DialogFooter>
				{(thread?.status === "needs-you" || thread?.queued) && (
					<p className="text-muted-foreground -mt-1 text-right text-xs">
						{thread.queued
							? "It can’t be sent now, because another message waits there."
							: "It can’t be sent now, because the agent waits for your answer."}
					</p>
				)}
			</Dialog>
		</>
	);
}

/** Nothing gets lost: it's empty, or only has what this put there before. */
const isOurs = (draft: Draft, { id, title }: DesignSummary) =>
	isEmpty(draft) ||
	(isEmpty({ ...draft, text: "", designs: undefined }) &&
		(draft.designs ?? []).every((one) => one.id === id) &&
		/^Work on my (\d+ )?comments? on “/.test(draft.text) &&
		draft.text.trim().endsWith(`on “${title}”.`));

/** What's in a message box. */
function Written({ draft }: { draft: Draft }) {
	const { text, images, replyTo, playtest, work = [], designs = [] } = draft;
	const others = [
		images.length > 0 && count(images.length, "picture"),
		replyTo && "a quote",
		playtest && `the playtest “${playtest.title}”`,
		...work.map(({ title }) => `“${title}”`),
		...designs.map(({ title }) => `comments on “${title}”`),
	].filter(Boolean);
	return (
		<div className="bg-foreground/5 inset-ring-divider flex max-h-56 flex-col gap-2 overflow-y-auto rounded-2xl px-4 py-3 inset-ring">
			{text.trim() && (
				<Markdown className="text-prose text-2sm [overflow-wrap:anywhere] select-text">
					{text}
				</Markdown>
			)}
			{others.length > 0 && (
				<p className="text-muted-foreground text-xs">
					With {others.join(", ")}
				</p>
			)}
		</div>
	);
}

function Choices({
	design,
	threadId,
	onChoose,
	onCancel,
}: Pick<Props, "design" | "threadId"> & {
	onChoose: (id: string) => void;
	onCancel: () => void;
}) {
	const { threads } = useOverview();
	const project = useProject();
	const [query, setQuery] = React.useState("");

	const available = threads
		.filter(
			(one) =>
				one.projectId === project?.id &&
				one.parentId === null &&
				one.origin === "user" &&
				one.settledAt === null,
		)
		.toSorted((a, b) => b.statusSince - a.statusSince);
	const place = ({ id }: Thread) => design.threads.indexOf(id);
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const found = available.filter(({ title }) =>
		words.every((word) => title.toLowerCase().includes(word)),
	);
	const knowing = found
		.filter((one) => place(one) >= 0)
		.toSorted((a, b) => place(a) - place(b));
	const groups = [
		{ title: "Worked on this Design", list: knowing },
		{
			title: knowing.length > 0 ? "Other Threads" : "Threads",
			list: found
				.filter((one) => place(one) < 0)
				.toSorted(
					(a, b) => Number(b.id === threadId) - Number(a.id === threadId),
				),
		},
	].filter(({ list }) => list.length > 0);

	const [picked, setPicked] = React.useState(
		() =>
			groups[0]?.list.find((one) => place(one) >= 0 || one.id === threadId)
				?.id ?? NEW,
	);
	// What isn't in view can't be what's chosen.
	const shown = groups.flatMap(({ list }) => list);
	const chosen =
		picked === NEW || shown.some(({ id }) => id === picked)
			? words.length > 0 && picked === NEW
				? (shown[0]?.id ?? NEW)
				: picked
			: (shown[0]?.id ?? NEW);
	const last = threads.find(({ id }) => id === design.threads[0]);

	return (
		<form
			className="flex min-h-0 flex-col gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				onChoose(chosen);
			}}
		>
			{available.length > MANY && (
				<div className="relative">
					<Icon
						icon={SearchIcon}
						size={15}
						className="text-soft pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
					/>
					<Input
						autoFocus
						aria-label="Search Threads"
						placeholder="Search Threads"
						value={query}
						onChange={({ target }) => setQuery(target.value)}
						className="pl-9"
					/>
				</div>
			)}
			<div
				role="radiogroup"
				aria-label="Which Thread"
				className={cn(
					"-mx-2 flex flex-col gap-0.5 overflow-y-auto px-2 py-0.5",
					// It keeps its size while a search makes the list shorter.
					available.length > MANY ? "h-76" : "max-h-76",
				)}
			>
				<Choice
					isChosen={chosen === NEW}
					onPick={() => setPicked(NEW)}
					onChoose={() => onChoose(NEW)}
					icon={<Icon icon={NewThreadIcon} size={16} />}
					title="New Thread"
					hint={
						last?.settledAt
							? `“${last.title}” worked on it last, and is settled`
							: undefined
					}
				/>
				{groups.map(({ title, list }) => (
					<React.Fragment key={title}>
						<p className="text-soft px-3 pt-3 pb-1 text-xs">{title}</p>
						{list.map((thread) => (
							<Choice
								key={thread.id}
								isChosen={chosen === thread.id}
								onPick={() => setPicked(thread.id)}
								onChoose={() => onChoose(thread.id)}
								icon={<ProviderIcon provider={thread.provider} size={16} />}
								title={thread.title}
								hint={thread.id === threadId ? "Open right now" : undefined}
							>
								<ThreadStatus
									status={thread.status}
									since={thread.statusSince}
								/>
							</Choice>
						))}
					</React.Fragment>
				))}
				{words.length > 0 && found.length === 0 && (
					<p className="text-muted-foreground px-3 pt-4 text-sm">
						No Thread is called that.
					</p>
				)}
			</div>
			<DialogFooter>
				<Button variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit">Continue</Button>
			</DialogFooter>
		</form>
	);
}

/** One Thread to choose. */
export function Choice({
	isChosen,
	onPick,
	onChoose,
	icon,
	title,
	hint,
	children,
}: {
	isChosen: boolean;
	onPick: () => void;
	/** With a double click. */
	onChoose: () => void;
	icon: React.ReactNode;
	title: string;
	hint?: string;
	children?: React.ReactNode;
}) {
	return (
		<label
			onDoubleClick={onChoose}
			className="hover:bg-hover has-checked:bg-selected has-focus-visible:outline-lavender flex min-h-10 shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 transition-colors duration-100 select-none has-focus-visible:outline-2"
		>
			<input
				type="radio"
				name="thread"
				checked={isChosen}
				onChange={onPick}
				className="sr-only"
			/>
			<span className="text-muted-foreground shrink-0">{icon}</span>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="text-2sm truncate font-medium">{title}</span>
				{hint && (
					<span className="text-muted-foreground truncate text-xs">{hint}</span>
				)}
			</span>
			{children}
			<Icon
				icon={CheckIcon}
				size={15}
				className={isChosen ? "text-foreground" : "invisible"}
			/>
		</label>
	);
}
