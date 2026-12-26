import { NewThreadPage, NoProjectPage } from "#.storybook/demo/start-pages";
import {
	FinishedPage,
	NeedsApprovalPage,
	StudioClosedPage,
	UsageLimitPage,
	WorkingPage,
} from "#.storybook/demo/thread-page";
import preview from "#.storybook/preview";

const smallest = {
	parameters: {
		viewport: {
			options: {
				smallest: {
					name: "Smallest window",
					styles: { width: "960px", height: "640px" },
				},
			},
		},
	},
	globals: { viewport: { value: "smallest" } },
};

const meta = preview.meta({
	title: "Pages/Thread",
	component: WorkingPage,
	tags: ["!autodocs"],
	parameters: { layout: "fullscreen" },
});

/** The agent plays through a short run, so the motion can be judged. */
export const AgentWorking = meta.story({ args: { play: true } });
export const Still = meta.story({ args: { play: false } });

/** Send something, or pick a suggestion: the message box glides down. */
export const NewThread = meta.story({ render: () => <NewThreadPage /> });

/** Allow it, don't, or write what to do instead. */
export const NeedsApproval = meta.story({
	render: () => <NeedsApprovalPage />,
});
export const Finished = meta.story({ render: () => <FinishedPage /> });

/** Put away, but always in reach. Sending a message moves it back to Working. */
export const Settled = meta.story({ render: () => <FinishedPage settled /> });

/** Ctrl+K anywhere. Type "island" to find settled Threads too. */
export const CommandMenu = meta.story({
	args: { play: false, searching: true },
});

/** Press Open Studio to see the agent continue. */
export const StudioClosed = meta.story({ render: () => <StudioClosedPage /> });

/** A message sent now waits as a Queued Message. */
export const UsageLimitReached = meta.story({
	render: () => <UsageLimitPage />,
});
export const NoProjectYet = meta.story({ render: () => <NoProjectPage /> });

/** 960 x 640. The side panel covers the Thread; open it from the top right. */
export const SmallWindow = meta.story({ ...smallest, args: { play: true } });
export const SmallWindowNeedsApproval = meta.story({
	...smallest,
	render: () => <NeedsApprovalPage />,
});
