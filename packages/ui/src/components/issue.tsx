import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import {
	BlockedIcon,
	CheckIcon,
	DragIcon,
	InfoIcon,
	InProgressIcon,
	PersonalIcon,
	ReadyIcon,
	TriageIcon,
	WontFixIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type IssueStatus =
	| "needs-triage"
	| "needs-info"
	| "ready-for-agent"
	| "ready-for-human"
	| "in-progress"
	| "done"
	| "wontfix";
type IssuePriority = "urgent" | "high" | "medium" | "low" | "none";

export const issueStatusLooks: Record<
	IssueStatus,
	{ label: string; detail: string; icon: IconShape; className: string }
> = {
	"needs-triage": {
		label: "Needs triage",
		detail: "Nobody looked at it closely yet",
		icon: TriageIcon,
		className: "text-soft",
	},
	"needs-info": {
		label: "Needs info",
		detail: "Waits for a decision from you",
		icon: InfoIcon,
		className: "text-warning",
	},
	"ready-for-agent": {
		label: "Ready for an agent",
		detail: "The spec has all it needs",
		icon: ReadyIcon,
		className: "text-lavender",
	},
	"ready-for-human": {
		label: "Ready for you",
		detail: "Only you can do or judge it",
		icon: PersonalIcon,
		className: "text-warning",
	},
	"in-progress": {
		label: "In progress",
		detail: "Someone is on it",
		icon: InProgressIcon,
		className: "text-foreground",
	},
	done: {
		label: "Done",
		detail: "It works",
		icon: CheckIcon,
		className: "text-success",
	},
	wontfix: {
		label: "Won’t fix",
		detail: "It stays the way it is",
		icon: WontFixIcon,
		className: "text-faint",
	},
};

export const issuePriorityLabels: Record<IssuePriority, string> = {
	urgent: "Urgent",
	high: "High",
	medium: "Medium",
	low: "Low",
	none: "No priority",
};

/** The status as an icon. While an agent works on it right now, it moves. */
function IssueStatusMark({
	status,
	isWorking = false,
	className,
}: {
	status: IssueStatus;
	isWorking?: boolean;
	className?: string;
}) {
	const { icon, label, className: color } = issueStatusLooks[status];
	return (
		<span
			title={label}
			className={cn("grid size-4 shrink-0 place-items-center", className)}
		>
			{isWorking && status === "in-progress" ? (
				<PixelIcon name="working" />
			) : (
				<Icon icon={icon} size={15} className={color} />
			)}
		</span>
	);
}

const levels: Record<IssuePriority, number> = {
	none: 0,
	low: 1,
	medium: 2,
	high: 3,
	urgent: 4,
};

/** Three steps of pixels. The most urgent one is amber. */
function PriorityMark({ priority }: { priority: IssuePriority }) {
	const level = levels[priority];
	return (
		<span
			title={issuePriorityLabels[priority]}
			className="flex h-3 w-3.5 shrink-0 items-end gap-0.5"
		>
			{[1, 2, 3].map((step) => (
				<span
					key={step}
					aria-hidden="true"
					className={cn(
						"w-[3px]",
						level === 4
							? "bg-warning"
							: step <= level
								? "bg-foreground/75"
								: "bg-foreground/15",
					)}
					style={{ height: step * 4 }}
				/>
			))}
		</span>
	);
}

/** One issue in a list. */
function IssueRow({
	number,
	title,
	status,
	priority,
	isWorking = false,
	blockedBy = [],
	aside,
	onOpen,
	onGrab,
}: {
	number: number;
	title: string;
	status: IssueStatus;
	priority: IssuePriority;
	/** An agent works on it right now. */
	isWorking?: boolean;
	/** The numbers of open issues that come first. */
	blockedBy?: number[];
	/** Who's on it. */
	aside?: React.ReactNode;
	onOpen: () => void;
	/** The user begins to move it to another place. */
	onGrab?: (event: React.PointerEvent) => void;
}) {
	const isClosed = status === "done" || status === "wontfix";
	return (
		<div
			data-slot="issue-row"
			className="group/issue hover:bg-hover relative flex h-10.5 items-center gap-2.5 pr-3 pl-6 transition-colors duration-100"
		>
			{onGrab && (
				<span
					onPointerDown={onGrab}
					title="Drag to change the order"
					className="text-faint absolute left-1 z-1 grid h-full w-5 cursor-grab touch-none place-items-center opacity-0 transition-opacity duration-100 group-hover/issue:opacity-100 active:cursor-grabbing"
				>
					<Icon icon={DragIcon} size={13} />
				</span>
			)}
			<PriorityMark priority={priority} />
			<span className="text-soft w-8 shrink-0 text-xs tabular-nums">
				#{number}
			</span>
			<IssueStatusMark status={status} isWorking={isWorking} />
			<button
				type="button"
				onClick={onOpen}
				className={cn(
					// It covers the row, and what's on the right sits above it.
					"min-w-0 cursor-pointer truncate rounded-[5px] text-left text-sm after:absolute after:inset-0",
					isClosed && "text-soft",
					focusRing,
				)}
			>
				{title}
			</button>
			<span className="relative z-1 ml-auto flex min-w-0 shrink-0 items-center gap-2.5">
				{!isClosed && blockedBy.length > 0 && (
					<span className="text-soft flex items-center gap-1 text-xs tabular-nums">
						<Icon icon={BlockedIcon} size={12} />
						{blockedBy.map((other) => `#${other}`).join(", ")}
					</span>
				)}
				{aside}
			</span>
		</div>
	);
}

/** How far along a plan is. */
function PlanProgress({
	done,
	total,
	className,
}: {
	done: number;
	total: number;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"text-soft flex shrink-0 items-center gap-2.5 text-xs tabular-nums",
				className,
			)}
		>
			<PixelMeter
				// Its amber means a limit is near, and that's not what this is.
				value={Math.min(0.89, done / Math.max(1, total))}
				label="Issues that are done"
			/>
			{done}/{total}
		</span>
	);
}

export {
	type IssuePriority,
	IssueRow,
	type IssueStatus,
	IssueStatusMark,
	PlanProgress,
	PriorityMark,
};
