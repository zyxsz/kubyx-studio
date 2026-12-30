import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toDocument } from "./frame";
import { prepare, windowHeights } from "./prepare";

let folder: string;
beforeAll(async () => {
	folder = await mkdtemp(join(tmpdir(), "kubyx-page-"));
	await writeFile(join(folder, "pet.png"), Buffer.from([1, 2, 3]));
	await writeFile(
		join(folder, "page.html"),
		'<img src="pet.png"><img src="gone.png">',
	);
});
afterAll(() => rm(folder, { recursive: true, force: true }));

test("pictures beside the file come along, and missing ones are named", async () => {
	const { html, missing } = await prepare({ path: "page.html" }, folder);
	await writeFile(join(folder, "run.mp4"), "film");
	const film = await prepare({ html: '<video src="run.mp4"></video>' }, folder);
	expect(film.html).toMatch(/src="\/pages\/films\/[\da-f-]{36}\.mp4"/);
	expect([...film.films.values()]).toEqual([join(folder, "run.mp4")]);
	expect(html).toContain('src="data:image/png;base64,AQID"');
	expect(missing).toEqual(["gone.png"]);
});

test("addresses stay as they are", async () => {
	const html = '<img src="https://a.b/c.png"><a href="#x">x</a>';
	expect(await prepare({ html }, folder)).toMatchObject({ html, missing: [] });
});

test("heights of the window are only found in styles", () => {
	expect(
		windowHeights(
			'<style>a{height:50vh;min-height:100dvh}</style><p style="height:2.5vmax">',
		),
	).toEqual(["50vh", "100dvh", "2.5vmax"]);
	expect(
		windowHeights("<p>100vh is a unit</p><style>a{width:50vw;--v:1px}</style>"),
	).toEqual([]);
});

test("one of both, not none", async () => {
	expect(prepare({}, folder)).rejects.toThrow("either");
	expect(prepare({ path: "no.html" }, folder)).rejects.toThrow("can't be read");
});

test("the app's styles come before the page's own", () => {
	const whole = toDocument(
		'<!DOCTYPE html><html lang="en"><head class="a"><style>own{}</style></head><body>$& hi</body></html>',
	);
	expect(whole.match(/<!doctype/gi)).toHaveLength(1);
	expect(whole.indexOf("--foreground")).toBeLessThan(whole.indexOf("own{}"));
	expect(whole.indexOf("--foreground")).toBeGreaterThan(
		whole.indexOf('<head class="a">'),
	);
	expect(whole).toContain("$& hi");
	expect(toDocument("<p>only a part</p>")).toEndWith("<p>only a part</p>");
});

test("a script's list of pictures comes along too, and other words stay", async () => {
	const windows = join(folder, "pet.png").replaceAll("\\", "\\\\");
	const html = `<script>
const pets = ["pet.png", '${windows}', "nothing.png", "not a pet.png at all"];
const near = "my-pet.png";
</script>`;
	const { html: whole, missing } = await prepare({ html }, folder);
	const picture = "data:image/png;base64,AQID";
	expect(whole).toContain(
		`["${picture}", '${picture}', "nothing.png", "not a pet.png at all"]`,
	);
	expect(whole).toContain('const near = "my-pet.png"');
	expect(missing).toEqual([]);
});
