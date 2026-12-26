import { useConversationMotion } from "@kubyx-studio/ui/components/conversation";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { Shine } from "@kubyx-studio/ui/components/shine";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { glide } from "@kubyx-studio/ui/lib/conversation-motion";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	AlertIcon,
	ArrowRightIcon,
	ThinkingIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** `waiting` is for Studio or subagents. `needs-you` is for an answer from the user. */
type StepStatus = "running" | "waiting" | "needs-you" | "done" | "failed";

const pixelIcons = {
	running: "working",
	waiting: "waiting",
	"needs-you": "needs-you",
	done: "stopped",
	failed: "stopped",
} as const;

/** The things an agent did, one under another. There's no card: the steps sit directly on the page. */
function StepList({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="step-list"
			className={cn(
				"mt-0.5 mb-1 flex max-w-[84%] flex-col in-data-[slot=side-panel]:max-w-full [[data-slot=user-message]+&]:mt-3.5",
				className,
			)}
			{...props}
		/>
	);
}

/** How long a step that opened by itself stays open once it's over, so there's time to see how it ended. */
const LINGER = 1400;

/** When "Editing" becomes "Edited", what follows glides the few pixels instead of snapping. */
function useGlideAfterVerb(status: StepStatus) {
	const target = React.useRef<HTMLSpanElement>(null);
	const aside = React.useRef<HTMLSpanElement>(null);
	const lefts = React.useRef<number[]>([]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only the verb changing should trigger this.
	React.useLayoutEffect(() => {
		const elements = [target.current, aside.current];
		const next = elements.map((element) => element?.offsetLeft ?? 0);
		elements.forEach((element, index) => {
			const before = lefts.current[index];
			if (element && before !== undefined) {
				glide(element, { x: before - (next[index] ?? 0) });
			}
		});
		lefts.current = next;
	}, [status]);
	return { target, aside };
}

/**
 * One thing an agent did. Every kind of tool call uses this same row, with a fixed height and its own place for the
 * icon, name, time and arrow, so the conversation never shifts.
 */
function Step({
	icon,
	status,
	verb,
	children,
	aside,
	seconds,
	startedAt,
	body,
	defaultOpen = false,
	open: controlledOpen,
	onOpenChange,
	onSelect,
	onContextMenu,
	className,
}: {
	icon: IconShape;
	status: StepStatus;
	/** What it says while running, and once it's over: ["Editing", "Edited"]. */
	verb: [running: string, done: string];
	/** What it's working on. */
	children?: React.ReactNode;
	/** A small result beside the name, such as a DiffStat or a StepThumbnail. */
	aside?: React.ReactNode;
	/** How long it took. */
	seconds?: number;
	/** When it began, in milliseconds. Shows a live time while running. */
	startedAt?: number;
	/** What the step changed. Without it, the step can't be opened. */
	body?: React.ReactNode;
	defaultOpen?: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** The row leads somewhere else instead of opening, such as to a Delegate's conversation. */
	onSelect?: () => void;
	onContextMenu?: React.MouseEventHandler;
	className?: string;
}) {
	const [ownOpen, setOwnOpen] = React.useState(defaultOpen);
	// A step that opened by itself also closes by itself: first it lingers, then it leaves.
	const isForced = controlledOpen === true;
	const [wasForced, setWasForced] = React.useState(isForced);
	const [ending, setEnding] = React.useState<"lingers" | "leaves" | null>(null);
	if (isForced !== wasForced) {
		setWasForced(isForced);
		setEnding(isForced || ownOpen ? null : "lingers");
	}
	// Meanwhile it shows what it showed before, because the finished result has another height.
	const lastBody = React.useRef(body);
	React.useLayoutEffect(() => {
		if (ending === null) lastBody.current = body;
	});
	const shownBody = ending === null ? body : lastBody.current;
	const isOpen =
		Boolean(shownBody) && (controlledOpen ?? (ownOpen || ending === "lingers"));
	React.useEffect(() => {
		if (ending !== "lingers") return;
		const timer = setTimeout(() => setEnding("leaves"), LINGER);
		return () => clearTimeout(timer);
	}, [ending]);
	// The body stays on the page until it has slid back into its row.
	const [isPresent, setIsPresent] = React.useState(isOpen);
	if (isOpen && !isPresent) setIsPresent(true);

	const root = React.useRef<HTMLDivElement>(null);
	const panel = React.useRef<HTMLDivElement>(null);
	const wasOpen = React.useRef(isOpen);
	const isCalm = ending !== null;
	const motion = useConversationMotion();
	const id = React.useId();
	const { target, aside: asideRef } = useGlideAfterVerb(status);

	React.useLayoutEffect(() => {
		if (wasOpen.current === isOpen) return;
		wasOpen.current = isOpen;
		const step = root.current;
		const content = panel.current;
		if (!step || !content || !motion?.current) {
			setIsPresent(isOpen);
			if (!isOpen) setEnding(null);
			return;
		}
		if (isOpen) {
			motion.current.open(step, content);
			return;
		}
		let isCurrent = true;
		motion.current.close(step, content, isCalm).then(() => {
			if (!isCurrent) return;
			setIsPresent(false);
			setEnding(null);
		});
		return () => {
			isCurrent = false;
		};
	}, [isOpen, isCalm, motion]);

	const toggle = (event: React.MouseEvent) => {
		// With Ctrl, it leads where a right click leads.
		if ((event.ctrlKey || event.metaKey) && onContextMenu) {
			onContextMenu(event);
			return;
		}
		if (onSelect) {
			onSelect();
			return;
		}
		setOwnOpen(!isOpen);
		setEnding(isOpen && ending ? "leaves" : null);
		onOpenChange?.(!isOpen);
	};

	const isRunning = status === "running";
	const isOver = status === "done" || status === "failed";
	const line = (
		<>
			<span className="relative z-1 grid size-4 shrink-0 place-items-center *:col-start-1 *:row-start-1 *:transition-[opacity,scale] *:duration-150">
				<PixelIcon
					name={pixelIcons[status]}
					className={cn(isOver && "scale-70 opacity-0")}
				/>
				<Icon
					icon={status === "failed" ? AlertIcon : icon}
					size={15}
					className={cn(
						"text-soft",
						status === "failed" && "text-destructive",
						!isOver && "scale-70 opacity-0",
					)}
				/>
			</span>
			<span className="flex min-w-0 items-baseline gap-1.5">
				<Shine
					active={isRunning}
					className={cn("shrink-0", status === "failed" && "text-destructive")}
				>
					{isOver ? verb[1] : verb[0]}
				</Shine>
				<span
					ref={target}
					onPointerEnter={({ currentTarget: text }) => {
						// Only when some of it is cut off.
						if (text.scrollWidth > text.clientWidth) {
							text.title = text.parentElement?.innerText ?? "";
						} else text.removeAttribute("title");
					}}
					className="text-foreground/90 min-w-0 truncate [&_code]:font-mono [&_code]:text-[0.94em]"
				>
					{children}
				</span>
			</span>
			{aside && (
				<span ref={asideRef} className="flex shrink-0 items-center">
					{aside}
				</span>
			)}
			<StepTime seconds={seconds} startedAt={startedAt} isLive={!isOver} />
			{(shownBody || onSelect) && (
				<Icon
					icon={ArrowRightIcon}
					size={14}
					className={cn(
						"text-faint ease-swift group-hover/row:text-foreground shrink-0 transition-[rotate,color] duration-200",
						isOpen && "rotate-90",
					)}
				/>
			)}
		</>
	);
	const rowStyle =
		"relative flex h-8 w-fit max-w-full items-center gap-2.5 select-none whitespace-nowrap rounded-[9px] text-left text-sm text-soft";

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for what the row's own button leads to.
		<div
			ref={root}
			onContextMenu={onContextMenu}
			data-slot="step"
			data-status={status}
			className={cn(
				"not-last:before:bg-foreground/13 relative not-last:before:absolute not-last:before:top-[27px] not-last:before:-bottom-[5px] not-last:before:left-[7.5px] not-last:before:w-px",
				className,
			)}
		>
			{shownBody || onSelect ? (
				<button
					type="button"
					aria-expanded={onSelect ? undefined : isOpen}
					aria-controls={isPresent && !onSelect ? id : undefined}
					onClick={toggle}
					className={cn(
						rowStyle,
						"group/row after:bg-hover isolate cursor-pointer after:absolute after:inset-x-[-9px] after:inset-y-px after:-z-1 after:rounded-[9px] after:opacity-0 after:transition-opacity after:duration-100 hover:after:opacity-100",
						focusRing,
					)}
				>
					{line}
				</button>
			) : (
				<div data-slot="step-row" className={rowStyle}>
					{line}
				</div>
			)}
			{/* A closed one isn't on the page at all: a long conversation has hundreds. */}
			{shownBody && isPresent && (
				<div
					ref={panel}
					id={id}
					inert={!isOpen}
					className={cn(
						// Clipped at the top edge, so the pieces slide out from under the row and never over it.
						"overflow-hidden pt-1 pb-3 pl-[26px]",
						!isOpen && "absolute inset-x-0 top-8",
					)}
				>
					{shownBody}
				</div>
			)}
		</div>
	);
}

function StepTime({
	seconds,
	startedAt,
	isLive,
}: {
	seconds?: number;
	startedAt?: number;
	isLive: boolean;
}) {
	const elapsed = useElapsed(startedAt ?? 0, isLive && startedAt !== undefined);
	const value = isLive && startedAt !== undefined ? elapsed : seconds;
	if (value === undefined) return null;
	return (
		<span
			data-slot="step-time"
			className="text-faint shrink-0 text-xs tabular-nums"
		>
			{formatDuration(value)}
		</span>
	);
}

/**
 * Shows that the agent is busy while there's nothing else to see. It's as tall as a step, so the next step takes its
 * place without anything moving. Give it a new key after each step, so its time starts again.
 */
function StepThinking({ label = "Thinking" }: { label?: string }) {
	const [startedAt] = React.useState(() => Date.now());
	return (
		<Step
			icon={ThinkingIcon}
			status="running"
			verb={[label, label]}
			startedAt={startedAt}
		/>
	);
}

/** A small picture of the result, for a step's `aside`. */
function StepThumbnail({ className, ...props }: React.ComponentProps<"span">) {
	return (
		<span
			data-slot="step-thumbnail"
			className={cn(
				"relative block h-6 w-10.5 overflow-hidden rounded-[5px] *:size-full *:object-cover after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14",
				className,
			)}
			{...props}
		/>
	);
}

/** Lines added and removed. */
function DiffStat({ added, removed = 0 }: { added: number; removed?: number }) {
	const total = added + removed;
	const reds =
		removed === 0 ? 0 : Math.max(1, Math.round((removed / total) * 5));
	return (
		<span
			data-slot="diff-stat"
			className="flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums"
		>
			<span className="text-success min-w-[3ch]">+{added}</span>
			{removed > 0 && <span className="text-destructive">−{removed}</span>}
			<span
				aria-hidden="true"
				className="ml-0.5 flex gap-0.5 @max-[540px]/thread:hidden"
			>
				{[0, 1, 2, 3, 4].map((index) => (
					<span
						key={index}
						className={cn(
							"size-1.5 rounded-[1.5px]",
							index < 5 - reds ? "bg-success" : "bg-destructive",
						)}
					/>
				))}
			</span>
		</span>
	);
}

export {
	DiffStat,
	Step,
	StepList,
	type StepStatus,
	StepThinking,
	StepThumbnail,
};
