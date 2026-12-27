import type { ModelKind } from "@kubyx-studio/api/contract";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { EntityIcon, MapIcon, ObjectIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api } from "@/lib/api";
import { modelUrls } from "@/lib/models-3d";

export const kindIcons = {
	map: MapIcon,
	object: ObjectIcon,
	entity: EntityIcon,
} as const;

/**
 * A small picture of a model, or its kind until there is one. The server draws it, and only once somebody gets near it in
 * the list. Drawing here would stop the whole window for as long as a model takes to load.
 */
export const ModelPicture = React.memo(function ModelPicture({
	projectId,
	files,
	id,
	kind,
	thumb,
	canBeDrawn,
}: {
	projectId: string;
	files: string;
	id: string;
	kind: ModelKind;
	thumb: string | null;
	/** It has a variant to draw. */
	canBeDrawn: boolean;
}) {
	const place = React.useRef<HTMLSpanElement>(null);
	const isMissing = !thumb && canBeDrawn;
	React.useEffect(() => {
		if (!isMissing || !place.current) return;
		const watch = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				watch.disconnect();
				void api.model.thumb
					.mutate({ id: projectId, model: id })
					.catch(() => {});
			},
			{ rootMargin: "200px" },
		);
		watch.observe(place.current);
		return () => watch.disconnect();
	}, [isMissing, projectId, id]);
	return thumb ? (
		<img
			src={modelUrls(files, id).thumb(thumb)}
			alt=""
			loading="lazy"
			decoding="async"
			draggable={false}
			className="animate-in fade-in size-full object-cover duration-300"
		/>
	) : (
		<span ref={place} className="grid size-full place-items-center">
			<Icon
				icon={kindIcons[kind]}
				size={24}
				strokeWidth={2}
				className="text-faint"
			/>
		</span>
	);
});
