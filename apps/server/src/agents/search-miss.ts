const SEARCH =
	/^(?:\S*[\\/])?(?:rg|grep|egrep|fgrep|findstr|git\s+grep)(?:\.exe)?\s/;

/**
 * A search that found nothing ends with 1, as if something went wrong. When it's the last thing a command did and nobody
 * complained, the command worked.
 */
export function foundNothing(
	command: string,
	output: string,
	exitCode?: number | null,
) {
	const last = command
		.trim()
		// What stands in quotes can have the same signs in it.
		.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, "x")
		.split(/;|&&|\|\||\||\n/)
		.at(-1)
		?.trim();
	if (!last || !SEARCH.test(`${last} `)) return false;
	if (/^\[stderr\]|command not found|: No such file/m.test(output))
		return false;
	if (typeof exitCode === "number") return exitCode === 1;
	const codes = [...output.matchAll(/(?:\bexit |^Exit code )(\d+)/gim)].map(
		([, code]) => code,
	);
	return codes.length === 1 && codes[0] === "1";
}
