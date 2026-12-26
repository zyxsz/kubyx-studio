import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { UpdateEvent } from "@kubyx-studio/api/contract";

export type UpdateKind = "rojo" | "rojo-plugin";

/** Only these can be run. Nothing the user or an agent writes ever becomes a part of them. */
const commands: Record<UpdateKind, [program: string, ...args: string[]]> = {
	rojo: ["rokit", "update", "rojo"],
	"rojo-plugin": ["rojo", "plugin", "install"],
};

/** Colors, and lines that a program draws again and again. */
export const plainOutput = (text: string) =>
	text
		// biome-ignore lint/suspicious/noControlCharactersInRegex: that's how terminals write colors.
		.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
		.replace(/\r\n/g, "\n")
		.replace(/^[^\n]*\r(?=[^\n])/gm, "");

/** Runs one in the Project's folder, and says what it says as it comes. Stops with `signal`. */
export async function* runCommand(
	[program, ...args]: [string, ...string[]],
	cwd: string,
	signal: AbortSignal,
): AsyncGenerator<UpdateEvent> {
	const startedAt = Date.now();
	const waiting: UpdateEvent[] = [];
	let wake = () => {};
	const say = (event: UpdateEvent) => {
		waiting.push(event);
		wake();
	};
	const child = spawn(program, args, {
		cwd,
		windowsHide: true,
		stdio: ["ignore", "pipe", "pipe"],
		env: {
			...process.env,
			// Where Rokit puts itself and its tools, also when the app was opened before it was installed.
			PATH: [join(homedir(), ".rokit", "bin"), process.env.PATH ?? ""].join(
				delimiter,
			),
		},
	});
	const end = (isDone: boolean) =>
		say({
			type: "end",
			isDone,
			seconds: Math.round((Date.now() - startedAt) / 1000),
		});
	const onText = (data: Buffer) => {
		const text = plainOutput(data.toString("utf8"));
		if (text) say({ type: "text", text });
	};
	child.stdout.on("data", onText);
	child.stderr.on("data", onText);
	child.on("error", (error: NodeJS.ErrnoException) => {
		say({
			type: "text",
			text:
				error.code === "ENOENT"
					? `${program} isn’t on this PC. Install Rokit first, then try again.\n`
					: `${error.message}\n`,
		});
		end(false);
	});
	child.on("close", (code) => end(code === 0));
	const stop = () => child.kill();
	signal.addEventListener("abort", stop);
	try {
		while (!signal.aborted) {
			const next = waiting.shift();
			if (next) {
				yield next;
				if (next.type === "end") return;
				continue;
			}
			await new Promise<void>((resolve) => {
				wake = resolve;
				signal.addEventListener("abort", () => resolve(), { once: true });
			});
		}
	} finally {
		signal.removeEventListener("abort", stop);
		child.kill();
	}
}

export const runUpdate = (what: UpdateKind, cwd: string, signal: AbortSignal) =>
	runCommand(commands[what], cwd, signal);
