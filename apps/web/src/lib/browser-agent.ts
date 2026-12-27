import type { BrowserCall, Shown } from "@kubyx-studio/api/contract";
import * as React from "react";
import { api } from "./api";
import { callForAgent, openForAgent } from "./browser";
import { isDesktop } from "./desktop";

const wordsOf = (error: unknown) => {
	const text = error instanceof Error ? error.message : String(error);
	// The remote control answers with JSON when something went wrong.
	return text.match(/"message":\s*"([^"]+)"/)?.[1] ?? text;
};

/** Does in the side panel's browser what agents ask for. */
export function useBrowserAgent(
	openPanel: (threadId: string) => void,
	openShown: (kind: "design" | "model", shown: Shown, threadId: string) => void,
) {
	const show = React.useRef(openPanel);
	show.current = openPanel;
	const beside = React.useRef(openShown);
	beside.current = openShown;
	React.useEffect(() => {
		// Only the real window has that browser.
		if (!isDesktop) return;
		const perform = async (call: BrowserCall) => {
			if (call.do === "send") {
				return callForAgent(call.threadId, call.method, call.params);
			}
			if (call.do === "show") {
				return beside.current(call.kind, call.shown, call.threadId);
			}
			show.current(call.threadId);
			await openForAgent(call.threadId, call.url);
		};
		const { unsubscribe } = api.browser.watch.subscribe(undefined, {
			onData: (call) =>
				void perform(call)
					.then(
						(result) => ({ result: JSON.stringify(result ?? null) }),
						(error) => ({ error: wordsOf(error).slice(0, 1500) }),
					)
					.then((answer) =>
						api.browser.answer.mutate({ id: call.id, ...answer }),
					)
					.catch(() => {}),
		});
		return unsubscribe;
	}, []);
}
