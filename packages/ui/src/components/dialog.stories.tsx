import { useState } from "react";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { Dialog, DialogFooter } from "./dialog";
import { Input } from "./input";

const meta = preview.meta({
	title: "Base/Dialog",
	component: Dialog,
	parameters: { docs: { story: { inline: false, iframeHeight: "360px" } } },
});

export const Rename = meta.story({
	render: () => {
		const [isOpen, setIsOpen] = useState(true);
		return (
			<>
				<Button variant="secondary" onClick={() => setIsOpen(true)}>
					Rename
				</Button>
				<Dialog
					open={isOpen}
					onOpenChange={setIsOpen}
					title="Rename this Thread"
				>
					<Input
						aria-label="Name"
						defaultValue="Rebuild the lobby spawns and safe zone"
					/>
					<DialogFooter>
						<Button variant="ghost" onClick={() => setIsOpen(false)}>
							Cancel
						</Button>
						<Button onClick={() => setIsOpen(false)}>Rename</Button>
					</DialogFooter>
				</Dialog>
			</>
		);
	},
});
