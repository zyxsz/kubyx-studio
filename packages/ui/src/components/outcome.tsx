import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { formatExactDuration } from "@kubyx-studio/ui/lib/duration";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** What's there now that the agent is done. Comes after its last message. */
function Outcome({
	seconds,
	time,
	actions,
	className,
	children,
}: {
	/** How long the agent worked. A turn that only talked has none. */
	seconds?: number;
	/** When it was over. */
	time?: string;
	/** Quiet icon buttons, such as copying the message. */
	actions?: React.ReactNode;
	className?: string;
	/** OutcomeItems. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="outcome"
			className={cn("mb-3.5 flex max-w-[84%] flex-col gap-2", className)}
		>
			{children && <div className="flex flex-wrap gap-2">{children}</div>}
			<div className="text-faint -ml-1.5 flex items-center gap-1 text-xs tabular-nums">
				{actions}
				<span className="pl-1.5">
					{[
						seconds !== undefined &&
							`Finished in ${formatExactDuration(seconds)}`,
						time,
					]
						.filter(Boolean)
						.join(" · ")}
				</span>
			</div>
		</div>
	);
}

/** One result. It opens in the side panel. */
function OutcomeItem({
	icon,
	image,
	aside,
	className,
	children,
	...props
}: React.ComponentProps<"button"> & {
	icon?: IconShape;
	/** A picture of it, instead of an icon. */
	image?: React.ReactNode;
	/** A small detail, such as a DiffStat. */
	aside?: React.ReactNode;
}) {
	return (
		<button
			type="button"
			data-slot="outcome-item"
			className={cn(
				"text-foreground/90 inset-ring-border hover:bg-hover hover:text-foreground hover:inset-ring-foreground/20 active:bg-pressed text-2sm flex h-9 cursor-pointer items-center gap-2 rounded-xl px-3 inset-ring transition-colors duration-100 select-none",
				image && "pl-1.5",
				focusRing,
				className,
			)}
			{...props}
		>
			{image && (
				<span className="relative h-6 w-10 overflow-hidden rounded-md *:size-full *:object-cover after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14">
					{image}
				</span>
			)}
			{icon && <Icon icon={icon} size={15} className="text-soft" />}
			{children}
			{aside}
		</button>
	);
}

export { Outcome, OutcomeItem };
