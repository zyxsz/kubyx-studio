import { expect, test } from "bun:test";
import { toInstructions } from "./codex-history";

const message = (role: string, ...texts: string[]) =>
	JSON.stringify({
		type: "response_item",
		payload: {
			type: "message",
			role,
			content: texts.map((text) => ({ type: "input_text", text })),
		},
	});

test("everything Codex was told is shown, this app's part first", () => {
	const lines = [
		JSON.stringify({
			type: "session_meta",
			payload: { base_instructions: { text: "You are Codex, an agent" } },
		}),
		message("developer", "You are Codex, an agent"),
		message("developer", "You are Kubyx, a game maker."),
		message("developer", "<skills_instructions>\nOne"),
		message("user", "# AGENTS.md instructions for C:\\game\nBe nice"),
		message("user", "Hi"),
		message("developer", "Something later"),
	];
	expect(toInstructions(lines)).toEqual([
		{ name: "Kubyx Studio", text: "You are Kubyx, a game maker." },
		{ name: "Codex", text: "You are Codex, an agent" },
		{ name: "Skills", text: "<skills_instructions>\nOne" },
		{
			name: "AGENTS.md",
			text: "# AGENTS.md instructions for C:\\game\nBe nice",
		},
	]);
});
