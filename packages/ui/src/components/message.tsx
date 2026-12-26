import type { ComposerImage } from "@kubyx-studio/ui/components/composer-context";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	Markdown,
	type TagCard,
	TagCardContext,
} from "@kubyx-studio/ui/components/markdown";
import { QueuedIcon, ReplyIcon, SteerIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const picture =
	"relative overflow-hidden rounded-[11px] after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14 *:size-full *:object-cover";

/** What you sent. A flat bubble on the right. One image sits beside the text; more go above it. */
function UserMessage({
	images = [],
	steered = false,
	unread = false,
	quote,
	onQuoteClick,
	context,
	time,
	actions,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"div">, "children"> & {
	/** Markdown. */
	children: string;
	images?: ComposerImage[];
	/** It redirected the agent while it was working. */
	steered?: boolean;
	/** The agent hasn't got to it yet. */
	unread?: boolean;
	/** The part of the agent's message that this answers. */
	quote?: string;
	onQuoteClick?: () => void;
	/** Something else that goes with it, such as a playtest. */
	context?: React.ReactNode;
	/** When it was sent. Shows below, with the actions, while you point at the message. */
	time?: string;
	/** MessageActions. They always show while it's unread. */
	actions?: React.ReactNode;
}) {
	const hasFooter = Boolean(time || actions);
	return (
		<div
			data-slot="user-message"
			className={cn(
				"group/message mt-[18px] flex w-full flex-col items-end first:mt-0",
				className,
			)}
			{...props}
		>
			<div className="flex max-w-full items-center justify-end gap-2.5 self-end">
				{(steered || unread) && (
					<span className="text-soft flex shrink-0 items-center gap-[5px] text-xs">
						<Icon icon={unread ? QueuedIcon : SteerIcon} size={12} />
						{unread ? "Not read yet" : "Steered"}
					</span>
				)}
				<div
					className={cn(
						"bg-muted max-w-[max(500px,64%)] min-w-0 rounded-[18px] text-sm transition-opacity duration-200",
						unread && "opacity-65",
						quote && "max-w-[max(500px,84%)]",
						images.length === 0 && "px-3.5 py-2",
						images.length === 1 &&
							"grid grid-cols-[148px_1fr] items-center gap-3.5 p-2 pr-4",
						images.length > 1 && "flex flex-col gap-2 p-2",
					)}
				>
					{quote && (
						<button
							type="button"
							disabled={!onQuoteClick}
							onClick={onQuoteClick}
							title={onQuoteClick && "Go to that message"}
							className={cn(
								"text-muted-foreground enabled:hover:text-foreground text-2sm col-span-full flex min-w-0 items-start gap-2 rounded-lg pb-1.5 text-left transition-colors duration-100 enabled:cursor-pointer",
								images.length > 0 && "px-1.5 pt-1",
								focusRing,
							)}
						>
							<Icon icon={ReplyIcon} size={13} className="mt-[3px] shrink-0" />
							<span className="line-clamp-2 min-w-0">{quote}</span>
						</button>
					)}
					{context && (
						<div
							className={cn(
								"col-span-full flex",
								children && "pb-1.5",
								images.length > 0 && "px-1 pt-0.5",
							)}
						>
							{context}
						</div>
					)}
					{images.length > 0 && (
						<div className="flex flex-wrap gap-2">
							{images.map((image) => (
								<div
									key={image.id}
									className={cn(
										picture,
										images.length === 1 ? "h-24.5 w-full" : "h-21 w-32",
									)}
								>
									<img src={image.url} alt={image.name} />
									{images.length > 1 && (
										<span className="text-2xs absolute inset-x-0 bottom-0 h-auto! truncate bg-linear-to-t from-black/85 to-transparent px-2 pt-4 pb-1 text-white">
											{image.name}
										</span>
									)}
								</div>
							))}
						</div>
					)}
					{children && (
						<Markdown
							className={cn(
								"min-w-0 text-pretty",
								images.length > 1 && "px-1.5 pb-0.5",
							)}
						>
							{children}
						</Markdown>
					)}
				</div>
			</div>
			{hasFooter && (
				<div
					className={cn(
						"text-soft -mb-3.5 flex h-7 items-center gap-0.5 pr-1 text-xs tabular-nums transition-opacity duration-150",
						!unread &&
							"opacity-0 group-focus-within/message:opacity-100 group-hover/message:opacity-100",
					)}
				>
					{time && <span className="pr-1.5">{time}</span>}
					{actions}
				</div>
			)}
		</div>
	);
}

/** What the agent says. No bubble, and it stops before the right edge, so both sides stay easy to tell apart. */
function AgentMessage({
	streaming = false,
	card = null,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"div">, "children"> & {
	/** Markdown. */
	children: string;
	/** Text is still arriving, so new words fade in. */
	streaming?: boolean;
	/** Shows a tag on a line of its own as something larger. */
	card?: TagCard | null;
}) {
	return (
		<div
			data-slot="agent-message"
			className={cn(
				"text-prose mt-4 mb-3.5 max-w-[84%] text-sm/[1.57] text-pretty first:mt-0 in-data-[slot=side-panel]:max-w-full",
				className,
			)}
			{...props}
		>
			<TagCardContext value={card}>
				<Markdown streaming={streaming}>{children}</Markdown>
			</TagCardContext>
		</div>
	);
}

/** Something that happened to the Thread itself, such as the user stopping it. */
function MessageNote({
	icon,
	title,
	detail,
	tone = "quiet",
}: {
	icon: IconShape;
	title: string;
	/** What to do about it, or what went wrong. */
	detail?: string;
	tone?: "quiet" | "problem";
}) {
	return (
		<div
			data-slot="message-note"
			className="text-2sm my-2.5 flex max-w-[84%] items-start gap-2.5 in-data-[slot=side-panel]:max-w-full"
		>
			<Icon
				icon={icon}
				size={15}
				className={cn(
					"mt-px shrink-0",
					tone === "problem" ? "text-destructive" : "text-soft",
				)}
			/>
			<p className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-line">
				<span className={tone === "problem" ? "font-medium" : "text-soft"}>
					{title}
				</span>
				{detail && (
					<span className="text-muted-foreground block">{detail}</span>
				)}
			</p>
		</div>
	);
}

export { AgentMessage, MessageNote, UserMessage };
