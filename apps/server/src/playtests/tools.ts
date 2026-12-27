import { spawn } from "node:child_process";
import type { Place, Playtest } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool, type ToolResult } from "../agents/agent";
import { processesNamed } from "../roblox/windows";
import { formatClock, type Playtests } from "./playtests";

// The user's own playtests: they play the published game in Roblox and write comments on the way. Playing it is theirs,
// but an agent can open and close the game for them, and read along.

const PLAYER = "RobloxPlayerBeta.exe";
const JOINS_WITHIN = 90_000;
const LEAVES_WITHIN = 12_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the computer does with the Roblox player. Tests have their own. */
export type PlayerSystem = {
	open(placeId: number): void;
	isOpen(): boolean;
	close(): void;
};

export const player: PlayerSystem = {
	open: (placeId) => {
		spawn(
			"rundll32.exe",
			["url.dll,FileProtocolHandler", `roblox://placeId=${Number(placeId)}`],
			{ detached: true, stdio: "ignore" },
		).unref();
	},
	isOpen: () => processesNamed(PLAYER).length > 0,
	// Like a click on its X, so the game still saves.
	close: () => {
		spawn("taskkill.exe", ["/IM", PLAYER], {
			stdio: "ignore",
			windowsHide: true,
		});
	},
};

export type PlaytestToolHost = {
	projectId: string;
	places(): Place[];
	/** Every new comment comes to this agent as a message, until the playtest is over. */
	follow(isOn: boolean): void;
	system?: PlayerSystem;
};

export function userPlaytestTool(
	playtests: Playtests,
	{ projectId, places, follow, system = player }: PlaytestToolHost,
): AgentTool {
	const own = () =>
		playtests.list().filter((playtest) => playtest.projectId === projectId);
	const running = () => own().find(({ endedAt }) => endedAt === null);
	const describe = async (
		playtest: Playtest,
		after: number,
	): Promise<ToolResult> => {
		const { id, title, comments, startedAt, endedAt } = playtest;
		const isOver = endedAt !== null;
		const parts = await playtests.toParts({
			id,
			title,
			comments: comments.slice(after).map((comment) => comment.id),
		});
		return {
			text: [
				isOver
					? "This playtest is over."
					: `The user is playing right now, for ${formatClock((Date.now() - startedAt) / 1000)} so far.`,
				`${comments.length} ${comments.length === 1 ? "comment" : "comments"}${after > 0 ? `, and this is what came after number ${after}` : ""}.`,
				...parts.flatMap((part) => (part.type === "text" ? part.text : [])),
			].join("\n"),
			pictures: parts.flatMap((part) =>
				part.type === "image"
					? [{ mediaType: part.mediaType, data: part.data }]
					: [],
			),
		};
	};
	return defineTool({
		name: "user_playtest",
		rare: "opens or closes the published game in Roblox for the user to play, and reads the comments they write while they play",
		description:
			"The user's own playtest: they play the published game in the Roblox app and write comments with F2 and F3. Only when they ask for it, because it takes over their screen. To test something yourself, use studio_playtest.",
		input: {
			do: z
				.enum(["start", "stop", "read", "list"])
				.describe(
					"start: opens the published game for the user. stop: closes it. read: the comments so far, with their pictures, also while they play. list: earlier playtests.",
				),
			place: z
				.string()
				.optional()
				.describe("For start: its name. Left out: where players start."),
			playtest: z
				.string()
				.optional()
				.describe(
					"For read: an id from list. Left out: the one that's running, or the last one.",
				),
			after: z
				.number()
				.int()
				.min(0)
				.optional()
				.describe("For read: only comments after this number."),
			follow: z
				.boolean()
				.optional()
				.describe(
					"For start and read: get each new comment as a message while they play, to work on it right away.",
				),
		},
		run: async ({
			do: what,
			place: wanted,
			playtest,
			after = 0,
			follow: on,
		}) => {
			const now = running();
			if (what === "list") {
				const all = own().slice(0, 20);
				return all.length === 0
					? "The user hasn't played this game yet."
					: all
							.map(
								({ id, title, comments, endedAt }) =>
									`- ${title} (${id}): ${comments} ${comments === 1 ? "comment" : "comments"}${endedAt === null ? ", running now" : ""}`,
							)
							.join("\n");
			}
			if (what === "read") {
				const id = playtest ?? now?.id ?? own()[0]?.id;
				if (!id || !own().some((one) => one.id === id)) {
					throw new Error(
						playtest
							? "This Project has no such playtest. `list` shows them."
							: "The user hasn't played this game yet.",
					);
				}
				if (on !== undefined) follow(on && now?.id === id);
				return describe(playtests.get(id), after);
			}
			if (what === "stop") {
				if (!now) return "The user isn't playing this game right now.";
				system.close();
				const giveUp = Date.now() + LEAVES_WITHIN;
				while (system.isOpen() && Date.now() < giveUp) await pause(300);
				if (system.isOpen()) {
					throw new Error(
						"Roblox is still open. It may ask the user something first.",
					);
				}
				playtests.gone(now.id);
				return own().some(({ id }) => id === now.id)
					? describe(playtests.get(now.id), 0)
					: "Closed. They only just began and wrote nothing, so it isn't kept.";
			}
			if (now) {
				if (on) follow(true);
				return "The user is playing this game already.";
			}
			const online = places().filter(({ placeId }) => placeId !== null);
			const found = wanted
				? online.find(({ name }) => name.toLowerCase() === wanted.toLowerCase())
				: (online.find(({ isStart }) => isStart) ?? online[0]);
			if (!found?.placeId) {
				throw new Error(
					wanted
						? `No place on Roblox is called “${wanted}”. There are: ${online.map(({ name }) => name).join(", ") || "none"}.`
						: "This Project has no place on Roblox yet. It has to be published first.",
				);
			}
			if (system.isOpen()) {
				throw new Error(
					"The user has another game open in Roblox. Ask them to close it first.",
				);
			}
			system.open(found.placeId);
			const giveUp = Date.now() + JOINS_WITHIN;
			while (Date.now() < giveUp) {
				await pause(1000);
				const begun = running();
				if (!begun) continue;
				if (on) follow(true);
				return `The user is in ${found.name} now, in the version that's published. ${on ? "Each comment comes to you as a message. End your turn." : "Read their comments with `read`."} (${begun.id})`;
			}
			throw new Error(
				"Roblox was asked to open the game, but nobody joined it within 90 seconds. Roblox may be updating, signed out, or not installed. Ask the user what they see.",
			);
		},
	});
}
