import {
	type StudioState,
	StudioStatus,
} from "@kubyx-studio/ui/components/studio-status";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const formatMemory = (mb: number) =>
	mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;

function Fact({ label, children }: { label: string; children: string }) {
	return (
		<span className="flex w-17 flex-col items-end">
			<span className="text-foreground/85 text-xs tabular-nums">
				{children}
			</span>
			<span className="text-soft text-2xs">{label}</span>
		</span>
	);
}

/** One Roblox Studio: which place it has open, what it does, who uses it, and what it costs the PC. */
function StudioItem({
	name,
	state,
	since,
	detail,
	isUnsaved = false,
	memory,
	processor,
	className,
	children,
}: {
	name: string;
	state: StudioState;
	/** When this state began, in milliseconds. */
	since: number;
	/** Who uses it, what it waits for, or what went wrong. */
	detail?: React.ReactNode;
	isUnsaved?: boolean;
	/** In MB. */
	memory: number;
	/** Of the PC's whole processor, where 1 is all of it. */
	processor: number;
	className?: string;
	/** Buttons. */
	children?: React.ReactNode;
}) {
	const elapsed = useElapsed(since, true, 1000);
	const isRunning = memory > 0 || state === "asleep";
	return (
		<div
			data-slot="studio-item"
			data-state={state}
			className={cn(
				"flex min-h-17 items-center gap-4 py-2.5 pr-2.5 pl-4",
				className,
			)}
		>
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-center gap-2 text-sm">
					<span
						className={cn(
							"truncate font-medium",
							state === "asleep" && "text-foreground/75",
						)}
					>
						{name}
					</span>
					{isUnsaved && (
						<span className="text-warning shrink-0 text-xs">
							Unsaved changes
						</span>
					)}
				</p>
				<div className="text-muted-foreground flex min-w-0 items-center gap-2 pt-0.5 text-xs">
					<StudioStatus state={state} className="-ml-0.5 shrink-0" />
					<span className="text-soft shrink-0 tabular-nums">
						{formatDuration(elapsed)}
					</span>
					{detail && (
						<>
							<span
								aria-hidden="true"
								className="bg-foreground/25 size-[3px] shrink-0 rounded-full"
							/>
							<span className="min-w-0 truncate">{detail}</span>
						</>
					)}
				</div>
			</div>
			{isRunning && (
				<div className="flex shrink-0 gap-1">
					<Fact label="Memory">{formatMemory(memory)}</Fact>
					<Fact label="Processor">
						{`${Math.round(Math.min(1, Math.max(0, processor)) * 100)}%`}
					</Fact>
				</div>
			)}
			<div className="flex w-31 shrink-0 items-center justify-end gap-1">
				{children}
			</div>
		</div>
	);
}

export { StudioItem };
