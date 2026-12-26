import type { TourName } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { CloseIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type { Way } from "@kubyx-studio/viewer/world/world";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { createPortal } from "react-dom";
import { api, attempt } from "@/lib/api";
import { useOverview } from "@/lib/overview";
import { type Tour as About, type TourSpot, tourOf } from "./tours";
import { WorldView } from "./world-view";

const ways: Way[] = ["galaxy", "tornado", "globe", "sea", "helix"];

const listeners = new Set<(name: TourName) => void>();
/** Shows how a page works, also to someone who has seen it before. */
export const startTour = (name: TourName) => {
	for (const listener of listeners) listener(name);
};

/** The first time somebody opens a page, it explains itself: what it is, how it works, and where to begin. */
export function Tours({ page }: { page: TourName | undefined }) {
	const { settings } = useOverview();
	const { seenTours } = settings;
	const [open, setOpen] = React.useState<TourName>();
	const isNew = page !== undefined && !seenTours.includes(page);
	React.useEffect(() => {
		if (!isNew || !page) {
			setOpen(undefined);
			return;
		}
		// The page comes first, so it's clear what this is about.
		const timer = setTimeout(() => setOpen(page), 650);
		return () => clearTimeout(timer);
	}, [isNew, page]);
	React.useEffect(() => {
		const listener = (name: TourName) => setOpen(name);
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, []);
	const close = () => {
		setOpen(undefined);
		if (page && isNew) {
			void attempt(
				api.settings.change.mutate({ seenTours: [...seenTours, page] }),
			);
		}
	};
	return createPortal(
		<AnimatePresence>
			{open && open === page && <Tour key={open} name={open} onClose={close} />}
		</AnimatePresence>,
		document.body,
	);
}

/** The first one that can be seen. */
const find = ({ target }: TourSpot) =>
	[...document.querySelectorAll<HTMLElement>(target)].find((element) => {
		const { width, height } = element.getBoundingClientRect();
		return width > 0 && height > 0;
	});

function Tour({ name, onClose }: { name: TourName; onClose: () => void }) {
	const [about] = React.useState<About>(() => tourOf(name));
	const [at, setAt] = React.useState(0);
	const { steps } = about;
	const [spots] = React.useState(() => about.spots.filter(find));
	const isPointing = at >= steps.length;
	const count = steps.length + spots.length;
	const next = () => (at + 1 < count ? setAt(at + 1) : onClose());
	const back = () => setAt(Math.max(0, at - 1));

	const press = React.useEffectEvent((event: KeyboardEvent) => {
		if (event.key === "Escape") onClose();
		else if (event.key === "ArrowRight") next();
		else if (event.key === "ArrowLeft") back();
		else return;
		event.preventDefault();
		event.stopPropagation();
	});
	React.useEffect(() => {
		const onKey = (event: KeyboardEvent) => press(event);
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, []);

	const buttons = (
		<div className="flex items-center gap-2">
			<ol aria-hidden="true" className="mr-auto flex gap-1.5">
				{Array.from({ length: count }, (_, index) => (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: they never change places.
						key={index}
						className={cn(
							"size-2 rounded-[2px] transition-colors duration-300",
							index < at
								? "bg-lavender/45"
								: index === at
									? "bg-foreground"
									: "bg-foreground/12",
						)}
					/>
				))}
			</ol>
			{at > 0 && (
				<Button variant="ghost" size="lg" onClick={back}>
					Back
				</Button>
			)}
			<Button size="lg" autoFocus key={at} onClick={next}>
				{at + 1 === count
					? "Got it"
					: at + 1 === steps.length
						? "Show me where"
						: "Next"}
			</Button>
		</div>
	);
	const spot = spots[at - steps.length];
	return (
		<motion.div
			exit={{ opacity: 0 }}
			transition={{ duration: 0.18 }}
			role="dialog"
			aria-modal="true"
			aria-label={isPointing ? spot?.title : steps[at]?.title}
			className="fixed inset-0 z-50"
		>
			{isPointing && spot ? (
				<Spotlight spot={spot}>{buttons}</Spotlight>
			) : (
				<Stage about={about} at={at} onClose={onClose}>
					{buttons}
				</Stage>
			)}
		</motion.div>
	);
}

/** What the page is about, with the cubes that show it. */
function Stage({
	about: { steps },
	at,
	onClose,
	children,
}: {
	about: About;
	at: number;
	onClose: () => void;
	children: React.ReactNode;
}) {
	const step = steps[at];
	const [turn, setTurn] = React.useState({ at, index: 0 });
	const index = turn.at === at ? turn.index : 0;
	const count = step?.shapes.length ?? 0;
	React.useEffect(() => {
		if (count < 2) return;
		const timer = setInterval(
			() =>
				setTurn((old) => ({
					at,
					index: ((old.at === at ? old.index : 0) + 1) % count,
				})),
			3400,
		);
		return () => clearInterval(timer);
	}, [at, count]);
	const shape = step?.shapes[index];
	if (!step || !shape) return null;
	return (
		<>
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				className="absolute inset-0 bg-[#0b0a0d]/70"
			/>
			<div className="absolute inset-0 grid place-items-center p-6">
				<motion.div
					initial={{ opacity: 0, scale: 0.97 }}
					animate={{ opacity: 1, scale: 1 }}
					transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
					className="shadow-dialog inset-ring-foreground/8 relative flex h-[min(560px,100%)] w-[min(960px,100%)] overflow-hidden rounded-3xl bg-[#17161a] inset-ring will-change-transform"
				>
					<div className="relative w-[56%] shrink-0 bg-[#121115]">
						<PixelLight
							active
							sources={[
								{ type: "horizon", x: 0.5 },
								{ type: "pool", x: 0.5, y: 0.4 },
							]}
						/>
						<WorldView
							shape={shape}
							cell={2}
							zoom={0.92}
							scene={String(at)}
							way={ways[at % ways.length]}
							seconds={1.9}
							className="absolute inset-0"
						/>
					</div>
					<div className="flex min-w-0 flex-1 flex-col p-7 pt-14">
						<div className="flex-1">
							<AnimatePresence mode="wait" initial={false}>
								<motion.div
									key={at}
									initial={{ opacity: 0, y: 8 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, transition: { duration: 0.1 } }}
									transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
									className="flex flex-col gap-3 will-change-transform"
								>
									<h2 className="text-2xl leading-tight font-medium tracking-tight text-balance">
										{step.title}
									</h2>
									<p className="text-muted-foreground text-md text-pretty">
										{step.text}
									</p>
								</motion.div>
							</AnimatePresence>
						</div>
						{children}
					</div>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Close"
						className="absolute top-3.5 right-3.5"
						onClick={onClose}
					>
						<Icon icon={CloseIcon} size={15} />
					</Button>
				</motion.div>
			</div>
		</>
	);
}

const PAD = 8;
const WIDE = 340;

/** Darkens everything but one part of the page, and says what it's for. */
function Spotlight({
	spot,
	children,
}: {
	spot: TourSpot;
	children: React.ReactNode;
}) {
	const [box, setBox] = React.useState<DOMRect>();
	const card = React.useRef<HTMLDivElement>(null);
	const [tall, setTall] = React.useState(190);
	React.useLayoutEffect(() => {
		const element = find(spot);
		element?.scrollIntoView({ block: "center" });
		const measure = () => {
			const next = find(spot)?.getBoundingClientRect();
			setBox((old) =>
				old &&
				next &&
				old.x === next.x &&
				old.y === next.y &&
				old.width === next.width &&
				old.height === next.height
					? old
					: next,
			);
		};
		measure();
		if (card.current) setTall(card.current.offsetHeight);
		// The page can still move while it loads.
		const timer = setInterval(measure, 200);
		window.addEventListener("resize", measure);
		return () => {
			clearInterval(timer);
			window.removeEventListener("resize", measure);
		};
	}, [spot]);
	if (!box) return null;
	const height = Math.min(box.height, innerHeight * 0.5);
	const isBelow = box.y + height + PAD + 16 + tall < innerHeight - 12;
	const left = Math.min(
		Math.max(16, box.x + box.width / 2 - WIDE / 2),
		innerWidth - WIDE - 16,
	);
	const top = isBelow
		? box.y + height + PAD + 14
		: Math.max(16, box.y - PAD - 14 - tall);
	const move = { duration: 0.42, ease: [0.2, 0, 0, 1] as const };
	return (
		<>
			<motion.div
				initial={{ opacity: 0 }}
				animate={{
					opacity: 1,
					x: box.x - PAD,
					y: box.y - PAD,
					width: box.width + PAD * 2,
					height: height + PAD * 2,
				}}
				transition={{ ...move, opacity: { duration: 0.2 } }}
				className="inset-ring-lavender/50 absolute top-0 left-0 rounded-[20px] shadow-[0_0_0_200vmax_rgb(11_10_13/0.72)] inset-ring"
			/>
			<motion.div
				ref={card}
				initial={{ opacity: 0, x: left, y: top + 8 }}
				animate={{ opacity: 1, x: left, y: top }}
				transition={move}
				style={{ width: WIDE }}
				className="bg-popover shadow-dialog inset-ring-border absolute top-0 left-0 flex flex-col gap-4 rounded-[20px] p-5 inset-ring will-change-transform"
			>
				<div className="flex flex-col gap-1.5">
					<h2 className="text-base font-medium">{spot.title}</h2>
					<p className="text-muted-foreground text-sm text-pretty">
						{spot.text}
					</p>
				</div>
				{children}
			</motion.div>
		</>
	);
}
