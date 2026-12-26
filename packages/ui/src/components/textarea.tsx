import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			className={cn(
				"bg-foreground/7 inset-ring-foreground/12 placeholder:text-soft hover:inset-ring-foreground/20 focus:inset-ring-foreground/40 disabled:text-faint disabled:hover:inset-ring-border aria-invalid:inset-ring-destructive/70 text-2sm field-sizing-content min-h-16 w-full min-w-0 resize-none rounded-lg px-3 py-2 inset-ring transition-shadow duration-100 focus:outline-none",
				className,
			)}
			{...props}
		/>
	);
}

export { Textarea };
