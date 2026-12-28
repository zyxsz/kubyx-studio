import type {
	MemoryState,
	Models,
	Sounds,
	StudiosState,
	Work,
	Workflows,
} from "@kubyx-studio/api/contract";
import * as React from "react";
import type { OverviewStore } from "./overview-store";
import type { PanelActions } from "./panel";
import type { AppActions } from "./use-commands";

// Contexts live here, away from everything that changes often. Otherwise a live update could make a second copy of one,
// and the parts of the app that still have the first copy would crash.

export const OverviewContext = React.createContext<OverviewStore | null>(null);

export const StudiosContext = React.createContext<StudiosState | null>(null);

export const MemoryContext = React.createContext<MemoryState | null>(null);

export const WorkContext = React.createContext<Work | null>(null);

export const ModelsContext = React.createContext<Models | null>(null);

export const SoundsContext = React.createContext<Sounds | null>(null);

/** Looks for the Sounds again. Done once they're here, and false when that didn't work. */
export const ReloadSoundsContext = React.createContext<() => Promise<boolean>>(
	async () => false,
);

export const WorkflowsContext = React.createContext<Workflows | null>(null);

export const PanelContext = React.createContext<PanelActions | null>(null);

export const AppActionsContext = React.createContext<AppActions>({
	newThread: () => {},
	openDetails: () => {},
	openSettings: () => {},
});
