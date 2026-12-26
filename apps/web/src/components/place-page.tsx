import type { Place, PlaceDetails } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Loading, LoadingLine } from "@kubyx-studio/ui/components/loading";
import { Page, PageHeader } from "@kubyx-studio/ui/components/page";
import { PlaceImage } from "@kubyx-studio/ui/components/place-item";
import { OpenOutsideIcon } from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { AppActionsContext } from "@/lib/contexts";
import { openOutside } from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { CopyButton } from "./copy-button";
import { PlaceJourney, surface } from "./places-page";
import { PlaytestButton } from "./playtest-button";
import { SaveButton } from "./studio-button";

const formatTime = (at: number) =>
	new Date(at).toLocaleString(locale(), {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

const formatSize = (bytes: number) =>
	bytes >= 1e6
		? `${(bytes / 1e6).toFixed(1)} MB`
		: `${Math.max(1, Math.round(bytes / 1000))} KB`;

/** One point on the line of versions. */
function Point({
	tone,
	isLast,
	children,
}: {
	/** `new`: players don't have it yet. */
	tone: "live" | "new" | "old";
	isLast: boolean;
	children: React.ReactNode;
}) {
	return (
		<li className="group/point relative flex gap-4">
			<span
				aria-hidden="true"
				className="relative flex w-3 shrink-0 justify-center"
			>
				{!isLast && (
					<span
						className={cn(
							"absolute top-5 -bottom-2 w-[3px] [mask:repeating-linear-gradient(#000_0_3px,transparent_3px_8px)]",
							tone === "new" ? "bg-warning/70" : "bg-foreground/14",
						)}
					/>
				)}
				<span
					className={cn(
						"relative mt-2.5 rounded-[2px]",
						tone === "live"
							? "bg-lavender mt-4.5 size-3"
							: tone === "new"
								? "bg-warning/80 mt-3 size-2"
								: "bg-foreground/25 mt-3 size-2",
					)}
				/>
			</span>
			{children}
		</li>
	);
}

/** Which versions there are, and which one players have. */
function Versions({ details }: { details: PlaceDetails }) {
	const { versions, published } = details;
	if (!versions?.length) return null;
	const live = published?.number ?? 0;
	return (
		<ol className="flex flex-col">
			{versions.map(({ number, at, isPublished }, index) => {
				const isLive = number === live;
				return (
					<Point
						key={number}
						tone={isLive ? "live" : number > live ? "new" : "old"}
						isLast={index === versions.length - 1}
					>
						<div
							className={cn(
								"flex min-h-8 flex-1 items-center gap-3 text-sm",
								isLive &&
									"bg-foreground/5 -ml-1 min-h-12 rounded-xl py-1.5 pr-3 pl-3",
								number < live && "text-muted-foreground",
							)}
						>
							<span className={cn("tabular-nums", isLive && "font-medium")}>
								Version {number}
							</span>
							<span className="text-soft flex-1 truncate text-xs">
								{isLive
									? "Players have this one"
									: isPublished
										? "Published back then"
										: number > live
											? "Only saved"
											: ""}
							</span>
							<span className="text-soft text-xs tabular-nums">
								{formatTime(at)}
							</span>
						</div>
					</Point>
				);
			})}
		</ol>
	);
}

/** Its name above its value, for the narrow column. */
function Fact({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-0.5">
			<dt className="text-soft text-xs">{label}</dt>
			<dd className="text-2sm flex min-h-6 min-w-0 items-center gap-1 select-text">
				{children}
			</dd>
		</div>
	);
}

const heading = "px-1 pb-3 text-sm font-medium";

/** Everything about one Roblox place, and the button that publishes it. */
export function PlacePage({ id }: { id: string }) {
	const { places, robloxKey } = useOverview();
	const place = places.find((candidate) => candidate.id === id);
	const navigate = useNavigate();
	const { openSettings } = React.use(AppActionsContext);
	const [details, setDetails] = React.useState<PlaceDetails>();
	const load = React.useCallback(() => {
		void attempt(api.place.details.query({ id })).then((found) => {
			if (found) setDetails(found);
		});
	}, [id]);
	// A new key can show more.
	const keyOwner = robloxKey?.userId;
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	React.useEffect(load, [load, keyOwner]);
	const goBack = () => void navigate({ to: "/places" });
	if (!place) return <Loading title="Looking for this place" />;
	const { name, placeId, universeId, rojo, icon, isStart, file } = place;
	const behind = details?.published
		? (details.versions?.[0]?.number ?? 0) - details.published.number
		: 0;
	return (
		<Page className="max-w-220">
			<PageHeader
				back={{ label: "Places", onClick: goBack }}
				media={
					<PlaceImage src={icon ?? undefined} className="size-18 rounded-2xl" />
				}
				title={name}
				detail={
					placeId === null
						? "A place file in this Project"
						: isStart
							? "Players start here"
							: "Players come here from the game"
				}
			>
				<SaveButton place={place} />
				{placeId !== null && (
					<Button
						variant="ghost"
						className="gap-1.5"
						onClick={() =>
							openOutside(`https://www.roblox.com/games/${placeId}`)
						}
					>
						See it on Roblox
						<Icon icon={OpenOutsideIcon} size={13} />
					</Button>
				)}
				<PlaytestButton place={place} />
			</PageHeader>
			<div className={cn(surface, "p-5")}>
				<PlaceJourney place={place} onPublished={load} />
			</div>
			<div className="grid grid-cols-[minmax(0,1fr)_15rem] gap-10">
				<section>
					{placeId === null ? (
						<>
							<h2 className={heading}>Copies</h2>
							{details?.backups.length ? (
								<ol className="flex flex-col">
									{details.backups.map(({ path, at }, index) => (
										<Point
											key={path}
											tone="old"
											isLast={index === details.backups.length - 1}
										>
											<div className="flex min-h-8 min-w-0 flex-1 items-center gap-3 text-sm">
												<span className="shrink-0 tabular-nums">
													{formatTime(at)}
												</span>
												<span
													className="text-soft min-w-0 flex-1 truncate text-xs"
													title={path}
												>
													{path}
												</span>
												<CopyButton value={path} label="path" />
											</div>
										</Point>
									))}
								</ol>
							) : (
								<p className="text-soft px-1 text-xs text-pretty">
									Each time the app saves this file, it keeps a copy of how it
									was before. They show up here.
								</p>
							)}
						</>
					) : (
						<>
							<h2 className={cn(heading, "flex items-baseline gap-2")}>
								Versions
								{behind > 0 && (
									<span className="text-warning text-xs font-normal">
										{behind} newer{" "}
										{behind === 1 ? "save isn’t" : "saves aren’t"} published
									</span>
								)}
							</h2>
							{!details ? (
								<LoadingLine className="px-1">Asking Roblox</LoadingLine>
							) : details.versions?.length ? (
								<Versions details={details} />
							) : (
								<div className="flex flex-col items-start gap-3 px-1">
									<p className="text-soft text-2sm max-w-90 text-pretty">
										{robloxKey
											? "Your Roblox key may not read them. The settings say which permission it needs."
											: "With a key from Roblox, every version is here, and which one players have right now."}
									</p>
									<Button variant="secondary" onClick={openSettings}>
										{robloxKey ? "Look at the key" : "Add a key"}
									</Button>
								</div>
							)}
						</>
					)}
				</section>
				<section>
					<h2 className={cn(heading, "px-0")}>About</h2>
					<dl className="flex flex-col gap-3.5">
						{details && details.isPublic !== null && (
							<Fact label="Who can play">
								{details.isPublic
									? "Everyone"
									: "Only you and people you allow"}
							</Fact>
						)}
						{details?.serverSize && (
							<Fact label="Players in a server">
								Up to {details.serverSize}
							</Fact>
						)}
						{file && (
							<Fact label="File">
								<span className="truncate" title={details?.file?.path}>
									{file}
								</span>
							</Fact>
						)}
						{details?.file && (
							<Fact label="Last changed">
								{formatTime(details.file.changedAt)},{" "}
								{formatSize(details.file.size)}
							</Fact>
						)}
						<Fact label="Scripts from">
							{rojo ? (
								<span className="truncate" title={rojo}>
									{rojo}
								</span>
							) : (
								<span className="text-soft">Nothing in the Project</span>
							)}
						</Fact>
						<RojoFact place={place} />
						{placeId !== null && (
							<Fact label="Place id">
								<span className="font-mono text-[0.93em]">{placeId}</span>
								<CopyButton value={String(placeId)} label="place id" />
							</Fact>
						)}
						{universeId !== null && (
							<>
								<Fact label="Game id">
									<span className="font-mono text-[0.93em]">{universeId}</span>
									<CopyButton value={String(universeId)} label="game id" />
								</Fact>
								<Button
									variant="link"
									className="self-start rounded-none px-0"
									onClick={() =>
										openOutside(
											`https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`,
										)
									}
								>
									Creator Dashboard
									<Icon icon={OpenOutsideIcon} size={13} />
								</Button>
							</>
						)}
					</dl>
				</section>
			</div>
		</Page>
	);
}

/** The Project's Rojo is behind. The way to update it is on the Studios page. */
function RojoFact({ place }: { place: Place }) {
	const navigate = useNavigate();
	const rojo = useStudios()?.versions?.rojo.find(
		({ projectId }) => projectId === place.projectId,
	);
	if (!place.rojo || !rojo?.isOutdated) return null;
	return (
		<Fact label="Rojo">
			<span className="tabular-nums">{rojo.installed}</span>
			<Button
				variant="ghost"
				size="sm"
				className="text-warning"
				onClick={() => void navigate({ to: "/studios" })}
			>
				Update to {rojo.latest}
			</Button>
		</Fact>
	);
}
