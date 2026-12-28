import { randomUUID } from "node:crypto";
import type { Job } from "@kubyx-studio/api/contract";
import { Hono } from "hono";
import { stream } from "hono/streaming";

// Commands that go on in the background: an export, a bake, a build. The agent ends its turn meanwhile, and hears about it when
// it's over. Claude has this for its own commands. For fastsh, `described-shell.ts` does it, for every Provider.

/** Who hears about the commands of one agent. */
export type JobHost = {
	/** All that run right now. */
	changed(jobs: Job[]): void;
	/** One is over, and the agent gets this. */
	done(text: string): void;
};

const spoken = (ms: number) => {
	const seconds = Math.round(ms / 1000);
	const [h, m, s] = [
		Math.floor(seconds / 3600),
		Math.floor(seconds / 60) % 60,
		seconds % 60,
	];
	return [h && `${h} h`, m && `${m} min`, !h && s && `${s} s`]
		.filter(Boolean)
		.join(" ");
};

/** What an agent hears when one is over. */
export const jobReport = (
	{ title, startedAt }: Job,
	how: "done" | "failed" | "stopped",
	output: string,
) =>
	`[From Kubyx Studio, not the user] The background job “${title}” ${
		{
			done: "is done",
			failed: "didn’t work",
			stopped: "was stopped, by the user or by you,",
		}[how]
	} after ${spoken(Date.now() - startedAt) || "a moment"}.${output.trim() ? `\n\n${output.trim()}` : ""}`;

// Codex and Gemini start fastsh themselves, so what stands in between is a program of its own. It tells the app over this address.

let address = "";
export const useJobAddress = (url: string) => {
	address = url;
};

type Told = { from: string; jobs?: Job[]; done?: string };
type Link = {
	host: JobHost;
	/** By the program that has them. */
	jobs: Map<string, Job[]>;
	listeners: Set<(line: string) => void>;
};
const links = new Map<string, Link>();

const allOf = ({ jobs }: Link) => [...jobs.values()].flat();

/** An address only one agent's programs know. */
export function openJobLink(host: JobHost) {
	const token = randomUUID();
	const link: Link = { host, jobs: new Map(), listeners: new Set() };
	links.set(token, link);
	const say = (message: { stop: string } | { stopAll: true }) => {
		for (const tell of link.listeners) tell(`${JSON.stringify(message)}\n`);
	};
	return {
		url: `${address}/jobs/${token}`,
		stop: (id: string) => say({ stop: id }),
		stopAll: () => say({ stopAll: true }),
		close: () => {
			links.delete(token);
			if (allOf(link).length > 0) host.changed([]);
		},
	};
}

export const jobRoutes = new Hono()
	.post("/:token", async (c) => {
		const link = links.get(c.req.param("token"));
		if (!link) return c.notFound();
		const { from, jobs, done } = (await c.req.json()) as Told;
		if (done !== undefined) link.host.done(done);
		if (jobs) {
			link.jobs.set(from, jobs);
			link.host.changed(allOf(link));
		}
		return c.text("OK");
	})
	.get("/:token", (c) => {
		const link = links.get(c.req.param("token"));
		const from = c.req.query("from") ?? "";
		if (!link) return c.notFound();
		return stream(c, async (out) => {
			const tell = (line: string) => void out.write(line);
			link.listeners.add(tell);
			await out.write("\n");
			await new Promise<void>((resolve) => out.onAbort(resolve));
			link.listeners.delete(tell);
			// The program is gone, and its commands with it.
			if (link.jobs.get(from)?.length) {
				link.jobs.delete(from);
				link.host.changed(allOf(link));
			}
		});
	});

/** The other end: a host inside the program that stands between Codex and fastsh. */
export function hostFromAfar(
	url: string,
	shell: () => { stopJob(id: string): void; stopJobs(): void },
): JobHost {
	const from = randomUUID();
	let last: Job[] = [];
	let line = Promise.resolve();
	const send = (told: Omit<Told, "from">) => {
		// One after the other, or an older list would come last.
		line = line.then(async () => {
			for (let tries = 0; tries < 5; tries++) {
				const isThere = await fetch(url, {
					method: "POST",
					body: JSON.stringify({ from, ...told }),
				}).then(
					() => true,
					() => false,
				);
				if (isThere) return;
				await new Promise((resolve) => setTimeout(resolve, 1000));
			}
		});
	};
	/** False once the app doesn't know this address anymore. */
	const listen = async () => {
		const answer = await fetch(`${url}?from=${from}`);
		if (answer.status === 404) return false;
		if (!answer.ok || !answer.body) return true;
		// The app forgot them when the line before was cut.
		if (last.length > 0) send({ jobs: last });
		const decoder = new TextDecoder();
		let rest = "";
		for await (const chunk of answer.body) {
			const lines = (rest + decoder.decode(chunk, { stream: true })).split(
				"\n",
			);
			rest = lines.pop() ?? "";
			for (const line of lines) {
				if (!line.trim()) continue;
				const { stop, stopAll } = JSON.parse(line);
				if (stop) shell().stopJob(stop);
				if (stopAll) shell().stopJobs();
			}
		}
		return true;
	};
	void (async () => {
		while (await listen().catch(() => true)) await Bun.sleep(1000);
	})();
	return {
		changed: (jobs) => {
			last = jobs;
			send({ jobs });
		},
		done: (text) => send({ done: text }),
	};
}
