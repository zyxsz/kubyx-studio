import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/**
 * The way something takes, such as a place's: from the files, through Studio, to the players. Each stop says how far it is,
 * and what can be done right there.
 */
function Journey({ className, ...props }: React.ComponentProps<"ol">) {
	return (
		<ol
			data-slot="journey"
			className={cn("grid auto-cols-fr grid-flow-col", className)}
			{...props}
		/>
	);
}

function JourneyStop({
	icon,
	name,
	isOn = false,
	way,
	title,
	detail,
	tone = "quiet",
	children,
}: {
	icon: IconShape;
	/** What the stop is, such as "Studio". */
	name: string;
	/** Something is there right now. */
	isOn?: boolean;
	/** The way to the next stop. The last one has none. `moving`: something is on its way. */
	way?: "off" | "on" | "moving";
	/** How it stands there. */
	title: React.ReactNode;
	detail?: React.ReactNode;
	tone?: "quiet" | "warning";
	/** What can be done there. */
	children?: React.ReactNode;
}) {
	return (
		<li
			data-slot="journey-stop"
			className="flex min-w-0 flex-col pr-3 last:pr-0"
		>
			<span className="flex h-7 items-center gap-2.5">
				<span
					className={cn(
						"grid size-7 shrink-0 place-items-center rounded-[9px] transition-colors duration-200",
						isOn
							? "bg-lavender text-primary-foreground"
							: "bg-foreground/7 text-muted-foreground",
					)}
				>
					<Icon icon={icon} size={15} />
				</span>
				<span className="text-soft text-xs">{name}</span>
				{way && (
					<span
						aria-hidden="true"
						data-way={way}
						className={cn(
							"journey-way h-[3px] min-w-4 flex-1",
							way === "off" ? "text-foreground/14" : "text-lavender/75",
						)}
					/>
				)}
			</span>
			<span className="text-2sm mt-2.5 min-w-0 truncate pr-2 font-medium">
				{title}
			</span>
			{detail && (
				<span
					className={cn(
						"min-w-0 pt-0.5 pr-2 text-xs text-pretty",
						tone === "warning" ? "text-warning" : "text-soft",
					)}
				>
					{detail}
				</span>
			)}
			{children && (
				<span className="mt-auto flex items-center gap-1 pt-3">{children}</span>
			)}
		</li>
	);
}

export { Journey, JourneyStop };
