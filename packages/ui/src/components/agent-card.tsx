import { Icon } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	AgentIcon,
	type Provider,
} from "@kubyx-studio/ui/components/provider-icon";
import { ScheduleIcon, SteerIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";

/** The round badge of an agent. */
function AgentBadge({
	provider,
	isKubyx,
	className,
}: {
	provider: Provider;
	isKubyx?: boolean;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"bg-foreground/8 inset-ring-foreground/6 grid size-7 shrink-0 place-items-center rounded-full inset-ring",
				className,
			)}
		>
			<AgentIcon
				provider={provider}
				isKubyx={isKubyx}
				size={15}
				className="text-foreground/85"
			/>
		</span>
	);
}

/** A message that an agent wrote to another one. It's outlined, so it never looks like one of the user's. */
function AgentTask({
	provider,
	isKubyx,
	from,
	steered = false,
	isScheduled = false,
	children,
}: {
	provider: Provider;
	isKubyx?: boolean;
	/** Who wrote it, such as "Opus 5.6". */
	from: string;
	/** It redirected the agent while it was working. */
	steered?: boolean;
	/** Nobody wrote it just now: it came by itself, and `from` is its name. */
	isScheduled?: boolean;
	/** Markdown. */
	children: string;
}) {
	return (
		<article
			data-slot="agent-task"
			className="bg-card inset-ring-foreground/9 mt-4.5 mb-1 w-full overflow-hidden rounded-2xl inset-ring first:mt-0"
		>
			<header className="border-foreground/7 text-2sm flex items-center gap-2.5 border-b px-3 py-2">
				{isScheduled ? (
					<span className="bg-foreground/8 inset-ring-foreground/6 grid size-6 shrink-0 place-items-center rounded-full inset-ring">
						<Icon icon={ScheduleIcon} size={14} />
					</span>
				) : (
					<AgentBadge
						provider={provider}
						isKubyx={isKubyx}
						className="size-6"
					/>
				)}
				<span className="min-w-0 truncate">
					<span className="text-muted-foreground">
						{isScheduled
							? "Scheduled task: "
							: steered
								? "New instructions from "
								: "Task from "}
					</span>
					<span className="font-medium">{from}</span>
				</span>
				{steered && (
					<span className="text-soft ml-auto flex shrink-0 items-center gap-1 text-xs">
						<Icon icon={SteerIcon} size={12} />
						Steered
					</span>
				)}
			</header>
			{/* A long task scrolls by itself, so the answers stay close. */}
			<div className="max-h-60 overflow-y-auto px-3.5 py-3">
				<Markdown className="text-prose text-2sm">{children}</Markdown>
			</div>
		</article>
	);
}

export { AgentBadge, AgentTask };
