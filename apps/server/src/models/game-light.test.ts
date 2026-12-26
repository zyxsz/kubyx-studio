import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readGameLight, toLight } from "./game-light";

test("the light comes from the Project's own file, in whichever way Rojo writes it", async () => {
	const folder = await mkdtemp(join(tmpdir(), "kubyx-light-"));
	try {
		expect(await readGameLight(folder)).toBeNull();
		await writeFile(join(folder, "default.project.json"), "{ broken");
		expect(await readGameLight(folder)).toBeNull();
		await writeFile(
			join(folder, "default.project.json"),
			JSON.stringify({
				name: "game",
				tree: {
					$className: "DataModel",
					Lighting: {
						$properties: {
							ClockTime: 17,
							Ambient: { Color3: [0.1, 0.2, 0.3] },
							OutdoorAmbient: [128, 128, 255],
							FogEnd: 900,
						},
						Grading: {
							$className: "ColorCorrectionEffect",
							$properties: { Saturation: 0.2 },
						},
						Bloom: {
							$className: "BloomEffect",
							$properties: { Enabled: false, Intensity: 2 },
						},
					},
				},
			}),
		);
		expect(await readGameLight(folder)).toMatchObject({
			clock: 17,
			brightness: 3,
			ambient: [0.1, 0.2, 0.3],
			outdoor: [128 / 255, 128 / 255, 1],
			fog: { start: 0, end: 900 },
			saturation: 0.2,
			bloom: 0,
			isOwn: true,
		});
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});

test("without a word about it, it's what every new place has", () => {
	expect(toLight({ $properties: { TimeOfDay: "06:30:00" } })).toMatchObject({
		clock: 6.5,
		fog: null,
	});
	expect(toLight({ $properties: {} }).clock).toBe(14.5);
});
