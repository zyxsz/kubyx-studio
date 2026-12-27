import { type Shown, toShown } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";

export type BesideHost = {
	/** Throws when there's no such thing, and says what there is. */
	check(kind: "design" | "model", shown: Shown): Promise<string>;
	show(kind: "design" | "model", shown: Shown): Promise<void>;
};

const word = z.string().trim().min(1).max(200);

/** Opens something beside the conversation, already set to what it's about. */
export const besideTool = (host: BesideHost): AgentTool =>
	defineTool({
		name: "show_beside",
		rare: "opens a Design or a 3D model in the panel beside the conversation, set to one variant, animation or view",
		description:
			"Opens a Design or a 3D model in the panel beside this Thread, set to what you talk about: a variant, an animation, one frame, a side. Use it when the user asks to see something, or when you explain something they should have in front of them right now. Not after every change: the panel is theirs. To let them choose when, put a link into your message or a page instead, such as ![The fox walks](model:fox?animation=Walk&view=side).",
		input: {
			kind: z.enum(["design", "model"]),
			id: word.describe("Of the Design or the 3D model, as its list says."),
			variant: word.optional(),
			animation: word.optional().describe("Of a 3D model. It plays."),
			frame: z
				.number()
				.optional()
				.describe("Of that animation. It stops there."),
			view: z.enum(["corner", "front", "side", "back", "top"]).optional(),
			size: word.optional().describe("One of the sizes of a 3D model."),
			device: z
				.enum(["pc", "laptop", "tablet", "phone"])
				.optional()
				.describe("For a Design: the screen it's shown on."),
		},
		run: async ({ kind, ...shown }) => {
			const title = await host.check(kind, shown);
			await host.show(kind, shown);
			return `“${title}” is open beside the conversation. As a link: ![${title}](${kind}:${toShown(shown)})`;
		},
	});
