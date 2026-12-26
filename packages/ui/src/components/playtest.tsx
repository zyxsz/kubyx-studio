import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import {
	CheckIcon,
	CommentIcon,
	EnterIcon,
	PictureIcon,
	PlaytestIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** Seconds as "0:42", "12:05" or "1:02:05". */
export function formatClock(seconds: number) {
	const value = Math.max(0, Math.floor(seconds));
	const two = (part: number) => String(part).padStart(2, "0");
	const minutes = Math.floor(value / 60);
	return minutes < 60
		? `${minutes}:${two(value % 60)}`
		: `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(value % 60)}`;
}

function BarButton({
	icon,
	label,
	keys,
	onClick,
}: {
	icon: IconShape;
	label: string;
	keys: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			title={`${label} (${keys})`}
			onPointerDown={(event) => event.stopPropagation()}
			onClick={onClick}
			className="flex h-6 cursor-pointer items-center gap-1 rounded-full px-1.5 text-white/75 transition-colors duration-100 hover:bg-white/15 hover:text-white"
		>
			<Icon icon={icon} size={13} />
			<span className="text-2xs font-medium">{keys}</span>
		</button>
	);
}

/** Lies over the game while it's played. Almost not there, until the mouse is over it. */
function PlaytestBar({
	seconds,
	comments,
	onMove,
	onComment,
	onPicture,
}: {
	seconds: number;
	comments: number;
	/** The user began to drag it. */
	onMove: () => void;
	onComment: () => void;
	onPicture: () => void;
}) {
	const before = React.useRef(comments);
	const [isSaved, setIsSaved] = React.useState(false);
	React.useEffect(() => {
		if (comments <= before.current) {
			before.current = comments;
			return;
		}
		before.current = comments;
		setIsSaved(true);
		const timer = setTimeout(() => setIsSaved(false), 1600);
		return () => clearTimeout(timer);
	}, [comments]);
	return (
		<div
			data-slot="playtest-bar"
			onPointerDown={(event) => event.button === 0 && onMove()}
			className={cn(
				"flex h-8 w-fit cursor-grab items-center gap-1.5 rounded-full bg-[#151418]/45 pr-1.5 pl-3 text-xs text-white tabular-nums opacity-45 transition-[opacity,background-color] duration-200 select-none hover:bg-[#151418]/85 hover:opacity-100 active:cursor-grabbing",
				isSaved && "bg-[#151418]/80 opacity-95",
			)}
		>
			{isSaved ? (
				<Icon icon={CheckIcon} size={13} className="text-success" />
			) : (
				<span className="bg-destructive size-1.5 rounded-full" />
			)}
			<span className="min-w-8">
				{isSaved ? "Saved" : formatClock(seconds)}
			</span>
			<BarButton
				icon={CommentIcon}
				label="Write a comment"
				keys="F2"
				onClick={onComment}
			/>
			<BarButton
				icon={PictureIcon}
				label="Comment on a part of the screen"
				keys="F3"
				onClick={onPicture}
			/>
		</div>
	);
}

/** Where a comment is written, over the game. Enter saves it, and the game goes on. */
function PlaytestNote({
	placeholder = "What did you notice?",
	problem,
	canBeEmpty = false,
	onSave,
	onCancel,
	className,
	...props
}: Omit<React.ComponentProps<"form">, "onSubmit"> & {
	placeholder?: string;
	problem?: string;
	/** A picture can be enough. */
	canBeEmpty?: boolean;
	onSave: (text: string) => Promise<void>;
	onCancel: () => void;
}) {
	const [text, setText] = React.useState("");
	const [isSaving, setIsSaving] = React.useState(false);
	const field = React.useRef<HTMLTextAreaElement>(null);
	React.useEffect(() => {
		// The window itself gets the keyboard a moment later.
		const focus = () => field.current?.focus();
		focus();
		window.addEventListener("focus", focus);
		return () => window.removeEventListener("focus", focus);
	}, []);
	const save = async () => {
		if (isSaving) return;
		setIsSaving(true);
		await onSave(text.trim());
		setIsSaving(false);
	};
	return (
		<form
			data-slot="playtest-note"
			className={cn(
				"flex flex-col rounded-2xl bg-[#1b1a1f]/92 p-3 text-white inset-ring inset-ring-white/12",
				className,
			)}
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
			{...props}
		>
			<textarea
				ref={field}
				value={text}
				aria-label="Comment"
				placeholder={placeholder}
				maxLength={10_000}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.stopPropagation();
						onCancel();
					} else if (event.key === "Enter" && !event.shiftKey) {
						event.preventDefault();
						void save();
					}
				}}
				className="min-h-0 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-white/45"
			/>
			<div className="flex items-center gap-1.5 pt-2 text-xs text-white/60">
				{problem ? (
					<span className="text-destructive">{problem}</span>
				) : (
					<>
						<Kbd>
							<Icon icon={EnterIcon} size={11} />
						</Kbd>
						{canBeEmpty && !text ? "save only the picture" : "save"}
						<Kbd className="ml-2">Esc</Kbd>
						cancel
					</>
				)}
			</div>
		</form>
	);
}

/** One playtest in a list. */
function PlaytestItem({
	title,
	facts,
	isPlaying = false,
	onOpen,
	children,
}: {
	title: string;
	facts: React.ReactNode[];
	/** It's running right now. */
	isPlaying?: boolean;
	onOpen: () => void;
	/** Buttons. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="playtest-item"
			className="hover:bg-hover relative flex items-center gap-3.5 py-3 pr-2.5 pl-4 transition-colors duration-100 first:rounded-t-2xl last:rounded-b-2xl"
		>
			<Icon icon={PlaytestIcon} size={17} className="text-soft shrink-0" />
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-center gap-2 text-sm">
					<button
						type="button"
						onClick={onOpen}
						className={cn(
							"min-w-0 cursor-pointer truncate rounded-[5px] font-medium after:absolute after:inset-0",
							focusRing,
						)}
					>
						{title}
					</button>
					{isPlaying && (
						<span className="text-2xs flex shrink-0 items-center gap-1.5 rounded-full bg-white/8 px-2 py-0.5">
							<span className="bg-destructive size-1.5 rounded-full" />
							Playing
						</span>
					)}
				</p>
				<p className="text-soft truncate pt-0.5 text-xs tabular-nums">
					{facts.filter(Boolean).join(" · ")}
				</p>
			</div>
			<div className="relative z-1 flex shrink-0 items-center gap-1">
				{children}
			</div>
		</div>
	);
}

export { PlaytestBar, PlaytestItem, PlaytestNote };
