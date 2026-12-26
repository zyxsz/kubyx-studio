import * as React from "react";

// While the window is closed and the app only goes on beside the clock, nobody sees what moves. So nothing does.

let asleep = false;
const listeners = new Set<() => void>();

export const isAsleep = () => asleep;

export function setAsleep(next: boolean) {
	if (asleep === next) return;
	asleep = next;
	for (const tell of [...listeners]) tell();
}

export function onSleep(run: () => void) {
	listeners.add(run);
	return () => void listeners.delete(run);
}

export const useAsleep = () => React.useSyncExternalStore(onSleep, isAsleep);
