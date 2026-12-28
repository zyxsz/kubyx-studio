/** How the step learns which Sounds it's about. */
export const shownSounds = (ids: string[]) => `[Sounds: ${ids.join(", ")}]`;
export const SHOWN_SOUNDS = /\n*\[Sounds: ([a-z0-9-]+(?:, [a-z0-9-]+)*)\]\s*$/;
