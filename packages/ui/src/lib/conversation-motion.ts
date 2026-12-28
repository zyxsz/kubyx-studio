// How a conversation moves.
//
//  - Layout changes once, in a single frame. What you see moving are whole layers gliding from their old place
//    to the new one, so text is never laid out again mid-animation and can't shiver.
//  - Text above a change never moves down. When something shrinks, its height is kept as spare space at the end,
//    and whatever arrives next uses that space first.
//  - A step you open or close stays exactly under the pointer.
//  - The whole height is always a whole number of pixels. Scrolling can't stop between two pixels, so without this,
//    everything above a change would shift by a fraction and look like it jumps.
//  - Something in view is the anchor. Whether a change was above or below it decides what happens: above, nothing moves
//    at all, because the scroller counts from its end. Only a change below has to be made up for.
//  - The anchor may be replaced while it's in view, such as when code gets its colors. So what's around it is known too,
//    up to the message it's in. Without any of them, the end of the conversation stays where it is: guessing that everything
//    changed below would throw the reader thousands of pixels away.
//  - Nothing inside of a box with its own scrolling is an anchor, only the box. Its lines move without the conversation, and
//    making up for that would throw the reader as far as they scrolled in the box.
//  - Animations add up instead of replacing each other, so changes can overlap safely.
//
// The scroller must be `flex-direction: column-reverse`: the browser then keeps it at the end by itself, and
// `scrollTop` is 0 at the end and negative above it.

import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";

const SOFT = "cubic-bezier(0.4, 0, 0.2, 1)";
const SWIFT = "cubic-bezier(0.2, 0, 0, 1)";

const HERE: Keyframe = { opacity: 1, transform: "none" };
/** Up inside the row that opens it. */
const TUCKED: Keyframe = { opacity: 0, transform: "translateY(-16px)" };

export function glide(
	element: Element,
	from: { x?: number; y?: number },
	options: KeyframeAnimationOptions = {},
) {
	if (prefersReducedMotion() || (!from.x && !from.y)) return;
	// Only one that replaces can run without the page, which is busy while an agent works. Adding up takes the page's own
	// thread, so that's just for glides that overlap.
	const isAlone = !element
		.getAnimations()
		.some(({ playState }) => playState !== "finished");
	element.animate(
		[
			{ transform: `translate(${from.x ?? 0}px, ${from.y ?? 0}px)` },
			{ transform: "translate(0, 0)" },
		],
		{
			duration: 260,
			easing: SOFT,
			fill: "backwards",
			composite: isAlone ? "replace" : "add",
			...options,
		},
	);
}

const chases = new WeakMap<Element, Animation>();

/** For what moves on before the last glide is over, again and again: one glide that starts where the last one is. */
export function chase(element: Element, y: number) {
	if (prefersReducedMotion() || !y) return;
	const last = chases.get(element);
	const { transform } = getComputedStyle(element);
	const left =
		last?.playState === "running" && transform !== "none"
			? new DOMMatrixReadOnly(transform).m42
			: 0;
	last?.cancel();
	chases.set(
		element,
		element.animate(
			[
				{ transform: `translate(0, ${left + y}px)` },
				{ transform: "translate(0, 0)" },
			],
			{ duration: 240, easing: "cubic-bezier(0.25, 0.4, 0.4, 1)" },
		),
	);
}

/** How much of a closed body may stay as empty space at the end. More looks like something is missing. */
const MOST_LEFT = 56;
/** And so much of the view after anything else got smaller. */
const MOST_EMPTY = 0.4;

/** The pieces of a body that arrive one after another. */
function piecesOf(body: HTMLElement) {
	const marked = [...body.querySelectorAll("[data-motion-piece]")];
	return marked.length > 0 ? marked : [...body.children];
}

/** Whether what's in an element can move while the element stays. */
function scrollsItself(element: Element) {
	const { overflowY, maxHeight } = getComputedStyle(element);
	if (overflowY === "visible" || overflowY === "clip") return false;
	return (
		element.scrollHeight > element.clientHeight + 1 ||
		// It may still get longer than that.
		(overflowY !== "hidden" && maxHeight !== "none")
	);
}

export class ConversationMotion {
	#height: number;
	#spare = 0;
	/** What's missing to a whole pixel. It's part of the tail, like the spare space. */
	#fraction = 0;
	/** The same at the top, for changes above what's in view. Those must not touch anything below. */
	#head = 0;
	/** Something in view and what's around it, from the inside out, and where each is, counted from the end of the conversation. */
	#anchor: { element: Element; at: number }[] = [];
	#isAnchoring = false;
	/** The last known position. When content shrinks, the browser moves `scrollTop` before we can read it. */
	#position = 0;

	constructor(
		private readonly scroller: HTMLElement,
		private readonly content: HTMLElement,
		private readonly tail: HTMLElement,
	) {
		this.#height = this.#measure();
		this.#position = scroller.scrollTop;
		scroller.addEventListener(
			"scroll",
			() => {
				this.#position = scroller.scrollTop;
				if (this.#isAnchoring) return;
				this.#isAnchoring = true;
				requestAnimationFrame(() => {
					this.#isAnchoring = false;
					this.#findAnchor();
				});
			},
			{ passive: true },
		);
		// What's clicked is what has to stay under the pointer.
		content.addEventListener(
			"pointerdown",
			({ target }) => {
				const step =
					target instanceof Element &&
					(target.closest("[data-slot=step]") ?? target);
				if (step) this.#hold(step);
			},
			{ passive: true, capture: true },
		);
		this.#findAnchor();
	}

	/**
	 * Where an element is, counted from the end of the conversation, as the layout has it. Neither scrolling nor a glide
	 * changes that. A glide only draws things somewhere else for a moment, and must never look like new content.
	 */
	#placeOf(element: Element) {
		let glided = 0;
		for (
			let one: Element | null = element;
			one && one !== this.content;
			one = one.parentElement
		) {
			const { transform } = getComputedStyle(one);
			if (transform !== "none") glided += new DOMMatrixReadOnly(transform).m42;
		}
		const { bottom } = this.content.getBoundingClientRect();
		return element.getBoundingClientRect().top - glided - bottom;
	}

	#hold(wanted: Element) {
		let element = wanted;
		for (
			let one: Element | null = wanted;
			one && one !== this.content;
			one = one.parentElement
		) {
			if (scrollsItself(one)) element = one;
		}
		const around = new Set([element]);
		let top: Element | null = element;
		while (top?.parentElement && top.parentElement !== this.content) {
			top = top.parentElement;
			// These stay the same elements, whatever happens to the words in them.
			if (top instanceof HTMLElement && top.dataset.slot) around.add(top);
		}
		if (top) around.add(top);
		this.#anchor = [...around].map((one) => ({
			element: one,
			at: this.#placeOf(one),
		}));
	}

	/** What's left of the anchor. */
	#held() {
		return this.#anchor.find(({ element }) => element.isConnected);
	}

	#findAnchor() {
		const { left, top, width, height } = this.scroller.getBoundingClientRect();
		// Between two messages there's nothing, so it looks a little further.
		for (let y = 48; y < height; y += 28) {
			const found = document.elementFromPoint(left + width / 2, top + y);
			if (!found) break;
			if (found === this.content || !this.content.contains(found)) continue;
			this.#hold(found);
			return;
		}
		this.#anchor = [];
	}

	/** How far what's in view was pushed up by a change below it. Undefined when that can't be told. */
	#pushed() {
		const held = this.#held();
		return held && held.at - this.#placeOf(held.element);
	}

	get atEnd() {
		return this.scroller.scrollTop > -2;
	}

	#isQuiet = false;

	/**
	 * Older messages were put above what's in view, or taken away there. Nothing moves, and nothing fades in. That's known, so
	 * nobody has to look where the change was.
	 */
	accept() {
		this.#roundAbove();
		this.#height = this.content.offsetHeight;
		this.#keepAnchor();
		this.#isQuiet = true;
	}

	/** The user wrote something, so they want to see what comes of it. Whatever space was left at the end goes. */
	toEnd() {
		this.#setSpare(Math.min(this.#spare, MOST_LEFT));
		this.#height = this.#measure();
		if (this.atEnd) this.#findAnchor();
		else {
			this.scroller.scrollTo({
				top: 0,
				behavior: prefersReducedMotion() ? "instant" : "smooth",
			});
		}
	}

	/** Whether what was just added came with `accept`. */
	takeQuiet() {
		const isQuiet = this.#isQuiet;
		this.#isQuiet = false;
		return isQuiet;
	}

	/** Accept the current size without animating, for example after the window was resized. */
	settle() {
		this.#height = this.#measure();
		this.#findAnchor();
	}

	/**
	 * Call right after content changed and before the browser paints.
	 * At the end, the conversation glides up to make room. Anywhere else, what you're reading stays put.
	 */
	sync({ hold = false } = {}) {
		const before = this.#height;
		const view = this.scroller.clientHeight;
		const pushed = before > view ? this.#pushed() : undefined;
		if (pushed !== undefined && Math.abs(pushed) < 0.5) {
			// Only something above changed, if anything.
			this.#roundAbove();
			this.#height = this.content.offsetHeight;
			return;
		}
		const all = this.#measure() - before;
		const change = pushed === undefined ? all : Math.round(pushed);
		if (change === 0) {
			// Another element may be in its place now, as large as the one before.
			if (!this.#anchor[0]?.element.isConnected) this.#findAnchor();
			return;
		}
		// Everything in view is new, and nobody knows where it changed. The end stays where it is, and so does most of what's
		// above it.
		if (pushed === undefined && before > view && !this.atEnd) {
			this.settle();
			return;
		}

		if (change > 0) {
			this.#setSpare(this.#spare - change);
		} else {
			// Give back only what the user has already scrolled past; keep the rest as spare space.
			const past = Math.min(-change, Math.floor(-this.#position));
			// More than that would be an empty view, with the conversation somewhere above it.
			this.#setSpare(
				Math.min(this.#spare - change - past, Math.round(view * MOST_EMPTY)),
			);
			this.#scrollTo(this.#position + past);
			this.#height = this.content.offsetHeight;
			this.#keepAnchor();
			return;
		}

		this.#height = this.content.offsetHeight;
		const left = pushed === undefined ? undefined : this.#pushed();
		const moved =
			left === undefined
				? Math.max(0, this.#height - view) - Math.max(0, before - view)
				: Math.round(left);
		if (moved > 0) {
			if (this.atEnd && !hold) glide(this.content, { y: moved });
			else this.#scrollTo(this.scroller.scrollTop - moved);
		}
		this.#keepAnchor();
	}

	#keepAnchor() {
		const held = this.#anchor[0];
		if (held?.element.isConnected) this.#hold(held.element);
		else this.#findAnchor();
	}

	/** Fade in something that was just added. */
	arrive(element: Element) {
		if (prefersReducedMotion()) return;
		element.animate([{ opacity: 0, transform: "translateY(8px)" }, HERE], {
			duration: 260,
			easing: SOFT,
		});
	}

	/** The body is already in the layout. Slide the rest down, and drop its pieces out of the row. */
	open(step: HTMLElement, body: HTMLElement) {
		const height = body.offsetHeight;
		this.sync({ hold: true });
		for (const element of this.#after(step, height)) {
			glide(element, { y: -height });
		}
		const pieces = piecesOf(body);
		// Let go of the closing animation, which holds the pieces hidden.
		for (const piece of pieces) {
			for (const animation of piece.getAnimations()) animation.cancel();
		}
		if (prefersReducedMotion()) return;
		const gap = pieces.length > 3 ? 16 : 55;
		pieces.forEach((piece, index) => {
			piece.animate([TUCKED, HERE], {
				duration: 320,
				delay: 90 + index * gap,
				easing: SWIFT,
				fill: "backwards",
			});
		});
	}

	/** The body is already out of the layout, but still visible. Tuck it into the row, then close the gap. */
	async close(step: HTMLElement, body: HTMLElement, isCalm = false) {
		const height = body.offsetHeight;
		// Nobody clicked, so it takes its time.
		const how = isCalm
			? { delay: 140, duration: 460, easing: "cubic-bezier(0.3, 0, 0.1, 1)" }
			: { delay: 100 };
		this.sync();
		for (const element of this.#after(step, height)) {
			glide(element, { y: height }, how);
		}
		this.giveBack(how);
		if (prefersReducedMotion()) return;
		await Promise.allSettled(
			piecesOf(body).map(
				(piece) =>
					piece.animate([HERE, TUCKED], {
						duration: isCalm ? 300 : 170,
						easing: SOFT,
						fill: "forwards",
					}).finished,
			),
		);
	}

	/** At the end, what's above comes down instead of leaving a hole. */
	giveBack(how: KeyframeAnimationOptions = { delay: 100 }) {
		const extra = this.#spare - MOST_LEFT;
		if (extra <= 0) return;
		const view = this.scroller.clientHeight;
		const before = Math.max(0, this.#height - view);
		this.#setSpare(MOST_LEFT);
		this.#height = this.#measure();
		// Everything is closer to the end now. Without that, it would look like something below had gone, and come back as space.
		this.#keepAnchor();
		const moved = before - Math.max(0, this.#height - view);
		if (moved > 0 && this.atEnd) {
			glide(this.content, { y: -moved }, how);
		}
	}

	#scrollTo(position: number) {
		this.scroller.scrollTop = position;
		this.#position = this.scroller.scrollTop;
	}

	#setSpare(value: number) {
		this.#spare = Math.max(0, Math.round(value));
		this.#sizeTail();
	}

	#sizeTail() {
		this.tail.style.height = `${this.#spare + this.#fraction}px`;
	}

	/** Makes the height whole again without touching what's below. */
	#roundAbove() {
		const exact = this.content.getBoundingClientRect().height - this.#head;
		const head = Math.ceil(exact - 0.01) - exact;
		if (Math.abs(head - this.#head) < 0.01) return;
		this.#head = Math.max(0, head);
		this.content.style.setProperty("--head", `${this.#head}px`);
	}

	/** Rounds the height up to a whole pixel, and returns it. */
	#measure() {
		const exact =
			this.content.getBoundingClientRect().height -
			this.tail.getBoundingClientRect().height;
		// Browsers measure in steps of 1/64 px, so anything smaller isn't real.
		const fraction = Math.ceil(exact - 0.01) - exact;
		if (Math.abs(fraction - this.#fraction) > 0.01) {
			this.#fraction = Math.max(0, fraction);
			this.#sizeTail();
		}
		return this.content.offsetHeight;
	}

	/** What's below an element and in view, or close enough to come into it, level by level up to the conversation itself. */
	#after(element: Element, reach: number) {
		const view = this.scroller.getBoundingClientRect();
		const isNear = (one: Element) => {
			const { top, bottom } = one.getBoundingClientRect();
			return top < view.bottom + reach && bottom > view.top - reach;
		};
		const below: Element[] = [];
		let level: Element | null = element;
		while (level && level !== this.content) {
			let next = level.nextElementSibling;
			while (next) {
				if (next !== this.tail && isNear(next)) below.push(next);
				next = next.nextElementSibling;
			}
			level = level.parentElement;
		}
		return below;
	}
}
