import { expect, test } from "bun:test";
import { foundNothing } from "./search-miss";

const FOOTER =
	"last line of the log\r\n[8ms · built-in · exit 1]\n\n[8ms · 1 jobs · 1 built-in · 1 failed]";

test("a search at the end that found nothing isn't a mistake", () => {
	expect(
		foundNothing("tail -21 r3.log; rg 'SUMMARY|OVERLAP' r3.log", FOOTER),
	).toBe(true);
	expect(foundNothing("git grep foo", "Exit code 1")).toBe(true);
	expect(foundNothing('cat a.txt | grep -E "box|^cat"', "", 1)).toBe(true);
});

test("everything else that failed still did", () => {
	expect(foundNothing("python check.py", FOOTER)).toBe(false);
	expect(foundNothing("rg foo; python check.py", FOOTER)).toBe(false);
	expect(foundNothing("rg foo missing.txt", "", 2)).toBe(false);
	expect(
		foundNothing(
			"cat no.md; rg foo",
			"[stderr]\ncat: no.md: not there\n[1ms · exit 1]",
		),
	).toBe(false);
	// Two commands of one batch, and nobody knows which one it was about.
	expect(
		foundNothing("python a.py\nrg foo", "[1ms · exit 1]\n[2ms · exit 1]"),
	).toBe(false);
});
