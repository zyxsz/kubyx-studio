import type { Upload } from "@kubyx-studio/api/contract";
import type { ComposerImage } from "@kubyx-studio/ui/components/composer";

/** Larger pictures are scaled down. Agents don't see more detail than this anyway. */
const MAX_SIDE = 2000;
const MAX_BYTES = 3_500_000;
/** Of all pictures together. Providers refuse a message that's much bigger. */
const MAX_TOTAL = 18_000_000;
const supported = ["image/png", "image/jpeg", "image/gif", "image/webp"];

async function shrink(blob: Blob, maxBytes: number): Promise<Blob> {
	const bitmap = await createImageBitmap(blob);
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	if (scale === 1 && blob.size <= maxBytes && supported.includes(blob.type)) {
		return blob;
	}
	const canvas = new OffscreenCanvas(
		Math.round(bitmap.width * scale),
		Math.round(bitmap.height * scale),
	);
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	return canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
}

function toBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

/** Attached pictures, ready to send. */
export function toUploads(images: ComposerImage[]): Promise<Upload[]> {
	const maxBytes = Math.min(MAX_BYTES, MAX_TOTAL / images.length);
	return Promise.all(
		images.map(async ({ id, name, url }) => {
			const blob = await shrink(await (await fetch(url)).blob(), maxBytes);
			return {
				id,
				name,
				type: blob.type as Upload["type"],
				data: await toBase64(blob),
			};
		}),
	);
}
