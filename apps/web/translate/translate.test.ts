import { expect, test } from "bun:test";
import { translate } from "./plugin";

const words = {
	"Open it": "Abra",
	"Fork of {0}": "Cópia de {0}",
	files: "arquivos",
	file: "arquivo",
	Done: "Feito",
	"Done@@board": "Concluído",
	in: "em",
};
const go = (source: string, file = "apps/web/src/a.tsx") =>
	translate(source, file, words)?.replace(/^import .*?;/, "") ?? null;

test("texts between elements keep their spaces", () => {
	expect(go("const a = <p>Open it</p>;")).toBe(
		'const a = <p>{__t("Open it")}</p>;',
	);
	expect(go("const a = <p>{x} in {y}</p>;")).toBe(
		'const a = <p>{x}{" "+__t("in")+" "}{y}</p>;',
	);
	expect(go("const a = (\n<p>\n\tOpen\n\tit\n</p>);")).toBe(
		'const a = (\n<p>{__t("Open it")}\n\n\n</p>);',
	);
});

test("values stay in place, with the texts inside of them", () => {
	expect(go("const a = `Fork of ${n ? 'Done' : b}`;")).toBe(
		'const a = __tt("Fork of {0}",[(n ? __t("Done") : b)]);',
	);
});

test("names in the code aren't texts", () => {
	expect(go('if (a === "Done") b({ value: "Done" }); type A = "Done";')).toBe(
		null,
	);
	expect(go('const a = { files: "files" }; use("files");')).toBe(null);
	expect(go('const a = <p>{n === 1 ? "file" : "files"}</p>;')).toBe(
		'const a = <p>{n === 1 ? __t("file") : __t("files")}</p>;',
	);
	expect(go('plural(n, "file", "files")')).toBe(
		'plural(n, __t("file"), __t("files"))',
	);
});

test("a file can have a word of its own", () => {
	expect(go('a("Done")', "apps/web/src/board.tsx")).toBe(
		'a(__t("Done@@board"))',
	);
});
