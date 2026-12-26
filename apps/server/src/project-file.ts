import { stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";

// A file the way an agent or a command named it.

export const images = /\.(png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i;

const isFile = async (path: string) =>
	(await stat(path).catch(() => null))?.isFile() ?? false;

/** Commands also run in folders further down, so a path may miss its beginning. */
export async function findFile(folder: string, wanted: string) {
	const path = wanted
		.trim()
		// Git Bash's way to write a drive.
		.replace(/^\/([a-z])\//i, "$1:/");
	const direct = resolve(folder, path);
	if (await isFile(direct)) return direct;
	if (isAbsolute(path)) return null;
	const git = Bun.spawn(
		["git", "ls-files", "-co", "--exclude-standard", "-z"],
		{ cwd: folder, stdout: "pipe", stderr: "ignore", windowsHide: true },
	);
	const all = (await new Response(git.stdout).text()).split("\0");
	const end = path.replaceAll("\\", "/").replace(/^(\.{1,2}\/)+/, "");
	const [found] = all
		.filter((one) => one === end || one.endsWith(`/${end}`))
		.sort((a, b) => a.length - b.length);
	const full = found && resolve(folder, found);
	return full && (await isFile(full)) ? full : null;
}
