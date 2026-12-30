import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import * as React from "react";

type OpenStudio = {
	id: string;
	name: string;
	/** It may have changes that aren't saved. */
	hasChanges: boolean;
	/** An agent is working in it, and has to pause. */
	isUsed: boolean;
};

const about = ({ hasChanges, isUsed }: OpenStudio) =>
	hasChanges
		? `May have unsaved changes${isUsed ? ", used by an agent" : ""}`
		: isUsed
			? "Used by an agent"
			: "Nothing to save";

/** Roblox takes about 50 seconds for a large place. */
const SLOW = 90_000;

/** Otherwise nobody could tell a slow save from one that hangs. */
function Saving() {
	const [isSlow, setIsSlow] = React.useState(false);
	React.useEffect(() => {
		const timer = setTimeout(() => setIsSlow(true), SLOW);
		return () => clearTimeout(timer);
	}, []);
	return (
		<p role="status" className="text-muted-foreground text-xs">
			{isSlow
				? "Roblox still hasn’t confirmed the save. You can wait, or close without saving."
				: "Saving to Roblox. A large place takes about a minute."}
		</p>
	);
}

/** Asks what to do with open Studios before the app closes. */
function CloseDialog({
	open,
	onCancel,
	studios,
	continues = true,
	closing = null,
	onClose,
}: {
	open: boolean;
	onCancel: () => void;
	studios: OpenStudio[];
	/** Agents go on when the app opens again. */
	continues?: boolean;
	/** What it's doing right now. */
	closing?: "save" | "discard" | null;
	onClose: (how: "save" | "discard") => void;
}) {
	const unsaved = studios.filter(({ hasChanges }) => hasChanges).length;
	const isUsed = studios.some((studio) => studio.isUsed);
	return (
		<Dialog
			open={open}
			// While it saves, there's no way back, only out.
			onOpenChange={(isOpen) => !isOpen && !closing && onCancel()}
			title={unsaved > 0 ? "Save before closing?" : "Close while agents work?"}
			description={`Closing the app also closes the Studios it opened.${
				isUsed
					? continues
						? " Agents working in them go on when you open it again."
						: " Agents working in them stop."
					: ""
			}`}
		>
			<ul className="inset-ring-divider divide-divider flex max-h-60 flex-col divide-y overflow-y-auto rounded-xl bg-black/20 inset-ring">
				{studios.map((studio) => (
					<li
						key={studio.id}
						className="flex min-h-10 items-center gap-4 px-3.5 py-2"
					>
						<span className="min-w-0 flex-1 truncate">{studio.name}</span>
						<span className="text-muted-foreground shrink-0 text-xs">
							{about(studio)}
						</span>
					</li>
				))}
			</ul>
			{closing === "save" && <Saving />}
			<DialogFooter>
				<Button variant="ghost" disabled={closing !== null} onClick={onCancel}>
					Cancel
				</Button>
				<Button
					variant="destructive"
					loading={closing === "discard"}
					disabled={closing === "discard"}
					onClick={() => onClose("discard")}
				>
					{unsaved > 0 ? "Close without saving" : "Close"}
				</Button>
				{unsaved > 0 && (
					<Button
						loading={closing === "save"}
						disabled={closing !== null}
						onClick={() => onClose("save")}
					>
						{unsaved === 1 ? "Save and close" : "Save all and close"}
					</Button>
				)}
			</DialogFooter>
		</Dialog>
	);
}

export { CloseDialog };
