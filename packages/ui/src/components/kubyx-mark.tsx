import { paintPixels } from "@kubyx-studio/ui/components/pixel-icon";
import { KUBYX_PIXELS, PIXEL_ICON_SIZE } from "@kubyx-studio/ui/lib/pixels";
import { onTick, prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useEffect, useRef } from "react";

/** The cube of Kubyx, the app's own agent. Light goes around it while it works. */
function KubyxMark({
	active = false,
	size = PIXEL_ICON_SIZE,
	label,
	className,
}: {
	active?: boolean;
	/** Pixels stay sharpest at 16 and its multiples. */
	size?: number;
	/** Only needed when there's no text beside it. */
	label?: string;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new class can change the color.
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		const { draw, duration, rest } = KUBYX_PIXELS;
		const paint = (progress: number) => paintPixels(canvas, draw(progress));
		paint(rest);
		if (!active || prefersReducedMotion()) return;
		return onTick((now) => paint((now % duration) / duration));
	}, [active, className]);

	return (
		<canvas
			ref={ref}
			data-slot="kubyx-mark"
			width={PIXEL_ICON_SIZE}
			height={PIXEL_ICON_SIZE}
			role={label ? "img" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
			style={{ width: size, height: size }}
			className={cn("shrink-0 [image-rendering:pixelated]", className)}
		/>
	);
}

export { KubyxMark };
