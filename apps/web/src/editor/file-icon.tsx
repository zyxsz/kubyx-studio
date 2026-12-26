import { cn } from "@kubyx-studio/ui/lib/utils";
import {
	createFileTreeIconResolver,
	type FileTreeIconConfig,
	getBuiltInSpriteSheet,
} from "@pierre/trees";
import * as React from "react";

// The tree's own icons, also for tabs and search. Roblox's files aren't among them, so those are drawn here.

const ownSprites = `<svg data-icon-sprite aria-hidden="true" width="0" height="0">
<symbol id="kubyx-luau" viewBox="0 0 16 16"><rect x="2.4" y="2.4" width="11.2" height="11.2" rx="3" transform="rotate(-15 8 8)" fill="#7f9fd6"/><rect x="8.6" y="4.4" width="2.9" height="2.9" rx=".8" transform="rotate(-15 10 5.8)" fill="#f4f2f7"/></symbol>
<symbol id="kubyx-place" viewBox="0 0 16 16"><path fill="#b9b6c2" fill-rule="evenodd" transform="rotate(15 8 8)" d="M5.200 2.200h5.600a3 3 0 0 1 3 3v5.600a3 3 0 0 1-3 3H5.200a3 3 0 0 1-3-3V5.200a3 3 0 0 1 3-3zM6.600 6.600v2.800h2.800V6.600z"/></symbol>
<symbol id="kubyx-model" viewBox="0 0 16 16"><path fill="#e0a15e" d="M8 1.600l5.600 2.900L8 7.400 2.400 4.500z"/><path fill="#e0a15e" opacity=".55" d="M2 5.900l5.300 2.700v5.800L2 11.700zM14 5.900L8.700 8.600v5.800l5.300-2.700z"/></symbol>
<symbol id="kubyx-toml" viewBox="0 0 16 16"><path fill="none" stroke="#b58a6a" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" d="M4.500 2.500h-2v11h2M11.500 2.500h2v11h-2M5.500 5.800h5M8 5.800v4.700"/></symbol>
</svg>`;

const model = "kubyx-model";
export const iconsFor = (isColored: boolean): FileTreeIconConfig => ({
	set: "complete",
	colored: isColored,
	spriteSheet: ownSprites,
	folder: {
		closed: "file-tree-builtin-folder",
		open: "file-tree-builtin-folder-open",
	},
	byFileExtension: {
		luau: "kubyx-luau",
		lua: "kubyx-luau",
		rbxl: "kubyx-place",
		rbxlx: "kubyx-place",
		rbxm: "kubyx-place",
		rbxmx: "kubyx-place",
		blend: model,
		glb: model,
		gltf: model,
		fbx: model,
		obj: model,
		toml: "kubyx-toml",
	},
});

/** The same as inside the tree, whose styles don't reach out of it. */
const colors: Record<string, string> = {
	image: "#6fc3a6",
	svg: "#e0a15e",
	json: "#e6b968",
	markdown: "#9cb8d8",
	python: "#7fa8d8",
	javascript: "#e6cf68",
	"javascript-test": "#e6cf68",
	typescript: "#6fa3dd",
	"typescript-test": "#6fa3dd",
	react: "#7cc7da",
	html: "#e0805e",
	css: "#a78fe0",
	yml: "#d8848c",
	git: "#e0805e",
	npm: "#d86f6f",
	bash: "#9fcf9f",
	rust: "#d89a78",
	claude: "#d8937a",
	agents: "#b9a9e6",
	text: "#a3a2a7",
};

const { resolveIcon } = createFileTreeIconResolver(iconsFor(true));

export function FileIcon({
	path,
	className,
}: {
	path: string;
	className?: string;
}) {
	const { name, token, viewBox } = resolveIcon("file-tree-icon-file", path);
	return (
		<svg
			aria-hidden="true"
			viewBox={viewBox ?? "0 0 16 16"}
			className={cn("size-4 shrink-0", className)}
			style={{ color: colors[token ?? ""] ?? "#8f8d92" }}
		>
			<use href={`#${name}`} />
		</svg>
	);
}

/** Has to be on the page once for the icons above. */
export function IconSprites() {
	const html = React.useMemo(
		() => getBuiltInSpriteSheet("complete") + ownSprites,
		[],
	);
	return (
		<div
			aria-hidden="true"
			className="absolute size-0 overflow-hidden"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: it's the library's own drawings, and the ones above.
			dangerouslySetInnerHTML={{ __html: html }}
		/>
	);
}
