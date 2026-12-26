import {
	type DesignRef,
	MAX_IMAGES,
	type Message,
	type PlaytestRef,
	type Preferences,
	type Provider,
	type Reply,
	type Upload,
	type WorkRef,
} from "@kubyx-studio/api/contract";
import {
	Composer,
	ComposerAttach,
	ComposerChip,
	ComposerCompact,
	ComposerContextBar,
	ComposerDock,
	ComposerHint,
	ComposerImages,
	ComposerInput,
	ComposerReply,
	ComposerSend,
	ComposerStop,
	ComposerToolbar,
	QueuedMessage,
	type SubmitMode,
} from "@kubyx-studio/ui/components/composer";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	DesignIcon,
	IssueIcon,
	PlaytestIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { attempt } from "@/lib/api";
import type { Cache } from "@/lib/conversation";
import { changeDraft, emptyDraft, takeBack, useDraft } from "@/lib/drafts";
import { toUploads } from "@/lib/images";
import { useOverview } from "@/lib/overview";
import { useSkills } from "@/lib/skills";
import { useCommands, useTags, useThings } from "@/lib/use-commands";
import { CacheMark, ColdDialog } from "./cache-mark";
import { PreferencePickers } from "./preference-pickers";

export type Sending = {
	text: string;
	images: Upload[];
	mode: SubmitMode;
	replyTo?: Reply;
	playtest?: PlaytestRef;
	work?: WorkRef[];
	designs?: DesignRef[];
	/** Summarize older messages first. */
	shorten: boolean;
};

export function MessageBox({
	draftId,
	projectId,
	provider,
	working,
	placeholder,
	suggestion,
	isAnswer = false,
	above,
	workflow,
	goal,
	queued,
	onUnqueue,
	preferences,
	onPreferencesChange,
	onShorten,
	compactable,
	cache,
	onSend,
	onStop,
}: {
	draftId: string;
	projectId: string | undefined;
	/** A Thread that already began stays with its Provider. */
	provider?: Provider;
	working: boolean;
	placeholder: string;
	/** What the user may want to say. Tab writes it into the empty box. */
	suggestion?: string;
	/** The message answers an approval, so it can't be queued. */
	isAnswer?: boolean;
	/** A notice or an approval. */
	above?: React.ReactNode;
	/** The workflow the Thread goes through. */
	workflow?: React.ReactNode;
	/** What the agent works towards. */
	goal?: React.ReactNode;
	queued?: Message | null;
	/** Takes the Queued Message back, or sends it now. */
	onUnqueue?: (send: boolean) => void;
	preferences: Preferences;
	onPreferencesChange: (change: Partial<Preferences>) => void;
	/** Missing while there's nothing to shorten. */
	onShorten?: () => void;
	/** How many tokens the next message summarizes first, unless the user says no. */
	compactable?: number;
	/** Whether the Provider still has the conversation ready. */
	cache?: Cache | null;
	/** Resolves to whether it was sent. */
	onSend: (message: Sending) => Promise<boolean>;
	onStop: () => void;
}) {
	const { models } = useOverview();
	const draft = useDraft(draftId);
	const change = (next: Partial<typeof draft>) => changeDraft(draftId, next);
	const [keepsAll, setKeepsAll] = React.useState(false);
	const [asking, setAsking] = React.useState<string | null>(null);
	const willCompact = compactable !== undefined && !keepsAll;
	const dock = React.useRef<HTMLDivElement>(null);
	// Answering something means writing next.
	const replyId =
		draft.replyTo?.id ??
		draft.playtest?.id ??
		draft.work?.at(-1)?.id ??
		draft.designs?.at(-1)?.comments.join();
	React.useEffect(() => {
		if (!replyId) return;
		dock.current?.querySelector<HTMLElement>("[contenteditable=true]")?.focus();
	}, [replyId]);

	const commands = useCommands({
		preferences,
		provider,
		onChange: onPreferencesChange,
		onShorten,
		onPlaytest: (playtest) => change({ playtest }),
	});
	const things = useThings(
		(playtest) => change({ playtest }),
		(ref) =>
			change({
				work: [...(draft.work ?? []).filter(({ id }) => id !== ref.id), ref],
			}),
	);
	const tags = useTags();
	const provided = useSkills(
		projectId,
		provider ??
			models.find(({ id }) => id === preferences.model)?.provider ??
			"claude",
	);

	const submit = async (
		text: string,
		mode: SubmitMode,
		shorten = willCompact,
	) => {
		const sent = draft;
		change(emptyDraft);
		const uploads = await attempt(toUploads(sent.images));
		const isSent =
			uploads !== undefined &&
			(await onSend({
				text,
				images: uploads,
				mode: isAnswer && mode === "queue" ? "steer" : mode,
				replyTo: sent.replyTo,
				playtest: sent.playtest,
				work: sent.work,
				designs: sent.designs,
				shorten,
			}));
		// Nothing the user wrote gets lost.
		if (!isSent) change(sent);
		else setKeepsAll(false);
	};

	return (
		<ComposerDock
			ref={dock}
			above={[
				goal && <React.Fragment key="goal">{goal}</React.Fragment>,
				workflow && <React.Fragment key="workflow">{workflow}</React.Fragment>,
				above && <React.Fragment key="above">{above}</React.Fragment>,
				queued && (
					<QueuedMessage
						key="queued"
						onSendNow={() => onUnqueue?.(true)}
						onEdit={() => {
							takeBack(draftId, queued);
							onUnqueue?.(false);
						}}
						onRemove={() => onUnqueue?.(false)}
					>
						{queued.text}
					</QueuedMessage>
				),
			]}
		>
			<Composer
				working={working}
				hasContext={
					draft.playtest !== undefined ||
					Boolean(draft.work?.length) ||
					Boolean(draft.designs?.length)
				}
				suggestion={suggestion}
				value={draft.text}
				onValueChange={(text) => change({ text })}
				images={draft.images}
				onImagesChange={(images) => change({ images })}
				maxImages={MAX_IMAGES}
				onTooManyImages={() =>
					notify(
						{
							kind: "warning",
							title: `A message can have ${MAX_IMAGES} pictures`,
							description: "The rest were left out.",
						},
						{ id: "too-many-images" },
					)
				}
				commands={[...commands, ...provided.commands]}
				things={[...tags, ...things]}
				skills={provided.skills}
				isLoadingSkills={provided.isLoading}
				onMenuOpen={() => void provided.refresh()}
				onSubmit={(text, mode) => {
					// Reading everything again is worth a question, unless it's compacted anyway.
					const isCostly =
						cache?.isCostly &&
						mode === "send" &&
						!willCompact &&
						!isAnswer &&
						!/^\/compact\b/.test(text);
					if (isCostly) setAsking(text);
					else void submit(text, mode);
				}}
			>
				<ComposerImages />
				<ComposerContextBar>
					{draft.replyTo && (
						<ComposerReply onRemove={() => change({ replyTo: undefined })}>
							{draft.replyTo.text}
						</ComposerReply>
					)}
					{draft.playtest && (
						<ComposerChip
							media={
								<Icon
									icon={PlaytestIcon}
									size={14}
									className="text-soft ml-1.5 shrink-0"
								/>
							}
							detail={`${draft.playtest.comments.length} ${draft.playtest.comments.length === 1 ? "comment" : "comments"}`}
							onRemove={() => change({ playtest: undefined })}
							className="max-w-full"
						>
							{draft.playtest.title}
						</ComposerChip>
					)}
					{draft.work?.map(({ id, title, type }) => (
						<ComposerChip
							key={id}
							media={
								<Icon
									icon={IssueIcon}
									size={14}
									className="text-soft ml-1.5 shrink-0"
								/>
							}
							detail={type === "plan" ? "Plan" : undefined}
							onRemove={() =>
								change({ work: draft.work?.filter((one) => one.id !== id) })
							}
							className="max-w-full"
						>
							{title}
						</ComposerChip>
					))}
					{draft.designs?.map(({ id, title, comments }) => (
						<ComposerChip
							key={id}
							media={
								<Icon
									icon={DesignIcon}
									size={14}
									className="text-soft ml-1.5 shrink-0"
								/>
							}
							detail={`${comments.length} ${comments.length === 1 ? "comment" : "comments"}`}
							onRemove={() =>
								change({
									designs: draft.designs?.filter((one) => one.id !== id),
								})
							}
							className="max-w-full"
						>
							{title}
						</ComposerChip>
					))}
				</ComposerContextBar>
				<ComposerInput placeholder={placeholder} />
				<ComposerToolbar>
					<ComposerAttach />
					<PreferencePickers
						value={preferences}
						provider={provider}
						onChange={onPreferencesChange}
					/>
					{isAnswer ? <span className="ml-auto" /> : <ComposerHint />}
					{cache && <CacheMark cache={cache} working={working} />}
					{compactable !== undefined && (
						<ComposerCompact
							tokens={compactable}
							on={!keepsAll}
							onChange={(on) => setKeepsAll(!on)}
						/>
					)}
					{working && <ComposerStop onClick={onStop} />}
					<ComposerSend />
				</ComposerToolbar>
			</Composer>
			{cache && (
				<ColdDialog
					open={asking !== null}
					cache={cache}
					onCancel={() => setAsking(null)}
					onSend={(shorten) => {
						if (asking !== null) void submit(asking, "send", shorten);
						setAsking(null);
					}}
				/>
			)}
		</ComposerDock>
	);
}
