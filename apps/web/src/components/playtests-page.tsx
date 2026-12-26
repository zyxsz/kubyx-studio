import type {
	Playtest,
	PlaytestComment,
	PlaytestSummary,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Checkbox } from "@kubyx-studio/ui/components/checkbox";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { Input } from "@kubyx-studio/ui/components/input";
import { IssueStatusMark } from "@kubyx-studio/ui/components/issue";
import { Loading } from "@kubyx-studio/ui/components/loading";
import {
	Page,
	PageFact,
	PageHeader,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import {
	formatClock,
	PlaytestItem,
} from "@kubyx-studio/ui/components/playtest";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { formatExactDuration } from "@kubyx-studio/ui/lib/duration";
import {
	DeleteIcon,
	EditIcon,
	MoreIcon,
	PlaytestIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attachmentUrl, attempt } from "@/lib/api";
import { changeDraft } from "@/lib/drafts";
import { openEditor } from "@/lib/open-editor";
import type { OpenFile } from "@/lib/open-file";
import { useOverview, useProject } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { usePrepareThread, useWork } from "@/lib/work";

const count = (many: number, one: string) =>
	`${many} ${one}${many === 1 ? "" : "s"}`;

const lengthOf = ({ startedAt, endedAt }: PlaytestSummary | Playtest) =>
	endedAt === null
		? undefined
		: formatExactDuration((endedAt - startedAt) / 1000);

/** Opens a new Thread with the comments attached, ready to say what should happen with them. */
function useSendToAgent() {
	const navigate = useNavigate();
	return async ({ id, title, projectId }: Playtest, comments: string[]) => {
		changeDraft(`new-${projectId}`, { playtest: { id, title, comments } });
		await navigate({ to: "/" });
	};
}

/** Every time the user played the Project's games. */
export function PlaytestsPage() {
	const { playtests } = useOverview();
	const project = useProject();
	const navigate = useNavigate();
	const own = playtests.filter(({ projectId }) => projectId === project?.id);
	if (own.length === 0) {
		return (
			<Empty>
				<EmptyMedia icon={PlaytestIcon} />
				<EmptyHeader>
					<EmptyTitle>No playtests yet</EmptyTitle>
					<EmptyDescription>
						Play one of this Project’s places on Roblox, and it shows up here by
						itself. While you play, F2 writes a comment, and F3 comments on a
						part of the screen.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	return (
		<Page>
			<PageHeader
				title="Playtests"
				detail="While you play, F2 writes a comment, and F3 comments on a part of the screen"
			/>
			<PageSection title="Played" count={own.length}>
				{own.map((playtest) => (
					<PlaytestItem
						key={playtest.id}
						title={playtest.title}
						isPlaying={playtest.endedAt === null}
						facts={[
							playtest.placeName,
							formatWhen(playtest.startedAt),
							lengthOf(playtest),
							playtest.comments > 0 && count(playtest.comments, "comment"),
							playtest.version && `Version ${playtest.version}`,
						]}
						onOpen={() =>
							void navigate({
								to: "/playtests/$playtestId",
								params: { playtestId: playtest.id },
							})
						}
					/>
				))}
			</PageSection>
		</Page>
	);
}

function Comment({
	playtestId,
	comment: { id, second, placeName, text, image },
	isChosen,
	onChoose,
}: {
	playtestId: string;
	comment: PlaytestComment;
	/** It goes along to the agent. */
	isChosen: boolean;
	onChoose: (isChosen: boolean) => void;
}) {
	const [isEditing, setIsEditing] = React.useState(false);
	const navigate = useNavigate();
	const issues = useWork().issues.filter(({ commentIds }) =>
		commentIds.includes(id),
	);
	return (
		<div className="group/comment flex gap-3.5 py-3.5 pr-3 pl-4">
			<Checkbox
				className="mt-0.5"
				checked={isChosen}
				aria-label="Send this comment"
				onCheckedChange={(checked) => onChoose(checked === true)}
			/>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<p className="text-soft flex h-5 items-center gap-2 text-xs tabular-nums">
					{formatClock(second)}
					<span>{placeName}</span>
					{issues.map((issue) => (
						<button
							key={issue.id}
							type="button"
							title={`#${issue.number} ${issue.title}`}
							onClick={() =>
								void navigate({
									to: "/issues/$issueId",
									params: { issueId: issue.id },
								})
							}
							className="hover:bg-hover text-muted-foreground inset-ring-border flex h-5.5 cursor-pointer items-center gap-1 rounded-full pr-2 pl-1 inset-ring"
						>
							<IssueStatusMark status={issue.status} className="scale-85" />#
							{issue.number}
						</button>
					))}
				</p>
				{isEditing ? (
					<Textarea
						autoFocus
						aria-label="Comment"
						defaultValue={text}
						maxLength={10_000}
						onKeyDown={(event) => {
							if (event.key === "Enter" && !event.shiftKey) {
								event.preventDefault();
								event.currentTarget.blur();
							}
						}}
						onBlur={({ target }) => {
							setIsEditing(false);
							const next = target.value.trim();
							if (next === text) return;
							void attempt(
								api.playtest.editComment.mutate({
									id: playtestId,
									commentId: id,
									text: next,
								}),
							);
						}}
					/>
				) : (
					text && (
						<p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
							{text}
						</p>
					)
				)}
				{image && (
					<ImageView
						src={attachmentUrl(image.id)}
						name="the picture"
						className="max-h-56 max-w-full"
					/>
				)}
			</div>
			<div className="flex shrink-0 opacity-0 transition-opacity duration-100 group-focus-within/comment:opacity-100 group-hover/comment:opacity-100">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Edit the comment"
					onClick={() => setIsEditing(true)}
				>
					<Icon icon={EditIcon} size={14} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Delete the comment"
					onClick={() =>
						void attempt(
							api.playtest.removeComment.mutate({
								id: playtestId,
								commentId: id,
							}),
						)
					}
				>
					<Icon icon={DeleteIcon} size={14} />
				</Button>
			</div>
		</div>
	);
}

/** The way from an error to its line in the editor, once it's known that it's one of the Project's own scripts. */
function OpenSource({ projectId, text }: { projectId: string; text: string }) {
	const [source, setSource] = React.useState<OpenFile | null>(null);
	React.useEffect(() => {
		if (!/:\d+/.test(text)) return;
		let isCurrent = true;
		api.editor.sourceOf.query({ id: projectId, text }).then(
			(found) =>
				isCurrent &&
				setSource(
					found && { path: found.path, from: found.line, to: found.line },
				),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, text]);
	if (!source) return null;
	return (
		<button
			type="button"
			title={`${source.path}:${source.from}`}
			onClick={() => openEditor(source)}
			className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer font-mono underline decoration-dotted underline-offset-3"
		>
			{source.path.split("/").at(-1)}:{source.from}
		</button>
	);
}

/** One playtest: what the user wrote down, and what was played. */
export function PlaytestPage({ id }: { id: string }) {
	const { playtests } = useOverview();
	const summary = playtests.find((playtest) => playtest.id === id);
	const [playtest, setPlaytest] = React.useState<Playtest>();
	/** Comments that stay here. New ones go along by themselves. */
	const [left, setLeft] = React.useState<string[]>([]);
	const [asking, setAsking] = React.useState<"rename" | "delete">();
	const navigate = useNavigate();
	const send = useSendToAgent();
	const prepare = usePrepareThread();
	const isGone = summary === undefined;
	// The list changes whenever anything in it does, also a single comment.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	React.useEffect(() => {
		if (isGone) return;
		void api.playtest.get.query({ id }).then(setPlaytest, () => {});
	}, [id, isGone, playtests]);
	const goBack = () => void navigate({ to: "/playtests" });
	if (isGone) {
		return (
			<Empty>
				<EmptyMedia icon={PlaytestIcon} />
				<EmptyHeader>
					<EmptyTitle>This playtest is gone</EmptyTitle>
				</EmptyHeader>
				<Button variant="secondary" onClick={goBack}>
					All playtests
				</Button>
			</Empty>
		);
	}
	if (!playtest) return <Loading title="Opening the playtest" />;
	const { comments, output, stops, version, commit, branch } = playtest;
	const chosen = comments.filter((comment) => !left.includes(comment.id));
	const problems = output.filter(({ level }) => level !== "info");
	const close = () => setAsking(undefined);
	return (
		<Page>
			<PageHeader
				back={{ label: "Playtests", onClick: goBack }}
				title={summary.title}
				detail={
					playtest.endedAt === null
						? `Playing since ${formatWhen(playtest.startedAt)}`
						: `${formatWhen(playtest.startedAt)}, for ${lengthOf(playtest)}`
				}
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
				<Button
					disabled={chosen.length === 0}
					title="An agent looks into each comment, and writes a plan with issues"
					onClick={() =>
						void prepare({
							text: "Look into my playtest comments, and make a plan with issues for them. Don’t change the game yet.",
							playtest: {
								id,
								title: summary.title,
								comments: chosen.map((comment) => comment.id),
							},
						})
					}
				>
					Plan the fixes
				</Button>
				<Button
					variant="secondary"
					disabled={chosen.length === 0}
					onClick={() =>
						void send(
							{ ...playtest, title: summary.title },
							chosen.map((comment) => comment.id),
						)
					}
				>
					{chosen.length === comments.length
						? "Send to an agent"
						: `Send ${count(chosen.length, "comment")}`}
				</Button>
			</PageHeader>
			{comments.length > 0 ? (
				<PageSection title="Comments" count={comments.length}>
					{comments.map((comment) => (
						<Comment
							key={comment.id}
							playtestId={id}
							comment={comment}
							isChosen={!left.includes(comment.id)}
							onChoose={(isChosen) =>
								setLeft((before) =>
									isChosen
										? before.filter((other) => other !== comment.id)
										: [...before, comment.id],
								)
							}
						/>
					))}
				</PageSection>
			) : (
				<p className="text-muted-foreground px-1 text-sm">
					You didn’t write anything down{playtest.endedAt === null && " yet"}.
				</p>
			)}
			{problems.length > 0 && (
				<PageSection
					title="Warnings and errors"
					count={problems.length}
					detail="From scripts on your side of the game"
				>
					{problems.map(({ second, level, text, times }) => (
						<div
							key={`${level}${text}`}
							className="flex gap-3.5 px-4 py-2.5 text-xs"
						>
							<span className="text-soft w-9 shrink-0 tabular-nums">
								{formatClock(second)}
							</span>
							<span
								className={
									level === "error"
										? "text-destructive min-w-0 flex-1 font-mono [overflow-wrap:anywhere] select-text"
										: "min-w-0 flex-1 font-mono [overflow-wrap:anywhere] select-text"
								}
							>
								{text}
							</span>
							<OpenSource projectId={playtest.projectId} text={text} />
							{times > 1 && (
								<span className="text-soft shrink-0 tabular-nums">
									{times} times
								</span>
							)}
						</div>
					))}
				</PageSection>
			)}
			<PageSection title="About">
				<PageFact label="Places">
					{[...new Set(stops.map(({ name }) => name))].join(", ")}
				</PageFact>
				<PageFact label="Published version">
					{version ?? <span className="text-soft">Not known</span>}
				</PageFact>
				{commit && (
					<PageFact label="Project files">
						{commit}
						{branch && <span className="text-soft">on {branch}</span>}
					</PageFact>
				)}
				<PageFact label="Roblox">
					{playtest.clientVersion}
					{playtest.serverVersion &&
						playtest.serverVersion !== playtest.clientVersion && (
							<span className="text-soft">server {playtest.serverVersion}</span>
						)}
				</PageFact>
				<PageFact label="Server">
					<span className="truncate font-mono text-xs">
						{stops.at(-1)?.serverId}
					</span>
				</PageFact>
			</PageSection>
			<Dialog
				open={asking === "rename"}
				onOpenChange={close}
				title="Rename this playtest"
			>
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						const title = String(
							new FormData(event.currentTarget).get("title"),
						).trim();
						close();
						if (title) void attempt(api.playtest.rename.mutate({ id, title }));
					}}
				>
					<Input
						name="title"
						aria-label="Name"
						defaultValue={summary.title}
						maxLength={200}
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
				title={`Delete “${summary.title}”?`}
				description="Its comments and pictures are gone for good. Agents that already got them keep theirs."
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
							void attempt(api.playtest.delete.mutate({ id }));
						}}
					>
						Delete
					</Button>
				</DialogFooter>
			</Dialog>
		</Page>
	);
}
