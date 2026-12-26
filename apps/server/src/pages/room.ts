import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HiddenBrowser } from "../designs/browser";
import { COLUMN, POLICY, toDocument } from "./frame";
import { prepare } from "./prepare";

/** Taller ones are cut in the picture. In the conversation they're whole. */
const TALLEST = 5000;
/** So many that were only tried out are kept. */
const DRAFTS = 30;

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
		{ html: string; height: number; isBroken: boolean }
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
		const { html, missing } = await prepare(from, project);
		const id = randomUUID();
		const draft = { html, height: 0, isBroken: false };
		this.#drafts.set(id, draft);
		for (const old of [...this.#drafts.keys()].slice(0, -DRAFTS)) {
			this.#drafts.delete(old);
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
		return draft.height;
	}

	async remove(ids: string[]) {
		for (const id of ids) {
			await rm(join(this.#folder, `${id}.html`), { force: true });
		}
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
