import { Backdrop } from "@kubyx-studio/ui/components/backdrop";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Peek } from "@kubyx-studio/ui/components/peek";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { PlanIcon } from "@kubyx-studio/ui/lib/icons";
import { onResize } from "@kubyx-studio/ui/lib/on-resize";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { placeTrail, seedOf, type TrailLook } from "@kubyx-studio/ui/lib/trail";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

export type TrailMark = {
	title: string;
	look: TrailLook;
	/** Its state in words. */
	says: string;
	note?: string;
	startedAt: number | null;
	endedAt: number | null;
};

const isLive = ({ look }: TrailMark) =>
	look === "working" || look === "planning";

function Took({
	mark,
	isAlone = false,
}: {
	mark: TrailMark;
	/** Nothing stands before it. */
	isAlone?: boolean;
}) {
	const { startedAt, endedAt } = mark;
	const elapsed = useElapsed(startedAt ?? 0, isLive(mark));
	if (startedAt === null || !(isLive(mark) || endedAt)) return null;
	const seconds = endedAt ? (endedAt - startedAt) / 1000 : elapsed;
	if (seconds < 1) return null;
	return (
		<span className="tabular-nums">
			{!isAlone && " · "}
			{formatDuration(seconds)}
		</span>
	);
}

/** The words of a step. Its cube says how it stands, so only the one the agent is at says it in words too. */
function Words({ mark }: { mark: TrailMark }) {
	const { title, look, says, note } = mark;
	const isNow = look !== "todo" && look !== "done";
	return (
		<>
			<span
				className={cn(
					"group-hover/trail:text-foreground line-clamp-3 text-xs leading-snug text-balance [overflow-wrap:anywhere] transition-colors duration-300",
					isNow ? "text-foreground/90" : "text-soft/80",
				)}
			>
				{title}
			</span>
			{isNow ? (
				<span
					className={cn(
						"text-2xs line-clamp-2 leading-snug",
						look === "needs-you" ? "text-warning" : "text-soft",
						(look === "working" || look === "planning") && "text-[#92a6c4]",
						look === "waiting" && "text-[#bdaa7c]",
					)}
				>
					{note || says}
					<Took mark={mark} />
				</span>
			) : (
				<span className="sr-only">{says}</span>
			)}
		</>
	);
}

/** How wide the text of the conversation is, or null when it takes everything. */
function columnOf(width: number) {
	const wanted = getComputedStyle(document.documentElement)
		.getPropertyValue("--thread-width")
		.trim();
	if (wanted.endsWith("%")) return null;
	return Math.min(Number.parseFloat(wanted) || 840, width - 48);
}

/**
 * The steps an agent goes through, scattered over the background on both sides of its conversation. The cubes lie behind
 * the text, and the words in front of it, so a click on one leads to where that step began.
 */
function Trail({
	name,
	title,
	marks,
	onRoom,
	onOpen,
	wheel,
	children,
}: {
	/** Whose it is. Each has places of its own. */
	name: string;
	title: string;
	marks: TrailMark[];
	/** Says whether they fit beside the conversation. */
	onRoom: (hasRoom: boolean) => void;
	onOpen: (index: number) => void;
	/** Scrolls when the pointer is over the words. */
	wheel?: (pixels: number) => void;
	/** The conversation. */
	children: React.ReactNode;
}) {
	const canvas = React.useRef<HTMLDivElement>(null);
	const [size, setSize] = React.useState({ width: 0, height: 0, column: 0 });
	const [pointed, setPointed] = React.useState<number | null>(null);
	const { width, height, column } = size;
	const count = marks.length;
	const spots = React.useMemo(
		() =>
			width > 0 && column > 0
				? placeTrail(count, { width, height, column, name })
				: null,
		[count, width, height, column, name],
	);
	const hasRoom = spots !== null;
	React.useLayoutEffect(() => {
		const element = canvas.current;
		if (!element) return;
		const measure = () => {
			const { clientWidth, clientHeight } = element;
			const next = {
				width: clientWidth,
				height: clientHeight,
				column: columnOf(clientWidth) ?? 0,
			};
			setSize((old) =>
				old.width === next.width &&
				old.height === next.height &&
				old.column === next.column
					? old
					: next,
			);
		};
		measure();
		const stopResizing = onResize(element, measure);
		// The width of Threads can be changed in the settings.
		const look = new MutationObserver(measure);
		look.observe(document.documentElement, { attributeFilter: ["style"] });
		return () => {
			stopResizing();
			look.disconnect();
		};
	}, []);

	React.useEffect(() => {
		if (width > 0) onRoom(hasRoom);
	}, [hasRoom, onRoom, width]);

	return (
		<>
			<div
				key="canvas"
				ref={canvas}
				className="pointer-events-none absolute inset-0"
			>
				<Backdrop
					name="trail"
					scene={{
						kind: "trail",
						steps: marks.flatMap(({ look }, index) => {
							const spot = spots?.[index];
							return spot ? [{ look, spot }] : [];
						}),
						quiet: { from: (width - column) / 2, to: (width + column) / 2 },
						first: seedOf(name),
						pointed,
						isMoving: !prefersReducedMotion(),
					}}
				/>
			</div>
			<React.Fragment key="conversation">{children}</React.Fragment>
			{spots && (
				<ol
					aria-label={title}
					className="pointer-events-none absolute inset-0 overflow-hidden"
				>
					{marks.map((mark, index) => {
						const spot = spots[index];
						if (!spot) return null;
						const { left, top, width: wide, align } = spot.label;
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: a place on the way stays the same place.
								key={index}
								aria-current={isLive(mark) ? "step" : undefined}
								style={{
									width: wide,
									transform: `translate(${Math.round(left)}px, ${Math.round(top)}px) rotate(${spot.tilt.toFixed(1)}deg)`,
									transformOrigin: `${spot.x - left}px ${spot.y - top}px`,
								}}
								className="animate-in fade-in ease-swift absolute top-0 left-0 transition-transform duration-500"
							>
								<button
									type="button"
									// It still shows its paths, but there's nothing to go to yet.
									aria-disabled={mark.startedAt === null}
									onPointerEnter={() => setPointed(index)}
									onPointerLeave={() =>
										setPointed((old) => (old === index ? null : old))
									}
									title={[mark.says, mark.note].filter(Boolean).join(": ")}
									onClick={() => mark.startedAt !== null && onOpen(index)}
									onWheel={({ deltaY }) => wheel?.(deltaY)}
									className={cn(
										"group/trail pointer-events-auto flex w-full cursor-pointer flex-col rounded-lg aria-disabled:cursor-default",
										align === "right" && "items-end text-right",
										align === "left" && "items-start text-left",
										align === "center" && "items-center text-center",
										focusRing,
									)}
								>
									{/* The cube itself is only painted, so this is what you point at. */}
									<span
										aria-hidden="true"
										className="absolute size-11 -translate-1/2 rounded-full"
										style={{ left: spot.x - left, top: spot.y - top }}
									/>
									<Words mark={mark} />
								</button>
							</li>
						);
					})}
				</ol>
			)}
		</>
	);
}

/** How a step stands, in the same colors as its cube. */
function Dot({ look }: { look: TrailLook }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"size-2 shrink-0 rounded-[2px] transition-colors duration-300",
				look === "todo" && "inset-ring-foreground/30 inset-ring",
				look === "done" && "bg-[#8eb89c]/70",
				look === "paused" && "bg-foreground/25",
				look === "waiting" && "animate-pulse bg-[#d6bf86]/80",
				look === "needs-you" && "bg-warning animate-pulse",
				look === "planning" &&
					"animate-pulse bg-[#92aed4]/25 inset-ring inset-ring-[#92aed4]",
				look === "working" && "animate-pulse bg-[#92aed4]",
			)}
		/>
	);
}

/** The whole plan, behind an icon in the header. */
function TrailPeek({
	title,
	marks,
	onOpen,
}: {
	title: string;
	marks: TrailMark[];
	onOpen: (index: number) => void;
}) {
	const done = marks.filter(({ look }) => look === "done").length;
	const state = `${done} of ${marks.length} done`;
	return (
		<Peek
			label={`Plan: ${title}, ${state}`}
			className="text-muted-foreground hover:text-foreground data-popup-open:text-foreground w-8 justify-center px-0"
			card={
				<div data-slot="trail-card" className="flex w-full flex-col gap-2.5">
					<div className="flex items-baseline gap-3">
						<span className="min-w-0 text-sm font-medium text-pretty">
							{title}
						</span>
						<span className="text-soft ml-auto shrink-0 tabular-nums">
							{state}
						</span>
					</div>
					<ol className="-mx-2 -mb-2 flex max-h-[min(420px,60vh)] flex-col overflow-y-auto">
						{marks.map((mark, index) => {
							const { look, says, note, startedAt } = mark;
							const isNow = look !== "todo" && look !== "done";
							return (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: a place on the way stays the same place.
									key={index}
									aria-current={isLive(mark) ? "step" : undefined}
								>
									<button
										type="button"
										disabled={startedAt === null}
										onClick={() => onOpen(index)}
										className={cn(
											"enabled:hover:bg-hover flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-100 enabled:cursor-pointer",
											focusRing,
										)}
									>
										<span className="flex h-[1.4em] items-center">
											<Dot look={look} />
										</span>
										<span className="flex min-w-0 flex-1 flex-col gap-0.5">
											<span
												className={cn(
													"leading-[1.4] text-pretty [overflow-wrap:anywhere]",
													!isNow && "text-muted-foreground",
												)}
											>
												{mark.title}
											</span>
											{isNow ? (
												<span
													className={cn(
														"text-soft text-pretty",
														look === "needs-you" && "text-warning",
													)}
												>
													{note || says}
												</span>
											) : (
												<span className="sr-only">{says}</span>
											)}
										</span>
										<span className="text-soft shrink-0 leading-[1.4]">
											<Took mark={mark} isAlone />
										</span>
									</button>
								</li>
							);
						})}
					</ol>
				</div>
			}
		>
			<Icon icon={PlanIcon} size={16} />
		</Peek>
	);
}

/** The same steps on one line above the message box, for a window without margins. */
function TrailStrip({ title, marks }: { title: string; marks: TrailMark[] }) {
	const now = marks.findIndex(({ look }) => look !== "done" && look !== "todo");
	const next = marks.findIndex(({ look }) => look === "todo");
	const at = now >= 0 ? now : next >= 0 ? next : marks.length - 1;
	const mark = marks[at];
	if (!mark) return null;
	return (
		<section
			data-slot="trail-strip"
			aria-label={title}
			title={marks.map((one) => `${one.title}: ${one.says}`).join("\n")}
			// The lowest 14 px lie behind what comes next, so its words are centered in what is left.
			className="glass-tab text-2sm mx-2 -mb-3.5 flex h-13 items-center gap-3 rounded-t-[17px] px-3.5 pb-3.5"
		>
			<span aria-hidden="true" className="flex shrink-0 gap-1">
				{marks.map(({ look }, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a place on the way stays the same place.
					<Dot key={index} look={look} />
				))}
			</span>
			<span className="min-w-0 flex-1 truncate font-medium">{mark.title}</span>
			<span
				className={cn(
					"shrink-0 text-xs",
					mark.look === "needs-you" ? "text-warning" : "text-muted-foreground",
				)}
			>
				{mark.says}
				<Took mark={mark} />
			</span>
			<span className="text-soft shrink-0 text-xs tabular-nums">
				{at + 1} of {marks.length}
			</span>
		</section>
	);
}

export { Trail, TrailPeek, TrailStrip };
