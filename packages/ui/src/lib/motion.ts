import type { Transition } from "motion/react";

/** Things that change size or slide to a new place. */
export const spring: Transition = {
	type: "spring",
	duration: 0.38,
	bounce: 0.14,
};

/** Things that appear, swap or leave. */
export const swift: Transition = { duration: 0.2, ease: [0.2, 0, 0, 1] };
