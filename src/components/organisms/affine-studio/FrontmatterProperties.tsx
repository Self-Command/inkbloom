import {
	ArrowDownSmallIcon,
	ArrowUpSmallIcon,
	CheckBoxCheckLinearIcon,
	DateTimeIcon,
	DeleteIcon,
	ImageIcon,
	LinkIcon,
	MoreHorizontalIcon,
	NumberIcon,
	PlusIcon,
	PropertyIcon,
	TagsIcon,
	TextIcon,
} from "@blocksuite/icons/rc";
import { Checkbox } from "@components/molecules/affine/ui";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type FrontmatterPropertyKind,
	type FrontmatterPropertyRow,
	type FrontmatterPropertyType,
	addFrontmatterProperty,
	frontmatterParseError,
	frontmatterPropertyRows,
	frontmatterPropertyTypeOptions,
	formatFrontmatterDate,
	isFrontmatterImage,
	redactFrontmatterValue,
	removeFrontmatterProperty,
	renameFrontmatterProperty,
	reorderFrontmatterProperty,
	setFrontmatterProperty,
	publicFrontmatterSource,
} from "./frontmatter-properties-model";
import { MediaUrlField } from "./MediaUrlField";
import { repositoryReadUrl } from "./repository-links";
import "./config-media-field.css";
import "./frontmatter-properties.css";

export type FrontmatterPropertiesProps = {
	frontmatter?: string;
	readOnly?: boolean;
	onEdit?: () => void;
	onChange?: (nextFrontmatter: string) => void;
	documentPath?: string;
	className?: string;
};

const propertyIcons: Record<FrontmatterPropertyKind, ReactNode> = {
	text: <TextIcon />,
	number: <NumberIcon />,
	boolean: <CheckBoxCheckLinearIcon />,
	date: <DateTimeIcon />,
	list: <TagsIcon />,
	object: <PropertyIcon />,
	link: <LinkIcon />,
	image: <ImageIcon />,
	secret: <PropertyIcon />,
};

const typeIcons: Record<FrontmatterPropertyType, ReactNode> = {
	text: <TextIcon />,
	number: <NumberIcon />,
	boolean: <CheckBoxCheckLinearIcon />,
	date: <DateTimeIcon />,
	list: <TagsIcon />,
	link: <LinkIcon />,
	image: <ImageIcon />,
	object: <PropertyIcon />,
};

const propertyTypeLabels: Record<FrontmatterPropertyKind, string> = {
	text: "文本",
	number: "数字",
	boolean: "复选框",
	date: "日期",
	list: "标签",
	object: "对象",
	link: "链接",
	image: "图片",
	secret: "敏感字段",
};

function safeHref(value: string): string {
	return /^https?:|^mailto:/i.test(value) ? value : url(value);
}

function documentRelativePath(
	value: string,
	documentPath?: string,
): string | null {
	if (!documentPath || /^(?:[a-z]+:|\/|#)/i.test(value)) return null;
	const parts = documentPath.replaceAll("\\", "/").split("/");
	parts.pop();
	for (const segment of value.replaceAll("\\", "/").split("/")) {
		if (!segment || segment === ".") continue;
		if (segment === "..") parts.pop();
		else parts.push(segment);
	}
	return parts.join("/");
}

function propertyAsset(value: string, documentPath?: string): string {
	const repositoryPath = documentRelativePath(value, documentPath);
	return repositoryPath
		? repositoryReadUrl(repositoryPath, "raw")
		: safeHref(value);
}

function MediaPreview({
	source,
	alt,
}: {
	source: string;
	alt: string;
}): ReactElement {
	const [failed, setFailed] = useState(false);
	if (failed) return <span className="as-fp-media-fallback">{source}</span>;
	return (
		<img
			src={source}
			alt={alt}
			loading="lazy"
			onError={() => setFailed(true)}
		/>
	);
}

function ReadOnlyValue({
	row,
	documentPath,
}: {
	row: FrontmatterPropertyRow;
	documentPath?: string;
}): ReactElement {
	const value = row.value;
	if (row.kind === "secret")
		return <span className="as-fp-secret">已隐藏</span>;
	if (row.kind === "list") {
		if (!Array.isArray(value) || value.length === 0)
			return <span className="as-fp-empty">—</span>;
		return (
			<span className="as-fp-chips">
				{value.map((item, index) => (
					<span className="as-fp-chip" key={`${row.key}-${index}`}>
						{row.key === "tags" && "#"}
						{String(item)}
					</span>
				))}
			</span>
		);
	}
	if (row.kind === "image") {
		const source = typeof value === "string" ? value : "";
		if (!source) return <span className="as-fp-empty">—</span>;
		const asset = isFrontmatterImage(source)
			? propertyAsset(source, documentPath)
			: safeHref(source);
		return isFrontmatterImage(source) ? (
			<a className="as-fp-media" href={asset} title={source}>
				<MediaPreview source={asset} alt={row.label} />
				<span>{source}</span>
			</a>
		) : (
			<a className="as-fp-link" href={asset}>
				{source}
			</a>
		);
	}
	if (row.kind === "boolean")
		return (
			<span className={`as-fp-boolean ${value ? "is-true" : "is-false"}`}>
				{value ? "是" : "否"}
			</span>
		);
	if (row.kind === "date" && typeof value === "string")
		return <time dateTime={value}>{formatFrontmatterDate(value)}</time>;
	if (row.kind === "object" && value && typeof value === "object") {
		const serialized = JSON.stringify(redactFrontmatterValue(value));
		return (
			<code className="as-fp-object" title={serialized}>
				{serialized.length > 120 ? `${serialized.slice(0, 117)}…` : serialized}
			</code>
		);
	}
	if (row.kind === "link" && typeof value === "string")
		return (
			<a className="as-fp-link" href={safeHref(value)}>
				{value}
			</a>
		);
	if (value == null || value === "")
		return <span className="as-fp-empty">—</span>;
	return <span className="as-fp-text">{String(value)}</span>;
}

function PropertyValueFrame({
	empty = false,
	readOnly = false,
	className = "",
	children,
}: {
	empty?: boolean;
	readOnly?: boolean;
	className?: string;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={`as-fp-property-value ${className}`.trim()}
			data-empty={empty}
			data-readonly={readOnly}
		>
			{children}
		</div>
	);
}

function TextValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: string) => void;
}): ReactElement {
	const value =
		typeof row.value === "string"
			? row.value
			: row.value == null
				? ""
				: String(row.value);
	const [draft, setDraft] = useState(value);
	const ref = useRef<HTMLTextAreaElement>(null);
	useEffect(() => setDraft(value), [value]);
	useLayoutEffect(() => {
		const textarea = ref.current;
		if (!textarea) return;
		textarea.style.height = "auto";
		textarea.style.height = `${Math.max(30, textarea.scrollHeight)}px`;
	}, [draft]);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = () => {
		const next = draft.trim();
		if (next !== value) onCommit(next);
	};
	return (
		<PropertyValueFrame empty={!draft}>
			<div className="as-fp-text-editor">
				{row.kind === "link" && value && (
					<a
						className="as-fp-link-preview"
						href={safeHref(value)}
						target="_blank"
						rel="noreferrer"
						aria-label="打开链接"
						title={value}
					>
						<LinkIcon />
					</a>
				)}
				<textarea
					ref={ref}
					className="as-fp-property-input as-fp-property-textarea"
					aria-label={row.label}
					value={draft}
					placeholder="为空"
					rows={1}
					spellCheck={false}
					onChange={(event) => setDraft(event.target.value)}
					onBlur={commit}
					onKeyDown={(event) => {
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							commit();
							event.currentTarget.blur();
						}
						if (event.key === "Escape") {
							setDraft(value);
							event.currentTarget.blur();
						}
					}}
				/>
			</div>
		</PropertyValueFrame>
	);
}

function NumberValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: number | null) => void;
}): ReactElement {
	const value =
		typeof row.value === "number"
			? String(row.value)
			: row.value == null
				? ""
				: String(row.value);
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = () => {
		if (draft === value) return;
		if (!draft.trim()) {
			onCommit(null);
			return;
		}
		const parsed = Number(draft);
		if (Number.isFinite(parsed)) onCommit(parsed);
		else setDraft(value);
	};
	return (
		<PropertyValueFrame empty={!draft}>
			<input
				className="as-fp-property-input"
				type="number"
				inputMode="decimal"
				aria-label={row.label}
				value={draft}
				placeholder="为空"
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
				onKeyDown={(event) => {
					if (event.key === "Enter") commit();
					if (event.key === "Escape") {
						setDraft(value);
						event.currentTarget.blur();
					}
				}}
			/>
		</PropertyValueFrame>
	);
}

function BooleanValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: boolean) => void;
}): ReactElement {
	const checked = Boolean(row.value);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<span className={`as-fp-boolean ${checked ? "is-true" : "is-false"}`}>
					{checked ? "是" : "否"}
				</span>
			</PropertyValueFrame>
		);
	return (
		<PropertyValueFrame>
			<Checkbox checked={checked} label={row.label} onChange={onCommit} />
			<span className="as-fp-sr-only">{checked ? "是" : "否"}</span>
		</PropertyValueFrame>
	);
}

function DateValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: string | null) => void;
}): ReactElement {
	const value = typeof row.value === "string" ? row.value : "";
	const datePart = /^\d{4}-\d{2}-\d{2}/.test(value)
		? value.slice(0, 10)
		: "";
	const input = useRef<HTMLInputElement>(null);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = (nextDate: string) => {
		if (!nextDate) {
			onCommit(null);
			return;
		}
		const time = /T\d{2}:\d{2}/.exec(value)?.[0] ?? "";
		onCommit(`${nextDate}${time}`);
	};
	return (
		<PropertyValueFrame empty={!datePart}>
			<div className="as-fp-date-editor">
				<button
					type="button"
					className="as-fp-date-trigger"
					onClick={() => {
						const picker = input.current;
						if (picker?.showPicker) picker.showPicker();
						else picker?.click();
					}}
				>
					<DateTimeIcon />
					{datePart ? formatFrontmatterDate(value) : "为空"}
				</button>
				<input
					ref={input}
					className="as-fp-date-native"
					type="date"
					aria-label={row.label}
					value={datePart}
					onChange={(event) => commit(event.target.value)}
				/>
			</div>
		</PropertyValueFrame>
	);
}

function TagsValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: string[]) => void;
}): ReactElement {
	const values = Array.isArray(row.value)
		? row.value.map((value) => String(value))
		: [];
	const [draft, setDraft] = useState("");
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = (next: string[]) => {
		setDraft("");
		onCommit([...new Set(next.map((value) => value.trim()).filter(Boolean))]);
	};
	const appendDraft = () => {
		const parts = draft.split(/[,，\s]+/u).filter(Boolean);
		if (parts.length) commit([...values, ...parts]);
	};
	return (
		<PropertyValueFrame empty={!values.length}>
			<div className="as-fp-tag-editor">
				{values.map((value, index) => (
					<span
						className="as-fp-chip as-fp-chip--editable"
						key={`${value}-${index}`}
					>
						{row.key === "tags" && "#"}
						{value}
						<button
							type="button"
							className="as-fp-chip-remove"
							aria-label={`移除 ${value}`}
							onClick={() => commit(values.filter((_, item) => item !== index))}
						>
							×
						</button>
					</span>
				))}
				<input
					className="as-fp-property-input as-fp-tag-input"
					aria-label={`添加${row.label}`}
					value={draft}
					placeholder={values.length ? "添加标签" : "为空"}
					onChange={(event) => setDraft(event.target.value)}
					onBlur={appendDraft}
					onKeyDown={(event) => {
						if (event.key === "Enter" || event.key === ",") {
							event.preventDefault();
							appendDraft();
						}
						if (event.key === "Escape") {
							setDraft("");
							event.currentTarget.blur();
						}
					}}
				/>
			</div>
		</PropertyValueFrame>
	);
}

function ImageValueEditor({
	row,
	readOnly,
	onCommit,
	documentPath,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: string) => void;
	documentPath?: string;
}): ReactElement {
	const value = typeof row.value === "string" ? row.value : "";
	const [draft, setDraft] = useState(value);
	const [previewFailed, setPreviewFailed] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	useEffect(() => setDraft(value), [value]);
	useEffect(() => setPreviewFailed(false), [draft]);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = () => {
		const next = draft.trim();
		if (next !== value) onCommit(next);
	};
	return (
		<PropertyValueFrame empty={!draft}>
			<div className="as-fp-image-editor">
				{draft && !previewFailed ? (
					<img
						className="as-fp-property-thumb"
						src={propertyAsset(draft, documentPath)}
						alt={row.label}
						loading="lazy"
						onError={() => setPreviewFailed(true)}
					/>
				) : draft ? (
					<span className="as-fp-media-fallback">{draft}</span>
				) : null}
				<div
					ref={root}
					className="as-fp-media-editor"
					onBlurCapture={(event) => {
						if (!root.current?.contains(event.relatedTarget as Node)) commit();
					}}
				>
					<MediaUrlField
						kind="image"
						label={row.label}
						value={draft}
						onChange={setDraft}
						placeholder="填写图片 URL 或本地路径"
						showPreview={false}
					/>
				</div>
			</div>
		</PropertyValueFrame>
	);
}

function ObjectValueEditor({
	row,
	readOnly,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	onCommit: (value: unknown) => void;
}): ReactElement {
	const [error, setError] = useState("");
	const initial = JSON.stringify(redactFrontmatterValue(row.value), null, 2);
	const [draft, setDraft] = useState(initial);
	useEffect(() => setDraft(initial), [initial]);
	if (row.sensitive)
		return (
			<PropertyValueFrame readOnly>
				<span className="as-fp-secret">包含敏感字段，已隐藏</span>
			</PropertyValueFrame>
		);
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} />
			</PropertyValueFrame>
		);
	const commit = () => {
		try {
			const parsed: unknown = JSON.parse(draft);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
				throw new Error("对象必须是 JSON 对象");
			setError("");
			onCommit(parsed);
		} catch {
			setError("JSON 格式有误");
		}
	};
	return (
		<PropertyValueFrame>
			<textarea
				className="as-fp-property-input as-fp-property-object"
				aria-label={row.label}
				value={draft}
				spellCheck={false}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
			/>
			{error && <span className="as-fp-inline-error">{error}</span>}
		</PropertyValueFrame>
	);
}

function PropertyValueEditor({
	row,
	readOnly,
	documentPath,
	onCommit,
}: {
	row: FrontmatterPropertyRow;
	readOnly: boolean;
	documentPath?: string;
	onCommit: (value: unknown) => void;
}): ReactElement {
	if (readOnly)
		return (
			<PropertyValueFrame readOnly>
				<ReadOnlyValue row={row} documentPath={documentPath} />
			</PropertyValueFrame>
		);
	if (row.kind === "secret")
		return (
			<PropertyValueFrame readOnly>
				<span className="as-fp-secret">已隐藏</span>
			</PropertyValueFrame>
		);
	if (row.kind === "text" || row.kind === "link")
		return (
			<TextValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
		);
	if (row.kind === "number")
		return (
			<NumberValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
		);
	if (row.kind === "boolean")
		return (
			<BooleanValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
		);
	if (row.kind === "date")
		return (
			<DateValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
		);
	if (row.kind === "list")
		return (
			<TagsValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
		);
	if (row.kind === "image")
		return (
			<ImageValueEditor
				row={row}
				readOnly={readOnly}
				onCommit={onCommit}
				documentPath={documentPath}
			/>
		);
	return (
		<ObjectValueEditor row={row} readOnly={readOnly} onCommit={onCommit} />
	);
}

function PropertyMenu({
	row,
	editable,
	previousKey,
	nextKey,
	onRename,
	onDelete,
	onMove,
	onClose,
}: {
	row: FrontmatterPropertyRow;
	editable: boolean;
	previousKey?: string;
	nextKey?: string;
	onRename: (key: string) => void;
	onDelete: () => void;
	onMove: (target: string, edge: "before" | "after") => void;
	onClose: () => void;
}): ReactElement {
	const [name, setName] = useState(row.key);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [error, setError] = useState("");
	const menu = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.focus(), []);
	const commitName = () => {
		const next = name.trim();
		if (!next || next === row.key) {
			onClose();
			return;
		}
		try {
			setError("");
			onRename(next);
			onClose();
		} catch (renameError) {
			setError(
				renameError instanceof Error ? renameError.message : "属性名无效",
			);
		}
	};
	return (
		<div
			ref={menu}
			className="as-fp-property-menu"
			role="menu"
			onMouseDown={(event) => event.stopPropagation()}
		>
			<label className="as-fp-menu-label">
				属性名
				<input
					ref={input}
					className="as-fp-property-input as-fp-key-input"
					value={name}
					disabled={!editable}
					onChange={(event) => setName(event.target.value)}
					onBlur={(event) => {
						if (!menu.current?.contains(event.relatedTarget as Node)) commitName();
					}}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							commitName();
						}
						if (event.key === "Escape") onClose();
					}}
				/>
			</label>
			{error && <span className="as-fp-inline-error">{error}</span>}
			<div className="as-fp-property-type">
				<span>属性类型</span>
				<span className="as-fp-property-type-value">
					{propertyIcons[row.kind]}
					{propertyTypeLabels[row.kind]}
				</span>
			</div>
			<div className="as-fp-menu-separator" />
			<button
				type="button"
				className="as-fp-menu-item"
				disabled={!editable || !previousKey}
				onClick={() => previousKey && onMove(previousKey, "before")}
			>
				<ArrowUpSmallIcon />
				上移
			</button>
			<button
				type="button"
				className="as-fp-menu-item"
				disabled={!editable || !nextKey}
				onClick={() => nextKey && onMove(nextKey, "after")}
			>
				<ArrowDownSmallIcon />
				下移
			</button>
			<div className="as-fp-menu-separator" />
			{confirmDelete ? (
				<div className="as-fp-delete-confirm">
					<span>确认删除“{row.label}”？</span>
					<div>
						<button
							type="button"
							className="as-fp-menu-item as-fp-menu-item--danger"
							onClick={onDelete}
						>
							确认删除
						</button>
						<button
							type="button"
							className="as-fp-menu-item"
							onClick={() => setConfirmDelete(false)}
						>
							取消
						</button>
					</div>
				</div>
			) : (
				<button
					type="button"
					className="as-fp-menu-item as-fp-menu-item--danger"
					disabled={!editable}
					onClick={() => setConfirmDelete(true)}
				>
					<DeleteIcon />
					删除属性
				</button>
			)}
		</div>
	);
}

function PropertyRow({
	row,
	documentPath,
	editable,
	index,
	total,
	previousKey,
	nextKey,
	dragging,
	dropEdge,
	onCommit,
	onRename,
	onDelete,
	onMove,
	onDragStart,
	onDragEnd,
	onDragOver,
	onDrop,
}: {
	row: FrontmatterPropertyRow;
	documentPath?: string;
	editable: boolean;
	index: number;
	total: number;
	previousKey?: string;
	nextKey?: string;
	dragging: boolean;
	dropEdge: "before" | "after" | null;
	onCommit: (key: string, value: unknown) => void;
	onRename: (key: string, next: string) => void;
	onDelete: (key: string) => void;
	onMove: (key: string, target: string, edge: "before" | "after") => void;
	onDragStart: (key: string) => void;
	onDragEnd: () => void;
	onDragOver: (key: string, edge: "before" | "after") => void;
	onDrop: (key: string, edge: "before" | "after") => void;
}): ReactElement {
	const [menuOpen, setMenuOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!menuOpen) return;
		const close = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setMenuOpen(false);
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [menuOpen]);
	return (
		<div
			ref={root}
			className="as-fp-property-row"
			data-testid="doc-property-row"
			data-property-key={row.key}
			data-property-kind={row.kind}
			data-dragging={dragging}
			data-drop-edge={dropEdge ?? undefined}
			onDragOver={(event) => {
				if (!editable) return;
				event.preventDefault();
				const rect = event.currentTarget.getBoundingClientRect();
				onDragOver(
					row.key,
					event.clientY < rect.top + rect.height / 2 ? "before" : "after",
				);
			}}
			onDrop={(event) => {
				if (!editable) return;
				event.preventDefault();
				onDrop(row.key, dropEdge ?? "after");
			}}
		>
			{editable && (
				<button
					type="button"
					className="as-fp-drag-handle"
					aria-label={`拖动排序 ${row.label}`}
					draggable
					onDragStart={(event) => {
						event.dataTransfer.effectAllowed = "move";
						event.dataTransfer.setData("text/plain", row.key);
						onDragStart(row.key);
					}}
					onDragEnd={onDragEnd}
				>
					<MoreHorizontalIcon />
				</button>
			)}
			<button
				type="button"
				className="as-fp-property-name"
				disabled={!editable || row.kind === "secret"}
				onClick={() => editable && setMenuOpen((open) => !open)}
				aria-label={`属性 ${row.label}`}
				aria-haspopup={editable ? "menu" : undefined}
				aria-expanded={editable ? menuOpen : undefined}
			>
				<span className="as-fp-property-icon">{propertyIcons[row.kind]}</span>
				<span className="as-fp-property-label">{row.label}</span>
				{editable && <MoreHorizontalIcon className="as-fp-property-more" />}
			</button>
			<PropertyValueEditor
				row={row}
				readOnly={!editable}
				documentPath={documentPath}
				onCommit={(value) => onCommit(row.key, value)}
			/>
			{menuOpen && (
				<PropertyMenu
					row={row}
					editable={editable}
					previousKey={previousKey}
					nextKey={nextKey}
					onRename={(next) => onRename(row.key, next)}
					onDelete={() => {
						onDelete(row.key);
						setMenuOpen(false);
					}}
					onMove={(target, edge) => {
						onMove(row.key, target, edge);
						setMenuOpen(false);
					}}
					onClose={() => setMenuOpen(false)}
				/>
			)}
			<span className="as-fp-property-index" aria-hidden="true">
				{index + 1}/{total}
			</span>
		</div>
	);
}

export default function FrontmatterProperties({
	frontmatter,
	readOnly = false,
	onEdit,
	onChange,
	documentPath,
	className = "",
}: FrontmatterPropertiesProps): ReactElement | null {
	const [current, setCurrent] = useState(frontmatter ?? "");
	useEffect(() => setCurrent(frontmatter ?? ""), [frontmatter]);
	const rows = useMemo(() => frontmatterPropertyRows(current), [current]);
	const parseError = useMemo(
		() => frontmatterParseError(current),
		[current],
	);
	const source = useMemo(
		() => publicFrontmatterSource(current),
		[current],
	);
	const [open, setOpen] = useState(true);
	const [showSource, setShowSource] = useState(false);
	const [addOpen, setAddOpen] = useState(false);
	const [dragging, setDragging] = useState<string | null>(null);
	const [dropTarget, setDropTarget] = useState<{
		key: string;
		edge: "before" | "after";
	} | null>(null);
	const [actionError, setActionError] = useState("");
	const editable = !readOnly && Boolean(onChange);
	useEffect(() => {
		if (!addOpen) return;
		const close = (event: PointerEvent) => {
			if (!(event.target as Element).closest(".as-fp-add-menu-wrap"))
				setAddOpen(false);
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [addOpen]);
	if (rows.length === 0 && !parseError) return null;
	const apply = (next: string) => {
		setCurrent(next);
		onChange?.(next);
	};
	const commit = (key: string, value: unknown) => {
		if (!editable || !onChange) return;
		try {
			apply(setFrontmatterProperty(current, key, value));
			setActionError("");
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "属性更新失败");
		}
	};
	const rename = (key: string, next: string) => {
		if (!editable || !onChange) return;
		try {
			apply(renameFrontmatterProperty(current, key, next));
			setActionError("");
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "属性名无效");
		}
	};
	const remove = (key: string) => {
		if (!editable || !onChange) return;
		try {
			apply(removeFrontmatterProperty(current, key));
			setActionError("");
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "删除失败");
		}
	};
	const reorder = (
		key: string,
		target: string,
		edge: "before" | "after",
	) => {
		if (!editable || !onChange) return;
		try {
			apply(reorderFrontmatterProperty(current, key, target, edge));
			setActionError("");
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "排序失败");
		}
	};
	return (
		<section
			className={`as-frontmatter-properties as-fp-affine-table ${className}`.trim()}
			data-testid="as-frontmatter-properties"
			data-editable={editable}
			aria-label="文档属性"
		>
			<header className="as-fp-header">
				<button
					className="as-fp-title"
					type="button"
					aria-expanded={open}
					aria-controls="as-frontmatter-property-list"
					onClick={() => setOpen((value) => !value)}
				>
					<span className="as-fp-chevron" aria-hidden="true">
						{open ? "▾" : "▸"}
					</span>
					<span>文档属性</span>
					<span className="as-fp-count">{rows.length}</span>
				</button>
				<div className="as-fp-actions">
					{editable && (
						<div className="as-fp-add-menu-wrap">
							<button
								className="as-fp-action"
								type="button"
								aria-haspopup="menu"
								aria-expanded={addOpen}
								onClick={() => setAddOpen((value) => !value)}
							>
								<PlusIcon />
								添加属性
							</button>
							{addOpen && (
								<div className="as-fp-add-menu" role="menu">
									{frontmatterPropertyTypeOptions.map((option) => (
										<button
											key={option.type}
											type="button"
											className="as-fp-menu-item"
											role="menuitem"
											onClick={() => {
												if (!onChange) return;
												try {
													const added = addFrontmatterProperty(
														current,
														option.type,
													);
													apply(added.frontmatter);
													setAddOpen(false);
													setActionError("");
												} catch (error) {
													setActionError(
														error instanceof Error ? error.message : "添加失败",
													);
												}
											}}
										>
											{typeIcons[option.type]}
											<span>{option.label}</span>
										</button>
									))}
								</div>
							)}
						</div>
					)}
					{!readOnly && onEdit && (
						<button className="as-fp-action" type="button" onClick={onEdit}>
							编辑属性
						</button>
					)}
					{!parseError && (
						<button
							className="as-fp-action"
							type="button"
							aria-pressed={showSource}
							onClick={() => setShowSource((value) => !value)}
						>
							{showSource ? "收起源码" : "查看源码"}
						</button>
					)}
				</div>
			</header>
			{open && parseError && (
				<div className="as-fp-error" role="alert">
					<strong>属性格式有误</strong>
					<span>请切换到源代码模式修复 YAML。</span>
				</div>
			)}
			{open && !parseError && showSource && (
				<pre className="as-fp-source" aria-label="属性源码">
					{source}
				</pre>
			)}
			{open && !parseError && !showSource && (
				<div
					id="as-frontmatter-property-list"
					className="as-fp-property-list"
					role="list"
				>
					{rows.map((row, index) => (
						<PropertyRow
							key={row.key}
							row={row}
							documentPath={documentPath}
							editable={editable}
							index={index}
							total={rows.length}
							previousKey={rows[index - 1]?.key}
							nextKey={rows[index + 1]?.key}
							dragging={dragging === row.key}
							dropEdge={dropTarget?.key === row.key ? dropTarget.edge : null}
							onCommit={commit}
							onRename={rename}
							onDelete={(key) => {
								remove(key);
								setDropTarget(null);
							}}
							onMove={reorder}
							onDragStart={(key) => setDragging(key)}
							onDragEnd={() => {
								setDragging(null);
								setDropTarget(null);
							}}
							onDragOver={(key, edge) => setDropTarget({ key, edge })}
							onDrop={(key, edge) => {
								if (dragging) reorder(dragging, key, edge);
								setDragging(null);
								setDropTarget(null);
							}}
						/>
					))}
					{actionError && (
						<p className="as-fp-action-error" role="alert">
							{actionError}
						</p>
					)}
				</div>
			)}
		</section>
	);
}
