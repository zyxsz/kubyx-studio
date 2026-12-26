import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Plan } from "@kubyx-studio/viewer/plan";
import { motionFiles, toModuleName, withOwnNames, writeMotion } from "./motion";
import { assemble } from "./publish";

const plan = (count: number): Plan => ({
	meshes: [{ size: [1, 2, 3], triangles: 12, hasPicture: false }],
	looks: [
		{
			material: "Wood",
			color: [1, 1, 1],
			transparency: 0,
			castsShadow: true,
			isThin: false,
		},
	],
	parts: Array.from({ length: count }, (_, index) => ({
		name: `Palm ${index + 1} Wood`,
		mesh: 0,
		look: 0,
		at: [index, 0, 0, 0, 0, 0, 1],
		scale: [1, 1, 1],
		joint: null,
	})),
	lights: [],
	solids: [],
	spawns: [],
	joints: [],
	clips: [],
	problems: [],
});

test("a large map is put together in several scripts Studio can take", () => {
	const scripts = assemble({
		id: "map",
		title: 'The "old" map',
		asset: "42",
		plan: plan(3000),
	});
	expect(scripts.length).toBe(1 + 5 + 1);
	for (const code of scripts) expect(code.length).toBeLessThan(200_000);
	expect(scripts[0]).toContain('\\"asset\\":\\"42\\"');
	// Copies of one thing stand together.
	expect(scripts[1]).toContain('\\"group\\":\\"Palm\\"');
});

const moving = (frames: number): Plan => ({
	...plan(1),
	joints: ["Leg", "Leg", "Root"].map((name) => ({
		name,
		parent: null,
		at: [0, 0, 0, 0, 0, 0, 1],
	})),
	clips: [
		{
			name: "Hero_Walk",
			loops: true,
			frames: Array.from({ length: frames }, (_, index) => ({
				time: index / 30,
				poses: [
					[0, 0, 0, 0, 0, 0, 0, 1],
					[1, index / 100, 0, 0, 0, 0, 0, 1],
				],
			})),
		},
	],
});

test("movements become Luau, and only joints that move are in it", () => {
	const own = withOwnNames(moving(3));
	expect(own.joints.map(({ name }) => name)).toEqual([
		"Leg",
		"Leg 2",
		"Root 2",
	]);
	const name = toModuleName("Hero, the brave");
	expect(name).toBe("HeroTheBraveMotion");
	const files = motionFiles(name, own, { Hero_Walk: 5 });
	const text = files["HeroTheBraveMotion.luau"] ?? "";
	expect(text).toContain("speed = 5,");
	expect(text).toContain(
		'["Leg 2"] = "0 0 0 0 0 0 10000 10 0 0 0 0 0 10000 20 0 0 0 0 0 10000"',
	);
	expect(text).not.toContain('["Leg"]');
});

test("a movement too long for one script gets shorter files", () => {
	const files = motionFiles("M", withOwnNames(moving(20_000)), {});
	expect(Object.keys(files)).toEqual(["M.luau"]);
	expect(files["M.luau"]?.length).toBeLessThan(200_000);
	const two = moving(6000);
	two.clips.push({ ...(two.clips[0] as Plan["clips"][number]), name: "Run" });
	expect(Object.keys(motionFiles("M", withOwnNames(two), {}))).toEqual([
		"M/init.luau",
		"M/Clip1.luau",
		"M/Clip2.luau",
	]);
});

test("the app's own files are replaced, and the player and other people's files stay", async () => {
	const folder = await mkdtemp(join(tmpdir(), "kubyx-motion-"));
	try {
		const files = motionFiles("M", withOwnNames(moving(3)), {});
		expect(await writeMotion(folder, "M", files)).toEqual({ isNew: true });
		await writeFile(join(folder, "ModelPlayer.luau"), "-- mine");
		expect(await writeMotion(folder, "M", files)).toEqual({ isNew: false });
		expect(await readFile(join(folder, "ModelPlayer.luau"), "utf8")).toBe(
			"-- mine",
		);
		await writeFile(join(folder, "M.luau"), "return {}");
		await expect(writeMotion(folder, "M", files)).rejects.toThrow(
			"didn't write it",
		);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
