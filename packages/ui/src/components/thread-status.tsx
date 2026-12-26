import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	PixelIcon,
	type PixelIconName,
} from "@kubyx-studio/ui/components/pixel-icon";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { CheckIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** `done` is a Thread that finished and hasn't been opened since. */
type Status = "working" | "needs-you" | "waiting" | "done" | "idle";

const active: Record<
	Exclude<Status, "idle" | "done">,
	{ label: string; icon: PixelIconName; className: string }
> = {
	working: {
		label: "Working",
		icon: "working",
		className: "text-foreground/85",
	},
	"needs-you": {
		label: "Waiting for you",
		icon: "needs-you",
		className: "text-warning",
	},
	waiting: {
		label: "Waiting",
		icon: "waiting",
		className: "text-muted-foreground",
	},
};

/** What a Thread is doing, and for how long. An idle Thread only shows how long ago it was active. */
function ThreadStatus({
	status,
	since,
	className,
	...props
}: React.ComponentProps<"span"> & {
	status: Status;
	/** When this status began, in milliseconds. */
	since: number;
}) {
	const isOver = status === "idle" || status === "done";
	// How long ago something ended only changes by the minute.
	const seconds = useElapsed(since, true, isOver ? 20_000 : 1000);
	const elapsed = formatDuration(seconds);
	const current =
		status === "idle" || status === "done" ? undefined : active[status];
	return (
		<span
			data-slot="thread-status"
			className={cn(
				"text-soft text-2xs flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums",
				current?.className,
				className,
			)}
			{...props}
		>
			{status === "done" && (
				<Icon icon={CheckIcon} size={13} className="text-success" />
			)}
			{current && <PixelIcon name={current.icon} className="-mt-px" />}
			{current ? `${current.label} ${elapsed}` : seconds < 60 ? "now" : elapsed}
		</span>
	);
}

export { type Status as ThreadStatusName, ThreadStatus };
