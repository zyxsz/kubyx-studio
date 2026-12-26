import type { BlenderStatus, ModelWay } from "@kubyx-studio/api/contract";
import { t } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt } from "./api";

/** What the window that asks how 3D models are made is about. */
export type AskedWay = {
	projectId: string;
	name: string;
	/** What it is now. */
	way: ModelWay | null;
	/** The Project already has something in it, so there may be a way to learn from. */
	hasFiles: boolean;
};

export const wayNames: Record<ModelWay, string> = {
	blender: "Blender",
	code: t("Native code"),
};

let asked: AskedWay | null = null;
const listeners = new Set<() => void>();

/** Asks how a Project makes its 3D models, from anywhere in the app. `null` closes it. */
export function askModelWay(next: AskedWay | null) {
	asked = next;
	for (const tell of listeners) tell();
}

export const useAskedWay = () =>
	React.useSyncExternalStore(
		(tell) => {
			listeners.add(tell);
			return () => listeners.delete(tell);
		},
		() => asked,
	);

/** What's there of Blender on this PC. `look` looks again. */
export function useBlender() {
	const [status, setStatus] = React.useState<BlenderStatus>();
	const [isLooking, setIsLooking] = React.useState(true);
	const look = React.useCallback(async () => {
		setIsLooking(true);
		const found = await attempt(api.blender.status.query());
		if (found) setStatus(found);
		setIsLooking(false);
	}, []);
	React.useEffect(() => void look(), [look]);
	return { status, isLooking, look };
}

/** Why Blender can't be used, or null. */
export const whyNoBlender = ({ path, version, isTooOld }: BlenderStatus) =>
	!path
		? "Blender isn’t on this PC."
		: !version
			? "This program doesn’t answer like Blender does."
			: isTooOld
				? `Blender ${version} is too old. It needs 4.2 or newer.`
				: null;
