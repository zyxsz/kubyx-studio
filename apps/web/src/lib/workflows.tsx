import type {
	Workflow,
	WorkflowRun,
	Workflows,
} from "@kubyx-studio/api/contract";
import * as React from "react";
import { api } from "./api";
import { WorkflowsContext } from "./contexts";
import { useOverview, useProject } from "./overview";
import { usePrepareThread } from "./work";

/** Keeps the workflows of the open Project, and what runs, up to date. */
export function WorkflowsProvider({ children }: { children: React.ReactNode }) {
	const { workflowRevision } = useOverview();
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{ id: string; all: Workflows }>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		if (!id) return;
		let isCurrent = true;
		void api.workflow.all.query({ id }).then(
			(all) => isCurrent && setFound({ id, all }),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [id, workflowRevision]);
	return (
		<WorkflowsContext value={found && found.id === id ? found.all : null}>
			{children}
		</WorkflowsContext>
	);
}

/** Null until they're here. */
export const useWorkflows = () => React.use(WorkflowsContext);

/** What this Thread goes through right now. */
export function useWorkflowRun(threadId: string | null) {
	return useWorkflows()?.runs.find(
		(run) => run.threadId === threadId && run.state === "running",
	);
}

export const stepAt = ({ steps }: WorkflowRun) =>
	Math.max(
		0,
		steps.findIndex(({ state }) => state === "running"),
	);

/** Every category, with the ones used most first. */
export function categoriesOf(workflows: Workflow[]) {
	const counts = new Map<string, number>();
	for (const name of workflows.flatMap(({ categories }) => categories)) {
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	return [...counts]
		.sort(([a, many], [b, more]) => more - many || a.localeCompare(b))
		.map(([name]) => name);
}

export function findWorkflows(
	workflows: Workflow[],
	search: string,
	category: string | null,
) {
	const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
	return workflows.filter(({ title, about, categories, steps }) => {
		if (category && !categories.includes(category)) return false;
		const text = [title, about, ...categories, ...steps.map((one) => one.title)]
			.join(" ")
			.toLowerCase();
		return words.every((word) => text.includes(word));
	});
}

export const tagOf = ({ id, title }: Pick<Workflow, "id" | "title">) =>
	`![${title.replace(/[[\]]/g, "")}](workflow:${id})`;

/** Writes the tag into a new Thread, where the user adds what it's for. */
export function useRunWorkflow() {
	const prepare = usePrepareThread();
	return (workflow: Workflow) =>
		void prepare({ text: `${tagOf(workflow)} for ` });
}
