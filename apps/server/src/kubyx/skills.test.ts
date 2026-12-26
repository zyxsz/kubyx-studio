import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportModel } from "../models/blender";
import model from "./skills/3d-code.md" with { type: "text" };
import animation from "./skills/animation-code.md" with { type: "text" };

const folder = process.env.KEEP_MODELS
	? process.env.KEEP_MODELS
	: await mkdtemp(join(tmpdir(), "kubyx-skills-"));
afterAll(async () => {
	if (!process.env.KEEP_MODELS) await rm(folder, { recursive: true });
});

// Agents copy these. One that doesn't run would cost every one of them a round.
const examples = [model, animation].flatMap((text) =>
	[...text.replaceAll("\r\n", "\n").matchAll(/```ts\n([\s\S]*?)```/g)].map(
		([, code = ""]) => code,
	),
);
examples.forEach((code, index) => {
	test(`example ${index + 1} of the 3D skills makes a model Roblox can take`, async () => {
		const file = join(folder, `example-${index + 1}.ts`);
		await writeFile(file, code);
		const made = await exportModel(
			{ file },
			join(folder, `example-${index + 1}.glb`),
			{ folder },
		);
		expect(made.problems).toEqual([]);
		expect(made.size?.every((one) => one > 0)).toBe(true);
	}, 60_000);
});
test("there are examples for an object, a map and a character that moves", () => {
	expect(examples.length).toBe(3);
});
