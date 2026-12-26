import { CloseDialog } from "@kubyx-studio/ui/components/close-dialog";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { closeNow, onClosing } from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";

/** The window always closes in the end, also when the server doesn't answer. */
const PATIENCE = 8000;

/** Closes the Studios the app opened together with the app, and asks first if something would be lost. */
export function Closing() {
	const [isAsking, setIsAsking] = React.useState(false);
	const [closing, setClosing] = React.useState<"save" | "discard" | null>(null);
	const studios = (useStudios()?.studios ?? [])
		.filter(({ isManaged, state }) => isManaged && state !== "crashed")
		.map(({ id, name, isUnsaved, wasShown, isShown, threadId }) => ({
			id,
			name,
			// Only the user knows what they did in one that was on the screen.
			hasChanges: isUnsaved || wasShown || isShown,
			isUsed: threadId !== null,
		}));
	const mustAsk = studios.some(
		({ hasChanges, isUsed }) => hasChanges || isUsed,
	);

	const leave = async () => {
		await Promise.race([
			api.roblox.leave.mutate({ save: false }).catch(() => {}),
			new Promise((resolve) => setTimeout(resolve, PATIENCE)),
		]);
		await closeNow();
	};
	const begin = () => {
		if (closing) return;
		if (mustAsk) setIsAsking(true);
		else if (studios.length > 0) void leave();
		else void closeNow();
	};
	const latest = React.useRef(begin);
	latest.current = begin;
	React.useEffect(() => onClosing(() => latest.current()), []);

	return (
		<CloseDialog
			open={isAsking}
			onCancel={() => setIsAsking(false)}
			studios={studios}
			continues={useOverview().settings.continueWork}
			closing={closing}
			onClose={async (how) => {
				setClosing(how);
				if (how === "discard") await leave();
				else {
					const isSaved = await attempt(
						api.roblox.leave.mutate({ save: true }).then(() => true),
					);
					if (isSaved) await closeNow();
				}
				// Still here, so something couldn't be saved.
				setClosing(null);
				setIsAsking(false);
			}}
		/>
	);
}
