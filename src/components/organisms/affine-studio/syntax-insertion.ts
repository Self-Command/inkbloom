import type { EditorView } from "@codemirror/view";
import {
	insertMarkdown,
	insertMarkdownFence,
	insertMarkdownFootnote,
	insertMarkdownLinkPlaceholder,
	insertMarkdownTable,
	type MarkdownBlockType,
	setMarkdownBlock,
	toggleInlineMarkdown,
} from "./editor-adapter";
import type { MediaInsertKind } from "./media-insert-types";
import type { SyntaxCatalogEntry } from "./syntax-catalog";

const mediaById: Record<string, MediaInsertKind> = {
	"basic:image": "image",
	"basic:reference-image": "image",
	"basic:linked-image": "image",
};

const mediaByManifest: Record<string, MediaInsertKind> = {
	"image-presentation": "image",
	artplayer: "video",
	youtube: "video",
	bilibili: "video",
	acfun: "video",
	"audio-reader": "audio",
};

export function syntaxMediaKind(
	entry: SyntaxCatalogEntry,
): MediaInsertKind | null {
	if (mediaById[entry.id]) return mediaById[entry.id];
	if (entry.manifestId && mediaByManifest[entry.manifestId])
		return mediaByManifest[entry.manifestId];
	return null;
}

const headingBlocks = new Map<string, MarkdownBlockType>([
	["basic:heading-1", "h1"],
	["basic:heading-2", "h2"],
	["basic:heading-3", "h3"],
	["basic:heading-4", "h4"],
	["basic:heading-5", "h5"],
	["basic:heading-6", "h6"],
]);

const inlineMarkers = new Map<string, string>([
	["basic:italic-star", "*"],
	["basic:italic-underscore", "*"],
	["basic:bold-star", "**"],
	["basic:bold-underscore", "**"],
	["basic:inline-code", "`"],
	["basic:inline-code-delimiter", "``"],
	["gfm:strikethrough", "~~"],
]);

const blockCommands = new Map<string, MarkdownBlockType>([
	["basic:paragraph", "paragraph"],
	["basic:blockquote", "quote"],
	["basic:nested-quote", "quote"],
	["basic:unordered-0", "bullet"],
	["basic:unordered-1", "bullet"],
	["basic:unordered-2", "bullet"],
	["basic:ordered-list", "ordered"],
	["basic:ordered-parenthesis", "ordered"],
	["gfm:task-list", "task"],
]);

interface SourceSkeleton {
	source: string;
	caret?: number;
}

const manifestSkeletons = new Map<string, SourceSkeleton>([
	[
		"admonition",
		{
			source: ":::tip[]\n\n:::",
			caret: ":::tip[]\n\n".length,
		},
	],
	[
		"collapse-panels",
		{
			source: ":::collapse{accordion=true}\n- :+ \n\n  \n:::",
			caret: ":::collapse{accordion=true}\n- :+ ".length,
		},
	],
	[
		"option-groups",
		{
			source: ":::tabs[]\n\n@tab \n\n:::",
			caret: ":::tabs[]\n\n@tab ".length,
		},
	],
	[
		"steps",
		{
			source: ":::steps[]\n\n1. \n:::",
			caret: ":::steps[]\n\n1. ".length,
		},
	],
	[
		"fields",
		{
			source: ":::fields\n\n:::",
			caret: ":::fields\n\n".length,
		},
	],
	[
		"image-grid",
		{
			source: ':::grid{columns="2"}\n\n:::',
			caret: ':::grid{columns="2"}\n\n'.length,
		},
	],
	[
		"mermaid",
		{
			source: "```mermaid\n\n```",
			caret: "```mermaid\n".length,
		},
	],
	[
		"code-tree",
		{
			source: ':::code-tree{title=""}\n\n:::',
			caret: ':::code-tree{title=""}\n\n'.length,
		},
	],
	[
		"file-tree",
		{
			source: ":::file-tree\n\n:::",
			caret: ":::file-tree\n\n".length,
		},
	],
	[
		"include",
		{
			source: "<!-- @include:  -->",
			caret: "<!-- @include: ".length,
		},
	],
	[
		"github-card",
		{
			source: '::github{repo=""}',
			caret: '::github{repo="'.length,
		},
	],
	[
		"abbreviation",
		{
			source: "*[]: ",
			caret: 2,
		},
	],
	[
		"content-annotation",
		{
			source: "[+ ]",
			caret: 3,
		},
	],
	[
		"spoiler",
		{
			source: ":spoiler[]",
			caret: ":spoiler[".length,
		},
	],
	[
		"expressive-code",
		{
			source: "```\n\n```",
			caret: 4,
		},
	],
	[
		"marker",
		{
			source: "====",
			caret: 2,
		},
	],
]);

function insertSkeletonSource(
	view: EditorView,
	{ source, caret = source.length }: SourceSkeleton,
): void {
	const { from, to } = view.state.selection.main;
	view.dispatch({
		changes: { from, to, insert: source },
		selection: { anchor: from + Math.min(source.length, caret) },
		scrollIntoView: true,
	});
	view.focus();
}

/** Inserts a minimal editable Markdown scaffold instead of an example body. */
export function insertSyntaxSkeleton(
	view: EditorView | null,
	entry: SyntaxCatalogEntry,
): boolean {
	if (!view) return false;
	const heading = headingBlocks.get(entry.id);
	if (heading) {
		setMarkdownBlock(view, heading);
		return true;
	}
	const block = blockCommands.get(entry.id);
	if (block) {
		setMarkdownBlock(view, block);
		return true;
	}
	const marker = inlineMarkers.get(entry.id);
	if (marker) {
		toggleInlineMarkdown(view, marker);
		return true;
	}
	if (entry.id === "basic:link") {
		insertMarkdownLinkPlaceholder(view);
		return true;
	}
	if (entry.id.startsWith("basic:thematic-")) {
		insertMarkdown(view, "\n\n---\n\n");
		return true;
	}
	if (entry.id === "basic:fenced-code" || entry.id === "basic:tilde-fence") {
		insertMarkdownFence(view, "");
		return true;
	}
	if (entry.id === "gfm:table" || entry.id === "gfm:table-alignment") {
		insertMarkdownTable(view, 3, 3);
		return true;
	}
	if (entry.id === "gfm:footnote" || entry.id === "gfm:footnote-block") {
		insertMarkdownFootnote(view);
		return true;
	}
	if (entry.manifestId === "math") {
		insertSkeletonSource(
			view,
			entry.manifestFormIndex === 1
				? { source: "$$\n\n$$", caret: 3 }
				: { source: "$$", caret: 1 },
		);
		return true;
	}
	if (entry.manifestId) {
		const skeleton = manifestSkeletons.get(entry.manifestId);
		if (skeleton) {
			insertSkeletonSource(view, skeleton);
			return true;
		}
	}
	return false;
}
