import { expect, test } from "bun:test";
import { toGitFacts } from "./facts";

test("Git's answers become what the details show", () => {
	const status = [
		"# branch.oid 1a2b",
		"# branch.head main",
		"# branch.upstream origin/main",
		"# branch.ab +2 -1",
		"1 .M N... 100644 100644 100644 a b src/Pets.luau",
		"? notes.md",
		"",
	].join("\n");
	expect(
		toGitFacts(status, " 1 file changed, 443 insertions(+), 1 deletion(-)\n"),
	).toEqual({
		branch: "main",
		hasRemote: true,
		ahead: 2,
		behind: 1,
		files: 2,
		added: 443,
		removed: 1,
	});
	expect(toGitFacts("# branch.head new\n", "")).toMatchObject({
		hasRemote: false,
		files: 0,
		added: 0,
	});
});
