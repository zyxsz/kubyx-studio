import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { DropdownMenuContent } from "@kubyx-studio/ui/components/dropdown-menu";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** Opens where you right-click. Its items are the same as in a DropdownMenu. */
function ContextMenu(props: ContextMenuPrimitive.Root.Props) {
	return <ContextMenuPrimitive.Root {...props} />;
}

/** What can be right-clicked. It stays marked while its menu is open. */
function ContextMenuTrigger({
	className,
	...props
}: ContextMenuPrimitive.Trigger.Props) {
	return (
		<ContextMenuPrimitive.Trigger
			data-slot="context-menu-trigger"
			className={cn(
				"data-popup-open:bg-hover rounded-[9px] transition-colors duration-100",
				className,
			)}
			{...props}
		/>
	);
}

function ContextMenuContent({
	sideOffset = 2,
	...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
	return <DropdownMenuContent sideOffset={sideOffset} {...props} />;
}

export { ContextMenu, ContextMenuContent, ContextMenuTrigger };
