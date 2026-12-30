import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelReview, Project } from "@kubyx-studio/api/contract";
import type { ToolResult } from "../agents/agent";
import { areSame, movesOf, rateOf, readGlb } from "./glb";
import { toSlug } from "./models";
import { ModelRoom, spoken, toPaces } from "./room";
import { describeCamera, describeComment, modelTools, toStage } from "./tools";
import { saveWay, wayOf } from "./way";

const folder = await mkdtemp(join(tmpdir(), "kubyx-models-"));
afterAll(() => rm(folder, { recursive: true, force: true }));

/** A GLB with one triangle, and an animation that turns it. */
function glb(turn = 1) {
	const numbers = new Float32Array([
		...[0, 0, 0, 1, 0, 0, 0, 1, 0],
		...[0, 0.5],
		...[0, 0, 0, 1, 0, 0, turn, 0],
	]);
	const body = Buffer.from(numbers.buffer);
	const json = Buffer.from(
		JSON.stringify({
			asset: { version: "2.0" },
			nodes: [
				{ name: "Body", mesh: 0 },
				{ name: "Puff", mesh: 0, extras: { fx: 1 } },
			],
			meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
			accessors: [
				{ count: 3, bufferView: 0 },
				{ count: 2, bufferView: 1, max: [0.5] },
				{ count: 2, bufferView: 2 },
			],
			bufferViews: [
				{ byteOffset: 0, byteLength: 36 },
				{ byteOffset: 36, byteLength: 8 },
				{ byteOffset: 44, byteLength: 32 },
			],
			materials: [{}],
			animations: [
				{
					name: "Pet_Walk",
					samplers: [{ input: 1, output: 2 }],
					channels: [{ target: { node: 0, path: "rotation" } }],
				},
			],
		}).padEnd(1200),
	);
	const head = Buffer.alloc(20);
	head.write("glTF", 0, "latin1");
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(20 + json.length + 8 + body.length, 8);
	head.writeUInt32LE(json.length, 12);
	head.write("JSON", 16, "latin1");
	const middle = Buffer.alloc(8);
	middle.writeUInt32LE(body.length, 0);
	middle.write("BIN\0", 4, "latin1");
	return Buffer.concat([head, json, middle, body]);
}

const project: Project = {
	id: "p",
	name: "Game",
	path: join(folder, "game"),
	openedAt: 0,
};
const reviews: Omit<ModelReview, "id" | "at">[] = [];
const room = new ModelRoom({
	changed: () => {},
	projects: () => [project],
	isWorking: () => true,
	dataFolder: join(folder, "data"),
	address: "",
});
const tools = modelTools(room, project, {
	threadId: "t",
	useWay: async (way) => saveWay(project, way),
	review: async (_id, _title, review) => {
		reviews.push(review);
		return "Asked.";
	},
});
const use = async (name: string, input: Record<string, unknown>) => {
	const result = await tools.find((tool) => tool.name === name)?.run(input);
	return typeof result === "string"
		? result
		: ((result as ToolResult).text ?? "");
};

test("a file says what's in it, and effects don't count as the model", async () => {
	const path = join(folder, "one.glb");
	await writeFile(path, glb());
	const facts = await readGlb(path);
	expect(facts).toMatchObject({ triangles: 1, parts: 1, effects: 1 });
	expect(facts.clips).toMatchObject([{ name: "Pet_Walk", seconds: 0.5 }]);
	await writeFile(path, glb(0.5));
	expect((await readGlb(path)).clips[0]?.stamp).not.toBe(facts.clips[0]?.stamp);
});

test("a GLB says how many frames a second it has, or its keys do", async () => {
	const at = (fps: number, count: number) =>
		Array.from({ length: count }, (_, index) => Math.fround(index / fps));
	expect(rateOf(at(60, 91))).toBe(60);
	expect(rateOf(at(30, 20))).toBe(30);
	expect(rateOf(at(60, 4))).toBeNull();
	expect(rateOf([0, 0.1, 0.15, 0.4, 0.5, 0.8, 0.9, 1.2, 1.3])).toBeNull();
	// A pose every half second is no frame rate.
	expect(rateOf(at(2, 12))).toBeNull();

	const path = join(folder, "said.glb");
	const said = glb().toString("latin1");
	const own = '"name":"Pet_Walk",';
	const more = `${own}"extras":{"fps":60,"start":1},`;
	// The spaces after its description make room for it.
	await writeFile(
		path,
		Buffer.from(
			said.replace(own, more).replace(" ".repeat(more.length - own.length), ""),
			"latin1",
		),
	);
	expect((await readGlb(path)).clips).toMatchObject([{ fps: 60, start: 1 }]);
});

test("nobody chose yet, so the agent has to ask before it starts", async () => {
	const start = { title: "Corgi, the Brave", kind: "entity" };
	const asked = await use("model_start", start);
	expect(asked).toContain("Nothing was started");
	expect(asked).toContain("question tool");
	expect((await room.all(project)).models).toEqual([]);
	expect(await use("model_way", { way: "blender" })).toContain("Z is up");
	expect(wayOf(project)).toBe("blender");
});

test("a script makes a model too, and comments speak of its own axes", async () => {
	const file = join(folder, "cup.ts");
	await writeFile(
		file,
		`import { Model, Shape } from "kubyx";
const cup = (color) => new Model("Cup").part("Cup", new Shape().box([2, 3, 1], { at: [0, 1.5, 0], color }));
export default () => cup("#ff0000");
export const blue = () => cup("#0000ff");`,
	);
	const started = await use("model_start", {
		title: "Cup",
		kind: "object",
		way: "code",
	});
	expect(started).toContain("It's made with Native code");
	expect(started).toContain("the model looks along -Z");
	const shown = await use("model_show", {
		model: "cup",
		variants: [
			{ title: "Red", file },
			{ title: "Blue", file, part: "blue" },
		],
	});
	expect(shown).toContain("2.0 × 1.0 × 3.0 studs");
	const found = (await room.all(project)).models.find(({ id }) => id === "cup");
	expect(found?.variants.map(({ way }) => way)).toEqual(["code", "code"]);
	const broken = await use("model_show", {
		model: "cup",
		variants: [{ title: "Green", file, part: "green" }],
	});
	expect(broken).toContain("exports no `green`. It has: ");
	// Another round of it stays the way it was made, whatever the Project chose.
	expect(
		await use("model_start", { model: "cup", title: "Cup", kind: "object" }),
	).toContain("It's made with Native code");
	const text = describeComment(
		{
			id: "c",
			at: 0,
			text: "Higher",
			variant: "red",
			clip: null,
			frame: null,
			pace: null,
			size: null,
			point: [1, 2, 3],
			part: "Cup",
			bone: null,
			camera: { position: [0, 0, 9], target: [0, 0, 0] },
			picture: false,
			isSent: false,
			isDone: false,
		},
		0,
		await room.models.get(project, "cup"),
	);
	expect(text).toContain("at -1.00, 2.00, -3.00 in the script");
	// The user hears which files go with it.
	const source = join(room.models.folder(project, "cup"), "source");
	await mkdir(source);
	await writeFile(join(source, "model.ts"), "");
	const [cup] = (await room.all(project)).models;
	expect(cup?.ownFiles).toEqual(["source/model.ts"]);
	await room.delete(project, "cup");
}, 30_000);

test("from the first step to the user's answer", async () => {
	expect(
		await use("model_start", { title: "Corgi, the Brave", kind: "entity" }),
	).toContain("`corgi-the-brave`");
	const id = "corgi-the-brave";
	await use("model_progress", { model: id, step: "Shaping", share: 0.3 });
	let [found] = (await room.all(project)).models;
	expect(found).toMatchObject({
		status: "working",
		share: 0.3,
		isWorking: true,
	});
	expect(found?.steps.at(-1)?.text).toBe("Shaping");
	await expect(
		use("model_review", { model: id, ask: "Good?" }),
	).rejects.toThrow("Nothing was shown");

	const file = join(folder, "one.glb");
	await writeFile(file, glb());
	const shown = await use("model_show", {
		model: id,
		variants: [
			{ title: "Plain", file },
			{ title: "Plain", file },
		],
	});
	expect(shown).toContain("animation `Pet_Walk`: frames 0–15 at 30 fps, loops");
	[found] = (await room.all(project)).models;
	expect(found?.status).toBe("ready");
	expect(found?.variants.map(({ id }) => id)).toEqual(["plain", "plain-2"]);
	expect(found?.variants[0]?.clips[0]).toMatchObject({
		title: "Walk",
		isApproved: false,
	});

	await expect(
		use("model_review", { model: id, ask: "Good?", animations: ["Jump"] }),
	).rejects.toThrow("no animation Jump");
	await use("model_review", {
		model: id,
		ask: "Does it limp?",
		animations: ["Pet_Walk"],
		focus: { animation: "Pet_Walk", from: 3, to: 9 },
	});
	expect(reviews[0]?.focus).toEqual({ clip: "Pet_Walk", from: 3, to: 9 });
});

test("a movement is the same wherever it lies on the timeline, and whatever stands still beside it", () => {
	const turn = (from: number, far = 0.3) => ({
		name: "Leg",
		path: "rotation",
		times: [0, 0.25, 0.5].map((time) => Math.fround(from + time)),
		values: [0, 0, 0, 1, far, 0, 0, 0.95, 0, 0, 0, 1].map(Math.fround),
		isStep: false,
		rest: [0, 0, 0, 1],
	});
	const still = {
		name: "Ring",
		path: "scale",
		times: [7.3, 7.8],
		values: [1, 1, 1, 1, 1, 1],
		isStep: false,
		rest: [1, 1, 1],
	};
	const before = movesOf(0.5, [turn(0)]);
	expect(areSame(before, movesOf(7.8, [turn(7.3), still]))).toBe(true);
	// The same turn, with every number the other way round.
	const other = turn(0);
	other.values = other.values.map((value) => -value);
	expect(areSame(before, movesOf(0.5, [other]))).toBe(true);
	expect(areSame(before, movesOf(0.5, [turn(0, 0.32)]))).toBe(false);
	expect(areSame(before, movesOf(0.5, []))).toBe(false);
	expect(
		areSame(
			before,
			movesOf(0.5, [
				turn(0),
				{ ...still, times: [0, 0.5], values: [1, 1, 1, 2, 1, 1] },
			]),
		),
	).toBe(false);
});

test("a packed shape has its real size", async () => {
	const path = join(folder, "packed.glb");
	const json = Buffer.from(
		JSON.stringify({
			nodes: [{ mesh: 0, scale: [3000, 100, 2000], translation: [5, 0, 0] }],
			meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
			accessors: [
				{
					count: 3,
					componentType: 5123,
					normalized: true,
					type: "VEC3",
					min: [0, 0, 0],
					max: [65_535, 65_535, 32_767.5],
				},
			],
		}).padEnd(400),
	);
	const head = Buffer.alloc(20);
	head.write("glTF", 0, "latin1");
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(json.length, 12);
	await writeFile(path, Buffer.concat([head, json, Buffer.alloc(8)]));
	expect((await readGlb(path)).size).toEqual([3000, 1000, 100]);
});

test("a camera counts like the comments do", () => {
	expect(toStage([1, 2, 3], "blender")).toEqual([1, 3, -2]);
	expect(toStage([1, 2, 3], "code")).toEqual([-1, 2, -3]);
});

test("an approval holds until the movement changes", async () => {
	const id = "corgi-the-brave";
	await room.models.change(project, id, ({ variants }) => {
		for (const { clips } of variants) {
			for (const clip of clips) clip.approved = clip.stamp;
		}
	});
	const file = join(folder, "one.glb");
	const show = () =>
		use("model_show", {
			model: id,
			variants: [{ id: "plain", title: "Plain", file }],
			remove: ["plain-2"],
		});
	expect(await show()).not.toContain("different from before");
	expect(
		(await room.all(project)).models[0]?.variants[0]?.clips[0],
	).toMatchObject({ isApproved: true });
	await writeFile(file, glb(0.7));
	expect(await show()).toContain("different from before: Pet_Walk");
	const [found] = (await room.all(project)).models;
	expect(found?.variants).toHaveLength(1);
	expect(found?.variants[0]?.clips[0]?.isApproved).toBe(false);
});

test("a comment says where it is the way Blender does", async () => {
	const id = "corgi-the-brave";
	const { id: comment } = await room.models.comment(project, {
		id: project.id,
		model: id,
		text: "The foot slides",
		variant: "plain",
		clip: "Pet_Walk",
		frame: 7,
		pace: { title: "Roaming", speed: 6, rate: 2 },
		size: null,
		point: [1, 2, 3],
		part: "Body",
		bone: "FootL",
		camera: { position: [10, 2, 0], target: [0, 1, 0] },
		picture: Buffer.from("picture").toString("base64"),
	});
	const text = await use("model_comments", { model: id });
	expect(text).toContain("at 1.00, -3.00, 2.00 in Blender");
	expect(text).toContain("in Pet_Walk, frame 7");
	expect(text).toContain("the animation at 2× (“Roaming”)");
	expect(text).toContain("seen from its left");
	expect(
		await use("model_comments", {
			model: id,
			done: [{ id: comment, note: "It's planted now." }],
		}),
	).toContain("no open comments");
});

test("a file that isn't there says so, and the model stays", async () => {
	const text = await use("model_show", {
		model: "corgi-the-brave",
		variants: [{ title: "Gone", file: "gone.blend" }],
	});
	expect(text).toContain("no file");
	expect((await room.all(project)).models[0]?.status).toBe("ready");
	expect(() => room.models.folder(project, "../secret")).toThrow();
	expect(() => room.models.picture(project, "corgi", "../x")).toThrow();
});

test("a larger pet steps more slowly at the same speed", () => {
	const sizes = [
		{ title: "Normal", scale: 1 },
		{ title: "Huge", scale: 3 },
	];
	const run = { title: "Run", speed: 12 };
	expect(toPaces([run], 6, sizes)).toEqual([
		{ ...run, rate: 2, size: "Normal" },
		{ ...run, rate: 0.67, size: "Huge" },
	]);
	// What the game really does counts, also when the feet slide then.
	expect(toPaces([{ ...run, rate: 2, size: "Huge" }], 6, sizes)).toEqual([
		{ ...run, rate: 2, size: "Huge" },
	]);
	expect(toPaces([run], 6)).toEqual([{ ...run, rate: 2, size: null }]);
	expect(() => toPaces([{ ...run, size: "Tiny" }], 6, sizes)).toThrow("Tiny");
});

test("names", () => {
	expect(toSlug("Cão de Fogo!")).toBe("cao-de-fogo");
	expect(spoken("Chicken_TurnLeft")).toBe("Turn left");
	expect(spoken("Attack1")).toBe("Attack 1");
	expect(describeCamera({ position: [0, 9, 0.1], target: [0, 0, 0] })).toBe(
		"from above",
	);
});
