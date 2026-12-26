import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** For waiting on anything that isn't an agent. An agent at work uses PixelIcon. Resize it with a size class. */
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<svg
			data-slot="spinner"
			role="status"
			aria-label="Loading"
			viewBox="0 0 24 24"
			fill="none"
			strokeWidth="2.6"
			className={cn(
				"size-4 shrink-0 animate-spin [animation-duration:800ms]",
				className,
			)}
			{...props}
		>
			<circle cx="12" cy="12" r="9.5" stroke="currentColor" opacity="0.16" />
			<path
				d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5"
				stroke="currentColor"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export { Spinner };
