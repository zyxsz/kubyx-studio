/** Keyboard focus. The ring never appears after a mouse click. */
export const focusRing =
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Floating menus: they grow from the thing that opened them, and close faster than they open. */
export const floatingMotion =
	"origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-swift data-ending-style:scale-97 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:scale-97 data-starting-style:opacity-0";
