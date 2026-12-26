import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	type IssuePriority,
	type IssueStatus,
	IssueStatusMark,
	issueStatusLooks,
	PriorityMark,
} from "@kubyx-studio/ui/components/issue";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { PlanPixels } from "@kubyx-studio/ui/components/plan-card";
import {
	AgentIcon,
	type Provider,
} from "@kubyx-studio/ui/components/provider-icon";
import {
	ThreadStatus,
	type ThreadStatusName,
} from "@kubyx-studio/ui/components/thread-status";
import {
	BlockedIcon,
	FeatureIcon,
	OrchestratorIcon,
	PlanIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const light = [
	{ type: "pool" as const, x: 0.5, y: 1.1, size: 90, strength: 1 },
];

/** An agent on a card or beside a plan: who, what it does, and for how long. */
type CanvasAgent = {
	provider: Provider;
	isKubyx?: boolean;
	title: string;
	status: ThreadStatusName;
	since: number;
	/** What it does right now. */
	doing?: React.ReactNode;
};

/** An issue on the canvas. Pixel light rises in it while an agent works on it. */
function CanvasIssue({
	number,
	title,
	status,
	priority,
	isBlocked,
	isSelected,
	isAgentOpen,
	agent,
	onAgent,
	onAgentMenu,
	children,
}: {
	number: number;
	title: string;
	status: IssueStatus;
	priority: IssuePriority;
	/** Something else has to be done first. */
	isBlocked: boolean;
	isSelected: boolean;
	/** Its agent's conversation is on the canvas. */
	isAgentOpen: boolean;
	agent?: CanvasAgent;
	onAgent: () => void;
	/** A right click on it. */
	onAgentMenu?: React.MouseEventHandler;
	/** Buttons that show while you point at it. */
	children?: React.ReactNode;
}) {
	const isClosed = status === "done" || status === "wontfix";
	const isWorking = agent?.status === "working" && status === "in-progress";
	return (
		<div
			data-slot="canvas-issue"
			className={cn(
				"group/card inset-ring-border relative isolate flex size-full cursor-pointer flex-col overflow-hidden rounded-xl bg-[#222127] p-3 inset-ring transition-[box-shadow,background-color,opacity] duration-150 hover:bg-[#29282f]",
				isClosed && "opacity-55",
				isWorking && "inset-ring-foreground/30",
				isSelected && "inset-ring-lavender/80 inset-ring-[1.5px]",
			)}
		>
			{isWorking && (
				<span className="absolute inset-0 -z-1">
					<PixelLight active sources={light} />
				</span>
			)}
			<div className="text-soft flex h-4.5 items-center gap-2 text-xs tabular-nums">
				<IssueStatusMark status={status} isWorking={isWorking} />
				<span className="truncate">
					#{number} {isWorking ? "" : issueStatusLooks[status].label}
				</span>
				<span className="ml-auto flex items-center gap-2">
					{isBlocked && !isClosed && (
						<span title="Something else has to be done first">
							<Icon icon={BlockedIcon} size={12} />
						</span>
					)}
					{priority !== "none" && <PriorityMark priority={priority} />}
				</span>
			</div>
			<p
				title={title}
				className="mt-1.5 line-clamp-2 shrink-0 text-sm leading-snug font-medium text-pretty"
			>
				{title}
			</p>
			<div className="mt-auto flex h-7 min-w-0 items-center gap-1.5">
				{agent && (
					<button
						type="button"
						title={`Open “${agent.title}” here. Right click opens it on its own.`}
						onContextMenu={onAgentMenu}
						onClick={(event) => {
							event.stopPropagation();
							onAgent();
						}}
						className={cn(
							"nodrag text-muted-foreground hover:text-foreground bg-foreground/5 hover:bg-foreground/10 -mx-1 flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs transition-colors duration-100",
							isAgentOpen && "bg-foreground/12 text-foreground",
						)}
					>
						<AgentIcon
							provider={agent.provider}
							isKubyx={agent.isKubyx}
							active={isWorking}
						/>
						<span className="min-w-0 flex-1 truncate text-left">
							{(isWorking && agent.doing) || agent.title}
						</span>
						<ThreadStatus status={agent.status} since={agent.since} />
					</button>
				)}
				<span className="nodrag ml-auto hidden shrink-0 gap-1 group-hover/card:flex">
					{children}
				</span>
			</div>
		</div>
	);
}

/** A plan's title, above its issues. The plan is moved by it. */
function CanvasPlan({
	title,
	kind,
	statuses,
	scale = 1,
	hasOrchestrator = false,
	onOpen,
}: {
	title: string;
	/** How much larger the title is. It stays readable from far away. */
	scale?: number;
	/** Left out for issues without a plan. */
	kind?: "feature" | "work";
	statuses: IssueStatus[];
	/** A short line leads from the plan to it, right below. */
	hasOrchestrator?: boolean;
	onOpen?: () => void;
}) {
	return (
		<div data-slot="canvas-plan" className="relative size-full">
			{hasOrchestrator && (
				<span className="absolute top-8.5 left-[8.25px] h-4.5 w-[1.5px] bg-[#4b4852]" />
			)}
			<header
				className={cn(
					"plan-handle pointer-events-auto flex h-10 w-fit max-w-full cursor-grab items-center gap-2.5 active:cursor-grabbing",
					!kind && "pl-7",
				)}
			>
				{kind && (
					<Icon
						icon={kind === "feature" ? FeatureIcon : PlanIcon}
						size={18}
						className="text-muted-foreground shrink-0"
					/>
				)}
				<div
					className="flex min-w-0 flex-col"
					style={{ fontSize: 17 * scale, lineHeight: 1.2 }}
				>
					{onOpen ? (
						<button
							type="button"
							onClick={onOpen}
							className="nodrag hover:text-bright w-fit max-w-full cursor-pointer truncate text-left font-medium"
						>
							{title}
						</button>
					) : (
						<span className="truncate font-medium">{title}</span>
					)}
				</div>
				<PlanPixels
					statuses={statuses.slice(0, 40)}
					className="max-w-44 shrink-0 pl-1.5"
				/>
			</header>
		</div>
	);
}

/** Runs a plan: hands its issues to other agents, and checks what they did. */
function CanvasOrchestrator({
	agent,
	helpers,
	isSelected,
	onOpen,
	onContextMenu,
}: {
	agent: CanvasAgent;
	/** How many agents work for it right now. */
	helpers: number;
	isSelected: boolean;
	onOpen: () => void;
	onContextMenu?: React.MouseEventHandler;
}) {
	return (
		<button
			type="button"
			data-slot="canvas-orchestrator"
			title="Talk to the orchestrator"
			onClick={onOpen}
			onContextMenu={onContextMenu}
			className={cn(
				"nodrag inset-ring-foreground/16 relative isolate flex size-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl bg-[#26252b] px-3.5 text-left inset-ring transition-[box-shadow,background-color] duration-150 hover:bg-[#2d2c33]",
				isSelected && "inset-ring-lavender/80 inset-ring-[1.5px]",
			)}
		>
			{(agent.status === "working" || helpers > 0) && (
				<span className="absolute inset-0 -z-1">
					<PixelLight active sources={light} />
				</span>
			)}
			<AgentIcon
				provider={agent.provider}
				isKubyx={agent.isKubyx}
				active={agent.status === "working"}
				size={18}
			/>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate text-sm font-medium">{agent.title}</span>
				<span className="text-muted-foreground truncate text-xs">
					{helpers > 0
						? `${helpers} ${helpers === 1 ? "agent works" : "agents work"} for it`
						: "Orchestrator"}
				</span>
			</span>
			<ThreadStatus status={agent.status} since={agent.since} />
		</button>
	);
}

/** The place of an orchestrator that isn't there yet. */
function CanvasSlot({ onClick }: { onClick: () => void }) {
	return (
		<button
			type="button"
			data-slot="canvas-slot"
			onClick={onClick}
			className="nodrag border-foreground/14 text-muted-foreground hover:text-foreground hover:border-foreground/30 hover:bg-foreground/3 flex size-full cursor-pointer items-center gap-3 rounded-2xl border border-dashed px-3.5 text-left transition-colors duration-150"
		>
			<Icon icon={OrchestratorIcon} size={18} className="shrink-0" />
			<span className="flex min-w-0 flex-col">
				<span className="text-sm font-medium">Orchestrate</span>
				<span className="text-soft truncate text-xs">
					One agent hands out the issues
				</span>
			</span>
		</button>
	);
}

/** Holds a whole conversation. It's solid, as other cards may be behind it. */
function CanvasThread({ children }: { children: React.ReactNode }) {
	return (
		<section
			data-slot="canvas-thread"
			className="inset-ring-foreground/14 shadow-dialog animate-in fade-in-0 zoom-in-98 flex size-full flex-col overflow-hidden rounded-[17px] bg-[#232228] inset-ring duration-200"
		>
			{children}
		</section>
	);
}

export {
	type CanvasAgent,
	CanvasIssue,
	CanvasOrchestrator,
	CanvasPlan,
	CanvasSlot,
	CanvasThread,
};
