import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import type * as React from "react";

/** Says what a button with only an icon does. The app's own tooltip, which is there much sooner than the browser's. */
function Tip({
	label,
	side,
	children,
}: {
	label: React.ReactNode;
	side?: "top" | "bottom" | "left" | "right";
	/** The button itself. */
	children: React.ReactElement<Record<string, unknown>>;
}) {
	return (
		<Tooltip>
			<TooltipTrigger delay={150} render={children} />
			<TooltipContent side={side}>{label}</TooltipContent>
		</Tooltip>
	);
}

export { Tip };
