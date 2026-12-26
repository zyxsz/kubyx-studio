import { isLit, smoothstep } from "@kubyx-studio/ui/lib/pixels";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useEffect, useRef } from "react";

const ROWS = 4;
const CELL = 2;

/** A level from 0 to 1 that dissolves into its track. Turns amber near the end. */
function PixelMeter({
	value,
	label,
	className,
}: {
	value: number;
	label: string;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const isHigh = value >= 0.9;

	useEffect(() => {
		const canvas = ref.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context) return;
		const observer = new ResizeObserver(() => {
			const width = Math.max(1, Math.floor(canvas.clientWidth / CELL));
			canvas.width = width;
			canvas.height = ROWS;
			const fill = getComputedStyle(canvas).color;
			const level = Math.min(1, value) * (width + 4);
			for (let y = 0; y < ROWS; y++) {
				for (let x = 0; x < width; x++) {
					const isFilled = isLit(
						(1 - smoothstep(level - 9, level + 5, x)) * 1.05,
						x,
						y,
					);
					if (!isFilled && (x + y) % 2 === 0) continue;
					context.fillStyle = isFilled ? fill : "rgb(220 216 232 / 13%)";
					context.fillRect(x, y, 1, 1);
				}
			}
		});
		observer.observe(canvas);
		return () => observer.disconnect();
	}, [value]);

	return (
		// biome-ignore lint/a11y/useSemanticElements: a native meter can't hold the pixel drawing.
		<div
			data-slot="pixel-meter"
			role="meter"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(value * 100)}
			className={cn(
				"h-2 min-w-0 flex-1",
				isHigh ? "text-warning" : "text-lavender",
				className,
			)}
		>
			<canvas
				key={isHigh ? "high" : "normal"}
				ref={ref}
				className="block h-2 w-full rounded-[2px] [image-rendering:pixelated]"
			/>
		</div>
	);
}

export { PixelMeter };
