// Finds things in React's tree of components: the parts a design names, and the ones that belong to its screen.
import type { Component, Element } from "./types";

/** `Left:Card` is the Card of Left.luau, `Event:*` anything from that file or folder, `TitleBar` one from anywhere. */
export function isPart({ name, file }: Component, wanted: string) {
	const [from, only] = wanted.includes(":")
		? (wanted.split(":") as [string, string])
		: [null, wanted];
	if (only !== "*" && name !== only) return false;
	return (
		!from ||
		Boolean(file?.endsWith(`/${from}.luau`)) ||
		(only === "*" && Boolean(file?.includes(`/${from}/`)))
	);
}

/** The outermost components of a part. */
export const findPart = (list: Component[], wanted: string): Component[] =>
	list.flatMap((one) =>
		isPart(one, wanted) ? [one] : findPart(one.kids, wanted),
	);

export const idsOfPart = (list: Component[], of: string[]) =>
	of.flatMap((wanted) => findPart(list, wanted).flatMap(({ ids }) => ids));

const isDesignFile = (file: string | undefined) =>
	!file || /\.kubyx-studio\/designs\/[^/]+\/design\.luau$/.test(file);

/** The outermost components that aren't only written into `design.luau`. */
const outermost = (list: Component[]): Component[] =>
	list.flatMap((one) => (isDesignFile(one.file) ? outermost(one.kids) : [one]));

/** The folder the screen's own code is in: what the outermost components have in common. */
export function folderOf(list: Component[]): string | undefined {
	const [first, ...others] = outermost(list).map(({ file = "" }) =>
		file.split("/").slice(0, -1),
	);
	if (!first) return undefined;
	const shared = others.reduce((before, folder) => {
		const end = before.findIndex((name, index) => folder[index] !== name);
		return end < 0 ? before : before.slice(0, end);
	}, first);
	// Two screens from different corners of the game have nothing in common, so the first one counts.
	const folder = shared.length > 1 ? shared : first;
	return `${folder.join("/")}/`;
}

const count = (list: Component[]): number =>
	list.reduce((sum, { kids }) => sum + 1 + count(kids), 0);

/** Only the screen's own components. Boxes and texts from elsewhere are left out, and what they hold moves up. */
export function ownComponents(list: Component[]): Component[] {
	const folder = folderOf(list);
	if (!folder) return list;
	const only = (some: Component[]): Component[] =>
		some.flatMap((one) =>
			one.file?.startsWith(folder)
				? [{ ...one, kids: only(one.kids) }]
				: only(one.kids),
		);
	const own = only(list);
	return count(own) > 1 ? own : list;
}

/** Where someone would change an element: the line of the screen that uses it, not the inside of a shared piece. */
export function spotOf(
	{ name, chain, file, line }: Element,
	folder: string | undefined,
): { name: string; file?: string; line?: number } {
	const own = folder && chain.find(({ usedIn }) => usedIn?.startsWith(folder));
	if (own) return { name: own.name, file: own.usedIn, line: own.usedAt };
	const [closest] = chain;
	return {
		name: closest?.name ?? name,
		file: file ?? closest?.file,
		line: line ?? closest?.line,
	};
}
