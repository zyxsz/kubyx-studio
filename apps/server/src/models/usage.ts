import { dlopen, FFIType, ptr } from "bun:ffi";
import { cpus } from "node:os";
import type { BlenderUsage } from "@kubyx-studio/api/contract";
import { processesNamed, processInfo } from "../roblox/windows";

// What the app's own runs of Blender take from this PC right now. The user's own Blender, and those of agents outside of the
// app, are none of its business.

const { ptr: P, u32, i32 } = FFIType;
const DOUBLE = 0x200;
const MORE_DATA = 0x800007d2 | 0;
/** A name, a status, and the number. */
const ITEM = 24;

const wide = (text: string) => Buffer.from(`${text}\0`, "utf16le");

/** How busy each program keeps the graphics card, from Windows' own counters. */
class GraphicsCounter {
	readonly #pdh = dlopen("pdh.dll", {
		PdhOpenQueryW: { args: [P, P, P], returns: i32 },
		PdhAddEnglishCounterW: { args: [P, P, P, P], returns: i32 },
		PdhCollectQueryData: { args: [P], returns: i32 },
		PdhGetFormattedCounterArrayW: { args: [P, u32, P, P, P], returns: i32 },
	}).symbols;
	readonly #query = new BigUint64Array(1);
	readonly #counter = new BigUint64Array(1);

	constructor() {
		this.#pdh.PdhOpenQueryW(null, null, ptr(this.#query));
		const path = wide("\\GPU Engine(*)\\Utilization Percentage");
		const failed = this.#pdh.PdhAddEnglishCounterW(
			Number(this.#query[0]) as never,
			ptr(path),
			null,
			ptr(this.#counter),
		);
		if (failed) throw new Error("Windows doesn't count the graphics card.");
		this.#pdh.PdhCollectQueryData(Number(this.#query[0]) as never);
	}

	/** From 0 to 1, since the last time this was asked. */
	read(pids: number[]) {
		this.#pdh.PdhCollectQueryData(Number(this.#query[0]) as never);
		const size = new Uint32Array(1);
		const count = new Uint32Array(1);
		const ask = (into: Buffer | null) =>
			this.#pdh.PdhGetFormattedCounterArrayW(
				Number(this.#counter[0]) as never,
				DOUBLE,
				ptr(size),
				ptr(count),
				into ? ptr(into) : null,
			);
		if (ask(null) !== MORE_DATA || !size[0]) return 0;
		const items = Buffer.alloc(size[0]);
		if (ask(items) !== 0) return 0;
		const start = Number(ptr(items));
		const wanted = new Set(pids.map((pid) => `pid_${pid}_`));
		let sum = 0;
		for (let index = 0; index < (count[0] ?? 0); index++) {
			const at = index * ITEM;
			const from = Number(items.readBigUInt64LE(at)) - start;
			// "pid_1234_luid_0x…_engtype_3D"
			const name = items.toString("utf16le", from, from + 32);
			const pid = name.match(/^pid_\d+_/)?.[0];
			if (pid && wanted.has(pid)) sum += items.readDoubleLE(at + 16);
		}
		return Math.min(1, sum / 100);
	}
}

let graphics: GraphicsCounter | null | undefined;
let before: { at: number; busy: Map<number, number> } = {
	at: 0,
	busy: new Map(),
};

/** Null when the app runs no Blender. */
export function blenderUsage(): BlenderUsage | null {
	if (process.platform !== "win32") return null;
	const pids = processesNamed("blender.exe", process.pid);
	if (pids.length === 0) {
		before = { at: 0, busy: new Map() };
		return null;
	}
	const now = Date.now();
	const busy = new Map<number, number>();
	let memory = 0;
	let spent = 0;
	for (const pid of pids) {
		const info = processInfo(pid);
		if (!info) continue;
		busy.set(pid, info.busyMs);
		memory += info.memory;
		spent += Math.max(0, info.busyMs - (before.busy.get(pid) ?? info.busyMs));
	}
	const passed = now - before.at;
	const cpu =
		before.at && passed > 0 ? spent / passed / Math.max(1, cpus().length) : 0;
	before = { at: now, busy };
	if (graphics === undefined) {
		try {
			graphics = new GraphicsCounter();
		} catch {
			graphics = null;
		}
	}
	return {
		programs: busy.size,
		cpu: Math.min(1, cpu),
		memory,
		gpu: graphics?.read(pids) ?? null,
	};
}
