import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { AlertIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type RojoState = "running" | "starting" | "stopped" | "failed";

const labels: Record<RojoState, string> = {
	running: "Running",
	starting: "Starting",
	stopped: "Off",
	failed: "Stopped working",
};

/** One Rojo: the place whose scripts it syncs, its port, and which Studios get them. */
function RojoItem({
	name,
	file,
	state,
	port,
	detail,
	children,
}: {
	name: string;
	/** Its project file. */
	file: string;
	state: RojoState;
	port: number | null;
	/** Who is connected, or what went wrong. */
	detail?: string | null;
	/** Buttons. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="rojo-item"
			data-state={state}
			className="flex min-h-17 items-center gap-4 py-2.5 pr-2.5 pl-4"
		>
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-baseline gap-2 text-sm">
					<span className="shrink-0 font-medium">{name}</span>
					<span className="text-soft truncate text-xs" title={file}>
						{file}
					</span>
				</p>
				<div className="text-muted-foreground flex min-w-0 items-center gap-2 pt-0.5 text-xs">
					<span
						className={cn(
							"-ml-0.5 flex shrink-0 items-center gap-1.5",
							state === "failed" && "text-destructive",
						)}
					>
						<span className="grid size-4 place-items-center">
							{state === "starting" ? (
								<PixelIcon name="working" />
							) : state === "failed" ? (
								<Icon icon={AlertIcon} size={14} />
							) : (
								<span
									className={cn(
										"size-[7px] rounded-full",
										state === "running" ? "bg-success" : "bg-foreground/25",
									)}
								/>
							)}
						</span>
						{labels[state]}
					</span>
					{detail && (
						<>
							<span
								aria-hidden="true"
								className="bg-foreground/25 size-[3px] shrink-0 rounded-full"
							/>
							<span className="min-w-0 truncate" title={detail}>
								{detail}
							</span>
						</>
					)}
				</div>
			</div>
			{port !== null && (
				<span className="flex shrink-0 flex-col items-end">
					<span className="text-foreground/85 text-xs tabular-nums select-text">
						{port}
					</span>
					<span className="text-soft text-2xs">Port</span>
				</span>
			)}
			<div className="flex w-31 shrink-0 items-center justify-end gap-1">
				{children}
			</div>
		</div>
	);
}

export { RojoItem };
