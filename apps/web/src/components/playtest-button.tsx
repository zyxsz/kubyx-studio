import type { Place } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { openInRoblox } from "@/lib/desktop";

/** Roblox only lets players in through the start place. A file may become one, but isn't on Roblox yet. */
export const canStartHere = ({ isStart, placeId }: Place) =>
	isStart || placeId === null;

/** The user plays their own game, the way players do. */
export async function startPlaytest({ name, placeId }: Place) {
	if (placeId === null) return;
	try {
		await openInRoblox(placeId);
		notify({
			title: `Opening ${name} in Roblox`,
			description:
				"You play what’s published. F2 writes a comment while you play, and F3 comments on a part of the screen.",
		});
	} catch {
		notify({
			kind: "error",
			title: "Roblox didn’t open",
			description: "Install the Roblox player, then try again.",
		});
	}
}

export function PlaytestButton({ place }: { place: Place }) {
	if (!canStartHere(place)) return null;
	const isFile = place.placeId === null;
	return (
		<Button
			variant="secondary"
			disabled={isFile}
			title={
				isFile
					? "It’s only a file. Publish it to Roblox first"
					: "Plays what’s published, in the Roblox app"
			}
			onClick={() => void startPlaytest(place)}
		>
			Start playtest
		</Button>
	);
}
