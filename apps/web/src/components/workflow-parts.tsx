import type { WorkflowRun, WorkflowRunStep } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	ArrowDownIcon,
	MinimizeIcon,
	TickIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { stepAt } from "@/lib/workflows";

type State = WorkflowRunStep["state"];

/** One short bar for each step. */
export function StepBars({
	steps,
	isActive,
	className,
}: {
	steps: { state: State }[];
	/** The agent is at it right now. */
	isActive: boolean;
	className?: string;
}) {
	return (
		<span aria-hidden="true" className={cn("flex gap-1", className)}>
			{steps.map(({ state }, index) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: the steps never change places.
					key={index}
					className={cn(
						"bg-foreground/12 h-1 min-w-1 flex-1 overflow-hidden rounded-full transition-colors duration-300",
						state === "done" && "bg-lavender",
						state === "skipped" && "bg-foreground/28",
						state === "running" && "bg-lavender/45",
						state === "running" && isActive && "animate-pulse",
					)}
				/>
			))}
		</span>
	);
}

/** The number of a step, or how it went. */
export function StepNode({
	number,
	state,
	isActive = false,
}: {
	number: number;
	/** Without one, it's only a plan. */
	state?: State;
	isActive?: boolean;
}) {
	return (
		<span
			className={cn(
				"relative z-1 grid size-6 shrink-0 place-items-center rounded-full bg-[#2b2930] text-xs font-medium tabular-nums transition-colors duration-200",
				state === "waiting" && "text-soft",
				state === "done" && "bg-lavender text-[#1b1a1f]",
				state === "skipped" && "text-soft",
				state === "running" && "inset-ring-lavender inset-ring-[1.5px]",
			)}
		>
			{state === "done" ? (
				<Icon icon={TickIcon} size={14} strokeWidth={2.4} />
			) : state === "skipped" ? (
				<Icon icon={MinimizeIcon} size={12} />
			) : state === "running" && isActive ? (
				<PixelIcon name="working" />
			) : (
				number
			)}
		</span>
	);
}

/** The line that ties a step to the next one. */
export const threadLine =
	"not-last:before:absolute not-last:before:top-6 not-last:before:bottom-0 not-last:before:left-[11.5px] not-last:before:w-px not-last:before:bg-foreground/13";

function Took({
	step: { startedAt, endedAt },
	isActive,
}: {
	step: WorkflowRunStep;
	isActive: boolean;
}) {
	const isLive = startedAt !== null && endedAt === null && isActive;
	const elapsed = useElapsed(startedAt ?? 0, isLive);
	if (startedAt === null) return null;
	const seconds = isLive
		? elapsed
		: endedAt === null
			? 0
			: Math.round((endedAt - startedAt) / 1000);
	return seconds >= 1 ? (
		<span className="text-faint shrink-0 text-xs tabular-nums">
			{formatDuration(seconds)}
		</span>
	) : null;
}

/**
 * Says above the message box that the Thread goes through a workflow, and which step it's on. It opens to all steps, with
 * what came out of each.
 */
export function WorkflowStrip({
	run,
	isActive,
}: {
	run: WorkflowRun;
	isActive: boolean;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const navigate = useNavigate();
	const at = stepAt(run);
	const step = run.steps[at];
	const current = React.useRef<HTMLLIElement>(null);
	React.useEffect(() => {
		if (isOpen) current.current?.scrollIntoView({ block: "nearest" });
	}, [isOpen]);
	return (
		<section
			data-slot="workflow-strip"
			aria-label={`Workflow ${run.title}`}
			className="glass-tab text-2sm mx-2 -mb-3.5 overflow-hidden rounded-t-[17px] pb-3.5"
		>
			<AnimatePresence initial={false}>
				{isOpen && (
					<motion.div
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: "auto", opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={spring}
						className="overflow-hidden"
					>
						<ol className="max-h-[min(320px,40dvh)] overflow-y-auto px-3.5 pt-3.5">
							{run.steps.map((one, index) => (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: the steps never change places.
									key={index}
									ref={index === at ? current : undefined}
									className={cn("relative flex gap-3 pb-3", threadLine)}
								>
									<StepNode
										number={index + 1}
										state={one.state}
										isActive={isActive}
									/>
									<span className="flex min-w-0 flex-1 flex-col pt-0.5">
										<span className="flex items-baseline gap-2">
											<span
												className={cn(
													"min-w-0 flex-1 [overflow-wrap:anywhere]",
													one.state === "running" && "font-medium",
													one.state === "waiting" && "text-soft",
													one.state === "skipped" && "text-soft line-through",
												)}
											>
												{one.title}
											</span>
											<Took step={one} isActive={isActive} />
										</span>
										{one.note && (
											<span className="text-muted-foreground text-xs text-pretty">
												{one.note}
											</span>
										)}
									</span>
								</li>
							))}
						</ol>
						<div className="border-foreground/8 flex gap-1 border-b px-2 pb-2">
							<Button
								variant="ghost"
								onClick={() =>
									void navigate({
										to: "/workflows/$workflowId",
										params: { workflowId: run.workflowId },
									})
								}
							>
								See the workflow
							</Button>
							<Button
								variant="ghost"
								title="The agent goes on, but no longer follows the steps"
								onClick={() =>
									void attempt(api.workflow.stop.mutate({ id: run.id }))
								}
								className="ml-auto"
							>
								End the workflow
							</Button>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
			<button
				type="button"
				aria-expanded={isOpen}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-t-[17px] pr-3 pl-3.5 text-left",
					focusRing,
				)}
			>
				<Icon
					icon={WorkflowIcon}
					size={16}
					className="text-lavender shrink-0"
				/>
				<span className="flex min-w-0 flex-1 items-baseline gap-2">
					<span className="max-w-[45%] shrink-0 truncate font-medium">
						{run.title}
					</span>
					<span className="text-muted-foreground min-w-0 truncate">
						{step?.title}
					</span>
				</span>
				<StepBars
					steps={run.steps}
					isActive={isActive}
					className="w-[clamp(48px,18%,140px)] shrink-0"
				/>
				<span className="text-soft shrink-0 text-xs tabular-nums">
					{at + 1} of {run.steps.length}
				</span>
				<Icon
					icon={ArrowDownIcon}
					size={14}
					className={cn(
						"text-soft shrink-0 transition-transform duration-150",
						!isOpen && "rotate-180",
					)}
				/>
			</button>
		</section>
	);
}

export function Category({
	className,
	...props
}: React.ComponentProps<"span">) {
	return (
		<span
			className={cn(
				"bg-foreground/8 text-muted-foreground flex h-5.5 items-center rounded-full px-2.5 text-xs whitespace-nowrap",
				className,
			)}
			{...props}
		/>
	);
}
