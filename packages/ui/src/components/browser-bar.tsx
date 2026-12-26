import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import {
	ArrowRightIcon,
	BackIcon,
	CloseIcon,
	OpenOutsideIcon,
	RetryIcon,
	SearchIcon,
	WebIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";

/** What was typed, as an address: a full link, a site's name, this PC, or else a search. */
export function toAddress(typed: string): string | null {
	const text = typed.trim();
	if (!text) return null;
	if (/^https?:\/\/\S+$/i.test(text)) return text;
	if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(text)) {
		return `http://${text}`;
	}
	if (/^[^\s/]+\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(text)) {
		return `https://${text}`;
	}
	return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

/** The buttons and the address above a web page. */
function BrowserBar({
	url,
	isLoading,
	isUsed = false,
	onGo,
	onBack,
	onForward,
	onReload,
	onOpenOutside,
}: {
	/** Of the page that's open, or nothing. */
	url: string;
	isLoading: boolean;
	/** The agent of the Thread does something in it right now. */
	isUsed?: boolean;
	onGo: (url: string) => void;
	onBack: () => void;
	onForward: () => void;
	/** Stops it instead while it loads. */
	onReload: () => void;
	onOpenOutside: () => void;
}) {
	const [draft, setDraft] = React.useState<string>();
	const input = React.useRef<HTMLInputElement>(null);
	const isEmpty = !url;
	React.useEffect(() => {
		if (isEmpty) input.current?.focus();
	}, [isEmpty]);
	return (
		<form
			data-slot="browser-bar"
			className="relative flex shrink-0 items-center gap-0.5 p-1.5"
			onSubmit={(event) => {
				event.preventDefault();
				const address = toAddress(draft ?? url);
				if (!address) return;
				setDraft(undefined);
				input.current?.blur();
				onGo(address);
			}}
		>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Back"
				disabled={isEmpty}
				onClick={onBack}
			>
				<Icon icon={BackIcon} />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Forward"
				disabled={isEmpty}
				onClick={onForward}
			>
				<Icon icon={ArrowRightIcon} />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={isLoading ? "Stop loading" : "Reload"}
				disabled={isEmpty}
				onClick={onReload}
			>
				<Icon icon={isLoading ? CloseIcon : RetryIcon} size={14} />
			</Button>
			<label className="focus-within:inset-ring-foreground/30 mx-1 flex h-7.5 min-w-0 flex-1 items-center gap-2 rounded-full bg-[#16151a]/55 px-3 inset-ring inset-ring-white/6">
				{isUsed ? (
					<span title="The agent is using this page" className="flex shrink-0">
						<PixelIcon name="working" />
						<span className="sr-only">The agent is using this page</span>
					</span>
				) : isLoading ? (
					<Spinner className="text-muted-foreground size-3" />
				) : (
					<Icon
						icon={isEmpty ? SearchIcon : WebIcon}
						size={13}
						className="text-soft shrink-0"
					/>
				)}
				<input
					ref={input}
					aria-label="Address"
					placeholder="Search or type an address"
					spellCheck={false}
					value={draft ?? url.replace(/^https?:\/\/(www\.)?/, "")}
					onFocus={(event) => {
						setDraft(url);
						const field = event.currentTarget;
						requestAnimationFrame(() => field.select());
					}}
					onBlur={() => setDraft(undefined)}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Escape") event.currentTarget.blur();
					}}
					className="text-2sm placeholder:text-soft h-full min-w-0 flex-1 bg-transparent outline-none"
				/>
			</label>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Open in your own browser"
				disabled={isEmpty}
				onClick={onOpenOutside}
			>
				<Icon icon={OpenOutsideIcon} size={14} />
			</Button>
		</form>
	);
}

export { BrowserBar };
