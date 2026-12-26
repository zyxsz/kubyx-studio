import preview from "#.storybook/preview";
import { CloseDialog } from "./close-dialog";

const game = {
	id: "1",
	name: "Treasure Tide (Local)",
	hasChanges: true,
	isUsed: false,
};
const dungeon = { id: "2", name: "Dungeon", hasChanges: true, isUsed: true };
const arena = { id: "3", name: "arena-test", hasChanges: false, isUsed: false };

const meta = preview.meta({
	title: "Pages/Close dialog",
	component: CloseDialog,
	args: {
		open: true,
		onCancel: () => {},
		onClose: () => {},
		studios: [game, dungeon, arena],
	},
});

export const Several = meta.story({});
export const One = meta.story({ args: { studios: [game] } });
export const Saving = meta.story({ args: { closing: "save" } });
export const OnlyAgents = meta.story({
	args: { studios: [{ ...dungeon, hasChanges: false }] },
});
