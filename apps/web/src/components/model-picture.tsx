import type { ModelSummary } from "@kubyx-studio/api/contract";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { EntityIcon, MapIcon, ObjectIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { thumbOf } from "@/lib/model-thumbs";
import { useModels } from "@/lib/models-3d";

export const kindIcons = {
	map: MapIcon,
	object: ObjectIcon,
	entity: EntityIcon,
} as const;

/** A small picture of a model, or its kind until there is one. */
export function ModelPicture({
	model,
	projectId,
}: {
	model: ModelSummary;
	projectId: string;
}) {
	const [url, setUrl] = React.useState<string>();
	const all = useModels();
	const variant =
		model.variants.find(({ id }) => id === model.chosen) ?? model.variants[0];
	const stamp = variant?.stamp;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the stamp says when it looks different.
	React.useEffect(() => {
		if (!variant || !all) return;
		let isCurrent = true;
		void thumbOf(projectId, model, variant, all).then(
			(next) => isCurrent && setUrl(next),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, all?.files, model.id, stamp]);
	return url ? (
		<img
			src={url}
			alt=""
			draggable={false}
			className="animate-in fade-in size-full object-cover duration-300"
		/>
	) : (
		<Icon
			icon={kindIcons[model.kind]}
			size={24}
			strokeWidth={2}
			className="text-faint"
		/>
	);
}
