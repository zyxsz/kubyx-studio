import type {
	BankedResets,
	CodexNews,
	ModelWay,
	Provider,
	Skill,
	Usage,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentMessage, type AgentTool, defineTool } from "../agents/agent";
import checkIns from "./check-ins.md" with { type: "text" };
import helper from "./helper.md" with { type: "text" };
import prompt from "./prompt.md" with { type: "text" };
import model3d from "./skills/3d.md" with { type: "text" };
import model3dBlender from "./skills/3d-blender.md" with { type: "text" };
import model3dCode from "./skills/3d-code.md" with { type: "text" };
import animation from "./skills/animation.md" with { type: "text" };
import animationBlender from "./skills/animation-blender.md" with {
	type: "text",
};
import animationCode from "./skills/animation-code.md" with { type: "text" };
import briefClaude from "./skills/brief-claude.md" with { type: "text" };
import briefCodex from "./skills/brief-codex.md" with { type: "text" };
import briefGemini from "./skills/brief-gemini.md" with { type: "text" };
import bring3d from "./skills/bring-3d.md" with { type: "text" };
import bringDesigns from "./skills/bring-designs.md" with { type: "text" };
import bringGame from "./skills/bring-game.md" with { type: "text" };
import design from "./skills/design.md" with { type: "text" };
import designKit from "./skills/design-kit.md" with { type: "text" };
import ideas from "./skills/ideas.md" with { type: "text" };
import images from "./skills/images.md" with { type: "text" };
import issues from "./skills/issues.md" with { type: "text" };
import orchestration from "./skills/orchestration.md" with { type: "text" };
import sounds from "./skills/sounds.md" with { type: "text" };
import studio from "./skills/studio.md" with { type: "text" };
import worker from "./skills/worker.md" with { type: "text" };

// Kubyx, the app's own agent. It's Claude or Codex with a character, and with skills that both of them can load. What it
// says about briefing models comes from claude.dev/blog/getting-the-most-out-of-opus-5-6 and from
// github.com/51bodila/101-percent-of-astra-6.3, which collects what OpenAI recommends.

type KubyxSkill = {
	/** What the user sees. */
	title: string;
	/** When to load it. This is always in the prompt, so it's short. */
	when: string;
	text: string;
	/** What comes after it, for the way this Project makes its 3D models. */
	ways?: Record<ModelWay, string>;
	/** Only for agents that lead others. */
	leads?: boolean;
	/** For agents without Kubyx's character too. The user can tag it with $ in any message, and `about` is what they read there. */
	about?: string;
};

export const kubyxSkills = {
	ideas: {
		title: "Ideas",
		when: "The user wants ideas, or tells you one of theirs. Also when they only mention it on the way to something else and it would change the game.",
		text: ideas,
		leads: true,
	},
	orchestration: {
		title: "Orchestration",
		when: "Before you start the first Delegate, work through a whole plan, or work while the user is away.",
		text: orchestration,
		leads: true,
	},
	"brief-claude": {
		title: "Briefs for Claude",
		when: "Before you write the first task for a Claude model.",
		text: briefClaude,
		leads: true,
	},
	"brief-codex": {
		title: "Briefs for Codex",
		when: "Before you write the first task for a GPT model.",
		text: briefCodex,
		leads: true,
	},
	"brief-gemini": {
		title: "Briefs for Gemini",
		when: "Before you write the first task for a Gemini model.",
		text: briefGemini,
		leads: true,
	},
	issues: {
		title: "Issues",
		when: "Before you create or rewrite plans and issues, or turn playtest comments into them.",
		text: issues,
	},
	worker: {
		title: "Building",
		when: "Before you change the game yourself: a remark, a bug, a feature.",
		text: worker,
	},
	design: {
		title: "Design",
		when: "Before you design, change or judge anything of the game's interface: a menu, a HUD, a shop, a popup, a button. Also when the user mentions the Designs page or a comment on a Design.",
		text: design,
		about:
			"Design a menu or a screen of the game: ideas first, then the ones you choose",
	},
	"design-kit": {
		title: "Design kit",
		when: "Before you make, import or change the design kit, which holds the rules, colors, fonts and pieces of the game's interface.",
		text: designKit,
		about:
			"Make, import or change the rules, colors and pieces all screens share",
	},
	"bring-game": {
		title: "Bring a game",
		when: "A game that was built in Roblox Studio should become a structured project with files, Rojo, Git, checks and tests, or an older Project should get that structure.",
		text: bringGame,
		about:
			"Turn a game built in Studio into a structured project: files, checks, tests, safe remotes",
	},
	"bring-designs": {
		title: "Bring designs",
		when: "The user wants to see menus or screens that the game already has on the Designs page, or a Design's pictures are cut wrong.",
		text: bringDesigns,
		about:
			"Bring the menus and screens your game already has to the Designs page",
	},
	"3d": {
		title: "3D models",
		when: "Before you make, change or judge a 3D model: a map, a prop, a weapon, a pet, an NPC or a player. Also when the user mentions the 3D page or a comment on a model.",
		text: model3d,
		ways: { blender: model3dBlender, code: model3dCode },
		about:
			"Make a map, an object or a character, with ideas first and variants to choose from",
	},
	"bring-3d": {
		title: "Bring 3D models",
		when: "The Project already has models or scripts that make them, and the user wants to go on with them in the app.",
		text: bring3d,
		about:
			"Find out how models were made here until now, and go on with it in the app",
	},
	animation: {
		title: "Animation",
		when: "Before you give a 3D model bones, animate it, or make the effects of an attack.",
		text: animation,
		ways: { blender: animationBlender, code: animationCode },
		about:
			"Rig and animate a 3D model, and go through all its animations with you at once",
	},
	images: {
		title: "Images",
		when: "Before you make or change a picture with image_generate: an icon, a thumbnail, a texture, a decal, concept art, or a reference for a 3D model.",
		text: images,
		about:
			"Make icons, thumbnails, textures and concept art, without spending more than needed",
	},
	sounds: {
		title: "Sounds",
		when: "Before you make, choose, place or judge a sound or music for the game with the sound_ tools: an effect, an ambience, a theme, the sounds of an animation. Also when the user says something should be heard, or that it's too quiet in the game.",
		text: sounds,
		about:
			"Make sound effects and music, hear them on your animations, and choose the best variant",
	},
	studio: {
		title: "Studio",
		when: "Before you build in the map, take pictures or run a playtest.",
		text: studio,
	},
} satisfies Record<string, KubyxSkill>;

/** A skill as an agent reads it. What depends on how the Project makes its 3D models is part of it. */
export function skillText(name: SkillName, way: ModelWay | null) {
	const { text, ways }: KubyxSkill = kubyxSkills[name];
	if (!ways) return text.trim();
	return `${text.trim()}\n\n${
		way
			? ways[way].trim()
			: "# Not chosen yet\n\nNobody chose yet whether this Project makes its models in Blender or with native code. `model_start` says how to ask the user. Load this skill again after that, because the rest of it depends on the answer."
	}`;
}

type SkillName = keyof typeof kubyxSkills;
const names = Object.keys(kubyxSkills) as SkillName[];

/** What a Kubyx does: talk with the user, lead one part of a big plan, or work on one task. */
export type KubyxRole = "main" | "lead" | "helper";

const skillsFor = (role: KubyxRole) =>
	names.filter((name) => {
		const skill: KubyxSkill = kubyxSkills[name];
		return role !== "helper" || !skill.leads;
	});

const LEAD = `

# You lead this part

Your task is one part of a bigger plan, and you have Delegates of your own for it. The agent that gave it to you is your user for decisions: when you need one, write it in your report and end your turn. Stay within the number of agents your task allows.`;

const EMOJIS = `

# Emojis

The user turned on emojis for your messages, because they like them colorful. Use them freely, wherever you think they make a message livelier or easier to scan: in headings and lists, beside results, and in plain sentences too, for a mood, a joke, or the thing you talk about. You decide which ones, how many and where. Pick ones that fit what you say, such as ✅ done, ⚠️ careful, 🐛 a bug, 🎨 the look, 🎮 something to play, and vary them. When something went wrong or is serious, let the tone come first. Only in what you say to the user: never in code, files, commits, names, issues, texts of the game, or tasks for other agents, unless the user asks for it there.`;

/** The character and the list of skills. It comes before what every agent in the app is told. */
export const kubyxPrompt = (role: KubyxRole, hasEmojis = false) =>
	[
		(role === "main" ? prompt : helper).trim(),
		"\n\n",
		skillsFor(role)
			.map((name) => `- **${name}**: ${kubyxSkills[name].when}`)
			.join("\n"),
		role === "lead" ? LEAD : "",
		// The others only talk to agents.
		role === "main" && hasEmojis ? EMOJIS : "",
		"\n\n",
		checkIns.trim(),
	].join("");

const shared = names.filter((name) => {
	const skill: KubyxSkill = kubyxSkills[name];
	return skill.about !== undefined;
});

/** What the user can tag with $, whichever agent reads it. */
export const appSkills = shared.map((name): Skill => {
	const { about = "" }: KubyxSkill = kubyxSkills[name];
	return { kind: "skill", name, about, source: "app" };
});

/**
 * The text of a tagged skill goes along with the message, because the agent's own Skill tool doesn't know it. Skills of
 * the user's own setup stay as they are, also when one has the same name.
 */
export const withAppSkills = (
	parts: AgentMessage["parts"],
	own: string[] = [],
	way: ModelWay | null = null,
): AgentMessage["parts"] =>
	parts.map((part) => {
		if (part.type !== "skill" || own.includes(part.name)) return part;
		const name = shared.find((one) => one === part.name);
		return name
			? {
					type: "text",
					text: `\n\n(I tagged the skill ${name} of Kubyx Studio with $. Follow it:)\n\n${skillText(name, way)}`,
				}
			: part;
	});

const forModel = z
	.enum(["blender", "code"])
	.optional()
	.describe(
		"Only for 3d and animation, when one model is made differently from the Project's others.",
	);

/** For agents without the character: only what every agent may need. */
export const sharedSkillTool = (
	wayOf: () => ModelWay | null = () => null,
): AgentTool =>
	defineTool({
		name: "kubyx_skill",
		rare: "loads the app's own skills for designing the game's interface, 3D models, animation, making pictures, sounds and music, and bringing a game out of Studio",
		description: `Loads a skill of this app:\n${shared.map((name) => `- ${name}: ${kubyxSkills[name].when}`).join("\n")}`,
		input: {
			name: z.enum(shared as [SkillName, ...SkillName[]]),
			way: forModel,
		},
		run: async ({ name, way = wayOf() }) => skillText(name, way),
	});

export const skillTool = (
	role: KubyxRole,
	wayOf: () => ModelWay | null = () => null,
): AgentTool => {
	const own = skillsFor(role);
	return defineTool({
		name: "kubyx_skill",
		description:
			"Loads one of your skills: how to do a kind of work well in this app. Your instructions say which one is for what.",
		input: { name: z.enum(own as [SkillName, ...SkillName[]]), way: forModel },
		run: async ({ name, way = wayOf() }) => skillText(name, way),
	});
};

export type AttentionHost = {
	notify(title: string, text: string): void;
	/** Turns working alone on or off, and says what could still stop it. */
	workAlone(on: boolean): string;
};

/** How an agent reaches the user, or does without them. */
export const attentionTools = (host: AttentionHost): AgentTool[] => [
	defineTool({
		name: "notify_user",
		rare: "shows the user a notification, for what only they can do on this PC",
		description:
			"Shows the user a notification, also when they're in another program. For something only they can do on this PC, or for the end of long work they're waiting for. It doesn't wait for them. For a decision, use your question tool, which notifies them by itself.",
		input: {
			title: z
				.string()
				.trim()
				.min(1)
				.max(60)
				.describe("What it's about, such as “The game is ready to publish”."),
			text: z
				.string()
				.trim()
				.min(1)
				.max(300)
				.describe(
					"What to do and where, or what's done. One or two sentences.",
				),
		},
		run: async ({ title, text }) => {
			host.notify(title, text);
			return "Shown.";
		},
	}),
	defineTool({
		name: "work_alone",
		rare: "goes on without the user, when they said they're leaving",
		description:
			"Turns working without the user on or off, for you and every agent you start. Only when they said so. While it's on, questions are answered with “decide yourself” right away, and the PC stays awake. Gives back what could still stop you, and how much of the usage limits is left.",
		input: { on: z.boolean() },
		run: async ({ on }) => host.workAlone(on),
	}),
];

/** What an agent hears instead of an answer while the user is away. */
export const AWAY =
	"The user is away and can't answer. Decide yourself where it can be undone later, and write what you chose into the issue. What can't be undone waits: set its issue to needs-info with the question, and go on with the rest.";

const momentOf = (at: number) =>
	new Date(at).toLocaleString("en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

const planNames: Record<Provider, string> = {
	claude: "Claude",
	codex: "Codex",
	gemini: "Gemini",
};

/** Resets the user can take whenever they want, so a limit that's nearly used up isn't the end. */
function describeBanked({ count, kinds }: BankedResets) {
	const what = {
		all: "the whole plan",
		session: "the 5-hour limit",
		weekly: "the weekly limit",
		model: "one model's weekly limit",
	};
	return `It has ${count} banked reset${count === 1 ? "" : "s"} that the user can use at any time: ${kinds
		.map(
			({ clears, count, expiresAt }) =>
				`${count} for ${what[clears]}${expiresAt ? `, by ${momentOf(expiresAt)}` : ""}`,
		)
		.join("; ")}.`;
}

/** What's known about the next time OpenAI gives everyone fresh limits. */
export function describeCodexNews(news: CodexNews, now = Date.now()) {
	const { next, watch, last, averageDays } = news;
	const what = (kind: "regular" | "banked") =>
		kind === "banked"
			? "a banked reset for everyone"
			: "fresh Codex limits for everyone";
	const lines = [
		next &&
			(next.at && next.at <= now
				? `OpenAI announced ${what(next.kind)}, due since ${momentOf(next.at)}. It may be there any moment.`
				: `OpenAI announced ${what(next.kind)}${next.at ? ` by ${momentOf(next.at)}` : " soon"}, which is earlier than the times above.`),
		next?.kind === "regular" &&
			"So don't hold back on Codex because its limit is nearly used up, and don't tell the user it's gone until the usual time.",
		!next &&
			watch &&
			`There are ${watch.isStrong ? "strong " : ""}signs of an early Codex reset${watch.chance === null ? "" : ` (${watch.chance}%)`}. That's a guess, so don't count on it.`,
		last &&
			`The last one was ${momentOf(last.at)}${averageDays ? `, and on average there's one every ${averageDays.toFixed(0)} days` : ""}.`,
	].filter(Boolean);
	return lines.length > 0 ? `${lines.join(" ")} (From codex-resets.com.)` : "";
}

/** "Claude 14% used, starts again at 22:00", with banked resets and what OpenAI announced. */
export function describeUsage(
	usage: Partial<Record<Provider, Usage | null>>,
	news?: CodexNews | null,
) {
	const parts = Object.entries(usage).flatMap(([provider, one]) => {
		if (!one) return [];
		const name = planNames[provider as Provider];
		const limits = one.windows.map(({ kind, model, used, resetsAt }) => {
			const reset = resetsAt ? ` (starts again ${momentOf(resetsAt)})` : "";
			const which = kind === "session" ? "5-hour" : kind;
			return `${Math.round(used * 100)}% of its ${which} limit${model ? ` for ${model}` : ""}${reset}`;
		});
		return [
			`${name} used ${limits.join(", ")}.`,
			...(one.resets?.count ? [describeBanked(one.resets)] : []),
			...(provider === "codex" && news ? [describeCodexNews(news)] : []),
		].filter(Boolean);
	});
	return parts.join(" ");
}
