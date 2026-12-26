// Puts together what the installed app needs besides its window: Bun, the server and its packages.
//   bun run pack
// The server runs from the same files as in development, so everything it starts or builds by itself works the same way:
// native code models, pictures of Designs, language servers. `src-tauri/src/server.rs` starts it.
import { existsSync } from "node:fs";
import {
	copyFile,
	cp,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

const root = join(import.meta.dir, "..");
const out = join(root, "apps/web/src-tauri/server");
const packages = ["api", "db", "design", "modeling", "viewer"];
const read = async (path: string) =>
	JSON.parse(await readFile(join(root, path), "utf8"));

const { packageManager, workspaces } = await read("package.json");
if (packageManager !== `bun@${Bun.version}`) {
	throw new Error(
		`The app is packed with ${packageManager}, and this is ${Bun.version}. Use that one, or change "packageManager".`,
	);
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const isShipped = (path: string) =>
	!/[\\/](node_modules|\.turbo|\.evlog|dist)([\\/]|$)|\.test\.ts$|tsconfig.*\.json$|[\\/]\.env[^\\/]*$/.test(
		path.slice(root.length),
	);
for (const part of [
	"apps/server",
	...packages.map((one) => `packages/${one}`),
]) {
	await cp(join(root, part), join(out, part), {
		recursive: true,
		filter: isShipped,
	});
	// Tools for development aren't needed, and one of them isn't even here.
	const file = join(out, part, "package.json");
	const {
		devDependencies: _,
		scripts: __,
		...rest
	} = await read(`${part}/package.json`);
	await writeFile(file, JSON.stringify(rest, null, "\t"));
}
// The server reads its version from here.
await mkdir(join(out, "apps/web/src-tauri"), { recursive: true });
await copyFile(
	join(root, "apps/web/src-tauri/tauri.conf.json"),
	join(out, "apps/web/src-tauri/tauri.conf.json"),
);
await writeFile(
	join(out, "package.json"),
	JSON.stringify({
		name: "kubyx-studio",
		private: true,
		type: "module",
		workspaces: { ...workspaces, packages: ["apps/server", "packages/*"] },
	}),
);
// The same versions as in development. Bun drops what isn't needed here.
await copyFile(join(root, "bun.lock"), join(out, "bun.lock"));

const install = Bun.spawnSync(
	[
		process.execPath,
		"install",
		"--omit=dev",
		"--linker=hoisted",
		"--ignore-scripts",
	],
	{
		cwd: out,
		stdout: "inherit",
		stderr: "inherit",
		// Otherwise Bun refuses to drop what isn't needed.
		env: { ...process.env, CI: "" },
	},
);
if (!install.success) throw new Error("The packages couldn’t be installed.");

// An installer can't bring links along, so the app's own packages move to where the links were.
const own = join(out, "node_modules/@kubyx-studio");
await rm(own, { recursive: true, force: true });
await rm(join(out, "node_modules/server"), { recursive: true, force: true });
await mkdir(own, { recursive: true });
for (const one of packages) {
	await rename(join(out, "packages", one), join(own, one));
}
await rm(join(out, "packages"), { recursive: true, force: true });
await rm(join(out, "node_modules/.bin"), { recursive: true, force: true });
for (const file of ["bun.lock", "package.json"]) {
	await rm(join(out, file), { force: true });
}

/** "three", "@trpc/server" */
async function packagesIn() {
	const folder = join(out, "node_modules");
	const names = await readdir(folder);
	const inside = await Promise.all(
		names.map(async (name) =>
			name.startsWith("@")
				? (await readdir(join(folder, name))).map((one) => join(name, one))
				: [name],
		),
	);
	return inside
		.flat()
		.filter((name) => existsSync(join(folder, name, "package.json")));
}

const locked = await readFile(join(root, "bun.lock"), "utf8");
for (const installed of await packagesIn()) {
	const { name, version } = JSON.parse(
		await readFile(
			join(out, "node_modules", installed, "package.json"),
			"utf8",
		),
	);
	if (
		!name.startsWith("@kubyx-studio/") &&
		!locked.includes(`"${name}@${version}"`)
	) {
		throw new Error(`${name} ${version} isn’t the version of bun.lock.`);
	}
}

/** Every file that the server, or a page it builds, can load. A bundler would leave out what it finds unused, and that's needed here. */
async function traced() {
	const used = new Set<string>();
	const waiting = [
		"apps/server/src/main.ts",
		"node_modules/@kubyx-studio/modeling/src/run.ts",
		"node_modules/@kubyx-studio/viewer/src/look.ts",
		"node_modules/@kubyx-studio/design/src/still.ts",
		"node_modules/@kubyx-studio/design/src/worker.ts",
	].map((path) => join(out, path));
	for (let file = waiting.pop(); file; file = waiting.pop()) {
		if (used.has(file.toLowerCase())) continue;
		used.add(file.toLowerCase());
		if (!/\.[cm]?[jt]sx?$/i.test(file)) continue;
		const ask = createRequire(file);
		for (const { path } of new Bun.Transpiler({
			loader: /\.[cm]?ts$/i.test(file) ? "ts" : "tsx",
		}).scanImports((await readFile(file, "utf8")).replace(/^#!.*/, ""))) {
			if (/^(node|bun):/.test(path)) continue;
			// A package can have another file for each way to load it.
			for (const find of [
				() => Bun.resolveSync(path, dirname(file)),
				() => ask.resolve(path),
			]) {
				try {
					const found = find();
					if (isAbsolute(found)) waiting.push(found);
				} catch {
					// Only there for other platforms, or built in.
				}
			}
		}
	}
	return used;
}

/** They load their files in ways that can’t be followed, such as a program of their own, or whatever a script asks for. */
const whole =
	/^(@kubyx-studio|three|three-mesh-bvh|three-bvh-csg|luau-web|libsql|@libsql|@neon-rs|detect-libc|@anthropic-ai[\\/]claude-agent-sdk[^\\/]*)([\\/]|$)/;

/** An installer with thousands of files that nobody loads takes minutes. */
async function thin(
	folder: string,
	used: Set<string>,
): Promise<{ files: number; bytes: number }> {
	let [files, bytes] = [0, 0];
	for (const entry of await readdir(folder, { withFileTypes: true })) {
		const path = join(folder, entry.name);
		const inside = relative(join(out, "node_modules"), path);
		if (entry.isSymbolicLink()) throw new Error(`${path} is a link.`);
		if (entry.isDirectory()) {
			const below = await thin(path, used);
			if (below.files === 0) await rm(path, { recursive: true });
			files += below.files;
			bytes += below.bytes;
			continue;
		}
		const isCode = /\.([cm]?[jt]sx?)$/i.test(entry.name);
		const isForPeople = /\.(map|d\.[cm]?ts|flow|md|markdown)$/i.test(
			entry.name,
		);
		const isKept = inside.startsWith("@kubyx-studio")
			? true
			: /^licen[cs]e|^notice/i.test(entry.name) ||
				(!isForPeople &&
					(whole.test(inside) || !isCode || used.has(path.toLowerCase())));
		if (!isKept) await rm(path);
		else {
			files++;
			bytes += (await stat(path)).size;
		}
	}
	return { files, bytes };
}
/** Packages of which nothing is loaded go completely. */
async function dropUnused(used: Set<string>) {
	const folder = join(out, "node_modules");
	const files = [...used];
	for (const name of await packagesIn()) {
		const own = `${join(folder, name)}${sep}`.toLowerCase();
		if (whole.test(name) || files.some((path) => path.startsWith(own)))
			continue;
		await rm(join(folder, name), { recursive: true });
	}
}
const used = await traced();
await dropUnused(used);
const packed = await thin(join(out, "node_modules"), used);
await copyFile(process.execPath, join(out, "bun.exe"));
for (const needed of [
	"apps/server/src/main.ts",
	"node_modules/@kubyx-studio/db/src/migrations",
	"node_modules/@libsql/win32-x64-msvc",
	"node_modules/three/examples/jsm/libs/draco/gltf",
]) {
	if (!existsSync(join(out, needed))) throw new Error(`${needed} is missing.`);
}
console.log(
	`Packed ${packed.files.toLocaleString("en-US")} files with ${Math.round(packed.bytes / 1e6)} MB, and Bun ${Bun.version}.`,
);
