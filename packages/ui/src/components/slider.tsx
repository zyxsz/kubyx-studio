import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";

/** Picks a number by feel. Show the number beside it. */
function Slider({
	className,
	"aria-label": label,
	...props
}: SliderPrimitive.Root.Props<number>) {
	return (
		<SliderPrimitive.Root
			data-slot="slider"
			className={cn("w-full", className)}
			{...props}
		>
			<SliderPrimitive.Control className="flex h-5 cursor-pointer touch-none items-center select-none">
				<SliderPrimitive.Track className="bg-secondary h-1 w-full rounded-full">
					<SliderPrimitive.Indicator className="bg-lavender rounded-full" />
					<SliderPrimitive.Thumb
						aria-label={label}
						className={cn(
							"bg-foreground size-3.5 rounded-full shadow-[0_1px_3px_rgb(0_0_0/50%)]",
							"has-focus-visible:outline-ring has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
							focusRing,
						)}
					/>
				</SliderPrimitive.Track>
			</SliderPrimitive.Control>
		</SliderPrimitive.Root>
	);
}

export { Slider };
