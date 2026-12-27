import { Icon } from "@kubyx-studio/ui/components/icon";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import {
	AntigravityIcon,
	ClaudeIcon,
	CodexIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type Provider = "claude" | "codex" | "gemini";

const providers = {
	claude: { icon: ClaudeIcon, name: "Claude" },
	codex: { icon: CodexIcon, name: "Codex" },
	gemini: { icon: AntigravityIcon, name: "Gemini" },
} as const;

function ProviderIcon({
	provider,
	size = 14,
	...props
}: Omit<React.ComponentProps<typeof Icon>, "icon"> & {
	provider: Provider;
}) {
	const { icon, name } = providers[provider];
	return (
		<Icon
			data-slot="provider-icon"
			icon={icon}
			size={size}
			role="img"
			aria-hidden={undefined}
			aria-label={name}
			{...props}
		/>
	);
}

/** Who works in a Thread: the cube of Kubyx, or the Provider's own sign. */
function AgentIcon({
	isKubyx,
	active = false,
	provider,
	size = 14,
	className,
}: {
	isKubyx?: boolean;
	/** Light goes around the cube while it works. */
	active?: boolean;
	provider: Provider;
	size?: number;
	className?: string;
}) {
	return isKubyx ? (
		<KubyxMark
			active={active}
			label={`Kubyx, with ${providers[provider].name}`}
			size={size + 2}
			className={cn("-m-px", className)}
		/>
	) : (
		<ProviderIcon provider={provider} size={size} className={className} />
	);
}

export { AgentIcon, type Provider, ProviderIcon };
