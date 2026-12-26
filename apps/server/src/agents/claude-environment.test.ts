import { expect, test } from "bun:test";
import { claudeEnvironment } from "./claude";

test("Claude knows this app by its own name, because the SDK's takes more of the 5-hour limit", () => {
	expect(claudeEnvironment({})).toMatchObject({
		CLAUDE_CODE_ENTRYPOINT: "kubyx-studio",
		// Another name would bring these tools along.
		CLAUDE_CODE_ARTIFACT: "0",
	});
	// Not by the name of what started it.
	const inherited = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "t3-code" };
	expect(claudeEnvironment(inherited).CLAUDE_CODE_ENTRYPOINT).toBe(
		"kubyx-studio",
	);
});

test("with a key for the API, the SDK keeps its own name", () => {
	expect(claudeEnvironment({ ANTHROPIC_API_KEY: "key" })).not.toHaveProperty(
		"CLAUDE_CODE_ENTRYPOINT",
	);
});

test("what another Claude session handed down stays with that session", () => {
	const own = { PATH: "p", CLAUDE_CODE_USE_BEDROCK: "1" };
	const session = {
		CLAUDE_CODE_SESSION_ID: "other",
		CLAUDE_CODE_MESSAGING_TOKEN: "secret",
		CLAUDE_PROJECT_DIR: "C:/other",
	};
	const env = claudeEnvironment({ ...own, ...session, CLAUDECODE: "1" });
	expect(env).toMatchObject(own);
	for (const name of ["CLAUDECODE", ...Object.keys(session)]) {
		expect(env).not.toHaveProperty(name);
	}
	// Without Claude Code around it, the user set them.
	const mine = {
		CLAUDE_PROJECT_DIR: "C:/mine",
		CLAUDE_CODE_ENTRYPOINT: "mine",
	};
	expect(claudeEnvironment(mine)).toMatchObject(mine);
});
