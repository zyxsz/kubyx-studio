import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/**
 * A list that scrolls inside something small, such as a menu. Its slim bar floats over the content, away from the edge
 * and the round corners, so it takes no room. The list fades out where there's more of it.
 */
function ScrollArea({
	className,
	children,
}: {
	/** For the part that scrolls, such as its largest height. */
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<ScrollAreaPrimitive.Root
			data-slot="scroll-area"
			className="group/scroll relative flex min-h-0 flex-col"
		>
			<ScrollAreaPrimitive.Viewport
				tabIndex={-1}
				className={cn(
					"min-h-0 flex-1 scroll-py-7 overscroll-contain outline-none",
					"[mask:linear-gradient(transparent,#000_min(28px,var(--scroll-area-overflow-y-start,0px)),#000_calc(100%-min(28px,var(--scroll-area-overflow-y-end,0px))),transparent)]",
					className,
				)}
			>
				{children}
			</ScrollAreaPrimitive.Viewport>
			<ScrollAreaPrimitive.Scrollbar
				// The area you can grab is wider than what you see.
				className="group/bar z-1 my-3 flex w-2.5 justify-center opacity-50 transition-opacity duration-150 data-hovering:opacity-100 data-scrolling:opacity-100"
			>
				<ScrollAreaPrimitive.Thumb className="before:bg-foreground/28 hover:before:bg-foreground/45 active:before:bg-foreground/55 relative w-full before:absolute before:inset-y-0 before:right-[1.5px] before:w-[3px] before:rounded-full before:transition-[width,background-color] before:duration-150 group-hover/bar:before:w-1" />
			</ScrollAreaPrimitive.Scrollbar>
		</ScrollAreaPrimitive.Root>
	);
}

export { ScrollArea };
