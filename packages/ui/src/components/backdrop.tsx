import { useAsleep } from "@kubyx-studio/ui/lib/asleep";
import type { ToBackdrop } from "@kubyx-studio/ui/lib/backdrop.worker";
import { onResize } from "@kubyx-studio/ui/lib/on-resize";
import { cellOf, type Scene } from "@kubyx-studio/ui/lib/scenes";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

let worker: Worker | undefined;
let ids = 0;

/** One painter for every background of the app. It has a thread of its own, so the page never waits for it. */
function tell(message: ToBackdrop, transfer: Transferable[] = []) {
	worker ??= new Worker(new URL("../lib/backdrop.worker.ts", import.meta.url), {
		type: "module",
	});
	worker.postMessage(message, transfer);
}

/** Pixels behind the page. It fills its parent, which must be positioned. */
export function Backdrop({
	scene: wanted,
	name,
	className,
}: {
	scene: Scene;
	name: string;
	className?: string;
}) {
	const isAsleep = useAsleep();
	const scene = isAsleep ? { ...wanted, isMoving: false } : wanted;
	const host = React.useRef<HTMLDivElement>(null);
	const id = React.useRef(0);
	const latest = React.useRef(scene);
	const cell = cellOf(scene);

	React.useEffect(() => {
		const box = host.current;
		if (!box) return;
		// Handed over to the painter for good, so each time it's a new one.
		const canvas = document.createElement("canvas");
		// Its own size, made larger. So the picture and its size always change together.
		canvas.style.cssText = `position:absolute;left:0;bottom:0;max-width:none;transform-origin:0 100%;transform:scale(${cell});image-rendering:pixelated`;
		const own = ++ids;
		id.current = own;
		const sizeOf = () => ({
			w: Math.max(1, Math.ceil(box.clientWidth / cell)),
			h: Math.max(1, Math.ceil(box.clientHeight / cell)),
		});
		const first = sizeOf();
		canvas.width = first.w;
		canvas.height = first.h;
		box.append(canvas);
		const offscreen = canvas.transferControlToOffscreen();
		tell(
			{
				type: "add",
				id: own,
				canvas: offscreen,
				scene: latest.current,
				...first,
			},
			[offscreen],
		);
		const stop = onResize(box, () =>
			tell({ type: "resize", id: own, ...sizeOf() }),
		);
		return () => {
			stop();
			tell({ type: "remove", id: own });
			canvas.remove();
		};
	}, [cell]);

	// The same scene in new words isn't worth a message.
	const words = JSON.stringify(scene);
	const told = React.useRef(words);
	React.useEffect(() => {
		latest.current = scene;
		if (told.current === words) return;
		told.current = words;
		tell({ type: "scene", id: id.current, scene });
	});

	return (
		<div
			ref={host}
			aria-hidden="true"
			data-slot={name}
			className={cn(
				"pointer-events-none absolute inset-0 overflow-hidden",
				className,
			)}
		/>
	);
}
