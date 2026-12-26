import { BrowserBar } from "@kubyx-studio/ui/components/browser-bar";
import * as React from "react";
import { followElement, goTo, movePage, usePage } from "@/lib/browser";
import { isDesktop, openOutside } from "@/lib/desktop";

/** A web browser beside the Thread, such as for the Roblox docs. */
export function BrowserView({ threadId }: { threadId: string | null }) {
	const key = threadId ?? "new";
	const { url, isLoading, isUsed } = usePage(key);
	const place = React.useRef<HTMLDivElement>(null);
	const isOpen = Boolean(url);
	React.useEffect(() => {
		if (isOpen && place.current) return followElement(key, place.current);
	}, [isOpen, key]);
	return (
		<>
			<BrowserBar
				url={url}
				isLoading={isLoading}
				isUsed={isUsed}
				onGo={(to) => goTo(key, to)}
				onBack={() => movePage(key, "back")}
				onForward={() => movePage(key, "forward")}
				onReload={() => movePage(key, isLoading ? "stop" : "reload")}
				onOpenOutside={() => openOutside(url)}
			/>
			<div ref={place} className="relative mx-1.5 mb-1.5 flex min-h-0 flex-1">
				{isOpen && !isDesktop && (
					<iframe
						title="Web page"
						src={url}
						sandbox="allow-scripts allow-forms"
						className="flex-1 rounded-lg bg-white"
					/>
				)}
				{!isOpen && (
					<p className="text-2sm text-muted-foreground m-auto max-w-64 pb-12 text-center text-pretty">
						Look something up without leaving your Thread, or ask the agent to
						open a site here.
					</p>
				)}
			</div>
		</>
	);
}
