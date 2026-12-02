/**
 * MIT adaptation of AFFiNE 92fa91066c50a46dda955417de9ab2e27569ed9b:
 * blocksuite/affine/widgets/slash-menu/src/{slash-menu-popover,styles}.ts.
 * Retains group headings, 44px icon rows, hover selection, editor-kept focus,
 * arrow/Enter navigation, and the adjacent figure/caption preview. The preview
 * figure is Inkbloom's real renderer rather than a donor illustration.
 */

import { Button, Icon, IconButton } from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { filterSlashEntries, type SlashCommandState } from "./editor-adapter";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import {
	type SyntaxCatalogEntry,
	syntaxCatalogSections,
} from "./syntax-catalog";
import {
	syntaxDisplayDescription,
	syntaxDisplayName,
	syntaxFormatLabel,
	syntaxSourceForLang,
} from "./syntax-localization";
import "./slash-command.css";

const sectionKey: Record<string, Key> = {
	basic: Key.asLBasic,
	gfm: Key.asLGfm,
	inline: Key.asLInline,
	containers: Key.asLContainers,
	code: Key.asLCode,
	media: Key.asLMedia,
	files: Key.asLFiles,
	html: Key.asLHtml,
	mdx: Key.asLMdx,
	metadata: Key.asLMetadata,
};
const sectionIcon: Record<string, string> = {
	basic: "text",
	gfm: "doc",
	inline: "edit",
	containers: "panel",
	code: "code",
	media: "image",
	files: "folder",
	html: "code",
	mdx: "code",
	metadata: "settings",
};
const previewCache = new Map<string, string>();
const DESKTOP_MIN_HEIGHT = 174;
const MOBILE_MIN_HEIGHT = 166;
const DESKTOP_IDEAL_HEIGHT = 436;
const MOBILE_IDEAL_HEIGHT = 420;
const DESKTOP_PADDING = 12;
const MOBILE_PADDING = 8;
const ANCHOR_GAP = 10;
const PREVIEW_MIN_HEIGHT = 300;

type OverlaySide = "top" | "bottom";
type PreviewMode = "side" | "stacked" | "hidden";

export interface SlashCommandMenuProps {
	state: SlashCommandState;
	documentId: string;
	onChoose: (entry: SyntaxCatalogEntry) => void;
	onClose: () => void;
	onKeyHandler: (handler: ((key: string) => boolean) | null) => void;
}

export function SlashCommandMenu({
	state,
	documentId,
	onChoose,
	onClose,
	onKeyHandler,
}: SlashCommandMenuProps): ReactElement | null {
	const entries = useMemo(
		() => filterSlashEntries(state.query, STUDIO_LANGUAGE),
		[state.query],
	);
	const [activeIndex, setActiveIndex] = useState(0);
	const [html, setHTML] = useState<string | null>(null);
	const [previewStatus, setPreviewStatus] = useState<
		"loading" | "ready" | "error"
	>("loading");
	const [retry, setRetry] = useState(0);
	const [layoutRevision, setLayoutRevision] = useState(0);
	const [viewport, setViewport] = useState({
		width: window.innerWidth,
		height: window.visualViewport?.height ?? window.innerHeight,
		left: window.visualViewport?.offsetLeft ?? 0,
		top: window.visualViewport?.offsetTop ?? 0,
	});
	const root = useRef<HTMLDivElement>(null);
	const frame = useRef<HTMLIFrameElement>(null);
	const sideRef = useRef<OverlaySide | null>(null);
	const scrollAttempted = useRef(false);
	const scrollTimer = useRef<number | undefined>(undefined);
	const currentState = useRef(state);
	currentState.current = state;
	const active =
		entries[Math.min(activeIndex, Math.max(0, entries.length - 1))];
	const activeRef = useRef(active);
	activeRef.current = active;
	const entryCount = entries.length;
	const compact = viewport.width <= 700;
	const activeSource = active
		? syntaxSourceForLang(active, STUDIO_LANGUAGE)
		: "";
	const key = active ? `${documentId}\0${active.id}\0${activeSource}` : "";

	useLayoutEffect(() => {
		void state.query;
		setActiveIndex(0);
	}, [state.query]);
	useLayoutEffect(() => {
		onKeyHandler((key) => {
			const count = Math.max(1, entryCount);
			if (
				["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(
					key,
				)
			) {
				setActiveIndex((value) => {
					if (key === "Home") return 0;
					if (key === "End") return count - 1;
					const step =
						key === "PageUp" || key === "PageDown"
							? 8
							: key === "ArrowDown"
								? 1
								: -1;
					return (value + step + count) % count;
				});
				return true;
			}
			if (key === "Enter" || key === "Tab") {
				if (activeRef.current) onChoose(activeRef.current);
				return true;
			}
			if (key === "Shift+Tab") {
				onClose();
				return true;
			}
			return false;
		});
		return () => onKeyHandler(null);
	}, [entryCount, onChoose, onClose, onKeyHandler]);
	useLayoutEffect(() => {
		root.current
			?.querySelector(`[data-command-index="${activeIndex}"]`)
			?.scrollIntoView({ block: "nearest" });
		const editor = document.querySelector<HTMLElement>(".as-write .cm-content");
		if (editor) {
			editor.setAttribute("aria-haspopup", "listbox");
			editor.setAttribute("aria-controls", "as-slash-listbox");
			if (active)
				editor.setAttribute(
					"aria-activedescendant",
					`as-slash-option-${activeIndex}`,
				);
			else editor.removeAttribute("aria-activedescendant");
		}
	}, [active, activeIndex]);
	useEffect(
		() => () => {
			const editor = document.querySelector<HTMLElement>(
				".as-write .cm-content",
			);
			editor?.removeAttribute("aria-haspopup");
			editor?.removeAttribute("aria-controls");
			editor?.removeAttribute("aria-activedescendant");
			if (scrollTimer.current !== undefined)
				window.clearTimeout(scrollTimer.current);
		},
		[],
	);

	const syncTheme = useCallback(() => {
		const styles = getComputedStyle(document.documentElement);
		const variables: Record<string, string> = {};
		for (const property of styles)
			if (property.startsWith("--"))
				variables[property] = styles.getPropertyValue(property);
		frame.current?.contentWindow?.postMessage(
			{
				type: "inkbloom:studio-theme",
				dark: document.documentElement.classList.contains("dark"),
				variables,
			},
			location.origin,
		);
	}, []);
	useEffect(() => {
		const observer = new MutationObserver(syncTheme);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		const resize = () =>
			setViewport({
				width: window.innerWidth,
				height: window.visualViewport?.height ?? window.innerHeight,
				left: window.visualViewport?.offsetLeft ?? 0,
				top: window.visualViewport?.offsetTop ?? 0,
			});
		const outside = (event: MouseEvent) => {
			if (
				root.current &&
				!root.current.contains(event.target as Node) &&
				!(event.target as Element).closest?.(".cm-editor")
			)
				onClose();
		};
		window.addEventListener("resize", resize);
		window.visualViewport?.addEventListener("resize", resize);
		window.visualViewport?.addEventListener("scroll", resize);
		document.addEventListener("mousedown", outside);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", resize);
			window.visualViewport?.removeEventListener("resize", resize);
			window.visualViewport?.removeEventListener("scroll", resize);
			document.removeEventListener("mousedown", outside);
		};
	}, [onClose, syncTheme]);
	useEffect(() => {
		if (!active) return;
		void retry;
		const cached = previewCache.get(key);
		if (cached) {
			setHTML(cached);
			setPreviewStatus("ready");
			return;
		}
		const controller = new AbortController();
		setHTML(null);
		setPreviewStatus("loading");
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(url("/__studio/preview/"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						markdown: activeSource,
						format: active.previewRenderer ?? active.format,
						presentation: "gallery",
						documentId,
					}),
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const result = await response.json();
				if (typeof result.html !== "string")
					throw new Error("Invalid preview response");
				if (!controller.signal.aborted) {
					previewCache.set(key, result.html);
					if (previewCache.size > 30) {
						const oldest = previewCache.keys().next().value;
						if (oldest !== undefined) previewCache.delete(oldest);
					}
					setHTML(result.html);
					setPreviewStatus("ready");
				}
			} catch {
				if (!controller.signal.aborted) setPreviewStatus("error");
			}
		}, 140);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [active, activeSource, documentId, key, retry]);

	const padding = compact ? MOBILE_PADDING : DESKTOP_PADDING;
	const minHeight = compact ? MOBILE_MIN_HEIGHT : DESKTOP_MIN_HEIGHT;
	const idealHeight = compact ? MOBILE_IDEAL_HEIGHT : DESKTOP_IDEAL_HEIGHT;
	const protectedRect = {
		left: state.rect.left - 4,
		right: state.rect.right + 4,
		top: state.rect.top - 4,
		bottom: state.rect.bottom + 4,
	};
	const viewportRight = viewport.left + viewport.width;
	const viewportBottom = viewport.top + viewport.height;
	const availableAbove = Math.max(
		0,
		protectedRect.top - ANCHOR_GAP - viewport.top - padding,
	);
	const availableBelow = Math.max(
		0,
		viewportBottom - protectedRect.bottom - ANCHOR_GAP - padding,
	);
	const availableFor = (value: OverlaySide) =>
		value === "bottom" ? availableBelow : availableAbove;
	const currentSide = sideRef.current;
	const side: OverlaySide = currentSide
		? availableFor(currentSide) >= minHeight
			? currentSide
			: availableBelow >= idealHeight
				? "bottom"
				: availableAbove >= idealHeight
					? "top"
					: availableBelow >= availableAbove
						? "bottom"
						: "top"
		: availableBelow >= idealHeight
			? "bottom"
			: availableAbove >= idealHeight
				? "top"
				: availableBelow >= availableAbove
					? "bottom"
					: "top";
	sideRef.current = side;
	const availableHeight = availableFor(side);
	const canRender = availableHeight >= minHeight;
	const maxWidth = Math.max(0, viewport.width - padding * 2);
	const width = Math.min(compact ? maxWidth : 680, maxWidth);
	const fallbackHeight = Math.max(
		120,
		Math.min(viewport.height - padding * 2, compact ? 180 : 220),
	);
	const height = canRender
		? Math.min(idealHeight, availableHeight)
		: fallbackHeight;
	const viewportLeft = viewport.left + padding;
	const left = Math.max(
		viewportLeft,
		Math.min(protectedRect.left, viewportRight - padding - width),
	);
	const preferredTop =
		side === "bottom"
			? protectedRect.bottom + ANCHOR_GAP
			: protectedRect.top - ANCHOR_GAP - height;
	const top = canRender
		? preferredTop
		: Math.max(
				viewport.top + padding,
				Math.min(preferredTop, viewportBottom - padding - height),
			);
	const previewMode: PreviewMode =
		!active || height < PREVIEW_MIN_HEIGHT
			? "hidden"
			: width >= 640
				? "side"
				: "stacked";

	useEffect(() => {
		void layoutRevision;
		if (canRender) return;
		if (!scrollAttempted.current) {
			scrollAttempted.current = true;
			const revealed = currentState.current.revealLine?.() ?? false;
			scrollTimer.current = window.setTimeout(
				() => {
					setLayoutRevision((value) => value + 1);
				},
				revealed ? 140 : 0,
			);
		}
	}, [canRender, layoutRevision]);

	const groupName = (section: string) =>
		sectionKey[section]
			? i18n(sectionKey[section])
			: (syntaxCatalogSections.find((item) => item.id === section)?.name ??
				section);
	const body = (
		<div
			className={`as-slash-menu ${compact ? "is-compact" : ""} ${previewMode === "stacked" ? "is-stacked" : ""} ${previewMode === "hidden" ? "is-preview-hidden" : ""}`}
			ref={root}
			style={{ left, top, width, height }}
			data-testid="as-slash-menu"
			data-side={side}
			data-preview-mode={previewMode}
		>
			<header className="as-slash-search">
				<Icon name="search" size={17} />
				<span>
					{state.query ? `/${state.query}` : i18n(Key.asESyntaxSearch)}
				</span>
				<kbd>Esc</kbd>
				<IconButton
					label={i18n(Key.close)}
					icon={<Icon name="close" size={15} />}
					onClick={onClose}
					tabIndex={-1}
					onMouseDown={(event) => event.preventDefault()}
				/>
			</header>
			<div className="as-slash-content">
				<div
					className="as-slash-list"
					role="listbox"
					aria-label={i18n(Key.asEInsert)}
					id="as-slash-listbox"
					data-catalog-count={entryCount}
				>
					{entries.map((entry, index) => (
						<div key={entry.id}>
							{(index === 0 ||
								entry.section !== entries[index - 1].section) && (
								<div className="as-slash-group">{groupName(entry.section)}</div>
							)}
							<Button
								variant="plain"
								contentClassName="as-slash-item-content"
								role="option"
								aria-selected={entry.id === active?.id}
								id={`as-slash-option-${index}`}
								data-command-index={index}
								data-entry-id={entry.id}
								className={`as-slash-item ${entry.id === active?.id ? "is-active" : ""}`}
								onMouseMove={() => setActiveIndex(index)}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => onChoose(entry)}
							>
								<span className="as-slash-item-icon">
									<Icon name={sectionIcon[entry.section] ?? "doc"} size={19} />
								</span>
								<span className="as-slash-item-text">
									<strong>{syntaxDisplayName(entry, STUDIO_LANGUAGE)}</strong>
									<small>
										{syntaxDisplayDescription(entry, STUDIO_LANGUAGE)}
									</small>
								</span>
								{entry.id === active?.id && (
									<span className="as-slash-enter">↵</span>
								)}
							</Button>
						</div>
					))}
					{!entries.length && (
						<p className="as-slash-empty">{i18n(Key.asENoResults)}</p>
					)}
				</div>
				{active && previewMode !== "hidden" && (
					<aside
						className="as-slash-preview"
						aria-label={i18n(Key.asEPreview)}
						data-preview-entry={active.id}
					>
						<div className="as-slash-preview-figure">
							{html && previewStatus === "ready" ? (
								<iframe
									ref={frame}
									srcDoc={html}
									title={i18n(Key.asLPreviewTitle).replace(
										"{name}",
										syntaxDisplayName(active, STUDIO_LANGUAGE),
									)}
									sandbox="allow-scripts allow-same-origin"
									onLoad={syncTheme}
									data-testid="as-slash-preview"
									tabIndex={-1}
								/>
							) : (
								<div className="as-slash-preview-message">
									<Icon
										name={previewStatus === "error" ? "info" : "doc"}
										size={25}
									/>
									<span>
										{i18n(
											previewStatus === "error"
												? Key.asLPreviewError
												: Key.asLLoading,
										)}
									</span>
									{previewStatus === "error" && (
										<Button
											variant="secondary"
											onClick={() => {
												previewCache.delete(key);
												setRetry((value) => value + 1);
											}}
											onMouseDown={(event) => event.preventDefault()}
										>
											{i18n(Key.asLRetry)}
										</Button>
									)}
								</div>
							)}
						</div>
						<div className="as-slash-preview-caption">
							<strong>{syntaxDisplayName(active, STUDIO_LANGUAGE)}</strong>
							<p>{syntaxDisplayDescription(active, STUDIO_LANGUAGE)}</p>
							<span>
								{groupName(active.section)} ·{" "}
								{syntaxFormatLabel(active, STUDIO_LANGUAGE)}
							</span>
						</div>
					</aside>
				)}
			</div>
			<footer>
				<span>
					<kbd>↑</kbd>
					<kbd>↓</kbd> {i18n(Key.asESyntax)}
				</span>
				<span>
					<kbd>Enter</kbd> {i18n(Key.asEInsert)}
				</span>
				<span>{entryCount}</span>
			</footer>
		</div>
	);
	return createPortal(body, document.querySelector(".as-app") ?? document.body);
}

export default SlashCommandMenu;
