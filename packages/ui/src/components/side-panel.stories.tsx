import { CheckIcon, CloseIcon, ExpandIcon } from "@kubyx-studio/ui/lib/icons";
import { useState } from "react";
import {
	PlayButtonSample,
	WelcomeScreen,
} from "#.storybook/demo/welcome-screen";
import preview from "#.storybook/preview";
import { Button } from "./button";
import {
	DesignPreview,
	type PreviewSize,
	PreviewSizeSwitch,
	SelectionBar,
} from "./design-preview";
import { Icon } from "./icon";
import { PixelLight } from "./pixel-light";
import {
	SidePanel,
	SidePanelCanvas,
	SidePanelFooter,
	SidePanelHeader,
} from "./side-panel";

function Example({
	size: initial = "all",
	selected = true,
}: {
	size?: PreviewSize;
	selected?: boolean;
}) {
	const [size, setSize] = useState<PreviewSize>(initial);
	return (
		<div className="bg-background relative h-212 w-122 p-2">
			<PixelLight
				sources={[
					{ type: "pool", x: 0.3, y: 0.16 },
					{ type: "pool", x: 0.72, y: 0.74 },
				]}
			/>
			<SidePanel className="h-full">
				<SidePanelHeader title="Welcome screen" kind="Design">
					<PreviewSizeSwitch
						value={size}
						onValueChange={setSize}
						className="mr-1.5"
					/>
					<Button variant="ghost" size="icon" aria-label="Expand">
						<Icon icon={ExpandIcon} />
					</Button>
					<Button variant="ghost" size="icon" aria-label="Close">
						<Icon icon={CloseIcon} />
					</Button>
				</SidePanelHeader>
				<SidePanelCanvas>
					<DesignPreview size={size}>
						{(device) => <WelcomeScreen device={device} selected={selected} />}
					</DesignPreview>
					{selected && (
						<SelectionBar
							media={<PlayButtonSample large />}
							title="Play button"
							detail="Selected in all three sizes"
						>
							<span className="flex items-center gap-1.5 text-xs">
								<Icon icon={CheckIcon} size={14} className="text-success" />
								In your message
							</span>
						</SelectionBar>
					)}
				</SidePanelCanvas>
				<SidePanelFooter>
					Happy with it? The agent rebuilds it as Roblox UI.
					<Button variant="secondary">Port to Roblox</Button>
				</SidePanelFooter>
			</SidePanel>
		</div>
	);
}

const meta = preview.meta({
	title: "Side panel/Design panel",
	component: Example,
	argTypes: {
		size: { control: "select", options: ["all", "pc", "tablet", "phone"] },
	},
});

export const AllSizes = meta.story();
export const NothingSelected = meta.story({ args: { selected: false } });
export const OnePhone = meta.story({ args: { size: "phone" } });
