import { Icon } from "@kubyx-studio/ui/components/icon";
import type { IssueStatus } from "@kubyx-studio/ui/components/issue";
import { FeatureIcon, PlanIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const pixels: Record<IssueStatus, string> = {
	done: "bg-lavender",
	"in-progress": "bg-foreground animate-pulse",
	"ready-for-agent": "bg-foreground/22",
	"needs-triage": "bg-foreground/12",
	"needs-info": "bg-warning",
	"ready-for-human": "bg-warning",
	wontfix: "bg-foreground/7",
};

/** One pixel for each issue, in the order they're done. Amber ones wait for the user. */
function PlanPixels({
	statuses,
	className,
}: {
	statuses: IssueStatus[];
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn("flex flex-wrap gap-[3px]", className)}
		>
			{statuses.map((status, index) => (
				<span
					key={index}
					className={cn("size-2 rounded-[2px]", pixels[status])}
				/>
			))}
		</span>
	);
}

/** A plan at a glance, for an overview of many. */
function PlanCard({
	title,
	kind,
	brief,
	statuses,
	next,
	agents,
	onOpen,
	children,
}: {
	title: string;
	kind: "feature" | "work";
	/** The first words of its brief. */
	brief?: string;
	/** Of its issues, in order. */
	statuses: IssueStatus[];
	/** What comes next, or why nothing does. */
	next: React.ReactNode;
	/** Who works on it right now. */
	agents?: React.ReactNode;
	onOpen: () => void;
	/** A button that shows while you point at it. */
	children?: React.ReactNode;
}) {
	const done = statuses.filter(
		(status) => status === "done" || status === "wontfix",
	).length;
	return (
		<article
			data-slot="plan-card"
			className="group/plan inset-ring-divider hover:inset-ring-border relative flex min-h-38 flex-col rounded-2xl bg-[#1c1b20] p-4 inset-ring transition-[background-color,box-shadow] duration-150 hover:bg-[#201f25]"
		>
			<header className="flex h-6 items-center gap-2.5">
				<Icon
					icon={kind === "feature" ? FeatureIcon : PlanIcon}
					size={16}
					className="text-muted-foreground shrink-0"
				/>
				<button
					type="button"
					onClick={onOpen}
					className={cn(
						"min-w-0 flex-1 cursor-pointer truncate rounded-[5px] text-left text-sm font-medium after:absolute after:inset-0 after:rounded-2xl",
						focusRing,
					)}
				>
					{title}
				</button>
				<span className="relative z-1 flex shrink-0 items-center gap-1.5">
					{agents}
				</span>
			</header>
			<p className="text-muted-foreground text-2sm line-clamp-2 min-h-[2lh] pt-1.5 text-pretty">
				{brief}
			</p>
			<div className="mt-auto flex items-end gap-3 pt-3.5">
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<PlanPixels statuses={statuses} />
					<p className="text-soft flex min-w-0 items-center gap-2 text-xs tabular-nums">
						<span className="shrink-0">
							{statuses.length === 0
								? "No issues yet"
								: `${done} of ${statuses.length}`}
						</span>
						<span className="min-w-0 truncate">{next}</span>
					</p>
				</div>
				{children && (
					<div className="relative z-1 shrink-0 opacity-0 transition-opacity duration-100 group-focus-within/plan:opacity-100 group-hover/plan:opacity-100">
						{children}
					</div>
				)}
			</div>
		</article>
	);
}

export { PlanCard, PlanPixels };
