import {
	BoldIcon,
	CodeIcon,
	ItalicIcon,
	QuoteIcon,
	StrikeThroughIcon,
	TextTypeIcon,
	UnderLineIcon,
} from "@blocksuite/icons/rc";
import type { EditorView } from "@codemirror/view";
import { Button, Icon } from "@components/molecules/affine/ui";
import { editorPlusText } from "@i18n/affine-editor-plus";
import Key from "@i18n/i18nKey";
import type { ReactElement } from "react";
import {
	type EditorSelectionSnapshot,
	markdownStatistics,
	setMarkdownBlock,
	toggleInlineMarkdown,
	wrapMarkdown,
} from "./editor-adapter";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import "./editor-toolbar-support.css";

const plus = (
	key: Parameters<typeof editorPlusText>[1],
	values: Record<string, string | number> = {},
) => editorPlusText(STUDIO_LANGUAGE, key, values);

export function MarkdownStatusBar({
	source,
}: {
	source: string;
}): ReactElement {
	const stats = markdownStatistics(source);
	return (
		<div className="as-editor-statusbar" data-testid="as-editor-statusbar">
			<span>{plus("statsWords", { count: stats.words })}</span>
			<span aria-hidden="true">·</span>
			<span>{plus("statsCharacters", { count: stats.characters })}</span>
			<span aria-hidden="true">·</span>
			<span>{plus("statsRead", { count: stats.minutes })}</span>
		</div>
	);
}

export function EditorSelectionAi({
	selection,
	editor,
	onOpenAssistant,
}: {
	selection: EditorSelectionSnapshot | null;
	editor: EditorView | null;
	onOpenAssistant: () => void;
}): ReactElement | null {
	if (!selection) return null;
	const width = 262;
	const left = Math.max(
		8,
		Math.min(selection.left, window.innerWidth - width - 8),
	);
	const top =
		selection.top > 64
			? selection.top - 40
			: Math.min(window.innerHeight - 44, selection.bottom + 8);
	return (
		<div
			className="as-selection-ai cherry-bubble"
			style={{ left, top }}
			role="toolbar"
			aria-label={i18n(Key.asETbQuickAi)}
			data-testid="as-selection-ai"
		>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asEBold)}
				aria-label={i18n(Key.asEBold)}
				data-testid="as-selection-bold"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => toggleInlineMarkdown(editor, "**", i18n(Key.asEBold))}
			>
				<BoldIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asEItalic)}
				aria-label={i18n(Key.asEItalic)}
				data-testid="as-selection-italic"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => toggleInlineMarkdown(editor, "*", i18n(Key.asEItalic))}
			>
				<ItalicIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title="下划线"
				aria-label="下划线"
				data-testid="as-selection-underline"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => wrapMarkdown(editor, "<u>", "</u>")}
			>
				<UnderLineIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asETbStrike)}
				aria-label={i18n(Key.asETbStrike)}
				data-testid="as-selection-strike"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() =>
					toggleInlineMarkdown(editor, "~~", i18n(Key.asETbStrike))
				}
			>
				<StrikeThroughIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asETbInlineCode)}
				aria-label={i18n(Key.asETbInlineCode)}
				data-testid="as-selection-code"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => toggleInlineMarkdown(editor, "`", "code")}
			>
				<CodeIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asETbHighlight)}
				aria-label={i18n(Key.asETbHighlight)}
				data-testid="as-selection-highlight"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => toggleInlineMarkdown(editor, "==", "高亮文字")}
			>
				<TextTypeIcon />
			</button>
			<button
				type="button"
				className="cherry-toolbar-button"
				title={i18n(Key.asEQuote)}
				aria-label={i18n(Key.asEQuote)}
				data-testid="as-selection-quote"
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => setMarkdownBlock(editor, "quote")}
			>
				<QuoteIcon />
			</button>
			<Button
				variant="plain"
				data-testid="as-selection-ai-open"
				prefix={<Icon name="ai" size={15} />}
				onClick={onOpenAssistant}
			>
				{i18n(Key.asETbAi)}
			</Button>
		</div>
	);
}
