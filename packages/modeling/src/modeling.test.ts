import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Vector3 } from "three";
import {
	cliff,
	cutRectangle,
	dice,
	fromTriangles,
	ground,
	Layout,
	Model,
	type Point,
	path,
	polygon,
	ring,
	Shape,
	shade,
} from ".";
import { toGlb, toMade } from "./export";

/** Of a closed form that looks outward everywhere. Below 0, it's inside out. */
function volume(shape: Shape) {
	let sum = 0;
	const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
	for (const { places } of shape.groups.values()) {
		for (let at = 0; at < places.length; at += 9) {
			a.fromArray(places, at);
			b.fromArray(places, at + 3);
			c.fromArray(places, at + 6);
			sum += a.dot(b.cross(c)) / 6;
		}
	}
	return sum;
}
const near = (value: number, wanted: number, share = 0.12) =>
	expect(Math.abs(value - wanted)).toBeLessThan(Math.abs(wanted) * share);

test("every form looks outward and has the size it should", () => {
	near(volume(new Shape().box([2, 3, 4])), 24);
	near(volume(new Shape().box([2, 3, 4], { cut: 0 })), 24, 1e-6);
	near(volume(new Shape().box([2, 2, 2], { cut: 0, uneven: 0.05 })), 8);
	near(volume(new Shape().ball(1, { detail: 3 })), 4.19);
	expect(
		volume(new Shape().ball([1, 2, 1], { rough: 0.3, cuts: [[0, 1, 0, 0.6]] })),
	).toBeGreaterThan(3);
	for (const [from, to] of [
		[
			[0, 0, 0],
			[0, 2, 0],
		],
		[
			[0, 2, 0],
			[0, 0, 0],
		],
		[
			[1, 0, 0],
			[-1, 0.5, 2],
		],
	] as [Point, Point][]) {
		const long = Math.hypot(...from.map((one, axis) => one - (to[axis] ?? 0)));
		near(
			volume(new Shape().cylinder(from, to, 1, { sides: 40 })),
			Math.PI * long,
		);
		near(
			volume(new Shape().beam(from, to, [1, 0.5], { cut: 0 })),
			long * 0.5,
			1e-6,
		);
	}
	near(
		volume(new Shape().cylinder([0, 0, 0], [0, 3, 0], [1, 0], { sides: 40 })),
		Math.PI,
	);
	near(
		volume(
			new Shape().lathe(
				[
					[0, 0],
					[1, 0],
					[1, 2],
					[0, 2],
				],
				{ sides: 40 },
			),
		),
		Math.PI * 2,
	);
	for (const outline of [
		cutRectangle(2, 3, 0),
		cutRectangle(2, 3, 0).toReversed(),
	]) {
		near(
			volume(
				new Shape().loft([
					[0, outline],
					[2, outline],
				]),
			),
			12,
			1e-6,
		);
		near(
			volume(
				new Shape().loft([
					[2, outline],
					[0, outline],
				]),
			),
			12,
			1e-6,
		);
		near(volume(new Shape().plate(outline, 0.5)), 3, 1e-6);
		near(volume(new Shape().plate(outline, 0.5, { cut: 0.05 })), 3);
	}
});

test("a plate stands where it was drawn", () => {
	const shape = new Shape().plate(
		[
			[0, 0],
			[2, 0],
			[0, 5],
		],
		1,
	);
	const ys = [...shape.groups.values()].flatMap(({ places }) =>
		places.filter((_, index) => index % 3 === 1),
	);
	expect(
		[Math.min(...ys), Math.max(...ys)].map(
			(one) => Math.round(one * 1e6) / 1e6 + 0,
		),
	).toEqual([0, 5]);
});

test("mirrored and turned copies stay the right way round", () => {
	const both = new Shape().mirror((shape) =>
		shape.box([1, 1, 1], { at: [2, 0, 0], cut: 0 }),
	);
	near(volume(both), 2, 1e-6);
	const star = new Shape().around(5, (shape) =>
		shape.box([1, 1, 1], { at: [3, 0, 0], cut: 0 }),
	);
	near(volume(star), 5, 1e-6);
	near(volume(new Shape().add(both, { scale: [-2, 1, 1] })), 4, 1e-6);
});

test("one form can be cut out of another, and keeps its materials", () => {
	const wall = new Shape().box([4, 4, 1], {
		cut: 0,
		material: "Brick",
		color: "#a04030",
	});
	wall.cut(
		new Shape().box([1, 2, 3], { at: [0, -1, 0], cut: 0, material: "Wood" }),
	);
	near(volume(wall), 14, 1e-3);
	expect([...wall.groups.keys()].sort()).toEqual(["Brick", "Wood"]);
	near(
		volume(
			new Shape()
				.box([2, 2, 2], { cut: 0 })
				.melt(new Shape().box([2, 2, 2], { cut: 0, at: [1, 0, 0] })),
		),
		12,
		1e-3,
	);
});

test("unknown materials are named", () => {
	expect(() => new Shape().box([1, 1, 1], { material: "Stone" })).toThrow(
		"“Stone” isn't a material",
	);
});

test("the same seed gives the same model", () => {
	const roll = (seed: number) =>
		Array.from(
			{ length: 5 },
			(
				(one) => () =>
					one.between()
			)(dice(seed)),
		);
	expect(roll(3)).toEqual(roll(3));
	expect(roll(3)).not.toEqual(roll(4));
});

test("parts that touch are darker there", () => {
	const post = () =>
		new Shape().box([1, 4, 1], { at: [0, 2, 0], color: "#ffffff", cut: 0 });
	const dark = shade(post());
	const at = (low: number, high: number) => {
		const { places, colors } = dark.groups.get("SmoothPlastic") ?? {
			places: [],
			colors: [],
		};
		const found = colors.filter(
			(_, index) =>
				index % 3 === 0 &&
				(places[index + 1] ?? 0) >= low &&
				(places[index + 1] ?? 0) <= high &&
				Math.abs(places[index] ?? 0) > 0.49,
		);
		return found.reduce((sum, one) => sum + one, 0) / found.length;
	};
	expect(at(0, 0.1)).toBeLessThan(at(3, 3.9) - 0.2);
	near(volume(dark), 4, 1e-6);
});

test("ground is cut exactly where a path begins, and looks up", () => {
	const land = ground({
		from: [-10, -10],
		to: [10, 10],
		every: 1.7,
		color: "#4a8",
		layers: [
			{
				where: path(
					[
						[-20, 0],
						[20, 0],
					],
					4,
				),
				material: "Sand",
				color: "#eda",
				step: -0.2,
			},
		],
	});
	const area = (name: string) => {
		const { places } = land.groups.get(name) ?? { places: [] };
		let sum = 0;
		for (let at = 0; at < places.length; at += 9) {
			const [ax, , az, bx, , bz, cx, , cz] = places.slice(at, at + 9) as [
				number,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
			];
			const up = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;
			expect(up).toBeGreaterThan(-1e-9);
			sum += up;
		}
		return sum;
	};
	near(area("Sand"), 4 * 20.4, 0.01);
	near(area("Grass"), 20.4 * 16.4, 0.03);
	// The walls of the step.
	expect(land.groups.has("Ground")).toBe(true);
});

test("a cliff is closed and looks outward, whichever way it was drawn", () => {
	const outline: [number, number][] = [
		[-8, -6],
		[8, -7],
		[10, 5],
		[-6, 8],
	];
	for (const one of [outline, outline.toReversed()]) {
		const rock = cliff({
			outline: one,
			bottom: -5,
			top: 5,
			grass: null,
			uneven: 0,
			out: 0,
		});
		// Without its bottom, the volume above a base at -5.
		for (const { places } of rock.groups.values())
			for (let index = 1; index < places.length; index += 3)
				places[index] = (places[index] ?? 0) + 5;
		expect(volume(rock)).toBeGreaterThan(1500);
	}
});

test("nothing grows through something else, or out of its area", () => {
	const layout = new Layout().block(0, 0, 5);
	const spots = layout.scatter(dice(1), 60, {
		from: [-20, -20],
		to: [20, 20],
		radius: 1,
		away: path(
			[
				[-20, 10],
				[20, 10],
			],
			3,
		),
		where: polygon([
			[-20, -20],
			[20, -20],
			[20, 20],
			[-20, 20],
		]),
	});
	expect(spots.length).toBeGreaterThan(40);
	for (const [index, { x, z, scale }] of spots.entries()) {
		expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(5 + scale);
		expect(Math.abs(z - 10)).toBeGreaterThan(1.5);
		for (const other of spots.slice(index + 1))
			expect(Math.hypot(x - other.x, z - other.z)).toBeGreaterThanOrEqual(
				scale + other.scale - 1e-9,
			);
	}
	expect(layout.dark(0, 0)).toBeGreaterThan(0.3);
	expect(layout.dark(100, 100)).toBe(0);
});

const legged = () => {
	const bone = new Shape().box([0.4, 1, 0.4], { at: [0, -0.5, 0] });
	return new Model("Walker")
		.part("Body", new Shape().box([1, 1, 1]), { at: [0, 2.4, 0] })
		.part("Thigh", bone, { at: [0.3, -0.5, 0], parent: "Body" })
		.part("Shin", bone, { at: [0, -1, 0], parent: "Thigh" });
};

test("a leg reaches the ground, with its knee to the front", () => {
	const model = legged();
	let [foot, knee]: Point[] = [
		[0, 0, 0],
		[0, 0, 0],
	];
	model.animate("Walk", { seconds: 1 }, (time, pose) => {
		pose("Body", { move: [0, -0.3, 0], turn: [0, 30, 0] });
		const goal: Point = [0.4, 0, 0.5 - time];
		pose.reach("Thigh", "Shin", [0, -1, 0], goal);
		foot = pose.where("Shin", [0, -1, 0]);
		knee = pose.where("Shin");
		for (const axis of [0, 1, 2] as const)
			expect(foot[axis]).toBeCloseTo(goal[axis], 3);
		// Halfway between hip and foot, and further to the front.
		const hip = pose.where("Thigh");
		expect(knee[2]).toBeLessThan((hip[2] + foot[2]) / 2);
	});
	const { clips } = model.made();
	// The body moves and turns, and both parts of the leg turn.
	expect(clips[0]?.tracks.length).toBe(4);
});

test("mistakes in movement say what's wrong", () => {
	expect(() =>
		legged().animate("Walk", { seconds: 1 }, (_, pose) => pose("Leg", {})),
	).toThrow("There are: Body, Thigh, Shin.");
	expect(() => legged().animate("Walk", { seconds: 1 }, () => {})).toThrow(
		"Nothing moves",
	);
	expect(() =>
		legged().animate("Walk", { seconds: 1 }, (time, pose) =>
			pose("Body", { move: [0, 1 / (time * 0), 0] }),
		),
	).toThrow("puts “Body” nowhere");
});

test("a GLB keeps shared meshes, materials and animations", async () => {
	const tree = new Shape()
		.cylinder([0, 0, 0], [0, 2, 0], 0.2, { material: "Wood" })
		.ball(1, { at: [0, 2.5, 0], material: "LeafyGrass", color: "#3a7" });
	const model = legged().copies("Tree", tree, [
		{ at: [5, 0, 0] },
		{ at: [8, 0, 0], tint: "#ff8800" },
	]);
	model.animate("Jump", { seconds: 0.5 }, (time, pose) =>
		pose("Body", { move: [0, Math.sin(time * Math.PI), 0] }),
	);
	const { data, size, problems } = await toGlb(await toMade(() => model));
	const head = JSON.parse(
		new TextDecoder().decode(
			data.slice(20, 20 + new DataView(data.buffer).getUint32(12, true)),
		),
	);
	expect(head.meshes).toHaveLength(6);
	const primitives = head.meshes.flatMap(
		(mesh: { primitives: { attributes: { POSITION: number } }[] }) =>
			mesh.primitives.map(({ attributes }) => attributes.POSITION),
	);
	// The two trees are the same two meshes, and both leg parts share one.
	expect(new Set(primitives).size).toBe(4);
	expect(
		head.materials.map(({ name }: { name: string }) => name).sort(),
	).toEqual(["LeafyGrass", "LeafyGrass", "SmoothPlastic", "Wood", "Wood"]);
	expect(head.animations.map(({ name }: { name: string }) => name)).toEqual([
		"Jump",
	]);
	expect(problems).toEqual([]);
	expect(size[2]).toBeGreaterThan(3);
});

test("triangles of another generator are taken as they are", () => {
	const shape = fromTriangles({
		Slate: {
			places: [0, 0, 0, 1, 0, 0, 0, 1, 0],
			colors: [1.4, 0, 0, 1, 0, 0, 1, 0, 0],
		},
	});
	expect(shape.triangles).toBe(1);
	expect(shape.groups.get("Slate")?.colors[0]).toBe(1);
	expect(() =>
		fromTriangles({ Slate: { places: [0, 0, 0], colors: [] } }),
	).toThrow("nine numbers");
	expect(ring(1, 4)).toHaveLength(4);
});

let folder = "";
afterAll(() => rm(folder, { recursive: true, force: true }));
test("a script outside of the app finds the library and three.js, and errors name its line", async () => {
	folder = await mkdtemp(join(tmpdir(), "kubyx-modeling-"));
	const run = async (code: string) => {
		const file = join(folder, `${Math.random()}.ts`);
		await writeFile(file, code);
		const { stdout } = Bun.spawn(
			[
				process.execPath,
				"--no-install",
				join(import.meta.dir, "run.ts"),
				file,
				join(folder, "out.glb"),
			],
			{
				stdout: "pipe",
				stderr: "ignore",
				env: { ...process.env, BUN_JSC_useTailCalls: "false" },
			},
		);
		const lines = (await new Response(stdout).text()).split("\n");
		return JSON.parse(
			lines.find((line) => line.startsWith("KUBYX "))?.slice(6) ?? "{}",
		);
	};
	expect(
		await run(`import { Shape } from "kubyx"; import * as THREE from "three"; import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export default () => new Shape().mesh(new RoundedBoxGeometry(2, 2, 2), { color: "#f00" }).mesh(new THREE.TorusKnotGeometry(1, 0.2));`),
	).toMatchObject({ ok: true, problems: [] });
	const broken = await run(
		`import { Shape } from "kubyx";\nexport default () => {\n\treturn new Shape().box([1, 1, 1], { material: "Stone" });\n};`,
	);
	expect(broken.ok).toBe(false);
	expect(broken.problems[0]).toContain("“Stone” isn't a material");
	expect(broken.problems[0]).toMatch(/\.ts:3/);
	expect((await run("export const a = 1;")).problems[0]).toContain(
		"no `export default`",
	);
}, 20_000);
