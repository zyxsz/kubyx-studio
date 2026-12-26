import { Icon } from "@kubyx-studio/ui/components/icon";
import { CodeIcon, WebIcon } from "@kubyx-studio/ui/lib/icons";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

/** Long enough that moving the pointer across a text doesn't flash links. */
const DELAY = 120;

/** The site a link really goes to, and the rest. A name before an "@" isn't the site, however much it looks like one. */
export function splitLink(link: string): { site: string; rest: string } {
	if (!/^https?:/.test(link) || !URL.canParse(link)) {
		return { site: "", rest: link };
	}
	const { host, pathname, search, hash } = new URL(link);
	const rest = `${pathname}${search}${hash}`;
	return { site: host.replace(/^www\./, ""), rest: rest === "/" ? "" : rest };
}

/**
 * Shows where a link really goes, at the bottom left, while the pointer or the keyboard is on it.
 * It works for every link in Markdown. Put it once in the app.
 */
function LinkPreview() {
	const [link, setLink] = React.useState<string>();
	React.useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let isShown = false;
		const show = (next: string | undefined) => {
			clearTimeout(timer);
			timer = setTimeout(
				() => {
					isShown = next !== undefined;
					setLink(next);
				},
				next && !isShown ? DELAY : 0,
			);
		};
		const onEnter = (event: Event) => {
			const target = event.target instanceof Element ? event.target : null;
			show(target?.closest<HTMLElement>("[data-link]")?.dataset.link);
		};
		const onLeave = () => show(undefined);
		document.addEventListener("pointerover", onEnter);
		document.addEventListener("focusin", onEnter);
		document.documentElement.addEventListener("pointerleave", onLeave);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("pointerover", onEnter);
			document.removeEventListener("focusin", onEnter);
			document.documentElement.removeEventListener("pointerleave", onLeave);
		};
	}, []);
	const { site, rest } = splitLink(link ?? "");
	return (
		<AnimatePresence>
			{link && (
				<motion.div
					data-slot="link-preview"
					aria-hidden="true"
					initial={{ opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: 6 }}
					transition={{ ...swift, duration: 0.14 }}
					className="bg-popover text-muted-foreground shadow-float inset-ring-border text-2sm pointer-events-none fixed bottom-2.5 left-2.5 z-60 flex max-w-[min(560px,calc(100vw-20px))] items-start gap-2 rounded-[10px] px-2.5 py-1.5 inset-ring"
				>
					<Icon
						icon={site ? WebIcon : CodeIcon}
						size={14}
						className="mt-0.5 shrink-0"
					/>
					<span className="line-clamp-3 break-all">
						{site && <span className="text-foreground">{site}</span>}
						{rest}
					</span>
				</motion.div>
			)}
		</AnimatePresence>
	);
}

export { LinkPreview };
