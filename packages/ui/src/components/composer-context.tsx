import type { ComposerOption } from "@kubyx-studio/ui/lib/composer-options";
import * as React from "react";

/**
 * - `send`: the agent isn't working, so this starts it.
 * - `steer`: redirects the agent while it works.
 * - `queue`: waits until the agent finishes.
 */
export type SubmitMode = "send" | "steer" | "queue";

export type ComposerImage = { id: string; name: string; url: string };

export const ComposerContext = React.createContext<{
	/** Markdown. */
	value: string;
	setValue: (value: string) => void;
	/** Shown in the empty box. Tab writes it. */
	suggestion?: string;
	working: boolean;
	canSubmit: boolean;
	submit: (later?: boolean) => void;
	images: ComposerImage[];
	canAttach: boolean;
	addImages: (files: File[]) => void;
	removeImage: (id: string) => void;
	/** The text stopped mentioning some images, or mentions them again after an undo. The attached ones follow it. */
	followMentions: (gone: string[], mentioned: string[]) => void;
	/** Opened with /. */
	commands: ComposerOption[];
	/** Opened with !. */
	things: ComposerOption[];
	/** Opened with $. `undefined` while they load. */
	skills: ComposerOption[] | undefined;
	onMenuOpen: () => void;
} | null>(null);

export function useComposer() {
	const context = React.useContext(ComposerContext);
	if (!context) throw new Error("This must be used inside a Composer.");
	return context;
}
