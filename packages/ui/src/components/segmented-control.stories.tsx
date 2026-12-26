import { useState } from "react";
import preview from "#.storybook/preview";
import { SegmentedControl, SegmentedControlItem } from "./segmented-control";

const meta = preview.meta({
	title: "Base/Segmented control",
	component: SegmentedControl,
});

export const Default = meta.story({
	render: () => {
		const [value, setValue] = useState("design");
		return (
			<SegmentedControl
				aria-label="View"
				value={value}
				onValueChange={setValue}
			>
				<SegmentedControlItem value="design" className="px-3">
					Design
				</SegmentedControlItem>
				<SegmentedControlItem value="roblox" className="px-3">
					In Roblox
				</SegmentedControlItem>
			</SegmentedControl>
		);
	},
});
