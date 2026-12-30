import { expect, test } from "bun:test";
import { playtest } from "./playtest";
import type { OpenStudio } from "./studios";

test("a test save is chosen and given back, also when the steps of the way in are left out", async () => {
	const ran: string[] = [];
	const studio = {
		isPlaying: false,
		name: "Game",
		known: new Set<string>(),
		async play(isOn: boolean) {
			ran.push(isOn ? "play" : "stop");
			this.isPlaying = isOn;
		},
		async call(_name: string, { code = "" }: { code?: string }) {
			if (/^(choose|give back)$/.test(code)) ran.push(code);
			if (code.includes("press start")) ran.push("way in");
			return { text: "", failed: false, pictures: [] };
		},
	};
	const { isOk } = await playtest(studio as unknown as OpenStudio, {
		steps: [],
		keepPlaying: false,
		wayIn: {
			before: "choose",
			after: "give back",
			steps: [{ do: "run", code: "press start" }],
			inside: "true",
			about: "",
			usual: null,
		},
		skipsWay: true,
		isStopped: () => false,
	});
	expect(isOk).toBe(true);
	expect(ran).toEqual(["choose", "play", "stop", "give back"]);
});
