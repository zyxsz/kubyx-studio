import {
	PlaytestBar,
	PlaytestNote,
} from "@kubyx-studio/ui/components/playtest";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import * as React from "react";
import { api } from "@/lib/api";
import { toUploads } from "@/lib/images";
import {
	type OverlayState,
	PLAYTEST,
	READY,
	saveOffset,
} from "@/lib/playtest-overlay";

// Two small windows above Roblox, apart from the rest of the app: the bar with its comment box, and the one that covers
// the game while a part of it is selected.

/** What's being played, from the app's own window. */
function usePlaytest() {
	const [playtest, setPlaytest] = React.useState<OverlayState | null>(null);
	React.useEffect(() => {
		const listening = listen<OverlayState>(PLAYTEST, ({ payload }) =>
			setPlaytest(payload),
		);
		void listening.then(() => emitTo("main", READY));
		return () => void listening.then((stop) => stop());
	}, []);
	return playtest;
}

function useMessage(name: string, run: () => void) {
	const latest = React.useRef(run);
	latest.current = run;
	React.useEffect(() => {
		const listening = listen(name, () => latest.current());
		return () => void listening.then((stop) => stop());
	}, [name]);
}

const done = () => invoke("playtest_done");

const BAR = { width: 220, height: 36 };
const WRITING = { width: 340, height: 150 };

export function Bar() {
	const playtest = usePlaytest();
	/** When the key was pressed. The comment is about that moment. */
	const [writingSince, setWritingSince] = React.useState<number | null>(null);
	const [problem, setProblem] = React.useState<string>();
	const seconds = useElapsed(playtest?.startedAt ?? 0, playtest !== null);
	const isWriting = writingSince !== null;

	useMessage("overlay-write", () => {
		setProblem(undefined);
		setWritingSince((before) => before ?? Date.now());
	});
	React.useEffect(() => {
		const listening = listen<{ x: number; y: number }>(
			"overlay-moved",
			({ payload }) => saveOffset([payload.x, payload.y]),
		);
		return () => void listening.then((stop) => stop());
	}, []);
	React.useLayoutEffect(() => {
		void invoke("playtest_resize", isWriting ? WRITING : BAR);
	}, [isWriting]);

	const close = () => {
		setWritingSince(null);
		void done();
	};
	if (!playtest) return null;
	if (writingSince !== null) {
		return (
			<PlaytestNote
				className="h-full w-full"
				problem={problem}
				onCancel={close}
				onSave={async (text) => {
					if (!text) return close();
					try {
						await api.playtest.comment.mutate({
							id: playtest.id,
							at: writingSince,
							text,
						});
						close();
					} catch {
						setProblem("It wasn’t saved. Try again.");
					}
				}}
			/>
		);
	}
	return (
		<PlaytestBar
			seconds={seconds}
			comments={playtest.comments}
			onMove={() => void getCurrentWindow().startDragging()}
			onComment={() => void invoke("playtest_act", { snap: false })}
			onPicture={() => void invoke("playtest_act", { snap: true })}
		/>
	);
}

type Box = { x: number; y: number; width: number; height: number };

const between = (
	a: { x: number; y: number },
	b: { x: number; y: number },
): Box => ({
	x: Math.min(a.x, b.x),
	y: Math.min(a.y, b.y),
	width: Math.abs(a.x - b.x),
	height: Math.abs(a.y - b.y),
});

const whole = (): Box => ({
	x: 0,
	y: 0,
	width: window.innerWidth,
	height: window.innerHeight,
});

/** Cuts the selected part out of the picture, in its full size. */
async function cut(image: HTMLImageElement, box: Box) {
	const scale = image.naturalWidth / window.innerWidth;
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(box.width * scale));
	canvas.height = Math.max(1, Math.round(box.height * scale));
	canvas
		.getContext("2d")
		?.drawImage(
			image,
			Math.round(box.x * scale),
			Math.round(box.y * scale),
			canvas.width,
			canvas.height,
			0,
			0,
			canvas.width,
			canvas.height,
		);
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/webp", 0.92),
	);
	if (!blob) throw new Error("The picture couldn’t be made.");
	const url = URL.createObjectURL(blob);
	try {
		const [upload] = await toUploads([
			{ id: crypto.randomUUID(), name: "Picture", url },
		]);
		return upload;
	} finally {
		URL.revokeObjectURL(url);
	}
}

const NOTE = { width: 340, height: 150, gap: 12 };

/** Below the selection, or wherever there's room. */
function besides(box: Box): React.CSSProperties {
	const { innerWidth, innerHeight } = window;
	const below = box.y + box.height + NOTE.gap;
	const above = box.y - NOTE.height - NOTE.gap;
	const top =
		below + NOTE.height < innerHeight
			? below
			: above > 0
				? above
				: innerHeight - NOTE.height - NOTE.gap * 2;
	return {
		top,
		left: Math.min(
			Math.max(NOTE.gap, box.x),
			innerWidth - NOTE.width - NOTE.gap,
		),
		width: NOTE.width,
		height: NOTE.height,
	};
}

export function Picker() {
	const playtest = usePlaytest();
	const [shot, setShot] = React.useState<{ url: string; at: number }>();
	const [start, setStart] = React.useState<{ x: number; y: number }>();
	const [box, setBox] = React.useState<Box>();
	/** The mouse was let go, so it's time to write. */
	const [isChosen, setIsChosen] = React.useState(false);
	const [problem, setProblem] = React.useState<string>();
	const image = React.useRef<HTMLImageElement>(null);

	const close = React.useCallback(() => {
		void done();
		setShot((before) => {
			if (before) URL.revokeObjectURL(before.url);
			return undefined;
		});
	}, []);
	useMessage("capture-begin", async () => {
		const at = Date.now();
		const data = await invoke<ArrayBuffer>("playtest_picture");
		if (data.byteLength === 0) return;
		setStart(undefined);
		setBox(undefined);
		setIsChosen(false);
		setProblem(undefined);
		setShot({
			at,
			url: URL.createObjectURL(new Blob([data], { type: "image/bmp" })),
		});
	});
	React.useEffect(() => {
		if (!shot) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [shot, close]);

	if (!shot || !playtest) return null;
	const frame = box ?? { x: 0, y: 0, width: 0, height: 0 };
	return (
		<div
			role="application"
			aria-label="Select what you mean"
			className="fixed inset-0 cursor-crosshair overflow-hidden select-none"
			onPointerDown={(event) => {
				if (isChosen) return;
				event.currentTarget.setPointerCapture(event.pointerId);
				setStart({ x: event.clientX, y: event.clientY });
			}}
			onPointerMove={(event) => {
				if (!start || isChosen) return;
				setBox(between(start, { x: event.clientX, y: event.clientY }));
			}}
			onPointerUp={() => {
				if (!start || isChosen) return;
				// A click means all of it.
				if (!box || box.width < 8 || box.height < 8) setBox(whole());
				setIsChosen(true);
			}}
		>
			<img
				ref={image}
				src={shot.url}
				alt=""
				draggable={false}
				className="absolute inset-0 size-full"
				// Only now, so the game never turns black or shows the last picture.
				onLoad={() => void invoke("playtest_pick")}
			/>
			<div
				className="absolute rounded-[3px] outline-[1.5px] outline-white/90 outline-solid"
				style={{
					left: frame.x,
					top: frame.y,
					width: frame.width,
					height: frame.height,
					boxShadow: "0 0 0 9999px rgb(10 9 12 / 45%)",
				}}
			/>
			{!start && (
				<p className="absolute top-6 left-1/2 -translate-x-1/2 rounded-full bg-[#151418]/85 px-4 py-2 text-sm text-white">
					Drag over what you mean, or click for all of it
				</p>
			)}
			{isChosen && box && (
				<PlaytestNote
					className="absolute cursor-default"
					style={besides(box)}
					placeholder="What about this?"
					problem={problem}
					canBeEmpty
					onCancel={close}
					onSave={async (text) => {
						if (!image.current) return;
						try {
							await api.playtest.comment.mutate({
								id: playtest.id,
								at: shot.at,
								text,
								image: await cut(image.current, box),
							});
							close();
						} catch {
							setProblem("It wasn’t saved. Try again.");
						}
					}}
				/>
			)}
		</div>
	);
}
