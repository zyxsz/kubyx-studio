import preview from "#.storybook/preview";
import { PublishDialog } from "./publish-dialog";

const meta = preview.meta({
	title: "Pages/Publish dialog",
	component: PublishDialog,
	args: {
		open: true,
		onOpenChange: () => {},
		onPublish: () => {
			document.body.dataset.published = "yes";
		},
		name: "Treasure Tide (Local)",
	},
});

export const Checking = meta.story({});
export const Private = meta.story({ args: { audience: "private" } });
export const Public = meta.story({ args: { audience: "public" } });
export const Unknown = meta.story({ args: { audience: "unknown" } });
