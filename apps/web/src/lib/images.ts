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

/** As large as it's ever shown, also on a sharp screen. */
const ICON_SIDE = 256;

/** The middle of a picture as a small square, ready to send. */
export async function toIcon(file: File): Promise<Upload> {
	const bitmap = await createImageBitmap(file);
	const side = Math.min(bitmap.width, bitmap.height);
	const size = Math.min(ICON_SIDE, side);
	const canvas = new OffscreenCanvas(size, size);
	const context = canvas.getContext("2d");
	if (!context) throw new Error("This picture can’t be drawn.");
	context.imageSmoothingQuality = "high";
	const x = (bitmap.width - side) / 2;
	const y = (bitmap.height - side) / 2;
	context.drawImage(bitmap, x, y, side, side, 0, 0, size, size);
	// Pictures made of pixels stay sharp.
	const blob = await canvas.convertToBlob({ type: "image/png" });
	return {
		id: crypto.randomUUID(),
		name: file.name.slice(0, 200) || "Picture",
		type: "image/png",
		data: await toBase64(blob),
	};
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
