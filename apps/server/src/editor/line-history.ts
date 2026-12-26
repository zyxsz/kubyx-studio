import type { Item } from "@kubyx-studio/api/contract";
import type { LineChange } from "@kubyx-studio/api/editor";

// Who wrote some lines, and when: the Threads whose agents did, and the commits they went into.

const LONGEST = 12;
const MARK = "\u0001";

async function git(folder: string, args: string[], input?: string) {
	const started = Bun.spawn(["git", ...args], {
		cwd: folder,
		stdin: input === undefined ? "ignore" : new Blob([input]),
		stdout: "pipe",
		stderr: "ignore",
		windowsHide: true,
		// The history of a large file can take very long to walk through.
		timeout: 15_000,
	});
	const text = await new Response(started.stdout).text();
	return (await started.exited) === 0 ? text : null;
}

const NEW = /^0+$/;

/** The commits that changed these lines, the newest first. The text is what's in the editor, saved or not. */
export async function commitsOf(
	folder: string,
	path: string,
	text: string,
	from: number,
	to: number,
): Promise<LineChange[]> {
	const blame = await git(
		folder,
		["blame", "--porcelain", `-L${from},${to}`, "--contents", "-", "--", path],
		text,
	);
	if (!blame) return [];
	// "hash line-back-then line-now", and the ones git doesn't know have only zeros.
	const known = [...blame.matchAll(/^([\da-f]{40}) (\d+) \d+/gm)].filter(
		([, hash = ""]) => !NEW.test(hash),
	);
	const newest = known.at(0)?.[1];
	if (!newest) return [];
	const lines = known
		.filter(([, hash]) => hash === newest)
		.map(([, , line]) => Number(line));
	const log = await git(folder, [
		"log",
		newest,
		`-L${Math.min(...lines)},${Math.max(...lines)}:${path}`,
		"--no-patch",
		`-n${LONGEST}`,
		`--format=${MARK}%H%x00%an%x00%at%x00%s`,
	]);
	const others = [...new Set(known.map(([, hash = ""]) => hash))].filter(
		(hash) => hash !== newest,
	);
	const rest =
		others.length > 0
			? await git(folder, [
					"log",
					"--no-walk",
					`--format=${MARK}%H%x00%an%x00%at%x00%s`,
					...others.slice(0, LONGEST),
				])
			: null;
	const found = new Map<string, LineChange>();
	for (const entry of `${log ?? ""}${rest ?? ""}`.split(MARK).slice(1)) {
		const [hash = "", author = "", at = "", title = ""] = entry
			.trim()
			.split("\0");
		found.set(hash, {
			kind: "commit",
			hash,
			author,
			at: Number(at) * 1000,
			title,
		});
	}
	return [...found.values()];
}

type SavedStep = { threadId: string; data: Item };

const slashed = (path: string) => path.replaceAll("\\", "/").toLowerCase();

/** The newest change of each Thread that wrote one of these lines. `steps` begin with the newest. */
export function threadsOf(
	steps: SavedStep[],
	path: string,
	lines: string[],
): { threadId: string; at: number }[] {
	// A lonely "end" is written by everybody.
	const wanted = new Set(
		lines
			.map((line) => line.trim())
			.filter((line) => /\w{4}|\w\W+\w/.test(line)),
	);
	if (wanted.size === 0) return [];
	const end = `/${slashed(path)}`;
	const found = new Map<string, number>();
	for (const { threadId, data } of steps) {
		if (found.has(threadId) || data.kind !== "step") continue;
		const { action } = data;
		if (action.type !== "edit" || !action.patch) continue;
		if (!`/${slashed(action.path)}`.endsWith(end)) continue;
		const wrote = action.patch
			.split("\n")
			.some(
				(line) =>
					line.startsWith("+") &&
					!line.startsWith("+++") &&
					wanted.has(line.slice(1).trim()),
			);
		if (wrote) found.set(threadId, data.endedAt ?? data.at);
	}
	return [...found].map(([threadId, at]) => ({ threadId, at }));
}
