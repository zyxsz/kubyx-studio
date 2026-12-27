// Shows what's new in files that people exported on the Feedback page of the settings:
//   bun run feedback <file>...
// docs/feedback-handled.json has the reports somebody worked on, by their id, with what was done and how often it had been
// reported by then. One that came again after that shows up once more.
import { join } from "node:path";

type Report = {
	id: string;
	from: string;
	count: number;
	version: string;
	kind: string;
	title: string;
	text: string;
	tool?: string;
	help?: string;
	error?: string;
};
type File = { install: string; exportedAt: string; reports: Report[] };
type Handled = Record<string, { done: string; version: string; count: number }>;

const isNewer = (a: string, b: string) =>
	a.localeCompare(b, "en", { numeric: true }) > 0;

const paths = process.argv.slice(2);
if (paths.length === 0) {
	console.error("Which files? bun run feedback <file>...");
	process.exit(1);
}
const handled: Handled = await Bun.file(
	join(import.meta.dir, "../docs/feedback-handled.json"),
).json();
const newest = new Map<string, Report>();
for (const path of paths) {
	const { reports } = (await Bun.file(path).json()) as File;
	for (const report of reports) {
		const known = newest.get(report.id);
		if (!known || known.count < report.count) newest.set(report.id, report);
	}
}
let old = 0;
for (const report of newest.values()) {
	const before = handled[report.id];
	// From a version that has the change, so it didn't help.
	const isBack =
		before &&
		report.count > before.count &&
		!isNewer(before.version, report.version);
	if (before && !isBack) {
		old++;
		continue;
	}
	console.log(
		[
			`\n## ${report.title}`,
			`${report.id}, ${report.kind}, from ${report.from}, ${report.tool ?? "no tool"}, ${report.count}×, last in ${report.version}`,
			isBack && `CAME BACK. Done in ${before.version}: ${before.done}`,
			report.text,
			report.help && `Would help: ${report.help}`,
			report.error && `Error: ${report.error}`,
		]
			.filter(Boolean)
			.join("\n"),
	);
}
console.log(`\n${newest.size - old} to look at, ${old} done before.`);
