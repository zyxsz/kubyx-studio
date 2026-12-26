import type {
	DesignRef,
	Message,
	PlaytestRef,
	Reply,
	WorkRef,
} from "@kubyx-studio/api/contract";
import type { ComposerImage } from "@kubyx-studio/ui/components/composer";
import * as React from "react";
import { attachmentUrl } from "./api";

export type Draft = {
	text: string;
	images: ComposerImage[];
	/** The message it answers. */
	replyTo?: Reply;
	/** A playtest that goes along. */
	playtest?: PlaytestRef;
	/** Plans and issues that go along. */
	work?: WorkRef[];
	/** Comments on Designs that go along. */
	designs?: DesignRef[];
};

/** Names everything, so it also clears a draft. */
export const emptyDraft: Draft = {
	text: "",
	images: [],
	replyTo: undefined,
	playtest: undefined,
	work: undefined,
	designs: undefined,
};

/** What's being written in each Thread, so switching between them loses nothing. */
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();

export const isEmpty = ({
	text,
	images,
	replyTo,
	playtest,
	work,
	designs,
}: Draft) =>
	!text.trim() &&
	images.length === 0 &&
	!replyTo &&
	!playtest &&
	!work?.length &&
	!designs?.length;

/** The ones with something in them. It's only a new one when that changed, so a letter doesn't draw the sidebar again. */
let begun: ReadonlySet<string> = new Set();

function tell(id: string) {
	const has = !isEmpty(drafts.get(id) ?? emptyDraft);
	if (has !== begun.has(id)) {
		const next = new Set(begun);
		if (has) next.add(id);
		else next.delete(id);
		begun = next;
	}
	for (const listener of listeners) listener();
}

export function changeDraft(id: string, change: Partial<Draft>) {
	drafts.set(id, { ...(drafts.get(id) ?? emptyDraft), ...change });
	tell(id);
	keepSoon(id);
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export const draftOf = (id: string) => drafts.get(id) ?? emptyDraft;

export const useDraft = (id: string) =>
	React.useSyncExternalStore(subscribe, () => drafts.get(id) ?? emptyDraft);

/** Where the user began to write something and didn't send it. */
export const useBegun = () =>
	React.useSyncExternalStore(subscribe, () => begun);

// They're also kept on this PC, with their pictures, for the next time the app opens.

type Kept = Omit<Draft, "images"> & {
	images: (Omit<ComposerImage, "url"> & { url?: string; blob?: Blob })[];
};

const blobs = new Map<string, Blob>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let isKeeping = false;

const store = (mode: IDBTransactionMode) =>
	new Promise<IDBObjectStore>((resolve, reject) => {
		const request = indexedDB.open("kubyx-drafts", 1);
		request.onupgradeneeded = () => request.result.createObjectStore("drafts");
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const work = request.result.transaction("drafts", mode);
			work.oncomplete = () => request.result.close();
			resolve(work.objectStore("drafts"));
		};
	});

function keepSoon(id: string) {
	if (!isKeeping) return;
	clearTimeout(timers.get(id));
	timers.set(
		id,
		setTimeout(() => void keep(id).catch(() => {}), 300),
	);
}

async function keep(id: string) {
	const draft = draftOf(id);
	if (isEmpty(draft)) {
		(await store("readwrite")).delete(id);
		return;
	}
	const images = await Promise.all(
		draft.images.map(async ({ url, ...image }) => {
			if (!url.startsWith("blob:")) return { ...image, url };
			const blob = blobs.get(image.id) ?? (await (await fetch(url)).blob());
			blobs.set(image.id, blob);
			return { ...image, blob };
		}),
	);
	(await store("readwrite")).put({ ...draft, images } satisfies Kept, id);
}

/** Brings back what was written before the app closed. Only for the app's own window. */
export async function restoreDrafts() {
	try {
		const all = await store("readonly");
		const [ids, kept] = await Promise.all(
			[all.getAllKeys(), all.getAll()].map(
				(request) =>
					new Promise<unknown[]>((resolve, reject) => {
						request.onsuccess = () => resolve(request.result);
						request.onerror = () => reject(request.error);
					}),
			),
		);
		ids?.forEach((key, index) => {
			const id = String(key);
			const { images, ...draft } = (kept ?? [])[index] as Kept;
			// Whoever was faster to write something new wins.
			if (drafts.has(id)) return;
			drafts.set(id, {
				...draft,
				images: images.flatMap(({ blob, url, ...image }) => {
					if (blob) blobs.set(image.id, blob);
					const at = blob ? URL.createObjectURL(blob) : url;
					return at ? [{ ...image, url: at }] : [];
				}),
			});
			tell(id);
		});
	} catch {
		// Without them, everything else still works.
	}
	isKeeping = true;
}

const toImages = ({ images }: Message): ComposerImage[] =>
	images.map((image) => ({ ...image, url: attachmentUrl(image.id) }));

/** Puts a message back into the message box, before anything that's already written there. */
export function takeBack(id: string, message: Message) {
	const { text, images, replyTo, playtest, work, designs } =
		drafts.get(id) ?? emptyDraft;
	const back = toImages(message);
	const isBack = new Set(back.map((image) => image.id));
	changeDraft(id, {
		text: [message.text, text].filter(Boolean).join("\n\n"),
		images: [...back, ...images.filter((image) => !isBack.has(image.id))],
		replyTo: message.replyTo ?? replyTo,
		playtest: message.playtest ?? playtest,
		work: message.work ?? work,
		designs: message.designs ?? designs,
	});
}
