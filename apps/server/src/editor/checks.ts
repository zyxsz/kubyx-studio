import { resolve } from "node:path";
import type { EditorSettings, Problem } from "@kubyx-studio/api/editor";
import { abouts, type EditorTools, folderWith } from "./tools";

// Formatting and checking one file. The text comes from the editor and not from the disk, so it needn't be saved first.

/** Larger ones take too long to be useful while typing. */
const MOST = 1_500_000;
const PATIENCE = 15_000;

async function pipe(command: string[], cwd: string, text: string) {
	const run = Bun.spawn(command, {
		cwd,
		stdin: new Blob([text]),
		stdout: "pipe",
		stderr: "pipe",
		windowsHide: true,
		timeout: PATIENCE,
	});
	const [output, problem] = await Promise.all([
		new Response(run.stdout).text(),
		new Response(run.stderr).text(),
	]);
	return { output, problem, code: await run.exited };
}

export async function formatText(
	tools: EditorTools,
	settings: EditorSettings,
	project: string,
	path: string,
	text: string,
) {
	if (text.length > MOST) return null;
	const full = resolve(project, path);
	const id = abouts.stylua.files.test(path)
		? "stylua"
		: abouts.ruff.files.test(path)
			? "ruff"
			: null;
	const tool = id && (await tools.use(id, project, settings));
	if (!tool) return null;
	const { output, problem, code } = await pipe(
		id === "stylua"
			? [
					...tool.command,
					"--search-parent-directories",
					"--stdin-filepath",
					full,
					"-",
				]
			: [...tool.command, "format", "--stdin-filename", full, "-"],
		id === "stylua"
			? folderWith(project, path, ["stylua.toml", ".stylua.toml"])
			: project,
		text,
	);
	if (code !== 0) {
		throw new Error(
			problem
				.trim()
				.split("\n")
				.find((line) => /error/i.test(line)) ??
				"It can’t be formatted while it has a mistake in it.",
		);
	}
	return output.replaceAll("\r\n", "\n");
}

type SeleneProblem = {
	type?: string;
	severity: string;
	code: string;
	message: string;
	primary_label: { span: { start: number; end: number }; message: string };
};
type RuffProblem = {
	code: string | null;
	message: string;
	location: { row: number; column: number };
	end_location: { row: number; column: number };
};

/** From bytes, as programs count, to characters. */
function byBytes(text: string) {
	// Mostly it's plain letters, where both are the same.
	if (Buffer.byteLength(text) === text.length) return (at: number) => at;
	const data = Buffer.from(text);
	return (at: number) => data.subarray(0, at).toString("utf8").length;
}

export function fromSelene(output: string, text: string): Problem[] {
	const toChar = byBytes(text);
	return output.split("\n").flatMap((line): Problem[] => {
		if (!line.startsWith("{")) return [];
		const found = JSON.parse(line) as SeleneProblem;
		if (!found.primary_label) return [];
		const { start, end } = found.primary_label.span;
		return [
			{
				from: toChar(start),
				to: toChar(end),
				severity: /error/i.test(found.severity) ? "error" : "warning",
				message: [found.message, found.primary_label.message]
					.filter(Boolean)
					.join("\n"),
				code: found.code,
				source: "selene",
			},
		];
	});
}

function fromRuff(output: string, text: string): Problem[] {
	const starts = [0];
	for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) {
		starts.push(at + 1);
	}
	const toChar = ({ row, column }: RuffProblem["location"]) =>
		Math.min(text.length, (starts[row - 1] ?? text.length) + column - 1);
	return (JSON.parse(output || "[]") as RuffProblem[]).map((found) => ({
		from: toChar(found.location),
		to: toChar(found.end_location),
		// Without a code, it can't even be read.
		severity: found.code ? "warning" : "error",
		message: found.message,
		code: found.code ?? undefined,
		source: "Ruff",
	}));
}

export async function lintText(
	tools: EditorTools,
	settings: EditorSettings,
	project: string,
	path: string,
	text: string,
): Promise<Problem[]> {
	if (!settings.lint || text.length > MOST) return [];
	if (abouts.selene.files.test(path)) {
		const tool = await tools.use("selene", project, settings);
		const folder = folderWith(project, path, ["selene.toml"]);
		if (!tool) return [];
		const { output } = await pipe(
			[...tool.command, "--display-style", "Json2", "--no-summary", "-"],
			folder,
			text,
		);
		return fromSelene(output, text);
	}
	if (abouts.ruff.files.test(path)) {
		const tool = await tools.use("ruff", project, settings);
		if (!tool) return [];
		const { output } = await pipe(
			[
				...tool.command,
				"check",
				"--output-format",
				"json",
				"--stdin-filename",
				resolve(project, path),
				"-",
			],
			project,
			text,
		);
		return fromRuff(output, text);
	}
	return [];
}
