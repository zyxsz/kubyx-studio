import { spawn } from "node:child_process";

/** Ends a program with everything it started. Windows alone only ends the program itself. */
export function endTree(pid: number) {
	const alone = () => {
		try {
			process.kill(pid);
		} catch {
			// It's over already.
		}
	};
	spawn("taskkill", ["/pid", String(pid), "/t", "/f"], {
		windowsHide: true,
		stdio: "ignore",
	}).on("error", alone);
}
