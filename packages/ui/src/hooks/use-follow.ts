import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import * as React from "react";

const STIFFNESS = 110;
/** Just enough that it never swings past its target. */
const DAMPING = 2 * Math.sqrt(STIFFNESS);
/** After a slow frame it goes on calmly instead of catching up at once. */
const LONGEST_FRAME = 1 / 40;

/**
 * Moves an element up and down after a target that may change in every frame, such as while a list opens. It's one
 * continuous movement, where a normal spring would start over each time and jerk.
 */
export function useFollow(element: React.RefObject<HTMLElement | null>) {
	const state = React.useRef({ y: 0, speed: 0, target: 0, last: 0, frame: 0 });
	React.useEffect(() => {
		const current = state.current;
		return () => {
			cancelAnimationFrame(current.frame);
			current.frame = 0;
		};
	}, []);
	return React.useCallback(
		(target: number, isInstant = false) => {
			const current = state.current;
			const show = () => {
				// Whole pixels, or the dots in it would shimmer.
				element.current?.style.setProperty(
					"transform",
					`translateY(${Math.round(current.y)}px)`,
				);
			};
			current.target = target;
			if (isInstant || prefersReducedMotion()) {
				cancelAnimationFrame(current.frame);
				Object.assign(current, { y: target, speed: 0, frame: 0 });
				show();
				return;
			}
			if (current.frame) return;
			const step = (now: number) => {
				const time = Math.min(LONGEST_FRAME, (now - current.last) / 1000);
				current.last = now;
				const pull =
					STIFFNESS * (current.target - current.y) - DAMPING * current.speed;
				current.speed += pull * time;
				current.y += current.speed * time;
				const isThere =
					Math.abs(current.target - current.y) < 0.3 &&
					Math.abs(current.speed) < 4;
				if (isThere) Object.assign(current, { y: current.target, speed: 0 });
				show();
				current.frame = isThere ? 0 : requestAnimationFrame(step);
			};
			current.last = performance.now();
			current.frame = requestAnimationFrame(step);
		},
		[element],
	);
}
