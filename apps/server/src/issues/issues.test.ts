import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb, prepareDb } from "@kubyx-studio/db";
import { toAppAction, withAppResult } from "../agents/app-tools";
import { Store } from "../store";
import { Issues } from "./issues";
import { issueTools } from "./tools";

const projectId = randomUUID();
const threadId = randomUUID();
let folder: string;
let db: ReturnType<typeof createDb>;
let store: Store;
let issues: Issues;

beforeEach(async () => {
	folder = mkdtempSync(join(tmpdir(), "kubyx-issues-"));
	db = createDb({
		DATABASE_URL: `file:${join(folder, "test.db").replaceAll("\\", "/")}`,
	});
	await prepareDb(db);
	store = new Store(db);
	await store.saveProject({
		id: projectId,
		name: "Game",
		path: folder,
		openedAt: 1,
	});
	issues = await Issues.open(store, () => {});
});
afterEach(async () => {
	await store.saveValue("last", 1);
	db.$client.close();
	try {
		rmSync(folder, { recursive: true, force: true });
	} catch {
		// Windows can hold on to a database file a little longer.
	}
});

/** Uses a tool the way an agent does. */
async function use(name: string, input: Record<string, unknown>) {
	const tool = issueTools({
		issues,
		projectId,
		threadId,
		nameOf: () => "Fixing things",
		sources: (playtestId, comments) =>
			comments.map((number) => ({
				playtestId,
				commentId: `c${number}`,
				second: 42,
				text: "The shop is dark",
				image: null,
			})),
		pictures: async () => [],
	}).find((candidate) => candidate.name === name);
	if (!tool) throw new Error(name);
	const result = await tool.run(input);
	return typeof result === "string" ? result : result.text;
}

const plan = () =>
	use("issue_plan", {
		title: "Overnight fixes",
		kind: "work",
		brief: "Only small things.",
	});
const three = () =>
	use("issue_create", {
		plan: "overnight",
		issues: [
			{
				title: "Shop has light",
				spec: "Add a lamp.",
				priority: "high",
				playtest: { id: "p", comments: [1] },
			},
			{ title: "Lamp flickers", spec: "At night.", blocked_by_new: [1] },
			{ title: "Which color?", spec: "Ask.", status: "needs-info" },
		],
	});

test("an agent plans, and works through the plan in order", async () => {
	await plan();
	expect(await three()).toBe(
		"Created:\n#1 [ready-for-agent, high] Shop has light\n#2 [ready-for-agent] Lamp flickers (blocked by #1)\n#3 [needs-info] Which color?",
	);
	expect(await use("issue_list", { plan: "Overnight" })).toEndWith("Next: #1");
	const read = await use("issue_read", { number: 1 });
	expect(read).toContain("1. At 0:42: The shop is dark");
	expect(read).toContain("Blocks: #2");

	await use("issue_update", { number: 1, status: "in-progress" });
	expect(issues.find(projectId, 1)).toMatchObject({
		status: "in-progress",
		threadId,
		closedAt: null,
	});
	expect(
		await use("issue_update", { number: 1, status: "done", note: "Added it." }),
	).toEndWith("Next in this plan: #2 Lamp flickers");
	const list = await use("issue_list", {});
	expect(list).toContain("1 of 3 closed");
	expect(list).not.toContain("Shop has light");
	expect(issues.find(projectId, 1).history.map(({ what }) => what)).toEqual([
		"created",
		"status",
		"status",
	]);
	expect(use("issue_list", { plan: "Nothing" })).rejects.toThrow(
		"These exist: “Overnight fixes”",
	);
});

test("one decision changes passages of the brief and of several issues at once", async () => {
	await plan();
	await three();
	expect(
		await use("issue_plan", {
			title: "Overnight fixes",
			replace: [
				{ old: "small things", new: "large things" },
				{ issue: 1, old: "a lamp", new: "two lamps, for $& and $1" },
				{ issue: 1, old: "two lamps", new: "three lamps" },
				{ issue: 2, old: "At night.", new: "By day." },
			],
		}),
	).toBe("Changed the plan “Overnight fixes”, #1 and #2.");
	expect(issues.findPlan(projectId, "overnight").brief).toBe(
		"Only large things.",
	);
	expect(issues.find(projectId, 1).spec).toBe(
		"Add three lamps, for $& and $1.",
	);
	expect(issues.find(projectId, 2).spec).toBe("By day.");
	await use("issue_update", {
		number: 3,
		status: "ready-for-agent",
		replace: [{ old: "Ask.", new: "Red." }],
	});
	expect(issues.find(projectId, 3)).toMatchObject({
		spec: "Red.",
		status: "ready-for-agent",
	});
	// One that doesn't fit changes nothing at all.
	const fail = (replace: object[]) =>
		use("issue_plan", { title: "Overnight fixes", replace });
	await expect(
		fail([
			{ old: "large", new: "small" },
			{ issue: 2, old: "At night.", new: "x" },
		]),
	).rejects.toThrow("#2 doesn't have this passage");
	await expect(fail([{ old: "l", new: "x" }])).rejects.toThrow("2 times");
	expect(issues.findPlan(projectId, "overnight").brief).toBe(
		"Only large things.",
	);
	await expect(
		use("issue_plan", { title: "New one", replace: [{ old: "a", new: "b" }] }),
	).rejects.toThrow("no plan");
});

test("the order, plans and numbers stay after a restart", async () => {
	await plan();
	await three();
	await use("issue_update", { number: 3, before: 1 });
	const [first] = issues.inPlan(
		projectId,
		issues.plansOf(projectId)[0]?.id ?? "",
	);
	expect(first?.number).toBe(3);
	await issues.remove(issues.find(projectId, 1).id);
	expect(issues.find(projectId, 2).blockedBy).toEqual([]);
	await issues.remove(issues.find(projectId, 3).id);
	await store.saveValue("last", 1);
	issues = await Issues.open(store, () => {});
	const { plans, issues: all } = issues.work(projectId);
	expect(all.map(({ number }) => number)).toEqual([2]);
	const [made] = issues.create(projectId, [{ title: "New", spec: "" }], null);
	expect(made?.number).toBe(4);
	issues.removePlan(plans[0]?.id ?? "");
	expect(issues.find(projectId, 2).planId).toBeNull();
});

test("steps say which issue it was", () => {
	const update = toAppAction("issue_update", { number: 1, status: "done" });
	expect(
		update &&
			withAppResult(
				update,
				"#1 [done, high] Shop has light\nNext in this plan: #2 Lamp",
			),
	).toMatchObject({ about: "#1 Shop has light", status: "done" });
	const create = toAppAction("issue_create", {
		issues: [{ title: "A", priority: "high" }, { title: "B" }],
	});
	expect(
		create &&
			withAppResult(
				create,
				"Created:\n#4 [ready-for-agent, high] A\n#5 [ready-for-agent] B",
			),
	).toMatchObject({
		about: "2 issues",
		items: [{ title: "#4 A", detail: "Priority: high" }, { title: "#5 B" }],
	});
});
