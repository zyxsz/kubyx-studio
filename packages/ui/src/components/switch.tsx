import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";

/** On is lavender-white, like every switch that's on. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
	return (
		<SwitchPrimitive.Root
			data-slot="switch"
			className={cn(
				"peer bg-secondary ease-swift data-checked:bg-lavender flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-150 data-disabled:cursor-default data-disabled:opacity-40",
				focusRing,
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb className="bg-soft ease-swift data-checked:bg-primary-foreground size-2.5 rounded-full transition-[translate,background-color] duration-150 data-checked:translate-x-2.5" />
		</SwitchPrimitive.Root>
	);
}

export { Switch };
