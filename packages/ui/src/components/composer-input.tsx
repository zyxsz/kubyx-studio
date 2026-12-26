import { useComposer } from "@kubyx-studio/ui/components/composer-context";
import { ComposerMenu } from "@kubyx-studio/ui/components/composer-menu";
import {
	ImageChip,
	readTag,
	SkillChip,
	TagChip,
} from "@kubyx-studio/ui/components/image-chip";
import { ATTACHMENT, SKILL } from "@kubyx-studio/ui/components/markdown";
import {
	languageOf,
	loadHighlighter,
	readyHighlighter,
	tokenize,
} from "@kubyx-studio/ui/lib/code";
import {
	type ComposerOption,
	type ComposerTrigger,
	isSkill,
	optionsFor,
	readTrigger,
} from "@kubyx-studio/ui/lib/composer-options";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { type Editor, Extension, Node } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import {
	EditorContent,
	type NodeViewProps,
	NodeViewWrapper,
	ReactNodeViewRenderer,
	useEditor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { AnimatePresence } from "motion/react";
import * as React from "react";

function ImageReferenceView({ node }: NodeViewProps) {
	return (
		<NodeViewWrapper as="span">
			<ImageChip>{node.attrs.label}</ImageChip>
		</NodeViewWrapper>
	);
}

/** An attached image, mentioned in the text. Saved as a Markdown image. */
const ImageReference = Node.create({
	name: "imageReference",
	group: "inline",
	inline: true,
	atom: true,
	addAttributes: () => ({
		id: {
			default: "",
			parseHTML: (element) => element.dataset.imageReference ?? "",
		},
		label: {
			default: "",
			parseHTML: (element) => element.textContent?.trim() ?? "",
		},
	}),
	renderText: ({ node }) => node.attrs.label,
	parseHTML: () => [{ tag: "span[data-image-reference]" }],
	renderHTML: ({ node }) => [
		"span",
		{ "data-image-reference": node.attrs.id },
		node.attrs.label,
	],
	addNodeView: () => ReactNodeViewRenderer(ImageReferenceView, { as: "span" }),
	markdownTokenName: "image",
	parseMarkdown: (token, helpers) => {
		const link = String(token.href ?? "");
		const tag = readTag(link);
		if (tag) {
			return helpers.createNode("tagReference", {
				...tag,
				label: token.text ?? "",
			});
		}
		return link.startsWith(SKILL)
			? helpers.createNode("skillReference", { name: link.slice(SKILL.length) })
			: helpers.createNode("imageReference", {
					id: link.replace(ATTACHMENT, ""),
					label: token.text ?? "",
				});
	},
	renderMarkdown: (node) =>
		`![${node.attrs?.label ?? ""}](${ATTACHMENT}${node.attrs?.id ?? ""})`,
});

function SkillReferenceView({ node }: NodeViewProps) {
	return (
		<NodeViewWrapper as="span">
			<SkillChip>{node.attrs.name}</SkillChip>
		</NodeViewWrapper>
	);
}

/** A skill, tagged in the text with $. Saved like an image, which ImageReference reads back. */
const SkillReference = Node.create({
	name: "skillReference",
	group: "inline",
	inline: true,
	atom: true,
	addAttributes: () => ({
		name: {
			default: "",
			parseHTML: (element) => element.dataset.skillReference ?? "",
		},
	}),
	renderText: ({ node }) => `$${node.attrs.name}`,
	parseHTML: () => [{ tag: "[data-skill-reference]" }],
	renderHTML: ({ node }) => [
		"span",
		{ "data-skill-reference": node.attrs.name },
		`$${node.attrs.name}`,
	],
	addNodeView: () => ReactNodeViewRenderer(SkillReferenceView, { as: "span" }),
	renderMarkdown: (node) =>
		`![${node.attrs?.name ?? ""}](${SKILL}${node.attrs?.name ?? ""})`,
});

function TagReferenceView({ node: { attrs } }: NodeViewProps) {
	return (
		<NodeViewWrapper as="span">
			<TagChip tag={{ kind: attrs.kind, id: attrs.id }}>{attrs.label}</TagChip>
		</NodeViewWrapper>
	);
}

const tagOf = ({ dataset }: HTMLElement) =>
	readTag(dataset.tagReference ?? dataset.tag ?? "");

/** A Design or a 3D model, tagged in the text with !. Saved like an image, which ImageReference reads back. */
const TagReference = Node.create({
	name: "tagReference",
	group: "inline",
	inline: true,
	atom: true,
	addAttributes: () => ({
		kind: {
			default: "model",
			parseHTML: (element) => tagOf(element)?.kind ?? "model",
		},
		id: { default: "", parseHTML: (element) => tagOf(element)?.id ?? "" },
		label: {
			default: "",
			parseHTML: (element) => element.textContent?.trim() ?? "",
		},
	}),
	renderText: ({ node }) => node.attrs.label,
	// The second is how a message that was sent shows it.
	parseHTML: () => [{ tag: "[data-tag-reference]" }, { tag: "[data-tag]" }],
	renderHTML: ({ node }) => [
		"span",
		{ "data-tag-reference": `${node.attrs.kind}:${node.attrs.id}` },
		node.attrs.label,
	],
	addNodeView: () => ReactNodeViewRenderer(TagReferenceView, { as: "span" }),
	renderMarkdown: (node) =>
		`![${node.attrs?.label ?? ""}](${node.attrs?.kind}:${node.attrs?.id})`,
});

/** The images the text mentions. */
function mentionsIn(doc: ProseNode) {
	const ids = new Set<string>();
	doc.descendants((node) => {
		if (node.type.name === "imageReference") ids.add(node.attrs.id);
	});
	return ids;
}

const colorsKey = new PluginKey<DecorationSet>("codeColors");

function colorCode(doc: ProseNode, view?: EditorView) {
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name !== "codeBlock") return;
		const language = languageOf(node.attrs.language || "luau");
		const highlighter = readyHighlighter(language);
		if (!highlighter) {
			loadHighlighter(language).then(() => {
				if (view && !view.isDestroyed) {
					view.dispatch(view.state.tr.setMeta(colorsKey, true));
				}
			});
			return;
		}
		let from = position + 1;
		for (const line of tokenize(highlighter, node.textContent, language)) {
			for (const token of line) {
				const to = from + token.content.length;
				if (token.color) {
					decorations.push(
						Decoration.inline(from, to, { style: `color: ${token.color}` }),
					);
				}
				from = to;
			}
			from += 1;
		}
	});
	return DecorationSet.create(doc, decorations);
}

/** Syntax colors in code you type. Without a language, it's treated as Luau. */
const CodeColors = Extension.create({
	name: "codeColors",
	addProseMirrorPlugins() {
		let view: EditorView | undefined;
		return [
			new Plugin({
				key: colorsKey,
				view: (created) => {
					view = created;
					view.dispatch(view.state.tr.setMeta(colorsKey, true));
					return {};
				},
				state: {
					init: () => DecorationSet.empty,
					apply: (transaction, colors) =>
						transaction.docChanged || transaction.getMeta(colorsKey)
							? colorCode(transaction.doc, view)
							: colors,
				},
				props: { decorations: (state) => colorsKey.getState(state) },
			}),
		];
	},
});

/** Shift+Enter does what Enter does in a normal editor: the next list item, a new paragraph, or a new line of code. */
function newLine(editor: Editor) {
	return editor.commands.first(({ commands }) => [
		() => commands.newlineInCode(),
		() => commands.splitListItem("listItem"),
		() => commands.liftListItem("listItem"),
		() => commands.liftEmptyBlock(),
		() => commands.splitBlock(),
	]);
}

const markdownOf = (editor: Editor) =>
	editor.isEmpty
		? ""
		: editor
				.getMarkdown()
				.replace(/(\s|&nbsp;)+$/, "")
				.trimStart();

/**
 * The text of a message, formatted as you type: "- " starts a list, `**bold**`, `code`, and ``` starts a code block.
 * Its value is Markdown. Pasted or dropped images are attached and mentioned where the cursor is.
 */
function ComposerInput({
	placeholder,
	className,
}: {
	placeholder: string;
	className?: string;
}) {
	const composer = useComposer();
	const latest = React.useRef(composer);
	latest.current = composer;
	const hint = React.useRef(placeholder);
	hint.current = composer.suggestion ?? placeholder;
	const written = React.useRef(composer.value);
	const editorRef = React.useRef<Editor | null>(null);
	const mentioned = React.useRef(new Set<string>());
	/** Images that were in this message at some time. An undo or a paste brings those back. */
	const seen = React.useRef(new Set<string>());
	for (const { id } of composer.images) seen.current.add(id);

	const [trigger, setTrigger] = React.useState<ComposerTrigger | null>(null);
	const [highlighted, setHighlighted] = React.useState(0);
	/** Esc closes the menu until something else is typed. */
	const [dismissed, setDismissed] = React.useState<string>();
	const menuId = React.useId();
	const typed = trigger && `${trigger.kind}${trigger.query}`;
	const options = React.useMemo(
		() =>
			trigger
				? optionsFor(
						trigger,
						composer.commands,
						composer.skills ?? [],
						composer.things,
					)
				: [],
		[trigger, composer.commands, composer.skills, composer.things],
	);
	const isLoading =
		composer.skills === undefined &&
		trigger?.kind !== "!" &&
		!trigger?.query.includes(" ");
	const isOpen =
		trigger !== null &&
		typed !== dismissed &&
		(options.length > 0 || isLoading);
	const menu = React.useRef({ isOpen, options, highlighted, trigger });
	menu.current = { isOpen, options, highlighted, trigger };

	// biome-ignore lint/correctness/useExhaustiveDependencies: a different search starts at the top again.
	React.useEffect(() => setHighlighted(0), [typed]);
	const triggerKind = trigger?.kind;
	React.useEffect(() => {
		if (triggerKind) latest.current.onMenuOpen();
	}, [triggerKind]);

	const lookForTrigger = (current: Editor) => {
		const { $from, empty } = current.state.selection;
		const canOpen = empty && $from.parent.type.name === "paragraph";
		// Chips count as one character that can't be part of a name.
		const before = canOpen
			? $from.parent.textBetween(0, $from.parentOffset, "", "\uFFFC")
			: "";
		const next = readTrigger(before);
		setTrigger((last) =>
			last?.kind === next?.kind && last?.query === next?.query ? last : next,
		);
		if (!next) setDismissed(undefined);
	};

	/** Puts something in place of what was typed since the / or $. */
	const replaceTyped = (
		content?: Parameters<Editor["commands"]["insertContentAt"]>[1],
	) => {
		const { trigger: current } = menu.current;
		const target = editorRef.current;
		if (!current || !target) return;
		const { from } = target.state.selection;
		const range = { from: from - current.length, to: from };
		const chain = target.chain().focus();
		if (content) chain.insertContentAt(range, content).run();
		else chain.deleteRange(range).run();
	};

	/** Writes it into the message, without doing or sending anything yet. */
	const write = (option: ComposerOption) => {
		if (option.disabled) return;
		if (menu.current.trigger?.kind === "!") {
			choose(option);
			return;
		}
		if (isSkill(option)) {
			replaceTyped([
				{ type: "skillReference", attrs: { name: option.label } },
				{ type: "text", text: " " },
			]);
		} else if (menu.current.trigger?.query.includes(" ")) {
			// One of a command's values, such as a model. There's nothing left to write.
			choose(option);
		} else replaceTyped({ type: "text", text: `/${option.label} ` });
	};

	const choose = (option: ComposerOption) => {
		if (option.disabled) return;
		if (option.tag) {
			replaceTyped([
				{
					type: "tagReference",
					// Brackets would end the name too early.
					attrs: { ...option.tag, label: option.label.replace(/[[\]]/g, "") },
				},
				{ type: "text", text: " " },
			]);
			return;
		}
		if (!option.onSelect) {
			write(option);
			return;
		}
		// What's attached with ! keeps its name in the sentence.
		if (menu.current.trigger?.kind === "!") {
			replaceTyped({ type: "text", text: `“${option.label}” ` });
		} else replaceTyped();
		option.onSelect();
	};

	/** Moves through the menu while it's open. */
	const handleMenuKey = (event: KeyboardEvent) => {
		const { isOpen: open, options: rows, highlighted: index } = menu.current;
		if (!open || event.isComposing) return false;
		const row = rows[index];
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			const step = event.key === "ArrowDown" ? 1 : -1;
			if (rows.length > 0) {
				setHighlighted((index + step + rows.length) % rows.length);
			}
			return true;
		}
		if (event.key === "Tab") {
			if (row) write(row);
			return true;
		}
		if (event.key === "Enter" && !event.shiftKey) {
			if (!row) return false;
			// It's already written out, so this sends it.
			const isWritten = menu.current.trigger?.query.trim() === row.label;
			if (row.isMessage && isWritten) return false;
			choose(row);
			return true;
		}
		if (event.key === "Escape") {
			const { trigger: current } = menu.current;
			setDismissed(current ? `${current.kind}${current.query}` : undefined);
			return true;
		}
		return false;
	};
	const onMenuKey = React.useRef(handleMenuKey);
	onMenuKey.current = handleMenuKey;

	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				link: { openOnClick: false },
				trailingNode: false,
			}),
			Markdown,
			Placeholder.configure({ placeholder: () => hint.current }),
			ImageReference,
			SkillReference,
			TagReference,
			CodeColors,
		],
		content: composer.value,
		contentType: "markdown",
		editorProps: {
			attributes: {
				role: "textbox",
				"aria-label": "Message",
				"aria-multiline": "true",
				class: "rich-text composer-text outline-none",
			},
			handleKeyDown: (view, event) => {
				if (onMenuKey.current(event)) return true;
				const { suggestion } = latest.current;
				if (
					event.key === "Tab" &&
					!event.shiftKey &&
					suggestion &&
					editorRef.current?.isEmpty
				) {
					editorRef.current.commands.insertContent(suggestion);
					return true;
				}
				if (event.key !== "Enter" || event.isComposing || view.composing) {
					return false;
				}
				const isInCode =
					view.state.selection.$from.parent.type.name === "codeBlock";
				if (event.ctrlKey || (!event.shiftKey && !isInCode)) {
					latest.current.submit(event.ctrlKey);
					return true;
				}
				return editorRef.current ? newLine(editorRef.current) : false;
			},
			// A picture of another message isn't in this one, so only its name comes along.
			transformPastedHTML: (html) => {
				if (!html.includes("data-image-reference")) return html;
				const page = new DOMParser().parseFromString(html, "text/html");
				for (const one of page.querySelectorAll<HTMLElement>(
					"[data-image-reference]",
				)) {
					if (seen.current.has(one.dataset.imageReference ?? "")) continue;
					one.replaceWith(one.textContent ?? "");
				}
				return page.body.innerHTML;
			},
			handlePaste: (_, event) => {
				if (attach(event.clipboardData?.files)) return true;
				const text = event.clipboardData?.getData("text/plain") ?? "";
				// Tags that were copied as Markdown.
				const isMarkdown =
					!event.clipboardData?.getData("text/html") &&
					/!\[[^\]]*\]\((design|model|workflow|skill):[^)]+\)/.test(text);
				if (!isMarkdown) return false;
				editorRef.current?.commands.insertContent(text, {
					contentType: "markdown",
				});
				return true;
			},
			handleDrop: (_, event) => attach(event.dataTransfer?.files),
		},
		onCreate: ({ editor: current }) => {
			mentioned.current = mentionsIn(current.state.doc);
		},
		onUpdate: ({ editor: current }) => {
			written.current = markdownOf(current);
			latest.current.setValue(written.current);
			// Deleting an image from the text also removes the image itself.
			const before = mentioned.current;
			const now = mentionsIn(current.state.doc);
			mentioned.current = now;
			const gone = [...before].filter((id) => !now.has(id));
			const isBack = [...now].some((id) => !before.has(id));
			if (gone.length > 0 || isBack) {
				latest.current.followMentions(gone, [...now]);
			}
		},
		onTransaction: ({ editor: current }) => lookForTrigger(current),
		onBlur: () => setTrigger(null),
	});
	editorRef.current = editor;

	function attach(files: FileList | undefined) {
		const images = [...(files ?? [])].filter((file) =>
			file.type.startsWith("image/"),
		);
		if (images.length === 0 || !latest.current.canAttach) return false;
		latest.current.addImages(images);
		return true;
	}

	// The editor only reads its placeholder again when something happens in it.
	const shownHint = composer.suggestion ?? placeholder;
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	React.useEffect(() => {
		if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
	}, [editor, shownHint]);

	// Text set from outside: sent, cleared, or a Queued Message being edited.
	React.useEffect(() => {
		if (!editor || composer.value === written.current) return;
		written.current = composer.value;
		editor.commands.setContent(composer.value, {
			contentType: "markdown",
			emitUpdate: false,
		});
		mentioned.current = mentionsIn(editor.state.doc);
		// What's written after a quote isn't part of it.
		if (editor.state.doc.lastChild?.type.name === "blockquote") {
			editor.commands.insertContentAt(editor.state.doc.content.size, {
				type: "paragraph",
			});
		}
		if (composer.value) editor.commands.focus("end");
	}, [editor, composer.value]);

	// Mention new images at the cursor, and drop mentions of removed ones.
	const known = React.useRef(new Set(composer.images.map(({ id }) => id)));
	React.useEffect(() => {
		if (!editor) return;
		const ids = new Set(composer.images.map(({ id }) => id));
		const added = composer.images.filter(({ id }) => !known.current.has(id));
		const removed = [...known.current].filter((id) => !ids.has(id));
		known.current = ids;
		if (removed.length > 0) {
			const { tr } = editor.state;
			editor.state.doc.descendants((node, position) => {
				if (
					node.type.name === "imageReference" &&
					removed.includes(node.attrs.id)
				) {
					// Take the space after it too.
					const end = position + node.nodeSize;
					const next = editor.state.doc.resolve(end).nodeAfter;
					const space = next?.text?.startsWith(" ") ? 1 : 0;
					tr.delete(tr.mapping.map(position), tr.mapping.map(end + space));
				}
			});
			if (tr.docChanged) editor.view.dispatch(tr);
		}
		const unmentioned = added.filter(
			({ id }) => !composer.value.includes(id) && !mentioned.current.has(id),
		);
		if (unmentioned.length > 0) {
			const { $from } = editor.state.selection;
			const typed = $from.parent.textBetween(0, $from.parentOffset, "", " ");
			if (/\S$/.test(typed)) editor.commands.insertContent(" ");
			editor
				.chain()
				.focus()
				.insertContent(
					unmentioned.flatMap(({ id, name }) => [
						{ type: "imageReference", attrs: { id, label: name } },
						{ type: "text", text: " " },
					]),
				)
				.run();
		}
	}, [editor, composer.images, composer.value]);

	return (
		<>
			<AnimatePresence>
				{isOpen && trigger && (
					<ComposerMenu
						key={trigger.kind}
						id={menuId}
						trigger={trigger}
						options={options}
						highlighted={highlighted}
						isLoading={isLoading}
						onHighlight={setHighlighted}
						onChoose={choose}
					/>
				)}
			</AnimatePresence>
			<EditorContent
				data-slot="composer-input"
				aria-controls={isOpen ? menuId : undefined}
				aria-activedescendant={isOpen ? `${menuId}-${highlighted}` : undefined}
				editor={editor}
				className={cn(
					"text-md max-h-[calc(240px*var(--text-scale))] min-h-[calc(2lh+24px)] cursor-text overflow-y-auto px-[7px] pt-[11px] pb-[13px] caret-white",
					className,
				)}
				onClick={(event) => {
					if (event.target === event.currentTarget)
						editor?.commands.focus("end");
				}}
			/>
		</>
	);
}

export { ComposerInput };
