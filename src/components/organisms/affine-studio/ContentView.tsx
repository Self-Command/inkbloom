/**
 * AFFiNE layout adaptation, pinned upstream 92fa91066c50a46dda955417de9ab2e27569ed9b.
 * Donors: packages/frontend/core/src/desktop/pages/workspace/all-page/{all-page,
 * all-page-header}.tsx; components/explorer/docs-view/{doc-list-item.tsx,
 * doc-list-item.css.ts}; components/explorer/display-menu/view-toggle.css.ts.
 * Keeps the flat explorer rows, document preview, metadata and list/grid controls.
 * Replaces WorkbenchService/LiveData/collection queries with supplied Inkbloom
 * documents and React state. No cloud, permission, collaboration or Git mutation.
 * Upstream frontend MIT notice is retained in the shared AFFiNE vendor notice.
 */

import {
	Button,
	Checkbox,
	Icon,
	IconButton,
	Input,
	Select,
} from "@components/molecules/affine/ui";
import { lifecycleText } from "@i18n/affine-lifecycle";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import { type ReactElement, useEffect, useMemo, useState } from "react";
import { studioContentKinds } from "./content-models";
import {
	moveDocumentToTrash,
	NewContentDialog,
	RenamePathDialog,
	TrashDialog,
	writerLinkForCreated,
} from "./LifecycleDialogs";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import type {
	StudioContentKind,
	StudioDocument,
	StudioPageProps,
} from "./types";
import "./content.css";

const copy = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

const l = (
	key: Parameters<typeof lifecycleText>[1],
	values: Record<string, string | number> = {},
) => lifecycleText(STUDIO_LANGUAGE, key, values);

function excerpt(markdown: string): string {
	return markdown
		.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[#>*_`~|]/g, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 220);
}

function docLink(document: StudioDocument): string {
	return url(
		`/studio/write/?${new URLSearchParams({
			doc: document.id,
			kind: document.kind ?? "post",
		})}`,
	);
}

function formatDate(value: string): string {
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return value || "—";
	return date.toISOString().slice(0, 10);
}

export function ContentView({ documents = [] }: StudioPageProps): ReactElement {
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState("");
	const [kind, setKind] = useState<StudioContentKind | "all">("all");
	const [status, setStatus] = useState("all");
	const [sort, setSort] = useState("updated");
	const [view, setView] = useState<"list" | "grid">("list");
	const [selected, setSelected] = useState<string[]>([]);
	const [page, setPage] = useState(1);
	const [newOpen, setNewOpen] = useState(false);
	const [renameOpen, setRenameOpen] = useState(false);
	const [trashOpen, setTrashOpen] = useState(false);
	const [feedback, setFeedback] = useState("");
	useEffect(() => {
		const search = new URLSearchParams(window.location.search);
		setCategory(search.get("category") ?? "");
		const requested = search.get("kind");
		if (studioContentKinds.some((candidate) => candidate.id === requested))
			setKind(requested as StudioContentKind);
	}, []);
	const collectionDocuments = useMemo(
		() =>
			documents.filter(
				(document) =>
					(kind === "all" || (document.kind ?? "post") === kind) &&
					(!category || document.category === category),
			),
		[documents, category, kind],
	);
	const pageSize = view === "grid" ? 9 : 10;
	const filtered = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase();
		return collectionDocuments
			.filter(
				(document) =>
					(status === "all" || document.status === status) &&
					`${document.title} ${document.slug} ${document.category ?? ""} ${document.tags.join(" ")}`
						.toLocaleLowerCase()
						.includes(needle),
			)
			.toSorted((a, b) =>
				sort === "title"
					? a.title.localeCompare(b.title)
					: sort === "oldest"
						? a.updatedAt.localeCompare(b.updatedAt)
						: b.updatedAt.localeCompare(a.updatedAt),
			);
	}, [collectionDocuments, query, status, sort]);
	const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
	const currentPage = Math.min(page, pages);
	const visible = filtered.slice(
		(currentPage - 1) * pageSize,
		currentPage * pageSize,
	);
	const allSelected =
		visible.length > 0 &&
		visible.every((document) => selected.includes(document.id));
	const statuses = [
		{
			value: "all",
			label: i18n(Key.asCAll),
			count: collectionDocuments.length,
		},
		{
			value: "published",
			label: i18n(Key.asCPublished),
			count: collectionDocuments.filter(
				(document) => document.status === "published",
			).length,
		},
		{
			value: "draft",
			label: i18n(Key.asCDrafts),
			count: collectionDocuments.filter(
				(document) => document.status === "draft",
			).length,
		},
	];
	const kindCounts = [
		{
			id: "all" as const,
			label: i18n(Key.asCAll),
			icon: "grid",
			count: documents.filter(
				(document) => !category || document.category === category,
			).length,
		},
		...studioContentKinds.map((definition) => ({
			id: definition.id,
			label: i18n(definition.labelKey),
			icon: definition.icon,
			count: documents.filter(
				(document) =>
					(document.kind ?? "post") === definition.id &&
					(!category || document.category === category),
			).length,
		})),
	];
	const toggle = (id: string) =>
		setSelected((previous) =>
			previous.includes(id)
				? previous.filter((value) => value !== id)
				: [...previous, id],
		);
	const togglePage = () =>
		setSelected((previous) =>
			allSelected
				? previous.filter(
						(id) => !visible.some((document) => document.id === id),
					)
				: [
						...new Set([
							...previous,
							...visible.map((document) => document.id),
						]),
					],
		);
	const clearFilters = () => {
		setQuery("");
		setStatus("all");
		setPage(1);
	};
	const chooseKind = (next: StudioContentKind | "all") => {
		setKind(next);
		setPage(1);
		const location = new URL(window.location.href);
		if (next === "all") location.searchParams.delete("kind");
		else location.searchParams.set("kind", next);
		window.history.replaceState(window.history.state, "", location);
	};
	const clearCategory = () => {
		setCategory("");
		setPage(1);
		const location = new URL(window.location.href);
		location.searchParams.delete("category");
		window.history.replaceState(window.history.state, "", location);
	};
	const selectedDocument = documents.find((document) =>
		selected.includes(document.id),
	);
	const singleSelected =
		selected.length === 1
			? documents.find((document) => document.id === selected[0])
			: undefined;

	const deleteSelected = async () => {
		if (!singleSelected?.sourcePath) return;
		if (!window.confirm(l("lifecycleDeleteConfirm"))) return;
		try {
			await moveDocumentToTrash(singleSelected);
			setFeedback(l("lifecycleDeleted"));
			setTimeout(() => window.location.reload(), 500);
		} catch (reason) {
			setFeedback(
				`${l("lifecycleDeleteFailed")}：${
					reason instanceof Error ? reason.message : ""
				}`,
			);
		}
	};

	return (
		<>
			<section
				className="as-explorer as-content-view"
				aria-label={i18n(Key.asCTitle)}
			>
				<div className="as-explorer-heading">
					<div className="as-explorer-title">
						<Icon name="doc" size={20} />
						<h1>{i18n(Key.asCTitle)}</h1>
						<span>{collectionDocuments.length}</span>
					</div>
					<div className="as-explorer-heading-actions">
						<fieldset className="as-view-toggle" aria-label={i18n(Key.asCView)}>
							<IconButton
								label={i18n(Key.asCList)}
								icon={<Icon name="list" size={18} />}
								aria-pressed={view === "list"}
								onClick={() => {
									setView("list");
									setPage(1);
								}}
							/>
							<IconButton
								label={i18n(Key.asCGrid)}
								icon={<Icon name="grid" size={18} />}
								aria-pressed={view === "grid"}
								onClick={() => {
									setView("grid");
									setPage(1);
								}}
							/>
						</fieldset>
						<span className="as-explorer-separator" />
						<IconButton
							label={l("lifecycleOpenTrash")}
							icon={<Icon name="trash" size={17} />}
							onClick={() => setTrashOpen(true)}
						/>
						<Button
							variant="primary"
							prefix={<Icon name="plus" size={18} />}
							onClick={() => setNewOpen(true)}
						>
							{l("lifecycleNewContent")}
						</Button>
					</div>
				</div>
				<div className="as-explorer-filters">
					<div className="as-content-filter-group">
						<fieldset
							className="as-content-kinds"
							aria-label={i18n(Key.asCContentTypes)}
						>
							{kindCounts.map((item) => (
								<Button
									key={item.id}
									data-kind={item.id}
									variant="plain"
									className="as-content-kind"
									aria-pressed={kind === item.id}
									onClick={() => chooseKind(item.id)}
									prefix={<Icon name={item.icon} size={16} />}
								>
									{item.label}
									<span>{item.count}</span>
								</Button>
							))}
						</fieldset>
						<fieldset
							className="as-content-tabs"
							aria-label={i18n(Key.asCStatusFilter)}
						>
							{statuses.map((item) => (
								<Button
									key={item.value}
									variant="plain"
									className="as-content-tab"
									aria-pressed={status === item.value}
									onClick={() => {
										setStatus(item.value);
										setPage(1);
									}}
								>
									{item.label}
									<span>{item.count}</span>
								</Button>
							))}
						</fieldset>
					</div>
					{category && (
						<div className="as-content-category">
							<Icon name="folder" size={15} />
							<span>{category}</span>
							<IconButton
								label={i18n(Key.clear)}
								icon={<Icon name="close" size={14} />}
								onClick={clearCategory}
							/>
						</div>
					)}
					<div className="as-explorer-filter-actions">
						<div className="as-content-search">
							<Input
								value={query}
								label={i18n(Key.asCSearch)}
								placeholder={i18n(Key.asCSearch)}
								onChange={(value) => {
									setQuery(value);
									setPage(1);
								}}
							/>
						</div>
						<Select
							label={i18n(Key.asCSort)}
							value={sort}
							onChange={setSort}
							options={[
								{ value: "updated", label: i18n(Key.asCRecent) },
								{ value: "oldest", label: i18n(Key.asCOldest) },
								{ value: "title", label: i18n(Key.asCTitleSort) },
							]}
						/>
					</div>
				</div>
				{selected.length > 0 ? (
					<div className="as-selection-bar" aria-live="polite">
						<div>
							<Checkbox
								checked={allSelected}
								onChange={togglePage}
								label={i18n(Key.asCSelectPage)}
							/>
							<span>{copy(Key.asCSelected, { count: selected.length })}</span>
						</div>
						<div>
							{selectedDocument && (
								<Button
									variant="secondary"
									prefix={<Icon name="edit" size={16} />}
									href={docLink(selectedDocument)}
								>
									{i18n(Key.asCOpenSelected)}
								</Button>
							)}
							{singleSelected?.sourcePath && (
								<>
									<Button
										variant="secondary"
										prefix={<Icon name="edit" size={16} />}
										onClick={() => setRenameOpen(true)}
									>
										{l("lifecycleRename")}
									</Button>
									<Button
										variant="plain"
										prefix={<Icon name="trash" size={16} />}
										onClick={() => void deleteSelected()}
									>
										{l("lifecycleDelete")}
									</Button>
								</>
							)}
							<Button variant="plain" onClick={() => setSelected([])}>
								{i18n(Key.asCCancelSelection)}
							</Button>
						</div>
					</div>
				) : (
					<div className="as-explorer-group-heading">
						<span>
							{kind === "all"
								? status === "draft"
									? i18n(Key.asCDrafts)
									: status === "published"
										? i18n(Key.asCPublished)
										: i18n(Key.asCAllDocuments)
								: i18n(
										studioContentKinds.find(
											(candidate) => candidate.id === kind,
										)?.labelKey ?? Key.asCAllDocuments,
									)}
							<span className="as-group-count">{filtered.length}</span>
						</span>
						<span className="as-group-source">
							<Icon name="folder" size={14} />
							{i18n(Key.asCRepositoryContent)}
						</span>
					</div>
				)}
				{filtered.length > 0 ? (
					<>
						{view === "list" && (
							<div className="as-doc-column-heading" aria-hidden="true">
								<span>{i18n(Key.asCName)}</span>
								<span>{i18n(Key.asCStatus)}</span>
								<span>{i18n(Key.asCTags)}</span>
								<span>{i18n(Key.asCUpdated)}</span>
								<span />
							</div>
						)}
						<ul className={`as-document-collection as-document-${view}`}>
							{visible.map((document) => (
								<li
									key={document.id}
									className={`as-document-item${selected.includes(document.id) ? " as-document-selected" : ""}`}
									data-doc-id={document.id}
									data-kind={document.kind ?? "post"}
								>
									<div className="as-doc-select">
										<Checkbox
											checked={selected.includes(document.id)}
											onChange={() => toggle(document.id)}
											label={copy(Key.asCSelectDocument, {
												title: document.title,
											})}
										/>
									</div>
									{view === "list" ? (
										<>
											<span className="as-doc-icon">
												<Icon name="doc" size={24} />
											</span>
											<div className="as-doc-brief">
												<a href={docLink(document)} className="as-doc-title">
													{document.title || i18n(Key.asCUntitled)}
												</a>
												<p>{excerpt(document.markdown) || document.slug}</p>
											</div>
											<span className="as-doc-state">
												<span data-status={document.status} />
												{i18n(
													document.status === "draft"
														? Key.asCDraft
														: Key.asCPublished,
												)}
											</span>
											<span className="as-doc-tags">
												<span className="as-doc-kind">
													{kind === "all"
														? i18n(
																studioContentKinds.find(
																	(candidate) =>
																		candidate.id === (document.kind ?? "post"),
																)?.labelKey ?? Key.asCPosts,
															)
														: ""}
												</span>
												{document.tags.length
													? document.tags.slice(0, 2).join(", ")
													: document.category || "—"}
											</span>
											<time
												className="as-doc-date"
												dateTime={document.updatedAt}
											>
												{formatDate(document.updatedAt)}
											</time>
											<IconButton
												className="as-doc-open"
												label={copy(Key.asCOpenDocument, {
													title: document.title,
												})}
												icon={<Icon name="arrowRight" size={18} />}
												onClick={() => {
													window.location.href = docLink(document);
												}}
											/>
										</>
									) : (
										<>
											<div className="as-doc-card-heading">
												<Icon name="doc" size={24} />
												<a href={docLink(document)} className="as-doc-title">
													{document.title || i18n(Key.asCUntitled)}
												</a>
											</div>
											<div className="as-doc-card-preview">
												{excerpt(document.markdown) ||
													i18n(Key.asCEmptyDocument)}
											</div>
											<div className="as-doc-card-footer">
												<span className="as-doc-state">
													<span className="as-doc-kind">
														{i18n(
															studioContentKinds.find(
																(candidate) =>
																	candidate.id === (document.kind ?? "post"),
															)?.labelKey ?? Key.asCPosts,
														)}
													</span>
													<span data-status={document.status} />
													{i18n(
														document.status === "draft"
															? Key.asCDraft
															: Key.asCPublished,
													)}
												</span>
												<time dateTime={document.updatedAt}>
													{formatDate(document.updatedAt)}
												</time>
											</div>
										</>
									)}
								</li>
							))}
						</ul>
						<div className="as-explorer-pagination">
							<span>
								{copy(Key.asCResultCount, {
									from: (currentPage - 1) * pageSize + 1,
									to: Math.min(currentPage * pageSize, filtered.length),
									total: filtered.length,
								})}
							</span>
							<div>
								<IconButton
									label={i18n(Key.asCPrevious)}
									icon={<Icon name="arrowLeft" size={18} />}
									disabled={currentPage === 1}
									onClick={() => setPage(currentPage - 1)}
								/>
								<span>
									{currentPage} / {pages}
								</span>
								<IconButton
									label={i18n(Key.asCNext)}
									icon={<Icon name="chevronRight" size={18} />}
									disabled={currentPage === pages}
									onClick={() => setPage(currentPage + 1)}
								/>
							</div>
						</div>
					</>
				) : (
					<div className="as-explorer-empty">
						<Icon name="search" size={40} />
						<h2>
							{i18n(documents.length ? Key.asCNoResults : Key.asCNoDocuments)}
						</h2>
						<p>
							{i18n(
								documents.length ? Key.asCSearchHint : Key.asCNoDocumentsHint,
							)}
						</p>
						{documents.length ? (
							<Button variant="secondary" onClick={clearFilters}>
								{i18n(Key.asCClearFilters)}
							</Button>
						) : (
							<Button variant="primary" onClick={() => setNewOpen(true)}>
								{l("lifecycleNewContent")}
							</Button>
						)}
					</div>
				)}
				<div className="as-explorer-bottom-note">
					<Icon name="info" size={14} />
					<span>{feedback || l("lifecycleTrashHelp")}</span>
				</div>
			</section>
			<NewContentDialog
				open={newOpen}
				onClose={() => setNewOpen(false)}
				onCreated={(created) => {
					setFeedback(l("lifecycleCreated"));
					window.location.assign(writerLinkForCreated(created));
				}}
			/>
			<RenamePathDialog
				open={renameOpen}
				path={singleSelected?.sourcePath ?? ""}
				onClose={() => setRenameOpen(false)}
				onRenamed={() => {
					setRenameOpen(false);
					setFeedback(l("lifecycleRenamed"));
					setTimeout(() => window.location.reload(), 400);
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
