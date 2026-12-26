import { useConversationMotion } from "@kubyx-studio/ui/components/conversation";
import * as React from "react";
import {
	type Block,
	hiddenAt,
	MANY_ROWS,
	MORE_ROWS,
	rowsIn,
} from "@/lib/conversation";

/**
 * Only the newest part of a long conversation is on the page. The rest comes while scrolling up, long before it's
 * reached, so a Thread of a whole day moves as well as a new one.
 */
export function useNewest(
	blocks: Block[],
	isReady: boolean,
	/** How many were hidden the last time. */
	before?: number,
) {
	const total = React.useMemo(() => rowsIn(blocks), [blocks]);
	const [hidden, setHidden] = React.useState<number | null>(null);
	if (hidden === null && isReady) {
		setHidden(Math.min(before ?? total, hiddenAt(total)));
	}
	const shown = Math.min(hidden ?? 0, hiddenAt(total));
	const showAll = React.useCallback(() => setHidden(0), []);
	return { hidden: shown, total, setHidden, showAll };
}

/** Sits above the conversation, and asks for more once it comes near. */
export const Earlier = React.memo(function Earlier({
	hidden,
	total,
	onChange,
}: {
	hidden: number;
	total: number;
	onChange: (hidden: number) => void;
}) {
	const motion = useConversationMotion();
	const mark = React.useRef<HTMLDivElement>(null);
	const before = React.useRef(hidden);
	React.useLayoutEffect(() => {
		if (before.current === hidden) return;
		before.current = hidden;
		// It's added or taken away above everything in view, so nothing has to move.
		motion?.current?.accept();
	}, [hidden, motion]);

	React.useEffect(() => {
		if (hidden === 0 || !mark.current) return;
		const watch = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				// Drawn in between, so the wheel never waits for it.
				React.startTransition(() => onChange(Math.max(0, hidden - MORE_ROWS)));
			},
			{
				root: mark.current.closest("[role=log]"),
				rootMargin: "3000px 0px 0px 0px",
			},
		);
		watch.observe(mark.current);
		return () => watch.disconnect();
	}, [hidden, onChange]);

	// While an agent works for hours, what's far above goes again, unless the user is up there.
	const isLong = total - hidden > MANY_ROWS * 5;
	const latest = React.useRef({ total, onChange });
	latest.current = { total, onChange };
	React.useEffect(() => {
		if (!isLong) return;
		// Not at once: whoever asked for something far above is still at the end when it's put on the page.
		const timer = setInterval(() => {
			const { total, onChange } = latest.current;
			if (motion?.current?.atEnd) onChange(hiddenAt(total));
		}, 6000);
		return () => clearInterval(timer);
	}, [isLong, motion]);

	return <div ref={mark} aria-hidden="true" />;
});
