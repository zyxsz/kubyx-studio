import { CodeDiff } from "../../src/components/code-block";
import { Compare, CompareItem } from "../../src/components/compare";
import { AgentMessage, UserMessage } from "../../src/components/message";
import {
	DiffStat,
	Step,
	StepList,
	StepThumbnail,
} from "../../src/components/step";
import {
	CodeIcon,
	DesignIcon,
	MoveIcon,
	SearchIcon,
} from "../../src/lib/icons";
import lobbyAfter from "./art/lobby-after.svg";
import lobbyBefore from "./art/lobby-before.svg";
import lobbyZone from "./art/lobby-zone.svg";
import sketch from "./art/sketch.svg";
import skyPc from "./art/sky-pc.svg";
import { safeZone, spawnsAfter, spawnsBefore } from "./code";

const images = [{ id: "sketch", name: "sketch.png", url: sketch }];

/** What already happened in the Thread. */
export function ThreadHistory() {
	return (
		<>
			<UserMessage images={images}>
				Players spawn on top of each other in the lobby. Spread them out, add a
				safe zone like in my sketch, and design a welcome screen.
			</UserMessage>
			<AgentMessage>
				All 12 spawn pads share one spot, so everyone lands in a pile. I’ll
				place them in a ring around the fountain, then add the safe zone from
				your sketch.
			</AgentMessage>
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
					body={
						<CodeDiff
							name="LobbySpawns.server.luau"
							before={spawnsBefore}
							after={spawnsAfter}
						/>
					}
				>
					<code>LobbySpawns.server.luau</code>
				</Step>
				<Step
					icon={MoveIcon}
					status="done"
					verb={["Moving", "Moved"]}
					seconds={6}
					defaultOpen
					body={
						<Compare>
							<CompareItem label="Before">
								<img src={lobbyBefore} alt="Every spawn pad in one pile" />
							</CompareItem>
							<CompareItem label="After">
								<img
									src={lobbyAfter}
									alt="Spawn pads in a ring around the fountain"
								/>
							</CompareItem>
						</Compare>
					}
				>
					12 spawn pads in Studio
				</Step>
				<Step
					icon={DesignIcon}
					status="done"
					verb={["Designing", "Designed"]}
					seconds={34}
					aside={
						<StepThumbnail>
							<img src={skyPc} alt="" />
						</StepThumbnail>
					}
				>
					Welcome screen
				</Step>
			</StepList>
			<UserMessage steered>
				Make the circle a bit bigger than the sketch
			</UserMessage>
			<AgentMessage>Got it: 48 studs across instead of 36.</AgentMessage>
		</>
	);
}

/** The safe zone's script, once it's written. */
export function SafeZoneEdited() {
	return (
		<Step
			icon={CodeIcon}
			status="done"
			verb={["Editing", "Edited"]}
			seconds={17}
			aside={<DiffStat added={12} />}
			body={<CodeDiff name="SafeZone.server.luau" before="" after={safeZone} />}
		>
			<code>SafeZone.server.luau</code>
		</Step>
	);
}

/** Putting the safe zone in the game. */
export function SafeZonePlaced(
	props: Pick<React.ComponentProps<typeof Step>, "status" | "startedAt">,
) {
	return (
		<Step
			icon={MoveIcon}
			verb={["Placing", "Placed"]}
			seconds={2}
			aside={
				<StepThumbnail>
					<img src={lobbyZone} alt="" />
				</StepThumbnail>
			}
			{...props}
		>
			the safe zone in Studio
		</Step>
	);
}
