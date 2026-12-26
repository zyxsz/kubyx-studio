import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import { AccessIcon, AlertIcon, WebIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** `unknown` when Roblox didn't say. It's treated like a public game. */
type Audience = "public" | "private" | "unknown";

const WORD = "confirm";

const audiences: Record<
	Audience,
	{ icon: IconShape; title: string; detail: string; className?: string }
> = {
	public: {
		icon: WebIcon,
		title: "This game is public",
		detail: "Everyone who plays it gets this version.",
		className: "text-warning",
	},
	private: {
		icon: AccessIcon,
		title: "This game is in private playtest",
		detail: "Only you and people you allow can play it.",
	},
	unknown: {
		icon: AlertIcon,
		title: "Roblox didn’t say who can play this game",
		detail: "It may be public, so check before you publish.",
		className: "text-warning",
	},
};

/** Asks before a place is published. For a game that anyone can play, the user has to type a word first. */
function PublishDialog({
	open,
	onOpenChange,
	name,
	audience,
	hasRojo = true,
	onPublish,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	name: string;
	/** Leave it out while it's being checked. */
	audience?: Audience;
	/** The Project's files have its scripts. */
	hasRojo?: boolean;
	onPublish: () => void;
}) {
	const [typed, setTyped] = React.useState("");
	const id = React.useId();
	// Every publish is confirmed anew.
	React.useEffect(() => {
		if (open) setTyped("");
	}, [open]);
	const look = audience && audiences[audience];
	const mustType = audience !== undefined && audience !== "private";
	const isReady =
		audience !== undefined &&
		(!mustType || typed.trim().toLowerCase() === WORD);
	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			title={`Publish ${name}?`}
			description={
				hasRojo
					? "Players get what’s in Studio right now. Before that, Rojo syncs this Project’s scripts, and nothing is published if one is different."
					: "Players get what’s in Studio right now."
			}
		>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					if (isReady) onPublish();
				}}
			>
				{/* As tall while it's checked as after, so the buttons stay where they are. */}
				<div className="inset-ring-divider flex min-h-16 items-center rounded-xl bg-black/20 px-3.5 py-2.5 inset-ring">
					{look ? (
						<div className="flex items-start gap-3" role="status">
							<Icon
								icon={look.icon}
								size={17}
								className={cn(
									"text-muted-foreground mt-0.5 shrink-0",
									look.className,
								)}
							/>
							<p className="text-pretty">
								<span className={cn("block font-medium", look.className)}>
									{look.title}
								</span>
								<span className="text-muted-foreground text-2sm">
									{look.detail}
								</span>
							</p>
						</div>
					) : (
						<LoadingLine>Checking who can play this game</LoadingLine>
					)}
				</div>
				{mustType && (
					<div className="flex flex-col gap-2">
						<label htmlFor={id} className="text-2sm">
							Type <span className="font-mono font-medium">{WORD}</span> to
							publish it
						</label>
						<Input
							id={id}
							autoFocus
							autoComplete="off"
							spellCheck={false}
							value={typed}
							onChange={(event) => setTyped(event.target.value)}
						/>
					</div>
				)}
				<p className="text-muted-foreground text-pretty">
					Studio comes to the front for a moment. Don’t click elsewhere until
					it’s done.
				</p>
				<DialogFooter>
					<Button
						type="button"
						variant="ghost"
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</Button>
					<Button type="submit" disabled={!isReady}>
						{audience === "private" ? "Publish" : "Publish to players"}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}

export { type Audience, PublishDialog };
