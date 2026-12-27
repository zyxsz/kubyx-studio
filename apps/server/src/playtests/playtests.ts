import type {
	Place,
	Playtest,
	PlaytestComment,
	PlaytestRef,
	PlaytestSummary,
	Upload,
} from "@kubyx-studio/api/contract";
import type { MessagePart } from "../agents/agent";
import type { Attachments } from "../attachments";
import { newId, type Store } from "../store";
import { followLog, type LogEvent } from "./log";

/** Between two places of a game, or while Roblox reconnects, it's still the same playtest. */
const GAP = 20_000;
/** Joined by accident, and nothing was written down. */
const TOO_SHORT = 15_000;
const MAX_OUTPUT = 200;

export type PlaytestHost = {
	changed(): void;
	places(): Place[];
	/** What was played: the published version, and the state of the Project's files. */
	about(place: Place): Promise<Pick<Playtest, "version" | "branch" | "commit">>;
	/** A better name, once there's something to name it by. */
	title(projectId: string, text: string): Promise<string | undefined>;
	/** Something new was written down while they play. */
	commented?(playtest: Playtest, comment: PlaytestComment): void;
	ended?(playtest: Playtest): void;
};

export const formatClock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const nameOf = (place: Place, at: number) =>
	`${place.name}, ${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;

/** Every time the user played one of their own games, and what they wrote down meanwhile. */
export class Playtests {
	readonly #all = new Map<string, Playtest>();
	#activeId: string | undefined;
	#leaving: ReturnType<typeof setTimeout> | undefined;
	#leftAt: number | undefined;
	#checking: ReturnType<typeof setInterval> | undefined;
	#stop = () => {};

	private constructor(
		private readonly store: Store,
		private readonly attachments: Attachments,
		private readonly host: PlaytestHost,
		private readonly gap: number,
	) {}

	static async open(
		store: Store,
		attachments: Attachments,
		host: PlaytestHost,
		/** Where Roblox keeps its logs. Without it, nothing is tracked. */
		logs?: string,
		gap = GAP,
	) {
		const playtests = new Playtests(store, attachments, host, gap);
		for (const saved of await store.playtests()) {
			playtests.#all.set(saved.id, saved);
			// The app closed meanwhile. If the game is still open, its log brings it back.
			if (saved.endedAt === null) {
				const last = saved.comments.at(-1)?.at ?? saved.startedAt;
				playtests.#save({ ...saved, endedAt: Math.max(last, saved.seenAt) });
			}
		}
		if (logs) {
			playtests.#stop = followLog(logs, (event, client) =>
				playtests.hear(event, client),
			);
		}
		return playtests;
	}

	close() {
		this.#stop();
		clearTimeout(this.#leaving);
		clearInterval(this.#checking);
	}

	list(): PlaytestSummary[] {
		return [...this.#all.values()]
			.sort((a, b) => b.startedAt - a.startedAt)
			.map(({ comments, output, ...playtest }) => ({
				...playtest,
				comments: comments.length,
				pictures: comments.filter(({ image }) => image).length,
				problems: output.filter(({ level }) => level !== "info").length,
			}));
	}

	get(id: string) {
		const playtest = this.#all.get(id);
		if (!playtest) throw new Error("This playtest no longer exists.");
		return playtest;
	}

	#save(playtest: Playtest) {
		this.#all.set(playtest.id, playtest);
		void this.store.savePlaytest(playtest);
		this.host.changed();
	}

	#change(id: string, change: Partial<Playtest>) {
		const playtest = this.#all.get(id);
		if (playtest) this.#save({ ...playtest, ...change });
	}

	// Following the game

	hear(event: LogEvent, clientVersion = "") {
		const active = this.#activeId && this.#all.get(this.#activeId);
		if (event.type === "join") {
			const place = this.#placeOf(event.placeId);
			if (place) this.#join(place, event, clientVersion);
			else if (active) this.#end(event.at);
			return;
		}
		if (!active) return;
		if (event.type === "leave") {
			clearTimeout(this.#leaving);
			const { at } = event;
			this.#leftAt = at;
			this.#leaving = setTimeout(() => this.#end(at), this.gap);
		} else if (event.type === "quit") {
			this.#end(this.#leftAt ?? event.at);
		} else if (event.type === "server") {
			this.#change(active.id, { serverVersion: event.version });
		} else if (event.type === "output") {
			this.#hearOutput(active, event);
		}
	}

	#placeOf(placeId: number) {
		return this.host.places().find((place) => place.placeId === placeId);
	}

	#join(
		place: Place,
		{ at, serverId, placeId }: Extract<LogEvent, { type: "join" }>,
		clientVersion: string,
	) {
		clearTimeout(this.#leaving);
		this.#leftAt = undefined;
		const active = this.#activeId && this.#all.get(this.#activeId);
		const stop = { name: place.name, placeId, serverId, at };
		if (active && active.universeId === place.universeId) {
			const isKnown = active.stops.at(-1)?.serverId === serverId;
			if (!isKnown) this.#change(active.id, { stops: [...active.stops, stop] });
			return;
		}
		if (active) this.#end(at);
		// The app was closed for a moment while the game went on.
		const before = [...this.#all.values()].find(({ stops }) =>
			stops.some((other) => other.serverId === serverId && other.at === at),
		);
		const playtest: Playtest = before
			? { ...before, endedAt: null }
			: {
					id: newId(),
					projectId: place.projectId,
					title: nameOf(place, at),
					isNamed: false,
					placeId,
					universeId: place.universeId,
					placeName: place.name,
					stops: [stop],
					version: null,
					branch: null,
					commit: null,
					clientVersion,
					serverVersion: null,
					startedAt: at,
					endedAt: null,
					seenAt: Date.now(),
					comments: [],
					output: [],
				};
		this.#activeId = playtest.id;
		this.#save(playtest);
		clearInterval(this.#checking);
		this.#checking = setInterval(
			// How long it lasted, in case the app closes first.
			() => this.#change(playtest.id, { seenAt: Date.now() }),
			15_000,
		);
		this.#checking.unref?.();
		if (before) return;
		void this.host
			.about(place)
			.then((about) => this.#change(playtest.id, about))
			.catch(() => {});
	}

	/** The game's window is gone. When Roblox crashes, its log doesn't say so. */
	gone(id: string) {
		if (id === this.#activeId) this.#end(this.#leftAt ?? Date.now());
	}

	#end(at: number) {
		clearTimeout(this.#leaving);
		this.#leftAt = undefined;
		clearInterval(this.#checking);
		const active = this.#activeId && this.#all.get(this.#activeId);
		this.#activeId = undefined;
		if (!active) return;
		const { id, startedAt, comments, projectId, isNamed } = active;
		if (comments.length === 0 && at - startedAt < TOO_SHORT) {
			this.host.ended?.(active);
			void this.remove(id);
			return;
		}
		this.#change(id, { endedAt: Math.max(startedAt, at) });
		this.host.ended?.(this.get(id));
		const text = comments.map((comment) => comment.text).filter(Boolean);
		if (isNamed || text.length === 0) return;
		void this.host
			.title(projectId, text.join("\n\n"))
			.then((title) => {
				// The user may have named it meanwhile.
				if (title && !this.#all.get(id)?.isNamed) this.#change(id, { title });
			})
			.catch(() => {});
	}

	#hearOutput(
		{ id, output, startedAt }: Playtest,
		{ at, level, text }: Extract<LogEvent, { type: "output" }>,
	) {
		const known = output.findIndex(
			(other) => other.text === text && other.level === level,
		);
		const before = output[known];
		if (!before && output.length >= MAX_OUTPUT) return;
		this.#change(id, {
			output: before
				? output.with(known, { ...before, times: before.times + 1 })
				: [
						...output,
						{ second: seconds(startedAt, at), level, text, times: 1 },
					],
		});
	}

	// What the user does with it

	async comment({
		id,
		at,
		text,
		image,
	}: {
		id: string;
		at: number;
		text: string;
		image?: Upload;
	}) {
		const { startedAt } = this.get(id);
		const [saved] = image ? await this.attachments.save([image]) : [];
		const { comments, stops } = this.get(id);
		const comment: PlaytestComment = {
			id: newId(),
			at,
			second: seconds(startedAt, at),
			placeName:
				stops.findLast((stop) => stop.at <= at)?.name ?? stops[0]?.name ?? "",
			text,
			image: saved ?? null,
		};
		this.#change(id, { comments: [...comments, comment] });
		this.host.commented?.(this.get(id), comment);
	}

	editComment(id: string, commentId: string, text: string) {
		const { comments } = this.get(id);
		this.#change(id, {
			comments: comments.map((comment) =>
				comment.id === commentId ? { ...comment, text } : comment,
			),
		});
	}

	async removeComment(id: string, commentId: string) {
		const { comments } = this.get(id);
		const gone = comments.find((comment) => comment.id === commentId);
		this.#change(id, {
			comments: comments.filter((comment) => comment !== gone),
		});
		// An issue may still show it.
		if (gone?.image) {
			await this.attachments.remove(await this.store.unused([gone.image.id]));
		}
	}

	rename(id: string, title: string) {
		this.get(id);
		this.#change(id, { title, isNamed: true });
	}

	async remove(id: string) {
		const playtest = this.#all.get(id);
		if (!playtest) return;
		if (this.#activeId === id) this.#activeId = undefined;
		this.#all.delete(id);
		await this.store.deletePlaytest(id);
		this.host.changed();
		await this.attachments.remove(
			await this.store.unused(
				playtest.comments.flatMap(({ image }) => image?.id ?? []),
			),
		);
	}

	/** Everything an agent needs to act on the comments, each with its picture right after it. */
	async toParts(ref: PlaytestRef): Promise<MessagePart[]> {
		const playtest = this.#all.get(ref.id);
		if (!playtest) {
			return [
				{
					type: "text",
					text: `(I attached the playtest “${ref.title}”, but it was deleted.)`,
				},
			];
		}
		const { stops, startedAt, endedAt, version, branch, commit } = playtest;
		const chosen = playtest.comments.filter(({ id }) =>
			ref.comments.includes(id),
		);
		const images = new Map(
			(
				await this.attachments.load(chosen.flatMap(({ image }) => image ?? []))
			).map((image) => [image.id, image]),
		);
		const hasStops = new Set(stops.map(({ name }) => name)).size > 1;
		const facts = [
			`place ${playtest.placeId}`,
			version && `published version ${version}`,
			commit &&
				`the Project was at commit ${commit}${branch ? ` on ${branch}` : ""}`,
			endedAt && `played for ${formatClock(seconds(startedAt, endedAt))}`,
		].filter(Boolean);
		const parts: MessagePart[] = [
			{
				type: "text",
				text: `\n\nI attached a playtest: “${playtest.title}”. Its id is ${playtest.id}. I played ${playtest.placeName} on Roblox (${facts.join(", ")}), and wrote this down while playing. What I played is the published game, so the files here may already be ahead of it. The time is how long after joining it was.\n`,
			},
		];
		for (const comment of chosen) {
			// Its number in the whole playtest, so issues can point at it.
			const index = playtest.comments.indexOf(comment);
			const { second, placeName, text, image } = comment;
			const picture = image && images.get(image.id);
			const where = hasStops ? ` in ${placeName}` : "";
			parts.push({
				type: "text",
				text: `\n${index + 1}. At ${formatClock(second)}${where}: ${text || "(only a picture)"}${picture ? "\nThe part of the screen I mean:" : ""}`,
			});
			if (picture) {
				parts.push({
					type: "image",
					name: `Comment ${index + 1}`,
					mediaType: picture.mediaType,
					data: picture.data,
				});
			}
		}
		if (chosen.length > 0) {
			parts.push({
				type: "text",
				text: `\n\n(If you make issues from these comments, link them: "playtest": {"id": "${playtest.id}", "comments": [${playtest.comments.indexOf(chosen[0] as PlaytestComment) + 1}]} in issue_create.)`,
			});
		}
		const problems = playtest.output
			.filter(({ level }) => level !== "info")
			.slice(0, 30);
		if (problems.length > 0) {
			parts.push({
				type: "text",
				text: `\n\nWarnings and errors my Roblox client wrote down meanwhile. They may have nothing to do with the comments:\n${problems
					.map(
						({ second, level, text, times }) =>
							`- ${formatClock(second)} ${level}: ${text}${times > 1 ? ` (${times} times)` : ""}`,
					)
					.join("\n")}`,
			});
		}
		return parts;
	}
}

const seconds = (from: number, to: number) =>
	Math.max(0, Math.round((to - from) / 1000));
