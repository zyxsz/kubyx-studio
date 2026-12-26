import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	PixelIcon,
	type PixelIconName,
} from "@kubyx-studio/ui/components/pixel-icon";
import { AlertIcon, AsleepIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type StudioState =
	"waiting" | "starting" | "ready" | "playing" | "asleep" | "crashed";

const states: Record<
	StudioState,
	{ label: string; icon?: PixelIconName; className?: string }
> = {
	waiting: { label: "Waiting", icon: "waiting" },
	starting: { label: "Opening", icon: "working" },
	ready: { label: "Ready" },
	playing: {
		label: "Playing",
		icon: "working",
		className: "text-foreground/85",
	},
	asleep: { label: "Asleep" },
	crashed: { label: "Stopped", className: "text-destructive" },
};

/** What one Roblox Studio is doing. */
function StudioStatus({
	state,
	className,
	...props
}: React.ComponentProps<"span"> & { state: StudioState }) {
	const { label, icon, className: own } = states[state];
	return (
		<span
			data-slot="studio-status"
			className={cn(
				"text-muted-foreground flex items-center gap-1.5 text-xs whitespace-nowrap",
				own,
				className,
			)}
			{...props}
		>
			<span className="grid size-4 shrink-0 place-items-center">
				{icon ? (
					<PixelIcon name={icon} />
				) : state === "ready" ? (
					<span className="bg-success size-[7px] rounded-full" />
				) : (
					<Icon icon={state === "asleep" ? AsleepIcon : AlertIcon} size={14} />
				)}
			</span>
			{label}
		</span>
	);
}

/** The Studio a Thread works in, for its title bar. It leads to the page with all Studios. */
function StudioLink({
	name,
	state,
	className,
	...props
}: React.ComponentProps<"button"> & { name: string; state: StudioState }) {
	return (
		<button
			type="button"
			data-slot="studio-link"
			className={cn(
				"hover:bg-hover flex h-7 max-w-60 cursor-pointer items-center gap-1.5 rounded-[9px] px-2 text-xs transition-colors duration-100",
				focusRing,
				className,
			)}
			{...props}
		>
			<span className="text-foreground/85 min-w-0 truncate">{name}</span>
			<StudioStatus state={state} />
		</button>
	);
}

export { StudioLink, type StudioState, StudioStatus };
