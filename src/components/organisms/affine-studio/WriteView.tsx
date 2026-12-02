/**
 * AFFiNE composition donor at 92fa91066c50a46dda955417de9ab2e27569ed9b:
 * core/src/desktop/pages/workspace/detail-page/{detail-page,detail-page-header}.tsx
 * ViewHeader → mode switch + actions; ViewBody → document canvas + sidebar tabs.
 * This adapter keeps Inkbloom Markdown as the document format and uses CodeMirror
 * in place of AFFiNE's BlockSuite/CRDT editor and cloud services.
 */

import { EditorView } from "@codemirror/view";
import {
	Button,
	Icon,
	IconButton,
	Input,
	Select,
	Toggle,
} from "@components/molecules/affine/ui";
import { editorPlusText } from "@i18n/affine-editor-plus";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { MarkdownToolbar } from "./CherryMarkdownToolbar";
import type { LifecycleFileState } from "./content-lifecycle-client";
import {
	contentFrontmatterData,
	contentMetadataFromFrontmatter,
	type MomentImage,
	momentImagesFromDocument,
	serializeDocumentForKind,
	withSerializedContentMetadata,
} from "./content-metadata";
import { contentKindDefinition } from "./content-models";
import { EditorAiMenu } from "./EditorAiMenu";
import { EditorSelectionAi, MarkdownStatusBar } from "./EditorToolbarSupport";
import FrontmatterProperties from "./FrontmatterProperties";
import {
	composeStudioDocument,
	type EditorFormatState,
	type EditorSelectionSnapshot,
	insertMarkdown,
	parseStudioDocument,
	readEditorFrontmatter,
	readEditorFormatState,
	type SlashCommandState,
} from "./editor-adapter";
import type {
	EditorAiAction,
	EditorAiLaunch,
	EditorAiScope,
} from "./editor-ai-types";
import LibreChatPanel from "./LibreChatPanel";
import {
	configureEditorDisplayMode,
	type EditorDisplayMode,
} from "./live-preview/editor-mode";
import MediaInsertDialog from "./MediaInsertDialog";
import MediaLibrary, {
	type MediaChoiceMode,
	type StudioMediaAsset,
} from "./MediaLibrary";
import { MediaUrlField } from "./MediaUrlField";
import type { MediaInsertKind } from "./media-insert-types";
import PublishPanel from "./PublishPanel";
import {
	type FrontmatterData,
	hasStoredPassword,
	licenseAuthor,
	licenseObject,
	metadataFromFrontmatter,
	publicFrontmatter,
	replaceSourceFrontmatter,
	withSerializedFrontmatter,
} from "./post-metadata";
import { SlashCommandMenu } from "./SlashCommandMenu";
import SvelteMarkEditor, {
	type SvelteMarkEditorHandle,
} from "./sveltemark/SvelteMarkEditor";
import { createSvelteMarkWorkspaceExtensions } from "./sveltemark/workspace-extensions";
import { SyntaxLibrary } from "./SyntaxLibrary";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import type { SyntaxCatalogEntry } from "./syntax-catalog";
import { insertSyntaxSkeleton, syntaxMediaKind } from "./syntax-insertion";
import { syntaxSourceForLang } from "./syntax-localization";
import type {
	StudioDocument,
	StudioLicenseOverride,
	StudioPageProps,
} from "./types";
import "./write.css";

const DRAFT_PREFIX = "inkbloom.affine.document.v1.";
const ACTIVE_DOCUMENT = "inkbloom.affine.active-document.v1";
const t = (key: Key, values?: Record<string, string | number>) =>
	Object.entries(values ?? {}).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);
const plus = (
	key: Parameters<typeof editorPlusText>[1],
	values: Record<string, string | number> = {},
) => editorPlusText(STUDIO_LANGUAGE, key, values);

const momentImageKey = (image: MomentImage, index: number) =>
	`${image.src || "image"}-${image.alt || ""}-${index}`;

type ViewMode = EditorDisplayMode;
type Panel = "properties" | "syntax";
type SaveState = "saved" | "saving" | "error";
type SyntaxView = "closed" | "sidebar" | "fullscreen";

const localDateValue = (date = new Date()) => {
	const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
	return local.toISOString().slice(0, 16);
};

const validDateValue = (value?: string) =>
	!value ||
	/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)?$/.test(value);

const validLinkValue = (value?: string) => {
	if (!value) return true;
	if (value.startsWith("/") || value.startsWith("#")) return true;
	try {
		new URL(value);
		return true;
	} catch {
		return false;
	}
};

function metadataValidationKey(document: StudioDocument): Key | null {
	if (
		!validDateValue(document.published) ||
		!validDateValue(document.publishedAt) ||
		!validDateValue(document.updated)
	)
		return Key.asEInvalidMetadata;
	if (
		document.seriesOrder !== undefined &&
		(!Number.isInteger(document.seriesOrder) || document.seriesOrder < 0)
	)
		return Key.asEInvalidMetadata;
	if (document.permalink?.trim() && /\s/.test(document.permalink))
		return Key.asEInvalidMetadata;
	const license = licenseObject(document);
	const author = licenseAuthor(document);
	if (
		!validLinkValue(license.url) ||
		!validLinkValue(license.source) ||
		!validLinkValue(author.url)
	)
		return Key.asEInvalidMetadata;
	return null;
}

function publicDocument(document: StudioDocument): StudioDocument {
	return {
		...document,
		frontmatter: publicFrontmatter(document.frontmatter),
		frontmatterData: undefined,
		password: undefined,
	};
}

function blankDocument(id: string): StudioDocument {
	return {
		id,
		title: "",
		slug: "",
		markdown: "",
		category: "",
		tags: [],
		status: "draft",
		updatedAt: new Date().toISOString(),
		published: localDateValue(),
		pinned: false,
		comment: true,
		hideHomeContent: true,
		encrypted: false,
		frontmatterData: {},
	};
}

function metadataForKind(
	kind: StudioDocument["kind"],
	frontmatter: string,
): {
	data: FrontmatterData;
	metadata: Partial<StudioDocument>;
	tags?: string[];
} {
	if ((kind ?? "post") === "post") return metadataFromFrontmatter(frontmatter);
	return contentMetadataFromFrontmatter(kind ?? "page", frontmatter);
}

function definedMetadata(
	metadata: Partial<StudioDocument>,
): Partial<StudioDocument> {
	return Object.fromEntries(
		Object.entries(metadata).filter(([, value]) => value !== undefined),
	) as Partial<StudioDocument>;
}

export default function WriteView({
	documents,
	previewUrl,
}: StudioPageProps): ReactElement {
	const [document, setDocument] = useState<StudioDocument>(
		() => documents[0] ?? blankDocument("new"),
	);
	const [ready, setReady] = useState(false);
	const [viewMode, setViewMode] = useState<ViewMode>("source");
	const [compact, setCompact] = useState(false);
	const [panel, setPanel] = useState<Panel>("properties");
	const [panelOpen, setPanelOpen] = useState(false);
	const [chatOpen, setChatOpen] = useState(false);
	const [chatSelection, setChatSelection] = useState("");
	const [formatState, setFormatState] = useState<EditorFormatState | null>(
		null,
	);
	const [toolbarSearchRequest, setToolbarSearchRequest] = useState(0);
	const openPropertiesPanel = useCallback(() => {
		setPanel("properties");
		setPanelOpen(true);
	}, []);
	const [selectionAi, setSelectionAi] =
		useState<EditorSelectionSnapshot | null>(null);
	const [aiLaunch, setAiLaunch] = useState<EditorAiLaunch | null>(null);
	const chatOpenRef = useRef(false);
	chatOpenRef.current = chatOpen;
	const aiRequestId = useRef(0);
	const [mediaOpen, setMediaOpen] = useState(false);
	const [mediaInsertOpen, setMediaInsertOpen] = useState(false);
	const [mediaInsertKind, setMediaInsertKind] =
		useState<MediaInsertKind>("image");
	const [mediaInitialFile, setMediaInitialFile] = useState<File | null>(null);
	const [publishOpen, setPublishOpen] = useState(false);
	const mediaPosition = useRef<number | null>(null);
	const mediaRange = useRef<{ from: number; to: number } | null>(null);
	const momentImageIndex = useRef<number | null>(null);
	const [syntaxView, setSyntaxView] = useState<SyntaxView>("closed");
	const [saveState, setSaveState] = useState<SaveState>("saved");
	const [previewHTML, setPreviewHTML] = useState<string | null>(null);
	const [previewState, setPreviewState] = useState<
		"loading" | "ready" | "error" | "initial"
	>("initial");
	const [previewRevision, setPreviewRevision] = useState(0);
	const [tagsText, setTagsText] = useState("");
	const [metadataError, setMetadataError] = useState("");
	const [copied, setCopied] = useState(false);
	const [slash, setSlash] = useState<SlashCommandState | null>(null);
	const slashCurrent = useRef<SlashCommandState | null>(null);
	const slashKeys = useRef<((key: string) => boolean) | null>(null);
	const editorComponent = useRef<SvelteMarkEditorHandle | null>(null);
	const previewFrame = useRef<HTMLIFrameElement>(null);
	const editor = useRef<EditorView | null>(null);
	const current = useRef(document);
	const lastH1Title = useRef("");
	const lastFrontmatterTitle = useRef<string | undefined>(undefined);
	const titleAuthority = useRef<"h1" | "frontmatter">("h1");
	const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	current.current = document;
	slashCurrent.current = slash;
	useEffect(() => {
		const hot = import.meta.hot as
			| { send?: (event: string, payload: unknown) => void }
			| undefined;
		if (!hot?.send) return;
		const announce = (active: boolean) =>
			hot.send?.("inkbloom:studio-authoring", { active });
		announce(true);
		const stop = () => announce(false);
		window.addEventListener("pagehide", stop);
		return () => {
			window.removeEventListener("pagehide", stop);
			stop();
		};
	}, []);
	const currentEditor = useCallback(() => {
		return editor.current?.dom.isConnected ? editor.current : null;
	}, []);
	const closeSlash = useCallback(() => setSlash(null), []);
	const chooseMedia = useCallback(
		(asset: StudioMediaAsset, mode: MediaChoiceMode) => {
			if (momentImageIndex.current !== null) {
				const index = momentImageIndex.current;
				momentImageIndex.current = null;
				setDocument((value) => {
					const images = momentImagesFromDocument(value);
					while (images.length <= index) images.push({ src: "", alt: "" });
					images[index] = {
						...images[index],
						src: asset.url,
						alt: images[index].alt || asset.alt || asset.title || "",
					};
					return withSerializedContentMetadata(value, { images });
				});
				return;
			}
			if (mode === "cover") {
				setDocument((value) =>
					(value.kind ?? "post") === "post"
						? withSerializedFrontmatter({ ...value, image: asset.url })
						: withSerializedContentMetadata(value, { image: asset.url }),
				);
				return;
			}
			const alt =
				asset.alt ||
				asset.title ||
				asset.name
					.replace(/\.[^.]+$/, "")
					.replace(/[-_]+/g, " ")
					.trim();
			const view = editor.current;
			if (!view) return;
			const fallback = view.state.selection.main.head;
			const from = mediaPosition.current ?? fallback;
			const insert = `\n\n![${alt}](${url(asset.url)})\n\n`;
			view.dispatch({
				changes: { from, to: from, insert },
				selection: { anchor: from + insert.length },
				scrollIntoView: true,
			});
			mediaPosition.current = null;
			view.focus();
		},
		[],
	);
	const openMediaLibrary = useCallback(() => {
		momentImageIndex.current = null;
		const view = currentEditor();
		const currentPosition = view?.state.selection.main.head ?? 0;
		mediaPosition.current =
			view && currentPosition === 0 && view.state.doc.length > 0
				? view.state.doc.length
				: currentPosition;
		setMediaOpen(true);
	}, [currentEditor]);
	const openMediaInsert = useCallback(
		(kind: MediaInsertKind) => {
			momentImageIndex.current = null;
			setMediaInitialFile(null);
			const view = currentEditor();
			const selection = view?.state.selection.main;
			mediaRange.current = selection
				? {
						from: selection.from,
						to: selection.to,
					}
				: null;
			setMediaInsertKind(kind);
			setMediaInsertOpen(true);
			setMediaOpen(false);
		},
		[currentEditor],
	);
	const openMediaFile = useCallback(
		(file: File) => {
			const nextKind: MediaInsertKind = file.type.startsWith("video/")
				? "video"
				: file.type.startsWith("audio/")
					? "audio"
					: "image";
			const view = currentEditor();
			const selection = view?.state.selection.main;
			momentImageIndex.current = null;
			mediaRange.current = selection
				? { from: selection.from, to: selection.to }
				: null;
			setMediaOpen(false);
			setMediaInsertKind(nextKind);
			setMediaInitialFile(file);
			setMediaInsertOpen(true);
		},
		[currentEditor],
	);
	const insertMedia = useCallback(
		(markdown: string, kind: MediaInsertKind) => {
			const view = currentEditor();
			if (!view) return;
			const range = mediaRange.current ?? {
				from: view.state.selection.main.head,
				to: view.state.selection.main.head,
			};
			const before = view.state.sliceDoc(0, range.from);
			const after = view.state.sliceDoc(range.to);
			const prefix =
				!before || before.endsWith("\n\n")
					? ""
					: before.endsWith("\n")
						? "\n"
						: "\n\n";
			const suffix =
				!after || after.startsWith("\n\n")
					? ""
					: after.startsWith("\n")
						? "\n"
						: "\n\n";
			const source = `${prefix}${markdown}${suffix}`;
			view.dispatch({
				changes: { from: range.from, to: range.to, insert: source },
				selection: { anchor: range.from + source.length },
				scrollIntoView: true,
				userEvent: `input.paste.media-${kind}`,
			});
			mediaRange.current = null;
			setMediaInsertOpen(false);
			requestAnimationFrame(() => view.focus());
		},
		[currentEditor],
	);
	const closeMediaInsert = useCallback(() => {
		mediaRange.current = null;
		setMediaInsertOpen(false);
		requestAnimationFrame(() => currentEditor()?.focus());
	}, [currentEditor]);
	const toggleChat = useCallback(() => {
		if (chatOpen) {
			setChatOpen(false);
			return;
		}
		const view = editor.current;
		setChatSelection(
			view
				? view.state.sliceDoc(
						view.state.selection.main.from,
						view.state.selection.main.to,
					)
				: "",
		);
		setChatOpen(true);
		setPanelOpen(false);
		setSyntaxView("closed");
		setPublishOpen(false);
	}, [chatOpen]);
	const handleEditorSelection = useCallback(
		(selection: EditorSelectionSnapshot | null) => {
			setSelectionAi(selection);
			if (chatOpenRef.current) setChatSelection(selection?.text ?? "");
		},
		[],
	);
	const togglePublish = useCallback(() => {
		setPublishOpen((value) => !value);
		setChatOpen(false);
		setPanelOpen(false);
		setSyntaxView("closed");
	}, []);
	const launchAi = useCallback(
		(
			action?: EditorAiAction,
			aiScope?: EditorAiScope,
			options?: { language?: string; tone?: string },
		) => {
			aiRequestId.current += 1;
			setAiLaunch({
				id: aiRequestId.current,
				action,
				scope: aiScope,
				...options,
			});
			setPanelOpen(false);
			setChatOpen(false);
			setSyntaxView("closed");
			setPublishOpen(false);
			setSelectionAi(null);
		},
		[],
	);
	const closeAi = useCallback(() => setAiLaunch(null), []);
	const setSlashKeyHandler = useCallback(
		(handler: ((key: string) => boolean) | null) => {
			slashKeys.current = handler;
		},
		[],
	);
	const chooseSlash = useCallback(
		(entry: SyntaxCatalogEntry) => {
			const view = editor.current;
			const range = slashCurrent.current;
			if (!view || !range) return;
			const source = syntaxSourceForLang(entry, STUDIO_LANGUAGE);
			if (entry.section === "metadata") {
				const existing =
					view.state.sliceDoc(0, range.from) + view.state.sliceDoc(range.to);
				const kind = current.current.kind ?? "post";
				const parsed = parseStudioDocument(
					kind,
					existing,
					current.current.title,
				);
				const title = (parsed.title || current.current.title).trim();
				const frontmatterTemplate = title
					? source.replace(/^title:\s*.*$/m, `title: ${JSON.stringify(title)}`)
					: source;
				const composed = composeStudioDocument({
					...parsed,
					kind,
					frontmatter: readEditorFrontmatter(frontmatterTemplate),
				});
				view.dispatch({
					changes: { from: 0, to: view.state.doc.length, insert: composed },
					selection: { anchor: composed.length },
					scrollIntoView: true,
				});
			} else {
				view.dispatch({
					changes: { from: range.from, to: range.to },
					selection: { anchor: range.from },
				});
				const mediaKind = syntaxMediaKind(entry);
				if (mediaKind) {
					setSlash(null);
					openMediaInsert(mediaKind);
					return;
				}
				if (!insertSyntaxSkeleton(view, entry))
					view.dispatch({
						changes: { from: range.from, insert: source },
						selection: { anchor: range.from + source.length },
						scrollIntoView: true,
					});
			}
			if (entry.format === "mdx")
				setDocument((value) => ({ ...value, format: "mdx", status: "draft" }));
			setSlash(null);
			view.focus();
		},
		[openMediaInsert],
	);

	const syncPreviewTheme = useCallback(() => {
		const styles = getComputedStyle(window.document.documentElement);
		const variables: Record<string, string> = {};
		for (const property of styles)
			if (property.startsWith("--"))
				variables[property] = styles.getPropertyValue(property);
		previewFrame.current?.contentWindow?.postMessage(
			{
				type: "inkbloom:studio-theme",
				dark: window.document.documentElement.classList.contains("dark"),
				variables,
			},
			location.origin,
		);
	}, []);

	useEffect(() => {
		const media = matchMedia("(max-width: 700px)");
		const updateCompact = () => {
			setCompact(media.matches);
		};
		updateCompact();
		media.addEventListener("change", updateCompact);
		return () => media.removeEventListener("change", updateCompact);
	}, []);

	useEffect(() => {
		const observer = new MutationObserver(syncPreviewTheme);
		observer.observe(window.document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		return () => observer.disconnect();
	}, [syncPreviewTheme]);

	const save = useCallback(() => {
		let latest = current.current;
		const view = currentEditor();
		if (view) {
			const kind = latest.kind ?? "post";
			const parsed = parseStudioDocument(
				kind,
				view.state.doc.toString(),
				latest.title,
			);
			const extracted = parsed.frontmatter
				? metadataForKind(kind, parsed.frontmatter)
				: null;
			const metadata = definedMetadata(extracted?.metadata ?? {});
			const nextFrontmatterTitle = extracted?.metadata.title;
			const h1Changed = parsed.title !== lastH1Title.current;
			const frontmatterTitleChanged =
				nextFrontmatterTitle !== lastFrontmatterTitle.current;
			let nextTitle = parsed.title;
			let nextAuthority = titleAuthority.current;
			if (kind === "post") {
				if (h1Changed && !frontmatterTitleChanged) nextAuthority = "h1";
				else if (frontmatterTitleChanged && !h1Changed)
					nextAuthority = "frontmatter";
				else if (h1Changed && frontmatterTitleChanged) nextAuthority = "h1";
				nextTitle =
					!h1Changed &&
					nextAuthority === "frontmatter" &&
					nextFrontmatterTitle
						? nextFrontmatterTitle
						: parsed.title;
			}
			latest = {
				...latest,
				...(kind === "post" ? metadata : {}),
				...parsed,
				title: nextTitle,
				...(kind !== "post" && extracted?.tags
					? { tags: extracted.tags }
					: {}),
				frontmatterData: extracted?.data ?? {},
			};
		}
		const base: StudioDocument = {
			...latest,
			updatedAt: new Date().toISOString(),
		};
		const saved =
			(base.kind ?? "post") === "post"
				? withSerializedFrontmatter(base)
				: serializeDocumentForKind(base);
		const validation = metadataValidationKey(saved);
		if (validation) {
			setMetadataError(t(validation));
			setSaveState("error");
			return;
		}
		setMetadataError("");
		try {
			localStorage.setItem(`${DRAFT_PREFIX}${saved.id}`, JSON.stringify(saved));
			localStorage.setItem(ACTIVE_DOCUMENT, saved.id);
			setSaveState("saved");
			window.dispatchEvent(
				new CustomEvent("inkbloom:studio-document", { detail: saved }),
			);
		} catch {
			setSaveState("error");
		}
	}, [currentEditor]);

	const handleEditorChange = useCallback((source: string) => {
		const kind = current.current.kind ?? "post";
		const parsed = parseStudioDocument(kind, source, current.current.title);
		const extracted = parsed.frontmatter
			? metadataForKind(kind, parsed.frontmatter)
			: null;
		const nextFrontmatterTitle = extracted?.metadata.title;
		const h1Changed = parsed.title !== lastH1Title.current;
		const frontmatterTitleChanged =
			nextFrontmatterTitle !== lastFrontmatterTitle.current;
		let nextTitle = parsed.title;
		let nextAuthority = titleAuthority.current;
		if (kind === "post") {
			if (h1Changed && !frontmatterTitleChanged) nextAuthority = "h1";
			else if (frontmatterTitleChanged && !h1Changed)
				nextAuthority = "frontmatter";
			else if (h1Changed && frontmatterTitleChanged) nextAuthority = "h1";
			nextTitle =
				!h1Changed &&
				nextAuthority === "frontmatter" &&
				nextFrontmatterTitle
					? nextFrontmatterTitle
					: parsed.title;
		}
		lastH1Title.current = parsed.title;
		lastFrontmatterTitle.current = nextFrontmatterTitle;
		titleAuthority.current = nextAuthority;
		setMetadataError("");
		setDocument((value) => {
			const metadata = definedMetadata(extracted?.metadata ?? {});
			const next =
				kind === "post"
					? { ...value, ...metadata, ...parsed, title: nextTitle }
					: { ...value, ...parsed, ...metadata };
			return {
				...next,
				...(kind !== "post" && extracted
					? { tags: extracted.tags ?? [] }
					: {}),
				status:
					(kind === "post" || kind === "moment") &&
					(metadata.status === "draft" || metadata.status === "published")
						? metadata.status
						: value.status,
				frontmatterData: extracted?.data ?? {},
			};
		});
		const nextTags =
			kind === "post"
				? extracted?.metadata.tags
				: extracted?.tags;
		if (nextTags) setTagsText(nextTags.join(", "));
		setSaveState("saving");
	}, []);

	const workspaceExtensions = useMemo(
		() =>
			createSvelteMarkWorkspaceExtensions({
				documentId: current.current.id,
				onSave: save,
				onSlashState: setSlash,
				onSlashKey: (key) => slashKeys.current?.(key) ?? false,
				onFormatState: setFormatState,
				onSelectionChange: handleEditorSelection,
				onMediaFiles(files) {
					const file = files[0];
					if (!file) return false;
					openMediaFile(file);
					return true;
				},
				onSearch: () => setToolbarSearchRequest((value) => value + 1),
				onAi: () => launchAi(),
			}),
		[handleEditorSelection, launchAi, openMediaFile, save],
	);

	useEffect(() => {
		const query = new URLSearchParams(location.search);
		const requested = query.get("doc") ?? query.get("article");
		let draft = query.get("draft");
		if (query.get("new") === "1") {
			draft = crypto.randomUUID();
			query.delete("new");
			query.delete("doc");
			query.delete("article");
			query.set("draft", draft);
			history.replaceState(null, "", `${location.pathname}?${query}`);
		}
		let active: string | null = null;
		try {
			active = localStorage.getItem(ACTIVE_DOCUMENT);
		} catch {
			/* The page remains editable without browser storage. */
		}
		const selected = documents.find(
			(item) =>
				item.id === requested ||
				item.slug === requested ||
				(!requested && item.id === active),
		);
		const initial = draft
			? blankDocument(draft)
			: (selected ??
				(!requested && active ? blankDocument(active) : null) ??
				documents[0] ??
				blankDocument(crypto.randomUUID()));
		let restored = initial;
		try {
			const raw = localStorage.getItem(`${DRAFT_PREFIX}${initial.id}`);
			const candidate = raw ? JSON.parse(raw) : null;
			if (
				candidate &&
				candidate.id === initial.id &&
				typeof candidate.markdown === "string" &&
				typeof candidate.title === "string" &&
				Array.isArray(candidate.tags)
			)
				restored = {
					...candidate,
					format:
						candidate.format === "mdx" || candidate.format === "markdown"
							? candidate.format
							: (initial.format ?? "markdown"),
				};
		} catch {
			/* Ignore unreadable drafts without replacing their stored data. */
		}
		let extractedTags: string[] | undefined;
		if (restored.frontmatter) {
			const extracted = metadataForKind(restored.kind, restored.frontmatter);
			extractedTags = extracted.tags;
			restored = {
				...restored,
				...definedMetadata(extracted.metadata),
				...(extracted.tags ? { tags: extracted.tags } : {}),
				frontmatterData: extracted.data,
			};
		} else {
			restored = { ...restored, frontmatterData: {} };
		}
		current.current = restored;
		if ((restored.kind ?? "post") === "post") {
			lastH1Title.current = restored.title;
			lastFrontmatterTitle.current = restored.frontmatter
				? metadataForKind("post", restored.frontmatter).metadata.title
				: undefined;
			titleAuthority.current = "h1";
		}
		setDocument(restored);
		setTagsText((extractedTags ?? restored.tags).join(", "));
		setReady(true);
		window.addEventListener("pagehide", save);
		return () => {
			save();
			editor.current = null;
			window.removeEventListener("pagehide", save);
			clearTimeout(copyTimer.current);
		};
	}, [documents, save]);

	useEffect(() => {
		const view = editor.current;
		if (!ready || !view) return;
		configureEditorDisplayMode(
			view,
			viewMode === "reading" ? "source" : viewMode,
			{
				documentId: document.id,
				documentPath: document.sourcePath,
				format: document.format ?? "markdown",
				previewUrl: url("/__studio/preview/"),
				onEditProperties: openPropertiesPanel,
			},
		);
	}, [
		document.format,
		document.id,
		document.sourcePath,
		openPropertiesPanel,
		ready,
		viewMode,
	]);

	useEffect(() => {
		if (!ready) return;
		current.current = document;
		setSaveState("saving");
		const timer = setTimeout(save, 550);
		return () => clearTimeout(timer);
	}, [document, ready, save]);

	useEffect(() => {
		if (!ready || !document.frontmatter) return;
		const view = editor.current;
		if (!view) return;
		const source = view.state.doc.toString();
		if (readEditorFrontmatter(source) === document.frontmatter) return;
		const next = replaceSourceFrontmatter(source, document.frontmatter);
		if (next === source) return;
		const head = view.state.selection.main.head;
		const delta = next.length - source.length;
		view.dispatch({
			changes: { from: 0, to: source.length, insert: next },
			selection: {
				anchor: Math.max(0, Math.min(head + delta, next.length)),
			},
			scrollIntoView: true,
		});
	}, [document.frontmatter, ready]);

	useEffect(() => {
		if (!ready || viewMode !== "reading" || syntaxView === "fullscreen") return;
		// Refresh increments this key without changing the author's source.
		void previewRevision;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			setPreviewState("loading");
			try {
				const response = await fetch("/__studio/preview/", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						markdown:
							(document.kind ?? "post") === "post"
								? composeStudioDocument(publicDocument(document))
								: publicDocument(document).markdown,
						documentId: document.id,
						format: document.format ?? "markdown",
					}),
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const result = await response.json();
				if (typeof result.html !== "string")
					throw new Error("Invalid preview response");
				if (!controller.signal.aborted) {
					setPreviewHTML(result.html);
					setPreviewState("ready");
				}
			} catch {
				if (!controller.signal.aborted) setPreviewState("error");
			}
		}, 650);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [document, ready, viewMode, previewRevision, syntaxView]);

	useEffect(() => {
		void viewMode;
		void panelOpen;
		if (syntaxView !== "fullscreen") editor.current?.requestMeasure();
	}, [viewMode, panelOpen, syntaxView]);

	const update = <K extends keyof StudioDocument>(
		key: K,
		value: StudioDocument[K],
	) =>
		setDocument((previous) => ({ ...previous, [key]: value, status: "draft" }));
	const updateMetadata = <K extends keyof StudioDocument>(
		key: K,
		value: StudioDocument[K],
	) => {
		setMetadataError("");
		setDocument((previous) =>
			(previous.kind ?? "post") === "post"
				? withSerializedFrontmatter({ ...previous, [key]: value })
				: { ...previous, [key]: value },
		);
	};
	const updateContentData = (patch: FrontmatterData) => {
		setMetadataError("");
		setDocument((previous) => withSerializedContentMetadata(previous, patch));
	};
	const publicChatDocument = useMemo(
		() => publicDocument(document),
		[document],
	);
	const reloadExternalSource = useCallback(
		(file: LifecycleFileState) => {
			const view = currentEditor();
			if (!view || view.hasFocus) return;
			const kind = current.current.kind ?? "post";
			const parsed = parseStudioDocument(
				kind,
				file.content,
				current.current.title,
			);
			const next: StudioDocument = {
				...current.current,
				...parsed,
				sourcePath: file.path,
				sourceHash: file.sha256 ?? undefined,
			};
			const source = composeStudioDocument(next);
			view.dispatch({
				changes: { from: 0, to: view.state.doc.length, insert: source },
				selection: { anchor: 0 },
			});
			setDocument(next);
			setSaveState("saved");
			requestAnimationFrame(() => {
				view.requestMeasure();
				setPreviewRevision((value) => value + 1);
			});
		},
		[currentEditor],
	);
	const publishPath =
		document.sourcePath ??
		((document.kind ?? "post") === "post"
			? `src/content/posts/${(document.slug || document.id)
					.replace(/^\/+|\/+$/g, "")
					.replace(/\.mdx?$/, "")}.md`
			: undefined);
	const publishContent = composeStudioDocument(
		(document.kind ?? "post") === "post"
			? withSerializedFrontmatter(document)
			: serializeDocumentForKind(document),
	);
	const headings = useMemo(() => {
		let offset =
			(document.frontmatter ? document.frontmatter.trimEnd().length + 2 : 0) +
			((document.kind ?? "post") === "post" ? document.title.length + 4 : 0);
		let inFence = false;
		return document.markdown.split("\n").flatMap((line) => {
			const position = offset;
			offset += line.length + 1;
			if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
			const heading = !inFence ? /^(#{1,6})\s+(.+)$/.exec(line) : null;
			return heading
				? [{ title: heading[2], level: heading[1].length, position }]
				: [];
		});
	}, [
		document.markdown,
		document.title.length,
		document.frontmatter,
		document.kind,
	]);
	const editorSource = useMemo(() => composeStudioDocument(document), [document]);
	async function copySource() {
		const item =
			(current.current.kind ?? "post") === "post"
				? withSerializedFrontmatter(current.current)
				: serializeDocumentForKind(current.current);
		try {
			await navigator.clipboard.writeText(composeStudioDocument(item));
			setCopied(true);
			clearTimeout(copyTimer.current);
			copyTimer.current = setTimeout(() => setCopied(false), 2200);
		} catch {
			setViewMode("source");
			editor.current?.dispatch({
				selection: { anchor: 0, head: editor.current.state.doc.length },
			});
			editor.current?.focus();
		}
	}

	function download() {
		const item =
			(current.current.kind ?? "post") === "post"
				? withSerializedFrontmatter(current.current)
				: serializeDocumentForKind(current.current);
		const url = URL.createObjectURL(
			new Blob([composeStudioDocument(item), "\n"], {
				type: "text/markdown;charset=utf-8",
			}),
		);
		const link = window.document.createElement("a");
		link.href = url;
		link.download = `${item.slug.replace(/[^\p{L}\p{N}_-]/gu, "-") || "document"}.${item.format === "mdx" ? "mdx" : "md"}`;
		link.click();
		URL.revokeObjectURL(url);
	}

	function insertGallerySource(
		source: string,
		format?: "markdown" | "mdx",
		section?: string,
		entry?: SyntaxCatalogEntry,
	) {
		if (syntaxView === "fullscreen") setSyntaxView("closed");
		if (section === "metadata" && editor.current) {
			const kind = current.current.kind ?? "post";
			const existing = parseStudioDocument(
				kind,
				editor.current.state.doc.toString(),
				current.current.title,
			);
			const next = composeStudioDocument({
				...existing,
				kind,
				frontmatter: readEditorFrontmatter(source),
			});
			editor.current.dispatch({
				changes: { from: 0, to: editor.current.state.doc.length, insert: next },
				selection: { anchor: next.length },
				scrollIntoView: true,
			});
			setPanelOpen(false);
			setViewMode("source");
			return;
		}
		if (entry) {
			const view = currentEditor();
			const mediaKind = syntaxMediaKind(entry);
			if (mediaKind) {
				setPanelOpen(false);
				setViewMode((mode) => (mode === "reading" ? "live" : mode));
				const selection = view?.state.selection.main;
				mediaRange.current = selection
					? { from: selection.from, to: selection.to }
					: null;
				setMediaInsertKind(mediaKind);
				setMediaInsertOpen(true);
				return;
			}
			if (insertSyntaxSkeleton(view, entry)) {
				setPanelOpen(false);
				setViewMode((mode) => (mode === "reading" ? "live" : mode));
				requestAnimationFrame(() => {
					view?.requestMeasure();
					view?.focus();
				});
				return;
			}
		}
		setPanelOpen(false);
		if (format === "mdx")
			setDocument((value) => ({ ...value, format: "mdx", status: "draft" }));
		setViewMode((mode) => (mode === "reading" ? "live" : mode));
		insertMarkdown(editor.current, `\n\n${source}\n\n`);
		requestAnimationFrame(() => {
			editor.current?.requestMeasure();
			editor.current?.focus();
		});
	}

	function navigateHeading(position: number) {
		setViewMode((mode) => (mode === "reading" ? "live" : mode));
		editor.current?.dispatch({
			selection: { anchor: position },
			scrollIntoView: true,
		});
		editor.current?.focus();
	}

	const license = licenseObject(document);
	const author = licenseAuthor(document);
	const passwordStored = hasStoredPassword(document);
	const kind = document.kind ?? "post";
	const frontmatterData = contentFrontmatterData(document);
	const momentImages = momentImagesFromDocument(document);
	const seriesStatus =
		frontmatterData.status === "completed" ? "completed" : "ongoing";

	function updateMomentImages(
		updater: (images: MomentImage[]) => MomentImage[],
	) {
		setDocument((previous) =>
			withSerializedContentMetadata(previous, {
				images: updater(momentImagesFromDocument(previous)),
			}),
		);
	}

	function setMomentEncryption(enabled: boolean) {
		setDocument((previous) =>
			withSerializedContentMetadata(
				{ ...previous, password: enabled ? previous.password : undefined },
				enabled
					? { encrypted: true }
					: {
							encrypted: false,
							password: undefined,
							passwordHint: undefined,
						},
			),
		);
	}

	function updateLicense(patch: Partial<StudioLicenseOverride>) {
		const next: StudioLicenseOverride = { ...license, ...patch };
		for (const key of ["name", "url", "source"] as const) {
			if (typeof next[key] === "string" && !String(next[key]).trim())
				delete next[key];
		}
		if (next.author && typeof next.author === "object") {
			const nextAuthor = { ...next.author };
			if (!nextAuthor.name?.trim()) delete nextAuthor.name;
			if (!nextAuthor.url?.trim()) delete nextAuthor.url;
			if (Object.keys(nextAuthor).length) next.author = nextAuthor;
			else delete next.author;
		}
		updateMetadata("license", Object.keys(next).length ? next : undefined);
	}

	return (
		<section
			className="as-write"
			aria-label={t(Key.asEDocument)}
			data-editor-mode={viewMode}
			data-slash-active={slash ? "true" : "false"}
		>
			<MediaLibrary
				open={mediaOpen}
				onClose={() => {
					momentImageIndex.current = null;
					setMediaOpen(false);
				}}
				onChoose={chooseMedia}
			/>
			<MediaInsertDialog
				open={mediaInsertOpen}
				initialKind={mediaInsertKind}
				initialFile={mediaInitialFile}
				onClose={closeMediaInsert}
				onFileConsumed={() => setMediaInitialFile(null)}
				onInsert={insertMedia}
			/>
			{slash && syntaxView === "closed" && (
				<SlashCommandMenu
					state={slash}
					documentId={document.id}
					onChoose={chooseSlash}
					onClose={closeSlash}
					onKeyHandler={setSlashKeyHandler}
				/>
			)}
			<div className="as-write-toolbar">
				<fieldset
					className="as-write-mode-switch"
					aria-label={t(Key.asEDocument)}
				>
					{(["live", "source", "reading"] as const).map((mode) => (
						<Button
							key={mode}
							data-testid={`as-mode-${mode}`}
							variant="plain"
							aria-pressed={viewMode === mode}
							className={viewMode === mode ? "is-active" : ""}
							prefix={
								<Icon
									name={
										mode === "live"
											? "edit"
											: mode === "source"
												? "code"
												: "book"
									}
									size={15}
								/>
							}
							onClick={() => setViewMode(mode)}
						>
							{plus(
								mode === "live"
									? "livePreview"
									: mode === "source"
										? "sourceMode"
										: "readingMode",
							)}
						</Button>
					))}
				</fieldset>
				{viewMode === "reading" && (
					<IconButton
						label={t(Key.asERefresh)}
						icon={<Icon name="history" size={18} />}
						onClick={() => setPreviewRevision((value) => value + 1)}
					/>
				)}
				<IconButton
					data-testid="as-open-syntax-library"
					label={t(Key.asESyntax)}
					icon={<Icon name="book" size={18} />}
					onClick={() => {
						setSyntaxView((value) =>
							value === "sidebar" ? "closed" : "sidebar",
						);
						setPanelOpen(false);
						setChatOpen(false);
						setPublishOpen(false);
					}}
					aria-expanded={syntaxView === "sidebar"}
					aria-controls="as-write-syntax"
				/>
				<div className="as-write-toolbar-spacer" />
				<span className="as-write-status" aria-live="polite">
					{t(
						saveState === "saved"
							? Key.asESaved
							: saveState === "saving"
								? Key.asESaving
								: Key.asESaveError,
					)}
				</span>
				<Button variant="secondary" onClick={save} data-testid="as-save-draft">
					{t(Key.asESave)}
				</Button>
				<IconButton
					data-testid="as-publish-toggle"
					label={t(Key.asPTitle)}
					icon={<Icon name="git" size={17} />}
					onClick={togglePublish}
					aria-expanded={publishOpen}
					aria-controls="as-write-publish"
				/>
				<IconButton
					label={copied ? t(Key.asECopied) : t(Key.asECopy)}
					icon={<Icon name={copied ? "check" : "copy"} size={17} />}
					onClick={copySource}
				/>
				<IconButton
					label={t(Key.asEExport)}
					icon={<Icon name="download" size={17} />}
					onClick={download}
				/>
				<IconButton
					data-testid="as-chat-toggle"
					label={t(Key.asAITitle)}
					icon={<Icon name="ai" size={18} />}
					onClick={toggleChat}
					aria-expanded={chatOpen}
					aria-controls="as-write-chat"
				/>
				<IconButton
					data-testid="as-inspector-toggle"
					label={t(Key.asEInspector)}
					icon={<Icon name="panel" size={18} />}
					onClick={() => {
						setPanelOpen(!panelOpen);
						if (!panelOpen) {
							setChatOpen(false);
							setSyntaxView("closed");
							setPublishOpen(false);
						}
					}}
					aria-expanded={panelOpen}
					aria-controls="as-write-inspector"
				/>
			</div>
			{viewMode !== "reading" &&
				!(
					compact &&
					(panelOpen || chatOpen || publishOpen || syntaxView !== "closed")
				) && (
					<MarkdownToolbar
						editor={editor.current}
						state={formatState}
						searchRequest={toolbarSearchRequest}
						onOpenMedia={openMediaLibrary}
						onOpenMediaInsert={openMediaInsert}
						onOpenSyntax={() => {
							setSyntaxView("sidebar");
							setPanelOpen(false);
							setChatOpen(false);
							setPublishOpen(false);
							setSelectionAi(null);
						}}
						onOpenAi={() => launchAi()}
						onInsertSyntax={(entry) =>
							insertGallerySource(
								syntaxSourceForLang(entry, STUDIO_LANGUAGE),
								entry.format,
								entry.section,
								entry,
							)
						}
					/>
				)}
			<div
				className={`as-write-layout ${panelOpen ? "is-inspecting" : ""} ${chatOpen ? "is-chatting" : ""} ${publishOpen ? "is-publishing" : ""} ${syntaxView === "sidebar" ? "is-syntax-sidebar" : ""} ${syntaxView === "fullscreen" ? "is-syntax-full" : ""}`}
			>
				{syntaxView === "fullscreen" && (
					<SyntaxLibrary
						documentId={document.id}
						onInsert={insertGallerySource}
						onClose={() => setSyntaxView("closed")}
					/>
				)}
				<div className="as-write-body">
					<div className={`as-write-editors as-write-editors--${viewMode}`}>
						<div
							className="as-write-source-pane"
							aria-hidden={viewMode === "reading"}
						>
							<div className="as-write-pane-label">
								<Icon name="code" size={15} />
								<span>{t(Key.asESource)}</span>
								<span className="as-write-pane-hint">
									{t(Key.asESlashHelp)}
								</span>
							</div>
							<div className="as-write-codemirror">
								{ready && (
									<SvelteMarkEditor
										key={document.id}
										ref={editorComponent}
										value={editorSource}
										label={t(Key.asESource)}
										placeholder={t(Key.asEPlaceholder)}
										extensions={workspaceExtensions}
										onChange={handleEditorChange}
										onReady={(view) => {
											editor.current = view;
											const source = view.state.doc.toString();
											const frontmatter = readEditorFrontmatter(source);
											const bodyStart = frontmatter
												? frontmatter.length +
													(/^\r?\n(?:\r?\n)?/.exec(
														source.slice(frontmatter.length),
													)?.[0].length ?? 0)
												: 0;
											const title = /^#(?:\s+.*)?(?=\n|$)/.exec(
												source.slice(bodyStart),
											)?.[0];
											view.dispatch({
												selection: { anchor: bodyStart + (title?.length ?? 0) },
											});
											setFormatState(readEditorFormatState(view.state));
											requestAnimationFrame(() =>
												configureEditorDisplayMode(
													view,
													viewMode === "reading" ? "source" : viewMode,
													{
														documentId: current.current.id,
														documentPath: current.current.sourcePath,
														format: current.current.format ?? "markdown",
														previewUrl: url("/__studio/preview/"),
														onEditProperties: openPropertiesPanel,
													},
												),
											);
										}}
									/>
								)}
							</div>
							<MarkdownStatusBar source={document.markdown} />
						</div>
						{viewMode === "reading" && (
							<div className="as-write-preview-pane">
								<div className="as-write-pane-label">
									<Icon name="external" size={15} />
									<span>{t(Key.asEPreview)}</span>
									<span className="as-write-preview-state" aria-live="polite">
										{previewState === "loading"
											? t(Key.asEPreviewLoading)
											: previewState === "ready"
												? t(Key.asEPreviewNote)
												: ""}
									</span>
									<IconButton
										label={t(Key.asERefresh)}
										icon={<Icon name="history" size={15} />}
										onClick={() => setPreviewRevision((value) => value + 1)}
									/>
								</div>
								{document.frontmatter && (
									<div className="as-write-reading-properties">
										<FrontmatterProperties
											frontmatter={document.frontmatter}
											documentPath={document.sourcePath}
											readOnly
										/>
									</div>
								)}
								{previewState === "error" && (
									<div className="as-write-preview-error" role="status">
										<Icon name="info" size={18} />
										<span>{t(Key.asEPreviewError)}</span>
										<Button
											variant="plain"
											onClick={() => setPreviewRevision((value) => value + 1)}
										>
											{t(Key.asERetry)}
										</Button>
									</div>
								)}
								{previewHTML ? (
									<iframe
										data-testid="as-native-preview"
										ref={previewFrame}
										className="as-write-preview"
										title={t(Key.asEPreviewTitle)}
										srcDoc={previewHTML}
										sandbox="allow-scripts allow-same-origin"
										onLoad={syncPreviewTheme}
									/>
								) : previewState === "error" ? null : (
									<div className="as-write-preview-placeholder">
										<Icon name="doc" size={28} />
										<span>{t(Key.asEPreviewLoading)}</span>
									</div>
								)}
								{!previewHTML && previewState === "error" && previewUrl && (
									<a
										className="as-write-original-link"
										href={previewUrl}
										target="_blank"
										rel="noreferrer"
									>
										{t(Key.asEPreviewInitial)}
										<Icon name="external" size={16} />
									</a>
								)}
							</div>
						)}
					</div>
				</div>
				{chatOpen && (
					<aside
						className="as-write-chat"
						id="as-write-chat"
						aria-label={t(Key.asAITitle)}
					>
						<LibreChatPanel
							document={publicChatDocument}
							selection={chatSelection}
							label={t(Key.asAITitle)}
							onSourceChanged={reloadExternalSource}
						/>
					</aside>
				)}
				{publishOpen && (
					<aside
						className="as-write-publish"
						id="as-write-publish"
						aria-label={t(Key.asPTitle)}
					>
						<PublishPanel
							path={publishPath}
							content={publishContent}
							onSaved={(result) => {
								setDocument((value) => ({
									...value,
									sourcePath: result.path,
									sourceHash: result.sha256,
								}));
								setSaveState("saved");
							}}
						/>
					</aside>
				)}
				{syntaxView === "sidebar" && (
					<aside
						className="as-write-syntax"
						id="as-write-syntax"
						aria-label={t(Key.asESyntax)}
					>
						<SyntaxLibrary
							mode="sidebar"
							documentId={document.id}
							onInsert={insertGallerySource}
							onClose={() => setSyntaxView("closed")}
							onExpand={() => setSyntaxView("fullscreen")}
						/>
					</aside>
				)}
				{panelOpen && (
					<aside
						className="as-write-inspector"
						id="as-write-inspector"
						aria-label={t(Key.asEInspector)}
					>
						<fieldset
							className="as-write-panel-tabs"
							aria-label={t(Key.asEInspector)}
						>
							{(["properties", "syntax"] as const).map((item) => (
								<Button
									key={item}
									data-testid={`as-panel-${item}`}
									variant="plain"
									className={panel === item ? "is-active" : ""}
									aria-pressed={panel === item}
									onClick={() => {
										if (item === "syntax") {
											setSyntaxView("sidebar");
											setPanelOpen(false);
											setChatOpen(false);
										} else {
											setPanel(item);
											setChatOpen(false);
										}
									}}
									prefix={
										<Icon
											name={item === "properties" ? "info" : "book"}
											size={17}
										/>
									}
								>
									{t(item === "properties" ? Key.asEProperties : Key.asESyntax)}
								</Button>
							))}
							<IconButton
								label={t(Key.asEInspector)}
								data-testid="as-inspector-close"
								icon={<Icon name="close" size={18} />}
								onClick={() => setPanelOpen(false)}
							/>
						</fieldset>
						<div className="as-write-panel-content">
							{panel === "properties" ? (
								(document.kind ?? "post") === "post" ? (
									<>
										<h2>{t(Key.asEProperties)}</h2>
										{metadataError && (
											<p className="as-write-validation" role="alert">
												<Icon name="info" size={16} />
												{metadataError}
											</p>
										)}
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataContent)}</h3>
											<div className="as-write-property">
												<span>{t(Key.asESlug)}</span>
												<Input
													data-testid="as-metadata-slug"
													value={document.slug}
													onChange={(value) => update("slug", value)}
													label={t(Key.asESlug)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asECategory)}</span>
												<Input
													data-testid="as-metadata-category"
													value={document.category}
													onChange={(value) =>
														updateMetadata("category", value)
													}
													label={t(Key.asECategory)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asETags)}</span>
												<Input
													data-testid="as-metadata-tags"
													value={tagsText}
													onChange={(value) => {
														setTagsText(value);
														updateMetadata(
															"tags",
															value
																.split(/[,，]/)
																.map((tag) => tag.trim())
																.filter(Boolean),
														);
													}}
													label={t(Key.asETags)}
												/>
											</div>
										</section>
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataPublish)}</h3>
											<div
												className="as-write-property"
												data-testid="as-metadata-status"
											>
												<span>{t(Key.asEStatus)}</span>
												<Select
													label={t(Key.asEStatus)}
													value={document.status}
													onChange={(value) =>
														updateMetadata(
															"status",
															value as StudioDocument["status"],
														)
													}
													options={[
														{ value: "draft", label: t(Key.asEDraft) },
														{
															value: "published",
															label: t(Key.asEPublished),
														},
													]}
												/>
											</div>
											<div
												className="as-write-toggle-property"
												data-testid="as-metadata-pinned"
											>
												<span>{t(Key.asEPinned)}</span>
												<Toggle
													label={t(Key.asEPinned)}
													checked={document.pinned === true}
													onChange={(value) => updateMetadata("pinned", value)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asEPublishedDate)}</span>
												<Input
													data-testid="as-metadata-published"
													type="datetime-local"
													value={document.published ?? ""}
													onChange={(value) =>
														updateMetadata("published", value)
													}
													label={t(Key.asEPublishedDate)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asEPublishedAt)}</span>
												<Input
													data-testid="as-metadata-published-at"
													type="datetime-local"
													value={document.publishedAt ?? ""}
													onChange={(value) =>
														updateMetadata("publishedAt", value)
													}
													label={t(Key.asEPublishedAt)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asEUpdatedAt)}</span>
												<Input
													data-testid="as-metadata-updated"
													type="datetime-local"
													value={document.updated ?? ""}
													onChange={(value) => updateMetadata("updated", value)}
													label={t(Key.asEUpdatedAt)}
												/>
											</div>
											<div
												className="as-write-toggle-property"
												data-testid="as-metadata-comments"
											>
												<span>{t(Key.asEComments)}</span>
												<Toggle
													label={t(Key.asEComments)}
													checked={document.comment !== false}
													onChange={(value) => updateMetadata("comment", value)}
												/>
											</div>
											<div
												className="as-write-toggle-property"
												data-testid="as-metadata-hide-home"
											>
												<span>{t(Key.asEHideHomeContent)}</span>
												<Toggle
													label={t(Key.asEHideHomeContent)}
													checked={document.hideHomeContent !== false}
													onChange={(value) =>
														updateMetadata("hideHomeContent", value)
													}
												/>
											</div>
										</section>
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataDiscovery)}</h3>
											<div className="as-write-property">
												<span>{t(Key.asEDescription)}</span>
												<textarea
													data-testid="as-metadata-description"
													className="as-write-textarea"
													value={document.description ?? ""}
													onChange={(event) =>
														updateMetadata("description", event.target.value)
													}
													aria-label={t(Key.asEDescription)}
													rows={3}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asECoverImage)}</span>
												<MediaUrlField
													kind="image"
													label={t(Key.asECoverImage)}
													value={document.image ?? ""}
													onChange={(value) => updateMetadata("image", value)}
													placeholder="/images/..."
													rootTestId="as-metadata-image-field"
													inputTestId="as-metadata-image"
													uploadTestId="as-metadata-image-upload"
													libraryTestId="as-metadata-media"
													onOpenLibrary={() => {
														momentImageIndex.current = null;
														setMediaOpen(true);
													}}
												/>
											</div>
										</section>
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataSeries)}</h3>
											<div className="as-write-property">
												<span>{t(Key.asESeriesName)}</span>
												<Input
													data-testid="as-metadata-series"
													value={document.series ?? ""}
													onChange={(value) => updateMetadata("series", value)}
													label={t(Key.asESeriesName)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asESeriesOrder)}</span>
												<Input
													data-testid="as-metadata-series-order"
													type="number"
													min="0"
													step="1"
													value={document.seriesOrder?.toString() ?? ""}
													onChange={(value) =>
														updateMetadata(
															"seriesOrder",
															value.trim() ? Number(value) : undefined,
														)
													}
													label={t(Key.asESeriesOrder)}
												/>
											</div>
										</section>
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataSecurity)}</h3>
											<div
												className="as-write-toggle-property"
												data-testid="as-metadata-encrypted"
											>
												<span>{t(Key.asEEncrypted)}</span>
												<Toggle
													label={t(Key.asEEncrypted)}
													checked={document.encrypted === true}
													onChange={(value) =>
														updateMetadata("encrypted", value)
													}
												/>
											</div>
											{document.encrypted && (
												<>
													<div className="as-write-property">
														<span>{t(Key.asEPassword)}</span>
														<Input
															data-testid="as-metadata-password"
															type="password"
															autoComplete="new-password"
															value={document.password ?? ""}
															onChange={(value) =>
																updateMetadata("password", value)
															}
															label={t(Key.asEPassword)}
															placeholder={
																passwordStored
																	? t(Key.asEPasswordStored)
																	: t(Key.asEPassword)
															}
														/>
														{passwordStored && (
															<small className="as-write-field-hint">
																{t(Key.asEPasswordStored)}
															</small>
														)}
													</div>
													<div className="as-write-property">
														<span>{t(Key.asEPasswordHint)}</span>
														<Input
															data-testid="as-metadata-password-hint"
															value={document.passwordHint ?? ""}
															onChange={(value) =>
																updateMetadata("passwordHint", value)
															}
															label={t(Key.asEPasswordHint)}
														/>
													</div>
												</>
											)}
										</section>
										<section className="as-write-metadata-group">
											<h3>{t(Key.asEMetadataAdvanced)}</h3>
											<div className="as-write-property">
												<span>{t(Key.asEPermalink)}</span>
												<Input
													data-testid="as-metadata-permalink"
													value={document.permalink ?? ""}
													onChange={(value) =>
														updateMetadata("permalink", value)
													}
													label={t(Key.asEPermalink)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asEAlias)}</span>
												<Input
													data-testid="as-metadata-alias"
													value={document.alias ?? ""}
													onChange={(value) => updateMetadata("alias", value)}
													label={t(Key.asEAlias)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELanguage)}</span>
												<Input
													data-testid="as-metadata-lang"
													value={document.lang ?? ""}
													onChange={(value) => updateMetadata("lang", value)}
													label={t(Key.asELanguage)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELicense)}</span>
												<Input
													data-testid="as-metadata-license"
													value={license.name ?? ""}
													onChange={(value) => updateLicense({ name: value })}
													label={t(Key.asELicense)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELicenseUrl)}</span>
												<Input
													data-testid="as-metadata-license-url"
													type="url"
													value={license.url ?? ""}
													onChange={(value) => updateLicense({ url: value })}
													label={t(Key.asELicenseUrl)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELicenseAuthor)}</span>
												<Input
													data-testid="as-metadata-license-author"
													value={author.name}
													onChange={(value) =>
														updateLicense({
															author: { ...author, name: value },
														})
													}
													label={t(Key.asELicenseAuthor)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELicenseAuthorUrl)}</span>
												<Input
													data-testid="as-metadata-license-author-url"
													type="url"
													value={author.url}
													onChange={(value) =>
														updateLicense({
															author: { ...author, url: value },
														})
													}
													label={t(Key.asELicenseAuthorUrl)}
												/>
											</div>
											<div className="as-write-property">
												<span>{t(Key.asELicenseSource)}</span>
												<Input
													data-testid="as-metadata-license-source"
													type="url"
													value={license.source ?? ""}
													onChange={(value) => updateLicense({ source: value })}
													label={t(Key.asELicenseSource)}
												/>
											</div>
										</section>
										<div className="as-write-outline">
											<h2>{t(Key.asEOutline)}</h2>
											{headings.length ? (
												headings.map((heading) => (
													<Button
														key={heading.position}
														variant="plain"
														className="as-write-outline-item"
														style={{
															paddingInlineStart: `${Math.min(heading.level - 1, 3) * 12 + 8}px`,
														}}
														onClick={() => navigateHeading(heading.position)}
													>
														{heading.title}
													</Button>
												))
											) : (
												<p>{t(Key.asEOutlineEmpty)}</p>
											)}
										</div>
									</>
								) : (
									<>
										<h2>{t(Key.asEProperties)}</h2>
										<section className="as-write-metadata-group">
											<h3>{document.title}</h3>
											<p className="as-write-panel-description">
												{i18n(contentKindDefinition(document.kind).labelKey)}
											</p>
											<div className="as-write-property">
												<span>{t(Key.asESource)}</span>
												<code className="as-write-source-path">
													{document.sourcePath ?? "—"}
												</code>
											</div>
										</section>
										{kind === "moment" && (
											<>
												<section className="as-write-metadata-group">
													<h3>{t(Key.asEMomentFields)}</h3>
													<div
														className="as-write-property"
														data-testid="as-moment-status"
													>
														<span>{t(Key.asEStatus)}</span>
														<Select
															label={t(Key.asEStatus)}
															value={document.status}
															onChange={(value) =>
																updateContentData({
																	draft: value === "draft" ? true : undefined,
																})
															}
															options={[
																{
																	value: "draft",
																	label: t(Key.asEDraft),
																},
																{
																	value: "published",
																	label: t(Key.asEPublished),
																},
															]}
														/>
													</div>
													<div
														className="as-write-toggle-property"
														data-testid="as-moment-pinned"
													>
														<span>{t(Key.asEPinned)}</span>
														<Toggle
															label={t(Key.asEPinned)}
															checked={document.pinned === true}
															onChange={(value) =>
																updateContentData({ pinned: value })
															}
														/>
													</div>
													<div className="as-write-property">
														<span>{t(Key.asEPublishedDate)}</span>
														<Input
															data-testid="as-moment-published"
															type="datetime-local"
															value={document.published ?? ""}
															onChange={(value) =>
																updateContentData({
																	published: value || undefined,
																})
															}
															label={t(Key.asEPublishedDate)}
														/>
													</div>
													<div className="as-write-property">
														<span>{t(Key.asELocation)}</span>
														<Input
															data-testid="as-moment-location"
															value={
																typeof frontmatterData.location === "string"
																	? frontmatterData.location
																	: ""
															}
															onChange={(value) =>
																updateContentData({ location: value })
															}
															label={t(Key.asELocation)}
														/>
													</div>
													<div className="as-write-property">
														<span>{t(Key.asEMood)}</span>
														<Input
															data-testid="as-moment-mood"
															value={
																typeof frontmatterData.mood === "string"
																	? frontmatterData.mood
																	: ""
															}
															onChange={(value) =>
																updateContentData({ mood: value })
															}
															label={t(Key.asEMood)}
															placeholder="material-symbols:sentiment-excited-rounded"
														/>
													</div>
													<div className="as-write-property">
														<span>{t(Key.asETags)}</span>
														<Input
															data-testid="as-moment-tags"
															value={tagsText}
															onChange={(value) => {
																setTagsText(value);
																updateContentData({
																	tags: value
																		.split(/[,，]/)
																		.map((tag) => tag.trim())
																		.filter(Boolean),
																});
															}}
															label={t(Key.asETags)}
														/>
													</div>
												</section>
												<section className="as-write-metadata-group">
													<h3>{t(Key.asEMomentImages)}</h3>
													<div
														className="as-write-moment-images"
														data-testid="as-moment-images"
													>
														{momentImages.map((image, index) => (
															<div
																className="as-write-moment-image"
																data-testid={`as-moment-image-${index}`}
																key={momentImageKey(image, index)}
															>
																<div className="as-write-image-header">
																	<span>
																		{t(Key.asEMomentImages)} {index + 1}
																	</span>
																	<IconButton
																		label={t(Key.asERemoveMomentImage)}
																		variant="danger"
																		icon={<Icon name="trash" size={16} />}
																		onClick={() =>
																			updateMomentImages((images) =>
																				images.filter(
																					(_, imageIndex) =>
																						imageIndex !== index,
																				),
																			)
																		}
																	/>
																</div>
																<div className="as-write-property">
																	<span>{t(Key.asEImageUrl)}</span>
																	<MediaUrlField
																		kind="image"
																		label={t(Key.asEImageUrl)}
																		value={image.src}
																		onChange={(value) =>
																			updateMomentImages((images) =>
																				images.map((candidate, imageIndex) =>
																					imageIndex === index
																						? {
																								...candidate,
																								src: value,
																							}
																						: candidate,
																				),
																			)
																		}
																		placeholder="/images/moments/..."
																		rootTestId={`as-moment-image-src-field-${index}`}
																		inputTestId={`as-moment-image-src-${index}`}
																		uploadTestId={`as-moment-image-src-${index}-upload`}
																		libraryTestId={`as-moment-image-library-${index}`}
																		onOpenLibrary={() => {
																			momentImageIndex.current = index;
																			setMediaOpen(true);
																		}}
																	/>
																</div>
																<div className="as-write-property">
																	<span>{t(Key.asEImageAlt)}</span>
																	<Input
																		data-testid={`as-moment-image-alt-${index}`}
																		value={image.alt}
																		onChange={(value) =>
																			updateMomentImages((images) =>
																				images.map((candidate, imageIndex) =>
																					imageIndex === index
																						? {
																								...candidate,
																								alt: value,
																							}
																						: candidate,
																				),
																			)
																		}
																		label={t(Key.asEImageAlt)}
																	/>
																</div>
															</div>
														))}
														<Button
															data-testid="as-moment-image-add"
															variant="secondary"
															prefix={<Icon name="plus" size={15} />}
															onClick={() =>
																updateMomentImages((images) => [
																	...images,
																	{ src: "", alt: "" },
																])
															}
														>
															{t(Key.asEAddMomentImage)}
														</Button>
													</div>
												</section>
												<section className="as-write-metadata-group">
													<h3>{t(Key.asEMetadataSecurity)}</h3>
													<div
														className="as-write-toggle-property"
														data-testid="as-moment-encrypted"
													>
														<span>{t(Key.asEEncrypted)}</span>
														<Toggle
															label={t(Key.asEEncrypted)}
															checked={document.encrypted === true}
															onChange={setMomentEncryption}
														/>
													</div>
													{document.encrypted && (
														<>
															<div className="as-write-property">
																<span>{t(Key.asEPassword)}</span>
																<Input
																	data-testid="as-moment-password"
																	type="password"
																	autoComplete="new-password"
																	value={document.password ?? ""}
																	onChange={(value) =>
																		setDocument((previous) =>
																			withSerializedContentMetadata(
																				{
																					...previous,
																					password: value,
																				},
																				{
																					password: value || undefined,
																				},
																			),
																		)
																	}
																	label={t(Key.asEPassword)}
																	placeholder={
																		passwordStored
																			? t(Key.asEPasswordStored)
																			: t(Key.asEPassword)
																	}
																/>
															</div>
															<div className="as-write-property">
																<span>{t(Key.asEPasswordHint)}</span>
																<Input
																	data-testid="as-moment-password-hint"
																	value={
																		typeof frontmatterData.passwordHint ===
																		"string"
																			? frontmatterData.passwordHint
																			: ""
																	}
																	onChange={(value) =>
																		updateContentData({
																			passwordHint: value || undefined,
																		})
																	}
																	label={t(Key.asEPasswordHint)}
																/>
															</div>
														</>
													)}
												</section>
											</>
										)}
										{kind === "series" && (
											<section className="as-write-metadata-group">
												<h3>{t(Key.asESeriesFields)}</h3>
												<div className="as-write-property">
													<span>{t(Key.asETitle)}</span>
													<Input
														data-testid="as-series-title"
														value={
															typeof frontmatterData.title === "string"
																? frontmatterData.title
																: document.title
														}
														onChange={(value) =>
															updateContentData({
																title: value,
															})
														}
														label={t(Key.asETitle)}
													/>
												</div>
												<div className="as-write-property">
													<span>{t(Key.asEDefaultCategory)}</span>
													<Input
														data-testid="as-series-category"
														value={
															typeof frontmatterData.defaultCategory ===
															"string"
																? frontmatterData.defaultCategory
																: document.category
														}
														onChange={(value) =>
															updateContentData({
																defaultCategory: value,
															})
														}
														label={t(Key.asEDefaultCategory)}
													/>
												</div>
												<div
													className="as-write-property"
													data-testid="as-series-status"
												>
													<span>{t(Key.asESeriesStatus)}</span>
													<Select
														label={t(Key.asESeriesStatus)}
														value={seriesStatus}
														onChange={(value) =>
															updateContentData({
																status: value,
															})
														}
														options={[
															{
																value: "ongoing",
																label: t(Key.asESeriesOngoing),
															},
															{
																value: "completed",
																label: t(Key.asESeriesCompleted),
															},
														]}
													/>
												</div>
												<div className="as-write-property">
													<span>{t(Key.asEDescription)}</span>
													<textarea
														data-testid="as-series-description"
														className="as-write-textarea"
														value={
															typeof frontmatterData.description === "string"
																? frontmatterData.description
																: ""
														}
														onChange={(event) =>
															updateContentData({
																description: event.target.value,
															})
														}
														aria-label={t(Key.asEDescription)}
														rows={3}
													/>
												</div>
											</section>
										)}
										{kind === "page" && (
											<section className="as-write-metadata-group">
												<h3>{t(Key.asEPageFields)}</h3>
												{Object.hasOwn(frontmatterData, "title") && (
													<div className="as-write-property">
														<span>{t(Key.asETitle)}</span>
														<Input
															data-testid="as-page-title"
															value={
																typeof frontmatterData.title === "string"
																	? frontmatterData.title
																	: ""
															}
															onChange={(value) =>
																updateContentData({
																	title: value,
																})
															}
															label={t(Key.asETitle)}
														/>
													</div>
												)}
												<div className="as-write-property">
													<span>{t(Key.asEDescription)}</span>
													<textarea
														data-testid="as-page-description"
														className="as-write-textarea"
														value={
															typeof frontmatterData.description === "string"
																? frontmatterData.description
																: ""
														}
														onChange={(event) =>
															updateContentData({
																description: event.target.value,
															})
														}
														aria-label={t(Key.asEDescription)}
														rows={3}
													/>
												</div>
											</section>
										)}
										<p className="as-write-field-hint">
											{t(Key.asEUnknownFieldsHint)}
										</p>
										<div className="as-write-outline">
											<h2>{t(Key.asEOutline)}</h2>
											{headings.length ? (
												headings.map((heading) => (
													<Button
														key={heading.position}
														variant="plain"
														className="as-write-outline-item"
														style={{
															paddingInlineStart: `${Math.min(heading.level - 1, 3) * 12 + 8}px`,
														}}
														onClick={() => navigateHeading(heading.position)}
													>
														{heading.title}
													</Button>
												))
											) : (
												<p>{t(Key.asEOutlineEmpty)}</p>
											)}
										</div>
									</>
								)
							) : null}
						</div>
					</aside>
				)}
			</div>
			<EditorAiMenu
				editor={editor.current}
				document={document}
				launch={aiLaunch}
				onClose={closeAi}
				onApplied={() => {
					setViewMode((mode) => (mode === "reading" ? "live" : mode));
					if (compact) setPanelOpen(false);
				}}
			/>
			{selectionAi &&
				viewMode !== "reading" &&
				!aiLaunch &&
				!panelOpen &&
				!chatOpen &&
				!publishOpen &&
				syntaxView === "closed" && (
					<EditorSelectionAi
						selection={selectionAi}
						editor={editor.current}
						onOpenAssistant={() => launchAi(undefined, "selection")}
					/>
				)}
		</section>
	);
}
