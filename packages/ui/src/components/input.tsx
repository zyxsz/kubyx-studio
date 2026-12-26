import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

function Input({ className, ...props }: React.ComponentProps<"input">) {
	return (
		<InputPrimitive
			data-slot="input"
			className={cn(
				"bg-foreground/7 inset-ring-foreground/12 placeholder:text-soft hover:inset-ring-foreground/20 focus:inset-ring-foreground/40 disabled:text-faint disabled:hover:inset-ring-border aria-invalid:inset-ring-destructive/70 text-2sm h-8 w-full min-w-0 rounded-lg px-3 inset-ring transition-shadow duration-100 focus:outline-none",
				className,
			)}
			{...props}
		/>
	);
}

export { Input };
