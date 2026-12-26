import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { WindowControls } from "@kubyx-studio/ui/components/window-controls";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type { Shape } from "@kubyx-studio/viewer/world/shapes";
import type { Way } from "@kubyx-studio/viewer/world/world";
import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";
import { windowActions } from "@/lib/desktop";
import { WorldView } from "./world-view";

/** The whole window for one question after the other: words on the left, and the cubes beside them. */
export function Stage({
	step,
	stepKey = step,
	direction,
	shape,
	way,
	seconds,
	isCenter = false,
	opening,
	onOpen,
	isWide = false,
	footer,
	children,
}: {
	step: string;
	/** Changes whenever the words come in anew. */
	stepKey?: string;
	/** 1 goes on, and -1 goes back. */
	direction: number;
	shape: Shape;
	/** What the cubes form on their way to this step. */
	way: Way;
	seconds: number;
	/** Everything stands in the middle, with the cubes above. */
	isCenter?: boolean;
	opening?: Shape;
	onOpen?: () => void;
	/** More room for the words. */
	isWide?: boolean;
	footer?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="relative flex h-dvh flex-col overflow-hidden bg-[#131216]">
			<PixelLight
				active
				className={cn(
					"transition-opacity duration-[1.6s]",
					opening && "opacity-0",
				)}
				motes={50}
				sources={[
					{ type: "horizon", x: isCenter ? 0.5 : 0.66 },
					{ type: "pool", x: isCenter ? 0.5 : 0.7, y: 0.4 },
					{ type: "beam", x: 0.9, width: 60 },
				]}
			/>
			<WorldView
				shape={shape}
				cell={2}
				scene={step}
				way={way}
				opening={opening}
				onOpen={onOpen}
				right={isCenter ? 0 : isWide ? 0.23 : 0.2}
				up={isCenter ? 0.13 : 0.01}
				zoom={isCenter ? 1 : isWide ? 0.82 : 0.9}
				seconds={seconds}
				className="absolute inset-0"
			/>
			{/* Only the top moves the window, so nothing happens to it when someone plays with the cubes. */}
			<div
				data-tauri-drag-region
				className="absolute inset-x-0 top-0 z-10 h-11"
			/>
			<WindowControls
				{...windowActions}
				className="absolute top-0 right-0 z-10"
			/>
			<main
				className={cn(
					"relative flex min-h-0 flex-1 flex-col",
					isCenter
						? "items-center justify-end pb-[12vh] text-center"
						: cn(
								"justify-center pl-[max(40px,6vw)]",
								isWide ? "w-[min(620px,52vw)]" : "w-[min(540px,46vw)]",
							),
				)}
			>
				<AnimatePresence mode="popLayout" initial={false} custom={direction}>
					<motion.div
						key={stepKey}
						exit={{
							opacity: 0,
							x: isCenter ? 0 : direction * -40,
							transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
						}}
						className={cn(
							"welcome-step flex min-h-0 flex-col gap-5",
							isCenter && "items-center",
						)}
					>
						{children}
					</motion.div>
				</AnimatePresence>
			</main>
			{footer && (
				<footer className="relative flex h-24 shrink-0 items-center gap-2 pr-10 pl-[max(40px,6vw)]">
					{footer}
				</footer>
			)}
		</div>
	);
}

/** How far someone is, one small cube for each part. */
export function Progress({
	parts,
	at,
	label,
}: {
	parts: readonly string[];
	at: number;
	label: string;
}) {
	return (
		<ol aria-label={label} className="ml-auto flex gap-1.5">
			{parts.map((part, index) => (
				<li
					key={part}
					aria-current={index === at ? "step" : undefined}
					className={cn(
						"size-2 rounded-[2px] transition-colors duration-300",
						index < at
							? "bg-lavender/45"
							: index === at
								? "bg-foreground"
								: "bg-foreground/12",
					)}
				/>
			))}
		</ol>
	);
}
