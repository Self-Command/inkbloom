import {
	Button,
	Icon,
	IconButton,
	Input,
} from "@components/molecules/affine/ui";
import { lifecycleText } from "@i18n/affine-lifecycle";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import { type ReactElement, useEffect, useRef, useState } from "react";
import { siteConfig } from "@/config/siteConfig";
import {
	type LifecycleHistoryPreview,
	type LifecycleTrashEntry,
	lifecycleCreateContent,
	lifecycleDelete,
	lifecycleFile,
	lifecycleHistoryPreview,
	lifecycleRename,
	lifecycleRestore,
	lifecycleRestoreHistory,
	lifecycleTrash,
	lifecycleWrite,
} from "./content-lifecycle-client";
import { studioContentKinds } from "./content-models";
import {
	studioText as i18n,
	STUDIO_DATE_LOCALE,
	STUDIO_LANGUAGE,
} from "./studio-locale";
import type {
	StudioCommitFile,
	StudioContentKind,
	StudioDocument,
} from "./types";
import "./lifecycle.css";

const l = (
	key: Parameters<typeof lifecycleText>[1],
	values: Record<string, string | number> = {},
) => lifecycleText(STUDIO_LANGUAGE, key, values);

const baseName = (path: string) => path.split("/").at(-1) ?? path;
const directoryName = (path: string) =>
	path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

function slugSuggestion(title: string, kind: StudioContentKind): string {
	const latin = title
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^\p{Letter}\p{Number}]+/gu, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 72);
	return latin || `${kind}-${Date.now().toString(36)}`;
}

function useModal(
	open: boolean,
	reset?: () => void,
): React.RefObject<HTMLDialogElement | null> {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		if (open && !element.open) {
			reset?.();
			element.showModal();
		}
		if (!open && element.open) element.close();
	}, [open, reset]);
	return ref;
}

function DialogHeader({
	title,
	description,
	onClose,
}: {
	title: string;
	description: string;
	onClose: () => void;
}): ReactElement {
	return (
		<header className="as-lifecycle-header">
			<div>
				<h2>{title}</h2>
				<p>{description}</p>
			</div>
			<IconButton
				label={i18n(Key.asClose)}
				icon={<Icon name="close" size={18} />}
				onClick={onClose}
			/>
		</header>
	);
}

export function NewContentDialog({
	open,
	onClose,
	onCreated,
}: {
	open: boolean;
	onClose: () => void;
	onCreated: (created: {
		path: string;
		kind: StudioContentKind;
		slug: string;
		docId: string;
	}) => void;
}): ReactElement {
	const [kind, setKind] = useState<StudioContentKind>("post");
	const [title, setTitle] = useState("");
	const [slug, setSlug] = useState("");
	const [slugTouched, setSlugTouched] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const reset = () => {
		setKind("post");
		setTitle("");
		setSlug("");
		setSlugTouched(false);
		setBusy(false);
		setError("");
	};
	const dialog = useModal(open, reset);
	const submit = async () => {
		setBusy(true);
		setError("");
		try {
			const created = await lifecycleCreateContent({
				kind,
				title: title.trim(),
				slug: slug.trim() || slugSuggestion(title, kind),
			});
			onCreated(created);
		} catch (reason) {
			setError(
				`${l("lifecycleCreateFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<dialog
			ref={dialog}
			className="as-lifecycle-dialog as-new-content-dialog"
			aria-label={l("lifecycleNewContent")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<DialogHeader
				title={l("lifecycleNewContent")}
				description={l("lifecycleNewContentHelp")}
				onClose={onClose}
			/>
			<div className="as-lifecycle-body">
				<div className="as-content-kind-grid">
					{studioContentKinds.map((item) => (
						<button
							type="button"
							key={item.id}
							className="as-content-kind-card"
							data-kind={item.id}
							data-active={kind === item.id}
							onClick={() => {
								setKind(item.id);
								if (!slugTouched) setSlug(slugSuggestion(title, item.id));
							}}
						>
							<span>
								<Icon name={item.icon} size={19} />
							</span>
							<strong>{i18n(item.labelKey)}</strong>
						</button>
					))}
				</div>
				<div className="as-lifecycle-field">
					<span>{l("lifecycleTitle")}</span>
					<Input
						data-testid="lifecycle-content-title"
						value={title}
						onChange={(value) => {
							setTitle(value);
							if (!slugTouched) setSlug(slugSuggestion(value, kind));
						}}
						label={l("lifecycleTitle")}
					/>
				</div>
				<div className="as-lifecycle-field">
					<span>{l("lifecycleSlug")}</span>
					<Input
						data-testid="lifecycle-content-slug"
						value={slug}
						onChange={(value) => {
							setSlugTouched(true);
							setSlug(value);
						}}
						label={l("lifecycleSlug")}
					/>
				</div>
				{error && (
					<p className="as-lifecycle-error" role="alert">
						<Icon name="info" size={15} />
						{error}
					</p>
				)}
			</div>
			<footer className="as-lifecycle-footer">
				<Button variant="plain" onClick={onClose}>
					{i18n(Key.asClose)}
				</Button>
				<Button
					variant="primary"
					disabled={!title.trim() || busy}
					prefix={
						busy ? (
							<span className="as-lifecycle-spinner" />
						) : (
							<Icon name="plus" size={16} />
						)
					}
					onClick={() => void submit()}
					data-testid="lifecycle-create-content"
				>
					{busy ? l("lifecycleCreating") : l("lifecycleCreate")}
				</Button>
			</footer>
		</dialog>
	);
}

export function RenamePathDialog({
	open,
	path,
	fullPath = false,
	onClose,
	onRenamed,
}: {
	open: boolean;
	path: string;
	fullPath?: boolean;
	onClose: () => void;
	onRenamed: (newPath: string) => void;
}): ReactElement {
	const [name, setName] = useState(fullPath ? path : baseName(path));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const reset = () => {
		setName(fullPath ? path : baseName(path));
		setBusy(false);
		setError("");
	};
	const dialog = useModal(open, reset);
	const submit = async () => {
		setBusy(true);
		setError("");
		try {
			const state = await lifecycleFile(path);
			if (!state.sha256) throw new Error(l("lifecycleConflict"));
			const newPath = fullPath
				? name.trim()
				: `${directoryName(path) ? `${directoryName(path)}/` : ""}${name.trim()}`;
			await lifecycleRename({
				path,
				newPath,
				expectedHash: state.sha256,
			});
			onRenamed(newPath);
		} catch (reason) {
			setError(
				`${l("lifecycleRenameFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<dialog
			ref={dialog}
			className="as-lifecycle-dialog"
			aria-label={l("lifecycleRename")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<DialogHeader
				title={l("lifecycleRename")}
				description={l("lifecycleRenameHelp")}
				onClose={onClose}
			/>
			<div className="as-lifecycle-body">
				<div className="as-lifecycle-path">
					<span>{l("lifecycleCurrentPath")}</span>
					<code>{path}</code>
				</div>
				<div className="as-lifecycle-field">
					<span>{l(fullPath ? "lifecycleNewPath" : "lifecycleNewName")}</span>
					<Input
						data-testid="lifecycle-rename-name"
						value={name}
						onChange={setName}
						label={l(fullPath ? "lifecycleNewPath" : "lifecycleNewName")}
					/>
				</div>
				{error && (
					<p className="as-lifecycle-error" role="alert">
						<Icon name="info" size={15} />
						{error}
					</p>
				)}
			</div>
			<footer className="as-lifecycle-footer">
				<Button variant="plain" onClick={onClose}>
					{i18n(Key.asClose)}
				</Button>
				<Button
					variant="primary"
					disabled={
						busy ||
						!name.trim() ||
						name.trim() === (fullPath ? path : baseName(path))
					}
					onClick={() => void submit()}
				>
					{busy ? l("lifecycleRenaming") : l("lifecycleRenameAction")}
				</Button>
			</footer>
		</dialog>
	);
}

export function TrashDialog({
	open,
	onClose,
	onRestored,
}: {
	open: boolean;
	onClose: () => void;
	onRestored: () => void;
}): ReactElement {
	const [entries, setEntries] = useState<LifecycleTrashEntry[]>([]);
	const [state, setState] = useState<"loading" | "ready" | "error">("loading");
	const [restoring, setRestoring] = useState("");
	const [error, setError] = useState("");
	const load = async () => {
		setState("loading");
		setError("");
		try {
			const result = await lifecycleTrash();
			setEntries(result.entries);
			setState("ready");
		} catch (reason) {
			setState("error");
			setError(reason instanceof Error ? reason.message : "");
		}
	};
	const dialog = useModal(open, () => {
		void load();
	});
	const restore = async (entry: LifecycleTrashEntry) => {
		setRestoring(entry.id);
		setError("");
		try {
			await lifecycleRestore(entry.id);
			await load();
			onRestored();
		} catch (reason) {
			setError(
				`${l("lifecycleRestoreFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		} finally {
			setRestoring("");
		}
	};
	return (
		<dialog
			ref={dialog}
			className="as-lifecycle-dialog as-trash-dialog"
			aria-label={l("lifecycleTrash")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<DialogHeader
				title={l("lifecycleTrash")}
				description={l("lifecycleTrashHelp")}
				onClose={onClose}
			/>
			<div className="as-lifecycle-body as-trash-list">
				{state === "loading" ? (
					<p className="as-lifecycle-state">{i18n(Key.asGLoading)}</p>
				) : state === "error" ? (
					<div className="as-lifecycle-state">
						<Icon name="info" size={24} />
						<span>{error || l("lifecycleRestoreFailed")}</span>
						<Button variant="secondary" onClick={() => void load()}>
							{l("lifecycleRefresh")}
						</Button>
					</div>
				) : entries.length === 0 ? (
					<div className="as-lifecycle-state">
						<Icon name="trash" size={28} />
						<span>{l("lifecycleTrashEmpty")}</span>
					</div>
				) : (
					entries.map((entry) => (
						<article className="as-trash-row" key={entry.id}>
							<span className="as-trash-row-icon">
								<Icon name="doc" size={18} />
							</span>
							<div>
								<strong>{baseName(entry.path)}</strong>
								<code>{entry.path}</code>
								<small>
									{entry.deletedAt
										? new Intl.DateTimeFormat(STUDIO_DATE_LOCALE, {
												timeZone: siteConfig.timeZone,
												dateStyle: "medium",
												timeStyle: "short",
											}).format(new Date(entry.deletedAt))
										: "—"}
								</small>
							</div>
							<Button
								variant="secondary"
								disabled={restoring === entry.id}
								prefix={<Icon name="history" size={15} />}
								onClick={() => void restore(entry)}
							>
								{l("lifecycleRestore")}
							</Button>
						</article>
					))
				)}
				{error && state === "ready" && (
					<p className="as-lifecycle-error" role="alert">
						<Icon name="info" size={15} />
						{error}
					</p>
				)}
			</div>
		</dialog>
	);
}

export function CreateFileDialog({
	open,
	directory,
	onClose,
	onCreated,
}: {
	open: boolean;
	directory: string;
	onClose: () => void;
	onCreated: (path: string) => void;
}): ReactElement {
	const [name, setName] = useState("");
	const [content, setContent] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const reset = () => {
		setName("");
		setContent("");
		setBusy(false);
		setError("");
	};
	const dialog = useModal(open, reset);
	const submit = async () => {
		setBusy(true);
		setError("");
		try {
			const path = `${directory ? `${directory}/` : ""}${name.trim()}`;
			await lifecycleWrite({ path, content, create: true });
			onCreated(path);
		} catch (reason) {
			setError(
				`${l("lifecycleFileCreateFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<dialog
			ref={dialog}
			className="as-lifecycle-dialog"
			aria-label={l("lifecycleNewFile")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<DialogHeader
				title={l("lifecycleNewFile")}
				description={l("lifecycleNewFileHelp")}
				onClose={onClose}
			/>
			<div className="as-lifecycle-body">
				<div className="as-lifecycle-path">
					<span>{l("lifecycleFilePath")}</span>
					<code>{directory || "/"}/</code>
				</div>
				<div className="as-lifecycle-field">
					<span>{l("lifecycleNewName")}</span>
					<Input
						data-testid="lifecycle-file-name"
						value={name}
						onChange={setName}
						label={l("lifecycleNewName")}
						placeholder="example.md"
					/>
				</div>
				<div className="as-lifecycle-field">
					<span>{l("lifecycleFileContent")}</span>
					<textarea
						data-testid="lifecycle-file-content"
						className="as-lifecycle-textarea"
						value={content}
						onChange={(event) => setContent(event.target.value)}
						aria-label={l("lifecycleFileContent")}
						rows={8}
					/>
				</div>
				{error && (
					<p className="as-lifecycle-error" role="alert">
						<Icon name="info" size={15} />
						{error}
					</p>
				)}
			</div>
			<footer className="as-lifecycle-footer">
				<Button variant="plain" onClick={onClose}>
					{i18n(Key.asClose)}
				</Button>
				<Button
					variant="primary"
					disabled={busy || !name.trim()}
					onClick={() => void submit()}
				>
					{busy ? l("lifecycleCreating") : l("lifecycleCreateFile")}
				</Button>
			</footer>
		</dialog>
	);
}

export function RestoreHistoryDialog({
	open,
	sha,
	file,
	onClose,
	onRestored,
}: {
	open: boolean;
	sha: string;
	file: StudioCommitFile | null;
	onClose: () => void;
	onRestored: () => void;
}): ReactElement {
	const [preview, setPreview] = useState<LifecycleHistoryPreview | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const load = async () => {
		if (!file) return;
		setError("");
		setBusy(true);
		try {
			setPreview(await lifecycleHistoryPreview(sha, file.path));
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "");
		} finally {
			setBusy(false);
		}
	};
	const dialog = useModal(open, () => {
		setPreview(null);
		void load();
	});
	const restore = async () => {
		if (!preview || !file) return;
		setBusy(true);
		setError("");
		try {
			await lifecycleRestoreHistory({
				sha,
				path: file.path,
				expectedHash: preview.currentHash,
			});
			onRestored();
		} catch (reason) {
			setError(
				`${l("lifecycleRestoreVersionFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<dialog
			ref={dialog}
			className="as-lifecycle-dialog as-history-dialog"
			aria-label={l("lifecycleRestoreVersion")}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
		>
			<DialogHeader
				title={l("lifecycleRestoreVersion")}
				description={l("lifecycleRestoreVersionHelp")}
				onClose={onClose}
			/>
			<div className="as-lifecycle-body">
				<div className="as-lifecycle-path">
					<span>{l("lifecycleCurrentPath")}</span>
					<code>{file?.path ?? ""}</code>
				</div>
				<div className="as-history-warning">
					<Icon name="info" size={17} />
					<p>{l("lifecycleRestoreVersionWarning")}</p>
				</div>
				<div className="as-history-diff">
					<strong>{l("lifecyclePreviewDiff")}</strong>
					<pre>{file?.patch || "—"}</pre>
				</div>
				{error && (
					<p className="as-lifecycle-error" role="alert">
						<Icon name="info" size={15} />
						{error}
					</p>
				)}
			</div>
			<footer className="as-lifecycle-footer">
				<Button variant="plain" onClick={onClose}>
					{i18n(Key.asClose)}
				</Button>
				<Button
					variant="primary"
					disabled={!preview || busy}
					onClick={() => void restore()}
				>
					{busy ? l("lifecycleRenaming") : l("lifecycleRestoreVersionConfirm")}
				</Button>
			</footer>
		</dialog>
	);
}

export async function moveDocumentToTrash(
	document: StudioDocument,
): Promise<void> {
	if (!document.sourcePath) throw new Error("文档没有可删除的源文件");
	await lifecycleDelete(document.sourcePath);
}

export function writerLinkForCreated(input: {
	kind: StudioContentKind;
	slug: string;
	docId: string;
}): string {
	return url(
		`/studio/write/?${new URLSearchParams({
			doc: input.docId,
			kind: input.kind,
		})}`,
	);
}
