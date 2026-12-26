import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Project } from "@kubyx-studio/api/contract";
import { GROUPS, nameOf } from "./groups";
import { ModelRoom } from "./room";
import { modelTools } from "./tools";
import { saveWay } from "./way";

const folder = await mkdtemp(join(tmpdir(), "kubyx-groups-"));
afterAll(() => rm(folder, { recursive: true, force: true }));
const project: Project = { id: "p", name: "Game", path: folder, openedAt: 0 };
const room = new ModelRoom({
	changed: () => {},
	projects: () => [project],
	isWorking: () => false,
	dataFolder: join(folder, "data"),
	address: "",
});
const tools = modelTools(room, project, {
	threadId: "t",
	useWay: async () => {},
	review: async () => "",
});
saveWay(project, "blender");
const use = async (name: string, input: Record<string, unknown>) =>
	String(await tools.find((tool) => tool.name === name)?.run(input));
const { groups } = room;

test("a path makes what's missing, and finds what's there", async () => {
	const rare = await groups.at(project, "Pets / Rare");
	expect(rare).toBe("rare");
	expect(await groups.at(project, "pets/RARE")).toBe("rare");
	// The same name somewhere else is another group.
	expect(await groups.at(project, "Weapons / Rare")).toBe("rare-2");
	const all = await groups.all(project);
	expect(all.map(({ id }) => nameOf(all, id)).sort()).toEqual([
		"Pets",
		"Pets / Rare",
		"Weapons",
		"Weapons / Rare",
	]);
	expect(await groups.at(project, " / ")).toBeNull();
});

test("a group never ends up in itself", async () => {
	const move = (group: string, to: string) =>
		room.move(project, { models: [], groups: [group], to });
	await expect(move("pets", "rare")).rejects.toThrow("into itself");
	await expect(move("pets", "pets")).rejects.toThrow("into itself");
	await expect(move("pets", "gone")).rejects.toThrow("no longer exists");
	// Two people moved them at the same time, and git put both together.
	for (const [id, parent] of [
		["loop-a", "loop-b"],
		["loop-b", "loop-a"],
	]) {
		await writeFile(
			join(folder, GROUPS, `${id}.json`),
			JSON.stringify({ title: id, parent }),
		);
	}
	const all = await groups.all(project);
	expect(
		all.filter(({ id }) => id.startsWith("loop")).map(({ parent }) => parent),
	).toEqual([null, null]);
	await groups.delete(project, "loop-a");
	await groups.delete(project, "loop-b");
});

test("agents sort models, and what was in a deleted group moves up", async () => {
	await use("model_start", {
		title: "Corgi",
		kind: "entity",
		group: "Pets / Rare",
	});
	await use("model_start", { title: "Coin", kind: "object" });
	const text = await use("model_groups", {
		groups: [{ path: "Pets", about: "Everything that follows a player." }],
		move: [{ models: ["coin"], to: "Money" }],
	});
	expect(text).toContain("- Pets: Everything that follows a player.");
	expect(text).toContain("- Money (`coin`)");
	expect(await use("model_list", {})).toContain("# Group “Pets / Rare”");

	await room.deleteGroup(project, "pets");
	const { models, groups: left } = await room.all(project);
	expect(left.find(({ id }) => id === "rare")?.parent).toBeNull();
	await room.deleteGroup(project, "rare");
	const corgi = (await room.all(project)).models.find(
		({ id }) => id === "corgi",
	);
	expect(models).toHaveLength(2);
	expect(corgi?.group).toBeNull();
	// Another round leaves it where it is.
	await use("model_start", { model: "coin", title: "Coin", kind: "object" });
	expect(
		(await room.all(project)).models.find(({ id }) => id === "coin")?.group,
	).toBe("money");
});
