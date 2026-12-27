import type { Effort, Provider } from "@kubyx-studio/api/contract";
import {
	AntigravityIcon,
	ClaudeIcon,
	CodexIcon,
} from "@kubyx-studio/ui/lib/icons";

export const providerLooks: Record<
	Provider,
	{ name: string; icon: typeof ClaudeIcon; signIn: string }
> = {
	claude: {
		name: "Claude",
		icon: ClaudeIcon,
		signIn: "Run “claude” in a terminal and sign in",
	},
	codex: {
		name: "Codex",
		icon: CodexIcon,
		signIn: "Run “codex login” in a terminal and sign in",
	},
	gemini: {
		name: "Gemini",
		icon: AntigravityIcon,
		signIn: "Run “agy” in a terminal and sign in",
	},
};

export const effortLooks: Record<Effort, { label: string; detail: string }> = {
	low: { label: "Low", detail: "Quick, small changes" },
	medium: { label: "Medium", detail: "Everyday work" },
	high: { label: "High", detail: "Thinks longer, uses more" },
	xhigh: { label: "Extra high", detail: "For hard problems" },
	max: { label: "Max", detail: "Slow, uses a lot" },
	ultra: { label: "Ultra", detail: "The most, with helpers of its own" },
};
