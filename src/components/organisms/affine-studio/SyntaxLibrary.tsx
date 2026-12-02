import {
	Button,
	Icon,
	IconButton,
	Input,
} from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import type { CSSProperties } from "react";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import {
	type SyntaxCatalogEntry,
	syntaxCatalog,
	syntaxCatalogSections,
	syntaxCatalogSummary,
} from "./syntax-catalog";
import {
	syntaxDisplayDescription,
	syntaxDisplayName,
	syntaxDisplayNotes,
	syntaxFormatLabel,
	syntaxSearchText,
	syntaxSourceForLang,
} from "./syntax-localization";
import "./syntax-library.css";

export type SyntaxLibraryMode = "sidebar" | "fullscreen";

export interface SyntaxLibraryProps {
	onInsert: (
		source: string,
		format?: "markdown" | "mdx",
		section?: SyntaxCatalogEntry["section"],
		entry?: SyntaxCatalogEntry,
	) => void;
	documentId?: string;
	onClose?: () => void;
	onExpand?: () => void;
	mode?: SyntaxLibraryMode;
}
type ThemeSnapshot = {
	type: "inkbloom:studio-theme";
	dark: boolean;
	variables: Record<string, string>;
};
const htmlCache = new Map<string, string>();
const PREVIEW_HEIGHT_MESSAGE = "inkbloom:syntax-preview-height";
const t = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

function decoratePreviewDocument(
	html: string,
	previewId: string,
	autoHeight: boolean,
): string {
	const nonce = /<script\b[^>]*\bnonce="([^"]+)"/i.exec(html)?.[1];
	const nonceAttribute = nonce ? ` nonce="${nonce}"` : "";
	const messageId = JSON.stringify(previewId);
	const style = `<style>
html { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent; scrollbar-gutter: stable; }
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { border: 2px solid transparent; border-radius: 999px; background: color-mix(in srgb, currentColor 35%, transparent); background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: color-mix(in srgb, currentColor 48%, transparent); background-clip: content-box; }
::-webkit-scrollbar-thumb:active { background: color-mix(in srgb, currentColor 58%, transparent); background-clip: content-box; }
html, body { overscroll-behavior: contain; }
</style>`;
	const runtime = autoHeight
		? `<script${nonceAttribute}>
(() => {
	const id = ${messageId};
	let frame = 0;
	const publish = () => {
		frame = 0;
		if (!document.body || window.parent === window) return;
		const height = Math.ceil(document.body.scrollHeight);
		if (!Number.isFinite(height) || height <= 0) return;
		window.parent.postMessage({ type: "${PREVIEW_HEIGHT_MESSAGE}", id, height }, "*");
	};
	const schedule = () => {
		if (frame) return;
		frame = window.requestAnimationFrame(publish);
	};
	const start = () => {
		schedule();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(schedule);
		observer.observe(document.body);
		const main = document.querySelector("main");
		if (main) observer.observe(main);
	};
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", start, { once: true });
	} else {
		start();
	}
	window.addEventListener("load", schedule, { once: true });
	window.setTimeout(schedule, 120);
	window.setTimeout(schedule, 600);
})();
</script>`
		: "";
	return html.replace("</head>", `${style}${runtime}</head>`);
}

function readTheme(): ThemeSnapshot {
	const styles = getComputedStyle(document.documentElement);
	const variables: Record<string, string> = {};
	for (const property of styles)
		if (property.startsWith("--"))
			variables[property] = styles.getPropertyValue(property);
	return {
		type: "inkbloom:studio-theme",
		dark: document.documentElement.classList.contains("dark"),
		variables,
	};
}

/** Every rendered preview is returned by Inkbloom's server renderer. An
 * offscreen card keeps only its source/metadata, not an active iframe runtime. */
function NativeSyntaxPreview({
	entry,
	documentId,
	theme,
	expanded = false,
	autoHeight = false,
}: {
	entry: SyntaxCatalogEntry;
	documentId?: string;
	theme: ThemeSnapshot | null;
	expanded?: boolean;
	autoHeight?: boolean;
}) {
	const host = useRef<HTMLDivElement>(null);
	const frame = useRef<HTMLIFrameElement>(null);
	const previewId = useId();
	const [visible, setVisible] = useState(expanded);
	const [contentHeight, setContentHeight] = useState<number | null>(null);
	const [html, setHTML] = useState<string | null>(null);
	const [state, setState] = useState<"loading" | "ready" | "error">("loading");
	const [retry, setRetry] = useState(0);
	const source = syntaxSourceForLang(entry, STUDIO_LANGUAGE);
	const key = `${documentId ?? ""}\0${entry.id}\0${expanded ? "document" : "gallery"}\0${source}`;
	const syncTheme = useCallback(
		() =>
			frame.current?.contentWindow?.postMessage(
				theme ?? readTheme(),
				location.origin,
			),
		[theme],
	);
	useEffect(() => {
		if (!autoHeight) return;
		const receive = (event: MessageEvent) => {
			if (event.origin !== location.origin && event.origin !== "null") return;
			if (event.source !== frame.current?.contentWindow) return;
			const data = event.data as {
				type?: unknown;
				id?: unknown;
				height?: unknown;
			} | null;
			if (
				data?.type !== PREVIEW_HEIGHT_MESSAGE ||
				data.id !== previewId ||
				typeof data.height !== "number" ||
				!Number.isFinite(data.height)
			)
				return;
			const height = Math.max(1, Math.ceil(data.height));
			setContentHeight((current) => (current === height ? current : height));
		};
		window.addEventListener("message", receive);
		return () => window.removeEventListener("message", receive);
	}, [autoHeight, previewId]);
	useEffect(() => {
		syncTheme();
	}, [syncTheme]);
	useEffect(() => {
		if (expanded) {
			setVisible(true);
			return;
		}
		const element = host.current;
		if (!element) return;
		if (typeof IntersectionObserver === "undefined") {
			setVisible(true);
			return;
		}
		const observer = new IntersectionObserver(
			(records) => setVisible(records.some((record) => record.isIntersecting)),
			{ rootMargin: "100px" },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [expanded]);
	useEffect(() => {
		if (!visible || !entry.supportedPreview) return;
		void retry;
		const cached = htmlCache.get(key);
		if (cached) {
			setHTML(cached);
			setState("ready");
			return;
		}
		const controller = new AbortController();
		setContentHeight(null);
		setState("loading");
		setHTML(null);
		(async () => {
			try {
				const response = await fetch(url("/__studio/preview/"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						markdown: source,
						title: syntaxDisplayName(entry, STUDIO_LANGUAGE),
						documentId,
						format: entry.previewRenderer ?? entry.format,
						presentation: expanded ? "document" : "gallery",
					}),
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const result: unknown = await response.json();
				if (
					!result ||
					typeof result !== "object" ||
					!("html" in result) ||
					typeof result.html !== "string"
				)
					throw new Error("Invalid native syntax preview response");
				if (controller.signal.aborted) return;
				htmlCache.set(key, result.html);
				if (htmlCache.size > 40) {
					const firstKey = htmlCache.keys().next().value;
					if (firstKey !== undefined) htmlCache.delete(firstKey);
				}
				setHTML(result.html);
				setState("ready");
			} catch {
				if (!controller.signal.aborted) setState("error");
			}
		})();
		return () => controller.abort();
	}, [visible, entry, source, documentId, key, retry, expanded]);
	const decoratedHTML = useMemo(
		() => (html ? decoratePreviewDocument(html, previewId, autoHeight) : null),
		[autoHeight, html, previewId],
	);
	const measuredStyle =
		autoHeight && contentHeight != null
			? ({
					"--asl-preview-height": `${contentHeight}px`,
				} as CSSProperties)
			: undefined;
	return (
		<div
			ref={host}
			className={`asl-native-preview ${expanded ? "is-expanded" : ""}`}
			style={measuredStyle}
			data-preview-height={
				autoHeight ? (contentHeight ?? undefined) : undefined
			}
		>
			{!entry.supportedPreview ? (
				<div className="asl-preview-placeholder">
					<span className="asl-preview-symbol">
						<Icon
							name={entry.format === "mdx" ? "code" : "settings"}
							size={30}
						/>
					</span>
					<strong>
						{t(
							entry.format === "mdx"
								? Key.asLCompilerRequired
								: Key.asLMetadataOnly,
						)}
					</strong>
					<p>
						{t(
							entry.format === "mdx"
								? Key.asLCompilerHelp
								: Key.asLMetadataHelp,
						)}
					</p>
				</div>
			) : state === "error" ? (
				<div className="asl-preview-placeholder" role="status">
					<Icon name="info" size={24} />
					<strong>{t(Key.asLPreviewError)}</strong>
					<Button
						variant="secondary"
						onClick={() => {
							htmlCache.delete(key);
							setRetry((value) => value + 1);
						}}
					>
						{t(Key.asLRetry)}
					</Button>
				</div>
			) : visible && decoratedHTML ? (
				<iframe
					ref={frame}
					title={t(Key.asLPreviewTitle, {
						name: syntaxDisplayName(entry, STUDIO_LANGUAGE),
					})}
					className="asl-preview-frame"
					srcDoc={decoratedHTML}
					sandbox="allow-scripts allow-same-origin"
					onLoad={syncTheme}
					tabIndex={expanded || autoHeight ? 0 : -1}
					inert={!expanded && !autoHeight}
				/>
			) : (
				<div
					className="asl-preview-placeholder asl-loading"
					role="status"
					aria-label={t(Key.asLLoading)}
				>
					<div className="asl-loading-line" />
					<div className="asl-loading-line" />
					<div className="asl-loading-line" />
					<span>{t(Key.asLLoading)}</span>
				</div>
			)}
		</div>
	);
}

const sectionKeys: Record<string, Key> = {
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
const sectionIcons: Record<string, string> = {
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

export function SyntaxLibrary({
	onInsert,
	documentId,
	onClose,
	onExpand,
	mode = "fullscreen",
}: SyntaxLibraryProps): ReactElement {
	const [category, setCategory] = useState("all");
	const [query, setQuery] = useState("");
	const [expandedId, setExpandedId] = useState<string | null>(null);
	const [sourceId, setSourceId] = useState<string | null>(null);
	const [activeId, setActiveId] = useState<string | null>(null);
	const [previewId, setPreviewId] = useState<string | null>(null);
	const [theme, setTheme] = useState<ThemeSnapshot | null>(null);
	const [inserted, setInserted] = useState<string | null>(null);
	const scroll = useRef<HTMLDivElement>(null);
	const feedbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	useEffect(() => {
		let scheduled = 0;
		const sync = () => {
			cancelAnimationFrame(scheduled);
			scheduled = requestAnimationFrame(() => setTheme(readTheme()));
		};
		sync();
		const observer = new MutationObserver(sync);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		return () => {
			observer.disconnect();
			cancelAnimationFrame(scheduled);
			clearTimeout(feedbackTimer.current);
		};
	}, []);
	const filtered = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase();
		return syntaxCatalog.filter(
			(entry) =>
				(category === "all" || entry.section === category) &&
				(!needle ||
					syntaxSearchText(entry, STUDIO_LANGUAGE)
						.toLocaleLowerCase()
						.includes(needle)),
		);
	}, [category, query]);
	const expanded = syntaxCatalog.find((entry) => entry.id === expandedId);
	const active =
		filtered.find((entry) => entry.id === activeId) ?? filtered[0] ?? null;
	const previewEntry =
		filtered.find((entry) => entry.id === previewId) ?? active;
	useEffect(() => {
		const timer = setTimeout(() => setPreviewId(active?.id ?? null), 140);
		return () => clearTimeout(timer);
	}, [active?.id]);
	const changeCategory = (next: string) => {
		setCategory(next);
		setExpandedId(null);
		setSourceId(null);
		setActiveId(null);
		scroll.current?.scrollTo({ top: 0 });
	};
	const insert = (entry: SyntaxCatalogEntry) => {
		onInsert(
			syntaxSourceForLang(entry, STUDIO_LANGUAGE),
			entry.format,
			entry.section,
			entry,
		);
		setInserted(entry.id);
		clearTimeout(feedbackTimer.current);
		feedbackTimer.current = setTimeout(() => setInserted(null), 1800);
	};
	return (
		<section
			className={`asl-library asl-library--${mode}`}
			aria-label={t(Key.asLTitle)}
			data-testid={`as-syntax-${mode}`}
		>
			<header className="asl-library-header">
				<div className="asl-library-title">
					<span className="asl-library-mark">
						<Icon name="book" size={24} />
					</span>
					<div>
						<h1>{t(Key.asLTitle)}</h1>
						<p>{t(Key.asLSubtitle)}</p>
					</div>
				</div>
				<div className="asl-library-header-actions">
					<span className="asl-family-count">
						{t(Key.asLFamilies, {
							count: syntaxCatalogSummary.manifestFamilies,
						})}
						<span>·</span>
						{t(Key.asLExamples, { count: syntaxCatalog.length })}
					</span>
					{mode === "sidebar" && onExpand && (
						<Button
							variant="plain"
							data-testid="as-syntax-expand"
							prefix={<Icon name="external" size={15} />}
							onClick={onExpand}
						>
							{t(Key.asLFullscreen)}
						</Button>
					)}
					{onClose && (
						<IconButton
							label={t(Key.asLClose)}
							icon={<Icon name="close" size={20} />}
							onClick={onClose}
						/>
					)}
				</div>
			</header>
			{mode === "sidebar" ? (
				<div className="asl-sidebar">
					<div className="asl-sidebar-filter">
						<fieldset
							className="asl-sidebar-categories"
							aria-label={t(Key.asLCategories)}
						>
							<Button
								variant={category === "all" ? "secondary" : "plain"}
								onClick={() => changeCategory("all")}
								aria-pressed={category === "all"}
							>
								{t(Key.asLAll)}
							</Button>
							{syntaxCatalogSections.map((section) => (
								<Button
									key={section.id}
									variant={category === section.id ? "secondary" : "plain"}
									onClick={() => changeCategory(section.id)}
									aria-pressed={category === section.id}
								>
									{t(sectionKeys[section.id])}
								</Button>
							))}
						</fieldset>
						<Input
							value={query}
							onChange={(value) => {
								setQuery(value);
								setActiveId(null);
							}}
							label={t(Key.asLSearch)}
							placeholder={t(Key.asLSearch)}
							prefix={<Icon name="search" size={17} />}
						/>
					</div>
					{active ? (
						<>
							<article
								className="asl-quick-preview"
								data-preview-entry={active.id}
								aria-live="polite"
							>
								{previewEntry && (
									<NativeSyntaxPreview
										key={previewEntry.id}
										entry={previewEntry}
										documentId={documentId}
										theme={theme}
										autoHeight
									/>
								)}
								<div className="asl-quick-preview-caption">
									<div>
										<span className="asl-entry-category">
											{t(sectionKeys[active.section])}
											<span>·</span>
											{syntaxFormatLabel(active, STUDIO_LANGUAGE)}
										</span>
										<h2>{syntaxDisplayName(active, STUDIO_LANGUAGE)}</h2>
										<p>{syntaxDisplayDescription(active, STUDIO_LANGUAGE)}</p>
									</div>
									<Button
										variant="secondary"
										prefix={
											<Icon
												name={inserted === active.id ? "check" : "plus"}
												size={16}
											/>
										}
										onClick={() => insert(active)}
									>
										{t(
											inserted === active.id ? Key.asLInserted : Key.asLInsert,
										)}
									</Button>
								</div>
							</article>
							<ul
								className="asl-quick-list"
								aria-label={t(Key.asLTitle)}
								data-testid="as-syntax-quick-list"
							>
								{filtered.map((entry) => (
									<li
										className={`asl-quick-row ${entry.id === active.id ? "is-active" : ""}`}
										key={entry.id}
										data-entry-id={entry.id}
									>
										<button
											type="button"
											className="asl-quick-main"
											aria-current={entry.id === active.id ? "true" : undefined}
											onMouseEnter={() => setActiveId(entry.id)}
											onFocus={() => setActiveId(entry.id)}
											onClick={() => setActiveId(entry.id)}
											onDoubleClick={() => insert(entry)}
										>
											<span className="asl-quick-icon">
												<Icon
													name={sectionIcons[entry.section] ?? "doc"}
													size={18}
												/>
											</span>
											<span className="asl-quick-text">
												<strong>
													{syntaxDisplayName(entry, STUDIO_LANGUAGE)}
												</strong>
												<small>
													{syntaxDisplayDescription(entry, STUDIO_LANGUAGE)}
												</small>
											</span>
										</button>
										<IconButton
											label={t(Key.asLInsert)}
											icon={<Icon name="plus" size={16} />}
											onClick={() => insert(entry)}
										/>
									</li>
								))}
							</ul>
							<footer className="asl-quick-footer">
								<span>
									{t(Key.asLExamples, { count: filtered.length })}
									<span>·</span>
									{t(Key.asLQuickHint)}
								</span>
								<span aria-live="polite">
									{inserted
										? `${t(Key.asLInserted)} · ${syntaxDisplayName(
												syntaxCatalog.find((entry) => entry.id === inserted) ??
													active,
												STUDIO_LANGUAGE,
											)}`
										: ""}
								</span>
							</footer>
						</>
					) : (
						<div className="asl-no-results">
							<Icon name="search" size={32} />
							<h3>{t(Key.asLEmpty)}</h3>
							<p>{t(Key.asLEmptyHelp)}</p>
							<Button
								variant="secondary"
								onClick={() => {
									setQuery("");
									changeCategory("all");
								}}
							>
								{t(Key.asLClear)}
							</Button>
						</div>
					)}
				</div>
			) : (
				<div className="asl-library-layout">
					<nav className="asl-category-nav" aria-label={t(Key.asLCategories)}>
						<p>{t(Key.asLBrowse)}</p>
						<Button
							variant={category === "all" ? "secondary" : "plain"}
							prefix={<Icon name="grid" size={17} />}
							onClick={() => changeCategory("all")}
							aria-pressed={category === "all"}
						>
							{t(Key.asLAll)}
							<span className="asl-category-count">{syntaxCatalog.length}</span>
						</Button>
						{syntaxCatalogSections.map((section) => (
							<Button
								key={section.id}
								variant={category === section.id ? "secondary" : "plain"}
								prefix={<Icon name={sectionIcons[section.id]} size={17} />}
								onClick={() => changeCategory(section.id)}
								aria-pressed={category === section.id}
							>
								{t(sectionKeys[section.id])}
								<span className="asl-category-count">
									{
										syntaxCatalog.filter(
											(entry) => entry.section === section.id,
										).length
									}
								</span>
							</Button>
						))}
						<div className="asl-native-note">
							<Icon name="check" size={17} />
							<div>
								<strong>{t(Key.asLNative)}</strong>
								<p>{t(Key.asLNativeHelp)}</p>
							</div>
						</div>
					</nav>
					<div className="asl-library-content">
						<div className="asl-search-row">
							{expanded ? (
								<Button
									variant="plain"
									prefix={<Icon name="arrowLeft" size={16} />}
									onClick={() => setExpandedId(null)}
								>
									{t(Key.asLBack)}
								</Button>
							) : (
								<h2>
									{category === "all"
										? t(Key.asLAll)
										: t(sectionKeys[category])}
									<span>{filtered.length}</span>
								</h2>
							)}
							<Input
								value={query}
								onChange={(value) => {
									setQuery(value);
									setExpandedId(null);
								}}
								label={t(Key.asLSearch)}
								placeholder={t(Key.asLSearch)}
								prefix={<Icon name="search" size={17} />}
							/>
						</div>
						<div className="asl-cards-scroll" ref={scroll}>
							{expanded ? (
								<article className="asl-expanded">
									<div className="asl-expanded-heading">
										<div>
											<span className="asl-entry-category">
												{t(sectionKeys[expanded.section])} <span>·</span>{" "}
												{syntaxFormatLabel(expanded, STUDIO_LANGUAGE)}
											</span>
											<h2>{syntaxDisplayName(expanded, STUDIO_LANGUAGE)}</h2>
											<p>
												{syntaxDisplayDescription(expanded, STUDIO_LANGUAGE)}
											</p>
										</div>
										<Button
											variant="primary"
											prefix={<Icon name="plus" size={17} />}
											onClick={() => insert(expanded)}
										>
											{t(
												inserted === expanded.id
													? Key.asLInserted
													: Key.asLInsert,
											)}
										</Button>
									</div>
									<NativeSyntaxPreview
										key={expanded.id}
										entry={expanded}
										documentId={documentId}
										theme={theme}
										expanded
									/>
									<div className="asl-expanded-source">
										<div>
											<strong>{t(Key.asLSource)}</strong>
											<span>
												{expanded.pattern ??
													syntaxFormatLabel(expanded, STUDIO_LANGUAGE)}
											</span>
										</div>
										{/* biome-ignore lint/a11y/noNoninteractiveTabindex: The bounded source region scrolls and must support keyboard scrolling. */}
										<pre tabIndex={0}>
											{syntaxSourceForLang(expanded, STUDIO_LANGUAGE)}
										</pre>
										{expanded.previewNotes && (
											<p>
												<Icon name="info" size={15} />
												{syntaxDisplayNotes(expanded, STUDIO_LANGUAGE)}
											</p>
										)}
									</div>
								</article>
							) : filtered.length === 0 ? (
								<div className="asl-no-results">
									<Icon name="search" size={32} />
									<h3>{t(Key.asLEmpty)}</h3>
									<p>{t(Key.asLEmptyHelp)}</p>
									<Button
										variant="secondary"
										onClick={() => {
											setQuery("");
											changeCategory("all");
										}}
									>
										{t(Key.asLClear)}
									</Button>
								</div>
							) : (
								<div className="asl-card-grid">
									{filtered.map((entry) => (
										<article className="asl-syntax-card" key={entry.id}>
											<div className="asl-card-preview">
												{sourceId === entry.id ? (
													<pre
														className="asl-card-source"
														// biome-ignore lint/a11y/noNoninteractiveTabindex: This bounded source region must support keyboard scrolling.
														tabIndex={0}
													>
														{syntaxSourceForLang(entry, STUDIO_LANGUAGE)}
													</pre>
												) : (
													<NativeSyntaxPreview
														entry={entry}
														documentId={documentId}
														theme={theme}
													/>
												)}
												<div className="asl-preview-expand">
													<IconButton
														label={t(Key.asLExpand)}
														icon={<Icon name="external" size={16} />}
														onClick={() => {
															setExpandedId(entry.id);
															scroll.current?.scrollTo({ top: 0 });
														}}
													/>
												</div>
											</div>
											<div className="asl-card-body">
												<span className="asl-entry-category">
													{t(sectionKeys[entry.section])}
													<span>·</span>
													{syntaxFormatLabel(entry, STUDIO_LANGUAGE)}
												</span>
												<h3>
													<Button
														variant="plain"
														onClick={() => {
															setExpandedId(entry.id);
															scroll.current?.scrollTo({ top: 0 });
														}}
													>
														{syntaxDisplayName(entry, STUDIO_LANGUAGE)}
													</Button>
												</h3>
												<p>
													{syntaxDisplayDescription(entry, STUDIO_LANGUAGE)}
												</p>
											</div>
											<footer className="asl-card-footer">
												<Button
													variant="plain"
													prefix={
														<Icon
															name={sourceId === entry.id ? "doc" : "code"}
															size={15}
														/>
													}
													onClick={() =>
														setSourceId(sourceId === entry.id ? null : entry.id)
													}
												>
													{t(
														sourceId === entry.id
															? Key.asLPreview
															: Key.asLSource,
													)}
												</Button>
												<Button
													variant="secondary"
													prefix={
														<Icon
															name={inserted === entry.id ? "check" : "plus"}
															size={15}
														/>
													}
													onClick={() => insert(entry)}
												>
													{t(
														inserted === entry.id
															? Key.asLInserted
															: Key.asLInsert,
													)}
												</Button>
											</footer>
										</article>
									))}
								</div>
							)}
						</div>
						<footer className="asl-library-footer">
							<span>
								<Icon name="info" size={15} />
								{t(Key.asLFooter)}
							</span>
							<span aria-live="polite">
								{inserted ? t(Key.asLInserted) : ""}
							</span>
						</footer>
					</div>
				</div>
			)}
		</section>
	);
}

export default SyntaxLibrary;
