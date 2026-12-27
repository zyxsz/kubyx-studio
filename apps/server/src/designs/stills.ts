import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type DesignDevice,
	designDevices,
	type Project,
} from "@kubyx-studio/api/contract";
import type { DesignInfo, Seen, Shot, State } from "@kubyx-studio/design/types";
import type { HiddenBrowser } from "./browser";
import type { Designs } from "./designs";

/** Behind a Design that says nothing about it: a mid grey, so both light and dark edges show. */
export const BACKDROP = "#6f7b74";

/** Larger pictures only cost an agent more, and show it nothing new. */
const WIDEST = 1536;

export type Wanted = Shot & {
	device?: DesignDevice;
	/** Another size than that of the device. */
	window?: { width: number; height: number };
	variant?: string;
};

export type Look = {
	pictures: { mediaType: string; data: string }[];
	shots: (Seen & { wanted: Wanted })[];
	/** What the Design offers to set, by variant. */
	info: (Omit<DesignInfo, "state"> & { state?: State }) | null;
	/** Problems from opening it. */
	problems: string[];
	notes: string[];
	guessed: string[];
	/** Pictures that couldn't be loaded. */
	lost: string[];
};

type Opened = {
	info: Look["info"];
	problems: string[];
	notes: string[];
};

/** Takes pictures of Designs, one Design at a time. */
export class Stills {
	#line: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly designs: Designs,
		private readonly browser: HiddenBrowser,
		/** Where the server offers a Project's Designs, whole and with a slash at the end. */
		private readonly address: (project: Project) => string,
		private readonly cache: string,
	) {}

	look(project: Project, design: string, shots: Wanted[]): Promise<Look> {
		const next = this.#line.then(() => this.#look(project, design, shots));
		this.#line = next.catch(() => {});
		return next;
	}

	async #look(
		project: Project,
		design: string,
		wanted: Wanted[],
	): Promise<Look> {
		const base = this.address(project);
		const all: Look = {
			pictures: [],
			shots: [],
			info: null,
			problems: [],
			notes: [],
			guessed: [],
			lost: [],
		};
		/** Opening takes longest, so pictures of the same variant on the same device share it. */
		const groups = Map.groupBy(
			wanted.map((shot, index) => ({ shot, index })),
			({ shot: { variant, device = "pc", window } }) =>
				`${variant ?? ""}|${device}|${window ? `${window.width}x${window.height}` : ""}`,
		);
		const taken: { index: number; seen: Seen; data: Buffer; shot: Wanted }[] =
			[];
		for (const group of groups.values()) {
			const [first] = group;
			if (!first) continue;
			const { variant, device = "pc", window } = first.shot;
			const { inset, touch, ...usualSize } = designDevices[device];
			const w = window?.width ?? usualSize.w;
			const h = window?.height ?? usualSize.h;
			await this.browser.open(`${base}still`, async (tab) => {
				const usual = Math.min(2, WIDEST / w);
				await tab.resize(w, h, usual);
				const query = new URLSearchParams({
					design,
					...(variant && { variant }),
				}).toString();
				const call = (name: string, ...args: unknown[]) =>
					`window.kubyx.${name}(${args.map((arg) => JSON.stringify(arg)).join(",")})`;
				const opened = await tab.run<Opened>(
					call("open", base, query, { w, h, inset, touch }, BACKDROP),
				);
				all.info ??= opened.info;
				all.problems.push(...opened.problems);
				all.notes.push(...opened.notes);
				for (const { shot, index } of group) {
					const seen = await tab.run<Seen>(call("shoot", shot));
					// A small part is shown larger, and painted for that size.
					const scale = Math.min(3, Math.max(usual, 900 / seen.clip.width));
					if (scale > usual) {
						await tab.resize(w, h, scale);
						await tab.run(call("repaint"));
					}
					taken.push({ index, seen, shot, data: await tab.picture(seen.clip) });
					if (scale > usual) {
						await tab.resize(w, h, usual);
						await tab.run(call("repaint"));
					}
				}
				all.guessed.push(...(await tab.run<string[]>(call("guessed"))));
				all.lost.push(...(await tab.run<string[]>(call("lost"))));
			});
		}
		taken.sort((a, b) => a.index - b.index);
		all.shots = taken.map(({ seen, shot }) => ({ ...seen, wanted: shot }));
		all.pictures = taken.map(({ data }) => ({
			mediaType: "image/jpeg",
			data: data.toString("base64"),
		}));
		all.problems = [...new Set(all.problems)];
		all.notes = [...new Set(all.notes)];
		all.guessed = [...new Set(all.guessed)];
		all.lost = [...new Set(all.lost)];
		return all;
	}

	/** The picture in the list. It's kept until the Design looks different. */
	async thumb(project: Project, id: string): Promise<Buffer | null> {
		const { stamp, chosen } = await this.designs.find(project, id);
		const folder = join(this.cache, "stills", project.id);
		const name = `${id}.${stamp}.${chosen ?? "first"}.jpg`;
		const known = await readFile(join(folder, name)).catch(() => null);
		if (known) return known;
		const { pictures, info } = await this.look(project, id, [
			{ device: "pc", ...(chosen && { variant: chosen }) },
		]);
		const [picture] = pictures;
		if (!picture || !info) return null;
		const data = Buffer.from(picture.data, "base64");
		await mkdir(folder, { recursive: true });
		for (const old of await readdir(folder)) {
			if (old.startsWith(`${id}.`))
				await rm(join(folder, old), { force: true });
		}
		await writeFile(join(folder, name), data);
		return data;
	}

	close() {
		return this.browser.close();
	}
}
