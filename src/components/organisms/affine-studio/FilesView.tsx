/**
 * Payload CMS admin adaptation, MIT.
 * Donors (payloadcms/payload):
 * - packages/ui/src/views/List/index.tsx
 * - packages/ui/src/elements/ListHeader/index.tsx
 * - packages/ui/src/elements/Table/index.tsx
 * - packages/ui/src/elements/FileManager/{index,FileToolbar,FilePreview}
 * The repository data source is Inkbloom's read-only local Git adapter. No
 * upload, replace, delete or database semantics are implied by the donor UI.
 */

import {
	Button,
	Icon,
	IconButton,
	Input,
} from "@components/molecules/affine/ui";
import { lifecycleText } from "@i18n/affine-lifecycle";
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
import { lifecycleDelete } from "./content-lifecycle-client";
import {
	CreateFileDialog,
	RenamePathDialog,
	TrashDialog,
} from "./LifecycleDialogs";
import {
	commitUrl,
	formatBytes,
	gitDate,
	gitDateShort,
	repositoryFileUrl,
	repositoryReadUrl,
	writerUrlForRepositoryPath,
} from "./repository-links";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import type { StudioFile, StudioPageProps } from "./types";
import "./cms-file-history.css";

type FileFilter = "all" | StudioFile["kind"];
type ViewMode = "list" | "grid";
type PreviewMode = "preview" | "source";
type ReadState = "idle" | "loading" | "ready" | "error";

type LoadedFile = {
	path: string;
	content: string;
	binary: boolean;
	size: number;
};

type FolderNode = {
	name: string;
	path: string;
	count: number;
	children: FolderNode[];
};

const t = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);
const l = (
	key: Parameters<typeof lifecycleText>[1],
	values: Record<string, string | number> = {},
) => lifecycleText(STUDIO_LANGUAGE, key, values);

const basename = (path: string) => path.split("/").at(-1) ?? path;
const dirname = (path: string) =>
	path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

function fileIcon(file: StudioFile): string {
	if (file.kind === "image") return "image";
	if (file.kind === "config") return "settings";
	if (file.kind === "code") return "code";
	return "doc";
}

function buildFolderTree(files: StudioFile[]): FolderNode[] {
	const byPath = new Map<string, FolderNode>();
	const roots: FolderNode[] = [];
	const ensure = (path: string): FolderNode => {
		const existing = byPath.get(path);
		if (existing) return existing;
		const node: FolderNode = {
			name: path.split("/").at(-1) ?? path,
			path,
			count: 0,
			children: [],
		};
		byPath.set(path, node);
		const parentPath = dirname(path);
		if (!parentPath) roots.push(node);
		else ensure(parentPath).children.push(node);
		return node;
	};
	for (const file of files) {
		const parts = dirname(file.path).split("/").filter(Boolean);
		let path = "";
		for (const part of parts) {
			path = path ? `${path}/${part}` : part;
			ensure(path).count += 1;
		}
	}
	const sort = (nodes: FolderNode[]) => {
		nodes.sort((a, b) => a.name.localeCompare(b.name));
		for (const node of nodes) sort(node.children);
	};
	sort(roots);
	return roots;
}

function FolderTree({
	nodes,
	active,
	expanded,
	toggle,
	select,
	level = 0,
}: {
	nodes: FolderNode[];
	active: string;
	expanded: Set<string>;
	toggle: (path: string) => void;
	select: (path: string) => void;
	level?: number;
}) {
	return (
		<ul className="pl-folder-tree__children" data-level={level}>
			{nodes.map((node) => {
				const open = expanded.has(node.path);
				return (
					<li key={node.path}>
						<div
							className={`pl-folder-tree__row ${active === node.path ? "is-active" : ""}`}
						>
							<button
								type="button"
								className="pl-folder-tree__toggle"
								aria-label={node.name}
								aria-expanded={open}
								onClick={() => toggle(node.path)}
							>
								<Icon name="chevronRight" size={14} />
							</button>
							<button
								type="button"
								className="pl-folder-tree__select"
								onClick={() => select(node.path)}
								aria-current={active === node.path ? "page" : undefined}
							>
								<Icon name="folder" size={16} />
								<span>{node.name}</span>
								<small>{node.count}</small>
							</button>
						</div>
						{open && node.children.length > 0 && (
							<FolderTree
								nodes={node.children}
								active={active}
								expanded={expanded}
								toggle={toggle}
								select={select}
								level={level + 1}
							/>
						)}
					</li>
				);
			})}
		</ul>
	);
}

function CodeLines({ content }: { content: string }) {
	const lines = content.split(/\r?\n/);
	const visible = lines.slice(0, 2400);
	return (
		<section
			className="pl-code-view"
			aria-label={i18n(Key.asESource)}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: The bounded source viewport scrolls in both axes and must be keyboard reachable.
			tabIndex={0}
		>
			{visible.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: Source line ordinal is stable for a read-only file snapshot.
				<div className="pl-code-line" key={index}>
					<span className="pl-code-line__number" aria-hidden="true">
						{index + 1}
					</span>
					<code>{line || " "}</code>
				</div>
			))}
			{lines.length > visible.length && (
				<p className="pl-code-truncated">
					{t(Key.asGSourceReadOnly)} · {lines.length - visible.length}
				</p>
			)}
		</section>
	);
}

export function FilesView({
	files = [],
	commits = [],
	repo,
}: StudioPageProps): ReactElement {
	const [folder, setFolder] = useState("");
	const [selectedPath, setSelectedPath] = useState("");
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState<FileFilter>("all");
	const [view, setView] = useState<ViewMode>("list");
	const [previewMode, setPreviewMode] = useState<PreviewMode>("preview");
	const [loaded, setLoaded] = useState<LoadedFile | null>(null);
	const [readState, setReadState] = useState<ReadState>("idle");
	const [previewHTML, setPreviewHTML] = useState("");
	const [previewState, setPreviewState] = useState<
		"idle" | "loading" | "ready" | "error"
	>("idle");
	const [feedback, setFeedback] = useState("");
	const [expanded, setExpanded] = useState<Set<string>>(new Set([""]));
	const [createOpen, setCreateOpen] = useState(false);
	const [renameOpen, setRenameOpen] = useState(false);
	const [trashOpen, setTrashOpen] = useState(false);
	const [actionError, setActionError] = useState("");
	const previewFrame = useRef<HTMLIFrameElement>(null);
	const feedbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);

	const selected = files.find((file) => file.path === selectedPath) ?? null;
	const selectedPathValue = selected?.path ?? "";
	const selectedKind = selected?.kind ?? "";
	const selectedSize = selected?.size ?? 0;
	const tree = useMemo(() => buildFolderTree(files), [files]);
	const filters: { id: FileFilter; label: string; icon: string }[] = [
		{ id: "all", label: t(Key.asGAllFiles), icon: "grid" },
		{ id: "markdown", label: t(Key.asGMarkdownFiles), icon: "doc" },
		{ id: "config", label: t(Key.asGConfigFiles), icon: "settings" },
		{ id: "image", label: t(Key.asGMediaFiles), icon: "image" },
		{ id: "code", label: t(Key.asGCodeFiles), icon: "code" },
	];

	const syncLocation = useCallback(() => {
		const requested = new URLSearchParams(location.search).get("path") ?? "";
		const file = files.find((entry) => entry.path === requested);
		setSelectedPath(file?.path ?? "");
		setFolder(file ? dirname(file.path) : requested);
		setLoaded(null);
		setPreviewHTML("");
		setPreviewState("idle");
		setFeedback("");
		if (file) {
			setPreviewMode(file.kind === "markdown" ? "preview" : "source");
			setExpanded((value) => {
				const next = new Set(value);
				let path = dirname(file.path);
				while (path) {
					next.add(path);
					path = dirname(path);
				}
				return next;
			});
		}
	}, [files]);

	useEffect(() => {
		syncLocation();
		window.addEventListener("popstate", syncLocation);
		return () => window.removeEventListener("popstate", syncLocation);
	}, [syncLocation]);

	const navigate = (path: string) => {
		const file = files.find((entry) => entry.path === path);
		setSelectedPath(file?.path ?? "");
		setFolder(file ? dirname(file.path) : path);
		setLoaded(null);
		setPreviewHTML("");
		setPreviewState("idle");
		setFeedback("");
		if (file) setPreviewMode(file.kind === "markdown" ? "preview" : "source");
		history.pushState(null, "", repositoryFileUrl(path));
	};

	const openFolder = (path: string) => {
		setExpanded((value) => new Set(value).add(path));
		navigate(path);
	};

	const toggleFolder = (path: string) => {
		setExpanded((value) => {
			const next = new Set(value);
			if (next.has(path)) next.delete(path);
			else next.add(path);
			return next;
		});
	};

	useEffect(() => {
		if (!selectedPathValue) {
			setReadState("idle");
			setLoaded(null);
			return;
		}
		const controller = new AbortController();
		setReadState("loading");
		setLoaded(null);
		setPreviewHTML("");
		setPreviewState("idle");
		(async () => {
			try {
				const response = await fetch(repositoryReadUrl(selectedPathValue), {
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as {
					content?: string;
					binary?: boolean;
					size?: number;
				};
				if (typeof data.content !== "string" && !data.binary)
					throw new Error("Invalid repository response");
				if (controller.signal.aborted) return;
				setLoaded({
					path: selectedPathValue,
					content: data.content ?? "",
					binary: Boolean(data.binary),
					size: data.size ?? selectedSize,
				});
				setReadState("ready");
			} catch {
				if (!controller.signal.aborted) setReadState("error");
			}
		})();
		return () => controller.abort();
	}, [selectedPathValue, selectedSize]);

	useEffect(() => {
		if (
			selectedKind !== "markdown" ||
			previewMode !== "preview" ||
			readState !== "ready" ||
			!loaded ||
			loaded.path !== selectedPathValue
		)
			return;
		const controller = new AbortController();
		setPreviewState("loading");
		setPreviewHTML("");
		(async () => {
			try {
				const format = selectedPathValue.endsWith(".mdx")
					? "mdx"
					: /^---\r?\n/.test(loaded.content)
						? "metadata"
						: "markdown";
				const response = await fetch(url("/__studio/preview/"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						markdown: loaded.content,
						documentId: selectedPathValue,
						title: basename(selectedPathValue),
						format,
						presentation: "document",
					}),
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const result = (await response.json()) as { html?: string };
				if (typeof result.html !== "string") throw new Error("Invalid preview");
				if (controller.signal.aborted) return;
				setPreviewHTML(result.html);
				setPreviewState("ready");
			} catch {
				if (!controller.signal.aborted) setPreviewState("error");
			}
		})();
		return () => controller.abort();
	}, [selectedPathValue, selectedKind, previewMode, readState, loaded]);

	const syncPreviewTheme = useCallback(() => {
		const styles = getComputedStyle(document.documentElement);
		const variables: Record<string, string> = {};
		for (const property of styles)
			if (property.startsWith("--"))
				variables[property] = styles.getPropertyValue(property);
		previewFrame.current?.contentWindow?.postMessage(
			{
				type: "inkbloom:studio-theme",
				dark: document.documentElement.classList.contains("dark"),
				variables,
			},
			location.origin,
		);
	}, []);

	useEffect(() => {
		const observer = new MutationObserver(syncPreviewTheme);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "style"],
		});
		return () => observer.disconnect();
	}, [syncPreviewTheme]);

	useEffect(() => () => clearTimeout(feedbackTimer.current), []);

	const filtered = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase();
		return files
			.filter((file) => filter === "all" || file.kind === filter)
			.filter(
				(file) => !needle || file.path.toLocaleLowerCase().includes(needle),
			);
	}, [files, filter, query]);

	const rows = useMemo(() => {
		if (query.trim())
			return filtered.map((file) => ({ file, directory: false as const }));
		const folders = new Set<string>();
		const filesInFolder: StudioFile[] = [];
		for (const file of filtered) {
			const parent = dirname(file.path);
			if (parent === folder) filesInFolder.push(file);
			else if (
				parent.startsWith(folder ? `${folder}/` : "") &&
				parent !== folder
			) {
				const relative = parent.slice(folder ? folder.length + 1 : 0);
				const name = relative.split("/")[0];
				if (name) folders.add(folder ? `${folder}/${name}` : name);
			}
		}
		return [
			...[...folders]
				.sort((a, b) => a.localeCompare(b))
				.map((path) => ({ path, directory: true as const })),
			...filesInFolder
				.sort((a, b) => a.path.localeCompare(b.path))
				.map((file) => ({ file, directory: false as const })),
		];
	}, [filtered, folder, query]);

	const latest =
		selected?.lastCommit ??
		(selected
			? commits.find((commit) =>
					commit.files.some((file) => file.path === selected.path),
				)
			: commits[0]);

	const copy = async (value: string) => {
		try {
			await navigator.clipboard.writeText(value);
			setFeedback(t(Key.asGCopied));
		} catch {
			setFeedback(t(Key.asGCopyError));
		}
		clearTimeout(feedbackTimer.current);
		feedbackTimer.current = setTimeout(() => setFeedback(""), 2400);
	};

	const selectedWriterUrl = selected
		? writerUrlForRepositoryPath(selected.path)
		: null;
	const isImage = selected?.kind === "image";
	const isMarkdown = selected?.kind === "markdown";
	const breadcrumb = folder.split("/").filter(Boolean);
	const deleteSelected = async () => {
		if (!selected) return;
		if (!window.confirm(l("lifecycleDeleteConfirm"))) return;
		try {
			await lifecycleDelete(selected.path);
			setFeedback(l("lifecycleDeleted"));
			setTimeout(() => window.location.reload(), 500);
		} catch (reason) {
			setActionError(
				`${l("lifecycleDeleteFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		}
	};

	return (
		<>
			<section className="pl-files" aria-label={t(Key.asGFiles)}>
				<header className="pl-page-header">
					<div className="pl-page-heading">
						<span className="pl-page-heading__icon">
							<Icon name="folder" size={21} />
						</span>
						<div>
							<div className="pl-page-heading__title">
								<h1>{t(Key.asGFiles)}</h1>
								<span className="pl-badge">{l("lifecycleLocalWritable")}</span>
							</div>
							<p>
								{repo?.owner ? `${repo.owner} / ` : ""}
								{repo?.name ?? "Inkbloom"} ·{" "}
								{t(Key.asGFileCount, { count: files.length })}
							</p>
						</div>
					</div>
					<div className="pl-page-actions">
						<IconButton
							label={l("lifecycleOpenTrash")}
							icon={<Icon name="trash" size={16} />}
							onClick={() => setTrashOpen(true)}
						/>
						<span className="pl-branch">
							<Icon name="git" size={15} />
							{repo?.branch ?? t(Key.asGWorkingTree)}
						</span>
						<Button
							variant="primary"
							prefix={<Icon name="plus" size={16} />}
							onClick={() => setCreateOpen(true)}
						>
							{l("lifecycleNewFile")}
						</Button>
						<Button
							variant="secondary"
							prefix={<Icon name="history" size={16} />}
							href={commitUrl()}
						>
							{t(Key.asGHistory)}
						</Button>
					</div>
				</header>

				<div className="pl-list-header">
					<div className="pl-list-header__title">
						<Icon
							name={breadcrumb.length ? "folderOpen" : "folder"}
							size={19}
						/>
						<nav aria-label={t(Key.asGFileTree)}>
							<button type="button" onClick={() => navigate("")}>
								{repo?.name ?? "Inkbloom"}
							</button>
							{breadcrumb.map((part, index) => {
								const target = breadcrumb.slice(0, index + 1).join("/");
								return (
									<span key={target}>
										<span className="pl-path-separator">/</span>
										<button type="button" onClick={() => navigate(target)}>
											{part}
										</button>
									</span>
								);
							})}
						</nav>
						<span className="pl-count">
							{query.trim() ? filtered.length : rows.length}
						</span>
					</div>
					<div className="pl-list-header__actions">
						<div className="pl-search">
							<Icon name="search" size={16} />
							<Input
								value={query}
								label={t(Key.asGFindFile)}
								placeholder={t(Key.asGFindFile)}
								onChange={setQuery}
							/>
						</div>
						<fieldset className="pl-view-switch" aria-label={t(Key.asCView)}>
							<IconButton
								label={t(Key.asCList)}
								icon={<Icon name="list" size={17} />}
								aria-pressed={view === "list"}
								onClick={() => setView("list")}
							/>
							<IconButton
								label={t(Key.asCGrid)}
								icon={<Icon name="grid" size={17} />}
								aria-pressed={view === "grid"}
								onClick={() => setView("grid")}
							/>
						</fieldset>
					</div>
					<div className="pl-filter-row">
						<fieldset
							className="pl-file-filters"
							aria-label={t(Key.asGFileType)}
						>
							{filters.map((item) => (
								<Button
									key={item.id}
									variant={filter === item.id ? "secondary" : "plain"}
									prefix={<Icon name={item.icon} size={15} />}
									aria-pressed={filter === item.id}
									onClick={() => setFilter(item.id)}
								>
									{item.label}
								</Button>
							))}
						</fieldset>
						{latest && (
							<span className="pl-latest-commit">
								<span className="pl-avatar" aria-hidden="true">
									{latest.author.slice(0, 1)}
								</span>
								<strong>{latest.author}</strong>
								<a href={commitUrl(latest.sha)}>
									{latest.message.split("\n")[0]}
								</a>
								<code>{latest.shortSha}</code>
								<time dateTime={latest.date}>{gitDate(latest.date, true)}</time>
							</span>
						)}
					</div>
				</div>

				<div className={`pl-files-layout ${selected ? "has-selection" : ""}`}>
					<aside className="pl-folder-pane" aria-label={t(Key.asGFileTree)}>
						<div className="pl-pane-heading">
							<strong>{t(Key.asGFileTree)}</strong>
							<span>{files.length}</span>
						</div>
						<button
							type="button"
							className={`pl-folder-root ${folder === "" ? "is-active" : ""}`}
							onClick={() => openFolder("")}
						>
							<Icon name="folder" size={16} />
							<span>{repo?.name ?? "Inkbloom"}</span>
						</button>
						<div className="pl-folder-tree">
							<FolderTree
								nodes={tree}
								active={folder}
								expanded={expanded}
								toggle={toggleFolder}
								select={openFolder}
							/>
						</div>
						<div className="pl-folder-note">
							<Icon name="info" size={14} />
							<span>{t(Key.asGCurrentBranchOnly)}</span>
						</div>
					</aside>

					<section
						className="pl-file-pane"
						aria-label={t(Key.asGFiles)}
						data-view={view}
					>
						{view === "list" ? (
							<div className="pl-table-scroll">
								<table className="pl-table pl-file-table">
									<thead>
										<tr>
											<th>{t(Key.asGName)}</th>
											<th>{t(Key.asGLastCommit)}</th>
											<th>{t(Key.asGUpdated)}</th>
										</tr>
									</thead>
									<tbody>
										{rows.map((row) =>
											row.directory ? (
												<tr key={`folder:${row.path}`}>
													<td colSpan={3}>
														<button
															type="button"
															className="pl-file-link"
															onClick={() => openFolder(row.path)}
														>
															<span className="pl-file-icon is-folder">
																<Icon name="folder" size={17} />
															</span>
															{basename(row.path)}
														</button>
													</td>
												</tr>
											) : (
												<tr
													key={row.file.path}
													className={
														selectedPath === row.file.path ? "is-selected" : ""
													}
												>
													<td>
														<button
															type="button"
															className="pl-file-link"
															onClick={() => navigate(row.file.path)}
														>
															<span className="pl-file-icon">
																<Icon name={fileIcon(row.file)} size={17} />
															</span>
															<span>{basename(row.file.path)}</span>
														</button>
													</td>
													<td>
														{row.file.lastCommit ? (
															<a
																href={commitUrl(row.file.lastCommit.sha)}
																className="pl-table-meta"
															>
																{row.file.lastCommit.message.split("\n")[0]}
															</a>
														) : (
															<span className="pl-muted">—</span>
														)}
													</td>
													<td>
														<time className="pl-muted">
															{row.file.lastCommit ? (
																<>
																	<span className="pl-date-full">
																		{gitDate(row.file.lastCommit.date, true)}
																	</span>
																	<span className="pl-date-compact">
																		{gitDateShort(row.file.lastCommit.date)}
																	</span>
																</>
															) : (
																"—"
															)}
														</time>
													</td>
												</tr>
											),
										)}
									</tbody>
								</table>
								{rows.length === 0 && (
									<div className="pl-empty">
										<Icon name="search" size={30} />
										<h2>{t(Key.asGNoFiles)}</h2>
										<p>{t(Key.asGNoFilesHelp)}</p>
									</div>
								)}
							</div>
						) : (
							<div className="pl-file-grid">
								{rows.map((row) =>
									row.directory ? (
										<button
											key={`folder:${row.path}`}
											type="button"
											className="pl-file-card is-folder"
											onClick={() => openFolder(row.path)}
										>
											<span className="pl-file-card__icon">
												<Icon name="folder" size={23} />
											</span>
											<strong>{basename(row.path)}</strong>
											<small>{row.path}</small>
										</button>
									) : (
										<button
											key={row.file.path}
											type="button"
											className={`pl-file-card ${selectedPath === row.file.path ? "is-selected" : ""}`}
											onClick={() => navigate(row.file.path)}
										>
											<span className="pl-file-card__icon">
												<Icon name={fileIcon(row.file)} size={23} />
											</span>
											<strong>{basename(row.file.path)}</strong>
											<small>{row.file.path}</small>
											<span className="pl-file-card__meta">
												{formatBytes(row.file.size)}
												{row.file.lastCommit
													? ` · ${gitDate(row.file.lastCommit.date, true)}`
													: ""}
											</span>
										</button>
									),
								)}
							</div>
						)}
						<footer className="pl-pane-footer">
							<span>{t(Key.asGFileCount, { count: filtered.length })}</span>
							<span>{t(Key.asGLocalReadOnly)}</span>
						</footer>
					</section>

					<aside
						className="pl-file-inspector"
						aria-label={t(Key.asGFileDetails)}
					>
						{!selected ? (
							<div className="pl-inspector-empty">
								<span className="pl-inspector-empty__icon">
									<Icon name="doc" size={28} />
								</span>
								<h2>{t(Key.asGSelectFile)}</h2>
								<p>{t(Key.asGSelectFileHelp)}</p>
							</div>
						) : (
							<>
								<header className="pl-inspector-toolbar">
									<div className="pl-inspector-file">
										<span className="pl-file-icon">
											<Icon name={fileIcon(selected)} size={19} />
										</span>
										<div>
											<strong title={selected.path}>
												{basename(selected.path)}
											</strong>
											<span>
												{selected.kind} · {formatBytes(selected.size)}
											</span>
										</div>
									</div>
									<div className="pl-inspector-actions">
										{isMarkdown && (
											<fieldset
												className="pl-source-toggle"
												aria-label={t(Key.asLPreview)}
											>
												<button
													type="button"
													aria-pressed={previewMode === "preview"}
													onClick={() => setPreviewMode("preview")}
												>
													{t(Key.asLPreview)}
												</button>
												<button
													type="button"
													aria-pressed={previewMode === "source"}
													onClick={() => setPreviewMode("source")}
												>
													{t(Key.asLSource)}
												</button>
											</fieldset>
										)}
										{selectedWriterUrl && (
											<Button
												variant="secondary"
												prefix={<Icon name="edit" size={15} />}
												href={selectedWriterUrl}
											>
												{t(Key.asGOpenInWriter)}
											</Button>
										)}
										<IconButton
											label={t(Key.asGCopy)}
											icon={<Icon name="copy" size={16} />}
											disabled={!loaded || loaded.binary}
											onClick={() => loaded && copy(loaded.content)}
										/>
										<IconButton
											label={t(Key.asGRaw)}
											icon={<Icon name="external" size={16} />}
											onClick={() =>
												window.open(
													repositoryReadUrl(selected.path, "raw"),
													"_blank",
													"noopener,noreferrer",
												)
											}
										/>
										<IconButton
											label={l("lifecycleRename")}
											icon={<Icon name="edit" size={16} />}
											onClick={() => setRenameOpen(true)}
										/>
										<IconButton
											label={l("lifecycleDelete")}
											icon={<Icon name="trash" size={16} />}
											variant="danger"
											onClick={() => void deleteSelected()}
										/>
										<IconButton
											label={t(Key.asGDownload)}
											icon={<Icon name="download" size={16} />}
											onClick={() =>
												window.open(
													repositoryReadUrl(selected.path, "download"),
													"_blank",
													"noopener,noreferrer",
												)
											}
										/>
										<Button
											variant="plain"
											className="pl-mobile-back"
											prefix={<Icon name="arrowLeft" size={16} />}
											onClick={() => navigate(folder)}
										>
											{t(Key.asGBrowseFiles)}
										</Button>
									</div>
								</header>
								<div className="pl-file-viewer">
									{readState === "loading" ? (
										<div className="pl-viewer-state" role="status">
											<span className="pl-skeleton-line" />
											<span className="pl-skeleton-line" />
											<span className="pl-skeleton-line" />
											{t(Key.asGLoading)}
										</div>
									) : readState === "error" ? (
										<div className="pl-viewer-state">
											<Icon name="info" size={24} />
											<strong>{t(Key.asGReadError)}</strong>
										</div>
									) : loaded?.binary && isImage ? (
										<div className="pl-image-preview">
											<img
												src={repositoryReadUrl(selected.path, "raw")}
												alt={selected.path}
											/>
										</div>
									) : loaded?.binary ? (
										<div className="pl-viewer-state">
											<Icon name="doc" size={28} />
											<strong>{t(Key.asGBinaryFile)}</strong>
										</div>
									) : isMarkdown && previewMode === "preview" ? (
										previewState === "error" ? (
											<div className="pl-viewer-state">
												<Icon name="info" size={24} />
												<strong>{t(Key.asLPreviewError)}</strong>
												<Button
													variant="secondary"
													onClick={() => setPreviewMode("source")}
												>
													{t(Key.asESource)}
												</Button>
											</div>
										) : previewHTML ? (
											<iframe
												ref={previewFrame}
												className="pl-native-preview"
												title={t(Key.asEPreviewTitle)}
												srcDoc={previewHTML}
												sandbox="allow-scripts allow-same-origin"
												onLoad={syncPreviewTheme}
											/>
										) : (
											<div className="pl-viewer-state" role="status">
												{t(Key.asEPreviewLoading)}
											</div>
										)
									) : (
										<CodeLines content={loaded?.content ?? ""} />
									)}
								</div>
								<footer className="pl-inspector-meta">
									<span className="pl-path" title={selected.path}>
										{selected.path}
									</span>
									<span>
										{loaded && !loaded.binary
											? `${t(Key.asGLines, {
													count: loaded.content.split(/\r?\n/).length,
												})} · `
											: ""}
										{formatBytes(selected.size)}
									</span>
									{selected.lastCommit && (
										<a href={commitUrl(selected.lastCommit.sha)}>
											{selected.lastCommit.shortSha} ·{" "}
											{gitDate(selected.lastCommit.date, true)}
										</a>
									)}
									<span aria-live="polite">
										{actionError || feedback || l("lifecycleTrashHelp")}
									</span>
								</footer>
							</>
						)}
					</aside>
				</div>
			</section>
			<CreateFileDialog
				open={createOpen}
				directory={folder}
				onClose={() => setCreateOpen(false)}
				onCreated={(path) => {
					window.location.assign(repositoryFileUrl(path));
				}}
			/>
			<RenamePathDialog
				open={renameOpen}
				path={selected?.path ?? ""}
				fullPath
				onClose={() => setRenameOpen(false)}
				onRenamed={(path) => {
					window.location.assign(repositoryFileUrl(path));
				}}
			/>
			<TrashDialog
				open={trashOpen}
				onClose={() => setTrashOpen(false)}
				onRestored={() => {
					setFeedback(l("lifecycleRestored"));
					setTimeout(() => window.location.reload(), 500);
				}}
			/>
		</>
	);
}

export default FilesView;
