import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** Pictures side by side, such as before and after. They arrive one after another when a step opens. */
function Compare({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="compare"
			className={cn("grid auto-cols-fr grid-flow-col gap-2", className)}
			{...props}
		/>
	);
}

function CompareItem({
	label,
	className,
	children,
	...props
}: React.ComponentProps<"figure"> & { label: string }) {
	return (
		<figure
			data-slot="compare-item"
			data-motion-piece=""
			className={cn(
				"relative h-28 overflow-hidden rounded-lg *:not-[figcaption]:size-full *:not-[figcaption]:object-cover after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14",
				className,
			)}
			{...props}
		>
			{children}
			<figcaption className="text-2xs absolute bottom-[7px] left-[7px] rounded-full bg-[#131216]/82 px-[7px] py-px font-medium text-white">
				{label}
			</figcaption>
		</figure>
	);
}

export { Compare, CompareItem };
