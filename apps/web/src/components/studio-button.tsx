import type { Place } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { canSave, changeStudio, saveStudio, useStudios } from "@/lib/studios";

/** The Studio that has this place open. */
export function useStudioOf({ projectId, name }: Place) {
	return useStudios()?.studios.find(
		(studio) => studio.projectId === projectId && studio.name === name,
	);
}

/** Saves the place without publishing it. Only shows while the app has it open. */
export function SaveButton({ place }: { place: Place }) {
	const [isSaving, setIsSaving] = React.useState(false);
	const studio = useStudioOf(place);
	if (!studio || !canSave(studio)) return null;
	return (
		<Button
			variant="secondary"
			loading={isSaving}
			title={
				place.placeId === null
					? "Saves the file, and keeps a copy of how it was"
					: "Saves it to Roblox. Players only get it when you publish"
			}
			onClick={async () => {
				setIsSaving(true);
				await saveStudio(studio);
				setIsSaving(false);
			}}
		>
			Save
		</Button>
	);
}

/** Opens a place in Studio, or shows and hides the Studio that has it. */
export function StudioButton({ place }: { place: Place }) {
	const [isOpening, setIsOpening] = React.useState(false);
	const studio = useStudioOf(place);
	const isOpen =
		studio?.state === "ready" ||
		studio?.state === "playing" ||
		studio?.state === "asleep";
	// Only the app's own Studios can be hidden.
	const canHide = isOpen && studio.isManaged && studio.isShown;
	return (
		<Button
			variant="secondary"
			loading={isOpening}
			title={
				canHide
					? "Studio keeps running, out of your way"
					: `See ${place.name} in Roblox Studio`
			}
			onClick={async () => {
				if (canHide) {
					await changeStudio(studio.id, "hide");
					return;
				}
				setIsOpening(true);
				if (isOpen) await changeStudio(studio.id, "show");
				else await attempt(api.place.open.mutate({ id: place.id }));
				setIsOpening(false);
			}}
		>
			{canHide ? "Hide" : isOpen ? "Show" : "Open"}
		</Button>
	);
}
