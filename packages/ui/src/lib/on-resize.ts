/** While something is being resized, what's costly to draw follows this often. */
const PACE = 90;

/**
 * Calls `draw` right away the first time, then a few times a second while the size changes, and once more when it's over.
 * Returns what ends it.
 */
export function onResize(element: Element, draw: () => void) {
	let last = Number.NEGATIVE_INFINITY;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const run = () => {
		clearTimeout(timer);
		timer = undefined;
		last = performance.now();
		draw();
	};
	const resizes = new ResizeObserver(() => {
		const wait = last + PACE - performance.now();
		if (wait <= 0) run();
		else timer ??= setTimeout(run, wait);
	});
	resizes.observe(element);
	return () => {
		clearTimeout(timer);
		resizes.disconnect();
	};
}
