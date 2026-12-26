import type { Place } from "@kubyx-studio/api/contract";
import {
	type Audience,
	PublishDialog,
} from "@kubyx-studio/ui/components/publish-dialog";
import { notify } from "@kubyx-studio/ui/components/sonner";
import * as React from "react";
import { api } from "@/lib/api";
import { useStudioOf } from "./studio-button";

/** Publishing reaches players at once, so it always asks first. Put `dialog` somewhere on the page. */
export function usePublish(place: Place, onPublished?: () => void) {
	const [isAsking, setIsAsking] = React.useState(false);
	const [isPublishing, setIsPublishing] = React.useState(false);
	const [audience, setAudience] = React.useState<Audience>();
	const studio = useStudioOf(place);
	// Checked every time it's asked, because it can change on Roblox at any moment.
	const ask = () => {
		setAudience(undefined);
		setIsAsking(true);
		api.place.details.query({ id: place.id }).then(
			({ isPublic }) =>
				setAudience(
					isPublic === null ? "unknown" : isPublic ? "public" : "private",
				),
			() => setAudience("unknown"),
		);
	};
	const publish = async () => {
		setIsAsking(false);
		setIsPublishing(true);
		const id = notify({
			kind: "loading",
			title: `Publishing ${place.name}`,
			description: place.rojo
				? "First, Rojo brings this Project’s scripts into Studio."
				: undefined,
		});
		try {
			const version = await api.place.publish.mutate({ id: place.id });
			notify(
				version
					? {
							kind: "success",
							title: `${place.name} is published`,
							description: `Players get version ${version.number} now.`,
						}
					: {
							title: "Studio is publishing",
							description:
								"Without a Roblox key, only Studio can say when it’s done.",
						},
				{ id },
			);
			onPublished?.();
		} catch (error) {
			notify(
				{
					kind: "error",
					title: `${place.name} wasn’t published`,
					description: error instanceof Error ? error.message : undefined,
				},
				{ id },
			);
		}
		setIsPublishing(false);
	};
	return {
		ask,
		isPublishing,
		/** Why it can't be published right now. */
		problem: studio?.threadId
			? "An agent is working in this place"
			: studio && !studio.isManaged
				? "This place is open in your own Studio. Publish it there"
				: undefined,
		dialog: (
			<PublishDialog
				open={isAsking}
				onOpenChange={setIsAsking}
				name={place.name}
				audience={audience}
				hasRojo={place.rojo !== null}
				onPublish={() => void publish()}
			/>
		),
	};
}
