import type { TourName } from "@kubyx-studio/api/contract";
import { t } from "@kubyx-studio/ui/lib/language";
import { type Shape, shapes, team } from "@kubyx-studio/viewer/world/shapes";

export type TourStep = {
	title: string;
	text: string;
	/** What the cubes are. With several, one follows the other. */
	shapes: Shape[];
};
export type TourSpot = {
	/** The part of the page it's about. When it isn't there, the spot is left out. */
	target: string;
	title: string;
	text: string;
};
export type Tour = { steps: TourStep[]; spots: TourSpot[] };

const HEADER = "[data-slot=page-header] button, [data-tour=new]";
const EMPTY =
	"[data-slot=empty-content] button, [data-slot=empty-suggestions] button";

/** What each page is, how it works, and where to begin. */
export function tourOf(name: TourName): Tour {
	switch (name) {
		case "designs":
			return {
				steps: [
					{
						title: t("See a menu before it’s built"),
						text: t(
							"A Design is a menu or a screen of your game that runs right here, from the code it will have in Roblox. What you see is what your players get.",
						),
						shapes: [shapes.menu],
					},
					{
						title: t("Compare a few, and choose"),
						text: t(
							"Say what you need, such as a shop for pets. The agent shows you some directions first, and builds the ones you like as variants of one Design.",
						),
						shapes: [shapes.menuGold, shapes.menuViolet, shapes.menu],
					},
					{
						title: t("Use it like a player"),
						text: t(
							"Click through it, and see it on a phone or a PC. Situations show you what’s hard to get to: a new player, a full inventory, not enough coins.",
						),
						shapes: [shapes.menuGold],
					},
					{
						title: t("Point at what should change"),
						text: t(
							"Put comments right on a button or a text. An agent works through them, and each one says when it’s done. Once you’re happy, it’s built into the game.",
						),
						shapes: [shapes.issues],
					},
				],
				spots: [
					{
						target: "[data-tour=kit]",
						title: t("One look for the whole game"),
						text: t(
							"The design kit holds its colors, fonts, pieces and rules. Every new screen follows it, so everything fits together.",
						),
					},
					{
						target: `${HEADER}, ${EMPTY}`,
						title: t("Start here"),
						text: t(
							"This opens a message to an agent. Finish the sentence, and it begins with ideas.",
						),
					},
				],
			};
		case "3d":
			return {
				steps: [
					{
						title: t("Everything with a shape"),
						text: t(
							"Maps, objects and characters for your game. Agents make them in Blender or with code, and you don’t have to know either.",
						),
						shapes: [shapes.model],
					},
					{
						title: t("Watch it come together"),
						text: t(
							"A model is here from its first minute. Turn it around while it’s being made, play its animations, and walk through a map.",
						),
						shapes: [shapes.land, shapes.garden, shapes.shop, shapes.pets],
					},
					{
						title: t("Say what you think"),
						text: t(
							"Comment on a part, or on one moment of an animation. When the agent needs your eyes, it asks for a review, and you answer all of it at once.",
						),
						shapes: [shapes.modelEars, shapes.model],
					},
				],
				spots: [
					{
						target: "[data-tour=group]",
						title: t("Keep them in groups"),
						text: t(
							"A group is like a folder. Drag models into it, and mark the ones you need often as favorites.",
						),
					},
					{
						target: `[data-tour=new-model], ${EMPTY}`,
						title: t("Start here"),
						text: t(
							"Say what you have in mind, and the agent shows you a few ideas before it begins.",
						),
					},
				],
			};
		case "studios":
			return {
				steps: [
					{
						title: t("Studio works in the background"),
						text: t(
							"When an agent needs Roblox Studio, the app opens it for them. No window jumps in front of you, and you can go on with something else.",
						),
						shapes: [shapes.studios],
					},
					{
						title: t("Several, without slowing your PC down"),
						text: t(
							"Every place gets a Studio of its own. The ones nobody needs right now are put to sleep, and wake up in a moment.",
						),
						shapes: [shapes.studios, shapes.places],
					},
					{
						title: t("You can always step in"),
						text: t(
							"Bring a Studio to the front, change something yourself, and hide it again. The app reminds you when changes aren’t saved.",
						),
						shapes: [shapes.ready],
					},
				],
				spots: [
					{
						target: "[data-tour=desks]",
						title: t("One desk for each Studio"),
						text: t(
							"Here you see which ones are awake, who uses them, and what they take from your PC. How many there may be is in the settings.",
						),
					},
					{
						target: "[data-tour=places]",
						title: t("Open a place yourself"),
						text: t(
							"These are the places of your game. Open one whenever you like, without waiting for an agent.",
						),
					},
				],
			};
		case "playtests":
			return {
				steps: [
					{
						title: t("Play, and say what you notice"),
						text: t(
							"Open your game in Roblox as always. The app sees it by itself, and puts a small bar over the game.",
						),
						shapes: [shapes.play],
					},
					{
						title: t("Two keys are all you need"),
						text: t(
							"F2 writes a comment. F3 lets you draw around a part of the screen, and the picture goes along. The game goes on behind it.",
						),
						shapes: [shapes.play],
					},
					{
						title: t("Comments become work"),
						text: t(
							"Afterwards, everything is here: what you wrote, the pictures, and the errors of the game. One click, and an agent makes a plan out of it.",
						),
						shapes: [shapes.issues],
					},
				],
				spots: [
					{
						target: "[data-slot=page-section], [data-slot=empty]",
						title: t("Your playtests come here"),
						text: t(
							"Each time you play one of this game’s places on Roblox, a new one shows up. Agents play too, and you see that in their Threads.",
						),
					},
				],
			};
		case "issues":
			return {
				steps: [
					{
						title: t("What’s left to do"),
						text: t(
							"An issue is one piece of work on your game. Agents write them, work on them, and tick them off, and you see it live.",
						),
						shapes: [shapes.issues],
					},
					{
						title: t("A plan for something big"),
						text: t(
							"Tell an agent what you have in mind. It asks what it has to know, and makes a plan with its issues in the right order.",
						),
						shapes: [shapes.workflows, shapes.issues],
					},
					{
						title: t("Hand it over"),
						text: t(
							"Give a whole plan to an agent. It can start others that work at the same time, and it asks you when only you can decide.",
						),
						shapes: [team3()],
					},
				],
				spots: [
					{
						target: `${HEADER}, ${EMPTY}`,
						title: t("Start here"),
						text: t(
							"Plan something with an agent, or write down an issue yourself.",
						),
					},
				],
			};
		case "workflows":
			return {
				steps: [
					{
						title: t("For what you do again and again"),
						text: t(
							"A workflow is work written down as steps, such as adding a new pet from the model to the shop. Every agent does it the same way.",
						),
						shapes: [shapes.workflows],
					},
					{
						title: t("One sign starts it"),
						text: t(
							"Type ! and its name in a message. Above the message box you see which step the agent is on.",
						),
						shapes: [shapes.workflows],
					},
				],
				spots: [
					{
						target: `${HEADER}, ${EMPTY}`,
						title: t("Make your first one"),
						text: t(
							"An agent can write it with you. You can also ask for one after something went well: “Save this as a workflow.”",
						),
					},
				],
			};
		case "places":
			return {
				steps: [
					{
						title: t("The places of your game"),
						text: t(
							"A game can have several: the one where players start, and others they travel to. The app keeps them together.",
						),
						shapes: [shapes.places],
					},
					{
						title: t("From your files to your players"),
						text: t(
							"Open a place to see the whole way: the scripts in your folder, the place in Studio, and the version people play. Publishing always asks you first.",
						),
						shapes: [shapes.project, shapes.places],
					},
				],
				spots: [
					{
						target: `${HEADER}, ${EMPTY}`,
						title: t("Add what’s missing"),
						text: t(
							"Choose a game from your Roblox account, or a place file on this PC.",
						),
					},
				],
			};
		case "memory":
			return {
				steps: [
					{
						title: t("Say it once"),
						text: t(
							"When you tell an agent how you want something, it’s written down here. All agents of this game read it, whichever company made them.",
						),
						shapes: [shapes.memory],
					},
					{
						title: t("Rules, facts and plans"),
						text: t(
							"Rules are what you always want. Facts are good to know. Plans are for later. You can change or delete every one of them.",
						),
						shapes: [shapes.memory],
					},
				],
				spots: [
					{
						target: "[data-tour=memory-map]",
						title: t("They know each other"),
						text: t(
							"A line means that two memories are about the same thing. Click one to read it, or switch to the list.",
						),
					},
				],
			};
	}
}

let crew: Shape | undefined;
const team3 = () => {
	crew ??= team({ claude: true, codex: true, gemini: true, studio: true });
	return crew;
};
