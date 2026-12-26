import { onTick, prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

const ROUND = 2200;

/**
 * Words with a light that passes over them, for what happens right now. The light moves with the clock of the pixels: as a
 * CSS animation it would keep the whole page busy, with every frame the screen can show.
 */
function Shine({
	active = true,
	className,
	...props
}: React.ComponentProps<"span"> & { active?: boolean }) {
	const text = React.useRef<HTMLSpanElement>(null);
	React.useEffect(() => {
		if (!active || prefersReducedMotion()) return;
		return onTick((now) => {
			if (!text.current) return;
			const at = 130 - ((now % ROUND) / ROUND) * 160;
			text.current.style.backgroundPosition = `${at.toFixed(1)}% 0`;
		});
	}, [active]);
	return (
		<span
			ref={text}
			className={cn(active && "text-shine", className)}
			{...props}
		/>
	);
}

export { Shine };
