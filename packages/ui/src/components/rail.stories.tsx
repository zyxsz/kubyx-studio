import preview from "#.storybook/preview";
import { KubyxMark } from "./kubyx-mark";
import { Rail, RailItem } from "./rail";

const meta = preview.meta({
	title: "Sidebar/Rail",
	component: Rail,
	subcomponents: { RailItem },
});

export const Pages = meta.story({
	render: () => (
		<div className="h-120 w-18">
			<Rail logo={<KubyxMark />}>
				<RailItem icon="issues" order={0} dot="some" aria-current="page">
					Issues
				</RailItem>
				<RailItem icon="designs" order={1}>
					Designs
				</RailItem>
				<RailItem icon="models" order={2}>
					3D
				</RailItem>
				<RailItem icon="places" order={3}>
					Places
				</RailItem>
				<RailItem icon="playtests" order={4} dot="recording">
					2:14
				</RailItem>
				<RailItem icon="studios" order={5} dot="on">
					Studios
				</RailItem>
			</Rail>
		</div>
	),
});
