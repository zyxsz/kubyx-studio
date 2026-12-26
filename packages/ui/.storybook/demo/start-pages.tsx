import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { Conversation } from "../../src/components/conversation";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "../../src/components/empty";
import { UserMessage } from "../../src/components/message";
import { Step, StepList } from "../../src/components/step";
import { StudioStatus } from "../../src/components/studio-status";
import { ThreadHeader } from "../../src/components/thread-header";
import {
	AssetIcon,
	DesignIcon,
	NewProjectIcon,
	OpenFolderIcon,
	PlaytestIcon,
	SearchIcon,
} from "../../src/lib/icons";
import { swift } from "../../src/lib/motion";
import { App } from "./app";
import { MessageBox, type Sent } from "./message-box";

const suggestions = [
	[PlaytestIcon, "Playtest the lobby with 8 players"],
	[DesignIcon, "Design a shop for pets and boosts"],
	[AssetIcon, "Model a glowing portal for island 4"],
] as const;

/** A Thread before its first message. The message box glides down once it's sent. */
export function NewThreadPage() {
	const [sent, setSent] = React.useState<Sent & { at: number }>();
	const start = (message: Sent) => setSent({ ...message, at: Date.now() });
	const title = sent?.text.split("\n")[0]?.replace(/[#*`]/g, "");
	return (
		<App
			thread={
				sent && title ? { title, status: "working", since: sent.at } : undefined
			}
			active={Boolean(sent)}
			header={
				<ThreadHeader title={title} branch={sent && "lobby-rework"}>
					<StudioStatus state="ready" />
				</ThreadHeader>
			}
		>
			<Conversation
				centered={!sent}
				footer={
					<>
						<AnimatePresence initial={false} mode="popLayout">
							{!sent && (
								<motion.div
									key="title"
									exit={{ opacity: 0 }}
									transition={swift}
									className="pb-6 text-center"
								>
									<h1 className="text-2xl font-medium tracking-tight">
										What should we build?
									</h1>
									<p className="text-muted-foreground pt-1 text-sm">
										In Sky Islands Tycoon, on the lobby-rework branch
									</p>
								</motion.div>
							)}
						</AnimatePresence>
						<MessageBox
							working={Boolean(sent)}
							placeholder={
								sent ? "Ask for a change" : "Describe it, or paste a picture"
							}
							onSend={(message) => !sent && start(message)}
						/>
						<AnimatePresence initial={false} mode="popLayout">
							{!sent && (
								<motion.div
									key="suggestions"
									exit={{ opacity: 0 }}
									transition={swift}
									className="px-1 pt-4"
								>
									{suggestions.map(([icon, text]) => (
										<EmptySuggestion
											key={text}
											icon={icon}
											className="w-full"
											onClick={() => start({ text, images: [] })}
										>
											{text}
										</EmptySuggestion>
									))}
								</motion.div>
							)}
						</AnimatePresence>
					</>
				}
			>
				{sent && (
					<>
						<UserMessage images={sent.images}>{sent.text}</UserMessage>
						<StepList className="mt-3.5">
							<Step
								icon={SearchIcon}
								status="running"
								verb={["Exploring", "Explored"]}
								startedAt={sent.at}
							>
								the Project
							</Step>
						</StepList>
					</>
				)}
			</Conversation>
		</App>
	);
}

/** The first thing anyone sees after setup. */
export function NoProjectPage() {
	return (
		<App project={false}>
			<Empty className="relative pb-20">
				<EmptyMedia icon={PlaytestIcon} />
				<EmptyHeader>
					<EmptyTitle>Start your first game</EmptyTitle>
					<EmptyDescription>
						A Project keeps one Roblox game together: its scripts, Designs and
						Assets, in a folder on your PC.
					</EmptyDescription>
				</EmptyHeader>
				<EmptySuggestions className="gap-1">
					<EmptySuggestion
						icon={NewProjectIcon}
						detail="Starts with an empty Place"
					>
						New Project
					</EmptySuggestion>
					<EmptySuggestion
						icon={OpenFolderIcon}
						detail="For a game you already have on this PC"
					>
						Open a folder
					</EmptySuggestion>
				</EmptySuggestions>
			</Empty>
		</App>
	);
}
