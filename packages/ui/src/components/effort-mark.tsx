import { paintPixels } from "@kubyx-studio/ui/components/pixel-icon";
import { EffortMotionContext } from "@kubyx-studio/ui/lib/effort-motion";
import {
	EFFORT_PIXELS,
	type EffortName,
} from "@kubyx-studio/ui/lib/effort-pixels";
import { PIXEL_ICON_SIZE } from "@kubyx-studio/ui/lib/pixels";
import { onTick, prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** The longest it takes to finish after you left, in milliseconds. */
const HOME = 900;

const names: Record<EffortName, string> = {
	low: "Low effort",
	medium: "Medium effort",
	high: "High effort",
	xhigh: "Extra high effort",
	max: "Max effort",
	ultra: "Ultra effort",
};

/**
 * How hard an agent thinks, as a pixel picture. It moves while you point at the button or row it's in. When you
 * leave, it finishes its loop first, so it never jumps. `alive` keeps it moving all the time, for the one that's in use.
 */
function EffortMark({
	effort,
	alive = false,
	labelled = false,
	className,
}: {
	effort: EffortName;
	/** Moves all the time, instead of only under the pointer. */
	alive?: boolean;
	/** Its name is right beside it, so it isn't said twice. */
	labelled?: boolean;
	className?: string;
}) {
	const ref = React.useRef<HTMLCanvasElement>(null);
	const canMove = React.use(EffortMotionContext);
	React.useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		const { draw, duration, rest } = EFFORT_PIXELS[effort];
		paintPixels(canvas, draw(rest));
		if (!canMove || prefersReducedMotion()) return;

		let stopTicking: (() => void) | undefined;
		// How far through its loop it is, from 0 to 1. Every loop ends as it began.
		let progress = rest;
		let isLeaving = false;
		let before = 0;
		const stop = () => {
			stopTicking?.();
			stopTicking = undefined;
			progress = rest;
		};
		const tick = (now: number) => {
			const passed = Math.max(0, now - before);
			before = now;
			// A bit faster on its way home, and never longer than HOME.
			const speed = isLeaving ? Math.max(2, duration / HOME) : 1;
			const left = (rest - progress + 1) % 1 || 1;
			const step = (passed / duration) * speed;
			if (isLeaving && step >= left) {
				stop();
				paintPixels(canvas, draw(rest));
				return;
			}
			progress = (progress + step) % 1;
			paintPixels(canvas, draw(progress));
		};
		const play = () => {
			isLeaving = false;
			if (stopTicking) return;
			before = performance.now();
			stopTicking = onTick(tick);
		};
		const leave = () => {
			isLeaving = true;
		};
		if (alive) {
			play();
			return stop;
		}
		const target = canvas.closest("button, [role^=menuitem], [role=option]");
		target?.addEventListener("pointerenter", play);
		target?.addEventListener("pointerleave", leave);
		return () => {
			stop();
			target?.removeEventListener("pointerenter", play);
			target?.removeEventListener("pointerleave", leave);
		};
	}, [effort, alive, canMove]);
	return (
		<canvas
			ref={ref}
			data-slot="effort-mark"
			width={PIXEL_ICON_SIZE}
			height={PIXEL_ICON_SIZE}
			role={labelled ? undefined : "img"}
			aria-label={labelled ? undefined : names[effort]}
			aria-hidden={labelled || undefined}
			title={labelled ? undefined : names[effort]}
			className={cn(
				"text-foreground size-4 shrink-0 [image-rendering:pixelated]",
				className,
			)}
		/>
	);
}

export { EffortMark };
