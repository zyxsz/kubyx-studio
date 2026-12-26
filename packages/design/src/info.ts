// Reads what a design says about itself, and what of it counts on one of its pages.
import type { DesignInfo, OnPage } from "./types";

/** An empty table in Luau is neither a list nor an object. */
const list = <Item>(value: Item[] | undefined) =>
	Array.isArray(value) ? value : [];

export function readInfo(json: string): DesignInfo {
	const info = JSON.parse(json) as DesignInfo;
	const pages = list(info.pages);
	return {
		...info,
		pages,
		parts: list(info.parts),
		// The app has its own place to change the page.
		controls: list(info.controls).filter(
			({ id }) => pages.length === 0 || id !== "page",
		),
		presets: list(info.presets).map((preset) => {
			const set = Array.isArray(preset.set) ? {} : preset.set;
			if (pages.length === 0 || set.page === undefined)
				return { ...preset, set };
			// A situation belongs to a page, and doesn't lead there.
			const { page, ...rest } = set;
			return { ...preset, page: preset.page ?? String(page), set: rest };
		}),
		actions: list(info.actions),
		state: Array.isArray(info.state) ? {} : info.state,
	};
}

export const isOnPage = ({ page }: OnPage, current: string | null) =>
	page === undefined ||
	current === null ||
	(Array.isArray(page) ? page.includes(current) : page === current);

/** The page a design shows, or null when it has none. */
export const pageOf = ({
	pages,
	state,
}: Pick<DesignInfo, "pages" | "state">): string | null =>
	(pages.find(({ id }) => id === state.page) ?? pages[0])?.id ?? null;
