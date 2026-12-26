import { CodeBlock } from "@kubyx-studio/ui/components/code-block";
import {
	ImageChip,
	isTag,
	readTag,
	SkillChip,
	type Tag,
	TagChip,
} from "@kubyx-studio/ui/components/image-chip";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import ReactMarkdown, {
	type Components,
	defaultUrlTransform,
	type Options,
} from "react-markdown";
import remarkGfm from "remark-gfm";

/** Images in a message are kept as links to its attachments. */
export const ATTACHMENT = "attachment:";
/** Skills are tagged the same way. */
export const SKILL = "skill:";

/** "src/shop/Pets.luau:12", and not "game.Workspace" or "v1.2". */
const isFile = (text: string) =>
	/^(?:[A-Za-z]:)?[\w@.~\-\\/ ]*[\w-]\.(?:luau?|rbxl?x?|rbxmx?|json|toml|ya?ml|md|txt|csv|tsx?|jsx?|mjs|cjs|py|css|html|svg|png|jpe?g|webp|gif|blend|glb|gltf|fbx|obj|mp3|ogg|wav|log|ps1|sh|bat)(?::\d+(?:[-:]\d+)?)?$/i.test(
		text,
	);

/** The app opens it when it's clicked while Ctrl is held. */
const fileProps = (path: string | undefined) =>
	path
		? {
				"data-file": decode(path),
				title: `${decode(path)}\nCtrl + click opens it`,
			}
		: {};
const decode = (path: string) => {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
};

const inlineComponents: Components = {
	img: ({ src, alt }) => {
		const link = typeof src === "string" ? src : "";
		if (link.startsWith(ATTACHMENT)) return <ImageChip>{alt}</ImageChip>;
		if (link.startsWith(SKILL)) {
			return <SkillChip data-skill-reference={alt}>{alt}</SkillChip>;
		}
		const tag = readTag(link);
		if (tag) {
			return (
				<TagChip tag={tag} canOpen>
					{alt}
				</TagChip>
			);
		}
		return <img src={src} alt={alt} />;
	},
	a: ({ href, children }) =>
		href && /^(https?|mailto):/.test(href) ? (
			<a href={href} data-link={href} target="_blank" rel="noreferrer">
				{children}
			</a>
		) : (
			// Agents also link files.
			<strong data-link={href || undefined} {...fileProps(href)}>
				{children}
			</strong>
		),
};

/** Shows a tag that stands on a line of its own as something larger. Null leaves it as a chip. */
type TagCard = (tag: Tag, label: string) => React.ReactNode;

const TagCardContext = React.createContext<TagCard | null>(null);

/** The tags of a paragraph that has nothing else in it. */
function onlyTags(node: HastNode | undefined) {
	const children = (node?.children ?? []).filter(
		(child) => child.type !== "text" || child.value?.trim(),
	);
	const tags = children.flatMap(({ tagName, properties = {} }) => {
		const tag = tagName === "img" && readTag(String(properties.src ?? ""));
		return tag ? [{ tag, label: String(properties.alt ?? "") }] : [];
	});
	return tags.length === children.length ? tags : [];
}

function Paragraph({
	node,
	children,
}: {
	node?: unknown;
	children?: React.ReactNode;
}) {
	const card = React.use(TagCardContext);
	const cards = card
		? onlyTags(node as HastNode | undefined).map(({ tag, label }) => ({
				key: `${tag.kind}:${tag.id}`,
				card: card(tag, label),
			}))
		: [];
	if (cards.length === 0 || cards.some((one) => !one.card)) {
		return <p>{children}</p>;
	}
	return (
		<div className="flex flex-wrap gap-x-3">
			{cards.map((one) => (
				<React.Fragment key={one.key}>{one.card}</React.Fragment>
			))}
		</div>
	);
}

const components: Components = {
	...inlineComponents,
	p: Paragraph,
	pre: ({ children }) => <>{children}</>,
	code: ({ className, children }) => {
		const text = String(children);
		// Only code on its own lines ends with a line break.
		if (!className && !text.endsWith("\n")) {
			return <code {...(isFile(text) && fileProps(text))}>{children}</code>;
		}
		return (
			<CodeBlock
				code={text.replace(/\n$/, "")}
				name={className?.replace("language-", "")}
			/>
		);
	},
};

type HastNode = {
	type: string;
	tagName?: string;
	value?: string;
	properties?: Record<string, unknown>;
	children?: HastNode[];
};

/** Puts each word in its own element, so it can fade in when it arrives. */
function wrapWords() {
	const visit = (node: HastNode) => {
		if (!node.children || node.tagName === "code") return;
		node.children = node.children.flatMap((child) => {
			if (child.type !== "text" || !child.value?.trim()) {
				visit(child);
				return [child];
			}
			return child.value
				.split(/(\s+)/)
				.filter(Boolean)
				.map(
					(value): HastNode =>
						value.trim()
							? {
									type: "element",
									tagName: "span",
									properties: { className: "animate-word" },
									children: [{ type: "text", value }],
								}
							: { type: "text", value },
				);
		});
	};
	return visit;
}

const remarkPlugins: Options["remarkPlugins"] = [remarkGfm];
const streamingPlugins: Options["rehypePlugins"] = [wrapWords];

/** Formatted text: lists, emphasis, links and code. The message box uses the same look while you type. */
function Markdown({
	inline = false,
	streaming = false,
	className,
	children,
}: {
	/** Everything on one line, without lists or blocks. For previews. */
	inline?: boolean;
	/** Text is still arriving, so new words fade in. */
	streaming?: boolean;
	className?: string;
	children: string;
}) {
	const content = (
		<ReactMarkdown
			remarkPlugins={remarkPlugins}
			rehypePlugins={streaming ? streamingPlugins : undefined}
			components={inline ? inlineComponents : components}
			allowedElements={inline ? ["strong", "em", "del", "img"] : undefined}
			unwrapDisallowed={inline}
			urlTransform={(url) =>
				url.startsWith(ATTACHMENT) || url.startsWith(SKILL) || isTag(url)
					? url
					: defaultUrlTransform(url)
			}
		>
			{children}
		</ReactMarkdown>
	);
	if (inline) return content;
	return (
		<div data-slot="markdown" className={cn("rich-text", className)}>
			{content}
		</div>
	);
}

export { Markdown, type TagCard, TagCardContext };
