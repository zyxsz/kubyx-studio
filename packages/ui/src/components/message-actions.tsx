import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import type * as React from "react";

/** A quiet button that does something with one message. Its name shows when you point at it. */
function MessageAction({
	icon,
	label,
	...props
}: Omit<React.ComponentProps<typeof Button>, "children"> & {
	icon: IconShape;
	label: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={label}
						// Text that's selected in the message stays selected.
						onMouseDown={(event) => event.preventDefault()}
						{...props}
					/>
				}
			>
				<Icon icon={icon} size={14} />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

export { MessageAction };
