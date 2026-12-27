import ask from "@/assets/ask.wav";
import done from "@/assets/done.wav";

const urls = { ask, done };
/** Several Threads that end or ask together are one sound. */
const QUIET = 1500;
const last = { ask: 0, done: 0 };

/** Says that a Thread is over, or that an agent waits for the user, for whoever isn't looking. */
export function playSound(name: keyof typeof urls) {
	if (Date.now() - last[name] < QUIET) return;
	last[name] = Date.now();
	const sound = new Audio(urls[name]);
	sound.volume = 0.8;
	// Without anything to play it on, there's nothing to say about it.
	void sound.play().catch(() => {});
}
