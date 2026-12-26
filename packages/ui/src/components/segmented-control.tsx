import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { motion } from "motion/react";
import * as React from "react";

const SegmentContext = React.createContext<{ value: unknown; id: string }>({
	value: undefined,
	id: "",
});

/** Picks exactly one of a few views. The highlight slides to the one you choose. */
function SegmentedControl<Value extends string>({
	value,
	className,
	...props
}: RadioGroup.Props<Value> & { value: Value }) {
	const id = React.useId();
	return (
		<SegmentContext value={{ value, id }}>
			<RadioGroup
				data-slot="segmented-control"
				value={value}
				className={cn("flex w-fit rounded-full bg-black/40 p-0.5", className)}
				{...props}
			/>
		</SegmentContext>
	);
}

function SegmentedControlItem({
	value,
	className,
	children,
	...props
}: Radio.Root.Props) {
	const group = React.useContext(SegmentContext);
	return (
		<Radio.Root
			data-slot="segmented-control-item"
			value={value}
			className={cn(
				"text-muted-foreground hover:text-foreground data-checked:text-foreground data-disabled:text-faint relative isolate flex h-6 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-medium transition-colors duration-150 select-none data-disabled:cursor-default",
				focusRing,
				className,
			)}
			{...props}
		>
			{group.value === value && (
				<motion.span
					layoutId={group.id}
					transition={spring}
					className="bg-secondary absolute inset-0 -z-1"
					style={{ borderRadius: 999 }}
				/>
			)}
			{children}
		</Radio.Root>
	);
}

export { SegmentedControl, SegmentedControlItem };
