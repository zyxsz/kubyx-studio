import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";
import { AskForWay, NewProject } from "./new-project";

/** Adding a game takes the whole window. The app comes back behind it when it's done. */
export function NewProjectPage({
	isOpen,
	children,
}: {
	isOpen: boolean;
	children: React.ReactNode;
}) {
	return (
		<>
			{!isOpen && children}
			<AskForWay isOff={isOpen} />
			<AnimatePresence initial={false}>
				{isOpen && (
					<motion.div
						key="new-project"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0, scale: 1.03 }}
						transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
						// Below menus and dialogs, which it opens itself.
						className="fixed inset-0 z-45"
					>
						<NewProject />
					</motion.div>
				)}
			</AnimatePresence>
		</>
	);
}
