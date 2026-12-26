import type { Project, Workflow } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { WORKFLOWS, type Workflows } from "./workflows";

const line = (most: number) => z.string().trim().min(1).max(most);

const describe = ({ id, title, about, categories, steps }: Workflow) =>
	[
		`## ${title} (\`${id}\`)${categories.length > 0 ? `, ${categories.join(", ")}` : ""}`,
		about,
		steps.map((step, index) => `${index + 1}. ${step.title}`).join("\n"),
	]
		.filter(Boolean)
		.join("\n");

const describeStep = ({ steps }: Workflow, index: number) => {
	const step = steps[index];
	return step
		? `# Step ${index + 1} of ${steps.length}: ${step.title}\n\n${step.text || "(The title says it all.)"}`
		: "";
};

export function workflowTools(
	workflows: Workflows,
	project: Project,
	threadId: string,
): AgentTool[] {
	return [
		defineTool({
			name: "workflow_list",
			rare: "lists the Project's workflows: work that comes up often, written down step by step",
			description:
				"Every workflow of this Project with its steps. With `workflow`, everything one of them says.",
			input: { workflow: line(61).optional() },
			run: async ({ workflow }) => {
				if (workflow) {
					const one = await workflows.get(project, workflow);
					return [
						describe(one),
						...one.steps.map((_, index) => describeStep(one, index)),
					].join("\n\n");
				}
				const all = await workflows.all(project);
				return all.length > 0
					? all.map(describe).join("\n\n")
					: "There are no workflows yet. workflow_save writes the first one.";
			},
		}),
		defineTool({
			name: "workflow_save",
			rare: "writes down how something is done, as a workflow the user can start again later with one tag",
			description: `Makes a workflow, or changes one with \`workflow\`. The user sees it on the Workflows page, and starts it by tagging it with ! in a message. The agent that runs it may know nothing about this conversation, so write each step for someone new: what to do, with which tool, file or skill, what the user has to decide, and how to tell that it's done. Put in what went wrong before and how to avoid it. Leave out what only counted this time, such as one pet's name: say what to ask for or find out instead. Three to ten steps are usual, and each ends with something finished. They're files in ${WORKFLOWS}.`,
			input: {
				workflow: line(61).optional().describe("Only to change one."),
				title: line(80).optional().describe("Such as “Pet pace”."),
				about: z
					.string()
					.trim()
					.max(400)
					.optional()
					.describe("When to use it and what comes out, in a sentence or two."),
				categories: z
					.array(line(30))
					.max(5)
					.optional()
					.describe(
						"One or two, such as “3D” or “Testing”. Use the ones workflow_list shows if they fit.",
					),
				steps: z
					.array(
						z.object({
							title: line(80).describe("What it does, in a few words."),
							text: z
								.string()
								.trim()
								.max(6000)
								.describe("How, as Markdown without big headings."),
						}),
					)
					.min(1)
					.max(30)
					.optional()
					.describe("All of them, also when you only change one."),
			},
			run: async (input) => {
				const id = await workflows.save(project, input);
				const { title } = await workflows.get(project, id);
				return `“${title}” is saved as \`${id}\`. The user starts it with !${title} in any message.`;
			},
		}),
		defineTool({
			name: "workflow_start",
			rare: "starts a workflow the user tagged, and gives back its first step",
			description:
				"Starts a workflow in this Thread. The user then sees above the message box which step you're on. Gives back everything it says. Do the steps in order, and call workflow_step after each.",
			input: { workflow: line(61) },
			run: async ({ workflow: id }) => {
				const workflow = await workflows.get(project, id);
				if (workflow.steps.length === 0) {
					throw new Error("This workflow has no steps yet.");
				}
				workflows.start(project.id, threadId, workflow);
				return [
					`“${workflow.title}” is running, with step 1 of ${workflow.steps.length}. ${workflow.about}`,
					"What the user wrote with it counts more than the steps. When something you need isn't clear from it, such as which pet it's for, ask before you begin.",
					"Call workflow_step as soon as a step is really done, and before you begin the next one. A step that waits for the user stays open until they answer.",
					...workflow.steps.map((_, index) => describeStep(workflow, index)),
				].join("\n\n");
			},
		}),
		defineTool({
			name: "workflow_step",
			rare: "ends a workflow's current step and begins the next one",
			description:
				"Ends the step of the workflow that runs in this Thread, and gives back the next one. The user reads the note beside the step.",
			input: {
				result: z
					.enum(["done", "skipped", "stop"])
					.describe(
						"`skipped` when it isn't needed this time. `stop` ends the whole workflow, when it can't go on or the user doesn't want it anymore.",
					),
				note: line(300).describe(
					"What came out of it, or why not, in one short sentence for the user.",
				),
			},
			run: async ({ result, note }) => {
				const run = workflows.current(threadId);
				if (!run) {
					throw new Error(
						"No workflow runs in this Thread. The user may have stopped it. Go on with what they asked for.",
					);
				}
				if (result === "stop") {
					workflows.stop(run.id);
					return `“${run.title}” was stopped.`;
				}
				const { run: next, at } = workflows.advance(run, result, note);
				const said = `Step ${at + 1} of ${run.steps.length} is ${result}: ${run.steps[at]?.title}.`;
				if (next.state === "done") {
					return `${said}\n\nThat was the last one, so “${run.title}” is finished. If a step was wrong, unclear or missing something, repair it now with workflow_save, and tell the user what you changed.`;
				}
				// It may have been changed since it began. Then the titles are all that's sure.
				const workflow = await workflows
					.get(project, run.workflowId)
					.catch(() => null);
				const title = next.steps[at + 1]?.title;
				return `${said}\n\n${
					workflow?.steps[at + 1]?.title === title && workflow
						? describeStep(workflow, at + 1)
						: `# Step ${at + 2} of ${run.steps.length}: ${title}`
				}`;
			},
		}),
	];
}
