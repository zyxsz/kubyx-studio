import textFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import codeFont from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** What a page inside says. It's from an agent, so nothing in it is taken for granted. */
type Said =
	| { type: "ready" }
	| { type: "height"; height: number }
	| { type: "open"; url: string }
	| { type: "choose"; text: string }
	| { type: "show"; target: string }
	| { type: "picture"; src: string; name: string; x: number; y: number };

const TALLEST = 20_000;
/** How tall they really were, so nothing moves when one comes back. */
const heights = new Map<string, number>();
let fonts: Promise<{ family: string; data: ArrayBuffer }[]> | undefined;

/** A page can't reach the app's files, so it gets the fonts handed in. */
const loadFonts = () => {
	fonts ??= Promise.all(
		[
			["Geist Variable", textFont] as const,
			["Geist Mono Variable", codeFont] as const,
		].map(async ([family, url]) => ({
			family,
			data: await (await fetch(url)).arrayBuffer(),
		})),
	);
	return fonts;
};

function read(data: unknown): Said | null {
	const said = (data as { kubyx?: Record<string, unknown> } | null)?.kubyx;
	if (!said) return null;
	if (said.type === "ready") return { type: "ready" };
	if (said.type === "height" && typeof said.height === "number") {
		const height = Math.min(TALLEST, Math.max(24, Math.ceil(said.height)));
		return Number.isFinite(height) ? { type: "height", height } : null;
	}
	if (said.type === "open" && typeof said.url === "string") {
		return /^(https?|mailto):/.test(said.url)
			? { type: "open", url: said.url }
			: null;
	}
	if (said.type === "choose" && typeof said.text === "string") {
		return { type: "choose", text: said.text.slice(0, 2000) };
	}
	if (said.type === "show" && typeof said.target === "string") {
		return /^(model|design):[a-z0-9]/.test(said.target)
			? { type: "show", target: said.target.slice(0, 1000) }
			: null;
	}
	const { src, name, x, y } = said;
	if (said.type === "picture" && typeof src === "string") {
		if (!/^(data:image\/|https:)/.test(src)) return null;
		if (typeof x !== "number" || typeof y !== "number") return null;
		return { type: "picture", src, name: String(name).slice(0, 200), x, y };
	}
	return null;
}

/** A page of HTML that an agent made, as tall as what's in it. It's sealed off: it can't reach the app or other pages. */
function PageFrame({
	src,
	title,
	height,
	canScroll = false,
	onOpenLink,
	onChoose,
	onShow,
	onPicture,
	className,
}: {
	src: string;
	title: string;
	/** Until it says so itself. */
	height: number;
	/** It keeps the size it's given. */
	canScroll?: boolean;
	onOpenLink: (url: string) => void;
	/** The words of the option that was clicked, or nothing when it was taken back. */
	onChoose: (text: string) => void;
	/** A Design or a 3D model to open, such as "model:fox?animation=Walk". */
	onShow?: (target: string) => void;
	/** A picture was right-clicked, at this place in the window. */
	onPicture?: (picture: {
		src: string;
		name: string;
		x: number;
		y: number;
	}) => void;
	className?: string;
}) {
	const frame = React.useRef<HTMLIFrameElement>(null);
	const [tall, setTall] = React.useState(heights.get(src) ?? height);
	const swings = React.useRef<{ last: number; up: boolean; times: number[] }>({
		last: 0,
		up: true,
		times: [],
	});
	const [isReady, setIsReady] = React.useState(false);
	const hear = React.useEffectEvent((said: Said) => {
		if (said.type === "open") onOpenLink(said.url);
		else if (said.type === "choose") onChoose(said.text);
		else if (said.type === "show") onShow?.(said.target);
		else if (said.type === "picture") {
			const at = frame.current?.getBoundingClientRect();
			const { src, name, x, y } = said;
			onPicture?.({ src, name, x: x + (at?.left ?? 0), y: y + (at?.top ?? 0) });
		} else if (said.type === "height") {
			const { current: before } = swings;
			const now = performance.now();
			const isUp = said.height > before.last;
			if (isUp !== before.up) before.times.push(now);
			before.times = before.times.filter((time) => now - time < 1000);
			// It keeps changing its mind, because its height depends on its own. Then the larger one stays.
			if (before.times.length > 4 && !isUp) return;
			before.last = said.height;
			before.up = isUp;
			heights.set(src, said.height);
			setTall(said.height);
		} else {
			setIsReady(true);
			void loadFonts()
				.then((all) =>
					frame.current?.contentWindow?.postMessage({ fonts: all }, "*"),
				)
				.catch(() => {});
		}
	});
	React.useEffect(() => {
		const onMessage = ({ source, data }: MessageEvent) => {
			if (!source || source !== frame.current?.contentWindow) return;
			const said = read(data);
			if (said) hear(said);
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);
	return (
		<iframe
			ref={frame}
			data-slot="page-frame"
			title={title}
			src={src}
			sandbox="allow-scripts"
			referrerPolicy="no-referrer"
			scrolling={canScroll ? "auto" : "no"}
			style={canScroll ? undefined : { height: tall }}
			className={cn(
				"block w-full border-0 bg-transparent transition-opacity duration-200",
				!isReady && "opacity-0",
				className,
			)}
		/>
	);
}

export { PageFrame };
