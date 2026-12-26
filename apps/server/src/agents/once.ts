import type {
	AgentOptions,
	AgentProvider,
	AgentSession,
	AgentTool,
	TurnEnd,
} from "./agent";

const problems: Partial<Record<TurnEnd["type"], string>> = {
	limit: "The usage limit is reached, so no agent can write right now.",
	"signed-out": "The agent isn’t signed in.",
	stopped: "Stopped.",
};

/**
 * Asks an agent one thing outside of any Thread. It may only read. A tool can `finish` with a result, and otherwise what
 * the agent said last is the answer.
 */
export function once<Result = never>(
	provider: Pick<AgentProvider, "open">,
	text: string,
	{
		timeoutMs,
		signal,
		tools,
		...options
	}: Omit<AgentOptions, "onEvent" | "sessionId" | "accessMode" | "tools"> & {
		timeoutMs: number;
		signal?: AbortSignal;
		tools?: (finish: (result: Result) => void) => AgentTool[];
	},
): Promise<{ result?: Result; said: string }> {
	return new Promise((resolve, reject) => {
		let session: AgentSession | undefined;
		let said = "";
		let isOver = false;
		const end = (problem?: string, result?: Result) => {
			if (isOver) return;
			isOver = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", stop);
			if (problem) reject(new Error(problem));
			else resolve({ result, said: said.trim() });
			// After its tool had time to answer.
			setTimeout(() => session?.close(), 0);
		};
		const stop = () => end("Stopped.");
		const timer = setTimeout(
			() => end("The agent took too long. Try again, or ask for less."),
			timeoutMs,
		);
		signal?.addEventListener("abort", stop);
		session = provider.open({
			...options,
			sessionId: null,
			// It may read, and everything else would have to be allowed first.
			accessMode: "ask",
			tools: tools?.((result) => end(undefined, result)) ?? [],
			onEvent: (event) => {
				if (event.type === "approval" && event.approval) {
					session?.answer(event.approval.id, "deny");
				}
				if (event.type === "item" && event.item.kind === "agent") {
					said = event.item.text;
				}
				if (event.type !== "end") return;
				end(
					event.end.type === "failed"
						? event.end.detail.slice(0, 300)
						: problems[event.end.type],
				);
			},
		});
		session.send({ parts: [{ type: "text", text }] });
	});
}
