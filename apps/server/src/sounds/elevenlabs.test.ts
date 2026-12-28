import { expect, test } from "bun:test";
import {
	creditsLeft,
	KeyProblem,
	makeEffect,
	makeMusic,
	readAccount,
} from "./elevenlabs";

type Asked = { url: string; body: Record<string, unknown>; key: string | null };
/** Stands in for ElevenLabs, and keeps what it was asked. */
function elevenLabs(answer: (path: string) => Response) {
	const asked: Asked[] = [];
	const request = (async (url: string | URL | Request, init?: RequestInit) => {
		asked.push({
			url: String(url),
			body: init?.body ? JSON.parse(String(init.body)) : {},
			key: new Headers(init?.headers).get("xi-api-key"),
		});
		return answer(new URL(String(url)).pathname);
	}) as typeof fetch;
	return { asked, request };
}
const no = (status: number, code: string) =>
	Response.json({ detail: { code, message: code } }, { status });
const { signal } = new AbortController();
const WAV = new TextEncoder().encode("RIFF....WAVE");

test("the account says whose key it is, what's left and when that starts over", async () => {
	const subscription = {
		tier: "creator",
		character_count: 46_800,
		character_limit: 131_000,
		next_character_count_reset_unix: 1_768_400_000,
	};
	const { asked, request } = elevenLabs((path) =>
		Response.json(
			path.endsWith("subscription")
				? subscription
				: { email: "a@b.c", first_name: "Ana", subscription },
		),
	);
	const account = await readAccount("secret", request);
	expect(account).toEqual({
		email: "a@b.c",
		name: "Ana",
		plan: "creator",
		used: 46_800,
		limit: 131_000,
		renewsAt: 1_768_400_000_000,
		endsAt: null,
		problem: null,
		isLimited: false,
	});
	expect(creditsLeft(account)).toBe(84_200);
	expect(asked.every(({ url }) => !url.includes("secret"))).toBe(true);
	expect(asked[0]?.key).toBe("secret");

	const ends = elevenLabs(() =>
		Response.json({
			...subscription,
			pending_change: {
				kind: "cancellation",
				timestamp_seconds: 1_768_000_000,
			},
		}),
	);
	expect((await readAccount("k", ends.request)).endsAt).toBe(1_768_000_000_000);
});

test("a key that may only make sounds is fine, and a wrong one isn't", async () => {
	const limited = elevenLabs(() => no(401, "missing_permissions"));
	const account = await readAccount("k", limited.request);
	expect(account).toMatchObject({ isLimited: true, email: null, limit: null });
	expect(creditsLeft(account)).toBeNull();
	const wrong = elevenLabs(() => no(401, "invalid_api_key"));
	expect(readAccount("k", wrong.request)).rejects.toBeInstanceOf(KeyProblem);
});

test("effects are made with v3, and loops come as MP3", async () => {
	const { asked, request } = elevenLabs(
		() => new Response(WAV, { headers: { "character-cost": "48" } }),
	);
	const wanted = { text: "A hit", seconds: 0.2, loops: false, signal };
	expect(await makeEffect(wanted, "k", request)).toMatchObject({
		ending: "wav",
		credits: 48,
	});
	expect(asked[0]?.body).toEqual({
		text: "A hit",
		model_id: "eleven_text_to_sound_v3",
		loop: false,
		duration_seconds: 0.5,
	});
	expect(asked[0]?.url).toContain("wav_48000");
	await makeEffect({ text: "Rain", loops: true, signal }, "k", request);
	expect(asked[1]?.url).toContain("mp3_44100_128");
	expect(asked[1]?.body).toEqual({
		text: "Rain",
		model_id: "eleven_text_to_sound_v3",
		loop: true,
	});
	const used = elevenLabs(() => no(401, "quota_exceeded"));
	expect(makeEffect(wanted, "k", used.request)).rejects.toThrow("no credits");
});

test("music takes a description or its parts, and never both", async () => {
	const { asked, request } = elevenLabs(() => new Response("ID3"));
	const base = { text: "Farm theme", hasVocals: false, signal };
	expect((await makeMusic({ ...base, seconds: 60 }, "k", request)).ending).toBe(
		"mp3",
	);
	expect(asked[0]?.body).toEqual({
		prompt: "Farm theme",
		force_instrumental: true,
		music_length_ms: 60_000,
		model_id: "music_v2_5",
	});
	await makeMusic(
		{ ...base, parts: [{ name: "Intro", seconds: 8, styles: ["shaker"] }] },
		"k",
		request,
	);
	expect(asked[1]?.body).toEqual({
		composition_plan: {
			chunks: [
				{
					text: "[Intro]",
					duration_ms: 8000,
					positive_styles: ["Farm theme", "shaker"],
					negative_styles: ["vocals", "singing"],
				},
			],
		},
		model_id: "music_v2_5",
	});
});
