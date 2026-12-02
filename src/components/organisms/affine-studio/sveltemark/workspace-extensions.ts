import {
	atomicMarkdownSyntax,
	autoCloseCodeFence,
	extendEmphasisPair,
	startAsteriskList,
} from "@atomic-editor/editor";
import { markdownKeymap } from "@codemirror/lang-markdown";
import { Prec, type Extension } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	keymap,
	ViewPlugin,
	type ViewUpdate,
} from "@codemirror/view";
import {
	type EditorFormatState,
	type EditorSelectionSnapshot,
	readEditorFormatState,
	readEditorFrontmatter,
	type SlashCommandState,
	uploadEditorImages,
} from "../editor-adapter";
import { editorDisplayModeCompartment } from "../live-preview/editor-mode";

const SCROLL_MARGIN = 64;

interface WorkspaceExtensionOptions {
	documentId: string;
	onSave: () => void;
	onSlashState?: (state: SlashCommandState | null) => void;
	onSlashKey?: (key: string) => boolean;
	onFormatState?: (state: EditorFormatState) => void;
	onSelectionChange?: (state: EditorSelectionSnapshot | null) => void;
	onMediaFiles?: (files: File[]) => boolean;
	onSearch?: () => void;
	onAi?: () => void;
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

function slashExtension(options: WorkspaceExtensionOptions): Extension {
	let dismissed = "";
	let slashActive = false;
	const dismiss = (current: EditorView) => {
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
	const plugin = ViewPlugin.fromClass(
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
	const navigation = Prec.highest(
		keymap.of([
			{
				key: "ArrowDown",
				run: () =>
					slashActive && (options.onSlashKey?.("ArrowDown") ?? false),
			},
			{
				key: "ArrowUp",
				run: () => slashActive && (options.onSlashKey?.("ArrowUp") ?? false),
			},
			{
				key: "PageDown",
				run: () => slashActive && (options.onSlashKey?.("PageDown") ?? false),
			},
			{
				key: "PageUp",
				run: () => slashActive && (options.onSlashKey?.("PageUp") ?? false),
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
				run: (view) => dismiss(view),
			},
			{
				key: "Tab",
				run: () => slashActive && (options.onSlashKey?.("Tab") ?? false),
			},
			{
				key: "Enter",
				run: () => slashActive && (options.onSlashKey?.("Enter") ?? false),
			},
		]),
	);
	const keyboard = EditorView.domEventHandlers({
		keydown(event, view) {
			if (!slashActive || event.isComposing || event.key === "Process")
				return false;
			if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey)) {
				if (!dismiss(view)) return false;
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
	});
	const capture = ViewPlugin.fromClass(
		class {
			private readonly keydown = (event: KeyboardEvent) => {
				const shortcut = event.ctrlKey || event.metaKey;
				if (shortcut && ["f", "h"].includes(event.key.toLowerCase())) {
					options.onSearch?.();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				if (shortcut && event.key.toLowerCase() === "j") {
					options.onAi?.();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				if (!slashActive || event.isComposing || event.key === "Process")
					return;
				if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey)) {
					if (!dismiss(this.view)) return;
					event.preventDefault();
					event.stopPropagation();
					return;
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
					event.stopPropagation();
				}
			};
			constructor(readonly view: EditorView) {
				view.dom.addEventListener("keydown", this.keydown, true);
			}
			destroy() {
				this.view.dom.removeEventListener("keydown", this.keydown, true);
			}
		},
	);
	return [plugin, navigation, keyboard, capture];
}

function selectionExtension(options: WorkspaceExtensionOptions): Extension {
	return ViewPlugin.fromClass(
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
}

function mediaExtension(options: WorkspaceExtensionOptions): Extension {
	const handle = (event: ClipboardEvent | DragEvent, view: EditorView) => {
		const transfer =
			event instanceof ClipboardEvent
				? event.clipboardData
				: event.dataTransfer;
		const files = [...(transfer?.files ?? [])].filter(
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
		const images = files.filter((file) => file.type.startsWith("image/"));
		if (!images.length) return false;
		event.preventDefault();
		void uploadEditorImages(view, images);
		return true;
	};
	return EditorView.domEventHandlers({
		paste(event, view) {
			return handle(event, view);
		},
		drop(event, view) {
			return handle(event, view);
		},
	});
}

export function createSvelteMarkWorkspaceExtensions(
	options: WorkspaceExtensionOptions,
): Extension[] {
	return [
		documentTitleDecoration,
		atomicMarkdownSyntax,
		startAsteriskList,
		extendEmphasisPair,
		autoCloseCodeFence,
		Prec.high(keymap.of(markdownKeymap)),
		editorDisplayModeCompartment.of([]),
		slashExtension(options),
		selectionExtension(options),
		mediaExtension(options),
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
					key: "Mod-f",
					run: () => {
						options.onSearch?.();
						return true;
					},
				},
				{
					key: "Mod-h",
					run: () => {
						options.onSearch?.();
						return true;
					},
				},
				{
					key: "Mod-j",
					run: () => {
						options.onAi?.();
						return true;
					},
				},
			]),
		),
		EditorView.updateListener.of((update) => {
			if (update.docChanged || update.selectionSet)
				options.onFormatState?.(readEditorFormatState(update.state));
		}),
		EditorView.contentAttributes.of({
			"data-shi-rone-document": options.documentId,
		}),
	];
}
