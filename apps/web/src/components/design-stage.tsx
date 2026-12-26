import { type DesignDevice, designDevices } from "@kubyx-studio/api/contract";
import type { Element } from "@kubyx-studio/design/engine";
import { Button } from "@kubyx-studio/ui/components/button";
import type { IconShape } from "@kubyx-studio/ui/components/icon";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	CommentIcon,
	InspectIcon,
	LaptopIcon,
	PauseIcon,
	PcIcon,
	PhoneIcon,
	PlayIcon,
	PlaytestIcon,
	RetryIcon,
	TabletIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import type { DesignSession, Mode } from "@/lib/design-session";

const KEYS: Record<string, string> = {
	Escape: "Escape",
	Space: "Space",
	Tab: "Tab",
	Enter: "Return",
	Backspace: "Backspace",
	ShiftLeft: "LeftShift",
	ArrowLeft: "Left",
	ArrowRight: "Right",
	ArrowUp: "Up",
	ArrowDown: "Down",
};
const DIGITS = "Zero One Two Three Four Five Six Seven Eight Nine".split(" ");

/** A key as Roblox calls it. */
export function keyName(code: string): string | undefined {
	const [, letter] = code.match(/^Key([A-Z])$/) ?? [];
	const [, digit] = code.match(/^Digit(\d)$/) ?? [];
	if (letter) return letter;
	if (digit) return DIGITS[Number(digit)];
	return /^F\d+$/.test(code) ? code : KEYS[code];
}

const devices: { id: DesignDevice; icon: IconShape }[] = [
	{ id: "pc", icon: PcIcon },
	{ id: "laptop", icon: LaptopIcon },
	{ id: "tablet", icon: TabletIcon },
	{ id: "phone", icon: PhoneIcon },
];
const modes: { id: Mode; label: string; hint: string; icon: IconShape }[] = [
	{
		id: "play",
		label: "Play",
		hint: "Use it like in the game",
		icon: PlaytestIcon,
	},
	{
		id: "inspect",
		label: "Inspect",
		hint: "See what something is. Also with Ctrl and a click",
		icon: InspectIcon,
	},
	{
		id: "comment",
		label: "Comment",
		hint: "Write what should change. Also with Shift and a click",
		icon: CommentIcon,
	},
];

/** Whole pixels of the monitor, or everything is drawn between two of them. `from` is where the stage itself starts. */
const whole = (value: number, from: number) =>
	Math.round((from + value) * devicePixelRatio) / devicePixelRatio - from;

type Box = { x: number; y: number; w: number; h: number };
type Camera = { zoom: number; x: number; y: number };

/** The Design itself, on the screen of a device. It can be played, looked into, and commented on. */
export function DesignStage({
	session,
	onShowComments,
	onShowElement,
	className,
}: {
	session: DesignSession;
	onShowComments: () => void;
	onShowElement: () => void;
	className?: string;
}) {
	const { mode, device, engine, partIds, part, hovered, selected, isOpening } =
		session;
	const size = designDevices[device];
	const stage = React.useRef<HTMLDivElement>(null);
	const screen = React.useRef<HTMLDivElement>(null);
	const [isWhole, setIsWhole] = React.useState(false);
	const [camera, setCamera] = React.useState<Camera>({ zoom: 0.5, x: 0, y: 0 });
	const [writing, setWriting] = React.useState<{
		x: number;
		y: number;
		info?: Element;
		name?: string;
	} | null>(null);

	/** Where elements are, in the Design's own pixels. */
	const boxOf = React.useCallback(
		(ids: number[]): Box | null => {
			const around = screen.current?.getBoundingClientRect();
			const found = engine.current?.painter.boxOf(ids);
			if (!around || !found || around.width === 0) return null;
			const scale = around.width / size.w;
			const x = Math.max(0, (found.x - around.x) / scale);
			const y = Math.max(0, (found.y - around.y) / scale);
			return {
				x,
				y,
				w: Math.min(size.w, (found.right - around.x) / scale) - x,
				h: Math.min(size.h, (found.bottom - around.y) / scale) - y,
			};
		},
		[engine, size],
	);

	const place = React.useCallback(() => {
		const room = stage.current?.getBoundingClientRect();
		if (!room || room.width === 0) return;
		// Below it is the bar with the tools.
		const [width, height] = [room.width, room.height - 64];
		const focus = part && partIds.length > 0 ? boxOf(partIds) : null;
		const middle = { x: room.width / 2, y: height / 2 };
		if (focus && focus.w > 0 && focus.h > 0 && !isWhole) {
			const zoom = Math.min(
				(width - 60) / focus.w,
				(height - 60) / focus.h,
				2.5,
			);
			setCamera({
				zoom,
				x: whole(middle.x - (focus.x + focus.w / 2) * zoom, room.left),
				y: whole(middle.y - (focus.y + focus.h / 2) * zoom, room.top),
			});
			return;
		}
		const zoom = isWhole
			? 1 / devicePixelRatio
			: // One pixel more, so it still touches both sides once it's on whole pixels.
				Math.min((width + 1) / size.w, height / size.h);
		setCamera({
			zoom,
			x: whole(middle.x - (size.w * zoom) / 2, room.left),
			y: whole(middle.y - (size.h * zoom) / 2, room.top),
		});
	}, [part, partIds, boxOf, isWhole, size]);
	React.useLayoutEffect(() => {
		place();
		if (!stage.current) return;
		const watch = new ResizeObserver(place);
		watch.observe(stage.current);
		return () => watch.disconnect();
	}, [place]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a Design that was just opened doesn't know the size yet.
	React.useEffect(() => {
		engine.current?.painter.setScale(camera.zoom * devicePixelRatio);
	}, [engine, camera.zoom, isOpening]);

	// The outlines follow what they're on, also while it moves.
	const [marks, setMarks] = React.useState<
		{ name: string; box: Box; isSoft: boolean }[]
	>([]);
	React.useEffect(() => {
		if (!hovered && !selected) return setMarks([]);
		let frame = 0;
		const draw = () => {
			const next = [
				...(hovered ? [{ ...hovered, isSoft: true }] : []),
				...(selected ? [{ ...selected, isSoft: false }] : []),
			].flatMap(({ name, ids, isSoft }) => {
				const box = boxOf(ids);
				return box ? [{ name, box, isSoft }] : [];
			});
			setMarks((old) =>
				JSON.stringify(old) === JSON.stringify(next) ? old : next,
			);
			frame = requestAnimationFrame(draw);
		};
		draw();
		return () => cancelAnimationFrame(frame);
	}, [hovered, selected, boxOf]);

	const pointOf = ({
		clientX,
		clientY,
	}: {
		clientX: number;
		clientY: number;
	}) => {
		const box = screen.current?.getBoundingClientRect();
		if (!box) return { x: 0, y: 0 };
		return {
			x: ((clientX - box.x) / box.width) * size.w,
			y: ((clientY - box.y) / box.height) * size.h,
		};
	};
	const isLooking = (event: { ctrlKey: boolean; shiftKey: boolean }) =>
		mode !== "play" || event.ctrlKey || event.shiftKey;
	const lookedAt = React.useRef(0);

	const open = session.comments.filter(
		(comment) =>
			comment.status !== "done" &&
			comment.device === device &&
			(comment.variant === null || comment.variant === session.variant) &&
			(session.page === null ||
				(comment.page?.id ?? comment.state.page) === session.page),
	);

	return (
		<div
			ref={stage}
			data-slot="design-stage"
			className={cn(
				"relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#131216]",
				className,
			)}
		>
			<div
				ref={screen}
				// The game's screen, with its own mouse and keys.
				role="application"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: see above.
				tabIndex={0}
				aria-label={`${session.design.title} on ${size.name}`}
				className={cn(
					"absolute top-0 left-0 overflow-hidden outline-none",
					mode !== "play" && "cursor-crosshair",
				)}
				style={{
					// Only `zoom` draws everything again at the new size. Scaling would blur it.
					zoom: camera.zoom,
					left: camera.x / camera.zoom,
					top: camera.y / camera.zoom,
					width: size.w,
					height: size.h,
					background:
						session.isAlone && partIds.length > 0
							? "repeating-conic-gradient(#232227 0 25%, #1d1c21 0 50%) 0 0 / 40px 40px"
							: session.backdrop,
				}}
				onContextMenu={(event) => event.preventDefault()}
				onPointerMove={async (event) => {
					const point = pointOf(event);
					if (!isLooking(event)) {
						if (hovered) session.setHovered(null);
						engine.current?.input({ k: "move", ...point });
						return;
					}
					if (performance.now() - lookedAt.current < 40) return;
					lookedAt.current = performance.now();
					session.setHovered(await session.look(point.x, point.y));
				}}
				onPointerLeave={() => {
					session.setHovered(null);
					engine.current?.input({ k: "leave" });
				}}
				onPointerDown={async (event) => {
					event.currentTarget.focus();
					const point = pointOf(event);
					if (!isLooking(event)) {
						engine.current?.input({ k: "down", b: event.button, ...point });
						window.addEventListener(
							"pointerup",
							(up) =>
								engine.current?.input({
									k: "up",
									b: up.button,
									...pointOf(up),
								}),
							{ once: true },
						);
						return;
					}
					event.preventDefault();
					const isComment = mode === "comment" || event.shiftKey;
					const found = await session.look(point.x, point.y);
					session.setSelected(found);
					if (isComment) {
						setWriting({ ...point, info: found?.info, name: found?.name });
					} else if (found) onShowElement();
				}}
				onWheel={(event) =>
					engine.current?.input({
						k: "wheel",
						d: event.deltaY,
						...pointOf(event),
					})
				}
				onKeyDown={(event) => {
					if (event.ctrlKey || event.metaKey || event.altKey) return;
					if (event.key === "Escape" && mode !== "play") {
						session.setMode("play");
						return;
					}
					const name = keyName(event.code);
					if (!name || event.repeat) return;
					// Tab still leads on to the rest of the app.
					if (event.code !== "Tab") event.preventDefault();
					engine.current?.input({ k: "key", c: name, v: true });
				}}
				onKeyUp={(event) => {
					const name = keyName(event.code);
					if (name) engine.current?.input({ k: "key", c: name, v: false });
				}}
			>
				<div
					ref={session.world}
					className="absolute inset-0"
					style={{ pointerEvents: mode === "play" ? undefined : "none" }}
				/>
			</div>

			<div className="pointer-events-none absolute inset-0 overflow-hidden">
				{marks.map(({ name, box, isSoft }) => (
					<div
						key={`${name}${isSoft}`}
						className={cn(
							"absolute rounded-md border-[1.5px] border-white shadow-[0_0_0_1px_rgb(19_18_22/45%),inset_0_0_0_1px_rgb(19_18_22/25%)]",
							isSoft && "opacity-60",
						)}
						style={{
							left: camera.x + box.x * camera.zoom - 3,
							top: camera.y + box.y * camera.zoom - 3,
							width: box.w * camera.zoom + 6,
							height: box.h * camera.zoom + 6,
						}}
					>
						<span className="text-2xs absolute bottom-full left-0 mb-1 rounded-md bg-white px-1.5 font-medium whitespace-nowrap text-[#131216]">
							{name}
						</span>
					</div>
				))}
				{mode !== "play" &&
					open.map((comment, index) => (
						<button
							key={comment.id}
							type="button"
							title={comment.text}
							aria-label={`Comment ${index + 1}: ${comment.text}`}
							onClick={onShowComments}
							className="bg-lavender text-primary-foreground shadow-float pointer-events-auto absolute grid size-6 -translate-1/2 cursor-pointer place-items-center rounded-full rounded-bl-none text-xs font-medium tabular-nums"
							style={{
								left: camera.x + comment.x * camera.zoom,
								top: camera.y + comment.y * camera.zoom,
							}}
						>
							{index + 1}
						</button>
					))}
			</div>

			{writing && (
				<Writing
					about={
						writing.name
							? `On ${writing.name}${writing.info?.props.Text ? ` “${writing.info.props.Text}”` : ""}`
							: "On the whole Design"
					}
					left={camera.x + writing.x * camera.zoom}
					top={camera.y + writing.y * camera.zoom}
					onClose={() => {
						setWriting(null);
						session.setSelected(null);
					}}
					onWrite={(text) => {
						session.comment({
							text,
							x: Math.round(writing.x),
							y: Math.round(writing.y),
							info: writing.info,
						});
						setWriting(null);
						session.setSelected(null);
						onShowComments();
					}}
				/>
			)}

			{session.trouble && (
				<div
					role="alert"
					className="bg-popover shadow-float inset-ring-border absolute inset-x-4 top-4 flex max-h-[45%] flex-col gap-2 rounded-2xl p-3.5 inset-ring"
				>
					<div className="flex items-center gap-2">
						<p className="text-2sm mr-auto font-medium">
							Something in this Design doesn’t work
						</p>
						<Button variant="ghost" size="sm" onClick={session.reopen}>
							Try again
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => session.setTrouble(null)}
						>
							Hide
						</Button>
					</div>
					<pre className="text-muted-foreground overflow-auto font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
						{session.trouble}
					</pre>
				</div>
			)}
			{isOpening && (
				<div className="bg-popover shadow-float inset-ring-border text-2sm absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-full py-2 pr-4 pl-3 inset-ring">
					<Spinner className="text-lavender" />
					Opening the Design
				</div>
			)}

			<StageBar
				session={session}
				zoom={camera.zoom}
				isWhole={isWhole}
				onWhole={() => setIsWhole(!isWhole)}
			/>
		</div>
	);
}

/** What a button is called, and what it's for. */
function Named({
	name,
	children,
}: {
	name: string;
	children: React.ReactNode;
}) {
	return (
		<span>
			<span className="font-medium">{name}</span>
			<span className="text-muted-foreground block">{children}</span>
		</span>
	);
}

/** One thing takes the place of another. */
const swap = "transition-[opacity,scale,background-color,color] duration-150";

function StageBar({
	session,
	zoom,
	isWhole,
	onWhole,
}: {
	session: DesignSession;
	zoom: number;
	isWhole: boolean;
	onWhole: () => void;
}) {
	const { speed } = session;
	const isPaused = speed === 0;
	return (
		<div
			role="toolbar"
			aria-label="How the Design is shown"
			className="bg-popover shadow-float inset-ring-border absolute bottom-3 left-1/2 flex h-10 max-w-[calc(100%-24px)] -translate-x-1/2 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto rounded-full px-1.5 inset-ring"
		>
			<SegmentedControl
				aria-label="What a click does"
				value={session.mode}
				onValueChange={session.setMode}
			>
				{modes.map(({ id, label, hint, icon }) => (
					<Tip key={id} label={<Named name={label}>{hint}</Named>}>
						<SegmentedControlItem value={id} aria-label={label}>
							<Icon icon={icon} size={15} />
						</SegmentedControlItem>
					</Tip>
				))}
			</SegmentedControl>
			<Tip label={isPaused ? "Go on" : "Pause"}>
				<Button
					variant="ghost"
					size="icon"
					aria-label={isPaused ? "Go on" : "Pause"}
					onClick={() => session.setSpeed(isPaused ? 1 : 0)}
				>
					{[
						{ icon: PauseIcon, isOn: !isPaused },
						{ icon: PlayIcon, isOn: isPaused },
					].map(({ icon, isOn }) => (
						<Icon
							key={String(isOn === isPaused)}
							icon={icon}
							size={15}
							className={cn("absolute", swap, !isOn && "scale-75 opacity-0")}
						/>
					))}
				</Button>
			</Tip>
			{/* Both lie on each other and are as wide as the longer one, so nothing beside them moves. */}
			<div className="grid shrink-0 *:col-start-1 *:row-start-1">
				<Tip label="See its motion five times slower">
					<Button
						variant="ghost"
						size="sm"
						aria-pressed={speed < 1}
						inert={isPaused}
						onClick={() => session.setSpeed(speed < 1 ? 1 : 0.2)}
						className={cn(
							"aria-pressed:bg-selected aria-pressed:text-foreground",
							swap,
							isPaused && "opacity-0",
						)}
					>
						Slow
					</Button>
				</Tip>
				<Tip label="Go on by one frame">
					<Button
						variant="ghost"
						size="sm"
						inert={!isPaused}
						onClick={session.step}
						className={cn(swap, !isPaused && "opacity-0")}
					>
						One frame
					</Button>
				</Tip>
			</div>
			<Tip label="Play its opening again">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Play its opening again"
					onClick={session.replay}
				>
					<Icon icon={RetryIcon} size={15} />
				</Button>
			</Tip>
			<SegmentedControl
				aria-label="Device"
				value={session.device}
				onValueChange={session.setDevice}
			>
				{devices.map(({ id, icon }) => {
					const { name, w, h } = designDevices[id];
					return (
						<Tip key={id} label={<Named name={name}>{`${w} × ${h}`}</Named>}>
							<SegmentedControlItem value={id} aria-label={name}>
								<Icon icon={icon} size={15} />
							</SegmentedControlItem>
						</Tip>
					);
				})}
			</SegmentedControl>
			<Tip
				label={isWhole ? "Fit it into the window" : "See it in its real size"}
			>
				<Button
					variant="ghost"
					size="sm"
					onClick={onWhole}
					className="w-13 tabular-nums"
				>
					{Math.round(zoom * devicePixelRatio * 100)}%
				</Button>
			</Tip>
		</div>
	);
}

/** A small box for one comment, beside what it's about. */
function Writing({
	about,
	left,
	top,
	onWrite,
	onClose,
}: {
	about: string;
	left: number;
	top: number;
	onWrite: (text: string) => void;
	onClose: () => void;
}) {
	const [text, setText] = React.useState("");
	const box = React.useRef<HTMLFormElement>(null);
	const [shift, setShift] = React.useState({ x: 14, y: 8 });
	React.useLayoutEffect(() => {
		const own = box.current;
		const room = own?.parentElement;
		if (!own || !room) return;
		setShift({
			x: Math.min(14, room.clientWidth - left - own.offsetWidth - 12),
			y: Math.min(8, room.clientHeight - top - own.offsetHeight - 60),
		});
	}, [left, top]);
	return (
		<form
			ref={box}
			className="bg-popover shadow-float inset-ring-border absolute z-1 flex w-72 flex-col gap-2 rounded-2xl p-3 inset-ring"
			style={{
				left: Math.max(12, left + shift.x),
				top: Math.max(12, top + shift.y),
			}}
			onSubmit={(event) => {
				event.preventDefault();
				if (text.trim()) onWrite(text.trim());
			}}
		>
			<p className="text-muted-foreground truncate px-0.5 text-xs">{about}</p>
			<Textarea
				autoFocus
				aria-label="Comment"
				placeholder="What should change?"
				value={text}
				maxLength={10_000}
				onChange={({ target }) => setText(target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") onClose();
					if (event.key !== "Enter" || event.shiftKey) return;
					event.preventDefault();
					event.currentTarget.form?.requestSubmit();
				}}
			/>
			<div className="flex justify-end gap-1.5">
				<Button variant="ghost" onClick={onClose}>
					Cancel
				</Button>
				<Button type="submit" disabled={!text.trim()}>
					Add comment
				</Button>
			</div>
		</form>
	);
}
