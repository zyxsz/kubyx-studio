// Runs one model script and writes a GLB, in a process of its own:
//   bun --no-install run.ts model.ts out.glb [export]
// It answers like the exporter in Blender does: lines with KUBYX_PROGRESS, and one that begins with "KUBYX ".
import { writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { plugin } from "bun";

// The library calls itself often, and the line of the script lies below all of that.
Error.stackTraceLimit = 80;
const [file = "", out = "", wanted = "default"] = process.argv.slice(2);
const say = (answer: Record<string, unknown>) =>
	process.stdout.write(`KUBYX ${JSON.stringify(answer)}\n`);
const step = (share: number, name: string) =>
	process.stdout.write(`KUBYX_PROGRESS ${share} ${name}\n`);

// Scripts lie in the user's Project, which has none of this. So these names lead here, and everyone gets the same three.js.
const three = dirname(Bun.resolveSync("three/package.json", import.meta.dir));
const addons = join(three, "examples/jsm");
// Loaded before the names lead anywhere else, because some packages ask for three.js in the old way, which can't wait.
const ready: Record<string, Record<string, unknown>> = {
	kubyx: await import("./index"),
	three: await import("three"),
};
plugin({
	name: "kubyx",
	setup(build) {
		const offer = (name: string, path: string) =>
			build.module(name, async () => ({
				exports: await import(pathToFileURL(path).href),
				loader: "object",
			}));
		for (const [name, exports] of Object.entries(ready)) {
			build.module(name, () => ({ exports, loader: "object" }));
		}
		for (const path of new Bun.Glob("**/*.js").scanSync(addons)) {
			const name = path.replaceAll("\\", "/");
			offer(`three/addons/${name}`, join(addons, path));
			offer(`three/examples/jsm/${name}`, join(addons, path));
		}
	},
});

try {
	step(0.05, "Running the script");
	const given = (await import(pathToFileURL(resolve(file)).href)) as Record<
		string,
		unknown
	>;
	if (given[wanted] === undefined)
		throw new Error(
			wanted === "default"
				? `${file} has no \`export default\`. Give back the model there.`
				: `${file} exports no \`${wanted}\`. It has: ${Object.keys(given).join(", ") || "nothing"}.`,
		);
	const { toGlb, toMade } = await import("./export");
	step(0.3, "Building the shapes");
	const made = await toMade(given[wanted]);
	step(0.7, "Writing the file");
	const { data, ...facts } = await toGlb(made);
	await writeFile(out, data);
	const { fps, speeds, loops } = made;
	const clips = Object.fromEntries(
		made.clips.map(({ name, duration }) => [
			name,
			[0, Math.round(duration * fps)],
		]),
	);
	step(1, "Written");
	say({ ok: true, ...facts, fps, clips, speeds, loops });
	process.exit(0);
} catch (error) {
	const text =
		error instanceof Error ? (error.stack ?? error.message) : String(error);
	// Where in the script it was. What the library did inside only makes it longer.
	const lines = text
		.split("\n")
		.filter(
			(line) =>
				!/packages[\\/]modeling[\\/]src|node_modules|node:internal|^\s*at (native|processTicks)/.test(
					line,
				),
		);
	say({ ok: false, problems: [lines.slice(0, 12).join("\n")], notes: [] });
	process.exit(0);
}
