import type { Goal } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { ArrowDownIcon, GoalIcon } from "@kubyx-studio/ui/lib/icons";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

/** The goal the user gave the agent, above the message box. It opens to all of it, with what's still missing. */
export function GoalStrip({
	goal,
	onEnd,
}: {
	goal: Goal;
	/** The agent goes on, but may stop when it wants to. */
	onEnd: () => void;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const { text, checks, reason } = goal;
	return (
		<section
			data-slot="goal-strip"
			aria-label="Goal"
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
						<div className="flex max-h-[min(320px,40dvh)] flex-col gap-3 overflow-y-auto px-3.5 pt-3.5 pb-3">
							<Markdown className="[overflow-wrap:anywhere] select-text">
								{text}
							</Markdown>
							{reason && (
								<div className="flex flex-col gap-1">
									<p className="text-soft text-xs">Still missing</p>
									<Markdown className="text-muted-foreground text-xs [overflow-wrap:anywhere] select-text">
										{reason}
									</Markdown>
								</div>
							)}
						</div>
						<div className="border-foreground/8 flex border-b px-2 pb-2">
							<Button
								variant="ghost"
								title="The agent goes on, but stops when it thinks it’s done"
								onClick={onEnd}
								className="ml-auto"
							>
								End the goal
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
					"flex h-9.5 w-full cursor-pointer items-center gap-2.5 rounded-t-[17px] pr-3 pl-3.5 text-left",
					focusRing,
				)}
			>
				<Icon icon={GoalIcon} size={16} className="text-lavender shrink-0" />
				<span className="flex min-w-0 flex-1 items-baseline gap-2">
					<span className="shrink-0 font-medium">Goal</span>
					<span className="text-muted-foreground min-w-0 truncate">
						<Markdown inline>{text}</Markdown>
					</span>
				</span>
				{checks > 0 && (
					<span className="text-soft shrink-0 text-xs tabular-nums">
						{checks === 1 ? "Checked once" : `Checked ${checks} times`}
					</span>
				)}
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
