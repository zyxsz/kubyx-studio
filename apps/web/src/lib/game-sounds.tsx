import type {
	Sound,
	SoundKind,
	Sounds,
	SoundVariant,
} from "@kubyx-studio/api/contract";
import { soundGain } from "@kubyx-studio/api/contract";
import { notify } from "@kubyx-studio/ui/components/sonner";
import * as React from "react";
import { api, designUrl } from "./api";
import { ReloadSoundsContext, SoundsContext } from "./contexts";
import type { Starting } from "./cue-starts";
import { Latest } from "./latest";
import { useOverview, useProject } from "./overview";

// The sounds of the game, which agents made. Those of the app itself are in `sounds.ts`.

/** Keeps the Sounds of the open Project up to date. */
export function SoundsProvider({ children }: { children: React.ReactNode }) {
	const { soundRevision } = useOverview();
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{ id: string; all: Sounds }>();
	const [latest] = React.useState(
		() =>
			new Latest<Sounds>(
				(id) => api.sound.all.query({ id }),
				(id, all) => setFound({ id, all }),
			),
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		if (id) void latest.ask(id);
	}, [id, soundRevision, latest]);
	const reload = React.useCallback(
		async () => (id ? latest.ask(id) : false),
		[id, latest],
	);
	return (
		<SoundsContext value={found && found.id === id ? found.all : null}>
			<ReloadSoundsContext value={reload}>{children}</ReloadSoundsContext>
		</SoundsContext>
	);
}

/** Null until they're here. */
export const useGameSounds = () => React.use(SoundsContext);

/** Whether none of these is there. A new one may not have arrived yet, so it only says so after it looked again. */
export function useAreGone(ids: string[]) {
	const all = useGameSounds();
	const reload = React.use(ReloadSoundsContext);
	const key = ids.join();
	const isMissing =
		all !== null && !all.sounds.some(({ id }) => ids.includes(id));
	const [looked, setLooked] = React.useState<string>();
	React.useEffect(() => {
		if (!isMissing) return;
		let isCurrent = true;
		void reload().then((isLoaded) => {
			if (isLoaded && isCurrent) setLooked(key);
		});
		return () => {
			isCurrent = false;
			setLooked(undefined);
		};
	}, [isMissing, key, reload]);
	return isMissing && looked === key;
}

export const soundUrl = (
	files: string,
	id: string,
	{ file, stamp }: Pick<SoundVariant, "file" | "stamp">,
) => designUrl(`${files}file/${id}/${file}?v=${stamp}`);

export const kindNames: Record<SoundKind, string> = {
	effect: "Effect",
	ambience: "Ambience",
	music: "Music",
};

export const makerNames: Record<SoundVariant["by"], string> = {
	codex: "Codex",
	elevenlabs: "ElevenLabs",
	file: "A file",
};

/** "0.6 s" or "1:24" */
export const formatSeconds = (seconds: number) =>
	seconds < 60
		? `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
		: `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

// Playing

let context: AudioContext | undefined;
/** Made with the first sound, because the browser only allows it after a click. */
function output() {
	context ??= new AudioContext({ latencyHint: "interactive" });
	if (context.state === "suspended") void context.resume();
	return context;
}

const recordings = new Map<string, Promise<AudioBuffer>>();
/** Long music takes a lot of room once it's unpacked. */
const KEPT = 60;

function load(url: string) {
	const known = recordings.get(url);
	if (known) return known;
	const loading = fetch(url).then(async (answer) => {
		if (!answer.ok) throw new Error("This recording is gone.");
		return output().decodeAudioData(await answer.arrayBuffer());
	});
	recordings.set(url, loading);
	loading.catch(() => recordings.delete(url));
	for (const old of [...recordings.keys()].slice(0, -KEPT)) {
		recordings.delete(old);
	}
	return loading;
}

function begin(
	recording: AudioBuffer,
	{
		gain,
		rate = 1,
		loops = false,
		delay = 0,
		skip = 0,
	}: {
		gain: number;
		rate?: number;
		loops?: boolean;
		delay?: number;
		skip?: number;
	},
) {
	const audio = output();
	const source = audio.createBufferSource();
	source.buffer = recording;
	source.playbackRate.value = rate;
	source.loop = loops;
	const volume = audio.createGain();
	volume.gain.value = gain;
	source.connect(volume).connect(audio.destination);
	source.start(audio.currentTime + delay, skip * rate);
	return {
		source,
		/** Quickly, but without a click. */
		stop: () => {
			volume.gain.setTargetAtTime(0, audio.currentTime, 0.012);
			source.stop(audio.currentTime + 0.08);
		},
	};
}

type Playing = {
	key: string;
	startedAt: number;
	seconds: number;
	loops: boolean;
	stop: () => void;
};
let playing: Playing | null = null;
/** The one that's wanted, while it's still loading. */
let wanted: string | null = null;
const listeners = new Set<() => void>();
const tell = () => {
	for (const listener of listeners) listener();
};
const listen = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export function stopSound() {
	wanted = null;
	playing?.stop();
	playing = null;
	tell();
}

/** Plays one variant from its beginning. Whatever played before it stops, so two are never compared at once. */
export async function playVariant(
	files: string,
	{ id, kind }: Pick<Sound, "id" | "kind">,
	variant: SoundVariant,
) {
	const key = `${id}/${variant.id}`;
	stopSound();
	wanted = key;
	tell();
	try {
		const recording = await load(soundUrl(files, id, variant));
		// Another one was started while this one loaded.
		if (wanted !== key) return;
		wanted = null;
		const { source, stop } = begin(recording, {
			gain: soundGain(variant, kind),
			loops: variant.loops,
		});
		const mine: Playing = {
			key,
			startedAt: output().currentTime,
			seconds: recording.duration,
			loops: variant.loops,
			stop,
		};
		playing = mine;
		source.onended = () => {
			if (playing !== mine) return;
			playing = null;
			tell();
		};
		tell();
	} catch {
		if (wanted === key) wanted = null;
		tell();
		notify({ kind: "error", title: "This sound can’t be played" });
	}
}

/** Whether a variant plays or is about to. */
export const useIsPlaying = (key: string) =>
	React.useSyncExternalStore(
		listen,
		() => playing?.key === key || wanted === key,
	);

/** How far the one that plays is, from 0 to 1. For drawing, once for each picture. */
export function shareOf(key: string) {
	if (playing?.key !== key || !context) return null;
	const passed = context.currentTime - playing.startedAt;
	return playing.loops
		? (passed % playing.seconds) / playing.seconds
		: Math.min(1, passed / playing.seconds);
}

/** The sounds of an animation. They may overlap, and one that loops ends with it. */
export class CueSounds {
	readonly #loops = new Set<() => void>();
	readonly #ready = new Map<string, AudioBuffer>();

	/** So they're there at the moment they're needed. */
	prepare(urls: string[]) {
		for (const url of urls) {
			void load(url).then(
				(recording) => this.#ready.set(url, recording),
				() => {},
			);
		}
	}

	start(
		url: string,
		{ delay, skip }: Pick<Starting, "delay" | "skip">,
		{ gain, rate, loops }: { gain: number; rate: number; loops: boolean },
	) {
		const recording = this.#ready.get(url);
		// It's better to miss one than to hear it late.
		if (!recording || skip * rate >= recording.duration) return;
		const { stop } = begin(recording, { gain, rate, loops, delay, skip });
		if (loops) this.#loops.add(stop);
	}

	stop() {
		for (const stop of this.#loops) stop();
		this.#loops.clear();
	}
}

/** "84,200 of 131,000 credits left" */
export const creditsOf = (used: number, limit: number, language: string) =>
	[Math.max(0, limit - used), limit].map((one) => one.toLocaleString(language));
