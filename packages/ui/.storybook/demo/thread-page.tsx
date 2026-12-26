import * as React from "react";
import { Button } from "../../src/components/button";
import { LiveCode } from "../../src/components/code-block";
import {
	ApprovalItem,
	ApprovalRequest,
	ComposerNotice,
} from "../../src/components/composer-notice";
import { Conversation } from "../../src/components/conversation";
import { Icon } from "../../src/components/icon";
import { AgentMessage, UserMessage } from "../../src/components/message";
import { Outcome, OutcomeItem } from "../../src/components/outcome";
import { DiffStat, Step, StepList } from "../../src/components/step";
import { StudioStatus } from "../../src/components/studio-status";
import { ThreadHeader } from "../../src/components/thread-header";
import { TokenUsage } from "../../src/components/usage";
import { useElapsed } from "../../src/hooks/use-elapsed";
import { formatDuration } from "../../src/lib/duration";
import {
	AssetIcon,
	CheckIcon,
	CodeIcon,
	CopyIcon,
	DeleteIcon,
	MoreIcon,
	PlaytestIcon,
	SearchIcon,
	SidePanelIcon,
} from "../../src/lib/icons";
import { App, type CurrentThread } from "./app";
import skyPc from "./art/sky-pc.svg";
import { safeZone, useArriving } from "./code";
import { SafeZoneEdited, SafeZonePlaced, ThreadHistory } from "./history";
import { ago } from "./layout";
import { MessageBox, type Sent } from "./message-box";
import { WelcomePanel } from "./welcome-panel";

const title = "Rebuild the lobby spawns and safe zone";
const code = safeZone.split("\n");
const start = Date.now();
const words = /\S+\s*/g;

/** A message that arrives word by word. */
function Arriving({ children }: { children: string }) {
	const { text } = useArriving(children, words, 45);
	return <AgentMessage streaming>{text}</AgentMessage>;
}

function useSent() {
	const [sent, setSent] = React.useState<
		(Sent & { steered: boolean; id: number })[]
	>([]);
	return {
		send: (message: Sent, steered: boolean) =>
			setSent((all) => [...all, { ...message, steered, id: Date.now() }]),
		messages: sent.map((message) => (
			<UserMessage
				key={message.id}
				steered={message.steered}
				images={message.images}
			>
				{message.text}
			</UserMessage>
		)),
	};
}

/** The window, header and side panel that every state of a Thread shares. */
function Page({
	thread,
	searching,
	studio = "ready",
	tokens = 48_200,
	claudeUsed,
	active = false,
	selected = false,
	defaultPanel = false,
	footer,
	children,
}: {
	thread: Omit<CurrentThread, "title">;
	searching?: boolean;
	studio?: React.ComponentProps<typeof StudioStatus>["state"];
	tokens?: number;
	claudeUsed?: number;
	active?: boolean;
	/** The Play button is selected in the Design. */
	selected?: boolean;
	/** Starts with the side panel open, when there's room beside the Thread. */
	defaultPanel?: boolean;
	footer: React.ReactNode;
	children: React.ReactNode;
}) {
	const [hasPanel, setHasPanel] = React.useState(
		() => defaultPanel && window.innerWidth >= 1200,
	);
	return (
		<App
			thread={{ title, ...thread }}
			claudeUsed={claudeUsed}
			active={active}
			searching={searching}
			header={
				<ThreadHeader title={title} branch="lobby-rework">
					<StudioStatus state={studio} className="mr-2" />
					<TokenUsage tokens={tokens} limit={200_000} />
					<Button variant="ghost" size="icon" aria-label="More">
						<Icon icon={MoreIcon} />
					</Button>
					{!hasPanel && (
						<Button
							variant="ghost"
							size="icon"
							aria-label="Show the side panel"
							onClick={() => setHasPanel(true)}
						>
							<Icon icon={SidePanelIcon} />
						</Button>
					)}
				</ThreadHeader>
			}
			panel={
				hasPanel && (
					<WelcomePanel
						active={active}
						selected={selected}
						onClose={() => setHasPanel(false)}
					/>
				)
			}
		>
			<Conversation footer={footer}>{children}</Conversation>
		</App>
	);
}

type Run = {
	lines: number;
	stage:
		| "editing"
		| "placing"
		| "placed"
		| "checking"
		| "checked"
		| "told"
		| "playtesting";
};
const order: Run["stage"][] = [
	"editing",
	"placing",
	"placed",
	"checking",
	"checked",
	"told",
	"playtesting",
];

/** A scripted agent, so the motion can be judged. */
function useScriptedRun(isPlaying: boolean, onQueueReached: () => void) {
	const [run, setRun] = React.useState<Run>({ lines: 6, stage: "editing" });
	const times = React.useRef<Partial<Record<Run["stage"], number>>>({});
	const reached = React.useRef(onQueueReached);
	reached.current = onQueueReached;

	React.useEffect(() => {
		if (!isPlaying) return;
		let isCurrent = true;
		const wait = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));
		const go = (stage: Run["stage"]) => {
			times.current[stage] = Date.now();
			setRun((current) => ({ ...current, stage }));
		};
		(async () => {
			await wait(1600);
			for (let lines = 7; lines <= code.length && isCurrent; lines++) {
				setRun((current) => ({ ...current, lines }));
				await wait(520);
			}
			await wait(500);
			for (const [stage, pause] of [
				["placing", 2600],
				["placed", 260],
				["checking", 1700],
				["checked", 300],
				["told", 2200],
			] as const) {
				if (!isCurrent) return;
				go(stage);
				await wait(pause);
			}
			if (!isCurrent) return;
			reached.current();
			await wait(700);
			if (isCurrent) go("playtesting");
		})();
		return () => {
			isCurrent = false;
		};
	}, [isPlaying]);

	const has = (stage: Run["stage"]) =>
		order.indexOf(run.stage) >= order.indexOf(stage);
	return { ...run, has, times: times.current };
}

export function WorkingPage({
	play = false,
	searching,
}: {
	play?: boolean;
	/** Starts with the command menu open. */
	searching?: boolean;
}) {
	const [isSelected, setIsSelected] = React.useState(true);
	const [queued, setQueued] = React.useState<Sent | undefined>({
		text: "Then playtest it with 8 players",
		images: [],
	});
	const [playtest, setPlaytest] = React.useState<Sent>();
	const { send, messages } = useSent();
	const run = useScriptedRun(play, () => {
		setPlaytest(queued);
		setQueued(undefined);
	});
	const isEditing = run.stage === "editing";

	return (
		<Page
			thread={{ status: "working", since: ago(134) }}
			searching={searching}
			active={play}
			selected={isSelected}
			defaultPanel
			footer={
				<MessageBox
					working
					defaultText="Make this bounce a little when someone hovers it"
					selection={{
						selected: isSelected,
						onRemove: () => setIsSelected(false),
					}}
					queued={queued}
					onQueuedChange={setQueued}
					onSend={(message, mode) => {
						if (mode === "queue") setQueued(message);
						else send(message, true);
					}}
				/>
			}
		>
			<ThreadHistory />
			<StepList>
				<Step
					icon={CodeIcon}
					status={isEditing ? "running" : "done"}
					verb={["Editing", "Edited"]}
					startedAt={start - 12_000}
					seconds={17}
					aside={<DiffStat added={run.lines} />}
					open={isEditing ? true : undefined}
					body={
						<LiveCode
							name="SafeZone.server.luau"
							code={code.slice(0, run.lines).join("\n")}
							firstLine={12}
						/>
					}
				>
					<code>SafeZone.server.luau</code>
				</Step>
				{run.has("placing") && (
					<SafeZonePlaced
						status={run.has("placed") ? "done" : "running"}
						startedAt={run.times.placing}
					/>
				)}
				{run.has("checking") && (
					<Step
						icon={CheckIcon}
						status={run.has("checked") ? "done" : "running"}
						verb={["Checking", "Checked"]}
						startedAt={run.times.checking}
						seconds={1}
					>
						3 scripts
					</Step>
				)}
			</StepList>
			{run.has("told") && (
				<Arriving>
					The safe zone is in: **48 studs** across, centered on the fountain.
					Nobody can take damage inside it.
				</Arriving>
			)}
			{playtest && (
				<UserMessage images={playtest.images}>{playtest.text}</UserMessage>
			)}
			{run.has("playtesting") && playtest && (
				<StepList className="mt-3.5">
					<Step
						icon={PlaytestIcon}
						status="running"
						verb={["Playtesting", "Playtested"]}
						startedAt={run.times.playtesting}
					>
						with 8 players in Studio
					</Step>
				</StepList>
			)}
			{messages}
		</Page>
	);
}

const asked = ago(48);

/** The agent wants to delete something, and waits for an answer. */
export function NeedsApprovalPage() {
	const [answer, setAnswer] = React.useState<"allowed" | "denied">();
	const [answeredAt, setAnsweredAt] = React.useState(0);
	const isDeleting = useElapsed(answeredAt, answer === "allowed") < 1.6;
	const { send, messages } = useSent();
	const reply = (next: "allowed" | "denied") => {
		setAnsweredAt(Date.now());
		setAnswer(next);
	};
	const isAsking = answer === undefined;
	const status = isAsking
		? "needs-you"
		: answer === "allowed" && isDeleting
			? "running"
			: "done";

	return (
		<Page
			thread={{
				status: isAsking ? "needs-you" : "working",
				since: isAsking ? asked : answeredAt,
				reason: isAsking
					? "Wants to delete 3 old shop signs in Studio"
					: undefined,
			}}
			active={!isAsking}
			footer={
				<MessageBox
					working
					isAnswer={isAsking}
					placeholder={
						isAsking ? "Or say what to do instead" : "Ask for a change"
					}
					above={
						isAsking && (
							<ApprovalRequest
								title="Delete 3 old shop signs from Studio?"
								reason="They stand inside the new safe zone, and the new shops have their own signs."
								onAllow={() => reply("allowed")}
								onAlwaysAllow={() => reply("allowed")}
								onDeny={() => reply("denied")}
							>
								<ApprovalItem icon={AssetIcon} detail="Workspace.Lobby.Signs">
									ShopSignPets
								</ApprovalItem>
								<ApprovalItem icon={AssetIcon} detail="Workspace.Lobby.Signs">
									ShopSignBoosts
								</ApprovalItem>
								<ApprovalItem icon={AssetIcon} detail="Workspace.Lobby.Signs">
									ShopSignOld
								</ApprovalItem>
							</ApprovalRequest>
						)
					}
					onSend={(message) => {
						if (isAsking) reply("denied");
						send(message, true);
					}}
				/>
			}
		>
			<ThreadHistory />
			<StepList>
				<SafeZoneEdited />
				<SafeZonePlaced status="done" />
				<Step
					icon={DeleteIcon}
					status={status}
					verb={["Deleting", answer === "denied" ? "Kept" : "Deleted"]}
					startedAt={isAsking ? asked : answeredAt}
					seconds={1}
				>
					3 old shop signs{isAsking ? ", once you allow it" : ""}
				</Step>
			</StepList>
			{messages}
			{answer === "allowed" && !isDeleting && (
				<Arriving>
					The old signs are gone, so nothing stands in the safe zone anymore.
				</Arriving>
			)}
			{answer === "denied" && messages.length === 0 && (
				<Arriving>
					I left the signs where they are. Players can still walk around them.
				</Arriving>
			)}
		</Page>
	);
}

/** Everything is done, and the results are one click away. A settled Thread is the same, just put away: a message brings it back. */
export function FinishedPage({ settled = false }: { settled?: boolean }) {
	const [resumedAt, setResumedAt] = React.useState<number>();
	const { send, messages } = useSent();
	return (
		<Page
			thread={
				resumedAt
					? { status: "working", since: resumedAt }
					: { status: "idle", since: ago(settled ? 432_000 : 9), settled }
			}
			active={Boolean(resumedAt)}
			tokens={61_900}
			defaultPanel
			footer={
				<MessageBox
					working={Boolean(resumedAt)}
					placeholder={
						settled && !resumedAt
							? "Send a message to bring this Thread back"
							: "Ask for another change"
					}
					onSend={(message) => {
						send(message, Boolean(resumedAt));
						setResumedAt((before) => before ?? Date.now());
					}}
				/>
			}
		>
			<ThreadHistory />
			<StepList>
				<SafeZoneEdited />
				<SafeZonePlaced status="done" />
				<Step
					icon={PlaytestIcon}
					status="done"
					verb={["Playtesting", "Playtested"]}
					seconds={64}
				>
					with 8 players in Studio
				</Step>
			</StepList>
			<AgentMessage>
				{[
					"The lobby is ready. All 8 test players spawned apart, and nobody took damage in the safe zone.",
					"",
					"- **Spawns:** 12 pads in a ring around the fountain",
					"- **Safe zone:** 48 studs across, with a soft glow at its edge",
					"- **Welcome screen:** designed for all sizes, and waiting for you to approve it",
				].join("\n")}
			</AgentMessage>
			<Outcome
				seconds={252}
				actions={
					<Button variant="ghost" size="icon-sm" aria-label="Copy the message">
						<Icon icon={CopyIcon} size={14} />
					</Button>
				}
			>
				<OutcomeItem image={<img src={skyPc} alt="" />}>
					Welcome screen
				</OutcomeItem>
				<OutcomeItem
					icon={CodeIcon}
					aside={<DiffStat added={16} removed={1} />}
				>
					2 scripts
				</OutcomeItem>
				<OutcomeItem icon={AssetIcon}>13 objects in Studio</OutcomeItem>
			</Outcome>
			{messages}
			{resumedAt && (
				<StepList className="mt-3.5">
					<Step
						icon={SearchIcon}
						status="running"
						verb={["Exploring", "Explored"]}
						startedAt={resumedAt}
					>
						the lobby
					</Step>
				</StepList>
			)}
		</Page>
	);
}

const closed = ago(35);

/** The agent can't reach Studio, so it waits. */
export function StudioClosedPage() {
	const [studio, setStudio] = React.useState<"closed" | "opening" | "open">(
		"closed",
	);
	const [openedAt, setOpenedAt] = React.useState(0);
	const { send, messages } = useSent();
	const isOpen = studio === "open";
	const isPlacing = useElapsed(openedAt, isOpen) < 2;

	return (
		<Page
			thread={{
				status: isOpen ? "working" : "waiting",
				since: isOpen ? openedAt : closed,
				reason: isOpen ? undefined : "Waiting for Studio",
			}}
			studio={isOpen ? "ready" : "crashed"}
			active={isOpen}
			footer={
				<MessageBox
					working
					above={
						!isOpen && (
							<ComposerNotice
								title="Studio closed"
								detail="The agent continues when it’s open again"
							>
								<Button
									variant="secondary"
									loading={studio === "opening"}
									onClick={() => {
										setStudio("opening");
										setTimeout(() => {
											setOpenedAt(Date.now());
											setStudio("open");
										}, 1800);
									}}
								>
									Open Studio
								</Button>
							</ComposerNotice>
						)
					}
					onSend={(message) => send(message, true)}
				/>
			}
		>
			<ThreadHistory />
			<StepList>
				<SafeZoneEdited />
				<SafeZonePlaced
					status={!isOpen ? "waiting" : isPlacing ? "running" : "done"}
					startedAt={isOpen ? openedAt : closed}
				/>
			</StepList>
			{messages}
		</Page>
	);
}

const limited = ago(190);
const resetsAt = start + 42 * 60_000;

/** The plan's limit is used up. The Thread picks up again by itself. */
export function UsageLimitPage() {
	const [queued, setQueued] = React.useState<Sent>();
	const waited = useElapsed(start);
	const left = formatDuration((resetsAt - start) / 1000 - waited);
	return (
		<Page
			thread={{
				status: "waiting",
				since: limited,
				reason: "Claude is out of usage until 18:00",
			}}
			claudeUsed={1}
			footer={
				<MessageBox
					placeholder="Write now, and it’s sent at 18:00"
					queued={queued}
					onQueuedChange={setQueued}
					above={
						<ComposerNotice
							title="Claude is out of usage"
							detail={`Continues by itself at 18:00, in ${left}`}
						>
							<Button variant="secondary">New Thread with Codex</Button>
						</ComposerNotice>
					}
					onSend={setQueued}
				/>
			}
		>
			<ThreadHistory />
			<StepList>
				<SafeZoneEdited />
				<SafeZonePlaced status="done" />
				<Step
					icon={PlaytestIcon}
					status="waiting"
					verb={["Playtesting", "Playtested"]}
					startedAt={limited}
				>
					with 8 players in Studio
				</Step>
			</StepList>
		</Page>
	);
}
