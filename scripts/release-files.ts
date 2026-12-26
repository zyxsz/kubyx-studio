// Makes what the app looks at to find a newer version, and what's new as a text for GitHub. Used by `build.yml`:
//   bun scripts/release-files.ts <folder with the signed installer>
import {
	copyFile,
	mkdir,
	readdir,
	readFile,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const from = process.argv[2];
if (!from) throw new Error("Say where the installer is.");
const out = join(root, "release");
const { version } = JSON.parse(
	await readFile(join(root, "apps/web/src-tauri/tauri.conf.json"), "utf8"),
) as { version: string };

const changes = (await readFile(join(root, "CHANGELOG.md"), "utf8")).replaceAll(
	"\r\n",
	"\n",
);
const notes = changes
	.split(/^## /m)
	.find((part) => part.startsWith(`${version}\n`))
	?.slice(version.length)
	.trim();
if (!notes) throw new Error(`CHANGELOG.md says nothing about ${version}.`);

const setup = (await readdir(from)).find((name) =>
	name.endsWith(`_${version}_x64-setup.exe`),
);
if (!setup) throw new Error(`${from} has no installer of ${version}.`);
const signature = (await readFile(join(from, `${setup}.sig`), "utf8")).trim();

// GitHub changes spaces in the names of files.
const name = `Kubyx-Studio-${version}-setup.exe`;
await mkdir(out, { recursive: true });
await copyFile(join(from, setup), join(out, name));
const sum = new Bun.CryptoHasher("sha256")
	.update(await Bun.file(join(out, name)).arrayBuffer())
	.digest("hex");
await writeFile(join(out, "SHA256SUMS.txt"), `${sum}  ${name}\n`);
await writeFile(join(out, "notes.md"), `${notes}\n`);
await writeFile(
	join(out, "latest.json"),
	`${JSON.stringify(
		{
			version,
			notes,
			pub_date: new Date().toISOString(),
			platforms: {
				"windows-x86_64": {
					signature,
					url: `https://github.com/zyxsz/kubyx-studio/releases/download/v${version}/${name}`,
				},
			},
		},
		null,
		"\t",
	)}\n`,
);
console.log(`${name}\n${sum}`);
