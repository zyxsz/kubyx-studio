/** Marks the name of a file, so holding Ctrl and clicking it opens it. `lines` is "12" or "12–40". */
export const fileProps = (path: string | undefined, lines?: string) =>
	path
		? {
				"data-file": path,
				...(lines && { "data-lines": lines }),
				title: `${path}\nCtrl + click opens it`,
			}
		: {};

export type OpenFile = { path: string; from?: number; to?: number };

/** What was clicked, if it's the name of a file. */
export function fileAt(target: EventTarget | null): OpenFile | null {
	const element =
		target instanceof Element && target.closest<HTMLElement>("[data-file]");
	if (!element) return null;
	const { file = "", lines = "" } = element.dataset;
	// "src/a.ts:12" is how agents point at a line.
	const [, path = file, at] =
		file.match(/^(.+?\.\w{1,10}):(\d+)(?:[-:]\d+)?$/) ?? [];
	const [from, to] = (lines || at || "").split(/[–-]/).map(Number);
	return { path, ...(from && { from, to: to || from }) };
}
