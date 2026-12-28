import { AgentTask } from "@kubyx-studio/ui/components/agent-card";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	AgentMessage,
	MessageNote,
	UserMessage,
} from "@kubyx-studio/ui/components/message";
import { MessageAction } from "@kubyx-studio/ui/components/message-actions";
import { Outcome, OutcomeItem } from "@kubyx-studio/ui/components/outcome";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	DiffStat,
	StepList,
	StepThinking,
} from "@kubyx-studio/ui/components/step";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	AlertIcon,
	CloseIcon,
	CodeIcon,
	CopyIcon,
	DesignIcon,
	EditIcon,
	ForkIcon,
	GoalIcon,
	IssueIcon,
	PlaytestIcon,
	ReplyIcon,
	RestoreIcon,
	ShortenIcon,
	StopIcon,
} from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attachmentUrl, attempt } from "@/lib/api";
import type { Block, UserItem } from "@/lib/conversation";
import { copyMessage } from "@/lib/copy-message";
import { changeDraft, takeBack } from "@/lib/drafts";
import { providerLooks } from "@/lib/models";
import { useOverview, useQuietThread } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { formatWhen } from "@/lib/time";
import { cardOf } from "./design-card";
import { ReportsStep } from "./report-step";
import { ShownPage } from "./shown-page";
import { SoundCard } from "./sound-card";
import { StepView } from "./step-view";

const notices = {
	stopped: { title: "You stopped the agent" },
	interrupted: {
		title: "Kubyx Studio closed while the agent was working",
		detail: "Send a message to continue.",
	},
	resumed: { title: "Kubyx Studio opened again, and the agent went on" },
	failed: { title: "The agent ran into a problem" },
	"signed-out": { title: "The agent isn’t signed in" },
	shortening: { title: "Compacting the conversation" },
	shortened: { title: "Older messages were summarized to make room" },
	"goal-set": { title: "The agent goes on until your goal is reached" },
	"goal-reached": { title: "Your goal is reached" },
	"goal-cleared": { title: "The goal is gone" },
} as const;

const icons = {
	stopped: StopIcon,
	shortened: ShortenIcon,
	resumed: RestoreIcon,
	"goal-set": GoalIcon,
	"goal-reached": GoalIcon,
	"goal-cleared": GoalIcon,
};

function Notice({
	block: { notice, detail },
	threadId,
}: {
	block: Extract<Block, { kind: "notice" }>;
	threadId: string;
}) {
	const provider = useQuietThread(threadId)?.provider ?? "claude";
	const signIn = notice === "signed-out" && {
		title: `${providerLooks[provider].name} isn’t signed in`,
		detail: `${providerLooks[provider].signIn}, then send a message.`,
	};
	return (
		<MessageNote
			icon={icons[notice as keyof typeof icons] ?? AlertIcon}
			tone={
				notice === "failed" || notice === "signed-out" ? "problem" : "quiet"
			}
			{...notices[notice]}
			{...signIn}
			{...(detail && { detail: tr(detail) })}
		/>
	);
}

const copy = (text: string) =>
	void copyMessage(text).then(() => notify({ title: "Message copied" }));

/** Enough for the agent to know which message is meant. It still has all of it. */
const MAX_QUOTE = 1200;

/** What's selected in the conversation, or else the whole message. */
function toQuote(text: string) {
	const selection = window.getSelection();
	const node = selection?.anchorNode;
	const element = node instanceof Element ? node : node?.parentElement;
	const selected = element?.closest("[data-slot=agent-message]")
		? selection?.toString().trim()
		: "";
	const quote = selected || text.trim();
	return quote.length > MAX_QUOTE ? `${quote.slice(0, MAX_QUOTE)}…` : quote;
}

/** What can be done with the agent's last message of a turn. */
function AnswerActions({
	threadId,
	itemId,
	answer,
}: {
	threadId: string;
	/** Where the turn ends. */
	itemId: string;
	answer?: { id: string; text: string };
}) {
	const navigate = useNavigate();
	const origin = useQuietThread(threadId)?.origin;
	const [isForking, setIsForking] = React.useState(false);
	const canAsk = origin !== undefined && origin !== "subagent";
	const fork = async () => {
		setIsForking(true);
		const forked = await attempt(
			api.thread.fork.mutate({ id: threadId, itemId }),
		);
		setIsForking(false);
		if (!forked) return;
		await navigate({
			to: "/threads/$threadId",
			params: { threadId: forked.id },
		});
		notify({
			title: "This is the fork",
			description: "The other Thread stays the way it was.",
		});
	};
	return (
		<>
			{answer && (
				<MessageAction
					icon={CopyIcon}
					label="Copy"
					onClick={() => copy(answer.text)}
				/>
			)}
			{answer && canAsk && (
				<MessageAction
					icon={ReplyIcon}
					label="Reply to this"
					onClick={() => {
						changeDraft(threadId, {
							replyTo: { id: answer.id, text: toQuote(answer.text) },
						});
					}}
				/>
			)}
			{canAsk && (
				<MessageAction
					icon={ForkIcon}
					label="Fork from here"
					loading={isForking}
					onClick={() => void fork()}
				/>
			)}
		</>
	);
}

/** Something that went with a message. It leads to its own page. */
function Attached({
	icon,
	title,
	detail,
	onOpen,
}: {
	icon: IconShape;
	title: string;
	detail?: string;
	onOpen: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			className="hover:bg-hover inset-ring-border text-2sm flex h-8 max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2.5 inset-ring transition-colors duration-100"
		>
			<Icon icon={icon} size={14} className="text-soft shrink-0" />
			<span className="truncate">{title}</span>
			{detail && <span className="text-soft shrink-0 text-xs">{detail}</span>}
		</button>
	);
}

/** One of the user's own messages. */
function Said({
	block,
	threadId,
	onRewind,
	onGoTo,
}: {
	block: UserItem;
	threadId: string;
	onRewind?: (itemId: string) => void;
	onGoTo?: (itemId: string) => void;
}) {
	const thread = useQuietThread(threadId);
	const { id, at, text, images, steered, isUnread, replyTo, playtest, work } =
		block;
	const { designs } = block;
	const navigate = useNavigate();
	const { openDesign } = usePanelActions();
	// Codex can only go back to where a turn began.
	const canRewind =
		thread !== undefined &&
		thread.origin !== "subagent" &&
		!(steered && thread.provider === "codex");
	const withdraw = async () => {
		const message = await attempt(
			api.thread.withdraw
				.mutate({ id: threadId, itemId: id })
				.then((found) => ({ found })),
		);
		if (!message) return;
		if (message.found) takeBack(threadId, message.found);
		else notify({ title: "The agent just read it" });
	};
	const [isHurried, setIsHurried] = React.useState(false);
	const hurry = async () => {
		setIsHurried(true);
		const isRead = await attempt(
			api.thread.hurry.mutate({ id: threadId, itemId: id }),
		);
		if (isRead === false) notify({ title: "The agent just read it" });
		if (isRead === undefined) setIsHurried(false);
	};
	return (
		<UserMessage
			steered={steered}
			unread={isUnread}
			quote={replyTo?.text}
			onQuoteClick={replyTo && (() => onGoTo?.(replyTo.id))}
			context={
				(playtest || work?.length || designs?.length) && (
					<div className="flex min-w-0 flex-wrap gap-1.5">
						{playtest && (
							<Attached
								icon={PlaytestIcon}
								title={playtest.title}
								detail={`${playtest.comments.length} ${playtest.comments.length === 1 ? "comment" : "comments"}`}
								onOpen={() =>
									void navigate({
										to: "/playtests/$playtestId",
										params: { playtestId: playtest.id },
									})
								}
							/>
						)}
						{work?.map((ref) => (
							<Attached
								key={ref.id}
								icon={IssueIcon}
								title={ref.title}
								detail={ref.type === "plan" ? "Plan" : undefined}
								onOpen={() =>
									void navigate(
										ref.type === "plan"
											? {
													to: "/issues/plan/$planId",
													params: { planId: ref.id },
												}
											: {
													to: "/issues/$issueId",
													params: { issueId: ref.id },
												},
									)
								}
							/>
						))}
						{designs?.map((ref) => (
							<Attached
								key={ref.id}
								icon={DesignIcon}
								title={ref.title}
								detail={`${ref.comments.length} ${ref.comments.length === 1 ? "comment" : "comments"}`}
								onOpen={() => openDesign(ref.id)}
							/>
						))}
					</div>
				)
			}
			time={formatWhen(at)}
			actions={
				isUnread ? (
					<>
						<Tip
							label={
								text.trimStart().startsWith("/")
									? "A command runs as soon as the current step is over, and then the agent goes on"
									: "The agent reads it right away. What it’s doing goes on in the background"
							}
						>
							<Button
								variant="ghost"
								size="sm"
								disabled={isHurried}
								onClick={() => void hurry()}
							>
								{isHurried ? "Sending…" : "Send now"}
							</Button>
						</Tip>
						<MessageAction
							icon={CloseIcon}
							label="Take it back to the message box"
							onClick={() => void withdraw()}
						/>
					</>
				) : (
					<>
						{canRewind && (
							<MessageAction
								icon={EditIcon}
								label="Go back and edit"
								onClick={() => onRewind?.(id)}
							/>
						)}
						<MessageAction
							icon={CopyIcon}
							label="Copy"
							onClick={() => copy(text)}
						/>
					</>
				)
			}
			images={images.map((image) => ({
				...image,
				url: attachmentUrl(image.id),
			}))}
		>
			{text}
		</UserMessage>
	);
}

/** What the agent that started this one asked for. */
function Task({
	block: { text, steered, fromThread, fromSchedule },
	threadId,
}: {
	block: Extract<Block, { kind: "user" }>;
	threadId: string;
}) {
	const { models } = useOverview();
	const thread = useQuietThread(threadId);
	const parent = useQuietThread(fromThread ?? thread?.parentId ?? null);
	const provider = parent?.provider ?? thread?.provider ?? "claude";
	return (
		<AgentTask
			provider={provider}
			isKubyx={parent?.agent === "kubyx"}
			from={
				fromSchedule ||
				(fromThread && parent?.title) ||
				(models.find(({ id }) => id === parent?.model)?.name ??
					providerLooks[provider].name)
			}
			steered={steered}
			isScheduled={fromSchedule !== undefined}
		>
			{text}
		</AgentTask>
	);
}

/** One part of the conversation. Only redrawn when it changes. */
export const BlockView = React.memo(function BlockView({
	threadId,
	block,
	isTask = false,
	isEnd = false,
	answer,
	thinking,
	onRewind,
	onGoTo,
}: {
	threadId: string;
	block: Block;
	/** The message is from the agent that started this one. */
	isTask?: boolean;
	/** The turn ends with this message, without an outcome of its own. */
	isEnd?: boolean;
	/** The agent's last message before an outcome. */
	answer?: { id: string; text: string };
	/** Asks whether to go back to before one of the user's messages. */
	onRewind?: (itemId: string) => void;
	/** Scrolls to an item, wherever it is. */
	onGoTo?: (itemId: string) => void;
	/** The agent is busy after these steps. Changes with every step. */
	thinking?: string;
}) {
	const { openChanges } = usePanelActions();
	switch (block.kind) {
		case "user":
			if (isTask) return <Task block={block} threadId={threadId} />;
			return (
				<Said
					block={block}
					threadId={threadId}
					onRewind={onRewind}
					onGoTo={onGoTo}
				/>
			);
		case "agent":
			return (
				<>
					<AgentMessage id={block.id} streaming={block.streaming} card={cardOf}>
						{block.text}
					</AgentMessage>
					{isEnd && (
						<Outcome
							time={formatWhen(block.at)}
							actions={
								<AnswerActions
									threadId={threadId}
									itemId={block.id}
									answer={block}
								/>
							}
						/>
					)}
				</>
			);
		case "steps":
			return (
				<StepList id={`steps-${block.id}`}>
					{block.rows.map((row) =>
						row.kind === "reports" ? (
							<ReportsStep key={row.id} reports={row.reports} />
						) : (
							<StepView key={row.id} row={row} />
						),
					)}
					{thinking && <StepThinking key={thinking} />}
				</StepList>
			);
		case "page": {
			const { action } = block.step;
			return (
				<ShownPage
					id={block.id}
					threadId={threadId}
					pageId={block.pageId}
					title={action.type === "page" ? action.about : ""}
					height={(action.type === "page" && action.height) || 200}
				/>
			);
		}
		case "sounds":
			return <SoundCard id={block.id} soundIds={block.soundIds} />;
		case "outcome": {
			const added = block.files.reduce((sum, file) => sum + file.added, 0);
			const removed = block.files.reduce((sum, file) => sum + file.removed, 0);
			return (
				<Outcome
					seconds={block.seconds}
					time={formatWhen(block.at)}
					actions={
						<AnswerActions
							threadId={threadId}
							itemId={block.id}
							answer={answer}
						/>
					}
				>
					{block.files.length > 0 && (
						<OutcomeItem
							icon={CodeIcon}
							aside={<DiffStat added={added} removed={removed} />}
							onClick={() => openChanges(threadId, block.id)}
						>
							{block.files.length} {block.files.length === 1 ? "file" : "files"}
						</OutcomeItem>
					)}
				</Outcome>
			);
		}
		case "notice":
			if (block.notice === "shortening") {
				return (
					<StepList>
						<StepThinking label="Compacting the conversation" />
					</StepList>
				);
			}
			return <Notice block={block} threadId={threadId} />;
	}
});
