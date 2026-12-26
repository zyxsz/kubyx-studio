import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	type ModelWay,
	modelWays,
	type Project,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { MODELS } from "./models";

// How a Project makes its 3D models: in Blender, or as a script. The file in the Project counts. The memory about it is
// written by the app together with it, so agents know it before they ask for anything.

const FILE = join(FOLDER, "3d.json");
const saved = z.object({ way: z.enum(modelWays) });

export const wayNames: Record<ModelWay, string> = {
	blender: "Blender",
	code: "Native code",
};

/** How a file was made, or null for one that says nothing about it. */
export const wayOfFile = (file: string): ModelWay | null =>
	/\.(blend|fbx)$/i.test(file)
		? "blender"
		: /\.(ts|mjs|js)$/i.test(file)
			? "code"
			: null;

/** What the Project chose. One that already has models from Blender doesn't have to be asked. */
export function wayOf({ path }: Pick<Project, "path">): ModelWay | null {
	try {
		return saved.parse(JSON.parse(readFileSync(join(path, FILE), "utf8"))).way;
	} catch {}
	const folder = join(path, MODELS);
	try {
		for (const name of readdirSync(folder)) {
			const file = join(folder, name, "model.json");
			try {
				if (/"source": "[^"\n]*\.blend"/i.test(readFileSync(file, "utf8"))) {
					return "blender";
				}
			} catch {}
		}
	} catch {}
	return null;
}

export function saveWay({ path }: Pick<Project, "path">, way: ModelWay) {
	const file = join(path, FILE);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify({ way }, null, "\t")}\n`);
}

/** The memory about it. It's always at the same place, so a change replaces the one before. */
export const wayMemory = (way: ModelWay) => ({
	path: "rules/how-3d-models-are-made.md",
	title:
		way === "blender"
			? "3D models are made in Blender"
			: "3D models are made with native code: a script for each, not Blender",
	text: `The user chose this for the whole Project. ${
		way === "blender"
			? "Build models in Blender and show the saved .blend with `model_show`."
			: "Write each model as a script with the library `kubyx` and three.js, and show the script with `model_show`."
	}

The skill \`3d\` says how. A model that was made the other way before stays as it is, unless the user wants it made again.

Kubyx Studio wrote this. To change it, call \`model_way\` when the user says so, and don't edit this memory.`,
});
