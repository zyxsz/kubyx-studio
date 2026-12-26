import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { TickIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
	return (
		<CheckboxPrimitive.Root
			data-slot="checkbox"
			className={cn(
				"peer bg-foreground/4 inset-ring-foreground/20 hover:inset-ring-foreground/40 data-checked:bg-lavender data-checked:text-primary-foreground relative flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[5px] inset-ring transition-colors duration-100 after:absolute after:-inset-2 data-checked:inset-ring-0 data-disabled:opacity-40",
				focusRing,
				className,
			)}
			{...props}
		>
			<CheckboxPrimitive.Indicator data-slot="checkbox-indicator">
				<Icon icon={TickIcon} size={12} strokeWidth={2.6} />
			</CheckboxPrimitive.Indicator>
		</CheckboxPrimitive.Root>
	);
}

export { Checkbox };
