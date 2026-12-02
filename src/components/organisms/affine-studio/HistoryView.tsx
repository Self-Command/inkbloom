/**
 * Payload CMS admin adaptation, MIT.
 * Donors (payloadcms/payload):
 * - packages/ui/src/views/Versions/index.tsx
 * - packages/ui/src/views/Version/Default/index.tsx
 * - packages/ui/src/views/Version/SelectComparison/index.tsx
 * - packages/ui/src/elements/FieldDiffContainer/index.tsx
 * Git commits and patches are supplied by Inkbloom's real local Git adapter.
 */

import {
	Button,
	Icon,
	IconButton,
	Input,
	Select,
} from "@components/molecules/affine/ui";
import { lifecycleText } from "@i18n/affine-lifecycle";
import Key from "@i18n/i18nKey";
import { type ReactElement, useEffect, useMemo, useState } from "react";
import { RestoreHistoryDialog } from "./LifecycleDialogs";
import {
	commitUrl,
	downloadGitText,
	gitDate,
	gitDateShort,
	repositoryFileUrl,
} from "./repository-links";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import type { StudioCommit, StudioCommitFile, StudioPageProps } from "./types";
import "./cms-file-history.css";

const t = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);
const l = (
	key: Parameters<typeof lifecycleText>[1],
	values: Record<string, string | number> = {},
) => lifecycleText(STUDIO_LANGUAGE, key, values);

type PatchRow = {
	text: string;
	kind: "hunk" | "addition" | "deletion" | "context" | "meta";
	old?: number;
	next?: number;
};

function patchRows(patch: string): PatchRow[] {
	let old = 0;
	let next = 0;
	return patch.split("\n").map((text) => {
		const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
		if (hunk) {
			old = Number(hunk[1]);
			next = Number(hunk[2]);
			return { text, kind: "hunk" };
		}
		if (
			/^(?:diff |index |--- |\+\+\+ |new file |deleted file |similarity |rename |Binary )/.test(
				text,
			) ||
			text.startsWith("\\")
		)
			return { text, kind: "meta" };
		if (text.startsWith("+"))
			return { text: text.slice(1), kind: "addition", next: next++ };
		if (text.startsWith("-"))
			return { text: text.slice(1), kind: "deletion", old: old++ };
		if (text.startsWith(" "))
			return { text: text.slice(1), kind: "context", old: old++, next: next++ };
		return { text, kind: "meta" };
	});
}

function fileStatusLabel(status: string): string {
	const first = status.at(0);
	if (first === "A") return "A";
	if (first === "D") return "D";
	if (first === "R") return "R";
	return "M";
}

const restorablePath = /^(?:src\/content\/|src\/config\/|src\/data\/|public\/)/;

function ChangedFile({
	file,
	collapsed,
	toggle,
	copy,
	onRestore,
}: {
	file: StudioCommitFile;
	collapsed: boolean;
	toggle: () => void;
	copy: (value: string) => void;
	onRestore: () => void;
}) {
	const rows = useMemo(() => patchRows(file.patch ?? ""), [file.patch]);
	return (
		<article
			className="pl-diff-panel"
			id={`diff-${encodeURIComponent(file.path)}`}
		>
			<header className="pl-diff-panel__header">
				<button
					type="button"
					className="pl-diff-file-title"
					onClick={toggle}
					aria-expanded={!collapsed}
				>
					<Icon name={collapsed ? "chevronRight" : "chevronDown"} size={16} />
					<span className="pl-status-badge">
						{fileStatusLabel(file.status)}
					</span>
					<span>{file.path}</span>
				</button>
				<div className="pl-diff-panel__stats">
					<span className="pl-additions">+{file.additions}</span>
					<span className="pl-deletions">−{file.deletions}</span>
					<IconButton
						label={t(Key.asGCopyPath)}
						icon={<Icon name="copy" size={14} />}
						onClick={() => copy(file.path)}
					/>
					<Button
						variant="plain"
						onClick={() =>
							downloadGitText(
								file.patch,
								`${file.path.split("/").at(-1)}.patch`,
								true,
							)
						}
					>
						{t(Key.asGRawDiff)}
					</Button>
					<Button variant="plain" href={repositoryFileUrl(file.path)}>
						{t(Key.asGViewFile)}
					</Button>
					{!file.binary && restorablePath.test(file.path) && (
						<Button
							variant="secondary"
							prefix={<Icon name="history" size={15} />}
							onClick={onRestore}
						>
							{l("lifecycleRestoreVersion")}
						</Button>
					)}
				</div>
			</header>
			{!collapsed &&
				(file.patch ? (
					<>
						<div className="pl-unified-diff">
							<table aria-label={t(Key.asGDiffFor, { path: file.path })}>
								<tbody>
									{rows.map((row, index) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: Diff rows are an immutable ordinal snapshot from one patch.
										<tr key={index} className={`pl-diff-${row.kind}`}>
											<td className="pl-diff-number" aria-hidden="true">
												{row.old ?? ""}
											</td>
											<td className="pl-diff-number" aria-hidden="true">
												{row.next ?? ""}
											</td>
											<td className="pl-diff-sign" aria-hidden="true">
												{row.kind === "addition"
													? "+"
													: row.kind === "deletion"
														? "−"
														: ""}
											</td>
											<td className="pl-diff-content">
												<code>{row.text || " "}</code>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						{file.truncated && (
							<p className="pl-diff-note">{t(Key.asGPatchTruncated)}</p>
						)}
					</>
				) : (
					<div className="pl-viewer-state">
						<Icon name="history" size={24} />
						<strong>{t(Key.asGNoPatch)}</strong>
					</div>
				))}
		</article>
	);
}

export function HistoryView({
	commits = [],
	repo,
}: StudioPageProps): ReactElement {
	const [sha, setSha] = useState("");
	const [path, setPath] = useState("");
	const [query, setQuery] = useState("");
	const [author, setAuthor] = useState("all");
	const [fileQuery, setFileQuery] = useState("");
	const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
	const [feedback, setFeedback] = useState("");
	const [restoreTarget, setRestoreTarget] = useState<StudioCommitFile | null>(
		null,
	);
	const [hydrated, setHydrated] = useState(false);

	useEffect(() => {
		setHydrated(true);
	}, []);

	useEffect(() => {
		const sync = () => {
			const search = new URLSearchParams(location.search);
			setSha(search.get("commit") ?? "");
			setPath(search.get("path") ?? "");
			setCollapsed(new Set());
			setFeedback("");
			setAuthor("all");
		};
		sync();
		window.addEventListener("popstate", sync);
		return () => window.removeEventListener("popstate", sync);
	}, []);

	const choose = (next: string) => {
		setSha(next);
		setCollapsed(new Set());
		setFileQuery("");
		setFeedback("");
		history.pushState(null, "", commitUrl(next, path));
	};

	const selected = commits.find(
		(commit) => commit.sha === sha || commit.shortSha === sha,
	);
	const authors = useMemo(
		() =>
			[...new Set(commits.map((commit) => commit.author))]
				.filter(Boolean)
				.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
		[commits],
	);
	const filtered = useMemo(
		() =>
			commits.filter(
				(commit) =>
					(author === "all" || commit.author === author) &&
					(!path ||
						commit.files.some(
							(file) => file.path === path || file.path.startsWith(`${path}/`),
						)) &&
					`${commit.message} ${commit.author} ${commit.sha}`
						.toLowerCase()
						.includes(query.toLowerCase()),
			),
		[author, commits, path, query],
	);
	const changedFiles =
		selected?.files.filter((file) =>
			file.path.toLowerCase().includes(fileQuery.toLowerCase()),
		) ?? [];
	const additions =
		selected?.files.reduce((count, file) => count + file.additions, 0) ?? 0;
	const deletions =
		selected?.files.reduce((count, file) => count + file.deletions, 0) ?? 0;

	const copy = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setFeedback(t(Key.asGCopied));
		} catch {
			setFeedback(t(Key.asGCopyError));
		}
	};

	if (selected) {
		return (
			<>
				<section className="pl-history pl-version-detail">
					<header className="pl-page-header">
						<div className="pl-page-heading">
							<span className="pl-page-heading__icon">
								<Icon name="history" size={21} />
							</span>
							<div>
								<div className="pl-page-heading__title">
									<h1>{selected.message.split("\n")[0]}</h1>
									<span className="pl-badge">{selected.shortSha}</span>
								</div>
								<p>
									{selected.author} · {gitDate(selected.date)} ·{" "}
									{repo?.branch ?? t(Key.asGWorkingTree)}
								</p>
							</div>
						</div>
						<div className="pl-page-actions">
							<Button
								variant="plain"
								prefix={<Icon name="arrowLeft" size={16} />}
								onClick={() => choose("")}
							>
								{t(Key.asGAllCommits)}
							</Button>
							<Button
								variant="secondary"
								prefix={<Icon name="folder" size={16} />}
								href={repositoryFileUrl("")}
							>
								{t(Key.asGBrowseFiles)}
							</Button>
						</div>
					</header>

					<section
						className="pl-version-compare"
						aria-label={t(Key.asGCompareVersion)}
					>
						<div className="pl-compare-side">
							<span>{t(Key.asGBeforeVersion)}</span>
							<strong>{selected.parent?.slice(0, 7) ?? "—"}</strong>
							<code>{selected.parent ?? "root"}</code>
						</div>
						<div className="pl-compare-connector" aria-hidden="true">
							<Icon name="arrowRight" size={18} />
						</div>
						<div className="pl-compare-side">
							<span>{t(Key.asGAfterVersion)}</span>
							<strong>{selected.shortSha}</strong>
							<code>{selected.sha}</code>
						</div>
						<div className="pl-compare-stats">
							<span>
								{t(Key.asGFilesChanged, { count: selected.files.length })}
							</span>
							<span className="pl-additions">
								{t(Key.asGAdditions, { count: additions })}
							</span>
							<span className="pl-deletions">
								{t(Key.asGDeletions, { count: deletions })}
							</span>
						</div>
					</section>

					{selected.message.includes("\n") && (
						<p className="pl-commit-description">
							{selected.message.split("\n").slice(1).join("\n").trim()}
						</p>
					)}

					<div className="pl-version-toolbar">
						<div className="pl-version-files-summary">
							<strong>
								{selected.files.length} {t(Key.asGFiles)}
							</strong>
							<span>
								{selected.files
									.map((file) => file.path)
									.filter((value, index, list) => list.indexOf(value) === index)
									.length === 1
									? selected.files[0]?.path
									: ""}
							</span>
						</div>
						<div className="pl-version-toolbar__actions">
							<div className="pl-search">
								<Icon name="search" size={16} />
								<Input
									value={fileQuery}
									label={t(Key.asGFilterFiles)}
									placeholder={t(Key.asGFilterFiles)}
									onChange={setFileQuery}
								/>
							</div>
							<IconButton
								label={t(Key.asGCopySha)}
								icon={<Icon name="copy" size={16} />}
								onClick={() => copy(selected.sha)}
							/>
							<Button
								variant="secondary"
								prefix={<Icon name="download" size={16} />}
								onClick={() =>
									downloadGitText(
										selected.files.map((file) => file.patch).join("\n"),
										`${selected.shortSha}.patch`,
									)
								}
							>
								{t(Key.asGDownloadPatch)}
							</Button>
						</div>
					</div>

					<div className="pl-diff-list">
						{changedFiles.map((file) => (
							<ChangedFile
								key={file.path}
								file={file}
								collapsed={collapsed.has(file.path)}
								toggle={() =>
									setCollapsed((previous) => {
										const next = new Set(previous);
										if (next.has(file.path)) next.delete(file.path);
										else next.add(file.path);
										return next;
									})
								}
								copy={copy}
								onRestore={() => setRestoreTarget(file)}
							/>
						))}
						{changedFiles.length === 0 && (
							<div className="pl-empty">
								<Icon name="search" size={30} />
								<h2>{t(Key.asGNoFiles)}</h2>
							</div>
						)}
					</div>
					<footer className="pl-page-footer">
						<span>{l("lifecycleLocalWritable")}</span>
						<span aria-live="polite">{feedback}</span>
					</footer>
				</section>
				<RestoreHistoryDialog
					open={Boolean(restoreTarget)}
					sha={selected.sha}
					file={restoreTarget}
					onClose={() => setRestoreTarget(null)}
					onRestored={() => {
						setRestoreTarget(null);
						setFeedback(l("lifecycleRestoreVersionDone"));
						setTimeout(() => window.location.reload(), 700);
					}}
				/>
			</>
		);
	}

	return (
		<section
			className="pl-history"
			aria-label={t(Key.asGHistory)}
			data-history-ready={hydrated ? "true" : undefined}
		>
			<header className="pl-page-header">
				<div className="pl-page-heading">
					<span className="pl-page-heading__icon">
						<Icon name="history" size={21} />
					</span>
					<div>
						<div className="pl-page-heading__title">
							<h1>{t(Key.asGHistory)}</h1>
							<span className="pl-badge">{l("lifecycleLocalWritable")}</span>
						</div>
						<p>
							{repo?.owner ? `${repo.owner} / ` : ""}
							{repo?.name ?? "Inkbloom"} ·{" "}
							{t(Key.asGRecentCommits, { count: commits.length })}
						</p>
					</div>
				</div>
				<div className="pl-page-actions">
					<span className="pl-branch">
						<Icon name="git" size={15} />
						{repo?.branch ?? t(Key.asGWorkingTree)}
					</span>
					<Button
						variant="secondary"
						prefix={<Icon name="folder" size={16} />}
						href={repositoryFileUrl("")}
					>
						{t(Key.asGBrowseFiles)}
					</Button>
				</div>
			</header>
			<div className="pl-list-header">
				<div className="pl-list-header__title">
					<Icon name="history" size={19} />
					<strong>{t(Key.asGCommits)}</strong>
					<span className="pl-count">{filtered.length}</span>
					{path && (
						<Button
							variant="secondary"
							className="pl-filter-chip"
							onClick={() => {
								setPath("");
								history.pushState(null, "", commitUrl());
							}}
						>
							{path} ×
						</Button>
					)}
				</div>
				<div className="pl-list-header__actions">
					<div className="pl-search">
						<Icon name="search" size={16} />
						<Input
							value={query}
							label={t(Key.asGFindCommit)}
							placeholder={t(Key.asGFindCommit)}
							onChange={setQuery}
						/>
					</div>
					<Select
						label={t(Key.asGFilterAuthor)}
						value={author}
						onChange={setAuthor}
						options={[
							{ value: "all", label: t(Key.asGAllAuthors) },
							...authors.map((name) => ({ value: name, label: name })),
						]}
					/>
				</div>
			</div>
			<div className="pl-version-list">
				<table className="pl-table pl-version-table">
					<thead>
						<tr>
							<th>{t(Key.asGCommits)}</th>
							<th>{t(Key.asGAuthor)}</th>
							<th>{t(Key.asGUpdated)}</th>
							<th>{t(Key.asGChanges)}</th>
						</tr>
					</thead>
					<tbody>
						{filtered.map((commit: StudioCommit) => {
							return (
								<tr key={commit.sha}>
									<td>
										<button
											type="button"
											className="pl-version-link"
											onClick={() => choose(commit.sha)}
										>
											<span className="pl-version-mark">
												<Icon name="git" size={15} />
											</span>
											<span>
												<strong>{commit.message.split("\n")[0]}</strong>
												<code>{commit.shortSha}</code>
												<time
													className="pl-version-mobile-meta"
													dateTime={commit.date}
												>
													{gitDateShort(commit.date)}
												</time>
											</span>
										</button>
									</td>
									<td>
										<span className="pl-author-cell">
											<span className="pl-avatar" aria-hidden="true">
												{commit.author.slice(0, 1)}
											</span>
											{commit.author}
										</span>
									</td>
									<td>
										<time className="pl-muted" dateTime={commit.date}>
											<span className="pl-date-full">
												{gitDate(commit.date)}
											</span>
											<span className="pl-date-compact">
												{gitDateShort(commit.date)}
											</span>
										</time>
									</td>
									<td>
										<button
											type="button"
											className="pl-changes-cell"
											onClick={() => choose(commit.sha)}
										>
											{commit.files.length} {t(Key.asGFiles)}
											<span className="pl-additions">
												+{commit.files.reduce((n, f) => n + f.additions, 0)}
											</span>
											<span className="pl-deletions">
												−{commit.files.reduce((n, f) => n + f.deletions, 0)}
											</span>
											<Icon name="arrowRight" size={15} />
										</button>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
				{filtered.length === 0 && (
					<div className="pl-empty">
						<Icon name="history" size={32} />
						<h2>{t(Key.asGNoCommits)}</h2>
						<p>{t(Key.asGNoCommitsHelp)}</p>
					</div>
				)}
			</div>
			<footer className="pl-page-footer">
				<span>{l("lifecycleLocalWritable")}</span>
				<span>{t(Key.asGRecentCommits, { count: commits.length })}</span>
			</footer>
		</section>
	);
}

export default HistoryView;
