import * as React from "react";
import { Button } from "../../src/components/button";
import {
	DesignPreview,
	type PreviewSize,
	PreviewSizeSwitch,
	SelectionBar,
} from "../../src/components/design-preview";
import { Icon } from "../../src/components/icon";
import {
	SidePanel,
	SidePanelCanvas,
	SidePanelFooter,
	SidePanelHeader,
} from "../../src/components/side-panel";
import { CheckIcon, CloseIcon, ExpandIcon } from "../../src/lib/icons";
import { PlayButtonSample, WelcomeScreen } from "./welcome-screen";

/** The Welcome screen Design in the side panel. */
export function WelcomePanel({
	active,
	selected,
	onClose,
}: {
	active: boolean;
	/** The Play button is selected. */
	selected: boolean;
	onClose: () => void;
}) {
	const [size, setSize] = React.useState<PreviewSize>("all");
	return (
		<SidePanel>
			<SidePanelHeader title="Welcome screen" kind="Design">
				<PreviewSizeSwitch
					value={size}
					onValueChange={setSize}
					className="mr-1.5"
				/>
				<Button variant="ghost" size="icon" aria-label="Expand">
					<Icon icon={ExpandIcon} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Close panel"
					onClick={onClose}
				>
					<Icon icon={CloseIcon} />
				</Button>
			</SidePanelHeader>
			<SidePanelCanvas active={active}>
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
	);
}
