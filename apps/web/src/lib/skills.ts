import type { Provider, Skill } from "@kubyx-studio/api/contract";
import {
	type ComposerOption,
	isSkill,
} from "@kubyx-studio/ui/lib/composer-options";
import {
	DesignIcon,
	FolderIcon,
	PersonalIcon,
	PluginIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api } from "./api";
import { providerLooks } from "./models";

/** What was found last time, so the menu is there right away. */
const known = new Map<string, ComposerOption[]>();

function toOption(
	{ kind, name, about, hint, source }: Skill,
	provider: Provider,
): ComposerOption {
	const { icon, name: label } = providerLooks[provider];
	return {
		id: `${kind}-${name}`,
		label: name,
		detail: about,
		...(kind === "command" && { isMessage: true, hint }),
		source: {
			app: { icon: DesignIcon, label: "Kubyx Studio" },
			project: { icon: FolderIcon, label: "Project" },
			personal: { icon: PersonalIcon, label: "Personal" },
			plugin: { icon: PluginIcon, label: "Plugin" },
			"built-in": { icon, label },
		}[source],
	};
}

const order: Skill["source"][] = [
	"app",
	"project",
	"personal",
	"plugin",
	"built-in",
];

/** The skills and commands a Provider has in a Project. They're looked up when `refresh` is called. */
export function useSkills(projectId: string | undefined, provider: Provider) {
	const key = `${projectId}:${provider}`;
	const [found, setFound] = React.useState<{
		key: string;
		options: ComposerOption[];
	}>();
	const refresh = React.useCallback(async () => {
		if (!projectId) return;
		const skills = await api.project.skills
			.query({ projectId, provider })
			// Without them, the menu still has the app's own commands.
			.catch((): Skill[] => []);
		const options = skills
			.toSorted(
				(a, b) =>
					order.indexOf(a.source) - order.indexOf(b.source) ||
					a.name.localeCompare(b.name),
			)
			.map((skill) => toOption(skill, provider));
		known.set(key, options);
		setFound({ key, options });
	}, [projectId, provider, key]);
	const options = found?.key === key ? found.options : known.get(key);
	return {
		skills: options?.filter(isSkill) ?? [],
		/** The Provider's own commands. They're sent as a message. */
		commands:
			options
				?.filter(({ isMessage }) => isMessage)
				// The Provider's own first, then those of plugins.
				.toSorted(
					(a, b) => a.label.split(":").length - b.label.split(":").length,
				) ?? [],
		isLoading: !options,
		refresh,
	};
}
