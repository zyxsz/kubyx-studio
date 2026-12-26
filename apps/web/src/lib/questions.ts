import type { Approval, Question } from "@kubyx-studio/api/contract";
import * as React from "react";
import { api, attempt } from "./api";

/** The agent's questions, one after the other. They're sent together, once the last one is answered. */
export function useQuestions(
	threadId: string | null,
	approval: Approval | null,
) {
	const [given, setGiven] = React.useState<{ id: string; answers: string[] }>();
	if (!threadId || approval?.request.type !== "question") return null;
	const { id } = approval;
	const { questions } = approval.request;
	const answers = given?.id === id ? given.answers : [];
	const at = answers.length;
	/** `undefined` once all of them are answered. */
	const current: Question | undefined = questions[at];
	return {
		key: `${id}-${at}`,
		current,
		position:
			questions.length > 1 ? { at: at + 1, of: questions.length } : undefined,
		answer: (text: string) => {
			const next = [...answers, text];
			setGiven({ id, answers: next });
			if (next.length < questions.length) return;
			void attempt(
				api.thread.reply
					.mutate({ id: threadId, approvalId: id, answers: next })
					.then(() => true),
			).then((isSent) => {
				if (!isSent) setGiven({ id, answers });
			});
		},
		skip: () =>
			void attempt(
				api.thread.answer.mutate({
					id: threadId,
					approvalId: id,
					answer: "deny",
				}),
			),
	};
}
