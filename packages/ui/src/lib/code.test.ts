import { expect, test } from "bun:test";
import { GrowingCode, loadHighlighter, tokenize } from "./code";

const code = `--[[ a comment
over lines ]]
local Shop = {}

function Shop.buy(player: Player, id: string): boolean
	local text = [[first
second]]
	return player ~= nil and id == "pet" -- done
end
return Shop`;

const plain = (lines: ReturnType<typeof tokenize>) =>
	lines.map((line) =>
		line
			.filter(({ content }) => content !== "")
			.flatMap(({ content, color }) =>
				[...content].map((letter) => `${letter}${color?.toLowerCase()}`),
			),
	);

test("code that grows gets the same colors as all of it at once", async () => {
	const highlighter = await loadHighlighter("luau");
	const growing = new GrowingCode();
	for (let end = 3; end < code.length + 7; end += 7) {
		const now = code.slice(0, end);
		expect(plain(growing.read(highlighter, now, "luau"))).toEqual(
			plain(tokenize(highlighter, now, "luau")),
		);
	}
});

test("other code starts over", async () => {
	const highlighter = await loadHighlighter("luau");
	const growing = new GrowingCode();
	growing.read(highlighter, "local a = 1\nlocal b", "luau");
	const next = growing.read(highlighter, "return 2\n", "luau");
	expect(plain(next)).toEqual(
		plain(tokenize(highlighter, "return 2\n", "luau")),
	);
});
