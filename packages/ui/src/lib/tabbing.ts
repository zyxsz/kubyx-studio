/** Marks the page while someone goes through it with Tab. Only then it shows what has the focus. */
export function watchTabbing() {
	const root = document.documentElement;
	const onKey = ({ key, ctrlKey, altKey, metaKey }: KeyboardEvent) => {
		if (ctrlKey || altKey || metaKey) root.removeAttribute("data-tabbing");
		else if (key === "Tab") root.setAttribute("data-tabbing", "");
	};
	const onPointer = () => root.removeAttribute("data-tabbing");
	window.addEventListener("keydown", onKey, true);
	window.addEventListener("pointerdown", onPointer, true);
	return () => {
		window.removeEventListener("keydown", onKey, true);
		window.removeEventListener("pointerdown", onPointer, true);
	};
}
