// Gives the app a new version, everywhere it's written:
//   bun run bump 0.2.0
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const version = process.argv[2] ?? "";
if (!/^\d+\.\d+\.\d+$/.test(version)) {
	throw new Error("Say which version, such as 0.2.0.");
}
const folder = join(import.meta.dir, "../apps/web/src-tauri");
const places: [file: string, version: RegExp][] = [
	["tauri.conf.json", /("version": ")[^"]+/],
	["Cargo.toml", /(\[package\]\nname = "kubyx-studio"\nversion = ")[^"]+/],
	["Cargo.lock", /(name = "kubyx-studio"\nversion = ")[^"]+/],
];
for (const [file, place] of places) {
	const path = join(folder, file);
	const text = await readFile(path, "utf8");
	if (!place.test(text)) throw new Error(`${file} has no version.`);
	await writeFile(path, text.replace(place, `$1${version}`));
}
const changes = await readFile(
	join(import.meta.dir, "../CHANGELOG.md"),
	"utf8",
);
console.log(`Kubyx Studio is ${version} now.`);
if (!changes.includes(`\n## ${version}\n`)) {
	console.log(
		`Write what's new below "## ${version}" in CHANGELOG.md. The app shows it to everyone.`,
	);
}
