import type { UpdateEvent } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatExactDuration } from "@kubyx-studio/ui/lib/duration";
import { AlertIcon, CheckIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api } from "@/lib/api";

export type Update = {
	what: "rojo" | "rojo-plugin" | "fastsh" | "blender-mcp";
	/** Empty for something that belongs to no Project. */
	projectId: string;
	title: string;
	command: string;
	/** The name of the Project it runs in. */
	folder: string;
};

/** What a running update tells. */
type Listener = {
	onData: (event: UpdateEvent) => void;
	onError: (error: { message: string }) => void;
	onStopped: () => void;
};

const begin = ({ what, projectId }: Update, listener: Listener) =>
	what === "fastsh"
		? api.fastsh.install.subscribe(undefined, listener)
		: what === "blender-mcp"
			? api.blender.install.subscribe(undefined, listener)
			: api.roblox.runUpdate.subscribe({ id: projectId, what }, listener);

type State = { is: "running" | "done" | "failed"; seconds: number };

/** Runs an update, and shows what it says while it says it. Closing it stops the command. */
export function UpdateDialog({
	update,
	onClose,
}: {
	update: Update;
	onClose: () => void;
}) {
	const { what, projectId, title, command, folder } = update;
	const [text, setText] = React.useState("");
	const [state, setState] = React.useState<State>({
		is: "running",
		seconds: 0,
	});
	const [turn, setTurn] = React.useState(0);
	const [startedAt, setStartedAt] = React.useState(() => Date.now());
	const elapsed = useElapsed(startedAt, state.is === "running", 1000);
	const output = React.useRef<HTMLPreElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another turn runs it again.
	React.useEffect(() => {
		setText("");
		setStartedAt(Date.now());
		setState({ is: "running", seconds: 0 });
		let isOver = false;
		const fail = (message: string) => {
			if (isOver) return;
			isOver = true;
			setText((before) => `${before}${message}\n`);
			setState({ is: "failed", seconds: 0 });
		};
		const { unsubscribe } = begin(update, {
			onData: (event) => {
				if (event.type === "text") {
					setText((before) => (before + event.text).slice(-60_000));
					return;
				}
				isOver = true;
				setState({
					is: event.isDone ? "done" : "failed",
					seconds: event.seconds,
				});
				// It would begin again by itself otherwise.
				queueMicrotask(() => unsubscribe());
			},
			onError: (error) => fail(error.message),
			onStopped: () => fail("It stopped."),
		});
		return () => {
			isOver = true;
			unsubscribe();
		};
	}, [projectId, what, turn]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: new text moves it.
	React.useLayoutEffect(() => {
		output.current?.scrollTo({ top: output.current.scrollHeight });
	}, [text]);
	return (
		<Dialog
			open
			onOpenChange={onClose}
			title={title}
			initialFocus={false}
			className="w-160"
		>
			<pre
				ref={output}
				role="log"
				aria-label="What the command says"
				className="h-72 overflow-y-auto rounded-2xl bg-[#111014] px-4 py-3.5 font-mono text-xs/relaxed [overflow-wrap:anywhere] whitespace-pre-wrap select-text"
			>
				<span className="text-soft">
					{folder && `${folder} > `}
					<span className="text-foreground">{command}</span>
					{"\n"}
				</span>
				<span className="text-muted-foreground">{text}</span>
				{state.is === "running" && (
					<span className="bg-lavender inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse" />
				)}
			</pre>
			<footer className="flex items-center gap-2.5">
				{state.is === "running" ? (
					<>
						<PixelIcon name="working" />
						<span className="text-muted-foreground flex-1 text-xs tabular-nums">
							Running, {formatExactDuration(elapsed)}
						</span>
						<Button variant="secondary" onClick={onClose}>
							Stop
						</Button>
					</>
				) : (
					<>
						<Icon
							icon={state.is === "done" ? CheckIcon : AlertIcon}
							size={15}
							className={
								state.is === "done" ? "text-success" : "text-destructive"
							}
						/>
						<span className="text-muted-foreground flex-1 text-xs tabular-nums">
							{state.is === "done"
								? `Done in ${formatExactDuration(Math.max(1, state.seconds))}`
								: "It didn’t work. What the command said is above."}
						</span>
						{state.is === "failed" && (
							<Button variant="secondary" onClick={() => setTurn(turn + 1)}>
								Try again
							</Button>
						)}
						<Button onClick={onClose}>Close</Button>
					</>
				)}
			</footer>
		</Dialog>
	);
}
