import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { ArrowRightIcon, StopIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

type JobInfo = {
	id: string;
	title: string;
	/** What it runs, or what it does right now. */
	command?: string;
	startedAt: number;
	/** From 0 to 1, if it says how far it is. */
	share?: number | null;
};

function JobTime({ job: { startedAt, share } }: { job: JobInfo }) {
	const elapsed = useElapsed(startedAt, true);
	return (
		<span className="text-soft shrink-0 text-xs tabular-nums">
			{typeof share === "number" && `${Math.round(share * 100)}% · `}
			{formatDuration(elapsed)}
		</span>
	);
}

/** Commands that go on in the background, above the message box. Closed, it's one line. */
function JobList({
	jobs,
	waits = false,
	defaultOpen = false,
	onStop,
}: {
	jobs: JobInfo[];
	/** The agent ended its turn, and goes on when they're over. */
	waits?: boolean;
	defaultOpen?: boolean;
	onStop: (id: string) => void;
}) {
	const [isOpen, setIsOpen] = React.useState(defaultOpen);
	const id = React.useId();
	const [first] = jobs;
	if (!first) return null;
	return (
		<section
			data-slot="job-list"
			aria-label="Background jobs"
			className="glass-tab text-2sm mx-2 -mb-3.5 rounded-t-[17px] pb-3.5"
		>
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={isOpen ? id : undefined}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"group/jobs flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-t-[17px] pr-3 pl-3.5 text-left",
					focusRing,
				)}
			>
				<PixelIcon name="working" />
				<span className="min-w-0 flex-1 truncate">
					<span className="font-medium">
						{jobs.length === 1 ? first.title : `${jobs.length} background jobs`}
					</span>
					<span className="text-muted-foreground ml-2">
						{waits
							? "Continues by itself when it’s over"
							: jobs.length === 1 && "Runs in the background"}
					</span>
				</span>
				{jobs.length === 1 && <JobTime job={first} />}
				<Icon
					icon={ArrowRightIcon}
					size={14}
					className={cn(
						"text-faint ease-swift group-hover/jobs:text-foreground shrink-0 transition-[rotate,color] duration-200",
						isOpen && "rotate-90",
					)}
				/>
			</button>
			{isOpen && (
				<ul
					id={id}
					className="flex max-h-60 flex-col overflow-y-auto px-2 pb-2"
				>
					{jobs.map((job) => (
						<li
							key={job.id}
							className="flex items-center gap-3 rounded-xl py-1.5 pr-1 pl-8"
						>
							<span className="flex min-w-0 flex-1 flex-col">
								{jobs.length > 1 && (
									<span className="truncate">{job.title}</span>
								)}
								{job.command && (
									<span
										title={job.command}
										className="text-soft truncate font-mono text-xs"
									>
										{job.command}
									</span>
								)}
							</span>
							{jobs.length > 1 && <JobTime job={job} />}
							<button
								type="button"
								aria-label="Stop this job"
								title="Stop this job"
								onClick={() => onStop(job.id)}
								className={cn(
									"text-muted-foreground hover:bg-hover hover:text-foreground grid size-7 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-100",
									focusRing,
								)}
							>
								<Icon icon={StopIcon} size={14} />
							</button>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

export { type JobInfo, JobList };
