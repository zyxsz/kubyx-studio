import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorkflowRun } from "@kubyx-studio/api/contract";
import { workflowTools } from "./tools";
import { readSteps, WORKFLOWS, Workflows } from "./workflows";

const path = mkdtempSync(join(tmpdir(), "kubyx-workflows-"));
const project = { id: "p", name: "Game", path, openedAt: 0 };
let kept: WorkflowRun[] = [];
const workflows = new Workflows({
	changed: () => {},
	saveRuns: (runs) => {
		kept = runs;
	},
});
const use = async (name: string, input: Record<string, unknown> = {}) => {
	const tool = workflowTools(workflows, project, "thread").find(
		(one) => one.name === name,
	);
	return String(await tool?.run(input as never));
};

afterAll(() => rmSync(path, { recursive: true, force: true }));

test("a workflow is a file that people can read and change", async () => {
	const said = await use("workflow_save", {
		title: "Pet pace",
		about: "Sets the paces: slow and fast",
		categories: ["3D", "3d", "Pets"],
		steps: [
			{ title: "Read the speeds", text: "# Where\nIn PetConfig" },
			{ title: "Ask for a review", text: "" },
		],
	});
	expect(said).toContain("`pet-pace`");
	const file = join(path, WORKFLOWS, "pet-pace.md");
	const text = readFileSync(file, "utf8");
	expect(text).toContain("## 1. Read the speeds");
	expect(await workflows.get(project, "pet-pace")).toMatchObject({
		title: "Pet pace",
		about: "Sets the paces: slow and fast",
		categories: ["3d", "Pets"],
		steps: [
			{ title: "Read the speeds", text: "### Where\nIn PetConfig" },
			{ title: "Ask for a review", text: "" },
		],
	});
	writeFileSync(file, text.replace("In PetConfig", "In PetSpeeds"));
	expect(await use("workflow_list", { workflow: "pet-pace" })).toContain(
		"In PetSpeeds",
	);
	// Only what's said changes.
	await use("workflow_save", { workflow: "pet-pace", title: "Pet paces" });
	expect(await workflows.get(project, "pet-pace")).toMatchObject({
		title: "Pet paces",
		categories: ["3d", "Pets"],
	});
	expect(use("workflow_save", { title: "Nothing" })).rejects.toThrow("step");
	expect(workflows.get(project, "../secret")).rejects.toThrow("no such");
});

test("a run goes from step to step, and the app remembers it", async () => {
	const begun = await use("workflow_start", { workflow: "pet-pace" });
	expect(begun).toContain("Step 2 of 2: Ask for a review");
	const next = await use("workflow_step", { result: "done", note: "Found 3" });
	expect(next).toStartWith("Step 1 of 2 is done: Read the speeds.");
	expect(next).toContain("# Step 2 of 2: Ask for a review");
	expect(kept[0]?.steps).toMatchObject([
		{ state: "done", note: "Found 3" },
		{ state: "running" },
	]);
	expect(
		await use("workflow_step", { result: "skipped", note: "Not needed" }),
	).toContain("finished");
	expect(kept[0]).toMatchObject({ state: "done" });
	expect(use("workflow_step", { result: "done", note: "x" })).rejects.toThrow(
		"No workflow runs",
	);
	// Another one takes the place of the one that runs.
	await use("workflow_start", { workflow: "pet-pace" });
	await use("workflow_start", { workflow: "pet-pace" });
	expect(kept.map(({ state }) => state).sort()).toEqual([
		"done",
		"running",
		"stopped",
	]);
	workflows.forgetThread("thread");
	expect(kept).toEqual([]);
});

test("steps written by hand don't need numbers", () => {
	expect(readSteps("Intro\n\n## Look\nhere\n## 2) Build\n")).toEqual([
		{ title: "Look", text: "here" },
		{ title: "Build", text: "" },
	]);
});
