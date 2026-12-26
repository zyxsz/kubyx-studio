import { CFunction, dlopen, FFIType, type Pointer, ptr, read } from "bun:ffi";

// Mutes single programs, the way the volume mixer of Windows does it. Windows only offers this as COM objects, so each call goes
// through an object's own table of functions.

const { ptr: P, i32, u32 } = FFIType;

const ole = () =>
	dlopen("ole32.dll", {
		CoInitializeEx: { args: [P, u32], returns: i32 },
		CoCreateInstance: { args: [P, P, u32, P, P], returns: i32 },
	}).symbols;

/** An id as Windows keeps it: the first three parts are turned around. */
function guid(text: string) {
	const bytes = Buffer.from(text.replaceAll("-", ""), "hex");
	bytes.subarray(0, 4).reverse();
	bytes.subarray(4, 6).reverse();
	bytes.subarray(6, 8).reverse();
	return bytes;
}
const DEVICES = guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
const I_DEVICES = guid("A95664D2-9614-4F35-A746-DE8DB63617E6");
const I_SESSIONS = guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
const I_SESSION = guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D");
const I_VOLUME = guid("87CE5498-68D6-44E5-9215-6DA47EF883D8");

/** Places in the tables of functions. The first three are the same for all: ask for another side of it, keep, let go. */
const ASK = 0;
const LET_GO = 2;
const ENUMERATE_DEVICES = 3;
const COUNT = 3;
const ITEM = 4;
const ACTIVATE = 3;
const ENUMERATE_SESSIONS = 5;
const PROCESS = 14;
const SET_MUTE = 5;
const GET_MUTE = 6;

const IN_PROCESS = 1;
const ANY_CONTEXT = 23;
const PLAYS = 0;
const ACTIVE = 1;

type Args = (typeof P | typeof i32 | typeof u32)[];
type Value = Pointer | NodeJS.TypedArray | number | null;
const known = new Map<string, (...args: Value[]) => number>();

/** Calls one function of an object. Each is only made ready once, because that takes memory for good. */
function call(object: Pointer, at: number, args: Args, ...values: Value[]) {
	const address = read.ptr(read.ptr(object, 0) as Pointer, at * 8) as Pointer;
	const key = `${address}:${args.join()}`;
	let run = known.get(key);
	if (!run) {
		run = CFunction({
			args: [P, ...args],
			returns: i32,
			ptr: address,
		}) as unknown as (...args: Value[]) => number;
		known.set(key, run);
	}
	return run(
		object,
		...values.map((value) =>
			value !== null && typeof value === "object" ? ptr(value) : value,
		),
	);
}

/** Runs something with an object that a call gave back, and lets go of it afterwards. */
function withObject(
	make: (out: BigUint64Array) => number,
	use: (object: Pointer) => void,
) {
	const out = new BigUint64Array(1);
	if (make(out) < 0 || !out[0]) return;
	const object = Number(out[0]) as Pointer;
	try {
		use(object);
	} finally {
		call(object, LET_GO, []);
	}
}

function each(list: Pointer, use: (item: Pointer) => void) {
	const count = new Uint32Array(1);
	if (call(list, COUNT, [P], count) < 0) return;
	for (let index = 0; index < (count[0] ?? 0); index++) {
		withObject((out) => call(list, ITEM, [i32, P], index, out), use);
	}
}

let opened: ReturnType<typeof ole> | undefined;

/** Everything that makes or made a sound, with its process, on every speaker of this PC. */
function eachVolume(use: (pid: number, volume: Pointer) => void) {
	if (!opened) {
		opened = ole();
		// When something else in this process already did, that's fine too.
		opened.CoInitializeEx(null, 0);
	}
	const { CoCreateInstance } = opened;
	const pid = new Uint32Array(1);
	withObject(
		(out) =>
			CoCreateInstance(
				ptr(DEVICES),
				null,
				IN_PROCESS,
				ptr(I_DEVICES),
				ptr(out),
			),
		(devices) =>
			withObject(
				(out) =>
					call(devices, ENUMERATE_DEVICES, [i32, u32, P], PLAYS, ACTIVE, out),
				(list) =>
					each(list, (device) =>
						withObject(
							(out) =>
								call(
									device,
									ACTIVATE,
									[P, u32, P, P],
									I_SESSIONS,
									ANY_CONTEXT,
									null,
									out,
								),
							(manager) =>
								withObject(
									(out) => call(manager, ENUMERATE_SESSIONS, [P], out),
									(sessions) =>
										each(sessions, (one) => {
											withObject(
												(out) => call(one, ASK, [P, P], I_SESSION, out),
												(session) => {
													pid[0] = 0;
													call(session, PROCESS, [P], pid);
												},
											);
											const owner = pid[0];
											if (!owner) return;
											withObject(
												(out) => call(one, ASK, [P, P], I_VOLUME, out),
												(volume) => use(owner, volume),
											);
										}),
								),
						),
					),
			),
	);
}

const isMuted = (volume: Pointer) => {
	const on = new Int32Array(1);
	call(volume, GET_MUTE, [P], on);
	return on[0] !== 0;
};

/** What each program should be. */
const wanted = new Map<number, boolean>();
/**
 * Programs whose sound was turned on again. Only once, because after that it's up to the user. Windows remembers a mute for the
 * program and not for the process, so a Studio the user opens would start without a sound while a hidden one is muted.
 */
const turnedOn = new Set<number>();
let isPlanned = false;

/** Applies it to every sound there is right now. */
export function applyMutes() {
	isPlanned = false;
	if (wanted.size === 0) return;
	const seen = new Set<number>();
	try {
		eachVolume((pid, volume) => {
			const on = wanted.get(pid);
			if (on === undefined) return;
			if (!on && turnedOn.has(pid)) return;
			if (isMuted(volume) !== on) {
				call(volume, SET_MUTE, [i32, P], on ? 1 : 0, null);
			}
			if (!on) seen.add(pid);
		});
	} catch (error) {
		console.warn(`Studio couldn’t be muted: ${error}`);
	}
	for (const pid of seen) turnedOn.add(pid);
}

/** Turns the sound of a program off or on. It counts for sounds it only makes later too, when it's called again. */
export function mute(pid: number, on: boolean) {
	if (on) turnedOn.delete(pid);
	wanted.set(pid, on);
	if (isPlanned) return;
	isPlanned = true;
	// All of them in one go.
	setTimeout(applyMutes, 0);
}

/** Before a program ends. Otherwise Windows would remember that it was muted, for the next one. */
export function letSound(pid: number) {
	if (wanted.get(pid)) {
		mute(pid, false);
		applyMutes();
	}
	wanted.delete(pid);
	turnedOn.delete(pid);
}

/** Whether a program is muted, or `null` when it makes no sound. */
export function mutedState(pid: number): boolean | null {
	let state: boolean | null = null;
	eachVolume((owner, volume) => {
		if (owner === pid) state = isMuted(volume);
	});
	return state;
}
