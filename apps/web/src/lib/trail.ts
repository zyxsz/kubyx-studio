import type { Thread, Trail, TrailStep } from "@kubyx-studio/api/contract";
import type { TrailMark } from "@kubyx-studio/ui/components/trail";
import type { Block } from "./conversation";

// The agent says where it is, and the app knows whether it's really moving. Together they're what the user sees.

type State = Pick<Thread, "status" | "reason">;

const waits: Record<NonNullable<Thread["reason"]>, string> = {
	limit: "Waiting for the usage limit",
	delegates: "Waiting for sub-agents",
	studio: "Waiting for Studio",
	jobs: "Runs in the background",
};

function lookOf(
	{ state }: TrailStep,
	{ status, reason }: State,
): Pick<TrailMark, "look" | "says"> {
	if (state === "todo") return { look: "todo", says: "To do" };
	if (state === "done") return { look: "done", says: "Done" };
	// Whatever holds up the Thread holds up its step, also when the agent had no time to say so.
	if (status === "needs-you") {
		return { look: "needs-you", says: "Waiting for you" };
	}
	if (status === "waiting") {
		return { look: "waiting", says: reason ? waits[reason] : "Waiting" };
	}
	if (status === "working") {
		if (state === "waiting") return { look: "waiting", says: "Waiting" };
		return state === "planning"
			? { look: "planning", says: "Planning" }
			: { look: "working", says: "Working" };
	}
	// Its turn is over, so only the user can bring it further.
	return state === "waiting"
		? { look: "needs-you", says: "Waiting for you" }
		: { look: "paused", says: "Stopped here" };
}

export const marksOf = (trail: Trail, thread: State): TrailMark[] =>
	trail.steps.map((step) => ({
		title: step.title,
		note: step.note || undefined,
		startedAt: step.startedAt,
		endedAt: step.endedAt,
		...lookOf(step, thread),
	}));

/** Everything in the conversation that happened in this time, from the first to the last. */
export function partsBetween(blocks: Block[], from: number, to: number) {
	const isIn = (at: number) => at >= from && at < to;
	return blocks.flatMap((block): { id: string; index: number | null }[] => {
		if (block.kind === "steps") {
			return block.rows.flatMap((row, index) =>
				row.kind === "step" && isIn(row.step.at)
					? [{ id: `steps-${block.id}`, index }]
					: [],
			);
		}
		if (block.kind === "page") {
			return isIn(block.step.at) ? [{ id: block.id, index: null }] : [];
		}
		return block.kind === "agent" && isIn(block.at)
			? [{ id: block.id, index: null }]
			: [];
	});
}

/** The conversations on the page, by their Thread. Each goes to where a step began. */
const openers = new Map<string, (index: number) => void>();

export function listenForSteps(
	threadId: string,
	open: (index: number) => void,
) {
	openers.set(threadId, open);
	return () => {
		if (openers.get(threadId) === open) openers.delete(threadId);
	};
}

/** From anywhere outside the conversation, such as the header. */
export const openStep = (threadId: string, index: number) =>
	openers.get(threadId)?.(index);

const LIGHT = "rgb(207 203 216 / 6%)";
const CLEAR = "rgb(207 203 216 / 0%)";

/**
 * Brings an element to the middle of its conversation. The browser's own way loses its aim when older messages are put
 * above meanwhile, so this one looks again in every frame. It leaves the wheel to the user at once.
 */
export function bring(element: HTMLElement, arrived = () => {}) {
	const scroller = element.closest<HTMLElement>("[role=log]");
	if (!scroller) return;
	const stop = new AbortController();
	const { signal } = stop;
	for (const kind of ["wheel", "pointerdown", "keydown"]) {
		scroller.addEventListener(kind, () => stop.abort(), { signal });
	}
	const away = () => {
		const { top, height } = element.getBoundingClientRect();
		const view = scroller.getBoundingClientRect();
		return top + Math.min(height, 32) / 2 - view.top - view.height / 2;
	};
	// Racing past hundreds of messages only takes time, so it begins close to it.
	const distance = away();
	const near = scroller.clientHeight * 0.8;
	const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (isStill) scroller.scrollTop += distance;
	else if (Math.abs(distance) > near * 3) {
		scroller.scrollTop += distance - Math.sign(distance) * near;
	}
	let last = performance.now();
	const step = (now: number) => {
		if (signal.aborted) return;
		const left = away();
		const passed = Math.min(40, Math.max(1, now - last));
		last = now;
		const before = scroller.scrollTop;
		const move = left * (1 - Math.exp(-passed / 85));
		scroller.scrollTop +=
			Math.abs(move) < 1 ? Math.sign(left) * Math.min(1, Math.abs(left)) : move;
		// At its end, a conversation can't go any further.
		if (Math.abs(left) < 1 || scroller.scrollTop === before) {
			stop.abort();
			arrived();
		} else requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** Scrolls there, and then a soft light goes on and off twice under all of it. */
export function show(elements: HTMLElement[]) {
	const [first] = elements;
	if (first) bring(first, () => blink(elements));
}

function blink(elements: HTMLElement[]) {
	const near = elements.filter((element) => {
		const { top, bottom } = element.getBoundingClientRect();
		return bottom > -innerHeight * 2 && top < innerHeight * 3;
	});
	for (const element of near) {
		// Steps in a row share one light, which is round at its ends.
		const isAfter = near.includes(
			element.previousElementSibling as HTMLElement,
		);
		const isBefore = near.includes(element.nextElementSibling as HTMLElement);
		const [top, bottom] = [isAfter ? 0 : 12, isBefore ? 0 : 12];
		const frame = (color: string, offset: number): Keyframe => ({
			backgroundColor: color,
			// It reaches a little out to both sides, and never over the next one.
			boxShadow: `-10px 0 0 ${color}, 10px 0 0 ${color}`,
			borderRadius: `${top}px ${top}px ${bottom}px ${bottom}px`,
			offset,
		});
		element.animate(
			[
				frame(CLEAR, 0),
				frame(LIGHT, 0.22),
				frame(LIGHT, 0.36),
				frame("rgb(207 203 216 / 1.5%)", 0.52),
				frame(LIGHT, 0.68),
				frame(CLEAR, 1),
			],
			{ duration: 3000, easing: "ease-in-out" },
		);
	}
}
