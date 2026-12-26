import { ago } from "#.storybook/demo/layout";
import preview from "#.storybook/preview";
import { StudioStatus } from "./studio-status";
import { ThreadStatus } from "./thread-status";
import { TokenUsage, Usage } from "./usage";

const meta = preview.meta({
	title: "Sidebar/Status and usage",
	component: ThreadStatus,
	subcomponents: { StudioStatus, TokenUsage, Usage },
});

export const Threads = meta.story({
	render: () => (
		<div className="flex gap-8">
			<ThreadStatus status="working" since={ago(55)} />
			<ThreadStatus status="needs-you" since={ago(250)} />
			<ThreadStatus status="waiting" since={ago(10)} />
			<ThreadStatus status="idle" since={ago(10_800)} />
		</div>
	),
});

export const Studio = meta.story({
	render: () => (
		<div className="flex gap-8">
			<StudioStatus state="waiting" />
			<StudioStatus state="starting" />
			<StudioStatus state="ready" />
			<StudioStatus state="playing" />
			<StudioStatus state="asleep" />
			<StudioStatus state="crashed" />
		</div>
	),
});

export const PlanUsage = meta.story({
	render: () => (
		<div className="flex w-56 flex-col gap-2.5">
			<Usage provider="claude" used={0.62} resets="18:00" />
			<Usage provider="codex" used={0.18} resets="Mon" />
			<Usage provider="claude" used={0.93} resets="21:30" />
		</div>
	),
});

export const Tokens = meta.story({
	render: () => (
		<div className="flex gap-8">
			<TokenUsage tokens={820} limit={200_000} />
			<TokenUsage tokens={48_200} limit={200_000} />
			<TokenUsage tokens={186_000} limit={200_000} />
		</div>
	),
});
