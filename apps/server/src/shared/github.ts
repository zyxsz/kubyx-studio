import { createHash } from "node:crypto";

// Programs that the app gets from the releases of someone's repository on GitHub.

export type Release = {
	tag_name: string;
	assets: { name: string; browser_download_url: string; digest?: string }[];
};

const MOST = 200_000_000;

export async function latestRelease(
	repo: string,
	request: typeof fetch,
	signal?: AbortSignal,
) {
	const response = await request(
		`https://api.github.com/repos/${repo}/releases/latest`,
		{
			headers: { accept: "application/vnd.github+json" },
			signal: signal ?? AbortSignal.timeout(15_000),
		},
	);
	if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
	return (await response.json()) as Release;
}

/** "abc…  fastsh-windows-x86_64.exe" */
export const sumIn = (text: string, name: string) =>
	text
		.split("\n")
		.map((line) => line.trim().split(/\s+\*?/))
		.find(([, file]) => file === name)?.[0]
		?.toLowerCase();

/** Downloads one file of a release, says how far it is, and gives it back once its checksum fits. */
export async function* download(
	{
		repo,
		release: { tag_name, assets },
		file,
		sums,
		request,
	}: {
		repo: string;
		release: Release;
		file: string;
		/** The file with the checksums. */
		sums: string;
		request: typeof fetch;
	},
	signal: AbortSignal,
): AsyncGenerator<string, Buffer> {
	const find = (name: string) => {
		const asset = assets.find((one) => one.name === name);
		// Nothing from anywhere else, whatever the answer says.
		if (
			!asset?.browser_download_url.startsWith(
				`https://github.com/${repo}/releases/download/`,
			)
		) {
			throw new Error(`The release ${tag_name} has no ${name}.`);
		}
		return asset;
	};
	const program = find(file);
	const listed = await request(find(sums).browser_download_url, { signal });
	if (!listed.ok) throw new Error(`GitHub answered ${listed.status}.`);
	const wanted = sumIn(await listed.text(), file);
	const response = await request(program.browser_download_url, { signal });
	if (!response.ok || !response.body) {
		throw new Error(`GitHub answered ${response.status}.`);
	}
	const size = Number(response.headers.get("content-length")) || 0;
	const parts: Uint8Array[] = [];
	let got = 0;
	let told = 0;
	for await (const part of response.body) {
		parts.push(part);
		got += part.length;
		if (got > MOST) throw new Error("The download is far too large.");
		const share = size ? Math.floor((got / size) * 4) * 25 : 0;
		if (share <= told) continue;
		told = share;
		yield `  ${share} %`;
	}
	const data = Buffer.concat(parts);
	yield "Comparing it with the published checksum";
	const sum = createHash("sha256").update(data).digest("hex");
	const digest = program.digest?.replace(/^sha256:/, "").toLowerCase();
	if (!wanted || wanted !== sum || (digest && digest !== sum)) {
		throw new Error(
			"The checksum doesn’t fit, so nothing was installed. Try again later.",
		);
	}
	return data;
}
