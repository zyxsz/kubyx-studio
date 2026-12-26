import { AnimatedValue } from "@kubyx-studio/ui/components/animated-value";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	ComposerContext,
	type ComposerImage,
	type SubmitMode,
	useComposer,
} from "@kubyx-studio/ui/components/composer-context";
import { ComposerInput } from "@kubyx-studio/ui/components/composer-input";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import {
	type ComposerOption,
	nameImage,
} from "@kubyx-studio/ui/lib/composer-options";
import {
	AddIcon,
	CloseIcon,
	DeleteIcon,
	EditIcon,
	EnterIcon,
	QueuedIcon,
	ReplyIcon,
	SendIcon,
	ShortenIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring, swift } from "@kubyx-studio/ui/lib/motion";
import { formatTokens } from "@kubyx-studio/ui/lib/tokens";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

/**
 * The message box. Enter sends, or steers a working agent. Ctrl+Enter queues instead.
 * Without `onImagesChange`, images can't be attached.
 */
function Composer({
	value,
	onValueChange,
	suggestion,
	images = [],
	onImagesChange,
	maxImages = Number.POSITIVE_INFINITY,
	onTooManyImages,
	commands = [],
	skills = [],
	things = [],
	isLoadingSkills = false,
	onMenuOpen,
	onSubmit,
	working = false,
	hasContext = false,
	className,
	...props
}: Omit<React.ComponentProps<"form">, "onSubmit"> & {
	/** The message, as Markdown. */
	value: string;
	onValueChange: (value: string) => void;
	/** What the user may want to say. It stands in the empty box, and Tab writes it. */
	suggestion?: string;
	images?: ComposerImage[];
	onImagesChange?: (images: ComposerImage[]) => void;
	maxImages?: number;
	/** Some images were left out. */
	onTooManyImages?: () => void;
	/** What / offers. */
	commands?: ComposerOption[];
	/** What $ offers. They're in the / menu too. */
	skills?: ComposerOption[];
	/** What ! offers: things from the app that can go with the message, such as playtests. */
	things?: ComposerOption[];
	isLoadingSkills?: boolean;
	/** Someone started typing / or $. */
	onMenuOpen?: () => void;
	onSubmit: (text: string, mode: SubmitMode) => void;
	/** The agent is working right now. */
	working?: boolean;
	/** Something else goes with the message, so it needs no text. */
	hasContext?: boolean;
}) {
	// Every image this message has had, so an undo can bring one back.
	const known = React.useRef(new Map<string, ComposerImage>());
	for (const image of images) known.current.set(image.id, image);
	const canSubmit = value.trim().length > 0 || images.length > 0 || hasContext;
	const submit = (later = false) => {
		if (!canSubmit) return;
		onSubmit(value.trim(), !working ? "send" : later ? "queue" : "steer");
	};
	return (
		<ComposerContext
			value={{
				value,
				setValue: onValueChange,
				suggestion: canSubmit ? undefined : suggestion,
				working,
				canSubmit,
				submit,
				images,
				canAttach: onImagesChange !== undefined,
				addImages: (files) => {
					const next = [...images];
					const room = Math.max(0, maxImages - images.length);
					for (const file of files.slice(0, room)) {
						next.push({
							id: crypto.randomUUID(),
							name: nameImage(
								file.name,
								next.map(({ name }) => name),
							),
							url: URL.createObjectURL(file),
						});
					}
					onImagesChange?.(next);
					if (files.length > room) onTooManyImages?.();
				},
				removeImage: (id) =>
					onImagesChange?.(images.filter((image) => image.id !== id)),
				followMentions: (gone, mentioned) => {
					const isAttached = (id: string) =>
						images.some((image) => image.id === id);
					const back = mentioned.flatMap((id) =>
						isAttached(id) ? [] : (known.current.get(id) ?? []),
					);
					if (back.length === 0 && !gone.some(isAttached)) return;
					onImagesChange?.([
						...images.filter(({ id }) => !gone.includes(id)),
						...back,
					]);
				},
				commands,
				things,
				skills: isLoadingSkills ? undefined : skills,
				onMenuOpen: () => onMenuOpen?.(),
			}}
		>
			<form
				data-slot="composer"
				className={cn("glass flex flex-col rounded-3xl p-2.5", className)}
				onSubmit={(event) => {
					event.preventDefault();
					submit();
				}}
				{...props}
			/>
		</ComposerContext>
	);
}

/** Makes room above the text while it has something in it, and gives it back smoothly. */
function ComposerShelf({
	filled,
	className,
	children,
	...props
}: React.ComponentProps<typeof motion.div> & { filled: boolean }) {
	return (
		<AnimatePresence initial={false}>
			{filled && (
				<motion.div
					initial={{ height: 0, opacity: 0 }}
					animate={{ height: "auto", opacity: 1 }}
					exit={{ height: 0, opacity: 0 }}
					transition={spring}
					className={cn("shrink-0 overflow-hidden", className)}
					{...props}
				>
					{children}
				</motion.div>
			)}
		</AnimatePresence>
	);
}

/** The attached images. They pop in and out, and the message box resizes with them. */
function ComposerImages({ className }: { className?: string }) {
	const { images, removeImage } = useComposer();
	return (
		<ComposerShelf
			filled={images.length > 0}
			data-slot="composer-images"
			className={className}
		>
			<div className="flex max-h-37 flex-wrap gap-2 overflow-y-auto p-1">
				<AnimatePresence initial={false} mode="popLayout">
					{images.map((image) => (
						<motion.div
							key={image.id}
							layout
							initial={{ opacity: 0, scale: 0.8 }}
							animate={{ opacity: 1, scale: 1 }}
							exit={{ opacity: 0, scale: 0.8 }}
							transition={spring}
							title={image.name}
							className="relative size-15 rounded-xl after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/16"
						>
							<img
								src={image.url}
								alt={image.name}
								className="size-full rounded-[inherit] bg-black/30 object-cover"
							/>
							{images.length > 1 && (
								// The text calls it by this name.
								<span className="text-2xs absolute inset-x-0 bottom-0 truncate rounded-b-[inherit] bg-linear-to-t from-black/85 to-transparent px-0.5 pt-3 pb-0.5 text-center text-white">
									{image.name}
								</span>
							)}
							<button
								type="button"
								aria-label={`Remove ${image.name}`}
								onClick={() => removeImage(image.id)}
								className="hover:bg-destructive-solid focus-visible:outline-ring absolute top-1 right-1 z-1 grid size-5 cursor-pointer place-items-center rounded-full bg-[#131216]/85 text-white transition-colors focus-visible:outline-2"
							>
								<Icon icon={CloseIcon} size={11} strokeWidth={2.2} />
							</button>
						</motion.div>
					))}
				</AnimatePresence>
			</div>
		</ComposerShelf>
	);
}

/** Picks images from the computer. They can also be pasted or dropped into the text. */
function ComposerAttach(props: React.ComponentProps<typeof Button>) {
	const { addImages, canAttach } = useComposer();
	const input = React.useRef<HTMLInputElement>(null);
	return (
		<>
			<input
				ref={input}
				type="file"
				accept="image/*"
				multiple
				hidden
				onChange={(event) => {
					addImages([...(event.target.files ?? [])]);
					event.target.value = "";
				}}
			/>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Attach an image"
				disabled={!canAttach}
				onClick={() => input.current?.click()}
				{...props}
			>
				<Icon icon={AddIcon} />
			</Button>
		</>
	);
}

/** What the message is about, above the text. Chips can come and go; it takes no room without any. */
function ComposerContextBar({
	className,
	children,
}: {
	className?: string;
	children?: React.ReactNode;
}) {
	return (
		<ComposerShelf
			filled={React.Children.toArray(children).length > 0}
			data-slot="composer-context"
			className={className}
		>
			<div className="flex flex-wrap gap-1.5">{children}</div>
		</ComposerShelf>
	);
}

function ComposerChip({
	media,
	detail,
	onRemove,
	className,
	children,
	...props
}: React.ComponentProps<"span"> & {
	media?: React.ReactNode;
	detail?: React.ReactNode;
	onRemove?: () => void;
}) {
	return (
		<span
			data-slot="composer-chip"
			className={cn(
				"text-2sm flex h-8 min-w-0 items-center gap-2 rounded-xl bg-black/30 px-[5px] inset-ring inset-ring-white/9",
				className,
			)}
			{...props}
		>
			{media}
			<span className="truncate font-medium first:pl-1.5">{children}</span>
			{detail && (
				<span className="text-muted-foreground truncate text-xs">{detail}</span>
			)}
			{onRemove && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Remove from the message"
					onClick={onRemove}
					className="size-[22px] rounded-lg"
				>
					<Icon icon={CloseIcon} size={12} />
				</Button>
			)}
		</span>
	);
}

/** The message answers this one. */
function ComposerReply({
	onRemove,
	children,
}: {
	onRemove: () => void;
	/** What it says. */
	children: string;
}) {
	return (
		<ComposerChip
			media={
				<Icon
					icon={ReplyIcon}
					size={14}
					className="text-soft ml-1.5 shrink-0"
				/>
			}
			detail={children}
			onRemove={onRemove}
			className="max-w-full"
		>
			Replying to
		</ComposerChip>
	);
}

/**
 * The conversation is long and was left alone for a while, so older messages are summarized before the next one. Clicking
 * keeps them.
 */
function ComposerCompact({
	tokens,
	on,
	onChange,
}: {
	tokens: number;
	on: boolean;
	onChange: (on: boolean) => void;
}) {
	const size = formatTokens(tokens);
	return (
		<Tooltip>
			<TooltipTrigger
				closeOnClick={false}
				delay={60}
				render={
					<Button
						variant="ghost"
						data-slot="composer-compact"
						aria-pressed={on}
						onClick={() => onChange(!on)}
						className={cn("mr-1.5 gap-1.5", on && "text-foreground")}
					/>
				}
			>
				<Icon
					icon={ShortenIcon}
					size={14}
					className={cn(!on && "opacity-50")}
				/>
				<AnimatedValue id={String(on)}>
					{on ? "Compact" : "Full history"}
				</AnimatedValue>
				<span className="text-soft tabular-nums">{size}</span>
			</TooltipTrigger>
			<TooltipContent className="max-w-72">
				{on
					? `Your next message compacts ${size} tokens first. Click to keep the full history.`
					: `Your next message sends all ${size} tokens again, which uses more of your plan. Click to compact them first.`}
			</TooltipContent>
		</Tooltip>
	);
}

function ComposerToolbar({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="composer-toolbar"
			className={cn("flex items-center gap-0.5", className)}
			{...props}
		/>
	);
}

const hintStyle =
	"mr-2.5 ml-auto flex items-center gap-1 text-xs text-[#b5b2bd] @max-[600px]:invisible @max-[600px]:w-0 @max-[600px]:overflow-hidden";

/** Reminds you what Enter does while the agent works, or that Tab takes the suggestion. Hidden when there's no room. */
function ComposerHint({ className, ...props }: React.ComponentProps<"span">) {
	const { working, suggestion } = useComposer();
	if (!working && suggestion) {
		return (
			<span
				data-slot="composer-hint"
				className={cn(hintStyle, className)}
				{...props}
			>
				<Kbd>Tab</Kbd>
				write this
			</span>
		);
	}
	if (!working) return <span className="ml-auto" />;
	return (
		<span
			data-slot="composer-hint"
			className={cn(hintStyle, className)}
			{...props}
		>
			<Kbd>
				<Icon icon={EnterIcon} size={11} />
			</Kbd>
			<span className="mr-2">steer</span>
			<Kbd>Ctrl</Kbd>
			<Kbd>
				<Icon icon={EnterIcon} size={11} />
			</Kbd>
			queue
		</span>
	);
}

function ComposerStop(props: React.ComponentProps<typeof Button>) {
	return (
		<Button
			variant="ghost"
			size="icon-lg"
			aria-label="Stop the agent"
			className="mr-1.5 bg-black/34 inset-ring inset-ring-white/10 not-data-disabled:hover:bg-black/55"
			{...props}
		>
			<span className="bg-foreground size-2.5 rounded-[3px]" />
		</Button>
	);
}

function ComposerSend(props: React.ComponentProps<typeof Button>) {
	const { canSubmit, working } = useComposer();
	return (
		<Button
			type="submit"
			size="icon-lg"
			disabled={!canSubmit}
			aria-label={working ? "Steer the agent" : "Send"}
			className="data-disabled:bg-foreground/14 not-data-disabled:active:from-primary-pressed not-data-disabled:active:to-primary-pressed bg-linear-to-b from-[#fbfaff] to-[#d5d1e0] shadow-[inset_0_1px_0_#fff,0_1px_2px_rgb(0_0_0/40%),0_6px_12px_-4px_rgb(0_0_0/45%)] not-data-disabled:hover:from-white not-data-disabled:hover:to-white data-disabled:bg-none data-disabled:text-[#c6c3ce] data-disabled:shadow-none"
			{...props}
		>
			<Icon icon={SendIcon} size={18} strokeWidth={2} />
		</Button>
	);
}

/** A message that waits until the agent finishes. It tucks in behind the message box. */
function QueuedMessage({
	onSendNow,
	onEdit,
	onRemove,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"div">, "children"> & {
	/** Markdown. */
	children: string;
	onSendNow: () => void;
	onEdit: () => void;
	onRemove: () => void;
}) {
	return (
		<div
			data-slot="queued-message"
			className={cn(
				"glass-tab text-2sm mx-2 -mb-3.5 flex h-13 items-center gap-2 rounded-t-[17px] pr-2 pb-3.5 pl-3.5",
				className,
			)}
			{...props}
		>
			<Icon icon={QueuedIcon} size={14} className="text-muted-foreground" />
			<span className="text-foreground/90 min-w-0 flex-1 truncate">
				<Markdown inline>{children}</Markdown>
			</span>
			<Button
				variant="ghost"
				size="sm"
				onClick={onSendNow}
				className="text-foreground text-2sm"
			>
				Send now
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Edit the queued message"
				onClick={onEdit}
			>
				<Icon icon={EditIcon} size={14} />
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Remove the queued message"
				onClick={onRemove}
			>
				<Icon icon={DeleteIcon} size={14} />
			</Button>
		</div>
	);
}

/** Holds the message box. What's above it slides out from behind it: notices, an approval, a Queued Message. */
function ComposerDock({
	above,
	className,
	children,
	...props
}: React.ComponentProps<"div"> & {
	/** From top to bottom. Give each one a key when there's more than one. */
	above?: React.ReactNode;
}) {
	return (
		<div data-slot="composer-dock" className={className} {...props}>
			<AnimatePresence initial={false} mode="popLayout">
				{React.Children.toArray(above).map((item) => (
					<motion.div
						key={React.isValidElement(item) ? item.key : String(item)}
						initial={{ y: 38, opacity: 0 }}
						animate={{ y: 0, opacity: 1 }}
						exit={{ y: 38, opacity: 0 }}
						transition={swift}
					>
						{item}
					</motion.div>
				))}
			</AnimatePresence>
			{/* Stays in front of what slides out from behind it. Its menus also cover what is above it. */}
			<div className="relative z-2">{children}</div>
		</div>
	);
}

export {
	Composer,
	ComposerAttach,
	ComposerChip,
	ComposerCompact,
	ComposerContextBar,
	ComposerDock,
	ComposerHint,
	type ComposerImage,
	ComposerImages,
	ComposerInput,
	ComposerReply,
	ComposerSend,
	ComposerStop,
	ComposerToolbar,
	QueuedMessage,
	type SubmitMode,
};
