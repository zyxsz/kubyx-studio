import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import {
	CheckIcon,
	EditIcon,
	LockIcon,
	PauseIcon,
	PlayIcon,
	UnlockIcon,
} from "@kubyx-studio/ui/lib/icons";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

export type TimelineClip = {
	name: string;
	title: string;
	about?: string;
	seconds: number;
	/** Whether the user said it's good, or needs changes. */
	mark?: "good" | "changes";
	/** Where comments are, in seconds. */
	comments: { id: string; time: number }[];
};

export type TimelineHandle = {
	/** Moves the playhead. Called for every frame, so it doesn't go through React. */
	show: (clip: string, time: number, frame: number) => void;
};

const speeds = [0.25, 0.5, 1] as const;

/**
 * All animations of a model on one line. Clicking a name keeps the playhead in that animation, and `Unlock` lets it go
 * through all of them again.
 */
function ModelTimeline({
	ref,
	clips,
	lock,
	range,
	isPlaying,
	speed,
	onPlay,
	onSeek,
	onLock,
	onSpeed,
	isNarrow = false,
	className,
	below,
	children,
}: {
	ref: React.Ref<TimelineHandle>;
	clips: TimelineClip[];
	/** The animations it stays in. Empty goes through all of them. */
	lock: string[];
	/** The part of an animation that repeats, in its seconds. */
	range?: { clip: string; from: number; to: number } | null;
	isPlaying: boolean;
	speed: number;
	onPlay: (isPlaying: boolean) => void;
	onSeek: (clip: string, time: number) => void;
	/** Empty unlocks it. */
	onLock: (clips: string[]) => void;
	onSpeed: (speed: number) => void;
	/** With little room, the speed is one button. */
	isNarrow?: boolean;
	className?: string;
	/** More about an animation, such as its sounds, as wide as the animation itself. */
	below?: (clip: string) => React.ReactNode;
	/** Buttons at the end. */
	children?: React.ReactNode;
}) {
	const tracks = React.useRef(new Map<string, HTMLElement>());
	const head = React.useRef<HTMLSpanElement>(null);
	const line = React.useRef<HTMLDivElement>(null);
	const number = React.useRef<HTMLSpanElement>(null);
	const [current, setCurrent] = React.useState(clips[0]?.name ?? "");
	const lengths = React.useRef(new Map<string, number>());
	lengths.current = new Map(clips.map(({ name, seconds }) => [name, seconds]));

	React.useImperativeHandle(ref, () => {
		let shown = "";
		return {
			show: (clip, time, frame) => {
				const track = tracks.current.get(clip);
				if (!track || !head.current || !line.current) return;
				const share = time / Math.max(0.001, lengths.current.get(clip) ?? 1);
				const x = track.offsetLeft + Math.min(1, share) * track.offsetWidth;
				head.current.style.transform = `translateX(${x}px)`;
				if (number.current) number.current.textContent = String(frame);
				if (clip === shown) return;
				shown = clip;
				setCurrent(clip);
				// With many of them, the one that plays stays in view.
				const { scrollLeft, clientWidth } = line.current;
				const { offsetLeft, offsetWidth } = track;
				if (
					offsetLeft < scrollLeft ||
					offsetLeft + offsetWidth > scrollLeft + clientWidth
				) {
					line.current.scrollTo({ left: offsetLeft - 24, behavior: "smooth" });
				}
			},
		};
	}, []);

	React.useEffect(() => {
		const box = line.current;
		if (!box) return;
		const onWheel = (event: WheelEvent) => {
			const most = box.scrollWidth - box.clientWidth;
			if (most <= 0 || event.ctrlKey) return;
			event.preventDefault();
			box.scrollLeft += event.deltaY + event.deltaX;
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => box.removeEventListener("wheel", onWheel);
	}, []);

	const seekTo = (x: number) => {
		let nearest: { name: string; share: number; away: number } | undefined;
		for (const [name, track] of tracks.current) {
			const { left, right, width } = track.getBoundingClientRect();
			const away = x < left ? left - x : x > right ? x - right : 0;
			if (nearest && away >= nearest.away) continue;
			const share = Math.min(1, Math.max(0, (x - left) / Math.max(1, width)));
			nearest = { name, share, away };
		}
		if (!nearest) return;
		onSeek(
			nearest.name,
			nearest.share * (lengths.current.get(nearest.name) ?? 0),
		);
		// Outside of the lock, the user obviously wants to see something else.
		if (lock.length > 0 && !lock.includes(nearest.name)) onLock([]);
	};
	const drag = (event: React.PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		onPlay(false);
		seekTo(event.clientX);
		const move = ({ clientX }: PointerEvent) => seekTo(clientX);
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
	};

	const shown = clips.find(({ name }) => name === current) ?? clips[0];
	const locked = clips.filter(({ name }) => lock.includes(name));
	const isOnly = clips.length === 1;
	return (
		<div
			data-slot="model-timeline"
			className={cn(
				"inset-ring-border flex flex-col rounded-2xl bg-[#1c1b20] inset-ring",
				className,
			)}
		>
			<div className="flex h-11 items-center gap-2 pr-2 pl-2">
				<Button
					variant="ghost"
					size="icon-lg"
					title={isPlaying ? "Pause (Space)" : "Play (Space)"}
					aria-label={isPlaying ? "Pause" : "Play"}
					onClick={() => onPlay(!isPlaying)}
				>
					<Icon icon={isPlaying ? PauseIcon : PlayIcon} size={18} />
				</Button>
				<p className="min-w-0 truncate text-sm">
					<span className="font-medium">{shown?.title}</span>
					<span className="text-soft pl-2 text-xs tabular-nums">
						Frame <span ref={number}>0</span>
					</span>
				</p>
				<AnimatePresence initial={false}>
					{locked.length > 0 && !isOnly && (
						<motion.button
							type="button"
							initial={{ opacity: 0, x: -6 }}
							animate={{ opacity: 1, x: 0 }}
							exit={{ opacity: 0, x: -6 }}
							transition={swift}
							title="Go through all animations again (Esc)"
							onClick={() => onLock([])}
							className={cn(
								"bg-lavender/14 hover:bg-lavender/22 text-foreground ml-1 flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full pr-3 pl-2.5 text-xs transition-colors duration-100",
								focusRing,
							)}
						>
							<Icon icon={LockIcon} size={13} />
							{!isNarrow &&
								(range
									? "Only these frames"
									: locked.length === 1
										? `Only ${locked[0]?.title}`
										: `Only these ${locked.length}`)}
							{!isNarrow && <span className="text-soft">·</span>}
							<span className="font-medium">Unlock</span>
						</motion.button>
					)}
				</AnimatePresence>
				<div className="ml-auto flex items-center gap-2">
					{isNarrow ? (
						<Button
							variant="ghost"
							title="Speed"
							onClick={() => {
								const at = speeds.findIndex((one) => one === speed);
								onSpeed(speeds[(at + speeds.length - 1) % speeds.length] ?? 1);
							}}
							className="w-14 px-0 tabular-nums"
						>
							{speed}×
						</Button>
					) : (
						<SegmentedControl
							value={String(speed)}
							onValueChange={(value) => onSpeed(Number(value))}
							aria-label="Speed"
						>
							{speeds.map((one) => (
								<SegmentedControlItem
									key={one}
									value={String(one)}
									className="min-w-9 tabular-nums"
								>
									{one}×
								</SegmentedControlItem>
							))}
						</SegmentedControl>
					)}
					{children}
				</div>
			</div>
			<div
				ref={line}
				className="border-divider relative overflow-x-auto overflow-y-hidden border-t px-3 pt-1.5 pb-3"
			>
				<div className="relative flex w-full min-w-fit gap-1.5">
					{clips.map(({ name, title, about, seconds, mark, comments }) => {
						const isIn = lock.length === 0 || lock.includes(name);
						const isLocked = lock.length === 1 && lock[0] === name;
						return (
							<div
								key={name}
								className={cn(
									"flex min-w-22 flex-col gap-1 transition-opacity duration-150",
									!isIn && "opacity-40 hover:opacity-80",
								)}
								style={{ flex: `${Math.max(0.6, seconds)} 1 0` }}
							>
								<button
									type="button"
									title={
										isOnly
											? about
											: isLocked
												? "Unlock, and go through all of them"
												: `Stay in “${title}”${about ? `. ${about}` : ""}`
									}
									aria-pressed={isLocked}
									onClick={() => {
										if (isOnly || isLocked) return onLock([]);
										onLock([name]);
										onSeek(name, 0);
										onPlay(true);
									}}
									className={cn(
										"group/clip text-muted-foreground hover:text-foreground flex h-6 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 text-left text-xs transition-colors duration-100",
										name === current && "text-foreground",
										focusRing,
									)}
								>
									{mark && (
										<Icon
											icon={mark === "good" ? CheckIcon : EditIcon}
											size={13}
											className={cn(
												"shrink-0",
												mark === "good" ? "text-success" : "text-warning",
											)}
										/>
									)}
									<span className="min-w-0 truncate font-medium">{title}</span>
									{!isOnly && (
										<Icon
											icon={isLocked ? UnlockIcon : LockIcon}
											size={12}
											className="text-soft ml-auto shrink-0 opacity-0 transition-opacity duration-100 group-hover/clip:opacity-100"
										/>
									)}
								</button>
								<div
									ref={(element) => {
										if (element) tracks.current.set(name, element);
										return () => {
											tracks.current.delete(name);
										};
									}}
									onPointerDown={drag}
									className={cn(
										"bg-foreground/7 hover:bg-foreground/10 relative h-7 cursor-pointer touch-none overflow-hidden rounded-lg transition-colors duration-100",
										name === current &&
											"bg-foreground/12 hover:bg-foreground/14",
									)}
								>
									{/* A mark for every quarter of a second, to have something to aim at. */}
									<span
										className="absolute inset-x-0 bottom-0 h-1.5 opacity-30"
										style={{
											background:
												"repeating-linear-gradient(90deg, var(--soft) 0 1px, transparent 1px var(--gap))",
											["--gap" as string]: `max(6px, ${25 / Math.max(0.25, seconds)}%)`,
										}}
									/>
									{range?.clip === name && (
										<span
											className="bg-lavender/25 absolute inset-y-0"
											style={{
												left: `${(range.from / seconds) * 100}%`,
												width: `${((range.to - range.from) / seconds) * 100}%`,
											}}
										/>
									)}
									{comments.map(({ id, time }) => (
										<span
											key={id}
											className="bg-warning absolute top-1.5 size-1.5 -translate-x-1/2 rounded-[2px]"
											style={{ left: `${(time / seconds) * 100}%` }}
										/>
									))}
								</div>
								{below?.(name)}
							</div>
						);
					})}
					<span
						ref={head}
						className="bg-foreground pointer-events-none absolute top-7 bottom-0 left-0 min-h-7 w-0.5 -translate-x-1/2 rounded-full shadow-[0_0_0_1px_rgb(0_0_0/45%)]"
					/>
				</div>
			</div>
		</div>
	);
}

export { ModelTimeline };
