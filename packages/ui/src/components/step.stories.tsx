import {
	AssetIcon,
	CodeIcon,
	DesignIcon,
	MoveIcon,
	PlaytestIcon,
	SearchIcon,
	TerminalIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useState } from "react";
import after from "#.storybook/demo/art/lobby-after.svg";
import before from "#.storybook/demo/art/lobby-before.svg";
import zone from "#.storybook/demo/art/lobby-zone.svg";
import { spawnsAfter, spawnsBefore } from "#.storybook/demo/code";
import { ago } from "#.storybook/demo/layout";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { CodeDiff } from "./code-block";
import { Compare, CompareItem } from "./compare";
import { Conversation } from "./conversation";
import {
	DiffStat,
	Step,
	StepList,
	type StepStatus,
	StepThinking,
	StepThumbnail,
} from "./step";

const meta = preview.meta({
	title: "Thread/Step",
	component: Step,
	subcomponents: { StepList, StepThumbnail, DiffStat },
	args: {
		icon: CodeIcon,
		status: "running",
		verb: ["Editing", "Edited"],
		children: <code>LobbySpawns.server.luau</code>,
		seconds: 31,
	},
	argTypes: {
		icon: { control: false },
		status: {
			control: "select",
			options: ["running", "waiting", "needs-you", "done", "failed"],
		},
	},
});

export const Playground = meta.story();

const comparison = (
	<Compare>
		<CompareItem label="Before">
			<img src={before} alt="Every spawn pad in one pile" />
		</CompareItem>
		<CompareItem label="After">
			<img src={after} alt="Spawn pads in a ring" />
		</CompareItem>
	</Compare>
);
const edit = (
	<CodeDiff
		name="LobbySpawns.server.luau"
		before={spawnsBefore}
		after={spawnsAfter}
	/>
);

export const OpenAndClose = meta.story({
	render: () => (
		<div className="flex h-160 w-180">
			<Conversation>
				<StepList>
					<Step
						icon={SearchIcon}
						status="done"
						verb={["Exploring", "Explored"]}
						seconds={18}
					>
						6 files, 2 searches
					</Step>
					<Step
						icon={CodeIcon}
						status="done"
						verb={["Editing", "Edited"]}
						seconds={31}
						aside={<DiffStat added={4} removed={1} />}
						body={edit}
					>
						<code>LobbySpawns.server.luau</code>
					</Step>
					<Step
						icon={MoveIcon}
						status="done"
						verb={["Moving", "Moved"]}
						seconds={6}
						body={comparison}
						defaultOpen
					>
						12 spawn pads in Studio
					</Step>
					<Step
						icon={DesignIcon}
						status="done"
						verb={["Designing", "Designed"]}
						seconds={34}
					>
						Welcome screen
					</Step>
				</StepList>
			</Conversation>
		</div>
	),
});

/** While there's nothing else to see. */
export const Thinking = meta.story({
	render: () => (
		<StepList>
			<Step
				icon={SearchIcon}
				status="done"
				verb={["Exploring", "Explored"]}
				seconds={18}
			>
				6 files, 2 searches
			</Step>
			<StepThinking />
		</StepList>
	),
});

export const EveryStatus = meta.story({
	render: () => {
		const [status, setStatus] = useState<StepStatus>("running");
		return (
			<div className="flex flex-col gap-6">
				<StepList>
					<Step
						icon={CodeIcon}
						status={status}
						verb={["Editing", "Edited"]}
						startedAt={ago(12)}
						seconds={17}
						aside={<DiffStat added={12} />}
					>
						<code>SafeZone.server.luau</code>
					</Step>
				</StepList>
				<div className="flex gap-2">
					{(["running", "waiting", "needs-you", "done", "failed"] as const).map(
						(next) => (
							<Button
								key={next}
								variant="secondary"
								size="sm"
								onClick={() => setStatus(next)}
							>
								{next}
							</Button>
						),
					)}
				</div>
			</div>
		);
	},
});

export const ManyKinds = meta.story({
	render: () => (
		<StepList>
			<Step
				icon={SearchIcon}
				status="done"
				verb={["Exploring", "Explored"]}
				seconds={18}
			>
				6 files, 2 searches
			</Step>
			<Step
				icon={TerminalIcon}
				status="done"
				verb={["Running", "Ran"]}
				seconds={4}
			>
				<code>rojo build</code>
			</Step>
			<Step
				icon={AssetIcon}
				status="done"
				verb={["Modeling", "Modeled"]}
				seconds={95}
			>
				Fountain in Blender
			</Step>
			<Step
				icon={MoveIcon}
				status="done"
				verb={["Placing", "Placed"]}
				seconds={2}
				aside={
					<StepThumbnail>
						<img src={zone} alt="" />
					</StepThumbnail>
				}
			>
				the safe zone in Studio
			</Step>
			<Step
				icon={PlaytestIcon}
				status="failed"
				verb={["Playtesting", "Playtest failed:"]}
				seconds={22}
			>
				spawn 3 is inside a wall
			</Step>
			<Step
				icon={PlaytestIcon}
				status="running"
				verb={["Playtesting", "Playtested"]}
				startedAt={ago(7)}
			>
				with 8 players in Studio
			</Step>
		</StepList>
	),
});
