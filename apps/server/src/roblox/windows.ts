import { dlopen, FFIType, type Pointer, ptr, toArrayBuffer } from "bun:ffi";

// The few things Windows can do with Studio's windows and processes that Bun has nothing for.

const { ptr: P, i32, u32 } = FFIType;

const open = () => ({
	user: dlopen("user32.dll", {
		GetTopWindow: { args: [P], returns: P },
		GetWindow: { args: [P, u32], returns: P },
		GetWindowThreadProcessId: { args: [P, P], returns: u32 },
		IsWindowVisible: { args: [P], returns: i32 },
		IsWindowEnabled: { args: [P], returns: i32 },
		IsIconic: { args: [P], returns: i32 },
		GetWindowRect: { args: [P, P], returns: i32 },
		GetForegroundWindow: { args: [], returns: P },
		BringWindowToTop: { args: [P], returns: i32 },
		AttachThreadInput: { args: [u32, u32, i32], returns: i32 },
		keybd_event: {
			args: [FFIType.u8, FFIType.u8, u32, P],
			returns: FFIType.void,
		},
		GetGUIThreadInfo: { args: [u32, P], returns: i32 },
		GetWindowTextW: { args: [P, P, i32], returns: i32 },
		ShowWindow: { args: [P, i32], returns: i32 },
		SetForegroundWindow: { args: [P], returns: i32 },
		SetWindowPos: { args: [P, P, i32, i32, i32, i32, u32], returns: i32 },
		RedrawWindow: { args: [P, P, P, u32], returns: i32 },
		SendMessageTimeoutW: {
			args: [P, u32, P, P, u32, u32, P],
			returns: P,
		},
	}).symbols,
	kernel: dlopen("kernel32.dll", {
		OpenProcess: { args: [u32, i32, u32], returns: P },
		GetCurrentThreadId: { args: [], returns: u32 },
		CloseHandle: { args: [P], returns: i32 },
		CreateToolhelp32Snapshot: { args: [u32, u32], returns: P },
		Process32FirstW: { args: [P, P], returns: i32 },
		Process32NextW: { args: [P, P], returns: i32 },
		GetProcessTimes: { args: [P, P, P, P, P], returns: i32 },
		K32GetProcessMemoryInfo: { args: [P, P, u32], returns: i32 },
		K32EmptyWorkingSet: { args: [P], returns: i32 },
		GlobalMemoryStatusEx: { args: [P], returns: i32 },
		LocalFree: { args: [P], returns: P },
		SetThreadExecutionState: { args: [u32], returns: u32 },
	}).symbols,
	nt: dlopen("ntdll.dll", {
		NtSuspendProcess: { args: [P], returns: i32 },
		NtResumeProcess: { args: [P], returns: i32 },
	}).symbols,
	version: dlopen("version.dll", {
		GetFileVersionInfoSizeW: { args: [P, P], returns: u32 },
		GetFileVersionInfoW: { args: [P, u32, u32, P], returns: i32 },
	}).symbols,
	crypt: dlopen("crypt32.dll", {
		CryptProtectData: { args: [P, P, P, P, P, u32, P], returns: i32 },
		CryptUnprotectData: { args: [P, P, P, P, P, u32, P], returns: i32 },
	}).symbols,
});

let opened: ReturnType<typeof open> | undefined;
/** Loaded the first time it's needed, so nothing else depends on Windows. */
const api = () => {
	opened ??= open();
	return opened;
};

export type WindowHandle = { handle: Pointer; title: string; visible: boolean };

const NEXT = 2;

/** Every window of a process, the hidden ones too. */
export function windowsOf(pid: number): WindowHandle[] {
	const { user } = api();
	const owner = new Uint32Array(1);
	const text = new Uint16Array(300);
	const found: WindowHandle[] = [];
	let handle = user.GetTopWindow(null) as Pointer | null;
	// Windows can come and go meanwhile, so this never trusts the list to end.
	for (let count = 0; handle && count < 5000; count++) {
		user.GetWindowThreadProcessId(handle, ptr(owner));
		if (owner[0] === pid) {
			const length = user.GetWindowTextW(handle, ptr(text), text.length);
			found.push({
				handle,
				title: String.fromCharCode(...text.subarray(0, length)),
				visible: user.IsWindowVisible(handle) !== 0,
			});
		}
		handle = user.GetWindow(handle, NEXT) as Pointer | null;
	}
	return found;
}

const HIDE = 0;
const SHOW = 5;
const SHOW_BEHIND = 8;
const RESTORE = 9;
const OWNER = 4;
const KEY_UP = 0x2;
/** A key that doesn't exist on any keyboard. */
const NO_KEY = 0xfc;
const ALT = 0x12;

export const hideWindow = ({ handle }: WindowHandle) => {
	api().user.ShowWindow(handle, HIDE);
};

const isInFront = ({ handle }: WindowHandle) =>
	api().user.GetForegroundWindow() === handle;

/**
 * Shows a window in front of everything else. Windows only lets the program the user works in do that, and otherwise just
 * blinks in the taskbar. So this joins that program's input for a moment.
 */
export function showWindow(window: WindowHandle) {
	const { user, kernel } = api();
	const { handle } = window;
	const front = user.GetForegroundWindow() as Pointer | null;
	const own = kernel.GetCurrentThreadId();
	const theirs = front ? user.GetWindowThreadProcessId(front, null) : 0;
	const isJoined =
		theirs !== 0 &&
		theirs !== own &&
		user.AttachThreadInput(own, theirs, 1) !== 0;
	try {
		user.ShowWindow(handle, user.IsIconic(handle) ? RESTORE : SHOW);
		user.keybd_event(NO_KEY, 0, 0, null);
		user.keybd_event(NO_KEY, 0, KEY_UP, null);
		user.BringWindowToTop(handle);
		user.SetForegroundWindow(handle);
	} finally {
		if (isJoined) user.AttachThreadInput(own, theirs, 0);
	}
	return isInFront(window);
}

const threadOf = ({ handle }: WindowHandle) =>
	api().user.GetWindowThreadProcessId(handle, null);

function processOf(handle: bigint | number | null) {
	if (!handle) return 0;
	const pid = new Uint32Array(1);
	api().user.GetWindowThreadProcessId(Number(handle) as Pointer, ptr(pid));
	return pid[0] ?? 0;
}

/** Whose windows a thread takes for the active one and the one that's typed into. Usually its own. */
function focusOf(thread: number) {
	const info = Buffer.alloc(72);
	info.writeUInt32LE(info.length, 0);
	if (!api().user.GetGUIThreadInfo(thread, ptr(info))) return [];
	return [info.readBigUInt64LE(8), info.readBigUInt64LE(16)]
		.map(processOf)
		.filter((pid) => pid !== 0);
}

export const isForeground = (pid: number) =>
	processOf(api().user.GetForegroundWindow() as number | null) === pid;

/**
 * Whether two programs share what's active and what's typed into. Windows allows that for a moment, such as when one comes to
 * the front. If one is frozen in that moment, the other can't be brought to the front anymore, although nothing is wrong with
 * it. The first window of each has to be its main one.
 */
export const isTangled = (one: WindowHandle, other: WindowHandle) => {
	const [a, b] = [threadOf(one), threadOf(other)];
	if (!a || !b || a === b) return false;
	const [ownA, ownB] = [one, other].map(({ handle }) => processOf(handle));
	return (
		focusOf(b).some((pid) => pid === ownA) ||
		focusOf(a).some((pid) => pid === ownB)
	);
};

/** Any program may do that for others. */
export function untangle(one: WindowHandle, other: WindowHandle) {
	const { user } = api();
	const [a, b] = [threadOf(one), threadOf(other)];
	user.AttachThreadInput(a, b, 0);
	user.AttachThreadInput(b, a, 0);
}

/** The questions a window waits for. While there is one, nothing else in that window can be clicked. */
export function questionsOf(main: WindowHandle): WindowHandle[] {
	const { user } = api();
	if (user.IsWindowEnabled(main.handle)) return [];
	const pid = new Uint32Array(1);
	user.GetWindowThreadProcessId(main.handle, ptr(pid));
	const place = new Int32Array(4);
	return windowsOf(pid[0] ?? 0).filter(({ handle }) => {
		if (user.GetWindow(handle, OWNER) !== main.handle) return false;
		user.GetWindowRect(handle, ptr(place));
		const [left = 0, , right = 0] = place;
		return right - left > 50;
	});
}

/** Shows them above their window, without taking the keyboard away from what the user does. */
export const showQuestions = (main: WindowHandle) => {
	for (const question of questionsOf(main)) {
		if (question.visible) continue;
		api().user.ShowWindow(question.handle, SHOW_BEHIND);
		redrawWindow(question);
	}
};

const NOTHING = 0;
const IF_NOT_HUNG = 0x2;
const SOON = 50;

/** Whether a window reacts right now. Windows covers one that doesn't with a white picture. */
export function isAnswering({ handle }: WindowHandle) {
	const result = new BigUint64Array(1);
	return Boolean(
		api().user.SendMessageTimeoutW(
			handle,
			NOTHING,
			null,
			null,
			IF_NOT_HUNG,
			SOON,
			ptr(result),
		),
	);
}

/** Everything of the window, its frame and what lies in it. The window does it once it gets to it. */
const REDRAW = 0x1 | 0x4 | 0x80 | 0x400;
/** Same place, same size and same order, without waiting for the window. Only its frame counts as new. */
const FRAME_ONLY = 0x1 | 0x2 | 0x4 | 0x10 | 0x20 | 0x200 | 0x4000;

/** Has a window draw itself again. One that was hidden or frozen may think that it's still on the screen. */
export function redrawWindow({ handle }: WindowHandle) {
	const { user } = api();
	user.SetWindowPos(handle, null, 0, 0, 0, 0, FRAME_ONLY);
	user.RedrawWindow(handle, null, null, REDRAW);
}

/** Presses Alt and a key, but only while this window really is in front. */
export function pressAlt(window: WindowHandle, key: string) {
	const { user } = api();
	if (!isInFront(window)) return false;
	const code = key.toUpperCase().charCodeAt(0);
	user.keybd_event(ALT, 0, 0, null);
	user.keybd_event(code, 0, 0, null);
	user.keybd_event(code, 0, KEY_UP, null);
	user.keybd_event(ALT, 0, KEY_UP, null);
	return true;
}

const ALL_ACCESS = 0x1f0fff;
const LOOK = 0x1000;

function withProcess<Result>(
	pid: number,
	access: number,
	run: (handle: Pointer) => Result,
): Result | undefined {
	const { kernel } = api();
	const handle = kernel.OpenProcess(access, 0, pid) as Pointer | null;
	if (!handle) return undefined;
	try {
		return run(handle);
	} finally {
		kernel.CloseHandle(handle);
	}
}

/** Freezes a process, and lets other programs use its memory. It continues exactly where it was. */
export const suspend = (pid: number) =>
	withProcess(pid, ALL_ACCESS, (handle) => {
		const isAsleep = api().nt.NtSuspendProcess(handle) >= 0;
		if (isAsleep) api().kernel.K32EmptyWorkingSet(handle);
		return isAsleep;
	}) ?? false;

export const resume = (pid: number) =>
	withProcess(
		pid,
		ALL_ACCESS,
		(handle) => api().nt.NtResumeProcess(handle) >= 0,
	) ?? false;

const PROCESSES = 0x2;
const ENTRY = 568;

/** The ids of every running program with this file name, or only of those that one process started itself. */
export function processesNamed(name: string, parent?: number): number[] {
	const { kernel } = api();
	const snapshot = kernel.CreateToolhelp32Snapshot(PROCESSES, 0);
	if (!snapshot) return [];
	const entry = Buffer.alloc(ENTRY);
	entry.writeUInt32LE(ENTRY, 0);
	const found: number[] = [];
	for (
		let more = kernel.Process32FirstW(snapshot, ptr(entry));
		more;
		more = kernel.Process32NextW(snapshot, ptr(entry))
	) {
		const file = entry.toString("utf16le", 44).split("\0", 1)[0];
		if (
			file?.toLowerCase() === name.toLowerCase() &&
			(parent === undefined || entry.readUInt32LE(32) === parent)
		) {
			found.push(entry.readUInt32LE(8));
		}
	}
	kernel.CloseHandle(snapshot);
	return found;
}

/** Windows counts from 1601, in steps of 100 nanoseconds. */
const toMs = (time: bigint) => Number(time / 10_000n);
const EPOCH = 11_644_473_600_000;

export type ProcessInfo = {
	startedAt: number;
	/** Processor time so far, in milliseconds. */
	busyMs: number;
	/** Memory that only it uses, in MB. The same number as in the Task Manager. */
	memory: number;
};

export const processInfo = (pid: number): ProcessInfo | undefined =>
	withProcess(pid, LOOK, (handle) => {
		const { kernel } = api();
		const [created, exited, system, user] = [1, 2, 3, 4].map(
			() => new BigUint64Array(1),
		) as [BigUint64Array, BigUint64Array, BigUint64Array, BigUint64Array];
		const memory = Buffer.alloc(96);
		memory.writeUInt32LE(96, 0);
		kernel.GetProcessTimes(
			handle,
			ptr(created),
			ptr(exited),
			ptr(system),
			ptr(user),
		);
		// Windows remembers a process that ended for as long as anyone asks about it.
		if (exited[0]) return undefined;
		// Older versions of Windows only know the first part, which counts what's shared with other programs too.
		const hasOwn = kernel.K32GetProcessMemoryInfo(handle, ptr(memory), 96);
		if (!hasOwn) {
			memory.writeUInt32LE(72, 0);
			kernel.K32GetProcessMemoryInfo(handle, ptr(memory), 72);
		}
		return {
			startedAt: toMs(created[0] ?? 0n) - EPOCH,
			busyMs: toMs((system[0] ?? 0n) + (user[0] ?? 0n)),
			memory: Math.round(
				Number(memory.readBigUInt64LE(hasOwn ? 80 : 16)) / 2 ** 20,
			),
		};
	});

/** The version a program says it has, such as "0.751.0.7511598". */
export function fileVersion(path: string): string | null {
	const { GetFileVersionInfoSizeW, GetFileVersionInfoW } = api().version;
	const name = Buffer.from(`${path}\0`, "utf16le");
	const size = GetFileVersionInfoSizeW(ptr(name), null);
	if (size === 0) return null;
	const info = Buffer.alloc(size);
	if (!GetFileVersionInfoW(ptr(name), 0, size, ptr(info))) return null;
	const text = info.toString("utf16le");
	const found = text.match(/(?:Product|File)Version\0+([\d., ]+)/)?.[1];
	return found?.replace(/[, ]+/g, ".").replace(/\.$/, "") ?? null;
}

/** Free memory, in GB. */
export function freeMemory() {
	const status = Buffer.alloc(64);
	status.writeUInt32LE(64, 0);
	api().kernel.GlobalMemoryStatusEx(ptr(status));
	return Number(status.readBigUInt64LE(16)) / 2 ** 30;
}

/** How much more memory programs can ask for, in GB. It ends before the free memory does when Windows can't make its file on the disk larger. */
export function memoryLeft() {
	const status = Buffer.alloc(64);
	status.writeUInt32LE(64, 0);
	api().kernel.GlobalMemoryStatusEx(ptr(status));
	return Number(status.readBigUInt64LE(32)) / 2 ** 30;
}

const NO_UI = 0x1;

function crypt(name: "CryptProtectData" | "CryptUnprotectData", data: Buffer) {
	const { crypt: symbols, kernel } = api();
	const input = Buffer.alloc(16);
	input.writeUInt32LE(data.length, 0);
	input.writeBigUInt64LE(BigInt(ptr(data)), 8);
	const output = Buffer.alloc(16);
	const isDone = symbols[name](
		ptr(input),
		null,
		null,
		null,
		null,
		NO_UI,
		ptr(output),
	);
	if (!isDone) return undefined;
	const length = output.readUInt32LE(0);
	const address = Number(output.readBigUInt64LE(8)) as Pointer;
	const result = Buffer.from(toArrayBuffer(address, 0, length).slice(0));
	kernel.LocalFree(address);
	return result;
}

/** Encrypted for the Windows account that's signed in. Nobody else can read it, and neither can a copy of the file. */
export const protect = (text: string) =>
	crypt("CryptProtectData", Buffer.from(text, "utf8"))?.toString("base64");

export const unprotect = (saved: string) =>
	crypt("CryptUnprotectData", Buffer.from(saved, "base64"))?.toString("utf8");

const CONTINUOUS = 0x80000000;
const SYSTEM_REQUIRED = 1;

/** Keeps the PC from falling asleep until it's turned off again, or the app closes. The screen may still turn off. */
export function keepAwake(on: boolean) {
	api().kernel.SetThreadExecutionState(
		on ? CONTINUOUS + SYSTEM_REQUIRED : CONTINUOUS,
	);
}
