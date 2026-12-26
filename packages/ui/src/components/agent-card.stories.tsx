import preview from "#.storybook/preview";
import { AgentTask } from "./agent-card";

function Example() {
	return (
		<div className="bg-background flex w-180 flex-col p-6">
			<div className="flex w-110 flex-col gap-2 pt-6">
				<AgentTask provider="claude" from="Haiku 5.5">
					{
						"Research current Roblox trends for the angle **player behavior and growth**.\n\n- Session length and retention\n- What creators say is working\n\nKeep the final report under 400 words. Do not modify any files."
					}
				</AgentTask>
				<AgentTask provider="codex" from="GPT-6.3 Astra" steered>
					Also check what changed in the Marketplace.
				</AgentTask>
			</div>
		</div>
	);
}

const meta = preview.meta({ title: "Thread/Agent cards", component: Example });

/** A message one agent wrote to another. */
export const AgentCards = meta.story();
