import type { PictureRef } from "@kubyx-studio/api/contract";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { api, attempt } from "./api";
import { showInFolder } from "./desktop";

// What the user can do with any picture in the app: copy it, copy where it is, or save it.

export type ShownPicture = {
	src: string;
	name: string;
	/** Where the menu opens. */
	x: number;
	y: number;
};

let open: (picture: ShownPicture) => void = () => {};
export const onPictureMenu = (run: typeof open) => {
	open = run;
	return () => {
		open = () => {};
	};
};
export const showPictureMenu = (picture: ShownPicture) => open(picture);

/** Smaller ones are signs of something else, such as a Project. */
const SMALLEST = 56;

/** The picture under the pointer. Something may lie over it, such as its edge. */
export function pictureAt({ target, clientX: x, clientY: y }: MouseEvent) {
	if (!(target instanceof Element)) return null;
	// These have a menu of their own.
	if (target.closest("[data-slot=context-menu-trigger], [data-no-picture]")) {
		return null;
	}
	const found =
		target instanceof HTMLImageElement
			? target
			: [...target.querySelectorAll("img")].find((image) => {
					const at = image.getBoundingClientRect();
					const around = target.getBoundingClientRect();
					const isInside =
						x >= at.left && x <= at.right && y >= at.top && y <= at.bottom;
					const isOnlyThis =
						around.width * around.height <= at.width * at.height * 1.3;
					return isInside && isOnlyThis;
				});
	if (!found?.src) return null;
	const { width, height } = found.getBoundingClientRect();
	return Math.min(width, height) >= SMALLEST ? found : null;
}

const ATTACHMENT = /\/attachments\/([\w-]+)$/;

async function blobOf(src: string) {
	const answer = await fetch(src);
	if (!answer.ok) throw new Error("This picture can’t be read anymore.");
	return answer.blob();
}

/** The clipboard of Windows only takes PNG from a page. */
async function toPng(blob: Blob) {
	if (blob.type === "image/png") return blob;
	const url = URL.createObjectURL(blob);
	try {
		// Unlike createImageBitmap, this can draw an SVG too.
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth || 1024;
		canvas.height = image.naturalHeight || 1024;
		canvas
			.getContext("2d")
			?.drawImage(image, 0, 0, canvas.width, canvas.height);
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(made) =>
					made ? resolve(made) : reject(new Error("It can’t be drawn.")),
				"image/png",
			),
		);
	} finally {
		URL.revokeObjectURL(url);
	}
}

const toBase64 = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});

const kept = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

/** One the app keeps goes by its id. Any other one is sent along. */
async function refOf({ src, name }: Pick<ShownPicture, "src" | "name">) {
	const id = new URL(src, location.href).pathname.match(ATTACHMENT)?.[1];
	if (id) return { id } satisfies PictureRef;
	let blob = await blobOf(src);
	if (!kept.some((type) => type === blob.type)) blob = await toPng(blob);
	return {
		picture: {
			id: crypto.randomUUID(),
			name: name.slice(0, 200),
			type: kept.find((type) => type === blob.type) ?? "image/png",
			data: await toBase64(blob),
		},
	} satisfies PictureRef;
}

type Named = Pick<ShownPicture, "src" | "name">;

export const copyPicture = ({ src }: Named) =>
	attempt(
		navigator.clipboard
			// The picture may take a moment, and the clipboard waits for it.
			.write([new ClipboardItem({ "image/png": blobOf(src).then(toPng) })])
			.then(() => notify({ kind: "success", title: "Picture copied" })),
	);

const pathOf = async (picture: Named) =>
	api.picture.path.mutate(await refOf(picture));

export const copyPicturePath = (picture: Named) =>
	attempt(
		pathOf(picture).then(async (path) => {
			await navigator.clipboard.writeText(path);
			notify({ kind: "success", title: "Path copied", description: path });
		}),
	);

export const showPictureFile = (picture: Named) =>
	attempt(pathOf(picture).then(showInFolder));

export const savePicture = (picture: Named) =>
	attempt(
		refOf(picture)
			.then((ref) =>
				api.picture.save.mutate({ ...ref, name: picture.name || "Picture" }),
			)
			.then((path) =>
				notify({
					kind: "success",
					title: "Saved to your Downloads",
					description: path.split(/[\\/]/).at(-1),
					action: { label: "Show it", onClick: () => showInFolder(path) },
				}),
			),
	);
