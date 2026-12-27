import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	ConversationMotion,
	glide,
} from "@kubyx-studio/ui/lib/conversation-motion";
import { ArrowDownIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

const MotionContext =
	React.createContext<React.RefObject<ConversationMotion | null> | null>(null);

/** The motion of the conversation around a component, if there is one. */
function useConversationMotion() {
	return React.useContext(MotionContext);
}

/** How far from the end, and how tall everything was then. What's new since then is below that place. */
export type ConversationPosition = { fromEnd: number; height: number };

/** What the app does with it from outside. */
export type ConversationActions = {
	/** Goes to the newest message, because the user wrote one. */
	toEnd: () => void;
};

/** What rests while it's out of view. Its size is known by then, so nothing moves. */
const RESTING =
	"[data-slot=step], [data-slot=agent-message], [data-slot=user-message]";

/** These keep their height, whatever happens in them. */
const FIXED =
	"[data-slot=live-code] > pre, [data-slot=step-time], [data-slot=diff-stat]";

/**
 * Lets the browser skip what's far away, so a Thread of a whole day opens and closes a step as fast as a new one. Each
 * part has to be drawn once before that, or its size would be a guess.
 */
function letRest(parts: Iterable<Element>) {
	const all = [...parts];
	if (all.length === 0) return;
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			for (const part of all) part.setAttribute("data-rests", "");
		}),
	);
}

/**
 * The scrolling Thread. It stays at the newest message unless you scroll away, and nothing you're reading ever jumps.
 * `footer` floats over the bottom, usually the message box.
 */
function Conversation({
	footer,
	centered = false,
	position,
	onPosition,
	actions,
	className,
	children,
	...props
}: React.ComponentProps<"div"> & {
	actions?: React.Ref<ConversationActions>;
	footer?: React.ReactNode;
	/** Holds the footer in the middle, for a Thread without messages. It glides down once this turns off. */
	centered?: boolean;
	/** Where it was left the last time. */
	position?: ConversationPosition;
	/** Called while the user scrolls. Nothing at its end, where everyone begins. */
	onPosition?: (position: ConversationPosition | undefined) => void;
}) {
	const scroller = React.useRef<HTMLDivElement>(null);
	const content = React.useRef<HTMLDivElement>(null);
	const tail = React.useRef<HTMLDivElement>(null);
	const dock = React.useRef<HTMLDivElement>(null);
	const motion = React.useRef<ConversationMotion | null>(null);
	const dockTop = React.useRef<number>(undefined);
	const [isAway, setIsAway] = React.useState(false);
	const start = React.useRef(position);
	React.useImperativeHandle(actions, () => ({
		toEnd: () => motion.current?.toEnd(),
	}));

	React.useLayoutEffect(() => {
		if (!scroller.current || !content.current || !tail.current) return;
		const box = content.current;
		const current = new ConversationMotion(scroller.current, box, tail.current);
		motion.current = current;
		if (start.current) {
			const { fromEnd, height } = start.current;
			const grown = Math.max(0, box.offsetHeight - height);
			scroller.current.scrollTop = -(fromEnd + grown);
			current.settle();
		}
		letRest(box.querySelectorAll(RESTING));

		// Runs after React has changed the page and before the browser paints it.
		const isOutside = ({ target }: MutationRecord) =>
			!(target instanceof Element ? target : target.parentElement)?.closest(
				FIXED,
			);
		const changes = new MutationObserver((records) => {
			if (!records.some(isOutside)) return;
			current.sync();
			letRest(
				records.flatMap(({ addedNodes }) =>
					[...addedNodes].flatMap((node) =>
						node instanceof Element
							? [
									...(node.matches(RESTING) ? [node] : []),
									...node.querySelectorAll(RESTING),
								]
							: [],
					),
				),
			);
			if (current.takeQuiet()) return;
			for (const { addedNodes } of records) {
				for (const node of addedNodes) {
					if (!(node instanceof HTMLElement)) continue;
					const isItem =
						node.parentElement === box || node.dataset.slot === "step";
					if (isItem) current.arrive(node);
				}
			}
		});
		changes.observe(box, {
			childList: true,
			characterData: true,
			subtree: true,
		});

		let width = box.clientWidth;
		let resting: ReturnType<typeof setTimeout> | undefined;
		let room = 0;
		const resizes = new ResizeObserver(() => {
			if (box.clientWidth !== width) {
				width = box.clientWidth;
				// Every size is another one now.
				for (const part of box.querySelectorAll("[data-rests]")) {
					part.removeAttribute("data-rests");
				}
				clearTimeout(resting);
				resting = setTimeout(() => letRest(box.querySelectorAll(RESTING)), 200);
				current.settle();
			}
			// Content that finishes loading by itself, such as a diff.
			current.sync();
			// When the footer gets shorter, sync() keeps the difference as spare space, so text doesn't drop.
			const needed =
				dock.current && !dock.current.dataset.centered
					? dock.current.offsetHeight + 40
					: 0;
			if (needed !== room) {
				const isFirst = room === 0;
				room = needed;
				box.style.paddingBottom = `${room}px`;
				if (isFirst) current.settle();
				else {
					current.sync();
					current.giveBack();
				}
			}
		});
		resizes.observe(box);
		if (dock.current) resizes.observe(dock.current);
		return () => {
			clearTimeout(resting);
			changes.disconnect();
			resizes.disconnect();
			motion.current = null;
		};
	}, []);

	React.useLayoutEffect(() => {
		const box = dock.current?.querySelector("[data-slot=composer-dock]");
		if (!dock.current || !box) return;
		const top = box.getBoundingClientRect().top;
		const before = dockTop.current;
		if (before !== undefined && !centered) {
			glide(
				dock.current,
				{ y: before - top },
				{ duration: 460, easing: "cubic-bezier(0.4, 0, 0.1, 1)" },
			);
		}
	}, [centered]);
	React.useLayoutEffect(() => {
		dockTop.current = dock.current
			?.querySelector("[data-slot=composer-dock]")
			?.getBoundingClientRect().top;
	});

	return (
		<MotionContext value={motion}>
			<div
				data-slot="conversation"
				className={cn("relative min-h-0 min-w-0 flex-1", className)}
				{...props}
			>
				<div
					ref={scroller}
					role="log"
					aria-label="Conversation"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard.
					tabIndex={0}
					onScroll={({ currentTarget }) => {
						const { scrollTop } = currentTarget;
						setIsAway(scrollTop < -80);
						onPosition?.(
							scrollTop < -80
								? {
										fromEnd: -scrollTop,
										height: content.current?.offsetHeight ?? 0,
									}
								: undefined,
						);
					}}
					className="absolute inset-0 flex [scrollbar-width:none] flex-col-reverse overflow-x-hidden overflow-y-auto outline-none [mask:linear-gradient(transparent,#000_14px,#000_calc(100%-44px),transparent_calc(100%-10px))] [overflow-anchor:none]"
				>
					<div
						ref={content}
						data-glide="center"
						className="@container/thread mx-auto mb-auto flex w-[min(var(--thread-width,840px),100%-48px)] shrink-0 flex-col pt-[calc(var(--spacing)*3+var(--head,0px))] pb-10 in-data-[slot=side-panel]:w-[calc(100%-32px)]"
					>
						{children}
						<div ref={tail} aria-hidden="true" className="shrink-0" />
					</div>
				</div>
				{footer && (
					<div
						ref={dock}
						data-glide="center"
						data-centered={centered || undefined}
						className={cn(
							"@container absolute inset-x-0 z-10 mx-auto w-[min(var(--thread-width,840px)+40px,100%-24px)] in-data-[slot=side-panel]:w-[calc(100%-20px)]",
							centered ? "top-1/2 -translate-y-1/2" : "bottom-4",
						)}
					>
						<Button
							variant="secondary"
							size="icon-lg"
							aria-label="Go to the newest message"
							tabIndex={isAway ? 0 : -1}
							onClick={() =>
								scroller.current?.scrollTo({ top: 0, behavior: "smooth" })
							}
							className={cn(
								"absolute right-2 bottom-[calc(100%+10px)] bg-[#2f2d34] transition-[opacity,scale,background-color] duration-150 not-data-disabled:hover:bg-[#3b3941]",
								!isAway && "pointer-events-none scale-90 opacity-0",
							)}
						>
							<Icon icon={ArrowDownIcon} />
						</Button>
						{footer}
					</div>
				)}
			</div>
		</MotionContext>
	);
}

export { Conversation, useConversationMotion };
