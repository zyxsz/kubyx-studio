import { AgentBadge } from "@kubyx-studio/ui/components/agent-card";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import type { Provider } from "@kubyx-studio/ui/components/provider-icon";
import { Shine } from "@kubyx-studio/ui/components/shine";
import {
	ThreadStatus,
	type ThreadStatusName,
} from "@kubyx-studio/ui/components/thread-status";
import { DelegateIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** Agents that work for a Thread's agent, in the side panel. */
function DelegateList({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="delegate-list"
			className={cn(
				"relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2.5",
				className,
			)}
			{...props}
		/>
	);
}

/** "Working" or "Done". Without agents, it isn't there. */
function DelegateGroup({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	const count = React.Children.count(children);
	if (count === 0) return null;
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="text-muted-foreground flex justify-between px-1.5 text-xs font-medium">
				{title}
				<span className="text-soft font-normal tabular-nums">{count}</span>
			</h3>
			{children}
		</section>
	);
}

/** So many squares fit beside the rest. */
const MOST_STEPS = 48;

/** One square for each step, so a long job looks like one. The last one blinks while it works. */
function StepSquares({
	steps,
	isWorking,
}: {
	steps: number;
	isWorking: boolean;
}) {
	const many = Math.min(steps, MOST_STEPS);
	return (
		<span
			aria-hidden="true"
			className="flex h-[7px] min-w-0 flex-1 flex-wrap gap-x-[2px] gap-y-2 overflow-hidden"
		>
			{Array.from({ length: many }, (_, index) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: a step has nothing but its place.
					key={index}
					style={{ opacity: 0.16 + (index / Math.max(1, many - 1)) * 0.5 }}
					className={cn(
						"bg-lavender h-[7px] w-[3px]",
						isWorking && index === many - 1 && "animate-pulse opacity-100!",
					)}
				/>
			))}
		</span>
	);
}

/** One sub-agent: what it's for, what it does right now or what it found, and how it runs. */
function DelegateItem({
	title,
	provider,
	model,
	steps = 0,
	took,
	status,
	since,
	doing,
	said,
	isKubyx,
	onOpen,
	onOpenWhole,
}: {
	title: string;
	provider: Provider;
	/** The model and how it runs. */
	model: React.ReactNode;
	/** How many steps it took so far. */
	steps?: number;
	/** How long it worked, such as "16m 26s". */
	took?: string;
	status: ThreadStatusName;
	/** When this status began, in milliseconds. */
	since: number;
	/** What it does right now, while it works. */
	doing?: { icon: IconShape; text: React.ReactNode };
	/** The last thing it said, in plain words. */
	said?: string;
	isKubyx?: boolean;
	onOpen: () => void;
	/** Opens it on its own page: with Ctrl, or a right click. */
	onOpenWhole?: React.MouseEventHandler;
}) {
	const isWorking = doing !== undefined;
	return (
		<button
			type="button"
			data-slot="delegate-item"
			title="Click to open it here, Ctrl+click for the whole page"
			onClick={(event) => {
				if ((event.ctrlKey || event.metaKey) && onOpenWhole) onOpenWhole(event);
				else onOpen();
			}}
			onContextMenu={onOpenWhole}
			className={cn(
				"group/agent relative flex w-full shrink-0 cursor-pointer gap-3 overflow-hidden rounded-2xl bg-[#26252b] p-3 text-left transition-colors duration-150 select-none hover:bg-[#2c2b32] active:bg-[#312f37]",
				status === "needs-you" && "bg-[#2d2922] hover:bg-[#352f26]",
				focusRing,
			)}
		>
			<AgentBadge
				provider={provider}
				isKubyx={isKubyx}
				className={cn(
					"size-9 rounded-[11px]",
					isWorking && "bg-lavender/16 inset-ring-lavender/25",
				)}
			/>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="flex min-h-5 items-start gap-3">
					<span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-pretty">
						{title}
					</span>
					<ThreadStatus status={status} since={since} className="pt-0.5" />
				</span>
				<span className="text-soft flex min-w-0 items-center text-xs">
					{model}
				</span>
				{doing ? (
					<span className="text-2sm mt-2.5 flex min-w-0 items-center gap-2">
						<Icon
							icon={doing.icon}
							size={14}
							className="text-muted-foreground shrink-0"
						/>
						<Shine className="min-w-0 truncate">{doing.text}</Shine>
					</span>
				) : (
					said && (
						<span className="text-2sm text-muted-foreground mt-2 line-clamp-3 text-pretty">
							{said}
						</span>
					)
				)}
				{steps > 0 && (
					<span className="text-soft mt-3 flex items-center gap-3 text-xs tabular-nums">
						<StepSquares steps={steps} isWorking={isWorking} />
						<span className="shrink-0">
							{steps} {steps === 1 ? "step" : "steps"}
							{took && ` in ${took}`}
						</span>
					</span>
				)}
			</span>
		</button>
	);
}

/** Nothing was delegated yet. It says how that works. */
function DelegatesEmpty() {
	return (
		<div className="text-2sm relative flex flex-1 flex-col items-center justify-center gap-1 px-8 pb-10 text-center text-pretty text-[#b0aeb6]">
			<Icon icon={DelegateIcon} size={22} className="mb-1.5" />
			<p className="text-foreground text-sm font-medium">No sub-agents yet</p>
			<p className="max-w-72">
				Ask for one in your message, such as “let GPT-6.3 Astra build the shop
				while you do the lobby”.
			</p>
		</div>
	);
}

export { DelegateGroup, DelegateItem, DelegateList, DelegatesEmpty };
