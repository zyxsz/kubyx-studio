import type { Designs } from "@kubyx-studio/api/contract";
import * as React from "react";
import { api, designUrl } from "./api";
import { useOverview, useProject } from "./overview";

/** The Design that shows every piece of the kit. It belongs to the kit's page and not to the list. */
export const PIECES = "kit-pieces";

let last: { key: string; all: Promise<Designs> } | undefined;

/** Several parts of the app want the same list at the same time. */
function readDesigns(id: string, revision: number) {
	const key = `${id} ${revision}`;
	if (last?.key === key) return last.all;
	const all = api.design.all.query({ id });
	const mine = { key, all };
	last = mine;
	all.catch(() => {
		if (last === mine) last = undefined;
	});
	return all;
}

/** The Designs and the kit of the open Project, or undefined until they're here. */
export function useDesigns() {
	const { designRevision } = useOverview();
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{ id: string; all: Designs }>();
	React.useEffect(() => {
		if (!id) return;
		let isCurrent = true;
		void readDesigns(id, designRevision).then(
			(all) => isCurrent && setFound({ id, all }),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [id, designRevision]);
	return found?.id === id ? found?.all : undefined;
}

/** Taking a picture needs a few seconds and a connection, so they come one after another. */
let line: Promise<unknown> = Promise.resolve();
const pictures = new Map<string, Promise<string | null>>();

function loadPicture(url: string) {
	const known = pictures.get(url);
	if (known) return known;
	const loading = line.then(async () => {
		const answer = await fetch(url).catch(() => null);
		if (!answer?.ok) return null;
		return URL.createObjectURL(await answer.blob());
	});
	line = loading;
	pictures.set(url, loading);
	void loading.then((found) => {
		// It may work the next time.
		if (!found) pictures.delete(url);
	});
	return loading;
}

/** A picture of a Design: undefined while it's taken, and null when that didn't work. */
export function useDesignPicture(path: string) {
	const [found, setFound] = React.useState<{
		path: string;
		url: string | null;
	}>();
	React.useEffect(() => {
		let isCurrent = true;
		void loadPicture(designUrl(path)).then(
			(url) => isCurrent && setFound({ path, url }),
		);
		return () => {
			isCurrent = false;
		};
	}, [path]);
	// The last one stays until the new one is there.
	return found?.url;
}
