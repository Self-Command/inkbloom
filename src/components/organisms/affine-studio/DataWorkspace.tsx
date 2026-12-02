/**
 * Full-page structured data authoring surface.
 *
 * Uses the AFFiNE list/detail composition already vendored by Studio. The
 * server owns schema validation and AST writes; this component edits a local
 * draft and submits it with the source hash.
 */

import {
	Button,
	Icon,
	IconButton,
	Input,
	Toggle,
} from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type StudioDataFieldDefinition,
	type StudioDataModuleId,
	studioDataModuleDefinition,
	studioDataModules,
} from "./data-schemas";
import { MediaUrlField } from "./MediaUrlField";
import { studioText as i18n } from "./studio-locale";
import "./data-workspace.css";

interface DataModulePayload {
	id: StudioDataModuleId;
	sourcePath: string;
	hash: string;
	items: Record<string, unknown>[];
	fields: readonly StudioDataFieldDefinition[];
}

type SaveStatus =
	| "loading"
	| "ready"
	| "dirty"
	| "saving"
	| "saved"
	| "conflict"
	| "error";

const copy = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

const moduleMeta: Record<
	StudioDataModuleId,
	{ label: Key; description: Key; icon: string }
> = {
	friends: { label: Key.friends, description: Key.friendsBanner, icon: "star" },
	projects: {
		label: Key.projects,
		description: Key.projectsBanner,
		icon: "folder",
	},
	skills: { label: Key.skills, description: Key.skillsBanner, icon: "check" },
	devices: {
		label: Key.devices,
		description: Key.devicesBanner,
		icon: "monitor",
	},
	games: { label: Key.games, description: Key.gamesBanner, icon: "grid" },
	timeline: {
		label: Key.timeline,
		description: Key.timelineBanner,
		icon: "history",
	},
	compass: {
		label: Key.compass,
		description: Key.compassBanner,
		icon: "filter",
	},
	anime: {
		label: Key.anime,
		description: Key.animeBanner,
		icon: "play",
	},
	music: {
		label: Key.musicPlayerTitle,
		description: Key.musicPlayerTitle,
		icon: "music",
	},
};

const fieldLabels: Record<string, Key> = {
	id: Key.asDFieldId,
	title: Key.asDFieldTitle,
	name: Key.asDFieldName,
	key: Key.asDFieldKey,
	description: Key.asDFieldDescription,
	summary: Key.asDFieldSummary,
	category: Key.asDFieldCategory,
	status: Key.asDFieldStatus,
	level: Key.asDFieldLevel,
	phase: Key.asDFieldPhase,
	brand: Key.asDFieldBrand,
	link: Key.asDFieldLink,
	icon: Key.asDFieldIcon,
	year: Key.asDFieldYear,
	featured: Key.asDFieldFeatured,
	image: Key.asDFieldImage,
	cover: Key.asDFieldCover,
	coverAlt: Key.asDFieldCoverAlt,
	technologies: Key.asDFieldTechnologies,
	tags: Key.asDFieldTags,
	location: Key.asDFieldLocation,
	date: Key.asDFieldDate,
	subtitle: Key.asDFieldSubtitle,
	highlights: Key.asDFieldHighlights,
	mood: Key.asDFieldMood,
	published: Key.asDFieldPublished,
	draft: Key.asDFieldDraft,
	pinned: Key.asDFieldPinned,
	enable: Key.asDFieldEnable,
	specs: Key.asDFieldSpecs,
	specDetails: Key.asDFieldSpecDetails,
	entries: Key.asDFieldEntries,
	blurb: Key.asDFieldBlurb,
	defaultCategory: Key.asDFieldDefaultCategory,
	imgurl: Key.asDFieldImgurl,
	siteurl: Key.asDFieldSiteurl,
	desc: Key.asDFieldDesc,
	developer: Key.asDFieldDeveloper,
	artist: Key.asDFieldArtist,
	platform: Key.asDFieldPlatform,
	rating: Key.asDFieldRating,
	hours: Key.asDFieldHours,
	website: Key.asDFieldWebsite,
	repository: Key.asDFieldRepository,
	label: Key.asDFieldLabel,
	value: Key.asDFieldValue,
	url: Key.asDFieldUrl,
	note: Key.asDFieldNote,
	genres: Key.asDFieldGenres,
	studio: Key.asDFieldStudio,
};

const fieldLabel = (field: StudioDataFieldDefinition | string): string => {
	const key = typeof field === "string" ? field : field.key;
	const label = fieldLabels[key];
	return label ? i18n(label) : key;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

const itemTitle = (
	item: Record<string, unknown>,
	module: DataModulePayload,
): string => {
	const value = item[studioDataModuleDefinition(module.id).titleField];
	return typeof value === "string" && value.trim()
		? value.trim()
		: i18n(Key.asDataUnnamed);
};

const itemSubtitle = (item: Record<string, unknown>): string => {
	for (const key of ["description", "summary", "desc", "specs", "blurb"]) {
		const value = item[key];
		if (typeof value === "string" && value.trim()) return value.trim();
	}
	const category = [item.category, item.phase, item.status]
		.filter((value): value is string => typeof value === "string" && !!value)
		.join(" · ");
	return category;
};

function stringValue(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function stringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === "string")
		: [];
}

function objectArray(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value) ? value.filter(isRecord) : [];
}

function cloneItems(
	items: Record<string, unknown>[],
): Record<string, unknown>[] {
	return items.map((item) => structuredClone(item));
}

function defaultFieldValue(
	field: StudioDataFieldDefinition,
	moduleId: StudioDataModuleId,
	items: Record<string, unknown>[],
): unknown {
	if (field.key === "id" && field.type === "number") {
		const maximum = items.reduce(
			(max, item) =>
				typeof item.id === "number" && Number.isFinite(item.id)
					? Math.max(max, item.id)
					: max,
			0,
		);
		return maximum + 1;
	}
	if (field.key === "key") {
		const used = new Set(
			items
				.map((item) => item.key)
				.filter((value): value is string => typeof value === "string"),
		);
		const base = `new-${moduleId}`;
		let candidate = base;
		let suffix = 2;
		while (used.has(candidate)) candidate = `${base}-${suffix++}`;
		return candidate;
	}
	if (
		["id", "category", "phase", "status", "level"].includes(field.key) &&
		field.type === "text"
	)
		return "";
	switch (field.type) {
		case "number":
			return field.required ? (field.min ?? 0) : undefined;
		case "boolean":
			return false;
		case "string-array":
		case "object-array":
			return [];
		default:
			return "";
	}
}

function createItem(
	module: DataModulePayload,
	items: Record<string, unknown>[],
): Record<string, unknown> {
	const item: Record<string, unknown> = {};
	for (const field of module.fields) {
		const value = defaultFieldValue(field, module.id, items);
		if (value !== undefined) item[field.key] = value;
	}
	return item;
}

function draftIsValid(
	module: DataModulePayload,
	items: Record<string, unknown>[],
): boolean {
	if (!items.length) return true;
	const titleField = studioDataModuleDefinition(module.id).titleField;
	return items.every((item) => {
		if (!String(item[titleField] ?? "").trim()) return false;
		return module.fields.every((field) => {
			if (!field.required) return true;
			const value = item[field.key];
			if (field.type === "number")
				return typeof value === "number" && Number.isFinite(value);
			if (field.type === "boolean") return typeof value === "boolean";
			if (field.type === "string-array" || field.type === "object-array")
				return Array.isArray(value);
			return typeof value === "string" && value.trim().length > 0;
		});
	});
}

function hasUnknownFields(
	item: Record<string, unknown>,
	module: DataModulePayload,
): number {
	const known = new Set(module.fields.map((field) => field.key));
	return Object.keys(item).filter((key) => !known.has(key)).length;
}

function statusLabel(status: SaveStatus): string {
	if (status === "loading") return i18n(Key.asGLoading);
	if (status === "saving") return i18n(Key.asDataSaving);
	if (status === "dirty") return i18n(Key.asDataDirty);
	if (status === "conflict") return i18n(Key.asDataConflict);
	if (status === "error") return i18n(Key.asDataSaveError);
	if (status === "saved") return i18n(Key.asDataSaved);
	return i18n(Key.asDataLoaded);
}

function FieldEditor({
	field,
	value,
	onChange,
}: {
	field: StudioDataFieldDefinition;
	value: unknown;
	onChange: (value: unknown) => void;
}): ReactElement {
	const label = fieldLabel(field);
	const wide =
		field.type === "textarea" ||
		field.type === "object-array" ||
		field.type === "media";
	const hint =
		field.type === "string-array"
			? i18n(Key.asDataArrayHint)
			: field.type === "url"
				? "https://… / /images/…"
				: undefined;
	return (
		<div
			className={`as-data-field${wide ? " as-data-field-wide" : ""}`}
			data-field={field.key}
			data-type={field.type}
		>
			<div className="as-data-field-label">
				<span>{label}</span>
				{field.required ? (
					<span className="as-data-required" aria-hidden="true">
						*
					</span>
				) : (
					<small>{i18n(Key.asDataOptional)}</small>
				)}
			</div>
			{field.type === "boolean" ? (
				<div className="as-data-toggle-field">
					<Toggle checked={value === true} onChange={onChange} label={label} />
					<span>{value === true ? i18n(Key.asDFieldEnabled) : label}</span>
				</div>
			) : field.type === "textarea" ? (
				<textarea
					className="as-data-textarea"
					value={stringValue(value)}
					onChange={(event) => onChange(event.target.value)}
					aria-label={label}
					rows={4}
					placeholder={label}
				/>
			) : field.type === "string-array" ? (
				<textarea
					className="as-data-textarea as-data-array-input"
					value={stringArray(value).join(", ")}
					onChange={(event) =>
						onChange(
							event.target.value
								.split(/[,，\n]/)
								.map((entry) => entry.trim())
								.filter(Boolean),
						)
					}
					aria-label={label}
					rows={2}
					placeholder={hint}
				/>
			) : field.type === "media" ? (
				<MediaUrlField
					kind={field.mediaKind ?? "image"}
					label={label}
					value={stringValue(value)}
					onChange={onChange}
					rootTestId={`as-data-media-${field.key}`}
					inputTestId={`as-data-${field.key}`}
					uploadTestId={`as-data-${field.key}-upload`}
					libraryTestId={`as-data-${field.key}-library`}
					className="as-data-media-input"
				/>
			) : field.type === "number" ? (
				<Input
					type="number"
					value={value === undefined || value === null ? "" : String(value)}
					onChange={(next) =>
						onChange(next.trim() === "" ? undefined : Number(next))
					}
					label={label}
					min={field.min}
					max={field.max}
					step={field.integer ? 1 : "any"}
				/>
			) : (
				<Input
					type={field.type === "url" ? "url" : "text"}
					value={stringValue(value)}
					onChange={onChange}
					label={label}
					placeholder={hint ?? label}
				/>
			)}
			{hint && field.type !== "string-array" && (
				<small className="as-data-field-hint">{hint}</small>
			)}
		</div>
	);
}

function ObjectArrayEditor({
	field,
	value,
	onChange,
}: {
	field: StudioDataFieldDefinition;
	value: unknown;
	onChange: (value: unknown) => void;
}): ReactElement {
	const rows = objectArray(value);
	const itemFields = field.itemFields ?? [];
	const [rowKeys, setRowKeys] = useState(() =>
		rows.map(() => crypto.randomUUID()),
	);
	const updateRow = (index: number, key: string, next: unknown) =>
		onChange(
			rows.map((row, rowIndex) =>
				rowIndex === index ? { ...row, [key]: next } : row,
			),
		);
	const moveRow = (index: number, direction: -1 | 1) => {
		const target = index + direction;
		if (target < 0 || target >= rows.length) return;
		const next = [...rows];
		[next[index], next[target]] = [next[target], next[index]];
		setRowKeys((previous) => {
			const keys = [...previous];
			[keys[index], keys[target]] = [keys[target], keys[index]];
			return keys;
		});
		onChange(next);
	};
	return (
		<div className="as-data-object-field">
			<div className="as-data-object-heading">
				<span>{fieldLabel(field)}</span>
				<Button
					variant="secondary"
					prefix={<Icon name="plus" size={15} />}
					onClick={() => {
						setRowKeys((previous) => [...previous, crypto.randomUUID()]);
						onChange([...rows, {}]);
					}}
				>
					{i18n(Key.asDataObjectAdd)}
				</Button>
			</div>
			{rows.length ? (
				<div className="as-data-object-list">
					{rows.map((row, index) => (
						<div className="as-data-object-row" key={rowKeys[index]}>
							<div className="as-data-object-row-heading">
								<strong>
									#{index + 1} {stringValue(row.label) || stringValue(row.key)}
								</strong>
								<div>
									<IconButton
										label={i18n(Key.asDataMoveUp)}
										icon={
											<Icon
												name="chevronDown"
												size={15}
												className="as-data-icon-up"
											/>
										}
										disabled={index === 0}
										onClick={() => moveRow(index, -1)}
									/>
									<IconButton
										label={i18n(Key.asDataMoveDown)}
										icon={<Icon name="chevronDown" size={15} />}
										disabled={index === rows.length - 1}
										onClick={() => moveRow(index, 1)}
									/>
									<IconButton
										label={i18n(Key.asDataObjectRemove)}
										variant="danger"
										icon={<Icon name="trash" size={15} />}
										onClick={() => {
											setRowKeys((previous) =>
												previous.filter((_, rowIndex) => rowIndex !== index),
											);
											onChange(
												rows.filter((_, rowIndex) => rowIndex !== index),
											);
										}}
									/>
								</div>
							</div>
							<div className="as-data-object-fields">
								{itemFields.map((child) => (
									<FieldEditor
										key={child.key}
										field={child}
										value={row[child.key]}
										onChange={(next) => updateRow(index, child.key, next)}
									/>
								))}
							</div>
						</div>
					))}
				</div>
			) : (
				<p className="as-data-object-empty">{i18n(Key.asDataObjectEmpty)}</p>
			)}
		</div>
	);
}

export function DataWorkspace(): ReactElement {
	const [modules, setModules] = useState<DataModulePayload[]>([]);
	const [activeId, setActiveId] = useState<StudioDataModuleId>("friends");
	const [items, setItems] = useState<Record<string, unknown>[]>([]);
	const [hash, setHash] = useState("");
	const [selected, setSelected] = useState(0);
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState<SaveStatus>("loading");
	const [message, setMessage] = useState("");
	const dirtyRef = useRef(false);
	dirtyRef.current = status === "dirty" || status === "conflict";

	const active =
		modules.find((module) => module.id === activeId) ??
		(() => {
			const definition = studioDataModuleDefinition(activeId);
			return {
				id: definition.id,
				sourcePath: definition.sourcePath,
				hash: "",
				items: [],
				fields: definition.fields,
			} satisfies DataModulePayload;
		})();
	const meta = moduleMeta[active.id];

	const load = useCallback(async (preserveModuleId: StudioDataModuleId) => {
		setStatus("loading");
		setMessage("");
		try {
			const response = await fetch("/__studio/data/", {
				headers: { Accept: "application/json" },
				cache: "no-store",
			});
			if (!response.ok) throw new Error(String(response.status));
			const result = (await response.json()) as {
				modules?: DataModulePayload[];
			};
			if (!Array.isArray(result.modules))
				throw new Error("Invalid data response");
			setModules(result.modules);
			const next =
				result.modules.find((module) => module.id === preserveModuleId) ??
				result.modules[0];
			if (next) {
				setActiveId(next.id);
				setItems(cloneItems(next.items));
				setHash(next.hash);
				setSelected(0);
				setStatus("ready");
			}
		} catch {
			setStatus("error");
			setMessage(i18n(Key.asDataLoadError));
		}
	}, []);

	useEffect(() => {
		void load("friends");
	}, [load]);

	useEffect(() => {
		const beforeUnload = (event: BeforeUnloadEvent) => {
			if (!dirtyRef.current) return;
			event.preventDefault();
		};
		window.addEventListener("beforeunload", beforeUnload);
		return () => window.removeEventListener("beforeunload", beforeUnload);
	}, []);

	const save = useCallback(async () => {
		if (status === "saving" || status === "loading") return;
		if (status === "conflict") {
			setMessage(i18n(Key.asDataConflictHelp));
			return;
		}
		if (!draftIsValid(active, items)) {
			setStatus("error");
			setMessage(i18n(Key.asDataValidation));
			return;
		}
		setStatus("saving");
		setMessage("");
		try {
			const response = await fetch("/__studio/data/write", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					id: active.id,
					items,
					expectedHash: hash,
				}),
			});
			const result = (await response.json().catch(() => ({}))) as {
				id?: StudioDataModuleId;
				sourcePath?: string;
				hash?: string;
				items?: Record<string, unknown>[];
				error?: { message?: string };
			};
			if (response.status === 409) {
				setStatus("conflict");
				setMessage(i18n(Key.asDataConflictHelp));
				return;
			}
			if (!response.ok || !result.hash || !Array.isArray(result.items))
				throw new Error(result.error?.message || String(response.status));
			const nextItems = cloneItems(result.items);
			setItems(nextItems);
			setHash(result.hash);
			setModules((previous) =>
				previous.map((module) =>
					module.id === active.id
						? {
								...module,
								hash: result.hash as string,
								items: cloneItems(nextItems),
							}
						: module,
				),
			);
			setStatus("saved");
			setMessage("");
		} catch (error) {
			setStatus("error");
			setMessage(
				error instanceof Error && error.message
					? `${i18n(Key.asDataSaveError)} ${error.message}`
					: i18n(Key.asDataSaveError),
			);
		}
	}, [active, hash, items, status]);

	useEffect(() => {
		const keydown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
				event.preventDefault();
				void save();
			}
		};
		window.addEventListener("keydown", keydown);
		return () => window.removeEventListener("keydown", keydown);
	}, [save]);

	const chooseModule = (nextId: StudioDataModuleId) => {
		if (nextId === activeId) return;
		if (dirtyRef.current && !window.confirm(i18n(Key.asDataDiscardConfirm)))
			return;
		const next = modules.find((module) => module.id === nextId);
		if (!next) return;
		setActiveId(nextId);
		setItems(cloneItems(next.items));
		setHash(next.hash);
		setSelected(0);
		setQuery("");
		setMessage("");
		setStatus("ready");
	};

	const updateItem = (key: string, value: unknown) => {
		setItems((previous) =>
			previous.map((item, index) =>
				index === selected ? { ...item, [key]: value } : item,
			),
		);
		setStatus("dirty");
		setMessage("");
	};

	const filtered = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase();
		return items
			.map((item, index) => ({ item, index }))
			.filter(({ item }) =>
				needle
					? JSON.stringify(item).toLocaleLowerCase().includes(needle)
					: true,
			);
	}, [items, query]);

	const selectedItem = items[selected] ?? items[0];
	const unknownFields = selectedItem
		? hasUnknownFields(selectedItem, active)
		: 0;

	const move = (direction: -1 | 1) => {
		const target = selected + direction;
		if (target < 0 || target >= items.length) return;
		setItems((previous) => {
			const next = [...previous];
			[next[selected], next[target]] = [next[target], next[selected]];
			return next;
		});
		setSelected(target);
		setStatus("dirty");
	};

	const add = () => {
		if (dirtyRef.current && status === "conflict") return;
		const next = createItem(active, items);
		setItems((previous) => [...previous, next]);
		setSelected(items.length);
		setStatus("dirty");
		setQuery("");
	};

	const remove = () => {
		if (!items.length) return;
		if (!window.confirm(i18n(Key.asDataDeleteConfirm))) return;
		setItems((previous) => previous.filter((_, index) => index !== selected));
		setSelected((previous) =>
			Math.max(0, Math.min(previous, items.length - 2)),
		);
		setStatus("dirty");
	};

	return (
		<section
			className="as-data-page"
			aria-label={i18n(Key.asDataTitle)}
			data-testid="studio-data"
		>
			<header className="as-data-header">
				<div className="as-data-heading">
					<span className="as-data-heading-icon">
						<Icon name="filter" size={20} />
					</span>
					<div>
						<h1>{i18n(Key.asDataTitle)}</h1>
						<p>{i18n(Key.asDataSubtitle)}</p>
					</div>
				</div>
				<div className="as-data-actions">
					<span
						className="as-data-status"
						data-state={status}
						aria-live="polite"
					>
						<i />
						{statusLabel(status)}
					</span>
					<Button
						variant="secondary"
						prefix={<Icon name="history" size={16} />}
						onClick={() => {
							if (
								!dirtyRef.current ||
								window.confirm(i18n(Key.asDataReloadConfirm))
							)
								void load(activeId);
						}}
					>
						{i18n(Key.asDataReload)}
					</Button>
					<Button
						variant="primary"
						prefix={
							status === "saving" ? (
								<span className="as-data-spinner" />
							) : (
								<Icon name="check" size={16} />
							)
						}
						onClick={() => void save()}
						disabled={
							status === "loading" ||
							status === "saving" ||
							status === "conflict" ||
							status === "ready" ||
							status === "saved"
						}
					>
						{status === "saving"
							? i18n(Key.asDataSaving)
							: i18n(Key.asDataSave)}
					</Button>
				</div>
			</header>

			{message && (
				<div
					className="as-data-message"
					data-kind={status === "conflict" ? "conflict" : "error"}
					role="alert"
				>
					<Icon name="info" size={16} />
					<span>{message}</span>
					{status === "conflict" && (
						<Button
							variant="secondary"
							onClick={() => {
								if (window.confirm(i18n(Key.asDataReloadConfirm)))
									void load(activeId);
							}}
						>
							{i18n(Key.asDataReload)}
						</Button>
					)}
				</div>
			)}

			<div className="as-data-body">
				<aside className="as-data-modules" aria-label={i18n(Key.asDataModules)}>
					<div className="as-data-module-heading">
						<span>{i18n(Key.asDataModules)}</span>
						<small>{i18n(Key.asDataModuleHelp)}</small>
					</div>
					<nav className="as-data-module-nav">
						{studioDataModules.map((definition) => {
							const payload = modules.find(
								(module) => module.id === definition.id,
							);
							const moduleInfo = moduleMeta[definition.id];
							return (
								<button
									type="button"
									key={definition.id}
									data-active={activeId === definition.id}
									data-module-id={definition.id}
									onClick={() => chooseModule(definition.id)}
								>
									<Icon name={moduleInfo.icon} size={17} />
									<span>{i18n(moduleInfo.label)}</span>
									<small>{payload?.items.length ?? 0}</small>
								</button>
							);
						})}
					</nav>
					<div className="as-data-source-card">
						<span>{i18n(Key.asDataSource)}</span>
						<code>{active.sourcePath}</code>
						<small>{i18n(Key.asDataLocalOnly)}</small>
					</div>
				</aside>

				<section className="as-data-list" aria-label={i18n(meta.label)}>
					<header className="as-data-list-header">
						<div>
							<span className="as-data-list-icon">
								<Icon name={meta.icon} size={18} />
							</span>
							<div>
								<h2>{i18n(meta.label)}</h2>
								<p>{copy(Key.asDataItemsCount, { count: items.length })}</p>
							</div>
						</div>
						<Button
							variant="primary"
							prefix={<Icon name="plus" size={16} />}
							onClick={add}
						>
							{i18n(Key.asDataAdd)}
						</Button>
					</header>
					<div className="as-data-search">
						<Input
							value={query}
							onChange={setQuery}
							label={i18n(Key.asDataSearch)}
							placeholder={i18n(Key.asDataSearch)}
							prefix={<Icon name="search" size={16} />}
						/>
					</div>
					<div className="as-data-list-meta">
						<span>{i18n(meta.description)}</span>
						<code>{items.length}</code>
					</div>
					{status === "loading" ? (
						<div className="as-data-empty">
							<span className="as-data-spinner" />
							<p>{i18n(Key.asGLoading)}</p>
						</div>
					) : filtered.length ? (
						<div className="as-data-rows">
							{filtered.map(({ item, index }) => {
								const title = itemTitle(item, active);
								const subtitle = itemSubtitle(item);
								return (
									<button
										type="button"
										className="as-data-row"
										key={index}
										data-selected={selected === index}
										data-item-index={index}
										onClick={() => {
											setSelected(index);
											setMessage("");
										}}
									>
										<span className="as-data-row-icon">
											<Icon name={meta.icon} size={17} />
										</span>
										<span className="as-data-row-copy">
											<strong>{title}</strong>
											<small>{subtitle || active.sourcePath}</small>
										</span>
										<span className="as-data-row-badges">
											{item.featured === true && (
												<i data-badge="featured">
													{i18n(Key.asDFieldFeatured)}
												</i>
											)}
											{item.enable === false && (
												<i data-badge="muted">{i18n(Key.asDFieldEnabled)}</i>
											)}
										</span>
										<Icon name="arrowRight" size={16} />
									</button>
								);
							})}
						</div>
					) : (
						<div className="as-data-empty">
							<Icon name="search" size={30} />
							<p>
								{i18n(items.length ? Key.asDataNoResults : Key.asDataEmpty)}
							</p>
						</div>
					)}
					<footer className="as-data-list-footer">
						<Button
							variant="plain"
							prefix={<Icon name="plus" size={15} />}
							onClick={add}
						>
							{i18n(Key.asDataAdd)}
						</Button>
						<code>{studioDataModuleDefinition(active.id).exportName}</code>
					</footer>
				</section>

				<section className="as-data-editor" aria-label={i18n(Key.asDataFields)}>
					{selectedItem ? (
						<>
							<header className="as-data-editor-header">
								<div>
									<small>{i18n(Key.asDataSelectedItem)}</small>
									<h2>{itemTitle(selectedItem, active)}</h2>
								</div>
								<div className="as-data-editor-actions">
									<IconButton
										label={i18n(Key.asDataMoveUp)}
										icon={
											<Icon
												name="chevronDown"
												size={17}
												className="as-data-icon-up"
											/>
										}
										disabled={selected === 0}
										onClick={() => move(-1)}
									/>
									<IconButton
										label={i18n(Key.asDataMoveDown)}
										icon={<Icon name="chevronDown" size={17} />}
										disabled={selected === items.length - 1}
										onClick={() => move(1)}
									/>
									<span className="as-data-editor-rule" />
									<IconButton
										label={i18n(Key.asDataDelete)}
										variant="danger"
										icon={<Icon name="trash" size={17} />}
										onClick={remove}
									/>
								</div>
							</header>
							<div className="as-data-form">
								<div className="as-data-form-intro">
									<span>
										<Icon name={meta.icon} size={18} />
									</span>
									<div>
										<strong>{i18n(Key.asDataFields)}</strong>
										<p>{active.sourcePath}</p>
									</div>
									<code>#{selected + 1}</code>
								</div>
								<div className="as-data-field-grid">
									{active.fields
										.filter((field) => field.type !== "object-array")
										.map((field) => (
											<FieldEditor
												key={field.key}
												field={field}
												value={selectedItem[field.key]}
												onChange={(value) => updateItem(field.key, value)}
											/>
										))}
								</div>
								{unknownFields > 0 && (
									<p className="as-data-unknown-fields">
										<Icon name="info" size={15} />
										{copy(Key.asDataUnknownFields, {
											count: unknownFields,
										})}
									</p>
								)}
								{active.fields
									.filter((field) => field.type === "object-array")
									.map((field) => (
										<ObjectArrayEditor
											key={`${active.id}-${selected}-${field.key}`}
											field={field}
											value={selectedItem[field.key]}
											onChange={(value) => updateItem(field.key, value)}
										/>
									))}
							</div>
						</>
					) : (
						<div className="as-data-empty as-data-editor-empty">
							<Icon name={meta.icon} size={38} />
							<p>{i18n(Key.asDataEmpty)}</p>
							<Button
								variant="primary"
								prefix={<Icon name="plus" size={16} />}
								onClick={add}
							>
								{i18n(Key.asDataAdd)}
							</Button>
						</div>
					)}
				</section>
			</div>
		</section>
	);
}

export default DataWorkspace;
