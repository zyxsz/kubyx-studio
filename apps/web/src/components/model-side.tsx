import type {
	ModelComment,
	ModelSize,
	ModelSummary,
	ModelVariant,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	ArrowDownIcon,
	CheckIcon,
	DeleteIcon,
	EditIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	count,
	kindNames,
	markOfAll,
	modelUrls,
	paceKey,
	pacesIn,
	type ReviewDraft,
	sendReview,
	type Verdict,
} from "@/lib/models-3d";
import { usePrepareThread } from "@/lib/work";
import { PaceMark } from "./floor-control";
import { ModelSend, useModelThreads } from "./model-send";

function Section({
	title,
	number,
	children,
}: {
	title: string;
	number?: number;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-2sm flex gap-2 px-1 font-medium">
				{title}
				{number !== undefined && (
					<span className="text-soft font-normal tabular-nums">{number}</span>
				)}
			</h2>
			{children}
		</section>
	);
}

function VerdictButtons({
	value,
	name,
	onChange,
	onWrite,
}: {
	value?: Verdict;
	name: string;
	onChange: (verdict: Verdict | undefined) => void;
	/** Asks what should change, instead of only marking it. */
	onWrite?: () => void;
}) {
	const button = (verdict: Verdict, label: string) => (
		<Tip label={value === verdict ? "Take it back" : label}>
			<button
				type="button"
				aria-pressed={value === verdict}
				aria-label={`${name}: ${label}`}
				onClick={() => {
					if (value === verdict) onChange(undefined);
					else if (verdict === "changes" && onWrite) onWrite();
					else onChange(verdict);
				}}
				className={cn(
					"text-soft hover:bg-hover hover:text-foreground grid size-7 cursor-pointer place-items-center rounded-lg transition-colors duration-100",
					verdict === "good"
						? "aria-pressed:bg-success/16 aria-pressed:text-success"
						: "aria-pressed:bg-warning/16 aria-pressed:text-warning",
					focusRing,
				)}
			>
				<Icon icon={verdict === "good" ? CheckIcon : EditIcon} size={16} />
			</button>
		</Tip>
	);
	return (
		<span className="flex shrink-0 gap-0.5">
			{button("good", "It’s good")}
			{button("changes", onWrite ? "Say what should change" : "Needs changes")}
		</span>
	);
}

/** What's known about a model, what the agent wants to know, and what was said. */
export function ModelSide({
	model,
	files,
	projectId,
	variant,
	comments,
	shownComment,
	draft,
	lock,
	onDraft,
	onSent,
	onVariant,
	onComment,
	onClip,
	onWrite,
	shownPace,
	size,
	onSize,
	isNarrow,
	isBeside,
	openThreadId,
	isOpen,
	onOpenChange,
}: {
	model: ModelSummary;
	files: string;
	projectId: string;
	variant: ModelVariant;
	comments: ModelComment[];
	shownComment: string | null;
	draft: ReviewDraft;
	lock: string[];
	onDraft: (change: Partial<ReviewDraft>) => void;
	/** The agent got it. */
	onSent: () => void;
	onVariant: (id: string) => void;
	onComment: (comment: ModelComment) => void;
	/** Shows one animation. */
	onClip: (name: string, pace?: string) => void;
	/** Stops at one animation, and asks what should change about it. */
	onWrite: (name: string, pace?: string) => void;
	/** The pace that's on. */
	shownPace: string | null;
	/** The size it's shown in, when the game has several. */
	size: ModelSize | null;
	onSize: (title: string) => void;
	/** It lies below the model, and can be put away. */
	isNarrow: boolean;
	/** The panel around it already says what this is, and the Thread is right there. */
	isBeside: boolean;
	/** The Thread it lies beside. */
	openThreadId: string | null;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}) {
	const { id, title, about, kind, variants, chosen, review, threadId } = model;
	const makerId = review?.threadId ?? threadId;
	const { lead, maker, others } = useModelThreads(projectId, makerId);
	/** What waits until the user said who gets it. */
	const [asking, setAsking] = React.useState<ReviewDraft | null>(null);
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const urls = modelUrls(files, id);
	const { facts, clips, problems } = variant;
	const open = comments.filter(({ isDone }) => !isDone);
	const done = comments.filter(({ isDone }) => isDone);
	const unsent = open.filter(({ isSent }) => !isSent).length;
	const inView = open.filter((comment) => comment.variant === variant.id);
	const asked = clips.filter(({ name }) => review?.clips.includes(name));
	const marked = asked.filter(({ name }) => draft.clips[name]).length;
	const isEmpty =
		!draft.verdict &&
		Object.keys(draft.clips).length === 0 &&
		!draft.text.trim() &&
		unsent === 0;
	const hasThread = Boolean(lead ?? maker ?? others[0]);

	const send = async (next: ReviewDraft) => {
		if (hasThread) setAsking(next);
		else {
			await prepare({
				text: `Work on my comments on the 3D model “${title}”. ${next.text}`.trim(),
			});
		}
	};
	const sendTo = async (to: string) => {
		if (!asking) return;
		const variantId = review?.variant ?? null;
		const sent = await sendReview(projectId, id, variantId, asking, to);
		if (!sent) return;
		setAsking(null);
		onSent();
		const { title: name } =
			[lead, maker, ...others].find((one) => one?.id === to) ?? {};
		notify({
			kind: "success",
			title: "The agent has it",
			description: name,
			...(!(isBeside && to === openThreadId) && {
				action: {
					label: "Open",
					onClick: () =>
						void navigate({
							to: "/threads/$threadId",
							params: { threadId: sent.threadId },
						}),
				},
			}),
		});
	};
	const judge = (key: string, verdict: Verdict | undefined) => {
		const { [key]: _, ...rest } = draft.clips;
		onDraft({ clips: verdict ? { ...rest, [key]: verdict } : rest });
	};
	const approveAll = () =>
		send({
			...draft,
			...(asked.length === 0 && { verdict: "good" }),
			clips: Object.fromEntries(
				asked
					.flatMap(({ name, paces }) => [
						name,
						...paces.map((pace) => paceKey(name, pace)),
					])
					.map((key) => [key, "good"]),
			),
		});

	const summary = review
		? "Waiting for your review"
		: open.length > 0
			? count(open.length, "open comment")
			: variants.length > 1
				? count(variants.length, "variant")
				: "";
	const toggle = isNarrow && (
		<button
			type="button"
			aria-expanded={isOpen}
			onClick={() => onOpenChange(!isOpen)}
			className={cn(
				"hover:bg-hover text-2sm flex h-9 shrink-0 cursor-pointer items-center gap-2 px-4 text-left transition-colors duration-100",
				focusRing,
			)}
		>
			<span className="font-medium">Details</span>
			<span className="text-soft min-w-0 truncate text-xs">{summary}</span>
			<Icon
				icon={ArrowDownIcon}
				size={14}
				className={cn(
					"text-soft ml-auto transition-transform duration-150",
					!isOpen && "rotate-180",
				)}
			/>
		</button>
	);
	if (isNarrow && !isOpen) {
		return (
			<div className="border-divider flex shrink-0 flex-col border-t">
				{toggle}
			</div>
		);
	}
	const hasHead = !isBeside || Boolean(about);
	return (
		<aside
			data-slot="model-side"
			className={cn(
				"border-divider flex shrink-0 flex-col",
				isNarrow ? "h-[44%] border-t" : "w-80 border-l",
			)}
		>
			{toggle}
			<ModelSend
				open={asking !== null}
				onOpenChange={(isOpen) => !isOpen && setAsking(null)}
				title={
					unsent === 0
						? "Send your review"
						: unsent === 1
							? "Send the comment"
							: `Send ${count(unsent, "comment")}`
				}
				projectId={projectId}
				makerId={makerId}
				openThreadId={openThreadId}
				onSend={sendTo}
			/>
			<div
				className={cn(
					"flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto",
					isNarrow ? "px-3 pt-1 pb-5" : "px-4 py-5",
				)}
			>
				{hasHead && (
					<header className="flex flex-col gap-1 px-1">
						{!isBeside && (
							<h1 className="text-lg font-medium text-pretty">{title}</h1>
						)}
						{about && (
							<p className="text-muted-foreground text-2sm text-pretty">
								{about}
							</p>
						)}
					</header>
				)}

				{review && (
					<section
						aria-label="Review"
						className="inset-ring-border flex flex-col gap-3 rounded-2xl bg-[#1c1b20] p-3.5 inset-ring"
					>
						<div className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2.5">
							<PixelIcon name="needs-you" className="mt-0.5" />
							<p className="text-2sm text-pretty">{review.ask}</p>
						</div>
						{model.sizes.length > 1 &&
							asked.some(({ paces }) => paces.some((pace) => pace.size)) && (
								<div
									role="radiogroup"
									aria-label="Size"
									className="-mx-1 flex flex-wrap gap-0.5"
								>
									{model.sizes.map(({ title }) => (
										// biome-ignore lint/a11y/useSemanticElements: it's a button that looks like a tab.
										<button
											key={title}
											type="button"
											role="radio"
											aria-checked={size?.title === title}
											onClick={() => onSize(title)}
											className={cn(
												"text-muted-foreground hover:text-foreground aria-checked:bg-secondary aria-checked:text-foreground flex h-6.5 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors duration-100",
												focusRing,
											)}
										>
											<PaceMark
												mark={markOfAll(
													asked.flatMap(({ name, paces }) =>
														paces
															.filter((pace) => pace.size === title)
															.map((pace) => draft.clips[paceKey(name, pace)]),
													),
												)}
											/>
											{title}
										</button>
									))}
								</div>
							)}
						{asked.length > 0 ? (
							<ul className="-mx-1.5 flex flex-col">
								{asked.map(({ name, title, about, isApproved, paces }) => (
									<li key={name}>
										<div
											className={cn(
												"hover:bg-hover flex items-center rounded-lg pr-0.5 pl-2 transition-colors duration-100",
												lock.length === 1 && lock[0] === name && "bg-selected",
											)}
										>
											<button
												type="button"
												title={about || `Show “${title}”`}
												onClick={() => onClip(name)}
												className="text-2sm min-w-0 flex-1 cursor-pointer truncate py-1.5 text-left"
											>
												{title}
												{isApproved && !draft.clips[name] && (
													<span className="text-soft pl-2 text-xs">
														good before
													</span>
												)}
											</button>
											<VerdictButtons
												name={title}
												value={draft.clips[name]}
												onChange={(verdict) => judge(name, verdict)}
												onWrite={() => onWrite(name)}
											/>
										</div>
										{pacesIn(paces, size?.title ?? null).map((pace) => {
											const key = paceKey(name, pace);
											return (
												<div
													key={key}
													className={cn(
														"hover:bg-hover ml-3 flex items-center rounded-lg pr-0.5 pl-2 transition-colors duration-100",
														lock.length === 1 &&
															lock[0] === name &&
															shownPace === pace.title &&
															"bg-selected",
													)}
												>
													<button
														type="button"
														title={`Show “${title}” at ${pace.speed} studs a second`}
														onClick={() => onClip(name, pace.title)}
														className="text-muted-foreground flex min-w-0 flex-1 cursor-pointer gap-2 py-1.5 text-left text-xs"
													>
														<span className="min-w-0 truncate">
															{pace.title}
														</span>
														<span className="text-soft shrink-0 pr-2 tabular-nums">
															{pace.speed}
														</span>
													</button>
													<VerdictButtons
														name={`${title}, ${pace.title}`}
														value={draft.clips[key]}
														onChange={(verdict) => judge(key, verdict)}
														onWrite={() => onWrite(name, pace.title)}
													/>
												</div>
											);
										})}
									</li>
								))}
							</ul>
						) : (
							<div className="flex items-center justify-between pl-0.5">
								<span className="text-muted-foreground text-xs">The model</span>
								<VerdictButtons
									name={title}
									value={draft.verdict}
									onChange={(verdict) => onDraft({ verdict })}
								/>
							</div>
						)}
						<Textarea
							aria-label="Anything else"
							placeholder="Anything else? You can leave this empty."
							value={draft.text}
							maxLength={10_000}
							onChange={({ target }) => onDraft({ text: target.value })}
							className="min-h-14"
						/>
						<div className="flex items-center gap-2">
							<span className="text-soft min-w-0 flex-1 truncate text-xs tabular-nums">
								{unsent > 0
									? `With ${count(unsent, "comment")}`
									: marked > 0 &&
										marked < asked.length &&
										`${marked} of ${asked.length} marked`}
							</span>
							{isEmpty ? (
								<Button onClick={() => void approveAll()}>
									{asked.length > 1 ? "All good" : "Looks good"}
								</Button>
							) : (
								<Button onClick={() => void send(draft)}>Send</Button>
							)}
						</div>
					</section>
				)}

				{variants.length > 1 && (
					<Section title="Variants" number={variants.length}>
						<ul className="flex flex-col gap-1">
							{variants.map((one) => {
								const isShown = one.id === variant.id;
								const isChosen = one.id === chosen;
								return (
									<li key={one.id} className="group/variant relative">
										<button
											type="button"
											aria-pressed={isShown}
											onClick={() => onVariant(one.id)}
											className={cn(
												"hover:bg-hover aria-pressed:bg-selected flex w-full cursor-pointer flex-col gap-0.5 rounded-xl px-3 py-2.5 pr-20 text-left transition-colors duration-100",
												focusRing,
											)}
										>
											<span className="text-2sm font-medium">{one.title}</span>
											{one.about && (
												<span className="text-muted-foreground text-xs text-pretty">
													{one.about}
												</span>
											)}
										</button>
										<Button
											variant={isChosen ? "ghost" : "secondary"}
											size="sm"
											title={isChosen ? "Take the decision back" : undefined}
											onClick={() =>
												void attempt(
													api.model.choose.mutate({
														id: projectId,
														model: id,
														variant: isChosen ? null : one.id,
													}),
												)
											}
											className={cn(
												"absolute top-2 right-2",
												isChosen
													? "text-success"
													: "opacity-0 group-focus-within/variant:opacity-100 group-hover/variant:opacity-100",
											)}
										>
											{isChosen ? (
												<>
													<Icon icon={CheckIcon} size={13} />
													Chosen
												</>
											) : (
												"Choose"
											)}
										</Button>
									</li>
								);
							})}
						</ul>
					</Section>
				)}

				{(open.length > 0 || done.length > 0) && (
					<Section title="Comments" number={open.length}>
						<ul className="flex flex-col gap-1">
							{[...open, ...done].map((comment) => {
								const clip = variants
									.find((one) => one.id === comment.variant)
									?.clips.find(({ name }) => name === comment.clip);
								const number = inView.indexOf(comment) + 1;
								return (
									<li
										key={comment.id}
										className={cn(
											"group/comment hover:bg-hover relative rounded-xl transition-colors duration-100",
											shownComment === comment.id && "bg-selected",
											comment.isDone && "opacity-55",
										)}
									>
										<button
											type="button"
											onClick={() => onComment(comment)}
											className={cn(
												"flex w-full cursor-pointer flex-col gap-1 rounded-xl px-3 py-2.5 text-left",
												focusRing,
											)}
										>
											<span className="text-soft flex items-center gap-1.5 text-xs tabular-nums">
												{number > 0 && comment.point && (
													<span className="bg-foreground/14 text-foreground text-2xs grid size-4.5 place-items-center rounded-full">
														{number}
													</span>
												)}
												<span className="min-w-0 truncate">
													{[
														clip &&
															`${clip.title}, frame ${Math.round(comment.frame ?? 0)}`,
														comment.size,
														comment.pace?.title,
														comment.bone ?? comment.part,
													]
														.filter(Boolean)
														.join(" · ") || "The model"}
												</span>
											</span>
											{comment.text && (
												<span className="text-2sm [overflow-wrap:anywhere] whitespace-pre-wrap">
													{comment.text}
												</span>
											)}
											{comment.note && (
												<span className="text-success/90 flex gap-1.5 text-xs text-pretty">
													<Icon
														icon={CheckIcon}
														size={13}
														className="mt-px shrink-0"
													/>
													{comment.note}
												</span>
											)}
										</button>
										{comment.picture && !comment.isDone && (
											<ImageView
												src={urls.picture(comment.id)}
												name="the picture"
												className="mx-3 mb-3 max-h-28 w-auto"
											/>
										)}
										<span className="absolute top-1.5 right-1.5 flex opacity-0 transition-opacity duration-100 group-focus-within/comment:opacity-100 group-hover/comment:opacity-100">
											<Button
												variant="ghost"
												size="icon-sm"
												title={
													comment.isDone ? "Open it again" : "Mark as done"
												}
												aria-label={
													comment.isDone ? "Open it again" : "Mark as done"
												}
												onClick={() =>
													void attempt(
														api.model.changeComment.mutate({
															id: projectId,
															model: id,
															commentId: comment.id,
															isDone: !comment.isDone,
														}),
													)
												}
											>
												<Icon icon={CheckIcon} size={14} />
											</Button>
											<Button
												variant="ghost"
												size="icon-sm"
												title="Delete"
												aria-label="Delete the comment"
												onClick={() =>
													void attempt(
														api.model.removeComment.mutate({
															id: projectId,
															model: id,
															commentId: comment.id,
														}),
													)
												}
											>
												<Icon icon={DeleteIcon} size={14} />
											</Button>
										</span>
									</li>
								);
							})}
						</ul>
						{!review && unsent > 0 && (
							<Button
								className="self-start"
								onClick={() => void send({ clips: {}, text: "" })}
							>
								Send {count(unsent, "comment")}
							</Button>
						)}
					</Section>
				)}

				<Section title="About">
					<dl className="text-2sm flex flex-col gap-1.5 px-1">
						{[
							["Kind", kindNames[kind]],
							facts.size && [
								"Size",
								`${facts.size.map((one) => (one * (size?.scale ?? 1)).toFixed(1)).join(" × ")} studs`,
							],
							["Triangles", facts.triangles.toLocaleString(locale())],
							["Parts", facts.parts.toLocaleString(locale())],
							facts.bones > 0 && ["Bones", String(facts.bones)],
							["Materials", String(facts.materials)],
						]
							.filter((one): one is string[] => Array.isArray(one))
							.map(([label, value]) => (
								<div key={label} className="flex justify-between gap-4">
									<dt className="text-soft">{label}</dt>
									<dd className="text-right tabular-nums select-text">
										{value}
									</dd>
								</div>
							))}
					</dl>
					{problems.length > 0 && (
						<details className="text-xs">
							<summary className="text-warning cursor-pointer px-1 py-1">
								{count(problems.length, "thing")} Roblox can’t take yet
							</summary>
							<ul className="text-muted-foreground flex flex-col gap-2 px-1 pt-1.5 select-text">
								{problems.map((problem) => (
									<li key={problem} className="text-pretty">
										{problem}
									</li>
								))}
							</ul>
						</details>
					)}
				</Section>
			</div>
		</aside>
	);
}
