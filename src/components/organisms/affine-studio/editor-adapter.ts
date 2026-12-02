import {
	atomicMarkdownSyntax,
	autoCloseCodeFence,
	extendEmphasisPair,
	highlightMarkdown,
	startAsteriskList,
} from "@atomic-editor/editor";
import { ATOMIC_CODE_LANGUAGES } from "@atomic-editor/editor/code-languages";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
	redo,
	undo,
} from "@codemirror/commands";
import {
	markdown,
	markdownKeymap,
	markdownLanguage,
} from "@codemirror/lang-markdown";
import { indentOnInput } from "@codemirror/language";
import { EditorState, Prec } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	drawSelection,
	dropCursor,
	EditorView,
	highlightActiveLine,
	highlightSpecialChars,
	keymap,
	lineNumbers,
	placeholder,
	rectangularSelection,
	ViewPlugin,
	type ViewUpdate,
} from "@codemirror/view";
import { url } from "@utils/url-utils";
import { editorDisplayModeCompartment } from "./live-preview/editor-mode";
import {
	type SyntaxCatalogEntry,
	syntaxCatalog,
	syntaxCatalogSections,
} from "./syntax-catalog";
import { syntaxSearchText } from "./syntax-localization";
import type { StudioContentKind } from "./types";

export interface SlashCommandState {
	from: number;
	to: number;
	query: string;
	rect: { left: number; right: number; top: number; bottom: number };
	revealLine?: () => boolean;
}

export type MarkdownBlockType =
	| "paragraph"
	| "h1"
	| "h2"
	| "h3"
	| "h4"
	| "h5"
	| "h6"
	| "quote"
	| "bullet"
	| "ordered"
	| "task";

export interface EditorFormatState {
	from: number;
	to: number;
	empty: boolean;
	selectedText: string;
	block: MarkdownBlockType;
	bold: boolean;
	italic: boolean;
	strikethrough: boolean;
	inlineCode: boolean;
	highlight: boolean;
}

export interface EditorSelectionSnapshot {
	from: number;
	to: number;
	text: string;
	left: number;
	right: number;
	top: number;
	bottom: number;
}

export interface MarkdownSearchMatch {
	from: number;
	to: number;
}

export interface MarkdownLinkSelection {
	from: number;
	to: number;
	label: string;
	url: string;
}

export interface MarkdownImageSelection {
	from: number;
	to: number;
	alt: string;
	url: string;
	title: string;
	width?: number;
}

export type MarkdownTableAction =
	| "add-row"
	| "delete-row"
	| "add-column"
	| "delete-column"
	| "toggle-header"
	| "align-default"
	| "align-left"
	| "align-center"
	| "align-right";

export interface MarkdownTableContext {
	from: number;
	to: number;
	rowIndex: number;
	columnIndex: number;
	rows: string[][];
}

export function filterSlashEntries(
	query: string,
	lang = "en",
): readonly SyntaxCatalogEntry[] {
	const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
	return syntaxCatalogSections.flatMap((section) =>
		syntaxCatalog.filter(
			(entry) =>
				entry.section === section.id &&
				words.every((word) =>
					syntaxSearchText(entry, lang).toLocaleLowerCase().includes(word),
				),
		),
	);
}

export function composeEditorDocument(document: {
	title: string;
	markdown: string;
	frontmatter?: string;
}): string {
	return `${document.frontmatter ? `${document.frontmatter.trimEnd()}\n\n` : ""}# ${document.title}\n\n${document.markdown}`;
}

/** Posts edit their title as the first H1. Other collections keep their own
 * frontmatter/body contract and must not gain an invented heading. */
export function composeStudioDocument(document: {
	kind?: StudioContentKind;
	title: string;
	markdown: string;
	frontmatter?: string;
}): string {
	if ((document.kind ?? "post") === "post")
		return composeEditorDocument(document);
	return `${document.frontmatter ? `${document.frontmatter.trimEnd()}\n\n` : ""}${document.markdown}`;
}

export function readEditorFrontmatter(source: string): string | undefined {
	return /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(source)?.[0].trimEnd();
}

export function parseEditorDocument(source: string): {
	title: string;
	markdown: string;
	frontmatter?: string;
} {
	const frontmatter = readEditorFrontmatter(source);
	const content = frontmatter
		? source.slice(frontmatter.length).replace(/^\r?\n(?:\r?\n)?/, "")
		: source;
	const firstBreak = content.indexOf("\n");
	const firstLine = firstBreak === -1 ? content : content.slice(0, firstBreak);
	const heading = /^#(?:[\t ]+(.*))?$/.exec(firstLine);
	if (!heading) return { title: "", markdown: content, frontmatter };
	return {
		title: heading[1]?.trim() ?? "",
		markdown:
			firstBreak === -1 ? "" : content.slice(firstBreak + 1).replace(/^\n/, ""),
		frontmatter,
	};
}

export function parseStudioDocument(
	kind: StudioContentKind,
	source: string,
	fallbackTitle: string,
): {
	title: string;
	markdown: string;
	frontmatter?: string;
} {
	if (kind === "post") return parseEditorDocument(source);
	const frontmatter = readEditorFrontmatter(source);
	const content = frontmatter
		? source.slice(frontmatter.length).replace(/^\r?\n(?:\r?\n)?/, "")
		: source;
	const heading = /^#\s+(.+)$/m.exec(content)?.[1]?.trim();
	return {
		title: heading ?? fallbackTitle,
		markdown: content,
		frontmatter,
	};
}

function blockTypeForLine(line: string): MarkdownBlockType {
	const heading = /^\s*(#{1,6})\s+/.exec(line);
	if (heading) return `h${heading[1].length}` as MarkdownBlockType;
	if (/^\s*>\s?/.test(line)) return "quote";
	if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) return "task";
	if (/^\s*\d+\.\s+/.test(line)) return "ordered";
	if (/^\s*[-*+]\s+/.test(line)) return "bullet";
	return "paragraph";
}

export function readEditorFormatState(state: EditorState): EditorFormatState {
	const selection = state.selection.main;
	const selectedText = state.sliceDoc(selection.from, selection.to);
	const line = state.doc.lineAt(selection.from);
	const beforeTwo = state.sliceDoc(
		Math.max(0, selection.from - 2),
		selection.from,
	);
	const afterTwo = state.sliceDoc(
		selection.to,
		Math.min(state.doc.length, selection.to + 2),
	);
	const beforeOne = state.sliceDoc(
		Math.max(0, selection.from - 1),
		selection.from,
	);
	const afterOne = state.sliceDoc(
		selection.to,
		Math.min(state.doc.length, selection.to + 1),
	);
	const wrapped = (marker: string) =>
		selectedText.startsWith(marker) &&
		selectedText.endsWith(marker) &&
		selectedText.length >= marker.length * 2;
	const bold = wrapped("**") || (beforeTwo === "**" && afterTwo === "**");
	const italic =
		!bold && (wrapped("*") || (beforeOne === "*" && afterOne === "*"));
	const strikethrough =
		wrapped("~~") || (beforeTwo === "~~" && afterTwo === "~~");
	const inlineCode = wrapped("`") || (beforeOne === "`" && afterOne === "`");
	const highlight = wrapped("==") || (beforeTwo === "==" && afterTwo === "==");
	return {
		from: selection.from,
		to: selection.to,
		empty: selection.empty,
		selectedText,
		block: blockTypeForLine(line.text),
		bold,
		italic,
		strikethrough,
		inlineCode,
		highlight,
	};
}

export function findMarkdownMatches(
	view: EditorView | null,
	query: string,
	matchCase: boolean,
): MarkdownSearchMatch[] {
	if (!view || !query) return [];
	const source = view.state.doc.toString();
	const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const expression = new RegExp(escaped, matchCase ? "g" : "gi");
	const matches: MarkdownSearchMatch[] = [];
	for (
		let match = expression.exec(source);
		match;
		match = expression.exec(source)
	) {
		matches.push({ from: match.index, to: match.index + match[0].length });
		if (!match[0]) expression.lastIndex += 1;
	}
	return matches;
}

export function selectMarkdownMatch(
	view: EditorView | null,
	match: MarkdownSearchMatch,
): void {
	if (!view) return;
	view.dispatch({
		selection: { anchor: match.from, head: match.to },
		scrollIntoView: true,
	});
	view.focus();
}

export function replaceMarkdownMatch(
	view: EditorView | null,
	match: MarkdownSearchMatch,
	replacement: string,
): void {
	if (!view) return;
	view.dispatch({
		changes: { from: match.from, to: match.to, insert: replacement },
		selection: { anchor: match.from + replacement.length },
		scrollIntoView: true,
	});
	view.focus();
}

export function replaceAllMarkdownMatches(
	view: EditorView | null,
	query: string,
	replacement: string,
	matchCase: boolean,
): number {
	if (!view) return 0;
	const matches = findMarkdownMatches(view, query, matchCase);
	if (!matches.length) return 0;
	view.dispatch({
		changes: matches.map((match) => ({
			from: match.from,
			to: match.to,
			insert: replacement,
		})),
	});
	view.focus();
	return matches.length;
}

export function isSafeMarkdownLink(value: string, allowMail = true): boolean {
	const target = value.trim();
	if (!target) return false;
	if (
		target.startsWith("#") ||
		target.startsWith("/") ||
		target.startsWith("./") ||
		target.startsWith("../")
	)
		return true;
	try {
		const parsed = new URL(target);
		if (["http:", "https:"].includes(parsed.protocol)) return true;
		return allowMail && parsed.protocol === "mailto:";
	} catch {
		return false;
	}
}

function markdownLinkAt(
	source: string,
	head: number,
): MarkdownLinkSelection | null {
	const lineStart = source.lastIndexOf("\n", Math.max(0, head - 1)) + 1;
	const nextBreak = source.indexOf("\n", head);
	const lineEnd = nextBreak < 0 ? source.length : nextBreak;
	const line = source.slice(lineStart, lineEnd);
	const expression = /\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
	for (
		let match = expression.exec(line);
		match;
		match = expression.exec(line)
	) {
		const from = lineStart + match.index;
		const to = from + match[0].length;
		if (head >= from && head <= to)
			return {
				from,
				to,
				label: match[1],
				url: match[2],
			};
	}
	return null;
}

export function readMarkdownLinkSelection(
	view: EditorView | null,
): MarkdownLinkSelection | null {
	if (!view) return null;
	const selection = view.state.selection.main;
	const selected = view.state.sliceDoc(selection.from, selection.to);
	const exact = /^\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(
		selected.trim(),
	);
	if (exact)
		return {
			from: selection.from,
			to: selection.to,
			label: exact[1],
			url: exact[2],
		};
	return markdownLinkAt(view.state.doc.toString(), selection.head);
}

export function upsertMarkdownLink(
	view: EditorView | null,
	target: string,
	label: string,
): boolean {
	if (!view || !isSafeMarkdownLink(target)) return false;
	const link = readMarkdownLinkSelection(view);
	const from = link?.from ?? view.state.selection.main.from;
	const to = link?.to ?? view.state.selection.main.to;
	const selected = view.state.sliceDoc(from, to);
	const text = (
		label.trim() ||
		link?.label ||
		(link ? "" : selected) ||
		target.trim()
	).replace(/[[\]]/g, "");
	const insert = `[${text}](${target.trim()})`;
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from + insert.length },
		scrollIntoView: true,
	});
	view.focus();
	return true;
}

function markdownImageAt(
	source: string,
	head: number,
): MarkdownImageSelection | null {
	const lineStart = source.lastIndexOf("\n", Math.max(0, head - 1)) + 1;
	const nextBreak = source.indexOf("\n", head);
	const lineEnd = nextBreak < 0 ? source.length : nextBreak;
	const line = source.slice(lineStart, lineEnd);
	const expression = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
	for (
		let match = expression.exec(line);
		match;
		match = expression.exec(line)
	) {
		const from = lineStart + match.index;
		const to = from + match[0].length;
		if (head < from || head > to) continue;
		const altMatch = /^(.*?)(?:\s+w-(\d{1,3})%)?$/u.exec(match[1]);
		const width = altMatch?.[2] ? Number(altMatch[2]) : undefined;
		return {
			from,
			to,
			alt: altMatch?.[1] ?? match[1],
			url: match[2],
			title: match[3] ?? "",
			width:
				width && Number.isFinite(width)
					? Math.min(100, Math.max(1, width))
					: undefined,
		};
	}
	return null;
}

export function readMarkdownImageSelection(
	view: EditorView | null,
): MarkdownImageSelection | null {
	if (!view) return null;
	const selection = view.state.selection.main;
	const selected = view.state.sliceDoc(selection.from, selection.to);
	const exact = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(
		selected.trim(),
	);
	if (exact) {
		const altMatch = /^(.*?)(?:\s+w-(\d{1,3})%)?$/u.exec(exact[1]);
		const width = altMatch?.[2] ? Number(altMatch[2]) : undefined;
		return {
			from: selection.from,
			to: selection.to,
			alt: altMatch?.[1] ?? exact[1],
			url: exact[2],
			title: exact[3] ?? "",
			width:
				width && Number.isFinite(width)
					? Math.min(100, Math.max(1, width))
					: undefined,
		};
	}
	return markdownImageAt(view.state.doc.toString(), selection.head);
}

export function upsertMarkdownImage(
	view: EditorView | null,
	input: {
		url: string;
		alt: string;
		title: string;
		width?: number;
	},
): boolean {
	if (!view || !isSafeMarkdownLink(input.url, false)) return false;
	const existing = readMarkdownImageSelection(view);
	const from = existing?.from ?? view.state.selection.main.from;
	const to = existing?.to ?? view.state.selection.main.to;
	const alternate =
		input.alt.replace(/[[\]]/g, "").trim() || existing?.alt || "图片说明";
	const width =
		input.width === undefined
			? ""
			: ` w-${Math.min(100, Math.max(1, Math.round(input.width)))}%`;
	const title = input.title.trim().replace(/"/g, '\\"');
	const insert = `![${alternate}${width}](${input.url.trim()}${title ? ` "${title}"` : ""})`;
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from + insert.length },
		scrollIntoView: true,
	});
	view.focus();
	return true;
}

function parseMarkdownTableRow(line: string): string[] {
	return line
		.trim()
		.replace(/^\|/, "")
		.replace(/\|$/, "")
		.split("|")
		.map((cell) => cell.trim());
}

function formatMarkdownTableRow(cells: readonly string[]): string {
	return `| ${cells.join(" | ")} |`;
}

function isMarkdownTableSeparator(line: string): boolean {
	const cells = parseMarkdownTableRow(line);
	return (
		cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
	);
}

export function getMarkdownTableContext(
	view: EditorView | null,
): MarkdownTableContext | null {
	if (!view) return null;
	const selection = view.state.selection.main;
	const current = view.state.doc.lineAt(selection.head);
	if (!current.text.includes("|")) return null;
	let start = current;
	while (start.number > 1) {
		const previous = view.state.doc.line(start.number - 1);
		if (!previous.text.includes("|")) break;
		start = previous;
	}
	let end = current;
	while (end.number < view.state.doc.lines) {
		const next = view.state.doc.line(end.number + 1);
		if (!next.text.includes("|")) break;
		end = next;
	}
	const rows = Array.from(
		{ length: end.number - start.number + 1 },
		(_, index) =>
			parseMarkdownTableRow(view.state.doc.line(start.number + index).text),
	);
	if (
		rows.length < 2 ||
		!isMarkdownTableSeparator(view.state.doc.line(start.number + 1).text)
	)
		return null;
	const rowIndex = current.number - start.number;
	const beforeCursor = current.text.slice(
		0,
		Math.max(0, selection.head - current.from),
	);
	const leadingPipe = current.text.trimStart().startsWith("|") ? 1 : 0;
	const columnIndex = Math.max(
		0,
		(beforeCursor.match(/\|/g)?.length ?? 0) - leadingPipe,
	);
	return {
		from: start.from,
		to: end.to,
		rowIndex,
		columnIndex,
		rows,
	};
}

function tableAlignmentCell(alignment: MarkdownTableAction): string {
	if (alignment === "align-center") return ":---:";
	if (alignment === "align-right") return "---:";
	if (alignment === "align-left") return ":---";
	return "---";
}

export function applyMarkdownTableAction(
	view: EditorView | null,
	action: MarkdownTableAction,
): boolean {
	const context = getMarkdownTableContext(view);
	if (!view || !context) return false;
	const rows = context.rows.map((row) => [...row]);
	const insertRow = Math.max(0, context.rowIndex);
	const column = Math.min(
		Math.max(0, context.columnIndex),
		Math.max(0, rows[0].length - 1),
	);
	if (action === "add-row") {
		const target = Math.max(2, Math.min(rows.length, insertRow + 1));
		rows.splice(
			target,
			0,
			Array.from({ length: rows[0].length }, () => "  "),
		);
	} else if (action === "delete-row") {
		if (context.rowIndex < 2) return false;
		rows.splice(context.rowIndex, 1);
	} else if (action === "add-column") {
		const target = Math.min(rows[0].length, column + 1);
		for (let index = 0; index < rows.length; index++)
			rows[index].splice(target, 0, index === 1 ? "---" : "  ");
	} else if (action === "delete-column") {
		if (rows[0].length <= 1) return false;
		for (const row of rows) if (row.length > column) row.splice(column, 1);
	} else if (action === "toggle-header") {
		if (rows.length < 3) return false;
		[rows[0], rows[2]] = [rows[2], rows[0]];
	} else {
		if (rows[1]) {
			while (rows[1].length <= column) rows[1].push("---");
			rows[1][column] = tableAlignmentCell(action);
		}
	}
	const insert = rows.map(formatMarkdownTableRow).join("\n");
	view.dispatch({
		changes: { from: context.from, to: context.to, insert },
		selection: { anchor: context.from + Math.min(insert.length, 1) },
		scrollIntoView: true,
	});
	view.focus();
	return true;
}

export function markdownStatistics(source: string): {
	words: number;
	characters: number;
	minutes: number;
} {
	const frontmatter = readEditorFrontmatter(source);
	const body = (frontmatter ? source.slice(frontmatter.length) : source)
		.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ")
		.replace(/<\/?[^>]+>/g, " ")
		.replace(/[`*_>#~[\]()!|-]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const cjk =
		body.match(
			/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu,
		)?.length ?? 0;
	const latin = body.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
	const words = cjk + latin;
	return {
		words,
		characters: body.replace(/\s/g, "").length,
		minutes: Math.max(1, Math.ceil(cjk / 400 + latin / 220)),
	};
}

const uploadImageTypes = new Set([
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/avif",
	"image/gif",
]);
const uploadStatusTimers = new WeakMap<EditorView, number>();

function editorUploadStatus(
	view: EditorView,
	text: string,
	tone: "progress" | "success" | "error",
): void {
	const previous = view.dom.querySelector(".as-editor-upload-toast");
	previous?.remove();
	const timer = uploadStatusTimers.get(view);
	if (timer) window.clearTimeout(timer);
	const element = document.createElement("div");
	element.className = "as-editor-upload-toast";
	element.dataset.tone = tone;
	element.setAttribute("role", tone === "error" ? "alert" : "status");
	element.textContent = text;
	view.dom.appendChild(element);
	if (tone !== "progress") {
		uploadStatusTimers.set(
			view,
			window.setTimeout(() => element.remove(), tone === "error" ? 6000 : 2800),
		);
	}
}

function imageAltFromFile(file: File): string {
	return (
		file.name
			.replace(/\.[^.]+$/, "")
			.replace(/[-_]+/g, " ")
			.trim() || "图片说明"
	);
}

function fileDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () =>
			typeof reader.result === "string"
				? resolve(reader.result)
				: reject(new Error("无法读取图片"));
		reader.onerror = () => reject(reader.error ?? new Error("无法读取图片"));
		reader.readAsDataURL(file);
	});
}

async function uploadEditorImage(view: EditorView, file: File): Promise<void> {
	if (!uploadImageTypes.has(file.type)) {
		editorUploadStatus(
			view,
			"只能上传 JPEG、PNG、WebP、AVIF、GIF 图片",
			"error",
		);
		return;
	}
	if (file.size > 16 * 1024 * 1024) {
		editorUploadStatus(view, "图片不能超过 16 MB", "error");
		return;
	}
	editorUploadStatus(view, "正在选择相册…", "progress");
	let albumId = "";
	try {
		const response = await fetch(url("/__studio/media/"), {
			headers: { Accept: "application/json" },
			cache: "no-store",
		});
		if (!response.ok) throw new Error(String(response.status));
		const payload = (await response.json()) as {
			targets?: Array<{ id?: string; title?: string }>;
			managedAlbums?: Array<{ id?: string; title?: string }>;
		};
		const targets = (payload.targets ?? payload.managedAlbums ?? []).filter(
			(target): target is { id: string; title?: string } =>
				typeof target.id === "string" && Boolean(target.id),
		);
		if (!targets.length) throw new Error("没有可用的本地相册");
		const documentAlbum = /\/images\/albums\/([^/]+)\//.exec(
			view.state.doc.toString(),
		)?.[1];
		const preferred =
			typeof localStorage === "undefined"
				? null
				: localStorage.getItem("inkbloom:editor-upload-album");
		albumId =
			targets.find(
				(target) =>
					target.id ===
					(documentAlbum ? decodeURIComponent(documentAlbum) : ""),
			)?.id ??
			targets.find((target) => target.id === preferred)?.id ??
			targets[0].id;
	} catch (error) {
		editorUploadStatus(
			view,
			`图片上传失败：${error instanceof Error ? error.message : "无法读取相册"}`,
			"error",
		);
		return;
	}

	const token = `inkbloom-upload-${crypto.randomUUID()}`;
	const placeholder = `<!-- ${token} -->`;
	const insertion = view.state.selection.main;
	view.dispatch({
		changes: { from: insertion.from, to: insertion.to, insert: placeholder },
		selection: { anchor: insertion.from + placeholder.length },
		scrollIntoView: true,
	});
	editorUploadStatus(view, `正在上传 ${file.name}…`, "progress");
	try {
		const dataUrl = await fileDataUrl(file);
		const response = await fetch(url("/__studio/media/upload"), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				albumId,
				fileName: file.name,
				dataUrl,
			}),
		});
		const result = (await response.json().catch(() => ({}))) as {
			asset?: { url?: string };
			error?: string;
		};
		if (!response.ok || !result.asset?.url)
			throw new Error(result.error || String(response.status));
		const source = view.state.doc.toString();
		const position = source.indexOf(placeholder);
		if (position < 0) throw new Error("图片已上传，但文档位置发生变化");
		const markdown = `![${imageAltFromFile(file)}](${result.asset.url})`;
		view.dispatch({
			changes: {
				from: position,
				to: position + placeholder.length,
				insert: markdown,
			},
			selection: { anchor: position + markdown.length },
			scrollIntoView: true,
		});
		view.focus();
		editorUploadStatus(view, "图片已上传并插入", "success");
	} catch (error) {
		const source = view.state.doc.toString();
		const position = source.indexOf(placeholder);
		if (position >= 0)
			view.dispatch({
				changes: {
					from: position,
					to: position + placeholder.length,
					insert: "",
				},
			});
		editorUploadStatus(
			view,
			`图片上传失败：${error instanceof Error ? error.message : "未知错误"}`,
			"error",
		);
	}
}

export async function uploadEditorImages(
	view: EditorView,
	files: readonly File[],
): Promise<void> {
	for (const file of files) await uploadEditorImage(view, file);
}

const documentTitleDecoration = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = this.build(view);
		}
		update(update: ViewUpdate) {
			if (update.docChanged) this.decorations = this.build(update.view);
		}
		build(view: EditorView): DecorationSet {
			const source = view.state.doc.toString();
			const frontmatter = readEditorFrontmatter(source);
			const firstTitleOffset = frontmatter
				? frontmatter.length +
					(/^\r?\n(?:\r?\n)?/.exec(source.slice(frontmatter.length))?.[0]
						.length ?? 0)
				: 0;
			const line = view.state.doc.lineAt(
				Math.min(firstTitleOffset, view.state.doc.length),
			);
			return /^#(?:\s|$)/.test(line.text)
				? Decoration.set([
						Decoration.line({ class: "as-write-editor-title" }).range(
							line.from,
						),
					])
				: Decoration.none;
		}
	},
	{ decorations: (plugin) => plugin.decorations },
);

const SCROLL_MARGIN = 64;

export function createMarkdownEditor(options: {
	parent: HTMLElement;
	value: string;
	placeholder: string;
	label: string;
	onChange: (value: string) => void;
	onSave: () => void;
	onSlashState?: (state: SlashCommandState | null) => void;
	onSlashKey?: (key: string) => boolean;
	onFormatState?: (state: EditorFormatState) => void;
	onSelectionChange?: (selection: EditorSelectionSnapshot | null) => void;
	onMediaFiles?: (files: File[]) => boolean;
}): EditorView {
	let dismissed = "";
	let slashActive = false;
	const dismissSlash = (current: EditorView) => {
		if (!slashActive) return false;
		const selection = current.state.selection.main;
		const line = current.state.doc.lineAt(selection.head);
		const match = /(?:^|\s)\/([^\s/]*)$/.exec(
			line.text.slice(0, selection.head - line.from),
		);
		if (match)
			dismissed = `${selection.head - match[1].length - 1}:${match[1]}`;
		slashActive = false;
		options.onSlashState?.(null);
		return true;
	};
	const initialFrontmatter = readEditorFrontmatter(options.value);
	const initialBodyStart = initialFrontmatter
		? initialFrontmatter.length +
			(/^\r?\n(?:\r?\n)?/.exec(
				options.value.slice(initialFrontmatter.length),
			)?.[0].length ?? 0)
		: 0;
	const initialTitle = /^#(?:\s+.*)?(?=\n|$)/.exec(
		options.value.slice(initialBodyStart),
	)?.[0];
	const initialAnchor = initialBodyStart + (initialTitle?.length ?? 0);
	const slashPlugin = ViewPlugin.fromClass(
		class {
			constructor(readonly view: EditorView) {}
			update(update: ViewUpdate) {
				if (update.docChanged || update.selectionSet || update.viewportChanged)
					this.schedule();
			}
			schedule() {
				this.view.requestMeasure({
					read: (view) => {
						const selection = view.state.selection.main;
						if (!selection.empty) return null;
						const line = view.state.doc.lineAt(selection.head);
						const match =
							/(?:^|[\s([{"'，。！？；：、\u3400-\u9fff])\/([^\s/]*)$/u.exec(
								line.text.slice(0, selection.head - line.from),
							);
						if (!match) {
							dismissed = "";
							return null;
						}
						const from = selection.head - match[1].length - 1;
						if (dismissed === `${from}:${match[1]}`) return null;
						const startRect = view.coordsAtPos(Math.max(line.from, from));
						const endRect = view.coordsAtPos(selection.head);
						const lineStartRect = view.coordsAtPos(line.from);
						const lineEndRect = view.coordsAtPos(line.to);
						const rects = [
							startRect,
							endRect,
							lineStartRect,
							lineEndRect,
						].filter((rect): rect is NonNullable<typeof rect> => Boolean(rect));
						const editorRect = view.dom.getBoundingClientRect();
						const fallbackRect = {
							left: editorRect.left + 24,
							right: editorRect.left + 24,
							top: Math.max(editorRect.top + 24, editorRect.bottom - 48),
							bottom: Math.max(editorRect.top + 48, editorRect.bottom - 24),
						};
						return {
							from,
							to: selection.head,
							query: match[1],
							rect: {
								left: rects.length
									? Math.min(...rects.map((rect) => rect.left))
									: fallbackRect.left,
								right: rects.length
									? Math.max(...rects.map((rect) => rect.right))
									: fallbackRect.right,
								top: rects.length
									? Math.min(...rects.map((rect) => rect.top))
									: fallbackRect.top,
								bottom: rects.length
									? Math.max(...rects.map((rect) => rect.bottom))
									: fallbackRect.bottom,
							},
							revealLine: () => {
								if (!view.dom.isConnected) return false;
								const head = view.state.selection.main.head;
								view.dispatch({
									effects: EditorView.scrollIntoView(head, {
										y: "start",
										yMargin: SCROLL_MARGIN,
									}),
								});
								return true;
							},
						};
					},
					write: (state) => {
						slashActive = Boolean(state);
						options.onSlashState?.(state);
					},
				});
			}
			destroy() {
				options.onSlashState?.(null);
			}
		},
		{
			eventHandlers: {
				scroll() {
					this.schedule();
				},
			},
		},
	);
	const selectionPlugin = ViewPlugin.fromClass(
		class {
			constructor(readonly view: EditorView) {
				this.measure();
			}
			update(update: ViewUpdate) {
				if (update.selectionSet || update.docChanged || update.viewportChanged)
					this.measure();
			}
			measure() {
				this.view.requestMeasure({
					read: (view) => {
						const selection = view.state.selection.main;
						if (selection.empty) return null;
						const start = view.coordsAtPos(selection.from);
						const end = view.coordsAtPos(selection.to);
						if (!start || !end) return null;
						return {
							from: selection.from,
							to: selection.to,
							text: view.state.sliceDoc(selection.from, selection.to),
							left: start.left,
							right: end.right,
							top: Math.min(start.top, end.top),
							bottom: Math.max(start.bottom, end.bottom),
						} satisfies EditorSelectionSnapshot;
					},
					write: (selection) => options.onSelectionChange?.(selection),
				});
			}
			destroy() {
				options.onSelectionChange?.(null);
			}
		},
	);
	const view = new EditorView({
		parent: options.parent,
		state: EditorState.create({
			doc: options.value,
			selection: { anchor: initialAnchor },
			extensions: [
				documentTitleDecoration,
				slashPlugin,
				selectionPlugin,
				markdown({
					base: markdownLanguage,
					codeLanguages: [...ATOMIC_CODE_LANGUAGES],
					extensions: highlightMarkdown,
				}),
				markdownLanguage.data.of({
					closeBrackets: {
						brackets: ["(", "[", "{", "'", '"', "*", "_", "`"],
					},
				}),
				closeBrackets(),
				startAsteriskList,
				extendEmphasisPair,
				autoCloseCodeFence,
				editorDisplayModeCompartment.of([]),
				history(),
				lineNumbers(),
				highlightActiveLine(),
				highlightSpecialChars(),
				drawSelection(),
				dropCursor(),
				rectangularSelection(),
				EditorState.allowMultipleSelections.of(true),
				indentOnInput(),
				EditorView.lineWrapping,
				placeholder(options.placeholder),
				atomicMarkdownSyntax,
				EditorView.contentAttributes.of({
					"aria-label": options.label,
					"data-testid": "affine-markdown-editor",
					spellcheck: "false",
				}),
				Prec.highest(
					keymap.of([
						{
							key: "Mod-s",
							run: () => {
								options.onSave();
								return true;
							},
						},
						{
							key: "Mod-b",
							run: (current) => {
								toggleInlineMarkdown(current, "**", options.placeholder);
								return true;
							},
						},
						{
							key: "Mod-i",
							run: (current) => {
								toggleInlineMarkdown(current, "*", options.placeholder);
								return true;
							},
						},
						{
							key: "Mod-Shift-x",
							run: (current) => {
								toggleInlineMarkdown(current, "~~", options.placeholder);
								return true;
							},
						},
						{
							key: "Mod-e",
							run: (current) => {
								toggleInlineMarkdown(current, "`", options.placeholder);
								return true;
							},
						},
						{
							key: "Mod-k",
							run: (current) => {
								insertMarkdownLinkPlaceholder(current);
								return true;
							},
						},
						{
							key: "ArrowDown",
							run: () =>
								slashActive && (options.onSlashKey?.("ArrowDown") ?? false),
						},
						{
							key: "ArrowUp",
							run: () =>
								slashActive && (options.onSlashKey?.("ArrowUp") ?? false),
						},
						{
							key: "PageDown",
							run: () =>
								slashActive && (options.onSlashKey?.("PageDown") ?? false),
						},
						{
							key: "PageUp",
							run: () =>
								slashActive && (options.onSlashKey?.("PageUp") ?? false),
						},
						{
							key: "Home",
							run: () => slashActive && (options.onSlashKey?.("Home") ?? false),
						},
						{
							key: "End",
							run: () => slashActive && (options.onSlashKey?.("End") ?? false),
						},
						{
							key: "Shift-Tab",
							run: (current) => dismissSlash(current),
						},
						{
							key: "Tab",
							run: () => slashActive && (options.onSlashKey?.("Tab") ?? false),
						},
						{
							key: "Enter",
							run: () =>
								slashActive && (options.onSlashKey?.("Enter") ?? false),
						},
					]),
				),
				EditorView.domEventHandlers({
					paste(event, current) {
						const files = [...(event.clipboardData?.files ?? [])].filter(
							(file) =>
								file.type.startsWith("image/") ||
								file.type.startsWith("video/") ||
								file.type.startsWith("audio/"),
						);
						if (!files.length) return false;
						if (options.onMediaFiles?.(files)) {
							event.preventDefault();
							return true;
						}
						const images = files.filter((file) =>
							file.type.startsWith("image/"),
						);
						if (!images.length) return false;
						event.preventDefault();
						void uploadEditorImages(current, images);
						return true;
					},
					drop(event, current) {
						const files = [...(event.dataTransfer?.files ?? [])].filter(
							(file) =>
								file.type.startsWith("image/") ||
								file.type.startsWith("video/") ||
								file.type.startsWith("audio/"),
						);
						if (!files.length) return false;
						if (options.onMediaFiles?.(files)) {
							event.preventDefault();
							return true;
						}
						const images = files.filter((file) =>
							file.type.startsWith("image/"),
						);
						if (!images.length) return false;
						event.preventDefault();
						void uploadEditorImages(current, images);
						return true;
					},
					keydown(event, current) {
						if (!slashActive || event.isComposing || event.keyCode === 229)
							return false;
						if (event.key === "Escape") {
							dismissSlash(current);
							event.preventDefault();
							return true;
						}
						if (event.key === "Tab" && event.shiftKey) {
							dismissSlash(current);
							event.preventDefault();
							return true;
						}
						if (
							[
								"ArrowUp",
								"ArrowDown",
								"PageUp",
								"PageDown",
								"Home",
								"End",
								"Enter",
								"Tab",
							].includes(event.key) &&
							options.onSlashKey?.(event.key)
						) {
							event.preventDefault();
							return true;
						}
						return false;
					},
				}),
				keymap.of([
					...closeBracketsKeymap,
					...markdownKeymap,
					indentWithTab,
					...defaultKeymap,
					...historyKeymap,
				]),
				EditorView.updateListener.of((update) => {
					if (update.docChanged) options.onChange(update.state.doc.toString());
					if (update.docChanged || update.selectionSet)
						options.onFormatState?.(readEditorFormatState(update.state));
				}),
			],
		}),
	});
	view.scrollDOM.tabIndex = 0;
	view.scrollDOM.setAttribute("role", "region");
	view.scrollDOM.setAttribute("aria-label", options.label);
	options.onFormatState?.(readEditorFormatState(view.state));
	return view;
}

export function insertMarkdown(view: EditorView | null, text: string): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	view.dispatch({
		changes: { from, to, insert: text },
		selection: { anchor: from + text.length },
		scrollIntoView: true,
	});
	view.focus();
}

export function wrapMarkdown(
	view: EditorView | null,
	before: string,
	after: string = before,
): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	const content = view.state.sliceDoc(from, to);
	view.dispatch({
		changes: { from, to, insert: `${before}${content}${after}` },
		selection: { anchor: from + before.length, head: to + before.length },
		scrollIntoView: true,
	});
	view.focus();
}

export function toggleInlineMarkdown(
	view: EditorView | null,
	marker: string,
	_placeholder = "",
): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	const selected = view.state.sliceDoc(from, to);
	if (from === to) {
		const insert = `${marker}${marker}`;
		view.dispatch({
			changes: { from, insert },
			selection: { anchor: from + marker.length },
			scrollIntoView: true,
		});
		view.focus();
		return;
	}
	if (
		selected.startsWith(marker) &&
		selected.endsWith(marker) &&
		selected.length >= marker.length * 2
	) {
		const inner = selected.slice(marker.length, -marker.length);
		view.dispatch({
			changes: { from, to, insert: inner },
			selection: { anchor: from, head: from + inner.length },
			scrollIntoView: true,
		});
		view.focus();
		return;
	}
	const before = view.state.sliceDoc(Math.max(0, from - marker.length), from);
	const after = view.state.sliceDoc(
		to,
		Math.min(view.state.doc.length, to + marker.length),
	);
	if (before === marker && after === marker) {
		view.dispatch({
			changes: {
				from: from - marker.length,
				to: to + marker.length,
				insert: selected,
			},
			selection: { anchor: from - marker.length, head: to - marker.length },
			scrollIntoView: true,
		});
	} else {
		view.dispatch({
			changes: { from, to, insert: `${marker}${selected}${marker}` },
			selection: { anchor: from + marker.length, head: to + marker.length },
			scrollIntoView: true,
		});
	}
	view.focus();
}

function stripBlockPrefix(line: string): string {
	return line
		.replace(/^(\s*)#{1,6}\s+/, "$1")
		.replace(/^(\s*)>\s?/, "$1")
		.replace(/^(\s*)[-*+]\s+\[[ xX]\]\s+/, "$1")
		.replace(/^(\s*)[-*+]\s+/, "$1")
		.replace(/^(\s*)\d+\.\s+/, "$1");
}

export function setMarkdownBlock(
	view: EditorView | null,
	block: MarkdownBlockType,
): void {
	if (!view) return;
	const selection = view.state.selection.main;
	const start = view.state.doc.lineAt(selection.from);
	const end = view.state.doc.lineAt(selection.to);
	const originalLines = view.state.sliceDoc(start.from, end.to).split("\n");
	const lines = originalLines.map(stripBlockPrefix);
	const originalOffsets: number[] = [];
	let originalOffset = 0;
	for (let index = 0; index < lines.length; index++) {
		originalOffsets.push(originalOffset);
		originalOffset += originalLines[index].length + 1;
	}
	let order = 1;
	const transformed = lines.map((line) => {
		const indent = /^\s*/.exec(line)?.[0] ?? "";
		const content = line.slice(indent.length);
		switch (block) {
			case "paragraph":
				return `${indent}${content}`;
			case "h1":
			case "h2":
			case "h3":
			case "h4":
			case "h5":
			case "h6":
				return `${indent}${"#".repeat(Number(block.slice(1)))} ${content}`;
			case "quote":
				return `${indent}> ${content}`;
			case "bullet":
				return `${indent}- ${content}`;
			case "ordered":
				return `${indent}${order++}. ${content}`;
			case "task":
				return `${indent}- [ ] ${content}`;
			default:
				return line;
		}
	});
	const transformedOffsets: number[] = [];
	let transformedOffset = 0;
	for (let index = 0; index < transformed.length; index++) {
		transformedOffsets[index] = transformedOffset;
		transformedOffset += transformed[index].length + 1;
	}
	const mapPosition = (position: number) => {
		for (let index = 0; index < originalLines.length; index++) {
			const lineFrom = start.from + originalOffsets[index];
			const lineTo = lineFrom + originalLines[index].length;
			if (position > lineTo && index < originalLines.length - 1) continue;
			const stripped = lines[index];
			const indentLength = /^\s*/.exec(stripped)?.[0].length ?? 0;
			const oldMarkerLength = originalLines[index].length - stripped.length;
			const newMarkerLength = transformed[index].length - stripped.length;
			const contentOffset = Math.max(
				0,
				Math.min(
					stripped.length - indentLength,
					position - lineFrom - indentLength - oldMarkerLength,
				),
			);
			return (
				start.from +
				transformedOffsets[index] +
				indentLength +
				newMarkerLength +
				contentOffset
			);
		}
		return start.from + transformedOffset;
	};
	const insert = transformed.join("\n");
	const changes = view.state.changes({ from: start.from, to: end.to, insert });
	view.dispatch({
		changes,
		selection: {
			anchor: mapPosition(selection.anchor),
			head: mapPosition(selection.head),
		},
		scrollIntoView: true,
	});
	view.focus();
}

export function insertMarkdownLink(
	view: EditorView | null,
	url: string,
	label?: string,
): void {
	upsertMarkdownLink(view, url, label ?? "");
}

export function insertMarkdownLinkPlaceholder(
	view: EditorView | null,
	_placeholderLabel = "",
): void {
	if (!view) return;
	const existing = readMarkdownLinkSelection(view);
	if (existing) {
		const urlFrom = existing.from + existing.label.length + 3;
		view.dispatch({
			selection: {
				anchor: urlFrom,
				head: urlFrom + existing.url.length,
			},
			scrollIntoView: true,
		});
		view.focus();
		return;
	}
	const { from, to } = view.state.selection.main;
	const selected = view.state
		.sliceDoc(from, to)
		.replace(/[[\]\n]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	if (!selected) {
		const insert = "[]()";
		view.dispatch({
			changes: { from, to, insert },
			selection: { anchor: from + 1 },
			scrollIntoView: true,
		});
		view.focus();
		return;
	}
	const insert = `[${selected}]()`;
	const urlFrom = from + selected.length + 3;
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: urlFrom },
		scrollIntoView: true,
	});
	view.focus();
}

export function insertMarkdownTable(
	view: EditorView | null,
	rows: number,
	columns: number,
): void {
	if (!view) return;
	const width = Math.max(1, Math.min(12, columns));
	const height = Math.max(1, Math.min(30, rows));
	const header = `| ${Array.from({ length: width }, () => "  ").join(" | ")} |`;
	const divider = `| ${Array.from({ length: width }, () => "---").join(" | ")} |`;
	const body = Array.from(
		{ length: Math.max(0, height - 1) },
		() => `| ${Array.from({ length: width }, () => "  ").join(" | ")} |`,
	);
	const insert = `\n\n${[header, divider, ...body].join("\n")}\n\n`;
	const { from, to } = view.state.selection.main;
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from + 4 },
		scrollIntoView: true,
	});
	view.focus();
}

export function insertMarkdownFence(
	view: EditorView | null,
	language = "",
): void {
	if (!view) return;
	const fence = `\`\`\`${language.trim()}`;
	const { from, to } = view.state.selection.main;
	const selected = view.state.sliceDoc(from, to);
	if (selected) {
		view.dispatch({
			changes: {
				from,
				to,
				insert: `${fence}\n${selected}\n\`\`\``,
			},
			selection: {
				anchor: from + fence.length + 1,
				head: from + fence.length + 1 + selected.length,
			},
			scrollIntoView: true,
		});
	} else {
		const block = `\n\n${fence}\n\`\`\`\n\n`;
		view.dispatch({
			changes: { from, to, insert: block },
			selection: { anchor: from + 2 + fence.length + 1 },
			scrollIntoView: true,
		});
	}
	view.focus();
}

export function insertMarkdownFootnote(view: EditorView | null): void {
	if (!view) return;
	const source = view.state.doc.toString();
	const existing = [...source.matchAll(/\[\^(\d+)\]/g)].map((match) =>
		Number(match[1]),
	);
	const next = Math.max(0, ...existing) + 1;
	const reference = `[^${next}]`;
	const definition = `[^${next}]: `;
	const { from, to } = view.state.selection.main;
	const separator = source.trimEnd() ? "\n\n" : "";
	const suffix = `${separator}${definition}`;
	const changes =
		from === to && from === view.state.doc.length
			? [{ from, to, insert: `${reference}${suffix}` }]
			: [
					{ from, to, insert: reference },
					{ from: view.state.doc.length, insert: suffix },
				];
	const anchor =
		view.state.doc.length - (to - from) + reference.length + suffix.length;
	view.dispatch({
		changes,
		selection: { anchor },
		scrollIntoView: true,
	});
	view.focus();
}

export function clearInlineMarkdown(view: EditorView | null): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	if (from === to) return;
	const cleaned = view.state
		.sliceDoc(from, to)
		.replace(/\*\*(.+?)\*\*/g, "$1")
		.replace(/__(.+?)__/g, "$1")
		.replace(/~~(.+?)~~/g, "$1")
		.replace(/==(.+?)==/g, "$1")
		.replace(/`(.+?)`/g, "$1")
		.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
		.replace(/(^|[^_])_([^_\n]+)_/g, "$1$2");
	view.dispatch({
		changes: { from, to, insert: cleaned },
		selection: { anchor: from, head: from + cleaned.length },
		scrollIntoView: true,
	});
	view.focus();
}

export function runEditorUndo(view: EditorView | null): void {
	if (!view) return;
	undo(view);
	view.focus();
}

export function runEditorRedo(view: EditorView | null): void {
	if (!view) return;
	redo(view);
	view.focus();
}
