import { Backdrop } from "@kubyx-studio/ui/components/backdrop";
import type { PixelCube } from "@kubyx-studio/ui/lib/pixel-cubes";
import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import * as React from "react";

/** Above and below the middle, where the title and the message box are. */
const around: PixelCube[] = [
	{ x: 0.08, y: 0.2, size: 34, turn: 0.1, speed: 1, strength: 0.9 },
	{ x: 0.23, y: 0.1, size: 18, turn: 0.6, speed: -1.3, strength: 0.6 },
	{ x: 0.74, y: 0.1, size: 17, turn: 0.8, speed: 1.4, strength: 0.55 },
	{ x: 0.9, y: 0.22, size: 26, turn: 0.45, speed: -1.1, strength: 0.75 },
	{ x: 0.13, y: 0.82, size: 27, turn: 0.35, speed: 1.1, strength: 0.75 },
	{ x: 0.36, y: 0.91, size: 17, turn: 0.9, speed: -1.4, strength: 0.55 },
	{ x: 0.64, y: 0.85, size: 19, turn: 0.15, speed: 1.3, strength: 0.6 },
	{ x: 0.85, y: 0.78, size: 38, turn: 0.55, speed: -0.9, strength: 0.9 },
];

/** In the margins of a conversation. */
const beside: PixelCube[] = [
	{ x: 0.045, y: 0.17, size: 19, turn: 0.1, speed: 1, strength: 0.55 },
	{ x: 0.957, y: 0.3, size: 23, turn: 0.5, speed: -1.1, strength: 0.6 },
	{ x: 0.042, y: 0.47, size: 15, turn: 0.75, speed: 1.3, strength: 0.45 },
	{ x: 0.95, y: 0.66, size: 16, turn: 0.25, speed: -1.3, strength: 0.45 },
	{ x: 0.046, y: 0.75, size: 22, turn: 0.4, speed: 0.9, strength: 0.6 },
];
/** On less than this, a conversation has no margins. */
const ROOM = 940;

/** Cubes of pixels that float and sway slowly around the edges of a page. They're the sign of Kubyx, further away. */
function PixelCubes({
	place = "around",
	active = false,
	className,
}: {
	/** `around` a page that has something in its middle, or `beside` a conversation. */
	place?: "around" | "beside";
	/** They move more while an agent works. */
	active?: boolean;
	className?: string;
}) {
	const [isWide, setIsWide] = React.useState(true);
	const mark = React.useRef<HTMLSpanElement>(null);
	React.useEffect(() => {
		const box = mark.current?.parentElement;
		if (!box) return;
		const watch = new ResizeObserver(() => setIsWide(box.clientWidth >= ROOM));
		watch.observe(box);
		return () => watch.disconnect();
	}, []);
	return (
		<>
			<span ref={mark} hidden />
			<Backdrop
				name="pixel-cubes"
				className={className}
				scene={{
					kind: "cubes",
					cubes: place === "around" ? around : isWide ? beside : [],
					pace: active ? 3 : 1,
					isMoving: !prefersReducedMotion(),
				}}
			/>
		</>
	);
}

export { PixelCubes };
