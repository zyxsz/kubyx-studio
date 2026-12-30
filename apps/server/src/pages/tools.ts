import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { COLUMN, LOOK } from "./frame";
import type { PageRoom } from "./room";

/** How the step learns which page it showed. */
export const shownPage = (id: string, height: number) =>
	`[Page: ${id}, ${height} px]`;
export const SHOWN_PAGE = /\n*\[Page: ([\da-f-]{36}), (\d+) px\]\s*$/;

export const pageTools = (room: PageRoom, project: string): AgentTool[] => [
	defineTool({
		name: "page_check",
		description: `Draws a page of HTML before the user sees it. Gives back a picture, its height, errors and an id for page_show.

The page is yours: HTML, CSS, SVG, canvas, WebGL, scripts, animation, libraries from https addresses. It becomes part of the conversation, ${COLUMN} px wide and narrower in a small window, directly on the app's dark background. So html, body and the outermost element have no background, outer card, border, side padding or banner title, and widths are fluid. Its content decides the height: no vh, no height:100% on body, fixed pixels for charts and canvases. A box with a background of its own gets 16 px of padding and var(--radius).
Theme variables on :root, so it belongs here: --background, --foreground, --card, --popover, --primary, --secondary, --muted, --accent (most with -foreground), --border, --ring, --success, --warning, --destructive, --info, --code-background, --chart-1 to --chart-6, --radius, --font-sans, --font-mono. Only font and colors are set. What the subject brings along, such as the game's own colors and pictures, keeps its look.
Put styles and scripts inline. Pictures (up to 6 MB) and films (.mp4 or .webm, up to 200 MB, such as a recorded playtest) from this PC work by their whole path in src, and in quotes in a script, such as a list of them. A path that a script puts together from pieces can't be found. They don't count for the length of the page, which is at most 600,000 letters. An element with \`data-choose="words"\` puts those words into the user's message box when it's clicked, for when there's something to pick. One with \`data-open="model:fox?variant=blue&animation=Walk&frame=12&view=side"\` or \`data-open="design:shop?variant=grid&device=phone"\` opens that 3D model or Design beside the conversation when it's clicked, set to just that: put one wherever the page talks about something the user can look at there. Everything after the id can be left out.

${LOOK}`,
		input: {
			html: z.string().optional(),
			path: z
				.string()
				.max(500)
				.optional()
				.describe(
					"Or an HTML file. Better for a long page you'll change again. Write it to the temp folder of this PC, never into the Project.",
				),
			width: z
				.number()
				.int()
				.min(280)
				.max(1600)
				.optional()
				.describe(`${COLUMN} if left out. About 380 to see it small.`),
		},
		run: async ({ html, path, width }) => {
			const { id, seen, lines, missing, picture } = await room.check(
				{ html, path },
				project,
				width,
			);
			const errors = lines.filter(({ level }) => level === "error");
			const said = lines.filter(
				({ level }) => level === "log" || level === "warn",
			);
			return {
				text: [
					errors.length > 0
						? `**It has errors, so it can't be shown yet:**\n${errors.map(({ text }) => `- ${text}`).join("\n")}`
						: `Its id is \`${id}\`. The user doesn't see it yet.`,
					`${seen.width} × ${seen.height} px.`,
					missing.length > 0 && `Couldn't be loaded: ${missing.join(", ")}`,
					said.length > 0 &&
						`Console:\n${said
							.slice(0, 10)
							.map(({ text }) => `- ${text}`)
							.join("\n")}`,
				]
					.filter(Boolean)
					.join("\n\n"),
				pictures: [picture],
				isFailure: errors.length > 0,
			};
		},
	}),
	defineTool({
		name: "page_show",
		description:
			"Shows the user a page you checked, right in the conversation, where it stays and keeps working. Don't announce it or repeat in a message what's on it.",
		input: {
			page: z.string().max(60).describe("The id from page_check."),
			title: z
				.string()
				.trim()
				.min(1)
				.max(80)
				.describe("What it shows, in the language of the app."),
		},
		run: async ({ page }) => {
			const height = await room.keep(page);
			return `The user sees it now.\n\n${shownPage(page, height)}`;
		},
	}),
];
