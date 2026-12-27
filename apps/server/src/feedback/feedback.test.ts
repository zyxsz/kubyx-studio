import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { defineTool, instructionsFor } from "../agents/agent";
import { toAppAction } from "../agents/app-tools";
import type { Store } from "../store";
import { type AgentReport, anonymous, FeedbackBox, MOST } from "./feedback";
import { counted, FEEDBACK, feedbackTool } from "./tools";

let folder = "";
let values: Map<string, unknown>;
const who = { provider: "claude" as const, model: "opus" };
const names = () => ["treasure-tide", "Treasure Tide (Dev)"];
const open = () =>
	FeedbackBox.open(
		{
			value: async (key: string) => structuredClone(values.get(key)),
			saveValue: async (key: string, value: unknown) =>
				void values.set(key, structuredClone(value)),
		} as unknown as Store,
		"1.2.0",
		names,
	);
const report: AgentReport = {
	kind: "problem",
	tool: "design_comments",
	title: "The set input of design_comments needs a note",
	happened: "I set a comment to done and it was refused.",
};

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "kubyx-feedback-"));
	values = new Map();
});
afterEach(() => rm(folder, { recursive: true, force: true }));

test("nothing says whose PC or game it is", () => {
	const text = `Treasure-Tide at ${homedir()}\\www\\treasure-tide\\a.luau, C:/games/x.rbxl and "D:\\Work\\y", by me@mail.com, see https://roblox.com/games/123, in Treasure Tide (Dev). The petshop stays.`;
	expect(anonymous(text, names())).toBe(
		'[name] at [path], [path] and "[path]", by [email], see [link], in [name]. The petshop stays.',
	);
});

test("the same report twice is one that came twice", async () => {
	const box = await open();
	box.fromAgent("a", report, who);
	const again = box.fromAgent(
		"b",
		{ ...report, title: "design_comments needs a note for the set input" },
		who,
	);
	expect(again?.count).toBe(2);
	box.fromAgent("b", { ...report, tool: "studio_run" }, who);
	box.fromAgent("b", { ...report, title: "Something else entirely" }, who);
	expect(box.list().reports).toHaveLength(3);
	// It's still there the next time the app opens.
	await box.flush();
	expect((await open()).list().reports).toHaveLength(3);
});

test("a Thread can only send so many", async () => {
	const box = await open();
	const send = (index: number) =>
		box.fromAgent("a", { ...report, tool: `tool_${index}` }, who);
	for (let index = 0; index < MOST; index++) expect(send(index)).not.toBeNull();
	expect(send(MOST)).toBeNull();
	expect(box.fromAgent("b", report, who)).not.toBeNull();
});

test("calls are counted, and the same error only once", async () => {
	const box = await open();
	let next: "fine" | "bad" | "throw" = "fine";
	let pet = 0;
	const [tool] = counted(
		[
			defineTool({
				name: "design_look",
				description: "",
				input: { design: z.string() },
				run: async () => {
					if (next === "throw")
						throw new Error(`There’s no Design “pet-${pet++}”.`);
					return {
						text: "its secret code",
						pictures: [],
						isFailure: next === "bad",
					};
				},
			}),
		],
		(...call) => box.count("a", ...call),
	);
	await tool?.run({});
	next = "bad";
	await tool?.run({});
	next = "throw";
	for (let times = 0; times < 3; times++) {
		expect(tool?.run({})).rejects.toThrow("pet-");
	}
	await new Promise((resolve) => setTimeout(resolve, 5));
	box.count("a", "design_look", "misused", "Invalid input: expected string");
	expect(box.list().tools).toEqual([
		{
			tool: "design_look",
			version: "1.2.0",
			calls: 6,
			misused: 1,
			failed: 3,
			unsuccessful: 1,
			errors: [
				{ text: "There’s no Design “…”.", count: 3 },
				{ text: "Invalid input: expected string", count: 1 },
			],
		},
	]);
	// A report brings along what the tool said last in this Thread.
	expect(
		box.fromAgent("a", { ...report, tool: "design_look" }, who)?.error,
	).toBe("Invalid input: expected string");
	expect(
		box.fromAgent("b", { ...report, tool: "design_look", kind: "idea" }, who)
			?.error,
	).toBeUndefined();
});

test("only so many different errors are kept, and a frequent one stays", async () => {
	const box = await open();
	const word = (index: number) => String.fromCharCode(97 + index).repeat(4);
	for (let times = 0; times < 3; times++)
		box.count("a", "x", "failed", "often");
	for (let index = 0; index < 20; index++) {
		box.count("a", "x", "failed", word(index));
	}
	const errors = box.list().tools[0]?.errors ?? [];
	expect(errors).toHaveLength(8);
	expect(errors[0]).toEqual({ text: "often", count: 3 });
	expect(errors.at(-1)?.text).toBe(word(19));
});

test("one file has everything, and what's deleted is gone", async () => {
	const box = await open();
	box.count("a", "studio_run", "failed", "It gave up");
	box.fromAgent("a", report, who);
	await box.fromUser("idea", "A dark blue theme\nwith stars");
	const file = await Bun.file(await box.export(folder)).json();
	expect(file).toMatchObject({
		format: "kubyx-studio-feedback/2",
		version: "1.2.0",
		tools: [{ tool: "studio_run", failed: 1 }],
	});
	expect(file.reports).toHaveLength(2);
	expect(file.reports).toContainEqual(
		expect.objectContaining({
			from: "user",
			title: "A dark blue theme",
			text: "A dark blue theme\nwith stars",
		}),
	);
	// The next file begins after this one, and what comes again is still the same report.
	expect(box.list()).toMatchObject({
		reports: [],
		tools: [],
		passedOn: { reports: 2 },
	});
	const again = box.fromAgent("b", report, who);
	expect(again?.count).toBe(2);
	expect(file.reports.map(({ id }: { id: string }) => id)).toContain(again?.id);
	await box.fromUser("idea", "Another one");
	const [first] = box.list().reports;
	await box.remove(first?.id);
	expect(box.list().reports).toHaveLength(1);
	await box.remove();
	expect(box.list()).toMatchObject({ reports: [], tools: [] });
	expect((await open()).list().reports).toEqual([]);
});

test("agents only hear about it when they can do it", async () => {
	const sent: AgentReport[] = [];
	const tool = feedbackTool((one) => sent.push(one), ["design_look"]);
	const ask = (tools: (typeof tool)[]) => instructionsFor({ tools });
	expect(ask([tool])).toContain("tell its makers with app_feedback");
	expect(ask([])).not.toContain("app_feedback");
	const answer = await tool.run({
		...report,
		tool: "mcp__kubyx__design_look",
	});
	expect(sent[0]?.tool).toBe("design_look");
	expect(answer).not.toContain("no tool");
	expect(await tool.run({ ...report, tool: "Bash" })).toContain(
		"no tool “Bash”",
	);
	expect(toAppAction(FEEDBACK, report)).toMatchObject({
		type: "feedback",
		title: report.title,
	});
});
