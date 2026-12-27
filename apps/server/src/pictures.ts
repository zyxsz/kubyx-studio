import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { PictureRef, Upload } from "@kubyx-studio/api/contract";
import type { Attachments } from "./attachments";

// Pictures the user takes out of the app: their path, or a copy in their Downloads folder.

const endings: Record<Upload["type"], string> = {
	"image/png": ".png",
	"image/jpeg": ".jpg",
	"image/gif": ".gif",
	"image/webp": ".webp",
};

/** What Windows doesn't allow in a name, and what would lead somewhere else. */
export const toFileName = (name: string) =>
	basename(name.replaceAll("\\", "/"))
		.replace(/\.(png|jpe?g|gif|webp)$/i, "")
		// biome-ignore lint/suspicious/noControlCharactersInRegex: Windows refuses these.
		.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
		.replace(/\s+/g, " ")
		.replace(/[. ]+$/, "")
		.trim()
		.slice(0, 100) || "Picture";

/** Where a picture is on this PC. One that only the window has is written down first. */
export async function pathOf(
	attachments: Attachments,
	{ id, picture }: PictureRef,
	folder: string,
) {
	const known = id && (await attachments.pathOf(id));
	if (known) return known;
	if (!picture) throw new Error("This picture isn’t on this PC anymore.");
	const own = join(folder, "pictures");
	await mkdir(own, { recursive: true });
	const path = join(
		own,
		`${toFileName(picture.name)} ${picture.id.slice(0, 8)}${endings[picture.type]}`,
	);
	await writeFile(path, Buffer.from(picture.data, "base64"));
	return path;
}

/** Puts a copy into a folder, without replacing anything there. */
export async function saveIn(folder: string, name: string, from: string) {
	await mkdir(folder, { recursive: true });
	const ending = extname(from);
	const start = toFileName(name);
	for (let count = 1; ; count++) {
		const path = join(
			folder,
			`${start}${count > 1 ? ` (${count})` : ""}${ending}`,
		);
		if (await stat(path).catch(() => null)) continue;
		await copyFile(from, path);
		return path;
	}
}
