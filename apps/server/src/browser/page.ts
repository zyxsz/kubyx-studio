import type { BrowserLink } from "./link";
import { type AxNode, outline } from "./outline";

const keys: Record<string, { code: string; number: number; text?: string }> = {
	Enter: { code: "Enter", number: 13, text: "\r" },
	Tab: { code: "Tab", number: 9 },
	Escape: { code: "Escape", number: 27 },
	Backspace: { code: "Backspace", number: 8 },
	Delete: { code: "Delete", number: 46 },
	Space: { code: "Space", number: 32, text: " " },
	ArrowUp: { code: "ArrowUp", number: 38 },
	ArrowDown: { code: "ArrowDown", number: 40 },
	ArrowLeft: { code: "ArrowLeft", number: 37 },
	ArrowRight: { code: "ArrowRight", number: 39 },
	Home: { code: "Home", number: 36 },
	End: { code: "End", number: 35 },
	PageUp: { code: "PageUp", number: 33 },
	PageDown: { code: "PageDown", number: 34 },
};
const modifiers: Record<string, number> = { Alt: 1, Ctrl: 2, Shift: 8 };

export type Step = {
	do: "click" | "type" | "press" | "choose" | "hover" | "scroll" | "wait";
	ref?: number;
	text?: string;
	pixels?: number;
	seconds?: number;
};

type Evaluated = {
	result: { value?: unknown; description?: string };
	exceptionDetails?: { text: string; exception?: { description?: string } };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page beside one Thread, driven with the browser's own remote control. */
export class ThreadPage {
	constructor(
		private readonly link: BrowserLink,
		private readonly threadId: string,
	) {}

	#send<Result>(method: string, params: Record<string, unknown> = {}) {
		return this.link.call<Result>(this.threadId, {
			do: "send",
			method,
			params,
		});
	}

	async open(url: string) {
		await this.link.call(this.threadId, { do: "open", url }, 30_000);
		await sleep(150);
		await this.settle();
	}

	async run(code: string) {
		const evaluate = (more = {}) =>
			this.#send<Evaluated>("Runtime.evaluate", {
				expression: code,
				awaitPromise: true,
				returnByValue: true,
				userGesture: true,
				timeout: 15_000,
				...more,
			});
		let answer = await evaluate();
		// Nothing ran yet. This allows it, but wouldn't wait for a promise that the code gives back.
		if (
			/^SyntaxError: await is only valid/.test(
				answer.exceptionDetails?.exception?.description ?? "",
			)
		) {
			answer = await evaluate({ replMode: true });
		}
		const { result, exceptionDetails } = answer;
		if (exceptionDetails) {
			throw new Error(
				exceptionDetails.exception?.description ?? exceptionDetails.text,
			);
		}
		return result.value;
	}

	/** Until it's loaded and stopped changing, or long enough to look anyway. */
	async settle() {
		let before = "";
		for (const from = Date.now(); Date.now() - from < 12_000; ) {
			const now = String(
				await this.run(
					"document.readyState+'|'+location.href+'|'+document.getElementsByTagName('*').length",
				).catch(() => "loading"),
			);
			if (now.startsWith("complete") && now === before) return;
			before = now;
			await sleep(200);
		}
	}

	async where() {
		const [url, title] = (await this.run("[location.href,document.title]")) as [
			string,
			string,
		];
		return { url, title };
	}

	async outline(options?: { find?: string; most?: number }) {
		const { nodes } = await this.#send<{ nodes: AxNode[] }>(
			"Accessibility.getFullAXTree",
		);
		return outline(nodes, options);
	}

	async picture() {
		const { data } = await this.#send<{ data: string }>(
			"Page.captureScreenshot",
			{ format: "jpeg", quality: 80 },
		);
		return { mediaType: "image/jpeg", data };
	}

	async #middleOf(ref: number) {
		const node = { backendNodeId: ref };
		try {
			await this.#send("DOM.scrollIntoViewIfNeeded", node);
			const { quads } = await this.#send<{ quads: number[][] }>(
				"DOM.getContentQuads",
				node,
			);
			const quad = quads.find(
				([x0 = 0, y0 = 0, , , x1 = 0, y1 = 0]) =>
					Math.abs(x1 - x0) >= 1 && Math.abs(y1 - y0) >= 1,
			);
			if (!quad) throw new Error("no size");
			const middle = (first: number) =>
				[0, 2, 4, 6].reduce((sum, at) => sum + (quad[first + at] ?? 0), 0) / 4;
			return { x: middle(0), y: middle(1) };
		} catch {
			throw new Error(
				`[${ref}] isn't on the page anymore, or can't be seen. Look again for its new number.`,
			);
		}
	}

	#mouse(type: string, at: { x: number; y: number }, more = {}) {
		return this.#send("Input.dispatchMouseEvent", { type, ...at, ...more });
	}

	async #click(ref: number) {
		const at = await this.#middleOf(ref);
		const left = { button: "left", clickCount: 1 };
		await this.#mouse("mouseMoved", at);
		await this.#mouse("mousePressed", at, left);
		await this.#mouse("mouseReleased", at, left);
	}

	async #press(wish: string) {
		const parts = wish.split("+");
		const name = parts.pop() ?? "";
		const held = parts.reduce((sum, one) => sum + (modifiers[one] ?? 0), 0);
		const known = keys[name];
		if (!known && !/^[a-z0-9]$/i.test(name)) {
			throw new Error(
				`“${wish}” isn't a key. There are ${Object.keys(keys).join(", ")}, letters and digits, with Ctrl+, Shift+ or Alt+ in front.`,
			);
		}
		const key = {
			key: name === "Space" ? " " : name,
			code:
				known?.code ??
				(/\d/.test(name) ? `Digit${name}` : `Key${name.toUpperCase()}`),
			windowsVirtualKeyCode: known?.number ?? name.toUpperCase().charCodeAt(0),
			modifiers: held,
		};
		const text = known ? known.text : held & 3 ? undefined : name;
		await this.#send("Input.dispatchKeyEvent", {
			type: text ? "keyDown" : "rawKeyDown",
			...key,
			...(text && { text }),
			// The page's own shortcuts work by themselves, but these belong to the browser.
			...(wish.toLowerCase() === "ctrl+a" && { commands: ["selectAll"] }),
		});
		await this.#send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
	}

	async #choose(ref: number, text: string) {
		const { object } = await this.#send<{ object: { objectId: string } }>(
			"DOM.resolveNode",
			{ backendNodeId: ref },
		);
		const { result } = await this.#send<Evaluated>("Runtime.callFunctionOn", {
			objectId: object.objectId,
			functionDeclaration:
				"function(wanted){if(this.tagName!=='SELECT')return 'not a list';const one=[...this.options].find(o=>o.label.trim()===wanted||o.value===wanted);if(!one)return [...this.options].map(o=>o.label.trim()).slice(0,40).join(', ');this.value=one.value;this.dispatchEvent(new Event('input',{bubbles:true}));this.dispatchEvent(new Event('change',{bubbles:true}));return ''}",
			arguments: [{ value: text }],
			returnByValue: true,
		});
		if (result.value === "not a list") {
			throw new Error(
				`[${ref}] isn't a plain list. Click it open, look, and click the entry.`,
			);
		}
		if (result.value) {
			throw new Error(`[${ref}] has no “${text}”. It has: ${result.value}`);
		}
	}

	async act({ do: what, ref, text, pixels, seconds }: Step) {
		const need = () => {
			if (ref === undefined) throw new Error(`“${what}” needs a ref.`);
			return ref;
		};
		switch (what) {
			case "click":
				return this.#click(need());
			case "hover":
				return this.#mouse("mouseMoved", await this.#middleOf(need()));
			case "type":
				// What was in the field is replaced.
				if (ref !== undefined) {
					await this.#click(ref);
					await this.#press("Ctrl+a");
				}
				if (!text) return this.#press("Backspace");
				return this.#send("Input.insertText", { text });
			case "press":
				return this.#press(text ?? "Enter");
			case "choose":
				return this.#choose(need(), text ?? "");
			case "scroll": {
				const at =
					ref === undefined
						? ((await this.run("({x:innerWidth/2,y:innerHeight/2})")) as {
								x: number;
								y: number;
							})
						: await this.#middleOf(ref);
				return this.#mouse("mouseWheel", at, {
					deltaX: 0,
					deltaY: pixels ?? 600,
				});
			}
			case "wait":
				return sleep(Math.min(20, seconds ?? 1) * 1000);
		}
	}
}
