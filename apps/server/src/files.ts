import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { StepAction } from "@kubyx-studio/api/contract";

/** A path as the user would say it: relative inside the Project, whole outside it. */
export function shortPath(folder: string, path: string) {
	const full = resolve(folder, path);
	return (isInside(folder, full) ? relative(folder, full) : full).replaceAll(
		"\\",
		"/",
	);
}

const isPicture = (path: string) => /\.(png|jpe?g|gif|webp)$/i.test(path);

/** Files an agent read: a look at pictures if they all are, or else a look around. */
export const toRead = (
	files: string[],
): Extract<StepAction, { type: "images" | "explore" }> =>
	files.length > 0 && files.every(isPicture)
		? { type: "images", files }
		: { type: "explore", files, searches: [] };

export function isInside(folder: string, path: string) {
	const from = relative(folder, resolve(folder, path));
	return from === "" || (!from.startsWith("..") && !isAbsolute(from));
}

/** The commit a folder is at, with a mark when files changed since then. */
export async function readCommit(folder: string): Promise<string | null> {
	const git = Bun.spawn(["git", "describe", "--always", "--dirty=+changes"], {
		cwd: folder,
		stdout: "pipe",
		stderr: "ignore",
		windowsHide: true,
	});
	const commit = (await new Response(git.stdout).text()).trim();
	return commit.replace("+changes", " with changes") || null;
}

/** The git branch a folder is on, or null without git. */
export function readBranch(folder: string): string | null {
	try {
		let current = resolve(folder);
		while (!existsSync(join(current, ".git"))) {
			const parent = dirname(current);
			if (parent === current) return null;
			current = parent;
		}
		let git = join(current, ".git");
		// In a worktree, .git is a file that points at the real folder.
		if (statSync(git).isFile()) {
			const target = readFileSync(git, "utf8").match(/^gitdir: (.+)$/m)?.[1];
			if (!target) return null;
			git = resolve(current, target.trim());
		}
		const head = readFileSync(join(git, "HEAD"), "utf8").trim();
		return head.match(/^ref: refs\/heads\/(.+)$/)?.[1] ?? head.slice(0, 7);
	} catch {
		return null;
	}
}
