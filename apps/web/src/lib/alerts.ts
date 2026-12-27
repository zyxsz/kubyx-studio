import type {
	Approval,
	Thread,
	ThreadStatus,
} from "@kubyx-studio/api/contract";

// What about the Threads is worth a notification, and how it reads there.

type Known = Pick<
	Thread,
	"id" | "parentId" | "status" | "reason" | "title" | "alert"
>;

export type ThreadAlert = {
	id: string;
	kind: "asks" | "finished" | "ended" | "limit";
};

export type Before = ReadonlyMap<string, Pick<Known, "status" | "reason">>;

export const isActive = (status: ThreadStatus | undefined) =>
	status === "working" || status === "waiting" || status === "needs-you";

/**
 * What happened that's worth an alert. A Thread only counts as done when none of its sub-agents is still at work, and a
 * sub-agent that's done tells the agent it works for, not the user.
 */
export function alertsBetween(before: Before, threads: Known[]): ThreadAlert[] {
	const isHelped = (id: string): boolean =>
		threads.some(
			(child) =>
				child.parentId === id && (isActive(child.status) || isHelped(child.id)),
		);
	return threads.flatMap(({ id, parentId, status, reason }): ThreadAlert[] => {
		const known = before.get(id);
		if (!known) return [];
		if (status === "needs-you") {
			return known.status === status ? [] : [{ id, kind: "asks" }];
		}
		if (parentId) return [];
		if (reason === "limit") {
			return known.reason === "limit" ? [] : [{ id, kind: "limit" }];
		}
		if (!isActive(known.status) || isActive(status) || isHelped(id)) return [];
		return [{ id, kind: status === "done" ? "finished" : "ended" }];
	});
}

/** What an agent wants, in one line. */
export function toRequestLine({ request, reason }: Approval) {
	switch (request.type) {
		case "question": {
			const [first] = request.questions;
			const more = request.questions.length - 1;
			const question = first?.question ?? "";
			return more > 0
				? more === 1
					? `${question} And 1 more question.`
					: `${question} And ${more} more questions.`
				: question;
		}
		case "review":
			return request.ask;
		case "image-model":
			return "What should make the pictures?";
		case "command":
			return `Wants to run: ${request.command}`;
		case "edit":
			return `Wants to change ${request.path}`;
		case "web":
			return `Wants to open ${request.url}`;
		case "tool":
			return reason ?? `Wants to use ${request.name}`;
	}
}

/** The beginning of a text, without what only makes sense when it's drawn. */
export function toPlainLine(markdown: string, length = 180) {
	const text = markdown
		.replace(/```[\s\S]*?(```|$)/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/^\s*(#{1,6}|[-*>]|\d+\.)\s+/gm, "")
		.replace(/[*_`~]+/g, "")
		.replace(/\s+/g, " ")
		.trim();
	return text.length > length
		? `${text.slice(0, length).replace(/\s+\S*$/, "")}…`
		: text;
}
