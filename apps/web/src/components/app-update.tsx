import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import { tt } from "@kubyx-studio/ui/lib/language";
import { isActive } from "@/lib/alerts";
import {
	loadNewVersion,
	restartToUpdate,
	showUpdate,
	useAppUpdate,
	useUpdateLooks,
} from "@/lib/app-update";
import { useOverview, useThreads } from "@/lib/overview";

/** What's new in a newer version of the app, and the button that installs it. Never while an agent works. */
export function AppUpdate() {
	// The welcome covers everything, and nobody wants an update before they know the app.
	useUpdateLooks(useOverview().settings.isWelcomed);
	const { found, step, loaded, problem, isShown } = useAppUpdate();
	const isBusy = useThreads().some(({ status }) => isActive(status));
	if (!found) return null;
	const isRunning = step === "loading" || step === "installing";
	return (
		<Dialog
			open={isShown}
			onOpenChange={showUpdate}
			title={tt("What’s new in {0}", [found.version])}
			initialFocus={false}
			className="w-130"
		>
			<div className="max-h-90 min-h-0 overflow-y-auto">
				<Markdown>{found.notes || "Smaller fixes and improvements."}</Markdown>
			</div>
			{step === "loading" && (
				<div className="flex items-center gap-3">
					<PixelMeter
						value={loaded}
						label="Loaded so far"
						// Not amber near the end, as for a plan that’s used up.
						className="text-lavender"
					/>
					<span className="text-muted-foreground min-w-9 text-right text-xs tabular-nums">
						{Math.round(loaded * 100)}%
					</span>
				</div>
			)}
			<p
				role={problem ? "alert" : "status"}
				className="text-muted-foreground text-2sm text-pretty"
			>
				{problem
					? `It didn’t work: ${problem}`
					: step === "installing"
						? "Closing everything. The new version opens by itself."
						: isBusy
							? "Agents are still at work. You can load it now, and restart when they’re done."
							: "The app closes for about a minute, and opens again by itself. Your games, Threads and settings stay as they are."}
			</p>
			<DialogFooter>
				<Button variant="ghost" onClick={() => showUpdate(false)}>
					{isRunning ? "Hide" : "Later"}
				</Button>
				{step === "loaded" || step === "installing" ? (
					<Button
						disabled={isBusy || step === "installing"}
						onClick={restartToUpdate}
					>
						Restart and update
					</Button>
				) : (
					<Button
						disabled={step === "loading"}
						onClick={() => void loadNewVersion()}
					>
						{step === "loading" ? "Loading…" : "Load the update"}
					</Button>
				)}
			</DialogFooter>
		</Dialog>
	);
}
