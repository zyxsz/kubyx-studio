import { Backdrop } from "@kubyx-studio/ui/components/backdrop";
import type {
	LightOptions,
	LightSource,
} from "@kubyx-studio/ui/lib/pixel-light";
import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";

/**
 * Soft light behind the interface, drawn as dithered pixels. It fills its parent, which must be positioned.
 * Set `active` while an agent works: the light drifts, and holds still otherwise.
 */
function PixelLight({
	active = false,
	className,
	...options
}: LightOptions & { active?: boolean; className?: string }) {
	return (
		<Backdrop
			name="pixel-light"
			className={className}
			scene={{
				kind: "light",
				options,
				isMoving: active && !prefersReducedMotion(),
			}}
		/>
	);
}

export { type LightSource, PixelLight };
