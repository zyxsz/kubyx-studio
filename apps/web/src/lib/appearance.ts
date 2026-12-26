import { defaultSettings, type Settings } from "@kubyx-studio/api/contract";
import { applyAppearance } from "@kubyx-studio/ui/lib/fonts";

type Look = Pick<Settings, "font" | "codeFont" | "textSize" | "threadWidth">;
const KEY = "look";

export function changeLook({ font, codeFont, textSize, threadWidth }: Look) {
	const look = { font, codeFont, textSize, threadWidth };
	applyAppearance(look);
	localStorage.setItem(KEY, JSON.stringify(look));
}

/** Uses last time's look until the settings are here, so nothing changes size while the app opens. */
export function restoreLook() {
	try {
		const look = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		applyAppearance({ ...defaultSettings, ...look });
	} catch {
		applyAppearance(defaultSettings);
	}
}
