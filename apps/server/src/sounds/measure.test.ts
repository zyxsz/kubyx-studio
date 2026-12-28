import { expect, test } from "bun:test";
import { measure, readWav, toFit, toWav } from "./measure";

const RATE = 48_000;
/** Silence, then a quiet rise from 0.2 s, and a hit at 0.8 s that dies away. */
const hammer = (seconds = 2) =>
	Float32Array.from({ length: seconds * RATE }, (_, index) => {
		const time = index / RATE;
		const tone = Math.sin(time * 2 * Math.PI * 300);
		if (time < 0.2) return 0;
		if (time < 0.8) return tone * 0.15 * ((time - 0.2) / 0.6);
		return tone * 0.8 * Math.exp(-(time - 0.8) * 9);
	});

test("the hit is where it gets louder at once, and not where the sound begins", () => {
	const facts = measure([hammer()], RATE);
	expect(facts.seconds).toBe(2);
	expect(facts.start).toBeGreaterThan(0.2);
	expect(facts.start).toBeLessThan(0.45);
	expect(Math.abs(facts.hit - 0.8)).toBeLessThan(0.006);
	expect(facts.bars).toHaveLength(56);
	expect(Math.max(...facts.bars)).toBe(100);
	expect(facts).toMatchObject({ endsLoud: false, clips: false });
	// The hidden browser gets it as text.
	const copy = new Function(`return ${measure.toString()}`)() as typeof measure;
	expect(copy([hammer()], RATE)).toEqual(facts);
});

test("silence and a recording that's cut off are noticed", () => {
	expect(measure([new Float32Array(RATE)], RATE)).toMatchObject({
		peak: 0,
		level: -120,
		hit: 0,
	});
	expect(measure([], RATE).seconds).toBe(0);
	const cut = hammer().slice(0, Math.round(0.83 * RATE));
	expect(measure([cut], RATE).endsLoud).toBe(true);
});

test("a WAV comes back the way it was written", () => {
	const left = hammer();
	const wav = toWav([left, left.map((one) => one / 2)], RATE);
	const read = readWav(wav);
	expect(read?.rate).toBe(RATE);
	expect(read?.channels).toHaveLength(2);
	const at = Math.round(0.81 * RATE);
	expect(read?.channels[0]?.[at]).toBeCloseTo(left[at] ?? 0, 3);
	expect(read?.channels[1]?.[at]).toBeCloseTo((left[at] ?? 0) / 2, 3);
	expect(readWav(new Uint8Array([73, 68, 51, 4, 0, 0]))).toBeNull();
	// One that's small enough stays as it is.
	expect(toFit(wav)).toBe(wav);
});

test("three minutes in stereo fit on Roblox with one channel", () => {
	const long = new Float32Array(180 * RATE).fill(0.1);
	const fit = toFit(toWav([long, long], RATE));
	expect(fit.length).toBeLessThan(20_000_000);
	expect(readWav(fit)?.channels[0]?.length).toBe(long.length);
}, 20_000);
