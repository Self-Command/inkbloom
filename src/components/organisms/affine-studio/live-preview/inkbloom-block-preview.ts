import {
	type EditorState,
	type Extension,
	Prec,
	type Range,
	StateField,
	type Text,
} from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	WidgetType,
} from "@codemirror/view";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { url } from "@utils/url-utils";
import FrontmatterProperties from "../FrontmatterProperties";
import { frontmatterPropertyRows } from "../frontmatter-properties-model";
import { type AdvancedBlock, scanAdvancedBlocks } from "./advanced-blocks";

export interface LivePreviewContext {
	documentId: string;
	documentPath?: string;
	format: "markdown" | "mdx";
	previewUrl?: string;
	onEditProperties?: () => void;
}

const cache = new Map<string, string>();
const heightCache = new Map<string, number>();
const pending = new Map<string, Promise<string>>();
const MAX_CACHE = 80;

type PreviewPresentation = "gallery" | "inline";

function sourceKey(
	source: string,
	format: string,
	documentId: string,
	presentation: PreviewPresentation,
): string {
	let hash = 2166136261;
	for (let index = 0; index < source.length; index++) {
		hash ^= source.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return `${format}:${documentId}:${presentation}:${source.length}:${(hash >>> 0).toString(36)}`;
}

function estimatedHeight(source: string, kind: AdvancedBlock["kind"]): number {
	if (kind === "inline") return 32;
	const lines = Math.max(1, source.split("\n").length);
	return Math.min(1_200, Math.max(96, lines * 28 + 24));
}

function rememberHeight(key: string, height: number): number {
	heightCache.set(key, height);
	if (heightCache.size > MAX_CACHE) {
		const oldest = heightCache.keys().next().value;
		if (oldest !== undefined) heightCache.delete(oldest);
	}
	return height;
}

async function renderBlock(
	source: string,
	context: LivePreviewContext,
	presentation: PreviewPresentation,
): Promise<string> {
	const key = sourceKey(
		source,
		context.format,
		context.documentId,
		presentation,
	);
	const cached = cache.get(key);
	if (cached) return cached;
	const existing = pending.get(key);
	if (existing) return existing;
	const request = fetch(context.previewUrl ?? url("/__studio/preview/"), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			markdown: source,
			format: context.format,
			presentation,
			documentId: context.documentId,
		}),
	})
		.then(async (response) => {
			if (!response.ok) throw new Error(String(response.status));
			const payload = (await response.json()) as { html?: unknown };
			if (typeof payload.html !== "string")
				throw new Error("Invalid preview response");
			cache.set(key, payload.html);
			if (cache.size > MAX_CACHE) {
				const oldest = cache.keys().next().value;
				if (oldest !== undefined) cache.delete(oldest);
			}
			return payload.html;
		})
		.finally(() => pending.delete(key));
	pending.set(key, request);
	return request;
}

function syncTheme(frame: HTMLIFrameElement) {
	const styles = getComputedStyle(document.documentElement);
	const variables: Record<string, string> = {};
	for (const property of styles)
		if (property.startsWith("--"))
			variables[property] = styles.getPropertyValue(property);
	frame.contentWindow?.postMessage(
		{
			type: "inkbloom:studio-theme",
			dark: document.documentElement.classList.contains("dark"),
			variables,
		},
		location.origin,
	);
}

function prepareEmbeddedDocument(
	frame: HTMLIFrameElement,
	kind: AdvancedBlock["kind"],
) {
	const embedded = frame.contentDocument;
	if (!embedded) return;
	embedded.documentElement.style.minHeight = "0";
	embedded.documentElement.style.background =
		kind === "inline" ? "transparent" : "";
	embedded.documentElement.style.overflow = "hidden";
	embedded.body.style.minHeight = "0";
	embedded.body.style.overflow = "hidden";
	const pageHeightExtend = embedded.querySelector<HTMLElement>(
		"#page-height-extend",
	);
	if (pageHeightExtend) pageHeightExtend.style.display = "none";
	const preview = embedded.querySelector<HTMLElement>("#studio-native-preview");
	if (!preview) return;
	preview.style.minHeight = "0";
	if (kind === "inline") {
		embedded.body.style.margin = "0";
		embedded.body.style.background = "transparent";
		embedded.body.style.overflow = "hidden";
		embedded.body.style.fontSize = "0";
		embedded.body.style.lineHeight = "0";
		for (const child of embedded.body.children) {
			if (child === preview) continue;
			if (["SCRIPT", "STYLE", "LINK"].includes(child.tagName)) continue;
			(child as HTMLElement).style.display = "none";
		}
		embedded.documentElement.style.height = "100%";
		embedded.body.style.height = "100%";
		embedded.body.style.position = "relative";
		preview.style.position = "absolute";
		preview.style.inset = "0 0 auto";
		preview.style.width = "100%";
		preview.style.padding = "0";
		preview.style.background = "transparent";
	} else {
		preferredEmbeddedOverflow(embedded);
	}
}

function preferredEmbeddedOverflow(embedded: Document) {
	embedded.documentElement.style.overflowX = "auto";
	embedded.documentElement.style.overflowY = "hidden";
	embedded.body.style.overflowX = "auto";
	embedded.body.style.overflowY = "hidden";
	const preview = embedded.querySelector<HTMLElement>("#studio-native-preview");
	if (preview) {
		preview.style.overflowX = "auto";
		preview.style.overflowY = "hidden";
		preview.style.maxWidth = "100%";
	}
	const markdown = embedded.querySelector<HTMLElement>("#studio-preview-markdown");
	if (markdown) {
		markdown.style.maxWidth = "100%";
		markdown.style.overflowX = "auto";
	}
}

function measuredHeight(
	frame: HTMLIFrameElement,
	kind: AdvancedBlock["kind"],
): number {
	const embedded = frame.contentDocument;
	if (!embedded) return kind === "inline" ? 32 : 72;
	const preview = embedded.querySelector<HTMLElement>("#studio-native-preview");
	const content = embedded.querySelector<HTMLElement>(
		"#studio-preview-markdown",
	);
	const candidate =
		kind === "inline"
			? (preview?.getBoundingClientRect().height ?? content?.scrollHeight ?? 24)
			: (preview?.getBoundingClientRect().height ??
				content?.scrollHeight ??
				embedded.body.scrollHeight);
	return Math.max(kind === "inline" ? 24 : 72, Math.ceil(candidate));
}

function titleFromFrontmatter(frontmatter: string): string | undefined {
	const row = frontmatterPropertyRows(frontmatter).find(
		(property) => property.key === "title",
	);
	return typeof row?.value === "string" ? row.value : undefined;
}

class InkbloomBlockWidget extends WidgetType {
	constructor(
		readonly source: string,
		readonly previewSource: string,
		readonly context: LivePreviewContext,
		readonly from: number,
		readonly to: number,
		readonly readOnly: boolean,
		readonly kind: AdvancedBlock["kind"],
	) {
		super();
	}

	eq(other: InkbloomBlockWidget): boolean {
		return (
			other.source === this.source &&
			other.previewSource === this.previewSource &&
			other.context.documentId === this.context.documentId &&
			other.context.format === this.context.format &&
			other.to === this.to &&
			other.readOnly === this.readOnly &&
			other.kind === this.kind
		);
	}

	private propertiesElement(view: EditorView) {
		return createElement(FrontmatterProperties, {
			frontmatter: this.source,
			documentPath: this.context.documentPath,
			onEdit: this.context.onEditProperties,
			readOnly: this.readOnly,
			onChange: this.readOnly
				? undefined
				: (next: string) => {
						if (next === this.source) return;
						const from = this.from;
						const to = this.to;
						queueMicrotask(() => {
							if (!view.dom.isConnected) return;
							const previousTitle = titleFromFrontmatter(this.source);
							const nextTitle = titleFromFrontmatter(next);
							const after = view.state.doc.sliceString(to);
							const heading = /^(\r?\n(?:\r?\n)?)(#[ \t]+.*)(?=\r?\n|$)/.exec(
								after,
							);
							const changes: Array<{
								from: number;
								to?: number;
								insert: string;
							}> = [{ from, to, insert: next }];
							if (
								heading &&
								nextTitle !== undefined &&
								nextTitle !== previousTitle
							) {
								const headingFrom = to + heading[1].length;
								changes.push({
									from: headingFrom,
									to: headingFrom + heading[2].length,
									insert: `# ${nextTitle}`,
								});
							}
							view.dispatch({
								changes,
								userEvent: "input.frontmatter-property",
							});
						});
					},
		});
	}

	toDOM(view: EditorView): HTMLElement {
		const root = document.createElement("div");
		root.className = "as-live-inkbloom-block";
		root.dataset.kind = this.kind;
		if (this.kind === "properties") {
			const mount = document.createElement("div");
			mount.className = "as-live-frontmatter-properties";
			root.append(mount);
			const reactRoot = createRoot(mount);
			reactRoot.render(this.propertiesElement(view));
			(root as HTMLElement & { __reactRoot?: ReturnType<typeof createRoot> }).__reactRoot =
				reactRoot;
			root.setAttribute("aria-label", "Inkbloom 文档属性");
			return root;
		}
		if (this.kind === "definition") {
			root.hidden = true;
			root.setAttribute("aria-hidden", "true");
			return root;
		}
		root.tabIndex = 0;
		root.setAttribute("aria-label", "Inkbloom rendered block");
		root.title = "双击编辑源码";

		const status = document.createElement("div");
		status.className = "as-live-inkbloom-state";
		status.textContent = "正在使用 Inkbloom 渲染…";
		root.append(status);

		const cleanup: Array<() => void> = [];
		const keepRendered = (event: MouseEvent) => {
			if (event.button !== 0 || this.readOnly) return;
			const target = event.target;
			if (
				target instanceof Element &&
				target.closest("button, a, input, select, textarea, summary")
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			root.focus({ preventScroll: true });
		};
		const revealSource = (event: MouseEvent) => {
			if (event.button !== 0 || this.readOnly) return;
			event.preventDefault();
			event.stopPropagation();
			const current =
				EditorView.findFromDOM(root)?.posAtDOM(root, 0) ?? this.from;
			view.dispatch({
				selection: { anchor: current },
				scrollIntoView: true,
				userEvent: "select.pointer",
			});
			view.focus();
		};
		root.addEventListener("mousedown", keepRendered);
		root.addEventListener("dblclick", revealSource);
		cleanup.push(() => root.removeEventListener("mousedown", keepRendered));
		cleanup.push(() => root.removeEventListener("dblclick", revealSource));
		root.addEventListener("keydown", (event) => {
			if (!this.readOnly && (event.key === "Enter" || event.key === " ")) {
				event.preventDefault();
				revealSource(new MouseEvent("mousedown", { button: 0 }));
			}
		});

		const themeObserver = new MutationObserver(() => {
			const frame = root.querySelector("iframe");
			if (frame) syncTheme(frame);
		});
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		cleanup.push(() => themeObserver.disconnect());
		root.addEventListener("as-live-preview-destroy", () => {
			for (const dispose of cleanup) dispose();
		});

		const presentation: PreviewPresentation =
			this.kind === "inline" ? "inline" : "gallery";
		const key = sourceKey(
			this.previewSource,
			this.context.format,
			this.context.documentId,
			presentation,
		);
		const attachFrame = (html: string) => {
			status.remove();
			const frame = document.createElement("iframe");
			frame.className = "as-live-inkbloom-frame";
			frame.title = "Inkbloom rendered Markdown";
			frame.tabIndex = -1;
			frame.sandbox.add("allow-scripts", "allow-same-origin");
			frame.style.height = `${
				heightCache.get(key) ?? estimatedHeight(this.previewSource, this.kind)
			}px`;
			frame.srcdoc = html;
			let prepared = false;
			let settling = false;
			let refreshAttempts = 0;
			let refreshTimer: ReturnType<typeof setTimeout> | undefined;
			const fit = () => {
				if (!root.isConnected || !frame.isConnected) return;
				const measured = measuredHeight(frame, this.kind);
				const next =
					this.kind === "inline" ? Math.min(1_000, measured) : measured;
				frame.style.height = `${rememberHeight(key, next)}px`;
				frame.dataset.fitted = "true";
			};
			const prepare = () => {
				if (prepared) return;
				const embedded = frame.contentDocument;
				if (!embedded?.querySelector("#studio-native-preview")) return;
				syncTheme(frame);
				try {
					prepareEmbeddedDocument(frame, this.kind);
					if (!this.readOnly) {
						const onMouseDown = (event: MouseEvent) => {
							if (event.button !== 0) return;
							event.preventDefault();
							event.stopPropagation();
							root.focus({ preventScroll: true });
						};
						const onDoubleClick = (event: MouseEvent) => revealSource(event);
						embedded.addEventListener("mousedown", onMouseDown);
						embedded.addEventListener("dblclick", onDoubleClick);
						cleanup.push(() =>
							embedded.removeEventListener("mousedown", onMouseDown),
						);
						cleanup.push(() =>
							embedded.removeEventListener("dblclick", onDoubleClick),
						);
					}
					const resizeObserver = new ResizeObserver(fit);
					const observed = embedded.querySelector("#studio-native-preview");
					if (observed) resizeObserver.observe(observed);
					cleanup.push(() => resizeObserver.disconnect());
					prepared = true;
				} catch {
					/* The sandbox can reject DOM access in hardened environments. */
				}
			};
			const settle = () => {
				if (settling) return;
				settling = true;
				let settleFrames = 0;
				const step = () => {
					if (!root.isConnected) {
						settling = false;
						return;
					}
					fit();
					if (settleFrames++ < 8) requestAnimationFrame(step);
					else settling = false;
				};
				step();
			};
			const refresh = () => {
				if (refreshTimer !== undefined) clearTimeout(refreshTimer);
				refreshTimer = undefined;
				if (!root.isConnected) return;
				prepare();
				fit();
				if (!prepared && refreshAttempts++ < 40) {
					refreshTimer = setTimeout(refresh, 50);
					return;
				}
				settle();
			};
			cleanup.push(() => {
				if (refreshTimer !== undefined) clearTimeout(refreshTimer);
			});
			frame.addEventListener("load", () => {
				refresh();
				void frame.contentDocument?.fonts.ready.then(() => {
					refresh();
				});
			});
			const rootObserver = new ResizeObserver(() => {
				if (!root.isConnected) return;
				refreshAttempts = 0;
				refresh();
			});
			rootObserver.observe(root);
			cleanup.push(() => rootObserver.disconnect());
			root.append(frame);
			refresh();
		};
		const rendered = cache.get(key);
		if (rendered) attachFrame(rendered);
		else
			void renderBlock(this.previewSource, this.context, presentation)
				.then(attachFrame)
			.catch(() => {
				status.textContent = "Inkbloom 预览失败，点击编辑源码";
			});

		return root;
	}

	destroy(dom: HTMLElement): void {
		dom.dispatchEvent(new Event("as-live-preview-destroy"));
		(
			dom as HTMLElement & { __reactRoot?: ReturnType<typeof createRoot> }
		).__reactRoot?.unmount();
	}

	ignoreEvent(): boolean {
		return true;
	}
}

const blocksByDocument = new WeakMap<Text, AdvancedBlock[]>();

function documentBlocks(state: EditorState): AdvancedBlock[] {
	const doc = state.doc;
	const cached = blocksByDocument.get(doc);
	if (cached) return cached;
	const blocks = scanAdvancedBlocks(doc.toString());
	blocksByDocument.set(doc, blocks);
	return blocks;
}

function buildDecorations(
	state: EditorState,
	context: LivePreviewContext,
): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	const blocks = documentBlocks(state);
	const head = state.selection.main.head;
	const activeBlock = state.readOnly
		? null
		: blocks.reduce<AdvancedBlock | null>((active, block) => {
				if (head < block.from || head > block.to) return active;
				if (!active) return block;
				return block.to - block.from < active.to - active.from ? block : active;
			}, null);
	for (const block of blocks) {
		if (block === activeBlock) continue;
		ranges.push(
			Decoration.replace({
				block: true,
				widget: new InkbloomBlockWidget(
					block.source,
					block.previewSource,
					context,
					block.from,
					block.to,
					state.readOnly,
					block.kind,
				),
			}).range(block.from, block.to),
		);
	}
	return Decoration.set(ranges, true);
}

export function inkbloomBlockPreview(context: LivePreviewContext): Extension {
	const field = StateField.define<DecorationSet>({
		create: (state) => buildDecorations(state, context),
		update: (_value, transaction) =>
			transaction.docChanged || transaction.selection !== undefined
				? buildDecorations(transaction.state, context)
				: _value,
		provide: (value) => EditorView.decorations.from(value),
	});
	return Prec.highest([
		field,
		EditorView.atomicRanges.of(
			(view) => view.state.field(field, false) ?? Decoration.none,
		),
	]);
}
