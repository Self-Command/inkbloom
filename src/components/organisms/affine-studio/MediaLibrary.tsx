import {
	Button,
	Icon,
	IconButton,
	Input,
	Select,
	Toggle,
} from "@components/molecules/affine/ui";
import { mediaWorkspaceText } from "@i18n/affine-media-workspace";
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
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import "./media-library.css";

export interface StudioMediaAsset {
	id?: string;
	url: string;
	thumbnail?: string;
	name: string;
	album: string;
	albumId?: string;
	albumTitle?: string;
	alt?: string;
	title?: string;
	tags?: string[];
	format: string;
	size: number;
	width?: number;
	height?: number;
	modifiedAt: string;
}

export type MediaChoiceMode = "insert" | "cover";

export interface MediaLibraryProps {
	open: boolean;
	onClose: () => void;
	onChoose: (asset: StudioMediaAsset, mode: MediaChoiceMode) => void;
}

interface StudioMediaTarget {
	id: string;
	title: string;
	hidden: boolean;
}

interface StudioMediaTrashItem {
	id: string;
	name: string;
	url: string;
	albumId: string;
	albumTitle: string;
	format: string;
	size: number;
	deletedAt: string;
}

interface StudioManagedAlbum {
	id: string;
	title: string;
	description: string;
	date: string;
	location: string;
	tags: string[];
	layout: "grid" | "masonry";
	columns: 2 | 3 | 4;
	hidden: boolean;
	external: boolean;
	passwordSet: boolean;
	passwordHint: string;
	cover: string;
	coverName: string;
	photoNames: string[];
	photoOrder: string[];
	photoMetadata: Record<
		string,
		{ alt?: string; title?: string; tags?: string[] }
	>;
	hash: string;
}

interface StudioAlbumTrashItem {
	id: string;
	albumId: string;
	title: string;
	photoCount: number;
	deletedAt: string;
}

interface MediaSnapshot {
	assets: StudioMediaAsset[];
	targets: StudioMediaTarget[];
	trash: StudioMediaTrashItem[];
	managedAlbums: StudioManagedAlbum[];
	albumTrash: StudioAlbumTrashItem[];
}

interface AlbumDraft {
	id: string;
	title: string;
	description: string;
	date: string;
	location: string;
	tags: string;
	layout: "grid" | "masonry";
	columns: 2 | 3 | 4;
	hidden: boolean;
	password: string;
	passwordHint: string;
	passwordSet: boolean;
	clearPassword: boolean;
	external: boolean;
	cover: string;
	coverName: string;
	photoNames: string[];
	photoOrder: string[];
	photoMetadata: Record<string, { alt: string; title: string; tags: string }>;
	hash: string;
	isNew: boolean;
}

interface UploadDraft {
	key: string;
	name: string;
	size: number;
	dataUrl: string;
	status: "ready" | "uploading" | "success" | "error";
	error?: string;
}

const t = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

const formatBytes = (bytes: number) => {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	const units = ["B", "KB", "MB", "GB"];
	const index = Math.min(
		units.length - 1,
		Math.floor(Math.log(bytes) / Math.log(1024)),
	);
	const value = bytes / 1024 ** index;
	return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
};

const altFromName = (name: string) =>
	name
		.replace(/\.[^.]+$/, "")
		.replace(/[-_]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();

const mediaText = (
	key: Parameters<typeof mediaWorkspaceText>[1],
	values: Record<string, string | number> = {},
) => mediaWorkspaceText(STUDIO_LANGUAGE, key, values);

const allowedImageTypes = new Set([
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/avif",
	"image/gif",
]);

const emptyAlbumDraft = (): AlbumDraft => ({
	id: "",
	title: "",
	description: "",
	date: new Date().toISOString().slice(0, 10),
	location: "",
	tags: "",
	layout: "masonry",
	columns: 3,
	hidden: false,
	password: "",
	passwordHint: "",
	passwordSet: false,
	clearPassword: false,
	external: false,
	cover: "",
	coverName: "",
	photoNames: [],
	photoOrder: [],
	photoMetadata: {},
	hash: "",
	isNew: true,
});

const albumDraftFrom = (album: StudioManagedAlbum): AlbumDraft => ({
	id: album.id,
	title: album.title,
	description: album.description,
	date: album.date,
	location: album.location,
	tags: album.tags.join(", "),
	layout: album.layout,
	columns: album.columns,
	hidden: album.hidden,
	password: "",
	passwordHint: album.passwordHint,
	passwordSet: album.passwordSet,
	clearPassword: false,
	external: album.external,
	cover: album.cover,
	coverName: album.coverName,
	photoNames: album.photoNames,
	photoOrder: album.photoOrder,
	photoMetadata: Object.fromEntries(
		album.photoOrder.map((name) => {
			const metadata = album.photoMetadata[name] ?? {};
			return [
				name,
				{
					alt: metadata.alt ?? "",
					title: metadata.title ?? "",
					tags: (metadata.tags ?? []).join(", "),
				},
			];
		}),
	),
	hash: album.hash,
	isNew: false,
});

export function MediaLibrary({
	open,
	onClose,
	onChoose,
}: MediaLibraryProps): ReactElement {
	const dialog = useRef<HTMLDialogElement>(null);
	const [assets, setAssets] = useState<StudioMediaAsset[]>([]);
	const [state, setState] = useState<"loading" | "ready" | "error">("loading");
	const [query, setQuery] = useState("");
	const [album, setAlbum] = useState("all");
	const [retry, setRetry] = useState(0);
	const [copied, setCopied] = useState("");
	const [targets, setTargets] = useState<StudioMediaTarget[]>([]);
	const [trash, setTrash] = useState<StudioMediaTrashItem[]>([]);
	const [managedAlbums, setManagedAlbums] = useState<StudioManagedAlbum[]>([]);
	const [albumTrash, setAlbumTrash] = useState<StudioAlbumTrashItem[]>([]);
	const [view, setView] = useState<"library" | "albums" | "trash">("library");
	const [albumDraft, setAlbumDraft] = useState<AlbumDraft | null>(null);
	const [selectedAlbumId, setSelectedAlbumId] = useState("");
	const [albumSaving, setAlbumSaving] = useState(false);
	const [albumCoverChoice, setAlbumCoverChoice] = useState("");
	const [uploadOpen, setUploadOpen] = useState(false);
	const [targetAlbumId, setTargetAlbumId] = useState("");
	const [uploadFiles, setUploadFiles] = useState<UploadDraft[]>([]);
	const [uploading, setUploading] = useState(false);
	const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
	const [notice, setNotice] = useState<{
		tone: "success" | "error";
		text: string;
	} | null>(null);
	const uploadInput = useRef<HTMLInputElement>(null);
	const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);

	const applySnapshot = useCallback((snapshot: MediaSnapshot) => {
		setAssets(snapshot.assets);
		setTargets(snapshot.targets);
		setTrash(snapshot.trash);
		setManagedAlbums(snapshot.managedAlbums);
		setAlbumTrash(snapshot.albumTrash);
		setSelectedAlbumId((current) =>
			snapshot.managedAlbums.some((album) => album.id === current)
				? current
				: (snapshot.managedAlbums[0]?.id ?? ""),
		);
		setTargetAlbumId((current) =>
			snapshot.targets.some((target) => target.id === current)
				? current
				: (snapshot.targets[0]?.id ?? ""),
		);
	}, []);

	useEffect(() => {
		const element = dialog.current;
		if (!element) return;
		if (open && !element.open) element.showModal();
		if (!open && element.open) element.close();
	}, [open]);

	useEffect(() => {
		if (!open) return;
		void retry;
		const controller = new AbortController();
		setState("loading");
		(async () => {
			try {
				const response = await fetch(url("/__studio/media/"), {
					signal: controller.signal,
				});
				if (!response.ok) throw new Error(String(response.status));
				const result: unknown = await response.json();
				if (!result || typeof result !== "object" || !("assets" in result))
					throw new Error("Invalid media response");
				if (!controller.signal.aborted) {
					const record = result as {
						assets?: unknown;
						targets?: unknown;
						trash?: unknown;
						managedAlbums?: unknown;
						albumTrash?: unknown;
					};
					const nextAssets = Array.isArray(record.assets)
						? (record.assets as StudioMediaAsset[])
						: [];
					if (!Array.isArray(record.assets))
						throw new Error("Invalid media assets");
					const targetMap = new Map<string, StudioMediaTarget>();
					for (const asset of nextAssets) {
						if (!asset.albumId) continue;
						targetMap.set(asset.albumId, {
							id: asset.albumId,
							title: asset.albumTitle ?? asset.album,
							hidden: false,
						});
					}
					applySnapshot({
						assets: nextAssets,
						targets: Array.isArray(record.targets)
							? (record.targets as StudioMediaTarget[])
							: [...targetMap.values()],
						trash: Array.isArray(record.trash)
							? (record.trash as StudioMediaTrashItem[])
							: [],
						managedAlbums: Array.isArray(record.managedAlbums)
							? (record.managedAlbums as StudioManagedAlbum[])
							: [],
						albumTrash: Array.isArray(record.albumTrash)
							? (record.albumTrash as StudioAlbumTrashItem[])
							: [],
					});
					setState("ready");
				}
			} catch {
				if (!controller.signal.aborted) setState("error");
			}
		})();
		return () => controller.abort();
	}, [open, retry, applySnapshot]);

	useEffect(
		() => () => {
			clearTimeout(copyTimer.current);
		},
		[],
	);

	useEffect(() => {
		if (view !== "albums" || albumDraft || !managedAlbums.length) return;
		const album =
			managedAlbums.find((entry) => entry.id === selectedAlbumId) ??
			managedAlbums[0];
		setSelectedAlbumId(album.id);
		setAlbumDraft(albumDraftFrom(album));
		setAlbumCoverChoice(album.cover);
	}, [view, albumDraft, managedAlbums, selectedAlbumId]);

	const albums = useMemo(
		() =>
			[...new Set(assets.map((asset) => asset.album))].sort((a, b) =>
				a.localeCompare(b),
			),
		[assets],
	);
	const filtered = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase();
		return assets.filter(
			(asset) =>
				(album === "all" || asset.album === album) &&
				(!needle ||
					`${asset.name} ${asset.title ?? ""} ${asset.album} ${asset.format} ${(asset.tags ?? []).join(" ")}`
						.toLocaleLowerCase()
						.includes(needle)),
		);
	}, [album, assets, query]);

	const choose = (asset: StudioMediaAsset, mode: MediaChoiceMode) => {
		onChoose(asset, mode);
		onClose();
	};
	const copyPath = async (asset: StudioMediaAsset) => {
		try {
			await navigator.clipboard.writeText(asset.url);
			setCopied(asset.url);
			clearTimeout(copyTimer.current);
			copyTimer.current = setTimeout(() => setCopied(""), 1800);
		} catch {
			setCopied("");
		}
	};
	const fileDataUrl = (file: File): Promise<string> =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () =>
				typeof reader.result === "string"
					? resolve(reader.result)
					: reject(new Error(mediaText("studioUploadFailed")));
			reader.onerror = () => reject(new Error(mediaText("studioUploadFailed")));
			reader.readAsDataURL(file);
		});
	const readUploadFiles = async (
		files: FileList | File[] | null | undefined,
	) => {
		setNotice(null);
		const list = Array.from(files ?? []);
		if (!list.length) return;
		const accepted: UploadDraft[] = [];
		let rejected = "";
		for (const file of list) {
			if (!allowedImageTypes.has(file.type)) {
				rejected = mediaText("studioInvalidType");
				continue;
			}
			if (file.size > 16 * 1024 * 1024) {
				rejected = mediaText("studioTooLarge");
				continue;
			}
			try {
				accepted.push({
					key: crypto.randomUUID(),
					name: file.name,
					size: file.size,
					dataUrl: await fileDataUrl(file),
					status: "ready",
				});
			} catch {
				rejected = mediaText("studioUploadFailed");
			}
		}
		setUploadFiles(accepted);
		if (!accepted.length)
			setNotice({
				tone: "error",
				text: rejected || mediaText("studioNoFiles"),
			});
		else if (rejected) setNotice({ tone: "error", text: rejected });
	};
	const uploadImages = async () => {
		if (!uploadFiles.length || !targetAlbumId) {
			setNotice({
				tone: "error",
				text: mediaText(targets.length ? "studioNoFiles" : "studioNoTarget"),
			});
			return;
		}
		setUploading(true);
		setUploadProgress({ done: 0, total: uploadFiles.length });
		setNotice(null);
		let snapshot: MediaSnapshot | undefined;
		let success = 0;
		for (const [index, file] of uploadFiles.entries()) {
			setUploadFiles((current) =>
				current.map((entry) =>
					entry.key === file.key
						? { ...entry, status: "uploading", error: undefined }
						: entry,
				),
			);
			try {
				const response = await fetch(url("/__studio/media/upload"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						albumId: targetAlbumId,
						fileName: file.name,
						dataUrl: file.dataUrl,
					}),
				});
				const result = (await response.json().catch(() => ({}))) as {
					snapshot?: MediaSnapshot;
					error?: string;
				};
				if (!response.ok || !result.snapshot)
					throw new Error(result.error || String(response.status));
				snapshot = result.snapshot;
				success += 1;
				setUploadFiles((current) =>
					current.map((entry) =>
						entry.key === file.key ? { ...entry, status: "success" } : entry,
					),
				);
			} catch (error) {
				setUploadFiles((current) =>
					current.map((entry) =>
						entry.key === file.key
							? {
									...entry,
									status: "error",
									error:
										error instanceof Error
											? error.message
											: mediaText("studioUploadFailed"),
								}
							: entry,
					),
				);
			}
			setUploadProgress({ done: index + 1, total: uploadFiles.length });
		}
		if (snapshot) applySnapshot(snapshot);
		const failed = uploadFiles.length - success;
		setNotice({
			tone: failed ? "error" : "success",
			text: `${mediaText("studioBatchResult", { success, failed })}${
				failed ? `\n${mediaText("studioBatchPartial")}` : ""
			}`,
		});
		if (!failed) {
			setUploadFiles([]);
			setUploadOpen(false);
			setView("library");
			if (uploadInput.current) uploadInput.current.value = "";
		}
		setUploading(false);
	};
	const deleteImage = async (asset: StudioMediaAsset) => {
		if (
			!window.confirm(
				`${mediaText("studioDeleteConfirm")}\n${mediaText("studioRecoverable")}`,
			)
		)
			return;
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/delete"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ url: asset.url }),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				error?: string;
			};
			if (!response.ok || !result.snapshot)
				throw new Error(result.error || String(response.status));
			applySnapshot(result.snapshot);
			setNotice({ tone: "success", text: mediaText("studioDeleted") });
		} catch (error) {
			const message =
				error instanceof Error && error.message
					? error.message
					: mediaText("studioActionFailed");
			setNotice({
				tone: "error",
				text: message.includes("封面")
					? mediaText("studioCoverProtected")
					: `${mediaText("studioActionFailed")}：${message}`,
			});
		}
	};
	const restoreImage = async (item: StudioMediaTrashItem) => {
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/restore"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ trashId: item.id }),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				error?: string;
			};
			if (!response.ok || !result.snapshot)
				throw new Error(result.error || String(response.status));
			applySnapshot(result.snapshot);
			setNotice({ tone: "success", text: mediaText("studioRestored") });
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		}
	};
	const openAlbum = (album: StudioManagedAlbum) => {
		setSelectedAlbumId(album.id);
		setAlbumDraft(albumDraftFrom(album));
		setAlbumCoverChoice(album.cover);
		setNotice(null);
	};
	const beginAlbum = () => {
		setSelectedAlbumId("");
		setAlbumDraft(emptyAlbumDraft());
		setAlbumCoverChoice("");
		setNotice(null);
	};
	const patchAlbum = <K extends keyof AlbumDraft>(
		key: K,
		value: AlbumDraft[K],
	) =>
		setAlbumDraft((current) =>
			current ? { ...current, [key]: value } : current,
		);
	const applyAlbumPayload = (payload: {
		snapshot?: MediaSnapshot;
		album?: StudioManagedAlbum;
	}) => {
		if (payload.snapshot) applySnapshot(payload.snapshot);
		if (payload.album) {
			setSelectedAlbumId(payload.album.id);
			setAlbumDraft(albumDraftFrom(payload.album));
			setAlbumCoverChoice(payload.album.cover);
		}
	};
	const saveAlbum = async () => {
		const draft = albumDraft;
		if (!draft?.id.trim() || !draft.title.trim()) {
			setNotice({ tone: "error", text: mediaText("studioAlbumRequired") });
			return;
		}
		setAlbumSaving(true);
		setNotice(null);
		try {
			const body = {
				albumId: draft.id.trim(),
				title: draft.title.trim(),
				description: draft.description,
				date: draft.date,
				location: draft.location,
				tags: draft.tags
					.split(/[,，\n]/)
					.map((tag) => tag.trim())
					.filter(Boolean),
				layout: draft.layout,
				columns: draft.columns,
				hidden: draft.hidden,
				password: draft.password,
				passwordHint: draft.passwordHint,
				expectedHash: draft.hash,
				clearPassword: draft.clearPassword,
			};
			const response = await fetch(
				url(
					draft.isNew
						? "/__studio/media/albums/create"
						: "/__studio/media/albums/update",
				),
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				},
			);
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				album?: StudioManagedAlbum;
				error?: string;
			};
			if (!response.ok || !result.snapshot || !result.album)
				throw new Error(result.error || String(response.status));
			applyAlbumPayload(result);
			setNotice({
				tone: "success",
				text: mediaText(
					draft.isNew ? "studioAlbumCreated" : "studioAlbumUpdated",
				),
			});
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		} finally {
			setAlbumSaving(false);
		}
	};
	const deleteAlbum = async () => {
		const draft = albumDraft;
		if (!draft || draft.isNew) return;
		if (!window.confirm(mediaText("studioAlbumDeleteConfirm"))) return;
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/albums/delete"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					albumId: draft.id,
					expectedHash: draft.hash,
				}),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				error?: string;
			};
			if (!response.ok || !result.snapshot)
				throw new Error(result.error || String(response.status));
			applySnapshot(result.snapshot);
			setAlbumDraft(null);
			setNotice({ tone: "success", text: mediaText("studioAlbumDeleted") });
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		}
	};
	const restoreAlbum = async (item: StudioAlbumTrashItem) => {
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/albums/restore"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ trashId: item.id }),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				error?: string;
			};
			if (!response.ok || !result.snapshot)
				throw new Error(result.error || String(response.status));
			applySnapshot(result.snapshot);
			setNotice({ tone: "success", text: mediaText("studioAlbumRestored") });
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		}
	};
	const applyAlbumCover = async () => {
		const draft = albumDraft;
		if (!draft || draft.isNew || !albumCoverChoice) return;
		setAlbumSaving(true);
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/albums/cover"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					albumId: draft.id,
					url: albumCoverChoice,
					expectedHash: draft.hash,
				}),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				album?: StudioManagedAlbum;
				error?: string;
			};
			if (!response.ok || !result.snapshot || !result.album)
				throw new Error(result.error || String(response.status));
			applyAlbumPayload(result);
			setNotice({ tone: "success", text: mediaText("studioAlbumCoverSet") });
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		} finally {
			setAlbumSaving(false);
		}
	};
	const updatePhotoMeta = (
		name: string,
		patch: Partial<AlbumDraft["photoMetadata"][string]>,
	) =>
		setAlbumDraft((current) =>
			current
				? {
						...current,
						photoMetadata: {
							...current.photoMetadata,
							[name]: {
								...{ alt: "", title: "", tags: "" },
								...current.photoMetadata[name],
								...patch,
							},
						},
					}
				: current,
		);
	const movePhoto = (index: number, direction: -1 | 1) =>
		setAlbumDraft((current) => {
			if (!current) return current;
			const target = index + direction;
			if (target < 0 || target >= current.photoOrder.length) return current;
			const photoOrder = [...current.photoOrder];
			[photoOrder[index], photoOrder[target]] = [
				photoOrder[target],
				photoOrder[index],
			];
			return { ...current, photoOrder };
		});
	const savePhotoMetadata = async () => {
		const draft = albumDraft;
		if (!draft || draft.isNew) return;
		setAlbumSaving(true);
		setNotice(null);
		try {
			const response = await fetch(url("/__studio/media/photos/update"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					albumId: draft.id,
					expectedHash: draft.hash,
					order: draft.photoOrder,
					metadata: Object.fromEntries(
						Object.entries(draft.photoMetadata).map(([name, metadata]) => [
							name,
							{
								alt: metadata.alt,
								title: metadata.title,
								tags: metadata.tags
									.split(/[,，\n]/)
									.map((tag) => tag.trim())
									.filter(Boolean),
							},
						]),
					),
				}),
			});
			const result = (await response.json().catch(() => ({}))) as {
				snapshot?: MediaSnapshot;
				album?: StudioManagedAlbum;
				error?: string;
			};
			if (!response.ok || !result.snapshot || !result.album)
				throw new Error(result.error || String(response.status));
			applyAlbumPayload(result);
			setNotice({ tone: "success", text: mediaText("studioPhotosSaved") });
		} catch (error) {
			setNotice({
				tone: "error",
				text: `${mediaText("studioActionFailed")}：${
					error instanceof Error ? error.message : ""
				}`,
			});
		} finally {
			setAlbumSaving(false);
		}
	};
	const albumPhotoUrls = albumDraft
		? albumDraft.photoOrder.map(
				(name) =>
					`/images/albums/${encodeURIComponent(albumDraft.id)}/${encodeURIComponent(name)}`,
			)
		: [];

	return (
		<dialog
			ref={dialog}
			className="as-media-dialog"
			data-testid="as-media-library"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			aria-label={t(Key.asEMediaLibrary)}
		>
			<div className="as-media-shell">
				<header className="as-media-header">
					<div className="as-media-heading">
						<span className="as-media-heading-icon">
							<Icon name="image" size={22} />
						</span>
						<div>
							<h2>{t(Key.asEMediaLibrary)}</h2>
							<p>{t(Key.asEMediaHelp)}</p>
						</div>
					</div>
					<div className="as-media-header-meta">
						<span>
							{view === "library"
								? t(Key.asEMediaCount, {
										count: filtered.length,
									})
								: view === "albums"
									? mediaText("studioAlbumCount", {
											count: managedAlbums.length,
										})
									: mediaText("studioTrashCount", {
											count: trash.length + albumTrash.length,
										})}
						</span>
						<IconButton
							label={t(Key.asClose)}
							icon={<Icon name="close" size={19} />}
							onClick={onClose}
						/>
					</div>
				</header>
				<div className="as-media-controls">
					<div className="as-media-toolbar">
						{view === "library" ? (
							<>
								<Input
									value={query}
									onChange={setQuery}
									label={t(Key.asEMediaSearch)}
									placeholder={t(Key.asEMediaSearch)}
									prefix={<Icon name="search" size={17} />}
								/>
								<Select
									label={t(Key.asEMediaAlbum)}
									value={album}
									onChange={setAlbum}
									options={[
										{ value: "all", label: t(Key.asEMediaAllAlbums) },
										...albums.map((name) => ({ value: name, label: name })),
									]}
								/>
							</>
						) : view === "albums" ? (
							<div className="as-media-toolbar-label">
								<Icon name="grid" size={17} />
								<span>{mediaText("studioAlbums")}</span>
							</div>
						) : (
							<div className="as-media-toolbar-label">
								<Icon name="trash" size={17} />
								<span>{mediaText("studioTrash")}</span>
							</div>
						)}
						<fieldset
							className="as-media-view-switch"
							aria-label={mediaText("studioMedia")}
						>
							<Button
								variant={view === "library" ? "secondary" : "plain"}
								aria-pressed={view === "library"}
								onClick={() => setView("library")}
							>
								{mediaText("studioMedia")}
							</Button>
							<Button
								variant={view === "albums" ? "secondary" : "plain"}
								aria-pressed={view === "albums"}
								onClick={() => setView("albums")}
							>
								{mediaText("studioAlbums")}
							</Button>
							<Button
								variant={view === "trash" ? "secondary" : "plain"}
								aria-pressed={view === "trash"}
								onClick={() => setView("trash")}
							>
								{mediaText("studioTrashCount", {
									count: trash.length + albumTrash.length,
								})}
							</Button>
						</fieldset>
						{view === "library" && (
							<Button
								variant="secondary"
								prefix={<Icon name="upload" size={16} />}
								onClick={() => {
									setUploadOpen((value) => !value);
									setNotice(null);
								}}
								disabled={!targets.length}
							>
								{mediaText("studioUpload")}
							</Button>
						)}
						{view === "albums" && (
							<Button
								variant="secondary"
								prefix={<Icon name="plus" size={16} />}
								onClick={beginAlbum}
							>
								{mediaText("studioNewAlbum")}
							</Button>
						)}
					</div>
					{notice && (
						<div
							className="as-media-notice"
							data-tone={notice.tone}
							role="status"
						>
							<Icon
								name={notice.tone === "success" ? "check" : "info"}
								size={16}
							/>
							<span>{notice.text}</span>
						</div>
					)}
					{uploadOpen && view === "library" && (
						<section className="as-media-upload-panel">
							<input
								ref={uploadInput}
								type="file"
								multiple
								hidden
								accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
								onChange={(event) => void readUploadFiles(event.target.files)}
							/>
							<button
								type="button"
								className="as-media-drop"
								onClick={() => uploadInput.current?.click()}
								onDragOver={(event) => event.preventDefault()}
								onDrop={(event) => {
									event.preventDefault();
									void readUploadFiles(event.dataTransfer.files);
								}}
							>
								<Icon name="upload" size={22} />
								<strong>
									{uploadFiles.length
										? mediaText("studioBatchSelected", {
												count: uploadFiles.length,
											})
										: mediaText("studioChooseImage")}
								</strong>
								<span>
									{uploadFiles.length
										? `${formatBytes(
												uploadFiles.reduce((size, file) => size + file.size, 0),
											)}${uploading ? ` · ${mediaText("studioUploadProgress", uploadProgress)}` : ""}`
										: mediaText("studioDropImage")}
								</span>
							</button>
							<div className="as-media-upload-settings">
								<Select
									label={mediaText("studioTargetAlbum")}
									value={targetAlbumId}
									onChange={setTargetAlbumId}
									options={targets.map((target) => ({
										value: target.id,
										label: target.title,
									}))}
								/>
								<p>
									{mediaText("studioUploadHelp")}
									<br />
									{mediaText("studioFileHint")}
								</p>
								{uploadFiles.length > 0 && (
									<div className="as-media-upload-files">
										{uploadFiles.map((file) => (
											<div
												className="as-media-upload-file"
												key={file.key}
												data-status={file.status}
											>
												<Icon
													name={
														file.status === "success"
															? "check"
															: file.status === "error"
																? "info"
																: "image"
													}
													size={15}
												/>
												<span title={file.error || file.name}>
													{file.name}
													{file.error ? ` · ${file.error}` : ""}
												</span>
												{!uploading && (
													<IconButton
														label={mediaText("studioRemoveFile")}
														icon={<Icon name="close" size={14} />}
														onClick={() =>
															setUploadFiles((current) =>
																current.filter(
																	(entry) => entry.key !== file.key,
																),
															)
														}
													/>
												)}
											</div>
										))}
									</div>
								)}
							</div>
							<div className="as-media-upload-actions">
								<Button
									variant="primary"
									prefix={
										uploading ? (
											<span className="as-media-spinner" />
										) : (
											<Icon name="upload" size={16} />
										)
									}
									disabled={!uploadFiles.length || uploading || !targetAlbumId}
									onClick={() => void uploadImages()}
								>
									{uploading
										? mediaText("studioUploading")
										: mediaText("studioUpload")}
								</Button>
								<Button
									variant="plain"
									onClick={() => {
										setUploadOpen(false);
										setUploadFiles([]);
										if (uploadInput.current) uploadInput.current.value = "";
									}}
								>
									{t(Key.asClose)}
								</Button>
							</div>
						</section>
					)}
				</div>
				<div className="as-media-scroll" aria-live="polite">
					{view === "albums" ? (
						<div className="as-media-albums">
							<aside className="as-media-album-list">
								<header>
									<div>
										<strong>{mediaText("studioAlbums")}</strong>
										<span>
											{mediaText("studioAlbumCount", {
												count: managedAlbums.length,
											})}
										</span>
									</div>
									<Button
										variant="plain"
										prefix={<Icon name="plus" size={15} />}
										onClick={beginAlbum}
									>
										{mediaText("studioNewAlbum")}
									</Button>
								</header>
								<div className="as-media-album-list-scroll">
									{managedAlbums.map((item) => (
										<button
											type="button"
											key={item.id}
											data-album-id={item.id}
											data-active={selectedAlbumId === item.id}
											onClick={() => openAlbum(item)}
										>
											<span className="as-media-album-thumb">
												{item.cover ? (
													<img src={url(item.cover)} alt="" />
												) : (
													<Icon name="image" size={20} />
												)}
											</span>
											<span className="as-media-album-copy">
												<strong>{item.title}</strong>
												<small>
													{mediaText("studioAlbumPhotos", {
														count: item.photoNames.length,
													})}
													{item.hidden
														? ` · ${mediaText("studioAlbumHiddenBadge")}`
														: ""}
												</small>
											</span>
											<Icon name="chevronRight" size={15} />
										</button>
									))}
								</div>
							</aside>
							<section className="as-media-album-editor">
								{albumDraft ? (
									<>
										<header className="as-media-album-editor-header">
											<span className="as-media-album-cover">
												{albumDraft.cover ? (
													<img src={url(albumDraft.cover)} alt="" />
												) : (
													<Icon name="image" size={26} />
												)}
											</span>
											<div>
												<small>
													{albumDraft.isNew
														? mediaText("studioNewAlbum")
														: albumDraft.id}
												</small>
												<h3>
													{albumDraft.title || mediaText("studioAlbumUntitled")}
												</h3>
											</div>
											{albumDraft.external && (
												<span className="as-media-album-badge">
													{mediaText("studioAlbumExternal")}
												</span>
											)}
										</header>
										<div className="as-media-album-form">
											<div className="as-media-album-form-grid">
												<Input
													label={mediaText("studioAlbumId")}
													value={albumDraft.id}
													disabled={!albumDraft.isNew}
													onChange={(value) => patchAlbum("id", value)}
												/>
												<Input
													label={mediaText("studioAlbumTitle")}
													value={albumDraft.title}
													onChange={(value) => patchAlbum("title", value)}
												/>
												<Input
													type="date"
													label={mediaText("studioAlbumDate")}
													value={albumDraft.date}
													onChange={(value) => patchAlbum("date", value)}
												/>
												<Input
													label={mediaText("studioAlbumLocation")}
													value={albumDraft.location}
													onChange={(value) => patchAlbum("location", value)}
												/>
												<Select
													label={mediaText("studioAlbumLayout")}
													value={albumDraft.layout}
													onChange={(value) =>
														patchAlbum("layout", value as AlbumDraft["layout"])
													}
													options={[
														{
															value: "masonry",
															label: mediaText("studioAlbumMasonry"),
														},
														{
															value: "grid",
															label: mediaText("studioAlbumGrid"),
														},
													]}
												/>
												<Select
													label={mediaText("studioAlbumColumns")}
													value={String(albumDraft.columns)}
													onChange={(value) =>
														patchAlbum(
															"columns",
															Number(value) as AlbumDraft["columns"],
														)
													}
													options={[2, 3, 4].map((value) => ({
														value: String(value),
														label: String(value),
													}))}
												/>
												<label className="as-media-album-wide">
													<span>{mediaText("studioAlbumDescription")}</span>
													<textarea
														rows={3}
														value={albumDraft.description}
														onChange={(event) =>
															patchAlbum("description", event.target.value)
														}
													/>
												</label>
												<label className="as-media-album-wide">
													<span>{mediaText("studioAlbumTags")}</span>
													<input
														value={albumDraft.tags}
														onChange={(event) =>
															patchAlbum("tags", event.target.value)
														}
													/>
												</label>
											</div>
											<div className="as-media-album-toggles">
												<div className="as-media-album-toggle-row">
													<span>{mediaText("studioAlbumHidden")}</span>
													<Toggle
														label={mediaText("studioAlbumHidden")}
														checked={albumDraft.hidden}
														onChange={(value) => patchAlbum("hidden", value)}
													/>
												</div>
												<div className="as-media-album-toggle-row">
													<span>{mediaText("studioAlbumClearPassword")}</span>
													<Toggle
														label={mediaText("studioAlbumClearPassword")}
														checked={albumDraft.clearPassword}
														onChange={(value) =>
															patchAlbum("clearPassword", value)
														}
													/>
												</div>
											</div>
											<div className="as-media-album-form-grid">
												<Input
													type="password"
													label={mediaText("studioAlbumPassword")}
													value={albumDraft.password}
													onChange={(value) => patchAlbum("password", value)}
												/>
												<Input
													label={mediaText("studioAlbumPasswordHint")}
													value={albumDraft.passwordHint}
													onChange={(value) =>
														patchAlbum("passwordHint", value)
													}
												/>
											</div>
											{albumDraft.passwordSet && (
												<p className="as-media-album-note">
													{mediaText("studioAlbumPasswordSet")}
												</p>
											)}
											<section className="as-media-album-cover-editor">
												<div>
													<strong>{mediaText("studioAlbumCover")}</strong>
													<p>{mediaText("studioAlbumCoverHelp")}</p>
												</div>
												{albumPhotoUrls.length ? (
													<div>
														<Select
															label={mediaText("studioAlbumCover")}
															value={albumCoverChoice}
															onChange={setAlbumCoverChoice}
															options={albumPhotoUrls.map((photoUrl) => ({
																value: photoUrl,
																label: photoUrl.split("/").at(-1) ?? photoUrl,
															}))}
														/>
														<Button
															variant="secondary"
															disabled={
																albumDraft.isNew ||
																albumDraft.external ||
																albumSaving
															}
															onClick={() => void applyAlbumCover()}
														>
															{mediaText("studioAlbumSetCover")}
														</Button>
													</div>
												) : (
													<p className="as-media-album-note">
														{mediaText("studioAlbumNoPhotos")}
													</p>
												)}
											</section>
											{!albumDraft.isNew &&
												albumDraft.photoOrder.length > 0 && (
													<section className="as-media-photo-metadata">
														<header>
															<div>
																<strong>
																	{mediaText("studioPhotoMetadata")}
																</strong>
																<p>
																	{mediaText("studioAlbumPhotos", {
																		count: albumDraft.photoOrder.length,
																	})}
																</p>
															</div>
															<Button
																variant="secondary"
																disabled={albumSaving}
																onClick={() => void savePhotoMetadata()}
															>
																{mediaText("studioSavePhotos")}
															</Button>
														</header>
														<div className="as-media-photo-list">
															{albumDraft.photoOrder.map((name, index) => {
																const metadata = albumDraft.photoMetadata[
																	name
																] ?? {
																	alt: "",
																	title: "",
																	tags: "",
																};
																return (
																	<div
																		className="as-media-photo-row"
																		key={name}
																		data-photo-name={name}
																	>
																		<img
																			src={url(
																				`/images/albums/${encodeURIComponent(albumDraft.id)}/${encodeURIComponent(name)}`,
																			)}
																			alt=""
																		/>
																		<div className="as-media-photo-fields">
																			<Input
																				label={mediaText("studioPhotoTitle")}
																				value={metadata.title}
																				onChange={(title) =>
																					updatePhotoMeta(name, { title })
																				}
																			/>
																			<Input
																				label={mediaText("studioPhotoAlt")}
																				value={metadata.alt}
																				onChange={(alt) =>
																					updatePhotoMeta(name, { alt })
																				}
																			/>
																			<Input
																				label={mediaText("studioPhotoTags")}
																				value={metadata.tags}
																				onChange={(tags) =>
																					updatePhotoMeta(name, { tags })
																				}
																			/>
																		</div>
																		<div className="as-media-photo-actions">
																			<IconButton
																				label={mediaText("studioMovePhotoUp")}
																				disabled={index === 0}
																				icon={
																					<Icon
																						name="chevronDown"
																						size={15}
																						className="ahs-icon-up"
																					/>
																				}
																				onClick={() => movePhoto(index, -1)}
																			/>
																			<IconButton
																				label={mediaText("studioMovePhotoDown")}
																				disabled={
																					index ===
																					albumDraft.photoOrder.length - 1
																				}
																				icon={
																					<Icon name="chevronDown" size={15} />
																				}
																				onClick={() => movePhoto(index, 1)}
																			/>
																		</div>
																	</div>
																);
															})}
														</div>
													</section>
												)}
										</div>
										<footer className="as-media-album-actions">
											<Button
												variant="primary"
												disabled={albumSaving}
												onClick={() => void saveAlbum()}
											>
												{albumSaving
													? mediaText("studioAlbumSaving")
													: mediaText("studioAlbumSave")}
											</Button>
											{!albumDraft.isNew && (
												<Button
													variant="plain"
													prefix={<Icon name="trash" size={15} />}
													onClick={() => void deleteAlbum()}
												>
													{mediaText("studioAlbumDelete")}
												</Button>
											)}
										</footer>
									</>
								) : (
									<div className="as-media-state">
										<Icon name="grid" size={30} />
										<h3>{mediaText("studioAlbumChoose")}</h3>
									</div>
								)}
							</section>
						</div>
					) : view === "trash" ? (
						trash.length === 0 && albumTrash.length === 0 ? (
							<div className="as-media-state">
								<Icon name="trash" size={30} />
								<h3>{mediaText("studioTrashEmpty")}</h3>
								<p>{mediaText("studioTrashEmptyHelp")}</p>
							</div>
						) : (
							<div className="as-media-trash-content">
								<div className="as-media-grid">
									{trash.map((item) => (
										<article
											className="as-media-card"
											key={item.id}
											data-trash-id={item.id}
										>
											<div
												className="as-media-preview as-media-trash-preview"
												aria-hidden="true"
											>
												<Icon name="image" size={30} />
											</div>
											<div className="as-media-card-body">
												<div className="as-media-name-row">
													<strong title={item.name}>{item.name}</strong>
													<span>{item.format.toUpperCase()}</span>
												</div>
												<p>
													{item.albumTitle}
													{` · ${formatBytes(item.size)}`}
												</p>
											</div>
											<footer className="as-media-card-actions">
												<Button
													variant="secondary"
													prefix={<Icon name="history" size={15} />}
													onClick={() => void restoreImage(item)}
												>
													{mediaText("studioRestore")}
												</Button>
											</footer>
										</article>
									))}
								</div>
								{albumTrash.length > 0 && (
									<section className="as-media-album-trash">
										<header>
											<Icon name="folder" size={18} />
											<strong>{mediaText("studioAlbumTrash")}</strong>
											<span>{albumTrash.length}</span>
										</header>
										<div>
											{albumTrash.map((item) => (
												<article key={item.id} data-album-trash-id={item.id}>
													<span>
														<Icon name="grid" size={18} />
													</span>
													<div>
														<strong>{item.title}</strong>
														<small>
															{mediaText("studioAlbumPhotos", {
																count: item.photoCount,
															})}
														</small>
													</div>
													<Button
														variant="secondary"
														prefix={<Icon name="history" size={15} />}
														onClick={() => void restoreAlbum(item)}
													>
														{mediaText("studioAlbumRestore")}
													</Button>
												</article>
											))}
										</div>
									</section>
								)}
							</div>
						)
					) : state === "loading" ? (
						<div className="as-media-state">
							<div className="as-media-loading-grid">
								{["a", "b", "c", "d", "e", "f"].map((key) => (
									<span key={key} />
								))}
							</div>
							<p>{t(Key.asEMediaLoading)}</p>
						</div>
					) : state === "error" ? (
						<div className="as-media-state">
							<Icon name="info" size={30} />
							<h3>{t(Key.asEMediaError)}</h3>
							<Button
								variant="secondary"
								onClick={() => setRetry((value) => value + 1)}
							>
								{t(Key.asLRetry)}
							</Button>
						</div>
					) : filtered.length === 0 ? (
						<div className="as-media-state">
							<Icon name="search" size={30} />
							<h3>{t(Key.asEMediaEmpty)}</h3>
							<p>{t(Key.asEMediaEmptyHelp)}</p>
						</div>
					) : (
						<div className="as-media-grid">
							{filtered.map((asset) => (
								<article
									className="as-media-card"
									key={asset.url}
									data-media-url={asset.url}
								>
									<button
										type="button"
										className="as-media-preview"
										onDoubleClick={() => choose(asset, "insert")}
										onClick={() => choose(asset, "insert")}
										aria-label={t(Key.asEMediaInsertNamed, {
											name: asset.name,
										})}
									>
										<img
											src={url(asset.thumbnail ?? asset.url)}
											alt={asset.alt ?? altFromName(asset.name)}
										/>
									</button>
									<div className="as-media-card-body">
										<div className="as-media-name-row">
											<strong title={asset.name}>
												{asset.title ?? asset.name}
											</strong>
											<span>{asset.format.toUpperCase()}</span>
										</div>
										<p>
											{asset.album}
											{asset.width && asset.height
												? ` · ${asset.width}×${asset.height}`
												: ""}
											{` · ${formatBytes(asset.size)}`}
										</p>
									</div>
									<footer className="as-media-card-actions">
										<Button
											variant="secondary"
											className="as-media-insert-action"
											prefix={<Icon name="plus" size={15} />}
											onClick={() => choose(asset, "insert")}
										>
											{t(Key.asEMediaInsert)}
										</Button>
										<div className="as-media-quick-actions">
											<Button
												variant="plain"
												onClick={() => choose(asset, "cover")}
											>
												{t(Key.asEMediaCover)}
											</Button>
											<IconButton
												label={
													copied === asset.url
														? t(Key.asEMediaCopied)
														: t(Key.asEMediaCopy)
												}
												icon={
													<Icon
														name={copied === asset.url ? "check" : "copy"}
														size={16}
													/>
												}
												onClick={() => void copyPath(asset)}
											/>
											<IconButton
												variant="danger"
												label={mediaText("studioDelete")}
												icon={<Icon name="trash" size={16} />}
												onClick={() => void deleteImage(asset)}
											/>
										</div>
									</footer>
								</article>
							))}
						</div>
					)}
				</div>
				<footer className="as-media-footer">
					<span>
						<Icon name="info" size={15} />
						{view === "trash"
							? mediaText("studioRecoverable")
							: mediaText("studioFileHint")}
					</span>
					<span>{copied ? t(Key.asEMediaCopied) : ""}</span>
				</footer>
			</div>
		</dialog>
	);
}

export default MediaLibrary;
