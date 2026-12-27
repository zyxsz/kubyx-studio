import type { Approval, Item } from "@kubyx-studio/api/contract";
import * as React from "react";
import {
	alertsBetween,
	type Before,
	isActive,
	type ThreadAlert,
	toPlainLine,
	toRequestLine,
} from "./alerts";
import { api } from "./api";
import { notifyUser } from "./desktop";
import { useOverview, useThreads } from "./overview";
import { playSound } from "./sounds";
import { formatReset } from "./time";

// Windows' own notifications, for whoever isn't looking at the app: an agent asks, a Thread is over, or an agent has
// something to say. Inside the app, `thread-news.ts` says the same.

/** What's in a Thread right now. */
const look = (id: string) =>
	new Promise<{ items: Item[]; approval: Approval | null } | null>(
		(resolve) => {
			const end = (
				found: { items: Item[]; approval: Approval | null } | null,
			) => {
				clearTimeout(timer);
				unsubscribe();
				resolve(found);
			};
			const timer = setTimeout(() => end(null), 4000);
			const { unsubscribe } = api.thread.watch.subscribe(
				{ id },
				{
					onData: (event) => event.type === "all" && end(event),
					onError: () => end(null),
				},
			);
		},
	);

/** Another message, or a sub-agent that just finished, may start the agent again right away. */
const SETTLES = 1500;

/** Tells the user about their Threads while they're in another program, or while the window is closed. */
export function useThreadAlerts() {
	const threads = useThreads();
	const { projects, settings } = useOverview();
	const latest = React.useRef({ threads, projects, settings });
	latest.current = { threads, projects, settings };
	const before = React.useRef<Before>(null);
	const told = React.useRef<Map<string, string | undefined>>(null);
	const timers = React.useRef(new Set<ReturnType<typeof setTimeout>>());

	const tell = React.useEffectEvent(async ({ id, kind }: ThreadAlert) => {
		const find = () => latest.current.threads.find((one) => one.id === id);
		const thread = find();
		const { notifiesAsks, notifiesDone, doneSound, askSound } =
			latest.current.settings;
		if (!thread) return;
		const hasSound =
			kind === "finished"
				? doneSound && !isActive(thread.status)
				: kind === "asks" && askSound && thread.status === "needs-you";
		if (hasSound) playSound(kind === "asks" ? "ask" : "done");
		if (document.hasFocus()) return;
		if (kind === "asks" ? !notifiesAsks : !notifiesDone) return;
		// Its status changed again meanwhile, so there's nothing to say anymore.
		const isStill = () => {
			const now = find();
			return (
				now?.status === thread.status && now.statusSince === thread.statusSince
			);
		};
		const project = latest.current.projects.find(
			(one) => one.id === thread.projectId,
		)?.name;
		const { title } = thread;
		// A sub-agent is shown beside the Thread it works for.
		const to = { thread: thread.parentId ?? id };
		if (kind === "limit") {
			return notifyUser({
				title,
				line: "The usage limit is reached",
				text: thread.resumeAt
					? `It goes on by itself at ${formatReset(thread.resumeAt)}.`
					: undefined,
				...to,
			});
		}
		const found = await look(id);
		if (!isStill() || document.hasFocus()) return;
		if (kind === "asks") {
			return notifyUser({
				title,
				line:
					found?.approval?.request.type === "question" ||
					found?.approval?.request.type === "image-model"
						? "Has a question for you"
						: "Needs your OK",
				text: found?.approval
					? toPlainLine(toRequestLine(found.approval))
					: undefined,
				isSilent: hasSound,
				...to,
			});
		}
		const last = found?.items.findLast(
			({ kind }) => kind === "agent" || kind === "notice",
		);
		const hasFailed =
			last?.kind === "notice" &&
			(last.notice === "failed" || last.notice === "signed-out");
		// The user stopped it, so they know.
		if (kind === "ended" && !hasFailed) return;
		return notifyUser({
			title,
			line: hasFailed
				? "Stopped because something went wrong"
				: project
					? `Finished in ${project}`
					: "Finished",
			text:
				last?.kind === "agent"
					? toPlainLine(last.text)
					: hasFailed
						? last.detail && toPlainLine(last.detail)
						: undefined,
			isSilent: hasSound,
			...to,
		});
	});

	React.useEffect(() => {
		const known = before.current;
		before.current = new Map(
			threads.map(({ id, status, reason }) => [id, { status, reason }]),
		);
		if (!known) return;
		for (const alert of alertsBetween(known, threads)) {
			const timer = setTimeout(
				() => {
					timers.current.delete(timer);
					void tell(alert);
				},
				alert.kind === "asks" ? 0 : SETTLES,
			);
			timers.current.add(timer);
		}
	}, [threads]);
	React.useEffect(() => {
		const all = timers.current;
		return () => {
			for (const timer of all) clearTimeout(timer);
		};
	}, []);

	// What an agent wanted to be noticed.
	React.useEffect(() => {
		const known = told.current;
		told.current = new Map(threads.map(({ id, alert }) => [id, alert?.id]));
		if (!known || document.hasFocus()) return;
		for (const { id, title, alert } of threads) {
			if (!alert || known.get(id) === alert.id) continue;
			void notifyUser({
				title: alert.title,
				line: alert.text,
				text: title,
				thread: id,
			});
		}
	}, [threads]);
}
