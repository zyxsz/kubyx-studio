import type { Question } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { defineTool } from "./agent";

export const ASK = "ask_user";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown) =>
	(Array.isArray(value) ? value : []) as Record<string, unknown>[];

/** What the agent asks, as far as it's written yet. */
export const toQuestions = (input: Record<string, unknown>): Question[] =>
	list(input.questions).map(({ question, options, several }) => ({
		question: text(question),
		options: list(options).map(({ label, detail }) => ({
			label: text(label),
			...(text(detail) && { detail: text(detail) }),
		})),
		...(several === true && { isMulti: true }),
	}));

/** The answers in what the tool gave back, or null when the user didn't choose. */
export function readAnswers(output: string): string[] | null {
	try {
		const { answers } = JSON.parse(output) as { answers?: unknown };
		return list(answers).map(({ answer }) => text(answer));
	} catch {
		return null;
	}
}

/** Lets an agent ask the user, and wait for the answer. */
export const askTool = (
	/** Gives back one answer for each, or what to tell the agent instead. */
	ask: (questions: Question[]) => Promise<string[] | string>,
) =>
	defineTool({
		name: ASK,
		description:
			"Asks the user something only they can decide, and waits for the answer, however long it takes. They see the options as a list to choose from, and can always write an answer of their own, so don't add an option like “Other”. Put questions that belong together into one call.",
		input: {
			questions: z
				.array(
					z.object({
						question: z
							.string()
							.trim()
							.min(1)
							.max(400)
							.describe("Short and complete. It has to make sense by itself."),
						options: z
							.array(
								z.object({
									label: z.string().trim().min(1).max(120),
									detail: z
										.string()
										.trim()
										.max(300)
										.optional()
										.describe("What choosing it means, in one sentence."),
								}),
							)
							.min(2)
							.max(5)
							.describe("The one you'd choose comes first."),
						several: z
							.boolean()
							.optional()
							.describe("More than one can be chosen."),
					}),
				)
				.min(1)
				.max(4),
		},
		run: async (input) => {
			const questions = toQuestions(input);
			const answers = await ask(questions);
			if (typeof answers === "string") return answers;
			return JSON.stringify({
				answers: questions.map(({ question }, index) => ({
					question,
					answer: answers[index] ?? "",
				})),
			});
		},
	});
