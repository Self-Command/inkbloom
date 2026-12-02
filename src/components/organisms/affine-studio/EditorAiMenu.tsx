/**
 * Editor AI command surface adapted from Plate's AIMenu (MIT, udecode/plate).
 *
 * Plate supplies the interaction model: a cmdk-style command menu anchored to
 * the writing context, contextual edit/generate commands, a streaming state,
 * and explicit accept/discard/retry controls. The data path and rendered
 * preview stay native to Inkbloom: CodeMirror is the editor and the existing
 * /__studio/preview/ pipeline is the only renderer.
 */

import type { EditorView } from "@codemirror/view";
import { Button, Icon, IconButton } from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import {
	type AiConnection,
	getAiConnection,
	runStudioChat,
} from "@utils/studio-ai";
import { url } from "@utils/url-utils";
import {
	type CSSProperties,
	type ReactElement,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { AiConnectionPanel } from "./AiConnectionPanel";
import { composeEditorDocument, parseEditorDocument } from "./editor-adapter";
import {
	buildCommandInstruction,
	commandsForScope,
	type EditorAiCommand,
	editorAiCommands,
	languageOptions,
	toneOptions,
} from "./editor-ai-commands";
import {
	type AiDiffLine,
	buildAiLineDiff,
	cleanAiMarkdown,
} from "./editor-ai-diff";
import type {
	EditorAiApplyMode,
	EditorAiLaunch,
	EditorAiScope,
} from "./editor-ai-types";
import { studioText as i18n } from "./studio-locale";
import type { StudioDocument } from "./types";
import "./editor-ai-menu.css";

type MenuView = "commands" | "connection";
type Submenu = "tone" | "language" | null;
type Status =
	| "idle"
	| "streaming"
	| "complete"
	| "stopped"
	| "error"
	| "applied";
type ResultView = "preview" | "diff" | "source";

interface Snapshot {
	source: string;
	from: number;
	to: number;
	cursor: number;
	scope: EditorAiScope;
	selection: string;
	title: string;
	instructionLabel: string;
	command: EditorAiCommand | null;
	applyMode: EditorAiApplyMode;
}

interface GenerationRequest {
	command: EditorAiCommand | null;
	scope: EditorAiScope;
	customInstruction: string;
	language: string;
	tone: string;
}

interface Geometry {
	left: number;
	top: number;
	width: number;
	maxHeight: number;
	side: "above" | "below";
}

const copy = (key: Key, values?: Record<string, string | number>) =>
	Object.entries(values ?? {}).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

const initialGeometry: Geometry = {
	left: 8,
	top: 8,
	width: 520,
	maxHeight: 520,
	side: "below",
};

function groupLabel(group: EditorAiCommand["group"]) {
	return i18n(group === "edit" ? Key.asEAEditGroup : Key.asEAGenerateGroup);
}

function AiMarkdownPreview({
	markdown,
	format,
	documentId,
}: {
	markdown: string;
	format: "markdown" | "mdx";
	documentId: string;
}): ReactElement {
	const [html, setHTML] = useState<string | null>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "error">(
		"loading",
	);
	const [retry, setRetry] = useState(0);
	const frame = useRef<HTMLIFrameElement>(null);
	const syncTheme = useCallback(() => {
		const styles = getComputedStyle(window.document.documentElement);
		const variables: Record<string, string> = {};
		for (const property of styles)
			if (property.startsWith("--"))
				variables[property] = styles.getPropertyValue(property);
		frame.current?.contentWindow?.postMessage(
			{
				type: "inkbloom:studio-theme",
				dark: window.document.documentElement.classList.contains("dark"),
				variables,
			},
			location.origin,
		);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		setHTML(null);
		setStatus("loading");
		const timer = window.setTimeout(async () => {
			try {
				const response = await fetch(url(`/__studio/preview/?retry=${retry}`), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						markdown,
						format,
						presentation: "gallery",
						documentId,
					}),
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const payload = (await response.json()) as { html?: unknown };
				if (typeof payload.html !== "string")
					throw new Error("Invalid preview response");
				if (!controller.signal.aborted) {
					setHTML(payload.html);
					setStatus("ready");
				}
			} catch {
				if (!controller.signal.aborted) setStatus("error");
			}
		}, 90);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [documentId, format, markdown, retry]);
	useEffect(() => {
		const observer = new MutationObserver(syncTheme);
		observer.observe(window.document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		return () => observer.disconnect();
	}, [syncTheme]);
	if (status === "ready" && html) {
		return (
			<div className="as-ai-preview-frame">
				<iframe
					ref={frame}
					srcDoc={html}
					title={copy(Key.asEAPreview)}
					sandbox="allow-scripts allow-same-origin"
					onLoad={syncTheme}
					tabIndex={-1}
				/>
			</div>
		);
	}
	return (
		<div className="as-ai-preview-message" data-state={status} role="status">
			{status === "error" ? (
				<>
					<Icon name="info" size={22} />
					<span>{copy(Key.asLPreviewError)}</span>
					<Button
						variant="plain"
						onClick={() => setRetry((value) => value + 1)}
					>
						{copy(Key.asLRetry)}
					</Button>
				</>
			) : (
				<>
					<span className="as-ai-spinner" aria-hidden="true" />
					<span>{copy(Key.asLLoading)}</span>
				</>
			)}
		</div>
	);
}

function DiffView({
	lines,
	emptyLabel,
}: {
	lines: AiDiffLine[];
	emptyLabel: string;
}): ReactElement {
	if (!lines.length) return <p className="as-ai-empty">{emptyLabel}</p>;
	return (
		<div className="as-ai-diff" data-testid="as-editor-ai-diff" role="tabpanel">
			{lines.map((line) => (
				<div key={line.id} data-kind={line.kind}>
					<span aria-hidden="true">
						{line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}
					</span>
					<code>{line.text || " "}</code>
				</div>
			))}
		</div>
	);
}

export function EditorAiMenu({
	editor,
	document,
	launch,
	onClose,
	onApplied,
}: {
	editor: EditorView | null;
	document: StudioDocument;
	launch: EditorAiLaunch | null;
	onClose: () => void;
	onApplied?: () => void;
}): ReactElement | null {
	const [connection, setConnection] = useState<AiConnection | null>(() =>
		getAiConnection(),
	);
	const [view, setView] = useState<MenuView>("commands");
	const [input, setInput] = useState("");
	const [activeIndex, setActiveIndex] = useState(0);
	const [scope, setScope] = useState<EditorAiScope>("document");
	const [selection, setSelection] = useState("");
	const [status, setStatus] = useState<Status>("idle");
	const [resultView, setResultView] = useState<ResultView>("preview");
	const [result, setResult] = useState("");
	const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
	const [lastRequest, setLastRequest] = useState<GenerationRequest | null>(
		null,
	);
	const [error, setError] = useState("");
	const [changed, setChanged] = useState(false);
	const [language, setLanguage] = useState("zh-CN");
	const [tone, setTone] = useState("professional");
	const [submenu, setSubmenu] = useState<Submenu>(null);
	const [copied, setCopied] = useState(false);
	const [geometry, setGeometry] = useState<Geometry>(initialGeometry);
	const abort = useRef<AbortController | null>(null);
	const root = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const handledLaunch = useRef(0);
	const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const currentDocument = useRef(document);
	currentDocument.current = document;

	const refreshConnection = useCallback(() => {
		const next = getAiConnection();
		setConnection(next);
		if (!next) abort.current?.abort();
	}, []);

	useEffect(() => {
		refreshConnection();
		window.addEventListener("inkbloom:ai-connection", refreshConnection);
		return () => {
			window.removeEventListener("inkbloom:ai-connection", refreshConnection);
			abort.current?.abort();
			clearTimeout(copiedTimer.current);
		};
	}, [refreshConnection]);

	const updateGeometry = useCallback(() => {
		if (!editor) return;
		const width = Math.min(560, Math.max(320, window.innerWidth - 16));
		const visualHeight = window.visualViewport?.height ?? window.innerHeight;
		const visualTop = window.visualViewport?.offsetTop ?? 0;
		const visualLeft = window.visualViewport?.offsetLeft ?? 0;
		const selectionState = editor.state.selection.main;
		const start = editor.coordsAtPos(selectionState.from);
		const end = editor.coordsAtPos(selectionState.to);
		const line = editor.state.doc.lineAt(selectionState.head);
		const lineStart = editor.coordsAtPos(line.from);
		const lineEnd = editor.coordsAtPos(line.to);
		const editorRect = editor.dom.getBoundingClientRect();
		const anchorTop = selectionState.empty
			? Math.min(
					lineStart?.top ?? editorRect.top,
					lineEnd?.top ?? editorRect.top,
				)
			: Math.min(start?.top ?? editorRect.top, end?.top ?? editorRect.top);
		const anchorBottom = selectionState.empty
			? Math.max(
					lineStart?.bottom ?? editorRect.bottom,
					lineEnd?.bottom ?? editorRect.bottom,
				)
			: Math.max(
					start?.bottom ?? editorRect.bottom,
					end?.bottom ?? editorRect.bottom,
				);
		const anchorLeft = selectionState.empty
			? Math.min(
					lineStart?.left ?? editorRect.left,
					lineEnd?.left ?? editorRect.left,
				)
			: Math.min(start?.left ?? editorRect.left, end?.left ?? editorRect.left);
		const gap = 8;
		const padding = 8;
		const spaceBelow = visualTop + visualHeight - anchorBottom - padding;
		const spaceAbove = anchorTop - visualTop - padding;
		const below = spaceBelow >= 300 || spaceBelow >= spaceAbove;
		const available = Math.max(0, (below ? spaceBelow : spaceAbove) - gap);
		setGeometry({
			left: Math.max(
				visualLeft + padding,
				Math.min(anchorLeft, visualLeft + window.innerWidth - width - padding),
			),
			top: below ? anchorBottom + gap : anchorTop - gap,
			width,
			maxHeight: Math.max(220, Math.min(590, available)),
			side: below ? "below" : "above",
		});
	}, [editor]);

	useLayoutEffect(() => {
		if (!launch || !editor) return;
		const selectionState = editor.state.selection.main;
		const selected = editor.state.sliceDoc(
			selectionState.from,
			selectionState.to,
		);
		setSelection(selected);
		setScope(launch.scope ?? (selected.trim() ? "selection" : "document"));
		updateGeometry();
	}, [editor, launch, updateGeometry]);

	useEffect(() => {
		if (!launch || !editor) return;
		abort.current?.abort();
		setView(connection ? "commands" : "connection");
		setInput("");
		setActiveIndex(0);
		setStatus("idle");
		setResultView("preview");
		setResult("");
		setSnapshot(null);
		setLastRequest(null);
		setError("");
		setChanged(false);
		setSubmenu(null);
		setCopied(false);
		if (launch.language) setLanguage(launch.language);
		if (launch.tone) setTone(launch.tone);
		const frame = window.requestAnimationFrame(() => {
			if (connection) inputRef.current?.focus();
		});
		return () => window.cancelAnimationFrame(frame);
	}, [connection, editor, launch]);

	useEffect(() => {
		if (!launch) return;
		const resize = () => updateGeometry();
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (abort.current) {
				abort.current.abort();
				setStatus("stopped");
				return;
			}
			onClose();
		};
		const outside = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) onClose();
		};
		window.addEventListener("resize", resize);
		window.addEventListener("scroll", resize, true);
		window.visualViewport?.addEventListener("resize", resize);
		window.document.addEventListener("pointerdown", outside);
		window.document.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("resize", resize);
			window.removeEventListener("scroll", resize, true);
			window.visualViewport?.removeEventListener("resize", resize);
			window.document.removeEventListener("pointerdown", outside);
			window.document.removeEventListener("keydown", handleKeyDown);
		};
	}, [launch, onClose, updateGeometry]);

	useEffect(() => {
		void document.markdown;
		if (snapshot && editor && editor.state.doc.toString() !== snapshot.source)
			setChanged(true);
	}, [document.markdown, editor, snapshot]);

	const commands = useMemo(() => {
		const query = input.trim().toLowerCase();
		return commandsForScope(scope).filter((command) => {
			if (!query) return true;
			return (
				i18n(command.label).toLowerCase().includes(query) ||
				command.id.toLowerCase().includes(query)
			);
		});
	}, [input, scope]);
	const showCustom = input.trim().length > 0;
	const optionCount = commands.length + (showCustom ? 1 : 0);
	const activeCommand =
		showCustom && activeIndex === 0
			? null
			: commands[activeIndex - (showCustom ? 1 : 0)];

	useEffect(() => {
		void input;
		void scope;
		void submenu;
		setActiveIndex(0);
	}, [input, scope, submenu]);
	useEffect(() => {
		setActiveIndex((value) =>
			Math.min(Math.max(value, 0), Math.max(0, optionCount - 1)),
		);
	}, [optionCount]);

	async function generate(request: GenerationRequest) {
		if (!editor || !connection || status === "streaming") return;
		const selectionState = editor.state.selection.main;
		const selected = editor.state.sliceDoc(
			selectionState.from,
			selectionState.to,
		);
		if (request.scope === "selection" && !selected.trim()) {
			setError(copy(Key.asEASelectionEmpty));
			return;
		}
		const source = editor.state.doc.toString();
		const applyMode =
			request.command?.applyMode ??
			(request.scope === "selection" ? "replace" : "insert");
		const captured: Snapshot = {
			source,
			from: request.scope === "selection" ? selectionState.from : 0,
			to: request.scope === "selection" ? selectionState.to : source.length,
			cursor: selectionState.to,
			scope: request.scope,
			selection: selected,
			title: currentDocument.current.title,
			instructionLabel: request.command
				? copy(request.command.label)
				: request.customInstruction,
			command: request.command,
			applyMode,
		};
		const controller = new AbortController();
		abort.current?.abort();
		abort.current = controller;
		setSnapshot(captured);
		setLastRequest(request);
		setStatus("streaming");
		setResult("");
		setError("");
		setChanged(false);
		setResultView("preview");
		setSubmenu(null);
		const instruction = buildCommandInstruction({
			command: request.command,
			scope: request.scope,
			applyMode,
			tone: request.tone,
			language: request.language,
			customInstruction: request.customInstruction,
		});
		let received = "";
		try {
			await runStudioChat({
				messages: [{ role: "user", content: instruction }],
				mode: "editor",
				selection: request.scope === "selection" ? selected : undefined,
				document: {
					title: currentDocument.current.title,
					markdown: currentDocument.current.markdown,
					documentId: currentDocument.current.id,
				},
				signal: controller.signal,
				onEvent(event) {
					if (controller.signal.aborted) return;
					if (event.type === "text") {
						received += event.text;
						setResult(received);
					}
				},
			});
			if (!controller.signal.aborted && abort.current === controller) {
				if (received.trim()) {
					setStatus("complete");
					setResultView("preview");
				} else {
					setStatus("error");
					setError(copy(Key.asEAEmpty));
				}
			}
		} catch (cause) {
			if (abort.current !== controller) return;
			if (controller.signal.aborted) setStatus("stopped");
			else {
				setStatus("error");
				setError(cause instanceof Error ? cause.message : copy(Key.asEAError));
			}
		} finally {
			if (abort.current === controller) abort.current = null;
		}
	}
	const generateRef = useRef(generate);
	generateRef.current = generate;

	useEffect(() => {
		if (!launch || !connection || !editor) return;
		if (handledLaunch.current === launch.id) return;
		handledLaunch.current = launch.id;
		if (!launch.action || launch.action === "custom") {
			setView("commands");
			window.requestAnimationFrame(() => inputRef.current?.focus());
			return;
		}
		const command =
			editorAiCommands.find((item) => item.id === launch.action) ?? null;
		if (!command) return;
		void generateRef.current({
			command,
			scope: launch.scope ?? (selection.trim() ? "selection" : "document"),
			customInstruction: "",
			language,
			tone,
		});
	}, [connection, editor, language, launch, selection, tone]);

	function chooseCommand(command: EditorAiCommand) {
		if (!connection) {
			setView("connection");
			return;
		}
		if (command.id === "tone") {
			setSubmenu("tone");
			return;
		}
		if (command.id === "translate") {
			setSubmenu("language");
			return;
		}
		void generate({
			command,
			scope,
			customInstruction: input.trim(),
			language,
			tone,
		});
	}

	function submitCustom() {
		if (!input.trim() || !connection) return;
		void generate({
			command: null,
			scope,
			customInstruction: input.trim(),
			language,
			tone,
		});
	}

	function runActiveOption() {
		if (showCustom && activeIndex === 0) {
			submitCustom();
			return;
		}
		if (activeCommand) chooseCommand(activeCommand);
	}

	function apply(kind: "replace" | "insert") {
		if (!editor || !snapshot || !result.trim() || status === "streaming")
			return;
		if (editor.state.doc.toString() !== snapshot.source) {
			setChanged(true);
			setError(copy(Key.asEAChanged));
			return;
		}
		let text = cleanAiMarkdown(result);
		if (kind === "replace" && snapshot.scope === "document") {
			const suggested = parseEditorDocument(text);
			text = composeEditorDocument({
				title: suggested.title || snapshot.title,
				markdown: suggested.markdown,
				frontmatter:
					suggested.frontmatter ?? currentDocument.current.frontmatter,
			});
		}
		const from =
			kind === "replace"
				? snapshot.from
				: snapshot.scope === "selection"
					? snapshot.to
					: snapshot.cursor;
		const to = kind === "replace" ? snapshot.to : from;
		const insert = kind === "insert" ? `\n\n${text}\n\n` : text;
		editor.dispatch({
			changes: { from, to, insert },
			selection: { anchor: from + insert.length },
			scrollIntoView: true,
			userEvent: "input.ai",
		});
		editor.focus();
		setStatus("applied");
		setResult("");
		setSnapshot(null);
		setChanged(false);
		setError("");
		onApplied?.();
	}

	async function copyResult() {
		try {
			await navigator.clipboard.writeText(result);
			setCopied(true);
			clearTimeout(copiedTimer.current);
			copiedTimer.current = setTimeout(() => setCopied(false), 1600);
		} catch {
			setError(copy(Key.asEAError));
		}
	}

	const diffLines = useMemo(() => {
		if (!snapshot || !result.trim()) return [];
		const before =
			snapshot.applyMode === "insert"
				? ""
				: snapshot.scope === "selection"
					? snapshot.selection
					: snapshot.source;
		return buildAiLineDiff(before, cleanAiMarkdown(result));
	}, [result, snapshot]);
	const contextMarkdown =
		status === "streaming" || !result.trim() ? result : cleanAiMarkdown(result);
	const canApply = Boolean(
		snapshot && result.trim() && status === "complete" && !changed,
	);
	const canReplace = Boolean(
		canApply &&
			snapshot &&
			(snapshot.scope === "selection" || snapshot.applyMode === "replace"),
	);
	const format = currentDocument.current.format ?? "markdown";
	const resultStyle = {
		"--as-ai-menu-left": `${geometry.left}px`,
		"--as-ai-menu-top": `${geometry.top}px`,
		"--as-ai-menu-width": `${geometry.width}px`,
		"--as-ai-menu-max-height": `${geometry.maxHeight}px`,
	} as CSSProperties;

	if (!launch) return null;

	return (
		<section
			ref={root}
			className="as-ai-menu"
			data-side={geometry.side}
			data-state={status}
			data-testid="as-editor-ai"
			style={resultStyle}
			aria-label={copy(Key.asEATitle)}
		>
			<header className="as-ai-menu-header">
				<span className="as-ai-mark" aria-hidden="true">
					<Icon name="ai" size={17} />
				</span>
				{view === "commands" ? (
					<>
						{status === "idle" ? (
							<input
								ref={inputRef}
								className="as-ai-input"
								value={input}
								onChange={(event) => setInput(event.target.value)}
								onKeyDown={(event) => {
									if (event.nativeEvent.isComposing) return;
									if (event.key === "ArrowDown") {
										event.preventDefault();
										setActiveIndex((value) =>
											optionCount ? (value + 1) % optionCount : 0,
										);
									} else if (event.key === "ArrowUp") {
										event.preventDefault();
										setActiveIndex((value) =>
											optionCount ? (value - 1 + optionCount) % optionCount : 0,
										);
									} else if (event.key === "Enter") {
										event.preventDefault();
										runActiveOption();
									}
								}}
								placeholder={copy(Key.asEAAsk)}
								aria-label={copy(Key.asEAPrompt)}
								data-testid="as-editor-ai-prompt"
								autoComplete="off"
								spellCheck={false}
							/>
						) : (
							<strong className="as-ai-session-title">
								{status === "streaming"
									? copy(Key.asEAThinking)
									: copy(Key.asEATitle)}
							</strong>
						)}
						{status === "streaming" && (
							<span className="as-ai-header-state" role="status">
								<span className="as-ai-spinner" aria-hidden="true" />
								{copy(Key.asEAStreaming)}
							</span>
						)}
						{status === "idle" && <span className="as-ai-kbd">Esc</span>}
						{connection && (
							<IconButton
								label={copy(Key.asEAConnectSettings)}
								icon={<Icon name="settings" size={15} />}
								onClick={() => setView("connection")}
							/>
						)}
						<IconButton
							label={copy(Key.close)}
							icon={<Icon name="close" size={15} />}
							onClick={onClose}
						/>
					</>
				) : (
					<>
						{connection && (
							<IconButton
								label={copy(Key.asEACloseSettings)}
								icon={<Icon name="arrowLeft" size={15} />}
								onClick={() => setView("commands")}
							/>
						)}
						<strong className="as-ai-connection-title">
							{copy(Key.asAIConnectionTitle)}
						</strong>
						<span className="as-ai-kbd">Esc</span>
						<IconButton
							label={copy(Key.close)}
							icon={<Icon name="close" size={15} />}
							onClick={onClose}
						/>
					</>
				)}
			</header>
			{view === "connection" ? (
				<div className="as-ai-connection-view">
					<p>{copy(Key.asEANoConnection)}</p>
					<AiConnectionPanel
						onSaved={(next) => {
							setConnection(next);
							if (next) setView("commands");
						}}
						onClose={connection ? () => setView("commands") : undefined}
					/>
					<p className="as-ai-security-note">
						<Icon name="info" size={14} />
						{copy(Key.asEAMenuSubtitle)}
					</p>
				</div>
			) : (
				<>
					{status === "idle" && (
						<>
							<div className="as-ai-context-row">
								<span className="as-ai-context-label">
									<Icon name="text" size={14} />
									{copy(Key.asEAContext)}
								</span>
								{selection && (
									<Button
										variant="plain"
										aria-pressed={scope === "selection"}
										data-testid="as-editor-ai-selection"
										onClick={() => setScope("selection")}
									>
										{copy(Key.asEASelected, { count: selection.length })}
									</Button>
								)}
								<Button
									variant="plain"
									aria-pressed={scope === "document"}
									data-testid="as-editor-ai-document"
									onClick={() => setScope("document")}
								>
									{copy(Key.asEADocument)}
								</Button>
								<span className="as-ai-context-spacer" />
							</div>
							{submenu === "tone" ? (
								<div className="as-ai-submenu" role="listbox">
									<header>
										<Button
											variant="plain"
											prefix={<Icon name="arrowLeft" size={14} />}
											onClick={() => setSubmenu(null)}
										>
											{copy(Key.asETbAiTone)}
										</Button>
									</header>
									{toneOptions.map((option) => (
										<button
											type="button"
											role="option"
											key={option.value}
											aria-selected={tone === option.value}
											onClick={() => {
												setTone(option.value);
												void generate({
													command:
														editorAiCommands.find(
															(command) => command.id === "tone",
														) ?? null,
													scope,
													customInstruction: input.trim(),
													language,
													tone: option.value,
												});
											}}
										>
											<span>{copy(option.label)}</span>
											{tone === option.value && <Icon name="check" size={15} />}
										</button>
									))}
								</div>
							) : submenu === "language" ? (
								<div className="as-ai-submenu" role="listbox">
									<header>
										<Button
											variant="plain"
											prefix={<Icon name="arrowLeft" size={14} />}
											onClick={() => setSubmenu(null)}
										>
											{copy(Key.asEATargetLanguage)}
										</Button>
									</header>
									{languageOptions.map((option) => (
										<button
											type="button"
											role="option"
											key={option.value}
											aria-selected={language === option.value}
											onClick={() => {
												setLanguage(option.value);
												void generate({
													command:
														editorAiCommands.find(
															(command) => command.id === "translate",
														) ?? null,
													scope,
													customInstruction: input.trim(),
													language: option.value,
													tone,
												});
											}}
										>
											<span>{option.label}</span>
											{language === option.value && (
												<Icon name="check" size={15} />
											)}
										</button>
									))}
								</div>
							) : (
								<div
									className="as-ai-command-list"
									role="listbox"
									aria-label={copy(Key.asEAAction)}
								>
									{showCustom && (
										<button
											type="button"
											role="option"
											aria-selected={activeIndex === 0}
											className="as-ai-command is-active"
											onMouseMove={() => setActiveIndex(0)}
											onClick={submitCustom}
											data-testid="as-editor-ai-custom"
										>
											<span className="as-ai-command-icon">
												<Icon name="ai" size={16} />
											</span>
											<span>
												<strong>
													{input.length > 64 ? `${input.slice(0, 64)}…` : input}
												</strong>
												<small>{copy(Key.asEAPrompt)}</small>
											</span>
											<kbd>↵</kbd>
										</button>
									)}
									{commands.map((command, index) => {
										const actualIndex = index + (showCustom ? 1 : 0);
										return (
											<div key={command.id}>
												{(index === 0 ||
													commands[index - 1].group !== command.group) && (
													<div className="as-ai-command-group">
														{groupLabel(command.group)}
													</div>
												)}
												<button
													type="button"
													role="option"
													aria-selected={activeIndex === actualIndex}
													className={`as-ai-command ${
														activeIndex === actualIndex ? "is-active" : ""
													}`}
													data-testid={`as-editor-ai-${command.id}`}
													onMouseMove={() => setActiveIndex(actualIndex)}
													onClick={() => chooseCommand(command)}
												>
													<span className="as-ai-command-icon">
														<Icon name={command.icon} size={16} />
													</span>
													<span>
														<strong>{copy(command.label)}</strong>
													</span>
													{(command.id === "tone" ||
														command.id === "translate") && (
														<Icon name="chevronRight" size={14} />
													)}
												</button>
											</div>
										);
									})}
									{!optionCount && (
										<p className="as-ai-empty">{copy(Key.asENoResults)}</p>
									)}
								</div>
							)}
							<footer className="as-ai-command-footer">
								<span>{copy(Key.asEACommandHint)}</span>
								<span className="as-ai-model-note">
									{connection
										? copy(Key.asEAModel, { model: connection.model })
										: copy(Key.asEANoConnection)}
								</span>
							</footer>
						</>
					)}
					{status === "applied" ? (
						<div className="as-ai-applied-panel" role="status">
							<span className="as-ai-applied-icon">
								<Icon name="check" size={18} />
							</span>
							<div>
								<strong>{copy(Key.asEAApplied)}</strong>
								<small>{copy(Key.asEAMenuSubtitle)}</small>
							</div>
							<Button variant="primary" onClick={onClose}>
								{copy(Key.close)}
							</Button>
						</div>
					) : (
						status !== "idle" && (
							<div className="as-ai-result-shell">
								<header className="as-ai-result-heading">
									<div>
										<span className="as-ai-result-kicker">
											{status === "streaming"
												? copy(Key.asEAStreaming)
												: status === "error"
													? copy(Key.asEAError)
													: status === "stopped"
														? copy(Key.asEAStopped)
														: copy(Key.asEASuggestion)}
										</span>
										<strong>
											{snapshot?.instructionLabel || copy(Key.asEAPrompt)}
										</strong>
										<small>
											{snapshot?.scope === "selection"
												? copy(Key.asEASelected, {
														count: snapshot.selection.length,
													})
												: copy(Key.asEAWholeSnapshot)}
										</small>
									</div>
									{status === "streaming" ? (
										<Button
											variant="plain"
											data-testid="as-editor-ai-stop"
											prefix={<Icon name="close" size={14} />}
											onClick={() => {
												abort.current?.abort();
												setStatus("stopped");
											}}
										>
											{copy(Key.asEAStop)}
										</Button>
									) : (
										<IconButton
											label={copy(Key.asEARetry)}
											icon={<Icon name="history" size={16} />}
											data-testid="as-editor-ai-retry"
											onClick={() => {
												if (lastRequest) void generate(lastRequest);
											}}
										/>
									)}
								</header>
								{status === "streaming" && !result && (
									<p className="as-ai-thinking" role="status">
										<span className="as-ai-spinner" aria-hidden="true" />
										{copy(Key.asEAThinking)}
									</p>
								)}
								{result && (
									<>
										<div
											className="as-ai-result-tabs"
											role="tablist"
											aria-label={copy(Key.asEAResult)}
										>
											<button
												type="button"
												role="tab"
												aria-selected={resultView === "preview"}
												onClick={() => setResultView("preview")}
											>
												{copy(Key.asEAPreview)}
											</button>
											<button
												type="button"
												role="tab"
												aria-selected={resultView === "diff"}
												data-testid="as-editor-ai-diff-tab"
												onClick={() => setResultView("diff")}
											>
												{copy(Key.asEADiff)}
												<span>
													+
													{
														diffLines.filter((line) => line.kind === "add")
															.length
													}{" "}
													−{" "}
													{
														diffLines.filter((line) => line.kind === "remove")
															.length
													}
												</span>
											</button>
											<button
												type="button"
												role="tab"
												aria-selected={resultView === "source"}
												onClick={() => setResultView("source")}
											>
												{copy(Key.asEASource)}
											</button>
										</div>
										<div className="as-ai-result-content" role="tabpanel">
											{resultView === "preview" ? (
												<AiMarkdownPreview
													markdown={contextMarkdown}
													format={format}
													documentId={currentDocument.current.id}
												/>
											) : resultView === "diff" ? (
												<DiffView
													lines={diffLines}
													emptyLabel={copy(Key.asEAEmpty)}
												/>
											) : (
												<pre data-testid="as-editor-ai-result">{result}</pre>
											)}
										</div>
										{(status === "stopped" || status === "error") && (
											<p className="as-ai-inline-status">
												{status === "stopped"
													? copy(Key.asEAStopped)
													: error || copy(Key.asEAError)}
											</p>
										)}
										<footer className="as-ai-result-actions">
											<div className="as-ai-result-tools">
												<IconButton
													data-testid="as-editor-ai-copy"
													label={
														copied ? copy(Key.asEACopied) : copy(Key.asEACopy)
													}
													icon={
														<Icon name={copied ? "check" : "copy"} size={16} />
													}
													onClick={copyResult}
													disabled={!result || status === "streaming"}
												/>
												<Button
													variant="plain"
													data-testid="as-editor-ai-discard"
													disabled={status === "streaming"}
													onClick={() => {
														setStatus("idle");
														setResult("");
														setSnapshot(null);
														setError("");
														setChanged(false);
														setSubmenu(null);
													}}
												>
													{copy(Key.asEADiscard)}
												</Button>
											</div>
											<div className="as-ai-apply-actions">
												{snapshot?.applyMode === "insert" ? (
													<>
														{snapshot.scope === "selection" && (
															<Button
																variant="secondary"
																data-testid="as-editor-ai-replace"
																disabled={!canReplace}
																onClick={() => apply("replace")}
															>
																{copy(Key.asEAReplaceSelection)}
															</Button>
														)}
														<Button
															variant="primary"
															data-testid="as-editor-ai-insert"
															disabled={!canApply}
															onClick={() => apply("insert")}
														>
															{copy(Key.asEAInsertBelow)}
														</Button>
													</>
												) : (
													<>
														<Button
															variant="plain"
															data-testid="as-editor-ai-insert"
															disabled={!canApply}
															onClick={() => apply("insert")}
														>
															{copy(Key.asEAInsert)}
														</Button>
														<Button
															variant="primary"
															data-testid="as-editor-ai-replace"
															disabled={!canReplace}
															onClick={() => apply("replace")}
														>
															{copy(
																snapshot?.scope === "selection"
																	? Key.asEAReplaceSelection
																	: Key.asEAReplaceDocument,
															)}
														</Button>
													</>
												)}
											</div>
										</footer>
									</>
								)}
								{(error || changed) && (
									<p
										className="as-ai-error"
										role="alert"
										data-testid="as-editor-ai-error"
									>
										<Icon name="info" size={15} />
										{changed ? copy(Key.asEAChanged) : error}
									</p>
								)}
							</div>
						)
					)}
				</>
			)}
		</section>
	);
}

export default EditorAiMenu;
