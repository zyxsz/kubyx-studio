import type {
	MemoryPage as MemoryInfo,
	MemoryKind,
	MemoryLink,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	AddIcon,
	CloseIcon,
	EditIcon,
	FitIcon,
	MinimizeIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import {
	fitAll,
	LABEL,
	namesThatFit,
	placeAll,
	type Spot,
	type View,
} from "@/lib/memory-map";

/** Each kind has a shape of its own, so it's told apart without colors. */
export function KindMark({
	kind,
	className,
}: {
	kind: MemoryKind;
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"block size-2.5 shrink-0",
				{
					rule: "rounded-[2.5px] bg-[#f1eef8]",
					fact: "rounded-full bg-[#9a95a8]",
					plan: "rounded-full inset-ring-2 inset-ring-[#cfcbd8]",
				}[kind],
				className,
			)}
		/>
	);
}

/** Links change when a memory does. Until they're here, the map waits. */
export function useLinks(projectId: string, pages: MemoryInfo[]) {
	const [links, setLinks] = React.useState<MemoryLink[] | null>(null);
	const state = pages.map(({ path, updatedAt }) => path + updatedAt).join();
	// biome-ignore lint/correctness/useExhaustiveDependencies: the pages themselves are new objects each time.
	React.useEffect(() => {
		let isCurrent = true;
		api.memory.links.query({ id: projectId }).then(
			(found) => isCurrent && setLinks(found),
			() => isCurrent && setLinks([]),
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, state]);
	return links;
}

const MIN = 0.3;
const MAX = 2.6;

/** All memories at once. What's about the same things stands together, and a line says so. */
export function MemoryMap({
	pages,
	links,
	hidden,
	matches,
	chosen,
	onChoose,
}: {
	pages: MemoryInfo[];
	links: MemoryLink[];
	/** Kinds that aren't shown. */
	hidden: ReadonlySet<MemoryKind>;
	/** What the search found. The others step back. */
	matches: ReadonlySet<string> | null;
	chosen: string | null;
	onChoose: (path: string | null) => void;
}) {
	const spots = React.useMemo(() => placeAll(pages, links), [pages, links]);
	const shown = React.useMemo(
		() => spots.filter(({ page }) => !hidden.has(page.kind)),
		[spots, hidden],
	);
	const byPath = React.useMemo(
		() => new Map(shown.map((spot) => [spot.page.path, spot])),
		[shown],
	);
	const near = React.useMemo(() => {
		const found = new Map<string, Set<string>>();
		for (const { a, b } of links) {
			found.set(a, (found.get(a) ?? new Set()).add(b));
			found.set(b, (found.get(b) ?? new Set()).add(a));
		}
		return found;
	}, [links]);
	const area = React.useRef<HTMLDivElement>(null);
	const plane = React.useRef<HTMLDivElement>(null);
	const view = React.useRef<View>({ x: 0, y: 0, zoom: 1 });
	const [zoom, setZoom] = React.useState(1);
	const [pointed, setPointed] = React.useState<string | null>(null);
	const hasMoved = React.useRef(false);

	/** Moving doesn't draw anything again. Only the names care about the zoom. */
	const put = React.useCallback((next: View, isSmooth = false) => {
		view.current = next;
		const element = plane.current;
		if (!element) return;
		element.style.transition = isSmooth
			? "transform 320ms cubic-bezier(0.2, 0, 0, 1)"
			: "none";
		element.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.zoom})`;
		element.style.setProperty("--unzoom", String(1 / next.zoom));
		setZoom(Math.round(next.zoom * 12) / 12);
	}, []);
	const fit = React.useCallback(
		(isSmooth: boolean) => {
			const box = area.current;
			if (box) {
				put(fitAll(spots, box.clientWidth, box.clientHeight), isSmooth);
			}
		},
		[spots, put],
	);
	React.useLayoutEffect(() => {
		fit(false);
		const box = area.current;
		if (!box) return;
		// A new size keeps everything in view, until the user went somewhere themselves.
		const sizes = new ResizeObserver(() => {
			if (!hasMoved.current) fit(false);
		});
		sizes.observe(box);
		return () => sizes.disconnect();
	}, [fit]);

	const zoomBy = React.useCallback(
		(by: number, at?: { x: number; y: number }, isSmooth = false) => {
			const box = area.current;
			if (!box) return;
			hasMoved.current = true;
			const { x, y, zoom: before } = view.current;
			const center = at ?? { x: box.clientWidth / 2, y: box.clientHeight / 2 };
			const next = Math.min(MAX, Math.max(MIN, before * by));
			put(
				{
					// What's under the pointer stays there.
					x: center.x - ((center.x - x) / before) * next,
					y: center.y - ((center.y - y) / before) * next,
					zoom: next,
				},
				isSmooth,
			);
		},
		[put],
	);
	React.useEffect(() => {
		const box = area.current;
		if (!box) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const { left, top } = box.getBoundingClientRect();
			zoomBy(Math.exp(-event.deltaY * 0.0014), {
				x: event.clientX - left,
				y: event.clientY - top,
			});
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => box.removeEventListener("wheel", onWheel);
	}, [zoomBy]);

	// The one that's open is never behind the edge.
	React.useEffect(() => {
		const spot = chosen && byPath.get(chosen);
		const box = area.current;
		if (!spot || !box) return;
		const { x, y, zoom: now } = view.current;
		const [left, top] = [spot.x * now + x, spot.y * now + y];
		const isIn =
			left > 90 &&
			left < box.clientWidth - 90 &&
			top > 90 &&
			top < box.clientHeight - 90;
		if (isIn) return;
		put(
			{
				x: box.clientWidth / 2 - spot.x * now,
				y: box.clientHeight / 2 - spot.y * now,
				zoom: now,
			},
			true,
		);
	}, [chosen, byPath, put]);

	const center = pointed ?? chosen;
	const isLit = (path: string) =>
		center
			? path === center || Boolean(near.get(center)?.has(path))
			: !matches || matches.has(path);
	const isQuiet = center !== null || matches !== null;
	// The quiet ones have no names, which leaves room for those of the others.
	const names = namesThatFit(
		isQuiet ? shown.filter(({ page }) => isLit(page.path)) : shown,
		zoom,
		center,
	);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the memories in it are buttons, and the list shows the same.
		<div
			ref={area}
			data-slot="memory-map"
			data-tour="memory-map"
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				const from = { x: event.clientX, y: event.clientY };
				const start = view.current;
				let isMoving = false;
				const onMove = ({ clientX, clientY }: PointerEvent) => {
					const [x, y] = [clientX - from.x, clientY - from.y];
					if (!isMoving && Math.hypot(x, y) < 4) return;
					isMoving = true;
					hasMoved.current = true;
					put({ ...start, x: start.x + x, y: start.y + y });
				};
				const onUp = ({ target }: PointerEvent) => {
					window.removeEventListener("pointermove", onMove);
					window.removeEventListener("pointerup", onUp);
					const isOnOne =
						target instanceof Element && target.closest("[data-memory]");
					if (!isMoving && !isOnOne) onChoose(null);
				};
				window.addEventListener("pointermove", onMove);
				window.addEventListener("pointerup", onUp);
			}}
			className="relative min-h-0 min-w-0 flex-1 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
		>
			<div ref={plane} className="absolute top-0 left-0 origin-top-left">
				<svg
					aria-hidden="true"
					className="pointer-events-none absolute size-px overflow-visible"
				>
					{links.map(({ a, b, strength, isNamed }) => {
						const [one, other] = [byPath.get(a), byPath.get(b)];
						if (!one || !other) return null;
						const isOwn = center !== null && (a === center || b === center);
						return (
							<line
								key={`${a} ${b}`}
								x1={one.x}
								y1={one.y}
								x2={other.x}
								y2={other.y}
								vectorEffect="non-scaling-stroke"
								strokeWidth={isOwn || isNamed ? 1.5 : 1}
								className="stroke-lavender transition-[stroke-opacity] duration-150"
								strokeOpacity={
									isOwn ? 0.85 : isQuiet ? 0.09 : 0.2 + strength * 0.6
								}
							/>
						);
					})}
				</svg>
				{shown.map((spot) => (
					<Dot
						key={spot.page.path}
						spot={spot}
						isLit={isLit(spot.page.path)}
						isChosen={spot.page.path === chosen}
						hasName={names.has(spot.page.path)}
						onPoint={setPointed}
						onChoose={onChoose}
					/>
				))}
			</div>
			<div
				className="absolute right-4 bottom-4 flex flex-col rounded-xl bg-[#1c1b20] p-0.5"
				onPointerDown={(event) => event.stopPropagation()}
			>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Closer"
					onClick={() => zoomBy(1.4, undefined, true)}
				>
					<Icon icon={AddIcon} size={14} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Further away"
					onClick={() => zoomBy(1 / 1.4, undefined, true)}
				>
					<Icon icon={MinimizeIcon} size={14} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="See all of it"
					title="See all of it"
					onClick={() => {
						hasMoved.current = false;
						fit(true);
					}}
				>
					<Icon icon={FitIcon} size={14} />
				</Button>
			</div>
		</div>
	);
}

const Dot = React.memo(function Dot({
	spot: { page, x, y, links },
	isLit,
	isChosen,
	hasName,
	onPoint,
	onChoose,
}: {
	spot: Spot;
	isLit: boolean;
	isChosen: boolean;
	hasName: boolean;
	onPoint: (path: string | null) => void;
	onChoose: (path: string) => void;
}) {
	const size = Math.min(16, 8 + links * 0.8);
	return (
		<button
			type="button"
			data-memory={page.path}
			aria-label={page.title}
			aria-pressed={isChosen}
			onPointerEnter={() => onPoint(page.path)}
			onPointerLeave={() => onPoint(null)}
			onFocus={(event) =>
				event.target.matches(":focus-visible") && onPoint(page.path)
			}
			onBlur={() => onPoint(null)}
			onClick={() => onChoose(page.path)}
			style={{
				transform: `translate(${x}px, ${y}px) scale(var(--unzoom, 1)) translate(-50%, -50%)`,
			}}
			className={cn(
				"group/dot absolute top-0 left-0 grid size-7 origin-top-left cursor-pointer place-items-center rounded-full transition-opacity duration-150",
				!isLit && "opacity-20",
				(isChosen || isLit) && "z-1",
				focusRing,
			)}
		>
			<span
				style={{ width: size, height: size }}
				className={cn(
					"grid transition-transform duration-150 *:size-full group-hover/dot:scale-125",
					isChosen &&
						"outline-lavender/70 scale-125 rounded-full outline-2 outline-offset-4",
				)}
			>
				<KindMark kind={page.kind} />
			</span>
			<span
				style={{ width: LABEL.width, top: `calc(50% + ${LABEL.below}px)` }}
				className={cn(
					"pointer-events-none absolute left-1/2 line-clamp-2 -translate-x-1/2 text-center text-[11.5px] leading-4 text-balance transition-opacity duration-150 [text-shadow:0_0_4px_#151418,0_0_8px_#151418]",
					isChosen ? "text-foreground" : "text-muted-foreground",
					"group-hover/dot:text-foreground group-hover/dot:opacity-100",
					!hasName && "opacity-0",
				)}
			>
				{page.title}
			</span>
		</button>
	);
});

const joined = (words: string[]) =>
	words.length > 1
		? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
		: (words[0] ?? "");

const WIDTH = "kubyx.memory.width";
const READER = { normal: 500, min: 340 };
const widest = () => Math.max(READER.min, window.innerWidth * 0.6);

/** How wide the user made it. It's the same for every memory. */
function useReaderWidth() {
	const [width, setWidth] = React.useState(
		() => Number(localStorage.getItem(WIDTH)) || READER.normal,
	);
	const change = (next: number) => {
		const wide = Math.round(Math.min(widest(), Math.max(READER.min, next)));
		setWidth(wide);
		localStorage.setItem(WIDTH, String(wide));
	};
	return [Math.min(width, widest()), change] as const;
}

/** One memory beside the map, with the way to the ones it's linked to. */
export function MemoryReader({
	projectId,
	page,
	pages,
	links,
	kind,
	onChoose,
	onEdit,
}: {
	projectId: string;
	page: MemoryInfo;
	pages: MemoryInfo[];
	links: MemoryLink[];
	/** What its kind is called. */
	kind: string;
	onChoose: (path: string | null) => void;
	onEdit: () => void;
}) {
	const { path, title, updatedAt } = page;
	const [width, setWidth] = useReaderWidth();
	const [isDragging, setIsDragging] = React.useState(false);
	const [text, setText] = React.useState<{ path: string; text: string }>();
	const body = React.useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a memory that was changed is read again.
	React.useEffect(() => {
		let isCurrent = true;
		body.current?.scrollTo({ top: 0 });
		api.memory.read.query({ id: projectId, path }).then(
			(found) => isCurrent && setText({ path, text: found.text }),
			() => isCurrent && setText({ path, text: "It couldn’t be opened." }),
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, path, updatedAt]);
	const near = links
		.filter(({ a, b }) => a === path || b === path)
		.flatMap((link) => {
			const other = pages.find(
				(one) => one.path === (link.a === path ? link.b : link.a),
			);
			return other ? [{ ...link, other }] : [];
		});
	return (
		<aside
			aria-label={title}
			data-slot="memory-reader"
			style={{ width }}
			className="border-divider animate-in fade-in slide-in-from-right-2 relative flex shrink-0 flex-col border-l bg-[#1a191e] duration-200"
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: it can be read without resizing it. */}
			<div
				title="Drag to resize, double-click for its normal width"
				data-dragging={isDragging || undefined}
				onPointerDown={(event) => {
					event.currentTarget.setPointerCapture(event.pointerId);
					setIsDragging(true);
				}}
				onPointerMove={(event) =>
					isDragging && setWidth(window.innerWidth - event.clientX)
				}
				onPointerUp={() => setIsDragging(false)}
				onPointerCancel={() => setIsDragging(false)}
				onDoubleClick={() => setWidth(READER.normal)}
				className="after:bg-lavender/60 absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-[5px] after:w-0.5 after:opacity-0 after:transition-opacity after:duration-150 hover:after:opacity-100 data-dragging:after:opacity-100"
			/>
			<header className="flex items-center gap-2 pt-3 pr-3 pl-6">
				<KindMark kind={page.kind} className="size-2" />
				<span className="text-soft flex-1 text-xs">
					{kind} ·{" "}
					{new Date(updatedAt).toLocaleDateString(locale(), {
						day: "numeric",
						month: "short",
					})}
				</span>
				<Button variant="ghost" onClick={onEdit} className="gap-1.5">
					<Icon icon={EditIcon} size={14} />
					Edit
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Close the memory"
					onClick={() => onChoose(null)}
				>
					<Icon icon={CloseIcon} size={14} />
				</Button>
			</header>
			<div ref={body} className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
				<h2 className="pt-3 pb-4 text-lg font-medium text-pretty">{title}</h2>
				{text?.path === path ? (
					<Markdown className="rich-page text-2sm leading-relaxed select-text">
						{text.text}
					</Markdown>
				) : (
					<LoadingLine>Opening it</LoadingLine>
				)}
				{near.length > 0 && (
					<section className="pt-7">
						<h3 className="text-soft pb-1 text-xs">About the same things</h3>
						<ul className="-mx-2.5 flex flex-col">
							{near.map(({ other, words, isNamed }) => (
								<li key={other.path}>
									<button
										type="button"
										onClick={() => onChoose(other.path)}
										className={cn(
											"hover:bg-hover flex w-full cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-100",
											focusRing,
										)}
									>
										<KindMark kind={other.kind} className="mt-1.5 size-2" />
										<span className="min-w-0">
											<span className="text-2sm block text-pretty">
												{other.title}
											</span>
											<span className="text-soft block text-xs">
												{isNamed ? "One names the other" : joined(words)}
											</span>
										</span>
									</button>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>
		</aside>
	);
}
