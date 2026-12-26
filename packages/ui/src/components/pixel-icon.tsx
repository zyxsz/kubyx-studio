import {
	PIXEL_ICON_SIZE,
	PIXEL_ICONS,
	type PixelIconName,
} from "@kubyx-studio/ui/lib/pixels";
import { onTick, prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useEffect, useRef } from "react";

const colors: Record<PixelIconName, string> = {
	todo: "text-muted-foreground",
	working: "text-foreground",
	"needs-you": "text-warning",
	waiting: "text-muted-foreground",
	done: "text-success",
	stopped: "text-faint",
};

/** Draws one frame in the canvas's own text color. */
export function paintPixels(
	canvas: HTMLCanvasElement,
	isOn: (x: number, y: number) => boolean,
) {
	const context = canvas.getContext("2d");
	if (!context) return;
	context.clearRect(0, 0, PIXEL_ICON_SIZE, PIXEL_ICON_SIZE);
	context.fillStyle = getComputedStyle(canvas).color;
	for (let y = 0; y < PIXEL_ICON_SIZE; y++) {
		for (let x = 0; x < PIXEL_ICON_SIZE; x++) {
			if (isOn(x, y)) context.fillRect(x, y, 1, 1);
		}
	}
}

/** Shows what an agent is doing. Always 16 px, so every pixel stays sharp. */
function PixelIcon({
	name,
	label,
	className,
}: {
	name: PixelIconName;
	/** Only needed when there's no text beside the icon. */
	label?: string;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new class can change the color.
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		const { draw, duration, rest } = PIXEL_ICONS[name];
		const paint = (progress: number) => paintPixels(canvas, draw(progress));
		paint(rest);
		if (duration === 0 || prefersReducedMotion()) return;
		return onTick((now) => paint((now % duration) / duration));
	}, [name, className]);

	return (
		<canvas
			ref={ref}
			data-slot="pixel-icon"
			width={PIXEL_ICON_SIZE}
			height={PIXEL_ICON_SIZE}
			role={label ? "img" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
			className={cn(
				"size-4 shrink-0 [image-rendering:pixelated]",
				colors[name],
				className,
			)}
		/>
	);
}

export { PixelIcon, type PixelIconName };
