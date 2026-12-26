import { expect, test } from "bun:test";
import { readCodeMention, toCodeMention } from "@kubyx-studio/api/contract";
import { keepLines, toContent } from "./claude";
import { toParts, toPlainText } from "./message";

const image = (id: string, name: string) => ({
	id,
	name,
	mediaType: "image/png",
	data: id,
});

test("each picture comes right after the words that mention it", () => {
	const parts = toParts(
		"Make ![Image 2](attachment:b) look like ![Image 1](attachment:a), but keep ![Image 2](attachment:b)’s sky.",
		[image("a", "Image 1"), image("b", "Image 2"), image("c", "Image 3")],
	);
	expect(
		parts.map((part) => (part.type === "image" ? part.data : part)),
	).toEqual([
		{ type: "text", text: "Make [Image 2]" },
		"b",
		{ type: "text", text: " look like [Image 1]" },
		"a",
		// The same picture isn't sent twice.
		{ type: "text", text: ", but keep [Image 2]’s sky." },
		{ type: "text", text: "[Image 3]" },
		"c",
	]);
});

test("pictures with the same name can still be told apart", () => {
	const parts = toParts(
		"![image.png](attachment:a) or ![image.png](attachment:b)?",
		[image("a", "image.png"), image("b", "image.png")],
	);
	expect(parts.filter((part) => part.type === "text")).toEqual([
		{ type: "text", text: "[image.png]" },
		{ type: "text", text: " or [image.png (2)]" },
		{ type: "text", text: "?" },
	]);
});

test("what a command prints keeps its lines, and Markdown stays as it is", () => {
	expect(keepLines("Session: 12%\nWeek: 9%\n\nLast 24h\n  96% fresh")).toBe(
		"Session: 12%  \nWeek: 9%\n\nLast 24h  \n96% fresh",
	);
	const markdown = "## Usage\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- x\n- y";
	expect(keepLines(markdown)).toBe(markdown);
});

test("a tagged Design or 3D model says what it is and how the tools call it", () => {
	const text = "Put ![Corgi](model:corgi) into ![Pet shop](design:pet-shop)";
	expect(toParts(text, [])).toEqual([
		{
			type: "text",
			text: "Put [3D model “Corgi”, id: corgi] into [Design “Pet shop”, id: pet-shop]",
		},
	]);
	expect(toPlainText(text)).toBe("Put Corgi into Pet shop");
	expect(toParts("![Pet pace](workflow:pet-pace) for the dog", [])).toEqual([
		{ type: "text", text: "[Workflow “Pet pace”, id: pet-pace] for the dog" },
	]);
});

test("mentioned code becomes its path and lines, also with signs a link can't have", () => {
	const code = { path: "src/pets (old)/Ação [1].luau", from: 4, to: 9 };
	const text = toCodeMention(code);
	expect(readCodeMention(text.match(/code:([^)]*)\)/)?.[1] ?? "")).toEqual(
		code,
	);
	expect(
		toParts(`Fix ${text} and ${toCodeMention({ path: "a.luau" })}`, []),
	).toEqual([
		{ type: "text", text: `Fix \`${code.path}\` (lines 4–9) and \`a.luau\`` },
	]);
	expect(toPlainText(text)).toBe("Ação 1.luau:4–9");
});

test("a tagged skill stays in the sentence, and the agent is told to load it", () => {
	const parts = toParts("Use ![craft](skill:craft) for the shop", []);
	expect(parts).toEqual([
		{ type: "text", text: "Use $craft for the shop" },
		{ type: "skill", name: "craft" },
	]);
	const content = toContent({ parts });
	expect(content).toHaveLength(2);
	expect(content.at(-1)).toMatchObject({
		text: expect.stringContaining("craft"),
	});
});
