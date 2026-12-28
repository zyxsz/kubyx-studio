import {
	ANTIGRAVITY_IMAGES,
	CODEX_IMAGES,
	GOOGLE_IMAGES,
	type ImageModel,
	type ImageModels,
} from "@kubyx-studio/api/contract";
import { locale } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt } from "./api";

/** Small amounts keep the digits that matter: $0.0336, $0.13 and $4.20. */
export const toDollars = (usd: number) =>
	usd.toLocaleString(locale(), {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: 2,
		maximumFractionDigits: usd > 0 && usd < 0.1 ? 4 : 2,
	});

/** What the user pays, as far as anybody says it before the first picture. */
export function priceLine({ price, average }: ImageModel) {
	if (average !== null) return `${toDollars(average)} each so far`;
	if (!price) return "No price known";
	if (price.unit === "token") {
		return `${toDollars(price.usd * 1e6)} per million tokens`;
	}
	return price.unit === "image"
		? `from ${toDollars(price.usd)} each`
		: `${toDollars(price.usd)} per megapixel`;
}

/** Asked for once somebody looks. Undefined until they're here. */
export function useImageModels(about = "") {
	const [all, setAll] = React.useState<ImageModels>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: another key means other models can be used.
	React.useEffect(() => {
		let isCurrent = true;
		void attempt(api.image.models.query()).then(
			(found) => isCurrent && found && setAll(found),
		);
		return () => {
			isCurrent = false;
		};
	}, [about]);
	return all;
}

/** An id as a person says it. Without the list, "google/gemini-nano-banana-3" is "gemini nano banana 3". */
export const imageModelName = (id: string, all?: ImageModels) =>
	id === CODEX_IMAGES
		? "Codex"
		: id === ANTIGRAVITY_IMAGES
			? "Antigravity"
			: id === GOOGLE_IMAGES
				? "Nano Banana 3, from Google"
				: (all?.models.find((model) => model.id === id)?.name ??
					(id.split("/").at(-1) ?? id).replaceAll("-", " "));

export const searchImageModels = (models: ImageModel[], search: string) => {
	const words = search.trim().toLowerCase();
	return models.filter(({ id, name, maker }) =>
		`${id} ${name} ${maker}`.toLowerCase().includes(words),
	);
};
