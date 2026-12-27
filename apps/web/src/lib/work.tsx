import type {
	ChangeIssue,
	IssueSummary,
	Plan,
	Work,
	WorkRef,
} from "@kubyx-studio/api/contract";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "./api";
import { WorkContext } from "./contexts";
import { changeDraft, type Draft, emptyDraft } from "./drafts";
import { useOverview, useProject } from "./overview";

const nothing: Work = { plans: [], issues: [] };

/** Keeps the plans and issues of the open Project up to date. */
export function WorkProvider({ children }: { children: React.ReactNode }) {
	const { workRevision } = useOverview();
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{ id: string; work: Work }>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		if (!id) return;
		let isCurrent = true;
		void api.work.all.query({ id }).then(
			(work) => isCurrent && setFound({ id, work }),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [id, workRevision]);
	return (
		<WorkContext value={found && found.id === id ? found.work : null}>
			{children}
		</WorkContext>
	);
}

export const useWork = () => React.use(WorkContext) ?? nothing;
/** Whether the plans and issues are here yet. */
export const useIsWorkReady = () => React.use(WorkContext) !== null;

export const isClosed = ({ status }: Pick<IssueSummary, "status">) =>
	status === "done" || status === "wontfix";

/** An agent can do something about it. The rest waits for the user. */
export const isForAgents = ({ status }: Pick<IssueSummary, "status">) =>
	status === "ready-for-agent" ||
	status === "in-progress" ||
	status === "needs-triage";

/** The issue a Thread's agent is on. */
export function useIssueOf(threadId: string): IssueSummary | undefined {
	return useWork()
		.issues.filter(
			(issue) => issue.threadId === threadId && issue.status === "in-progress",
		)
		.toSorted((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Open issues that come before this one. */
export const blockersOf = (
	{ blockedBy }: IssueSummary,
	issues: IssueSummary[],
) => issues.filter((other) => blockedBy.includes(other.id) && !isClosed(other));

export const changeIssue = (change: ChangeIssue) =>
	attempt(api.work.change.mutate(change));

export const refOf = (thing: Plan | IssueSummary): WorkRef =>
	"number" in thing
		? {
				type: "issue",
				id: thing.id,
				title: `#${thing.number} ${thing.title}`,
			}
		: { type: "plan", id: thing.id, title: thing.title };

/** Opens a new Thread with something already written in its message box. The user sends it. */
export function usePrepareThread() {
	const navigate = useNavigate();
	const project = useProject();
	return async (draft: Partial<Draft>) => {
		if (!project) return;
		changeDraft(`new-${project.id}`, {
			...emptyDraft,
			...draft,
		});
		await navigate({ to: "/" });
	};
}

/** Sends an agent through a whole plan. Claude and Gemini keep going until their goal is reached. */
export function useWorkOnPlan() {
	const prepare = usePrepareThread();
	const { models, settings } = useOverview();
	const provider = models.find(({ id }) => id === settings.model)?.provider;
	return (plan: Plan) =>
		prepare(
			provider === "codex"
				? {
						text: `Work through the issues of the plan “${plan.title}”, in order, until each one is done or waits for me.`,
						work: [refOf(plan)],
					}
				: {
						// A goal is only this text, so the agent looks the plan up itself.
						text: `/goal Every issue of the plan “${plan.title}” is done or waits for me. Work through them in order, with the issue tools.`,
					},
		);
}
