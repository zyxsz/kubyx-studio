import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { HiddenBrowser } from "../designs/browser";
import { COLUMN, POLICY, toDocument } from "./frame";
import { filmTypes, prepare } from "./prepare";

/** Taller ones are cut in the picture. In the conversation they're whole. */
const TALLEST = 5000;
/** So many that were only tried out are kept. */
const DRAFTS = 30;

const filmsIn = (html: string) =>
	[...html.matchAll(/\/pages\/films\/([\da-f-]{36}\.\w+)/g)].flatMap(
		([, name]) => name ?? [],
	);

type Line = { level: "log" | "warn" | "error" | "missing"; text: string };

export type Checked = {
	id: string;
	/** At the width of a conversation. */
	height: number;
	/** At the width it was looked at. */
	seen: { width: number; height: number };
	lines: Line[];
	missing: string[];
	picture: { mediaType: string; data: string };
};

/** Pages of HTML that agents make to show something in the conversation. */
export class PageRoom {
	readonly #drafts = new Map<
		string,
		{ html: string; height: number; isBroken: boolean; isKept?: boolean }
	>();
	readonly #folder: string;
	readonly #browser: HiddenBrowser;

	constructor(private readonly host: { dataFolder: string; address: string }) {
		this.#folder = join(host.dataFolder, "pages");
		this.#browser = new HiddenBrowser(join(host.dataFolder, "pages-browser"));
	}

	/** Draws it where nobody sees it. */
	async check(
		from: { html?: string; path?: string },
		project: string,
		width = COLUMN,
	): Promise<Checked> {
		const { html, missing, films } = await prepare(from, project);
		if (films.size > 0) await mkdir(this.#folder, { recursive: true });
		for (const [name, file] of films) {
			await copyFile(file, join(this.#folder, name));
		}
		const id = randomUUID();
		const draft = { html, height: 0, isBroken: false };
		this.#drafts.set(id, draft);
		for (const old of [...this.#drafts.keys()].slice(0, -DRAFTS)) {
			const draft = this.#drafts.get(old);
			this.#drafts.delete(old);
			if (!draft || draft.isKept) continue;
			for (const film of filmsIn(draft.html)) await this.#forget(film);
		}
		return this.#browser.open(
			`${this.host.address}/pages/${id}`,
			async (tab) => {
				const measure = () => tab.run<number>("kubyx.height()");
				await tab.resize(COLUMN, 800, 1);
				await tab.run("kubyx.ready()");
				draft.height = await measure();
				if (width !== COLUMN) {
					await tab.resize(width, 800, 1);
					await tab.run("kubyx.ready()");
				}
				const height = await measure();
				const shown = Math.min(TALLEST, Math.max(1, height));
				await tab.resize(width, shown, 1);
				// In the conversation, the app's own background is behind it.
				await tab.run(
					"void(document.documentElement.style.backgroundColor||=getComputedStyle(document.documentElement).backgroundColor==='rgba(0, 0, 0, 0)'?'#151418':'')",
				);
				await tab.run(
					"new Promise((d)=>requestAnimationFrame(()=>requestAnimationFrame(d)))",
				);
				const data = await tab.picture({ x: 0, y: 0, width, height: shown });
				const lines = await tab.run<Line[]>("kubyx.log");
				draft.isBroken = lines.some(({ level }) => level === "error");
				return {
					id,
					height: draft.height,
					seen: { width, height },
					lines,
					missing: [
						...missing,
						...lines.flatMap(({ level, text }) =>
							level === "missing" && !text.startsWith(this.host.address)
								? text
								: [],
						),
					],
					picture: { mediaType: "image/jpeg", data: data.toString("base64") },
				};
			},
		);
	}

	/** Keeps it for the conversation, and says how tall it is. */
	async keep(id: string) {
		const draft = this.#drafts.get(id);
		if (!draft) {
			throw new Error(
				"There's no such page. Use the id that page_check gave you, or check it again.",
			);
		}
		if (draft.isBroken) {
			throw new Error(
				"This page has errors, so it wasn't shown. Repair it, and check it again.",
			);
		}
		await mkdir(this.#folder, { recursive: true });
		await writeFile(join(this.#folder, `${id}.html`), draft.html);
		draft.isKept = true;
		return draft.height;
	}

	#forget(name: string) {
		return rm(join(this.#folder, name), { force: true });
	}

	async remove(ids: string[]) {
		for (const id of ids) {
			const page = join(this.#folder, `${id}.html`);
			const html = await readFile(page, "utf8").catch(() => "");
			for (const film of filmsIn(html)) await this.#forget(film);
			await rm(page, { force: true });
		}
	}

	/** A film of a page, or the part of it that a player asks for. */
	async film(name: string, range?: string) {
		const type = filmTypes[extname(name)];
		if (!type || !/^[\da-f-]{36}\.\w+$/.test(name)) return null;
		const file = Bun.file(join(this.#folder, name));
		if (!(await file.exists())) return null;
		const { size } = file;
		const [, from = "", to = ""] = range?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
		const headers = { "Content-Type": type, "Accept-Ranges": "bytes" };
		if (!from && !to) return new Response(file, { headers });
		// "-500" means the last 500.
		const start = from ? Number(from) : Math.max(0, size - Number(to));
		const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
		if (start > end) return new Response(null, { status: 416 });
		return new Response(file.slice(start, end + 1), {
			status: 206,
			headers: {
				...headers,
				"Content-Range": `bytes ${start}-${end}/${size}`,
				"Content-Length": String(end - start + 1),
			},
		});
	}

	/** Its address can't be guessed, and nothing in it reaches the app. */
	async answer(id: string) {
		if (!/^[\da-f-]{36}$/.test(id)) return null;
		const html =
			this.#drafts.get(id)?.html ??
			(await readFile(join(this.#folder, `${id}.html`), "utf8").catch(
				() => null,
			));
		return html === null
			? null
			: new Response(toDocument(html), {
					headers: {
						"Content-Type": "text/html; charset=utf-8",
						"Content-Security-Policy": POLICY,
						"Cache-Control": "private, max-age=31536000, immutable",
						"X-Content-Type-Options": "nosniff",
					},
				});
	}

	close() {
		return this.#browser.close();
	}
}
