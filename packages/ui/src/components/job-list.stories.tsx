import { MessageBox } from "#.storybook/demo/message-box";
import preview from "#.storybook/preview";
import { ComposerNotice } from "./composer-notice";
import { JobList } from "./job-list";

const nothing = () => {};
const now = Date.now();
const jobs = [
	{
		id: "1",
		title: "Exporting the snow map",
		command:
			"python work/overnight/blender.py --job W6-snow -- maps/snow.blend",
		startedAt: now - 4_380_000,
	},
	{
		id: "2",
		title: "Baking the dog’s fur",
		command: "Baking frame 14 of 32",
		startedAt: now - 312_000,
		share: 0.44,
	},
];

const meta = preview.meta({
	title: "Thread/Background jobs",
	component: JobList,
	args: { jobs, onStop: nothing },
	decorators: [
		(Story) => (
			<div className="w-180">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<MessageBox onSend={nothing} above={<JobList {...args} />} />
	),
});

export const Several = meta.story({ args: { defaultOpen: true } });
export const One = meta.story({
	args: { jobs: jobs.slice(0, 1), waits: true },
});
export const OneOpen = meta.story({
	args: { jobs: jobs.slice(0, 1), waits: true, defaultOpen: true },
});
export const WithNotice = meta.story({
	render: (args) => (
		<MessageBox
			onSend={nothing}
			above={
				<>
					<JobList {...args} />
					<ComposerNotice
						title="Waiting for 2 sub-agents"
						detail="Continues by itself"
					/>
				</>
			}
		/>
	),
});
