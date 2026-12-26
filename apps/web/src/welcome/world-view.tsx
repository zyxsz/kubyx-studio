import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type { Shape } from "@kubyx-studio/viewer/world/shapes";
import type { Way, World } from "@kubyx-studio/viewer/world/world";
import * as React from "react";

/** The cubes, as large as their parent. They become another shape whenever it changes. */
export function WorldView({
	shape,
	right = 0,
	up = 0,
	zoom = 1,
	cell = 3,
	seconds = 1.5,
	scene,
	way,
	opening,
	onOpen,
	className,
}: {
	shape: Shape;
	/** Where they stand, from the middle, as a part of the view. */
	right?: number;
	up?: number;
	zoom?: number;
	/** How many pixels of the screen one of theirs covers. */
	cell?: number;
	/** How long they take to become something else. */
	seconds?: number;
	/** Whenever this changes, the cubes form something on their way to the next shape: the `way`. */
	scene?: string;
	way?: Way;
	/** What's there first, before it bursts into the shape. Any click or key skips that. */
	opening?: Shape;
	onOpen?: () => void;
	className?: string;
}) {
	const box = React.useRef<HTMLDivElement>(null);
	const world = React.useRef<World>(null);
	const latest = React.useRef({ shape, right, up, zoom, seconds, way, onOpen });
	latest.current = { shape, right, up, zoom, seconds, way, onOpen };
	const first = React.useRef(opening);
	const seen = React.useRef(scene);
	const isOpening = React.useRef(Boolean(opening));
	React.useEffect(() => {
		const element = box.current;
		if (!element) return;
		let isGone = false;
		let stop = () => {};
		// It's large, and only needed here.
		void import("@kubyx-studio/viewer/world/world").then(({ World }) => {
			if (isGone) return;
			const canvas = document.createElement("canvas");
			canvas.className = "size-full [image-rendering:pixelated]";
			element.append(canvas);
			const { shape, right, up, zoom } = latest.current;
			let one: World;
			try {
				one = new World(canvas, first.current ?? shape, {
					cell,
					seconds: first.current && 0.8,
					isStill: prefersReducedMotion(),
				});
			} catch {
				// Without a graphics card there are only words.
				canvas.remove();
				latest.current.onOpen?.();
				return;
			}
			world.current = one;
			one.place(right, up, zoom, true);
			const fit = () => one.resize(element.clientWidth, element.clientHeight);
			fit();
			const watch = new ResizeObserver(fit);
			watch.observe(element);
			const point = ({ clientX, clientY }: PointerEvent) =>
				one.point(
					(clientX / innerWidth) * 2 - 1,
					(clientY / innerHeight) * 2 - 1,
				);
			window.addEventListener("pointermove", point, { passive: true });
			if (!prefersReducedMotion()) one.start();
			const burst = () => {
				if (!isOpening.current) return;
				isOpening.current = false;
				one.become(latest.current.shape, 3, "galaxy", true);
			};
			const skip = () => {
				burst();
				one.hurry();
				open();
			};
			const open = () => {
				stopSkipping();
				latest.current.onOpen?.();
			};
			const stopSkipping = () => {
				for (const timer of timers) clearTimeout(timer);
				window.removeEventListener("pointerdown", skip);
				window.removeEventListener("keydown", skip);
			};
			const timers: ReturnType<typeof setTimeout>[] = [];
			if (first.current && isOpening.current) {
				if (prefersReducedMotion()) skip();
				else {
					timers.push(setTimeout(burst, 1300), setTimeout(open, 3300));
					window.addEventListener("pointerdown", skip);
					window.addEventListener("keydown", skip);
				}
			}
			stop = () => {
				stopSkipping();
				watch.disconnect();
				window.removeEventListener("pointermove", point);
				one.dispose();
				canvas.remove();
				world.current = null;
			};
		});
		return () => {
			isGone = true;
			stop();
		};
	}, [cell]);
	React.useEffect(() => {
		const { seconds, way } = latest.current;
		const isNew = seen.current !== scene;
		seen.current = scene;
		if (!isOpening.current)
			world.current?.become(shape, seconds, isNew ? way : undefined);
	}, [shape, scene]);
	React.useEffect(() => {
		world.current?.place(right, up, zoom);
	}, [right, up, zoom]);
	return (
		<div
			ref={box}
			aria-hidden="true"
			data-slot="world"
			className={cn("pointer-events-none overflow-hidden", className)}
		/>
	);
}
