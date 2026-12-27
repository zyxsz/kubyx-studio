import { statfs } from "node:fs/promises";
import { cpus, freemem, totalmem } from "node:os";
import type { GitFacts, MachineFacts } from "@kubyx-studio/api/contract";

// What the details beside a Thread say about its folder and this PC. Only asked for while they're on the screen.

let before = { at: 0, busy: 0, all: 0 };
let share = 0;

const GB = 2 ** 30;

export async function machineFacts(folder: string): Promise<MachineFacts> {
	const now = Date.now();
	// Two windows may ask at once, and a few milliseconds say nothing.
	if (now - before.at > 800) {
		let busy = 0;
		let all = 0;
		for (const { times } of cpus()) {
			const sum = times.user + times.nice + times.sys + times.idle + times.irq;
			all += sum;
			busy += sum - times.idle;
		}
		if (before.at && all > before.all) {
			share = (busy - before.busy) / (all - before.all);
		}
		before = { at: now, busy, all };
	}
	const disk = await statfs(folder).catch(() => null);
	return {
		cpu: Math.min(1, Math.max(0, share)),
		memory: { used: (totalmem() - freemem()) / GB, all: totalmem() / GB },
		disk: disk && {
			used: ((disk.blocks - disk.bfree) * disk.bsize) / GB,
			all: (disk.blocks * disk.bsize) / GB,
		},
	};
}

async function git(folder: string, ...args: string[]) {
	const run = Bun.spawn(["git", ...args], {
		cwd: folder,
		// It must never be in the way of what an agent does there.
		env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
		stdin: "ignore",
		stdout: "pipe",
		stderr: "ignore",
		windowsHide: true,
	});
	const timer = setTimeout(() => run.kill(), 10_000);
	try {
		const text = await new Response(run.stdout).text();
		return (await run.exited) === 0 ? text : null;
	} finally {
		clearTimeout(timer);
	}
}

/** What `git status --porcelain=2 --branch` and `git diff --shortstat` say. */
export function toGitFacts(status: string, stat: string): GitFacts {
	const [, ahead = "0", behind = "0"] =
		status.match(/^# branch\.ab \+(\d+) -(\d+)$/m) ?? [];
	const count = (word: string) =>
		Number(stat.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
	return {
		branch: status.match(/^# branch\.head (.+)$/m)?.[1] ?? "",
		hasRemote: /^# branch\.upstream /m.test(status),
		ahead: Number(ahead),
		behind: Number(behind),
		files: status.split("\n").filter((line) => /^[12u?] /.test(line)).length,
		added: count("insertion"),
		removed: count("deletion"),
	};
}

/** Null when the folder has no Git. */
export async function gitFacts(folder: string): Promise<GitFacts | null> {
	try {
		const [status, stat] = await Promise.all([
			git(folder, "status", "--porcelain=2", "--branch"),
			// Without a first commit there's nothing to compare with.
			git(folder, "diff", "HEAD", "--shortstat"),
		]);
		return status === null ? null : toGitFacts(status, stat ?? "");
	} catch {
		return null;
	}
}
