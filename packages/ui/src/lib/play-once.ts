// Icons move once, and always to the end, where they look as they do at rest. So nothing jumps when the pointer leaves.

/** Does nothing while the last time still runs. */
export function playOnce(element: SVGSVGElement) {
	if (element.dataset.play !== undefined) return;
	element.dataset.play = "";
	const moving = element.getAnimations({ subtree: true });
	void Promise.allSettled(moving.map(({ finished }) => finished)).then(() => {
		delete element.dataset.play;
	});
}

const BUTTONS =
	"button, a, [role^=menuitem], [role=option], [role=tab], [data-slot=step-row]";
/** A large card that's a button may have many. */
const MOST = 3;

/** One listener for every icon in the app: they play when you point at the button, or the tool call, they're in. */
export function playIconsOnHover() {
	const over = ({ target, relatedTarget, pointerType }: PointerEvent) => {
		if (pointerType === "touch" || !(target instanceof Element)) return;
		const button = target.closest(BUTTONS);
		if (!button) return;
		// It was already inside.
		if (relatedTarget instanceof Node && button.contains(relatedTarget)) return;
		const icons = button.querySelectorAll<SVGSVGElement>("svg[data-duo]");
		for (const icon of [...icons].slice(0, MOST)) playOnce(icon);
	};
	document.addEventListener("pointerover", over, { passive: true });
	return () => document.removeEventListener("pointerover", over);
}
