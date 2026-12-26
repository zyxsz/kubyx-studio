import { spring, swift } from "@kubyx-studio/ui/lib/motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

/** Swaps one value for another. The old one rolls out, the new one rolls in, and the width follows smoothly. */
function AnimatedValue({
	id,
	className,
	children,
}: {
	/** Changes whenever the value does. */
	id: string;
	className?: string;
	children: React.ReactNode;
}) {
	const content = React.useRef<HTMLSpanElement>(null);
	const [{ width, isFirst }, setSize] = React.useState<{
		width?: number;
		isFirst: boolean;
	}>({ isFirst: true });
	React.useLayoutEffect(() => {
		const element = content.current;
		if (!element) return;
		const measure = () =>
			setSize((old) =>
				old.width === element.offsetWidth
					? old
					: {
							width: element.offsetWidth,
							isFirst: old.width === undefined,
						},
			);
		const observer = new ResizeObserver(measure);
		measure();
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return (
		<motion.span
			initial={false}
			animate={{ width }}
			// The first one is only how wide it is. Moving there would push what's beside it around.
			transition={isFirst ? { duration: 0 } : spring}
			className="inline-flex overflow-hidden"
		>
			<span ref={content} className="relative inline-flex w-max shrink-0">
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={id}
						initial={{ opacity: 0, y: 12 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -12 }}
						transition={swift}
						className={cn(
							"inline-flex items-center whitespace-nowrap",
							className,
						)}
					>
						{children}
					</motion.span>
				</AnimatePresence>
			</span>
		</motion.span>
	);
}

export { AnimatedValue };
