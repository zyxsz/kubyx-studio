import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { Step } from "@kubyx-studio/ui/components/step";
import { ArrowRightIcon, DelegateIcon } from "@kubyx-studio/ui/lib/icons";
import type * as React from "react";
import type { ReportItem, StepRow } from "@/lib/conversation";
import { providerLooks } from "@/lib/models";
import { isBusy, useThreadSummary } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { useOpenWhole } from "@/lib/thread-links";
import { ModelTag } from "./model-tag";

const verbs = {
	done: "Finished",
	failed: "Couldn’t finish",
	stopped: "Stopped",
};

/** One sub-agent, from the moment it's asked until it answers. While it works, the row leads to it. Then it opens to show the answer. */
export function DelegateStep({
	row: { step, report, isFollowUp },
	threadId,
	fallback,
}: {
	row: StepRow;
	threadId: string;
	/** Shown when that agent's Thread is gone. */
	fallback: React.ReactNode;
}) {
	const { openDelegate } = usePanelActions();
	const thread = useThreadSummary(threadId);
	const openWhole = useOpenWhole();
	if (!thread) return fallback;
	const { status, statusSince, createdAt, provider, title, activity } = thread;
	// Once it answered, this row is over, even if it was asked something else later.
	const isOver = report !== undefined || !isBusy(thread);
	const result = report?.result ?? "done";
	const said = isOver && (report?.text ?? activity?.said);
	const open = () => openDelegate(threadId);
	return (
		<Step
			icon={providerLooks[provider].icon}
			status={
				isOver
					? result === "failed"
						? "failed"
						: "done"
					: status === "needs-you" || status === "waiting"
						? status
						: "running"
			}
			verb={[isFollowUp ? "Asking again" : "Delegating", verbs[result]]}
			startedAt={step.at}
			seconds={
				isOver
					? Math.round(
							((report?.at ?? statusSince) - (report ? step.at : createdAt)) /
								1000,
						)
					: undefined
			}
			aside={
				<span className="text-soft text-xs @max-[540px]/thread:hidden">
					<ModelTag agent={thread} />
				</span>
			}
			onSelect={said ? undefined : open}
			onContextMenu={openWhole(threadId)}
			body={
				said && (
					<>
						<div className="bg-card text-prose max-h-72 overflow-y-auto rounded-lg px-3.5 py-3 select-text">
							<Markdown className="text-2sm">{said}</Markdown>
						</div>
						<Button
							variant="ghost"
							size="sm"
							title="Ctrl+click opens it on the whole page"
							onClick={(event) =>
								event.ctrlKey ? openWhole(threadId)(event) : open()
							}
							className="mt-1.5 -ml-1"
						>
							Open its conversation
							<Icon icon={ArrowRightIcon} size={13} />
						</Button>
					</>
				)
			}
		>
			{title}
		</Step>
	);
}

function ReportRow({ report }: { report: ReportItem }) {
	const { openDelegate } = usePanelActions();
	const thread = useThreadSummary(report.threadId);
	const openWhole = useOpenWhole();
	return (
		<Step
			icon={thread ? providerLooks[thread.provider].icon : DelegateIcon}
			status={report.result === "failed" ? "failed" : "done"}
			verb={["", verbs[report.result]]}
			onSelect={thread && (() => openDelegate(report.threadId))}
			onContextMenu={thread && openWhole(report.threadId)}
		>
			{report.title}
		</Step>
	);
}

/**
 * Answers that came in after the agent went on. What they said is in each sub-agent's own row, further up. One leads
 * to its conversation, and several open to show which ones they were.
 */
export function ReportsStep({ reports }: { reports: ReportItem[] }) {
	const { openDelegate } = usePanelActions();
	const [first] = reports;
	const only = reports.length === 1 ? first : undefined;
	const openWhole = useOpenWhole();
	return (
		<Step
			icon={DelegateIcon}
			status="done"
			verb={["", "Heard back from"]}
			onSelect={only && (() => openDelegate(only.threadId))}
			onContextMenu={only && openWhole(only.threadId)}
			body={
				!only &&
				reports.map((report) => <ReportRow key={report.id} report={report} />)
			}
		>
			{only ? only.title : `${reports.length} sub-agents`}
		</Step>
	);
}
