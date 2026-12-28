import type {
	GoogleKey,
	ImageCosts,
	ImageModel,
	ImageModels,
	OpenRouterKey,
} from "@kubyx-studio/api/contract";
import {
	ANTIGRAVITY_IMAGES,
	CODEX_IMAGES,
	GOOGLE_IMAGES,
	GOOGLE_LIMIT,
	GOOGLE_STOPS_AT,
	isOnPlan,
} from "@kubyx-studio/api/contract";
import type { AgentProvider } from "../agents/agent";
import { protect, unprotect } from "../roblox/windows";
import type { Store } from "../store";
import { ANTIGRAVITY_CAN, type Antigravity } from "./antigravity";
import {
	checkGoogleKey,
	googleModel,
	googlePicture,
	guessCost,
	KeyProblem,
} from "./google-studio";
import {
	checkOpenRouterKey,
	type MadePicture,
	openRouterModels,
	openRouterPictures,
} from "./openrouter";

/** One call that made pictures. */
export type ImageBill = {
	at: number;
	projectId: string;
	/** The Thread the user started, also when a Delegate made them. */
	threadId: string;
	title: string;
	model: string;
	pictures: number;
	/** In dollars. Zero on a plan, and null when OpenRouter didn't say. */
	cost: number | null;
};

export type WantedPictures = {
	model: string;
	prompt: string;
	count: number;
	references: (MadePicture & { path: string })[];
	aspect?: string;
	resolution?: string;
	quality?: string;
	transparent?: boolean;
	folder: string;
	signal: AbortSignal;
};

const KEPT_BILLS = 10_000;

export const sumOf = (bills: ImageBill[]) =>
	bills.reduce((sum, { cost }) => sum + (cost ?? 0), 0);

export function toCosts(bills: ImageBill[], now = new Date()): ImageCosts {
	const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const month = new Date(now.getFullYear(), now.getMonth(), 1);
	const since = (from: Date) =>
		sumOf(bills.filter(({ at }) => at >= from.getTime()));
	const models = [...Map.groupBy(bills, ({ model }) => model)].map(
		([model, own]) => ({
			model,
			pictures: own.reduce((sum, { pictures }) => sum + pictures, 0),
			cost: sumOf(own),
		}),
	);
	return {
		today: since(day),
		month: since(month),
		all: sumOf(bills),
		pictures: models.reduce((sum, { pictures }) => sum + pictures, 0),
		models: models.sort((a, b) => b.cost - a.cost || b.pictures - a.pictures),
	};
}

/** Leaves out what a model doesn't know, and says so. OpenRouter would refuse the whole request. */
export function fitTo(
	model: Pick<
		ImageModel,
		"resolutions" | "aspects" | "qualities" | "canBeTransparent"
	>,
	{
		aspect,
		resolution,
		quality,
		transparent,
	}: Pick<WantedPictures, "aspect" | "resolution" | "quality" | "transparent">,
) {
	const notes: string[] = [];
	const fit = (name: string, wanted: string | undefined, values: string[]) => {
		if (!wanted) return undefined;
		const found = values.find(
			(value) => value.toLowerCase() === wanted.toLowerCase(),
		);
		if (!found) {
			notes.push(
				values.length > 0
					? `It has no ${name} “${wanted}”, only ${values.join(", ")}, so that was left out.`
					: `Its ${name} can't be chosen, so “${wanted}” was left out. Say it in the prompt.`,
			);
		}
		return found;
	};
	const how = {
		aspect: fit("aspect", aspect, model.aspects),
		resolution: fit("resolution", resolution, model.resolutions),
		quality: fit("quality", quality, model.qualities),
		transparent: transparent && model.canBeTransparent,
	};
	if (transparent && !model.canBeTransparent) {
		notes.push(
			"It can't make a transparent background. Ask for one plain color that isn't in the picture, and cut it out.",
		);
	}
	return { how, notes };
}

/** Why the next pictures with Google's key can't be made, or null when they can. All in dollars. */
export function overLimit(spent: number, next: number, limit: number) {
	const isUsedUp = spent >= limit * GOOGLE_STOPS_AT;
	if (!isUsedUp && spent + next <= limit) return null;
	const left = Math.max(0, limit - spent);
	return `${isUsedUp ? "The spending limit for Google's key is reached" : `This would go over the spending limit for Google's key, which has $${left.toFixed(2)} left`}: $${spent.toFixed(2)} of $${limit.toFixed(2)} are spent. The user can reset it or set another one in the settings, under Images. You can't. Tell them, and let them choose something else with image_choose, or go on without pictures.`;
}

/** What makes pictures for agents, what the user chose for that, and what it cost. */
export class Images {
	#key: { value: string; about: OpenRouterKey } | null = null;
	#googleKey: { value: string; problem: string | null } | null = null;
	/** What may be spent with it, counted from a moment on. */
	#googleSpend = { limit: GOOGLE_LIMIT, since: 0 };
	/** What the pictures that are being made right now will cost. */
	#googleSoon = 0;
	#bills: ImageBill[] = [];
	/** What the user chose, by the Thread they started. */
	#chosen: Record<string, string> = {};

	private constructor(
		private readonly store: Store,
		private readonly codex: Pick<AgentProvider, "picture">,
		private readonly changed: () => void,
		private readonly antigravity?: Pick<Antigravity, "isReady" | "picture">,
	) {}

	static async open(
		store: Store,
		codex: Pick<AgentProvider, "picture">,
		changed: () => void,
		antigravity?: Pick<Antigravity, "isReady" | "picture">,
	) {
		const images = new Images(store, codex, changed, antigravity);
		images.#bills = (await store.value<ImageBill[]>("imageBills")) ?? [];
		images.#chosen =
			(await store.value<Record<string, string>>("imageChoices")) ?? {};
		const saved = await store.value<{ secret: string; about: OpenRouterKey }>(
			"openRouterKey",
		);
		const value = saved && unprotect(saved.secret);
		if (saved && value) images.#key = { value, about: saved.about };
		const google = await store.value<{ secret: string }>("googleImageKey");
		const own = google && unprotect(google.secret);
		if (own) images.#googleKey = { value: own, problem: null };
		images.#googleSpend = {
			...images.#googleSpend,
			...(await store.value<{ limit: number; since: number }>(
				"googleImageSpend",
			)),
		};
		return images;
	}

	get key() {
		return this.#key?.about ?? null;
	}

	async setKey(value: string) {
		if (!value) {
			this.#key = null;
			await this.store.saveValue("openRouterKey", null);
			this.changed();
			return;
		}
		const about = await checkOpenRouterKey(value);
		const secret = protect(value);
		if (!secret) throw new Error("Windows couldn’t encrypt the key.");
		this.#key = { value, about };
		await this.store.saveValue("openRouterKey", { secret, about });
		this.changed();
	}

	get googleKey(): GoogleKey | null {
		if (!this.#googleKey) return null;
		const { limit } = this.#googleSpend;
		const spent = this.#googleSpent;
		return {
			problem: this.#googleKey.problem,
			spent,
			limit,
			isUsedUp: spent >= limit * GOOGLE_STOPS_AT,
		};
	}

	get #googleSpent() {
		const { since } = this.#googleSpend;
		return sumOf(
			this.#bills.filter(
				({ model, at }) => model === GOOGLE_IMAGES && at > since,
			),
		);
	}

	async #saveGoogleSpend(change: Partial<{ limit: number; since: number }>) {
		this.#googleSpend = { ...this.#googleSpend, ...change };
		await this.store.saveValue("googleImageSpend", this.#googleSpend);
		this.changed();
	}

	setGoogleLimit(limit: number) {
		return this.#saveGoogleSpend({ limit });
	}

	/** Counts from zero again. What was paid stays in the costs. */
	resetGoogleSpend() {
		return this.#saveGoogleSpend({ since: Date.now() });
	}

	async setGoogleKey(value: string) {
		if (!value) {
			this.#googleKey = null;
			await this.store.saveValue("googleImageKey", null);
			this.changed();
			return;
		}
		await checkGoogleKey(value);
		const secret = protect(value);
		if (!secret) throw new Error("Windows couldn’t encrypt the key.");
		this.#googleKey = { value, problem: null };
		await this.store.saveValue("googleImageKey", { secret });
		this.changed();
	}

	/** What may still be spent changes with every picture, also with those from elsewhere. */
	async refreshKey() {
		const key = this.#key;
		if (!key) return null;
		const about = await checkOpenRouterKey(key.value).catch((error: Error) => ({
			...key.about,
			problem: error.message,
		}));
		if (this.#key !== key) return this.key;
		this.#key = { ...key, about };
		if (JSON.stringify(about) !== JSON.stringify(key.about)) this.changed();
		return about;
	}

	async models(hasCodex: boolean): Promise<ImageModels> {
		const [models, hasAntigravity] = await Promise.all([
			openRouterModels().catch(() => []),
			this.antigravity?.isReady() ?? false,
		]);
		const costs = new Map(
			toCosts(this.#bills.filter(({ cost }) => cost !== null)).models.map(
				(one) => [one.model, one],
			),
		);
		const withAverage = (model: ImageModel) => {
			const own = costs.get(model.id);
			return {
				...model,
				average: own?.pictures ? own.cost / own.pictures : null,
			};
		};
		return {
			hasCodex: hasCodex && this.codex.picture !== undefined,
			hasAntigravity,
			hasGoogleKey: this.#googleKey !== null,
			google: withAverage(googleModel),
			hasKey: this.#key !== null,
			models: models.map(withAverage),
		};
	}

	chosen(threadId: string): string | undefined {
		return this.#chosen[threadId];
	}

	async choose(threadId: string, model: string) {
		this.#chosen = { ...this.#chosen, [threadId]: model };
		await this.store.saveValue("imageChoices", this.#chosen);
	}

	async forget(threadId: string) {
		if (!(threadId in this.#chosen)) return;
		const { [threadId]: _, ...rest } = this.#chosen;
		this.#chosen = rest;
		await this.store.saveValue("imageChoices", rest);
	}

	bills(fits: (bill: ImageBill) => boolean = () => true) {
		return this.#bills.filter(fits);
	}

	async #bill(bill: ImageBill) {
		this.#bills = [...this.#bills, bill].slice(-KEPT_BILLS);
		await this.store.saveValue("imageBills", this.#bills);
	}

	/** Makes them, and writes down what they cost. What worked counts, also when others didn't. */
	async make(
		wanted: WantedPictures,
		about: Pick<ImageBill, "projectId" | "threadId" | "title">,
	) {
		const { model, count } = wanted;
		const { parts, notes } =
			model === CODEX_IMAGES
				? this.#withCodex(wanted)
				: model === ANTIGRAVITY_IMAGES
					? this.#withAntigravity(wanted)
					: model === GOOGLE_IMAGES
						? this.#withGoogle(wanted)
						: await this.#withOpenRouter(wanted);
		const results = await Promise.allSettled(parts);
		const done = results.flatMap((one) =>
			one.status === "fulfilled" ? [one.value] : [],
		);
		const problems = results.flatMap((one) =>
			one.status === "rejected" ? [String(one.reason?.message)] : [],
		);
		const pictures = done.flatMap(({ pictures }) => pictures);
		const cost = done.some(({ cost }) => cost === null)
			? null
			: done.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
		if (done.length > 0) {
			await this.#bill({
				at: Date.now(),
				...about,
				model,
				pictures: pictures.length,
				cost,
			});
			if (model === GOOGLE_IMAGES) this.changed();
			else if (!isOnPlan(model)) void this.refreshKey();
		}
		if (pictures.length === 0) {
			throw new Error(problems[0] ?? "No picture came back. Try other words.");
		}
		if (pictures.length < count) {
			notes.push(
				`Only ${pictures.length} of ${count} worked.${problems[0] ? ` ${problems[0]}` : ""}`,
			);
		}
		return { pictures, cost, notes };
	}

	#withCodex({
		prompt,
		count,
		references,
		aspect,
		resolution,
		quality,
		transparent,
		folder,
		signal,
	}: WantedPictures) {
		const { picture } = this.codex;
		if (!picture) throw new Error("Codex can't make pictures here.");
		// Its tool only takes words.
		const wishes = [
			aspect && `Aspect ratio: ${aspect}.`,
			resolution && `Resolution: ${resolution}.`,
			quality && `Quality: ${quality}.`,
			transparent && "The background is transparent.",
		].filter(Boolean);
		return {
			notes: [] as string[],
			parts: Array.from({ length: count }, async () => ({
				pictures: [
					await picture.call(this.codex, {
						folder,
						prompt: [prompt, ...wishes].join("\n"),
						references: references.map(({ path }) => path),
						signal,
					}),
				],
				cost: 0 as number | null,
			})),
		};
	}

	#withAntigravity(wanted: WantedPictures) {
		const { antigravity } = this;
		if (!antigravity) throw new Error("Antigravity can't make pictures here.");
		const { prompt, count, references, signal } = wanted;
		const { maxReferences } = ANTIGRAVITY_CAN;
		if (references.length > maxReferences) {
			throw new Error(
				`Antigravity takes at most ${maxReferences} reference pictures.`,
			);
		}
		const { resolution, ...rest } = wanted;
		const { how, notes } = fitTo(ANTIGRAVITY_CAN, rest);
		if (resolution && resolution.toUpperCase() !== "1K") {
			notes.push(
				`It always makes about 1K, so “${resolution}” was left out. Other sizes need a model on OpenRouter.`,
			);
		}
		return {
			notes,
			parts: Array.from({ length: count }, async () => ({
				pictures: [
					await antigravity.picture({
						prompt: how.aspect
							? `${prompt}\nAspect ratio: ${how.aspect}.`
							: prompt,
						references: references.map(({ path }) => path),
						signal,
					}),
				],
				cost: 0 as number | null,
			})),
		};
	}

	#withGoogle(wanted: WantedPictures) {
		const key = this.#googleKey;
		if (!key) {
			throw new Error(
				"There's no key from Google AI Studio. The user can put one into the settings, under Images, or choose something else with image_choose.",
			);
		}
		const { prompt, count, references, signal } = wanted;
		if (references.length > googleModel.maxReferences) {
			throw new Error(
				`Nano Banana 3 takes at most ${googleModel.maxReferences} reference pictures.`,
			);
		}
		const { how, notes } = fitTo(googleModel, wanted);
		const each = guessCost(how.resolution);
		const problem = overLimit(
			this.#googleSpent + this.#googleSoon,
			each * count,
			this.#googleSpend.limit,
		);
		if (problem) throw new Error(problem);
		const tell = (problem: string | null) => {
			if (key.problem === problem) return;
			key.problem = problem;
			this.changed();
		};
		return {
			notes,
			parts: Array.from({ length: count }, async () => {
				this.#googleSoon += each;
				try {
					const made = await googlePicture(key.value, {
						prompt,
						references,
						signal,
						...how,
					});
					tell(null);
					return made;
				} catch (error) {
					if (error instanceof KeyProblem) tell(error.message);
					throw error;
				} finally {
					this.#googleSoon -= each;
				}
			}),
		};
	}

	async #withOpenRouter(wanted: WantedPictures) {
		const key = this.#key?.value;
		if (!key) {
			throw new Error(
				"There's no OpenRouter key. The user can put one into the settings, under Images, or choose something else with image_choose.",
			);
		}
		const model = (await openRouterModels()).find(
			({ id }) => id === wanted.model,
		);
		if (!model) {
			throw new Error(
				`OpenRouter has no model “${wanted.model}” for pictures. Look at image_models.`,
			);
		}
		const { references, count } = wanted;
		if (references.length > model.maxReferences) {
			throw new Error(
				`${model.name} takes ${model.maxReferences === 0 ? "no reference pictures" : `at most ${model.maxReferences} reference pictures`}.`,
			);
		}
		const { how, notes } = fitTo(model, wanted);
		const sizes: number[] = [];
		for (let left = count; left > 0; left -= model.maxImages) {
			sizes.push(Math.min(left, model.maxImages));
		}
		return {
			notes,
			parts: sizes.map((size) =>
				openRouterPictures(key, { ...wanted, ...how, count: size }),
			),
		};
	}
}
