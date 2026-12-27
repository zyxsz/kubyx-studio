import { expect, test } from "bun:test";
import {
	type CodexItem,
	toAgentTitle,
	toEdit,
	toResult,
	toSteps,
} from "./codex-steps";

const folder = "C:\\games\\sky";

const command = (
	text: string,
	actions: Extract<
		CodexItem,
		{ type: "commandExecution" }
	>["commandActions"] = [{ type: "unknown", command: text }],
) =>
	toSteps(
		{
			id: "1",
			type: "commandExecution",
			command: `"C:\\powershell.exe" -Command '${text}'`,
			commandActions: actions,
			aggregatedOutput: "a\r\nb",
			status: "completed",
			exitCode: 0,
		},
		folder,
	)[0]?.action;

test("a command shows without the shell around it", () => {
	expect(command("bun test")).toEqual({
		type: "command",
		command: "bun test",
		output: "a\nb",
	});
});

test("Codex' own pictures show what they were made from", () => {
	const item = {
		id: "1",
		type: "imageGeneration",
		status: "completed",
		revisedPrompt: "A red apple",
		savedPath: "C:\\codex\\apple.png",
		inputImages: [{ path: "C:\\style.png" }],
		failure: null,
	} as const;
	expect(
		toSteps({ ...item, inputImages: [...item.inputImages] }, folder),
	).toEqual([
		{
			id: "1",
			action: {
				type: "picture",
				tool: "generate",
				about: "",
				model: "codex",
				prompt: "A red apple",
				files: ["C:\\codex\\apple.png"],
				from: ["C:\\style.png"],
			},
		},
	]);
	expect(
		toResult({
			id: "1",
			type: "imageGeneration",
			status: "completed",
			failure: { type: "usageLimitExceeded", resetsAt: null },
		}),
	).toMatchObject({ status: "failed" });
});

test("commands that only look around count as exploring", () => {
	expect(command("Get-Content -LiteralPath src/a.luau -TotalCount 3")).toEqual({
		type: "explore",
		files: ["src/a.luau"],
		searches: [],
	});
	expect(command("Get-Content a.luau | Set-Content b.luau")?.type).toBe(
		"command",
	);
	expect(
		command("rg coins", [
			{ type: "search", command: "rg coins", query: "coins", path: null },
		]),
	).toEqual({ type: "explore", files: [], searches: ["coins"] });
});

test("changed, new and deleted files become diffs", () => {
	const path = "C:\\games\\sky\\src\\a.luau";
	expect(
		toEdit(
			{
				path,
				kind: { type: "update" },
				diff: "@@ -1,2 +1,2 @@\n-one\r\n+hello\r\n two\r\n",
			},
			folder,
		),
	).toEqual({
		type: "edit",
		path: "src/a.luau",
		isNew: false,
		added: 1,
		removed: 1,
		patch:
			"--- a/src/a.luau\n+++ b/src/a.luau\n@@ -1,2 +1,2 @@\n-one\n+hello\n two\n",
	});
	expect(
		toEdit({ path, kind: { type: "add" }, diff: "one\ntwo\n" }, folder),
	).toMatchObject({ isNew: true, added: 2, removed: 0 });
	expect(
		toEdit({ path, kind: { type: "delete" }, diff: "one\n" }, folder),
	).toMatchObject({ isDeleted: true, added: 0, removed: 1 });
});

test("the app's own tools lead to the Delegate", () => {
	expect(
		toSteps(
			{
				id: "1",
				type: "dynamicToolCall",
				tool: "delegate",
				status: "completed",
				arguments: { title: "Paint", task: "…" },
				contentItems: [{ type: "inputText", text: '{"delegate_id":"abc"}' }],
			},
			folder,
		)[0]?.action,
	).toEqual({ type: "delegate", about: "Paint", threadId: "abc" });
});

test("subagents get a readable name", () => {
	expect(toAgentTitle("/root/read_first_line")).toBe("Read first line");
});
