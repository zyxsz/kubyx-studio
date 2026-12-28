import { useMediaQuery } from "@kubyx-studio/ui/hooks/use-media-query";
import { glide } from "@kubyx-studio/ui/lib/conversation-motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion, type Transition } from "motion/react";
import * as React from "react";

const DURATION = 260;
const slide: Transition = { duration: DURATION / 1000, ease: [0.2, 0, 0, 1] };

/** Where the header's content stops: before the window buttons, unless the side panel sits under them. */
const HEADER_END = { controls: 218, panel: 10 };

/**
 * The side panel takes a part of the window, so it shrinks and grows with it. It can be made wider or narrower, but the
 * Thread always keeps enough room. Everything else is in pixels.
 */
const PANEL = { min: 360, normal: 0.34, thread: 440, sidebar: 264, rail: 72 };
/** A little wider than the sidebar, so a command or a title fits. */
const ASIDE = 304;
/** With less, the buttons of the message box don't fit beside each other. */
const ASIDE_THREAD = 560;
/** The narrowest window that has room for it beside the Thread. */
export const slimRoom = (sidebarOpen: boolean) =>
	PANEL.rail + (sidebarOpen ? PANEL.sidebar : 0) + ASIDE + 10 + ASIDE_THREAD;

/**
 * The whole window: rail, sidebar, Thread and side panel. Below 1200 px, the panel covers the Thread instead of sitting beside it.
 * Opening or closing a side changes the layout once, and marked parts (`data-glide`) glide to their new place, so text never shivers.
 */
function AppFrame({
	rail,
	sidebar,
	sidebarOpen,
	header,
	panel,
	aside,
	panelWidth = PANEL.normal,
	onPanelWidthChange,
	windowControls,
	backdrop,
	children,
}: {
	/** At the edge, also while the sidebar is hidden. */
	rail: React.ReactNode;
	sidebar: React.ReactNode;
	sidebarOpen: boolean;
	header: React.ReactNode;
	/** A SidePanel, or nothing. */
	panel?: React.ReactNode;
	/** A slim card in the panel's place, while there's no panel. */
	aside?: React.ReactNode;
	/** Its part of the window's width, from 0 to 1. */
	panelWidth?: number;
	/** Lets the user drag its edge. */
	onPanelWidthChange?: (width: number) => void;
	/** The window's own buttons, and what belongs beside them. */
	windowControls: React.ReactNode;
	/** A PixelLight behind everything. */
	backdrop?: React.ReactNode;
	children: React.ReactNode;
}) {
	const isWide = useMediaQuery("(min-width: 1200px)");
	const hasAside = !panel && Boolean(aside);
	// It's slim, so it fits beside the Thread in windows where the panel wouldn't.
	const hasSlimRoom = useMediaQuery(`(min-width: ${slimRoom(sidebarOpen)}px)`);
	const isBeside = (isWide && Boolean(panel)) || (hasSlimRoom && hasAside);
	const [isDragging, setIsDragging] = React.useState(false);
	const room = `calc(100vw - ${PANEL.thread + PANEL.rail + (sidebarOpen ? PANEL.sidebar : 0) + 10}px)`;
	const widthOf = (part: number) =>
		`max(${PANEL.min}px, min(${part * 100}vw, ${room}))`;
	const width = hasAside ? `${ASIDE}px` : widthOf(panelWidth);
	/** The panel, and the empty space behind it that keeps the Thread away. */
	const side = React.useRef<HTMLDivElement>(null);
	const space = React.useRef<HTMLDivElement>(null);
	const dragged = React.useRef(panelWidth);
	const headerEnd = isBeside ? HEADER_END.panel : HEADER_END.controls;
	const main = React.useRef<HTMLElement>(null);
	const edges = React.useRef<{ left: number; right: number; end: number }>(
		undefined,
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: only a side opening or closing should move things.
	React.useLayoutEffect(() => {
		if (!main.current) return;
		const { left, right } = main.current.getBoundingClientRect();
		const before = edges.current;
		edges.current = { left, right, end: right - headerEnd };
		if (!before) return;
		const distance = {
			start: before.left - left,
			center: (before.left + before.right - left - right) / 2,
			end: before.end - edges.current.end,
		};
		for (const item of main.current.querySelectorAll<HTMLElement>(
			"[data-glide]",
		)) {
			const x = distance[item.dataset.glide as keyof typeof distance];
			glide(
				item,
				{ x },
				{ duration: DURATION, easing: "cubic-bezier(0.2, 0, 0, 1)" },
			);
		}
	}, [sidebarOpen, isBeside, hasAside]);

	React.useEffect(() => {
		if (!main.current) return;
		const resizes = new ResizeObserver(() => {
			if (!main.current) return;
			const { left, right } = main.current.getBoundingClientRect();
			edges.current = { left, right, end: right - headerEnd };
		});
		resizes.observe(main.current);
		return () => resizes.disconnect();
	}, [headerEnd]);

	return (
		<div
			data-slot="app-frame"
			className="bg-background relative flex h-dvh min-h-160 min-w-240 overflow-hidden"
		>
			{backdrop}
			<div className="relative z-3 w-18 shrink-0">{rail}</div>
			<div className={cn("relative z-2 shrink-0", sidebarOpen && "w-66")}>
				<AnimatePresence initial={false}>
					{sidebarOpen && (
						<motion.div
							initial={{ x: "-100%" }}
							animate={{ x: 0 }}
							exit={{ x: "-100%" }}
							transition={slide}
							className="absolute inset-y-0 left-0 w-66"
						>
							{sidebar}
						</motion.div>
					)}
				</AnimatePresence>
			</div>
			<main ref={main} className="relative flex min-w-0 flex-1 flex-col">
				<header
					// Dragging it moves the window.
					data-tauri-drag-region
					className="@container relative z-3 flex h-11 shrink-0 items-center gap-2 pl-3.5"
					style={{ paddingRight: headerEnd }}
				>
					{header}
				</header>
				{children}
			</main>
			{isBeside && (
				<div
					ref={space}
					data-tauri-drag-region
					className="h-11 shrink-0"
					style={{ width: `calc(${width} + 10px)` }}
				/>
			)}
			<AnimatePresence initial={false}>
				{hasAside && (
					<motion.div
						key="aside"
						initial={{ x: 40, opacity: 0 }}
						animate={{ x: 0, opacity: 1 }}
						exit={{ x: 40, opacity: 0 }}
						transition={slide}
						style={{ width: ASIDE }}
						className={cn(
							"absolute top-11 right-2.5 bottom-2.5 z-10 flex",
							!hasSlimRoom && "shadow-dialog rounded-[17px] bg-[#1b1a1f]",
						)}
					>
						{aside}
					</motion.div>
				)}
			</AnimatePresence>
			<AnimatePresence initial={false}>
				{panel && (
					<motion.div
						ref={side}
						initial={{ x: 40, opacity: 0 }}
						animate={{ x: 0, opacity: 1 }}
						exit={{ x: 40, opacity: 0 }}
						transition={slide}
						style={{ width }}
						className={cn(
							"absolute top-11 right-2.5 bottom-2.5 z-10 flex *:data-[slot=side-panel]:flex-1",
							!isWide &&
								// Nothing shows through: the Thread is right behind it.
								"shadow-dialog rounded-[17px] bg-[#1b1a1f]",
						)}
					>
						{panel}
						{onPanelWidthChange && (
							// biome-ignore lint/a11y/noStaticElementInteractions: the panel also works without resizing it.
							<div
								data-dragging={isDragging || undefined}
								onPointerDown={(event) => {
									event.currentTarget.setPointerCapture(event.pointerId);
									dragged.current = panelWidth;
									setIsDragging(true);
								}}
								onPointerMove={(event) => {
									if (!isDragging) return;
									// Only the page moves along. The rest of the app hears about it once it's let go.
									dragged.current =
										Math.max(
											PANEL.min,
											window.innerWidth - 10 - event.clientX,
										) / window.innerWidth;
									const wide = widthOf(dragged.current);
									if (side.current) side.current.style.width = wide;
									if (space.current) {
										space.current.style.width = `calc(${wide} + 10px)`;
									}
								}}
								onLostPointerCapture={() => {
									setIsDragging(false);
									if (dragged.current !== panelWidth) {
										onPanelWidthChange(dragged.current);
									}
								}}
								onDoubleClick={() => onPanelWidthChange(PANEL.normal)}
								className="after:bg-lavender/60 absolute inset-y-4 -left-2 z-10 w-3 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1 after:w-0.5 after:rounded-full after:opacity-0 after:transition-opacity after:duration-150 hover:after:opacity-100 data-dragging:after:opacity-100"
							/>
						)}
					</motion.div>
				)}
			</AnimatePresence>
			<div className="absolute top-0 right-0 z-20 flex items-center">
				{windowControls}
			</div>
		</div>
	);
}

export { AppFrame };
