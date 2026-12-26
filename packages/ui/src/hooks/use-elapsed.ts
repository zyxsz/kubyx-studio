import { useEffect, useState } from "react";

/** Seconds since a moment in time (in milliseconds). Ticks while `live`, every second unless `every` says otherwise. */
export function useElapsed(since: number, live = true, every = 1000) {
	const [now, setNow] = useState(() => Date.now());
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new moment starts counting right away.
	useEffect(() => {
		setNow(Date.now());
		if (!live) return;
		const timer = setInterval(() => setNow(Date.now()), every);
		return () => clearInterval(timer);
	}, [since, live, every]);
	return Math.max(0, (now - since) / 1000);
}
