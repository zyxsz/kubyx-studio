import { isAsleep, onSleep } from "./asleep";

// One clock for every pixel animation. It stops when nothing needs it, so an idle app stays idle.

type Tick = (now: number) => void;

const FRAME = 1000 / 15;
const listeners = new Set<Tick>();
let request = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// Asking for every frame keeps the whole page busy, 300 times a second on a fast screen. So it sleeps until the next one is due.
function run(now: number) {
	for (const listener of listeners) listener(now);
	// The last listener may have left just now.
	if (listeners.size > 0 && !isAsleep()) {
		timer = setTimeout(() => {
			request = requestAnimationFrame(run);
		}, FRAME - 4);
	}
}

const stop = () => {
	clearTimeout(timer);
	cancelAnimationFrame(request);
};
const start = () => {
	if (!isAsleep()) request = requestAnimationFrame(run);
};
onSleep(() => {
	stop();
	if (listeners.size > 0) start();
});

/** Calls `tick` about 15 times a second until the returned function is called. */
export function onTick(tick: Tick) {
	listeners.add(tick);
	if (listeners.size === 1) start();
	return () => {
		listeners.delete(tick);
		if (listeners.size === 0) stop();
	};
}

export function prefersReducedMotion() {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
