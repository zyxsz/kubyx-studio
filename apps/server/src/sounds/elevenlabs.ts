import type { ElevenLabsKey } from "@kubyx-studio/api/contract";

// Sound effects and music with the user's own key: https://elevenlabs.io/docs/api-reference

const API = "https://api.elevenlabs.io/v1";
export const EFFECTS = "eleven_text_to_sound_v3";
export const MUSIC = "music_v2_5";
/** For an effect whose length is given. */
export const CREDITS_PER_SECOND = 40;
/** With less than this left, only the user may go on. */
export const NEARLY_USED = 0.1;
/** A song of several minutes takes a while. */
const LONGEST = 8 * 60_000;
const ANSWERS_WITHIN = 15_000;

export type SoundRequest = typeof fetch;

type Failure = {
	detail?:
		| string
		| { code?: string; status?: string; message?: string }
		| { msg?: string; loc?: unknown[] }[];
};

/** The key itself is the problem, so everything else would fail too. */
export class KeyProblem extends Error {}
/** The key works, but wasn't given this right. */
export class NotAllowed extends Error {}

/** What went wrong, for the agent and the user. */
export function describeFailure(status: number, body: unknown): Error {
	const { detail } = (body ?? {}) as Failure;
	const one =
		detail && typeof detail === "object" && !Array.isArray(detail)
			? detail
			: {};
	const code = `${one.code ?? ""} ${one.status ?? ""}`;
	const said = (
		typeof detail === "string"
			? detail
			: Array.isArray(detail)
				? detail.map(({ msg }) => msg).join(", ")
				: (one.message ?? "")
	).slice(0, 400);
	if (/missing_permission|insufficient_permission/.test(code)) {
		return new NotAllowed(
			`The key isn’t allowed to do this. The user can change its rights on ElevenLabs, under API keys.${said ? ` It says: ${said}` : ""}`,
		);
	}
	if (/quota|credit|payment/.test(code) || status === 402) {
		return new Error(
			`ElevenLabs has no credits left for this, or the plan doesn’t include it.${said ? ` It says: ${said}` : ""} The user can look at the credits in the settings, under Sounds.`,
		);
	}
	if (status === 401) {
		return new KeyProblem(
			"ElevenLabs doesn’t accept the key. Make a new one there, and put it into the settings, under Sounds.",
		);
	}
	if (status === 403) {
		return new NotAllowed(
			`ElevenLabs doesn’t allow this for the key or the plan.${said ? ` It says: ${said}` : ""}`,
		);
	}
	if (status === 429) {
		return new Error(
			"ElevenLabs is busy, or too many sounds are made at once. Try again in a moment, with fewer.",
		);
	}
	return new Error(`ElevenLabs said no (${status})${said ? `: ${said}` : "."}`);
}

async function ask(
	path: string,
	key: string,
	{ body, signal }: { body?: unknown; signal: AbortSignal },
	request: SoundRequest,
) {
	const response = await request(`${API}${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			// Never in an address, which ends up in logs.
			"xi-api-key": key,
			...(body ? { "content-type": "application/json" } : {}),
		},
		...(body ? { body: JSON.stringify(body) } : {}),
		signal,
	}).catch((error: Error) => {
		throw new Error(
			error.name === "TimeoutError"
				? "ElevenLabs didn’t answer in time."
				: signal.aborted
					? "Stopped."
					: "ElevenLabs can’t be reached.",
		);
	});
	if (!response.ok) {
		throw describeFailure(
			response.status,
			await response.json().catch(() => null),
		);
	}
	return response;
}

type Subscription = {
	tier?: string;
	character_count?: number;
	character_limit?: number;
	next_character_count_reset_unix?: number | null;
	pending_change?: { kind?: string; timestamp_seconds?: number } | null;
};

const unknown: ElevenLabsKey = {
	email: null,
	name: null,
	plan: null,
	used: null,
	limit: null,
	renewsAt: null,
	endsAt: null,
	problem: null,
	isLimited: false,
};

export function toAccount(
	user: { email?: string; first_name?: string | null },
	subscription: Subscription,
): ElevenLabsKey {
	const { pending_change: change } = subscription;
	const at = (seconds: number | null | undefined) =>
		seconds ? seconds * 1000 : null;
	const endsAt =
		change?.kind === "cancellation" ? at(change.timestamp_seconds) : null;
	return {
		...unknown,
		email: user.email ?? null,
		name: user.first_name ?? null,
		plan: subscription.tier ?? null,
		used: subscription.character_count ?? null,
		limit: subscription.character_limit ?? null,
		renewsAt: at(subscription.next_character_count_reset_unix),
		endsAt,
	};
}

/** Whose key it is, and what's left on it. A key that may only make sounds is fine too. */
export async function readAccount(
	key: string,
	request: SoundRequest = fetch,
): Promise<ElevenLabsKey> {
	const signal = AbortSignal.timeout(ANSWERS_WITHIN);
	const read = async <Result>(path: string) => {
		try {
			const answer = await ask(path, key, { signal }, request);
			return (await answer.json()) as Result;
		} catch (error) {
			if (error instanceof NotAllowed) return null;
			throw error;
		}
	};
	const [user, subscription] = await Promise.all([
		read<{ email?: string; first_name?: string; subscription?: Subscription }>(
			"/user",
		),
		// It says more than the one inside of the user, such as whether the plan ends.
		read<Subscription>("/user/subscription"),
	]);
	return {
		...toAccount(user ?? {}, subscription ?? user?.subscription ?? {}),
		isLimited: !user && !subscription,
	};
}

export const creditsLeft = (account: ElevenLabsKey | null) =>
	account?.limit != null && account.used != null
		? Math.max(0, account.limit - account.used)
		: null;

export type MadeSound = {
	data: Uint8Array;
	/** "wav" or "mp3" */
	ending: string;
	/** What it cost, if ElevenLabs said so. */
	credits: number | null;
};

async function toSound(response: Response): Promise<MadeSound> {
	const data = new Uint8Array(await response.arrayBuffer());
	const isWav = String.fromCharCode(...data.subarray(0, 4)) === "RIFF";
	const cost = Number(response.headers.get("character-cost") ?? Number.NaN);
	return {
		data,
		ending: isWav ? "wav" : "mp3",
		credits: Number.isFinite(cost) ? cost : null,
	};
}

const within = (signal: AbortSignal) =>
	AbortSignal.any([signal, AbortSignal.timeout(LONGEST)]);

export async function makeEffect(
	{
		text,
		seconds,
		loops,
		influence,
		signal,
	}: {
		text: string;
		seconds?: number;
		loops: boolean;
		influence?: number;
		signal: AbortSignal;
	},
	key: string,
	request: SoundRequest = fetch,
) {
	const body = {
		text,
		model_id: EFFECTS,
		loop: loops,
		...(seconds && { duration_seconds: Math.min(30, Math.max(0.5, seconds)) }),
		...(influence !== undefined && { prompt_influence: influence }),
	};
	const make = (format: string) =>
		ask(
			`/sound-generation?output_format=${format}`,
			key,
			{ body, signal: within(signal) },
			request,
		);
	const small = () => make("mp3_44100_128");
	// Loops only come as MP3, and maybe a plan has nothing else.
	return toSound(
		loops
			? await small()
			: await make("wav_48000").catch((error) => {
					if (error instanceof NotAllowed) return small();
					throw error;
				}),
	);
}

export type MusicPart = {
	name: string;
	seconds: number;
	styles: string[];
	without?: string[];
	lyrics?: string;
};

export async function makeMusic(
	{
		text,
		seconds,
		parts,
		hasVocals,
		signal,
	}: {
		text: string;
		seconds?: number;
		parts?: MusicPart[];
		hasVocals: boolean;
		signal: AbortSignal;
	},
	key: string,
	request: SoundRequest = fetch,
) {
	// It takes one or the other, never both.
	const what = parts?.length
		? {
				composition_plan: {
					chunks: parts.map((part, index) => ({
						text: `[${part.name}]${part.lyrics ? `\n${part.lyrics}` : ""}`,
						duration_ms: Math.round(part.seconds * 1000),
						positive_styles: [...(index === 0 ? [text] : []), ...part.styles],
						negative_styles: [
							...(part.without ?? []),
							...(hasVocals ? [] : ["vocals", "singing"]),
						],
					})),
				},
			}
		: {
				prompt: text,
				force_instrumental: !hasVocals,
				...(seconds && { music_length_ms: Math.round(seconds * 1000) }),
			};
	return toSound(
		await ask(
			"/music?output_format=mp3_48000_192",
			key,
			{ body: { ...what, model_id: MUSIC }, signal: within(signal) },
			request,
		),
	);
}
