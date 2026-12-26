import {
	AllSizesIcon,
	DesignIcon,
	PlaytestIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useEffect, useState } from "react";
import skyPc from "#.storybook/demo/art/sky-pc.svg";
import preview from "#.storybook/preview";
import { Button } from "./button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "./empty";
import { Loading, LoadingLine, LoadingOverlay } from "./loading";
import { notify, Toast, Toaster } from "./sonner";
import { Spinner } from "./spinner";

const meta = preview.meta({
	title: "Base/Feedback",
	component: Loading,
	subcomponents: { Empty, LoadingLine, LoadingOverlay, Toast, Spinner },
});

export const NothingYet = meta.story({
	render: () => (
		<div className="flex min-h-110">
			<Empty>
				<EmptyMedia icon={DesignIcon} />
				<EmptyHeader>
					<EmptyTitle>No Designs yet</EmptyTitle>
					<EmptyDescription>
						Ask an agent for a screen and it opens here, ready to change before
						it goes to Roblox.
					</EmptyDescription>
				</EmptyHeader>
				<EmptySuggestions>
					<EmptySuggestion icon={DesignIcon}>
						Design a shop with pets and boosts
					</EmptySuggestion>
					<EmptySuggestion icon={PlaytestIcon}>
						Design a main menu with a Play button
					</EmptySuggestion>
					<EmptySuggestion icon={AllSizesIcon}>
						Design a leaderboard for coins
					</EmptySuggestion>
				</EmptySuggestions>
			</Empty>
		</div>
	),
});

const steps = [
	"Starting the agents",
	"Connecting to Roblox Studio",
	"Reading 214 scripts",
	"Restoring 6 Threads",
];
const details = [
	"Lobby",
	"Place 1 of 3",
	"ServerScriptService",
	"Almost there",
];

function OpeningAGame() {
	const [current, setCurrent] = useState(0);
	useEffect(() => {
		const timer = setInterval(
			() => setCurrent((value) => (value + 1) % (steps.length + 1)),
			1700,
		);
		return () => clearInterval(timer);
	}, []);
	return (
		<Loading
			title="Opening Sky Islands Tycoon"
			detail={details[current] ?? "Ready"}
			steps={steps}
			current={current}
			media={<img src={skyPc} alt="" className="object-[82%_50%]" />}
		/>
	);
}

/** For waits you can explain. Each step ticks off as it finishes. */
export const LoadingAPage = meta.story({
	render: () => (
		<div className="flex min-h-110">
			<OpeningAGame />
		</div>
	),
});

/** For short waits inside something else. */
export const LoadingInPlace = meta.story({
	render: () => {
		const [isRefreshing, setIsRefreshing] = useState(true);
		return (
			<div className="flex items-start gap-8">
				<div className="flex w-90 flex-col gap-3">
					<LoadingOverlay
						active={isRefreshing}
						label="Updating the preview"
						className="rounded-2xl"
					>
						<img
							src={skyPc}
							alt=""
							className="aspect-video w-full object-cover"
						/>
					</LoadingOverlay>
					<Button
						variant="secondary"
						className="self-start"
						onClick={() => setIsRefreshing(!isRefreshing)}
					>
						{isRefreshing ? "Finish" : "Update again"}
					</Button>
				</div>
				<div className="flex w-61 flex-col gap-3">
					<LoadingLine>Loading Threads</LoadingLine>
					<LoadingLine>Searching 3 Places</LoadingLine>
					<Button loading>Publishing</Button>
					<div className="text-lavender flex items-center gap-4">
						<Spinner className="size-3.5" />
						<Spinner />
						<Spinner className="size-6" />
						<Spinner className="size-9 *:[stroke-width:2]" />
					</div>
				</div>
			</div>
		);
	},
});

const image = <img src={skyPc} alt="" />;

export const Toasts = meta.story({
	parameters: {
		layout: "fullscreen",
		docs: { story: { inline: false, iframeHeight: "420px" } },
	},
	render: () => (
		<div className="flex h-dvh flex-wrap content-start gap-2 overflow-hidden p-4">
			<Button
				variant="secondary"
				onClick={() =>
					notify({
						kind: "success",
						title: "Welcome screen is in Roblox",
						description: "In StarterGui, for PC, tablet and phone.",
						media: image,
					})
				}
			>
				Done
			</Button>
			<Button
				variant="secondary"
				onClick={() => {
					const id = notify({
						kind: "loading",
						title: "Publishing Sky Islands Tycoon",
						description: "3 Places",
					});
					setTimeout(
						() =>
							notify(
								{
									kind: "success",
									title: "Published Sky Islands Tycoon",
									description: "Version 48 is live.",
								},
								{ id },
							),
						2200,
					);
				}}
			>
				Loading, then done
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					notify({
						kind: "error",
						title: "Studio closed",
						description: "2 Threads are paused until it's open again.",
						action: { label: "Open Studio", onClick: () => {} },
					})
				}
			>
				Problem
			</Button>
			<Button
				variant="secondary"
				onClick={() =>
					notify({
						kind: "warning",
						title: "Claude is at 90% of its limit",
						description: "It resets at 18:00.",
					})
				}
			>
				Warning
			</Button>
			<Button
				variant="secondary"
				onClick={() => notify({ title: "Branch name copied" })}
			>
				Note
			</Button>
			<Toaster />
		</div>
	),
});

export const EveryToast = meta.story({
	render: () => (
		<div className="flex flex-col gap-3">
			<Toast
				kind="success"
				title="Welcome screen is in Roblox"
				description="In StarterGui, for PC, tablet and phone."
				media={image}
				onClose={() => {}}
			/>
			<Toast
				kind="loading"
				title="Publishing Sky Islands Tycoon"
				description="3 Places"
				onClose={() => {}}
			/>
			<Toast
				kind="error"
				title="Studio closed"
				description="2 Threads are paused until it's open again."
				action={{ label: "Open Studio", onClick: () => {} }}
				onClose={() => {}}
			/>
			<Toast
				kind="warning"
				title="Claude is at 90% of its limit"
				description="It resets at 18:00."
				onClose={() => {}}
			/>
			<Toast title="Branch name copied" onClose={() => {}} />
		</div>
	),
});
