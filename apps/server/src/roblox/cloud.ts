import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { PlaceVersion, RobloxKey } from "@kubyx-studio/api/contract";
import { toIsPublic } from "./places";

const API = "https://apis.roblox.com";

type Introspection = {
	authorizedUserId?: number;
	scopes?: { name: string; operations?: string[] }[];
	enabled?: boolean;
	expired?: boolean;
	message?: string;
};

/** What Roblox says a key may do. */
export function toRobloxKey(answer: Introspection): RobloxKey {
	return {
		userId: answer.authorizedUserId ?? null,
		scopes: (answer.scopes ?? []).flatMap(({ name, operations = [] }) =>
			operations.length > 0
				? operations.map((operation) => `${name}:${operation}`)
				: name,
		),
		problem: answer.expired
			? "This key has expired."
			: answer.enabled === false
				? "This key is turned off on Roblox."
				: null,
	};
}

export async function checkKey(key: string): Promise<RobloxKey> {
	const response = await fetch(`${API}/api-keys/v1/introspect`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ apiKey: key }),
		signal: AbortSignal.timeout(15_000),
	});
	if (response.status === 429) {
		throw new Error("Roblox asks to wait a moment. Try again in a minute.");
	}
	if (!response.ok) throw new Error("Roblox doesn’t know this key.");
	return toRobloxKey((await response.json()) as Introspection);
}

async function ask<Answer>(path: string, key: string) {
	try {
		const response = await fetch(`${API}${path}`, {
			headers: { "x-api-key": key },
			signal: AbortSignal.timeout(15_000),
		});
		return response.ok ? ((await response.json()) as Answer) : undefined;
	} catch {
		return undefined;
	}
}

/** A place's versions, the newest first. Nothing when this key may not read them. */
export async function versionsOf(
	placeId: number,
	key: string,
	{ count = 12, isPublished = false } = {},
): Promise<PlaceVersion[] | undefined> {
	const answer = await ask<{
		placeVersions?: {
			version: string;
			createdTime: string;
			isPublished: boolean;
		}[];
	}>(
		`/place-version-history-api/v1/${placeId}/history?pageSize=${count}${isPublished ? "&isPublished=true" : ""}`,
		key,
	);
	return answer?.placeVersions?.map((version) => ({
		number: Number(version.version),
		at: Date.parse(version.createdTime),
		isPublished: version.isPublished,
	}));
}

/** What Roblox says about a place and its game. */
export async function aboutPlace(
	universeId: number,
	placeId: number,
	key: string,
) {
	const universe = `/cloud/v2/universes/${universeId}`;
	const [game, place] = await Promise.all([
		ask<{ visibility?: string }>(universe, key),
		ask<{ serverSize?: number }>(`${universe}/places/${placeId}`, key),
	]);
	return {
		isPublic: toIsPublic(game?.visibility),
		serverSize: place?.serverSize ?? null,
	};
}

const types: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".bmp": "image/bmp",
	".tga": "image/tga",
};
/** Roblox makes a Model out of these, and only takes them with a key. */
const modelTypes: Record<string, string> = {
	".glb": "model/gltf-binary",
	".fbx": "model/fbx",
};
const audioTypes: Record<string, string> = {
	".mp3": "audio/mpeg",
	".wav": "audio/wav",
	".ogg": "audio/ogg",
	".flac": "audio/flac",
};
const isAudioFile = (path: string) => extname(path).toLowerCase() in audioTypes;
export const isModelFile = (path: string) =>
	extname(path).toLowerCase() in modelTypes;
export const canUpload = (path: string) =>
	extname(path).toLowerCase() in types || isModelFile(path);

type Operation = {
	path?: string;
	done?: boolean;
	response?: { assetId?: string };
	error?: { message?: string };
	message?: string;
};

const AT_ONCE = 6;
const TRIES = 5;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Uploaded = { file: string; id?: string; problem?: string };

/** Uploads pictures, and the meshes of 3D models, straight to Roblox, several at once. A picture that was uploaded before keeps its id. */
export async function uploadPictures({
	files,
	key,
	creator,
	known,
	name,
	request = fetch,
}: {
	files: string[];
	key: string;
	creator: { userId: number } | { groupId: number };
	/** Ids by what's in the picture. New ones are added. */
	known: Record<string, string>;
	/** What it's called on Roblox. Left out, it's the name of the file. */
	name?: string;
	request?: typeof fetch;
}): Promise<Uploaded[]> {
	const headers = { "x-api-key": key };
	/** Roblox limits how often it can be asked. */
	const ask = async (url: string, init: RequestInit): Promise<Operation> => {
		for (let attempt = 1; ; attempt++) {
			const response = await request(url, {
				...init,
				signal: AbortSignal.timeout(60_000),
			});
			const isBusy = response.status === 429 || response.status >= 500;
			if (isBusy && attempt < TRIES) {
				const seconds = Number(response.headers.get("retry-after"));
				await pause(seconds > 0 ? seconds * 1000 : 1000 * 2 ** attempt);
				continue;
			}
			const answer = (await response.json().catch(() => ({}))) as Operation;
			if (!response.ok) {
				throw new Error(
					answer.message ??
						answer.error?.message ??
						`Roblox answered ${response.status}.`,
				);
			}
			return answer;
		}
	};
	const upload = async (file: string): Promise<Uploaded> => {
		try {
			const data = await readFile(file);
			const owner = "userId" in creator ? creator.userId : creator.groupId;
			const print = `${owner}:${createHash("sha256").update(data).digest("hex")}`;
			const before = known[print];
			if (before) return { file, id: before };
			const isModel = isModelFile(file);
			const type = { ...types, ...modelTypes, ...audioTypes }[
				extname(file).toLowerCase()
			];
			if (!type) {
				throw new Error(
					"Only PNG, JPG, BMP and TGA pictures, and FBX and GLB models work.",
				);
			}
			const form = new FormData();
			form.set(
				"request",
				JSON.stringify({
					assetType: isModel ? "Model" : isAudioFile(file) ? "Audio" : "Image",
					displayName:
						(name ?? basename(file, extname(file))).slice(0, 50) || "Image",
					description: "",
					creationContext: { creator },
				}),
			);
			form.set("fileContent", new Blob([data], { type }), basename(file));
			let operation = await ask(`${API}/assets/v1/assets`, {
				method: "POST",
				headers,
				body: form,
			});
			for (let tries = 0; !operation.done && tries < 60; tries++) {
				await pause(Math.min(500 + tries * 250, 3000));
				operation = await ask(`${API}/assets/v1/${operation.path}`, {
					headers,
				});
			}
			const id = operation.response?.assetId;
			if (!id) {
				throw new Error(
					operation.error?.message ?? "Roblox didn’t finish in time.",
				);
			}
			known[print] = id;
			return { file, id };
		} catch (error) {
			return {
				file,
				problem: error instanceof Error ? error.message : String(error),
			};
		}
	};
	const results: Uploaded[] = [];
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(AT_ONCE, files.length) }, async () => {
			while (next < files.length) {
				const index = next++;
				results[index] = await upload(files[index] ?? "");
			}
		}),
	);
	return results;
}
