import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

function Label({ className, ...props }: React.ComponentProps<"label">) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in, or linked with htmlFor.
		<label
			data-slot="label"
			className={cn(
				"peer-data-disabled:text-faint text-2sm flex cursor-pointer items-center gap-2 select-none has-data-disabled:cursor-default",
				className,
			)}
			{...props}
		/>
	);
}

export { Label };
