import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { GameLight } from "@kubyx-studio/api/contract";

type Node = {
	$className?: string;
	$properties?: Record<string, unknown>;
	[child: string]: unknown;
};

const isNode = (value: unknown): value is Node =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Rojo writes a value alone, or with its type around it: `{ "Color3": [1, 1, 1] }`. */
const plain = (value: unknown): unknown =>
	isNode(value) && Object.keys(value).length === 1
		? Object.values(value)[0]
		: value;

/**
 * The light of the Project's game, from Rojo's project file. Null when that doesn't say anything about it, because it's
 * then only known inside of Studio.
 */
export async function readGameLight(folder: string): Promise<GameLight | null> {
	const names = (await readdir(folder).catch(() => []))
		.filter((name) => name.endsWith(".project.json"))
		.sort((a, b) =>
			a === "default.project.json"
				? -1
				: b === "default.project.json"
					? 1
					: a.localeCompare(b),
		);
	for (const name of names) {
		try {
			const file: unknown = JSON.parse(
				await readFile(join(folder, name), "utf8"),
			);
			const tree = isNode(file) ? file.tree : undefined;
			const lighting = isNode(tree) ? tree.Lighting : undefined;
			if (isNode(lighting) && lighting.$properties) return toLight(lighting);
		} catch {
			// Rojo complains about a broken file. Here it only means that nothing is known.
		}
	}
	return null;
}

export function toLight(lighting: Node): GameLight {
	const properties = lighting.$properties ?? {};
	const effect = (name: string) => {
		const found = Object.values(lighting).find(
			(child) => isNode(child) && child.$className === name,
		) as Node | undefined;
		const values = found?.$properties;
		return values?.Enabled === false ? undefined : values;
	};
	const number = (
		from: Record<string, unknown> | undefined,
		name: string,
		usual: number,
	) => {
		const value = plain(from?.[name]);
		return typeof value === "number" && Number.isFinite(value) ? value : usual;
	};
	const color = (
		name: string,
		usual: GameLight["ambient"],
	): GameLight["ambient"] => {
		const value = plain(properties[name]);
		if (!Array.isArray(value) || value.length !== 3) return usual;
		const [r = 0, g = 0, b = 0] = value.map(Number);
		// Color3uint8 counts to 255.
		const most = Math.max(r, g, b) > 1 ? 255 : 1;
		return [r / most, g / most, b / most];
	};
	const time = plain(properties.TimeOfDay);
	const [hours = 14.5, minutes = 0] =
		typeof time === "string" ? time.split(":").map(Number) : [];
	const end = number(properties, "FogEnd", 100_000);
	const grey: GameLight["ambient"] = [0.27, 0.27, 0.27];
	const correction = effect("ColorCorrectionEffect");
	return {
		clock: number(properties, "ClockTime", hours + minutes / 60),
		latitude: number(properties, "GeographicLatitude", 0),
		brightness: number(properties, "Brightness", 3),
		ambient: color("Ambient", grey),
		outdoor: color("OutdoorAmbient", grey),
		shift: color("ColorShift_Top", [0, 0, 0]),
		diffuse: number(properties, "EnvironmentDiffuseScale", 1),
		specular: number(properties, "EnvironmentSpecularScale", 1),
		exposure: number(properties, "ExposureCompensation", 0),
		fog:
			end < 50_000
				? {
						start: number(properties, "FogStart", 0),
						end,
						color: color("FogColor", [0.75, 0.75, 0.75]),
					}
				: null,
		saturation: number(correction, "Saturation", 0),
		contrast: number(correction, "Contrast", 0),
		bloom: number(effect("BloomEffect"), "Intensity", 0),
		isOwn: true,
	};
}
