import { AssetIcon } from "@kubyx-studio/ui/lib/icons";
import { MessageBox } from "#.storybook/demo/message-box";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { CodeBlock } from "./code-block";
import {
	ApprovalItem,
	ApprovalRequest,
	ComposerNotice,
} from "./composer-notice";

const nothing = () => {};

const meta = preview.meta({
	title: "Thread/Above the message box",
	component: ApprovalRequest,
	subcomponents: { ApprovalItem, ComposerNotice },
	decorators: [
		(Story) => (
			<div className="w-180">
				<Story />
			</div>
		),
	],
});

export const Delete = meta.story({
	render: () => (
		<MessageBox
			placeholder="Or say what to do instead"
			onSend={nothing}
			above={
				<ApprovalRequest
					title="Delete 2 old shop signs from Studio?"
					reason="They stand inside the new safe zone."
					onAllow={nothing}
					onAlwaysAllow={nothing}
					onDeny={nothing}
				>
					<ApprovalItem icon={AssetIcon} detail="Workspace.Lobby.Signs">
						ShopSignPets
					</ApprovalItem>
					<ApprovalItem icon={AssetIcon} detail="Workspace.Lobby.Signs">
						ShopSignBoosts
					</ApprovalItem>
				</ApprovalRequest>
			}
		/>
	),
});

export const RunACommand = meta.story({
	render: () => (
		<MessageBox
			placeholder="Or say what to do instead"
			onSend={nothing}
			above={
				<ApprovalRequest
					title="Run a command outside the Project?"
					reason="It installs the tool that checks the scripts."
					onAllow={nothing}
					onAlwaysAllow={nothing}
					onDeny={nothing}
				>
					<CodeBlock code="rokit add luau-lsp" className="bg-transparent" />
				</ApprovalRequest>
			}
		/>
	),
});

/** Publishing is asked every time, so there's no "Always allow". */
export const Publish = meta.story({
	render: () => (
		<MessageBox
			placeholder="Or say what to do instead"
			onSend={nothing}
			above={
				<ApprovalRequest
					title="Publish Sky Islands Tycoon to Roblox?"
					reason="Players get the new lobby the next time they join."
					onAllow={nothing}
					onDeny={nothing}
				/>
			}
		/>
	),
});

export const Notice = meta.story({
	render: () => (
		<MessageBox
			working
			onSend={nothing}
			queued={{ text: "Then playtest it with 8 players", images: [] }}
			above={
				<ComposerNotice
					title="Studio closed"
					detail="The agent continues when it’s open again"
				>
					<Button variant="secondary">Open Studio</Button>
				</ComposerNotice>
			}
		/>
	),
});
