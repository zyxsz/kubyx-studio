import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** A keyboard key. Use `plain` on flat surfaces such as the sidebar and menus. */
function Kbd({
	className,
	plain = false,
	...props
}: React.ComponentProps<"kbd"> & { plain?: boolean }) {
	return (
		<kbd
			data-slot="kbd"
			className={cn(
				"text-soft inline-grid place-items-center font-sans",
				plain
					? "text-xs"
					: "from-foreground/12 to-foreground/6 text-foreground/90 text-2xs h-[18px] min-w-[18px] rounded-[5px] bg-linear-to-b px-[5px] font-medium shadow-[0_1px_1px_rgb(0_0_0/45%),inset_0_0_0_1px_rgb(220_216_232/9%),inset_0_1px_0_rgb(255_255_255/8%)]",
				className,
			)}
			{...props}
		/>
	);
}

function KbdGroup({ className, ...props }: React.ComponentProps<"span">) {
	return (
		<span
			data-slot="kbd-group"
			className={cn("inline-flex items-center gap-[3px]", className)}
			{...props}
		/>
	);
}

export { Kbd, KbdGroup };
