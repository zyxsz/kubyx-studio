import type { SoundFacts } from "@kubyx-studio/api/contract";

/**
 * What one hears in a recording, in numbers. It also runs inside the hidden browser, which gets this function as text, so it
 * can't use anything from outside.
 */
export function measure(
	channels: ArrayLike<number>[],
	rate: number,
): SoundFacts & { endsLoud: boolean; clips: boolean } {
	const length = channels[0]?.length ?? 0;
	const seconds = length / rate;
	const round = (value: number, digits = 3) =>
		Math.round(value * 10 ** digits) / 10 ** digits;
	/** The loudest moment in each 2 ms, and how much energy there is. */
	const step = Math.max(1, Math.round(rate / 500));
	const many = Math.ceil(length / step);
	const loud = new Float32Array(many);
	const energy = new Float32Array(many);
	let peak = 0;
	let atLimit = 0;
	for (let index = 0; index < length; index++) {
		const slot = Math.floor(index / step);
		for (const channel of channels) {
			const value = Math.abs(channel[index] ?? 0);
			if (value > (loud[slot] ?? 0)) loud[slot] = value;
			if (value > peak) peak = value;
			if (value >= 0.999) atLimit++;
			energy[slot] = (energy[slot] ?? 0) + (value * value) / channels.length;
		}
	}
	const first = loud.findIndex((value) => value > peak * 0.04);
	// A hit is where it gets louder most suddenly, and not where it's loudest: a rumble can grow for a long time.
	let hit = 0;
	let most = 0;
	const near = 8;
	for (let slot = 0; slot < many; slot++) {
		let before = 0;
		for (let back = 1; back <= near; back++) {
			before = Math.max(before, loud[slot - back] ?? 0);
		}
		const rise = (loud[slot] ?? 0) - before;
		if (rise > most) {
			most = rise;
			hit = slot;
		}
	}
	// The loudest 0.4 seconds say how loud it feels.
	const wide = Math.min(many, 200);
	let sum = 0;
	let best = 0;
	for (let slot = 0; slot < many; slot++) {
		sum += energy[slot] ?? 0;
		if (slot >= wide) sum -= energy[slot - wide] ?? 0;
		if (sum > best) best = sum;
	}
	const power = best / Math.max(1, wide * step);
	const wanted = 56;
	const bars = Array.from({ length: wanted }, (_, bar) => {
		let top = 0;
		const from = Math.floor((bar / wanted) * many);
		const to = Math.max(from + 1, Math.floor(((bar + 1) / wanted) * many));
		for (let slot = from; slot < to; slot++) {
			top = Math.max(top, loud[slot] ?? 0);
		}
		return peak > 0 ? Math.round((top / peak) * 100) : 0;
	});
	let last = 0;
	for (let slot = Math.max(0, many - 5); slot < many; slot++) {
		last = Math.max(last, loud[slot] ?? 0);
	}
	return {
		seconds: round(seconds),
		start: round((Math.max(0, first) * step) / rate),
		hit: round((hit * step) / rate),
		peak: round(peak),
		level: power > 0 ? round(10 * Math.log10(power), 1) : -120,
		bars,
		endsLoud: peak > 0 && last > peak * 0.12,
		clips: atLimit > rate / 400,
	};
}

/** The samples of a WAV, or null when it's something else. A browser takes the rest. */
export function readWav(
	data: Uint8Array,
): { channels: Float32Array[]; rate: number } | null {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const name = (at: number) =>
		at + 4 <= data.length
			? String.fromCharCode(...data.subarray(at, at + 4))
			: "";
	if (name(0) !== "RIFF" || name(8) !== "WAVE") return null;
	let format: {
		type: number;
		many: number;
		rate: number;
		bits: number;
	} | null = null;
	for (let at = 12; at + 8 <= data.length; ) {
		const size = view.getUint32(at + 4, true);
		const from = at + 8;
		if (name(at) === "fmt " && from + 16 <= data.length) {
			const type = view.getUint16(from, true);
			format = {
				// The longer kind says further back what it really is.
				type:
					type === 0xfffe && size >= 26
						? view.getUint16(from + 24, true)
						: type,
				many: view.getUint16(from + 2, true),
				rate: view.getUint32(from + 4, true),
				bits: view.getUint16(from + 14, true),
			};
		}
		if (name(at) === "data" && format) {
			const { type, many, rate, bits } = format;
			const isFloat = type === 3 && bits === 32;
			if (!isFloat && !(type === 1 && (bits === 16 || bits === 24)))
				return null;
			const bytes = bits / 8;
			// A recording that was streamed doesn't know its own length.
			const end = Math.min(data.length, from + size);
			const length = Math.floor((end - from) / bytes / many);
			const channels = Array.from(
				{ length: many },
				() => new Float32Array(length),
			);
			for (let index = 0; index < length; index++) {
				for (let channel = 0; channel < many; channel++) {
					const spot = from + (index * many + channel) * bytes;
					const value = isFloat
						? view.getFloat32(spot, true)
						: bits === 16
							? view.getInt16(spot, true) / 32768
							: (view.getInt16(spot + 1, true) * 256 + view.getUint8(spot)) /
								8388608;
					(channels[channel] as Float32Array)[index] = value;
				}
			}
			return { channels, rate };
		}
		at = from + size + (size % 2);
	}
	return null;
}

/** As a WAV with 16 bits. */
export function toWav(channels: ArrayLike<number>[], rate: number): Uint8Array {
	const many = channels.length;
	const length = channels[0]?.length ?? 0;
	const data = new Uint8Array(44 + length * many * 2);
	const view = new DataView(data.buffer);
	const write = (at: number, text: string) =>
		data.set(new TextEncoder().encode(text), at);
	write(0, "RIFF");
	view.setUint32(4, data.length - 8, true);
	write(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, many, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate * many * 2, true);
	view.setUint16(32, many * 2, true);
	view.setUint16(34, 16, true);
	write(36, "data");
	view.setUint32(40, length * many * 2, true);
	for (let index = 0; index < length; index++) {
		for (let channel = 0; channel < many; channel++) {
			const value = Math.max(-1, Math.min(1, channels[channel]?.[index] ?? 0));
			view.setInt16(
				44 + (index * many + channel) * 2,
				Math.round(value * 32767),
				true,
			);
		}
	}
	return data;
}

/** Roblox takes files up to 20 MB. */
export const MOST_BYTES = 20_000_000;

/** One channel instead of two is half as large, and three minutes fit then. */
export function toFit(data: Uint8Array): Uint8Array {
	if (data.length < MOST_BYTES) return data;
	const wav = readWav(data);
	if (!wav) return data;
	const { channels, rate } = wav;
	const mono = new Float32Array(channels[0]?.length ?? 0);
	for (let index = 0; index < mono.length; index++) {
		mono[index] =
			channels.reduce((sum, one) => sum + (one[index] ?? 0), 0) /
			channels.length;
	}
	return toWav([mono], rate);
}
