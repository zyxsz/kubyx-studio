import { CloseDialog } from "@kubyx-studio/ui/components/close-dialog";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { installAndRestart, onRestart, stayOpen } from "@/lib/app-update";
import { useTray } from "@/lib/background";
import {
	hideWindow,
	notifyUser,
	onClosing,
	quitNow,
	showWindow,
} from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";

/** The app always ends, also when the server doesn't answer. */
const PATIENCE = 8000;

const TOLD = "told-background";

/** The first time, it isn't clear that the app is still there. */
function tellOnce() {
	if (localStorage.getItem(TOLD)) return;
	localStorage.setItem(TOLD, "yes");
	void notifyUser({
		title: "Kubyx Studio is still running",
		line: "Your agents go on. Click its icon beside the clock to open it again, or right-click it for more.",
		thread: null,
	});
}

/**
 * Closing the window leaves the app running beside the clock, unless the user doesn't want that. When it really ends, the
 * Studios it opened close too, and it asks first if something would be lost.
 */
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
	const { background, continueWork } = useOverview().settings;
	const mustAsk = studios.some(
		({ hasChanges, isUsed }) => hasChanges || isUsed,
	);

	/** The user didn't want to wait for the save anymore. */
	const gaveUp = React.useRef(false);
	/** What comes after everything is closed: nothing, or a newer version. */
	const end = React.useRef(quitNow);
	const leave = async () => {
		await Promise.race([
			api.roblox.leave.mutate({ save: false }).catch(() => {}),
			new Promise((resolve) => setTimeout(resolve, PATIENCE)),
		]);
		await end.current();
	};
	const quit = (then = quitNow) => {
		if (closing) return;
		end.current = then;
		if (mustAsk) {
			setIsAsking(true);
			void showWindow();
		} else if (studios.length > 0) void leave();
		else void then();
	};
	const close = React.useEffectEvent(() => {
		if (!background) return quit();
		void hideWindow();
		tellOnce();
	});
	React.useEffect(() => onClosing(() => close()), []);
	const restart = React.useEffectEvent(() => quit(installAndRestart));
	React.useEffect(() => onRestart(() => restart()), []);
	useTray(() => quit());

	return (
		<CloseDialog
			open={isAsking}
			onCancel={() => {
				setIsAsking(false);
				stayOpen();
			}}
			studios={studios}
			continues={continueWork}
			closing={closing}
			onClose={async (how) => {
				gaveUp.current = how === "discard";
				setClosing(how);
				if (how === "discard") await leave();
				else {
					const isSaved = await attempt(
						api.roblox.leave.mutate({ save: true }).then(
							() => true,
							(error) => {
								if (gaveUp.current) return false;
								throw error;
							},
						),
					);
					// The other button closes the app now.
					if (gaveUp.current) return;
					if (isSaved) await end.current();
					else stayOpen();
				}
				// Still here, so something couldn't be saved.
				setClosing(null);
				setIsAsking(false);
			}}
		/>
	);
}
