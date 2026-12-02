import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
	lstat,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, extname, join, resolve } from "node:path";
import sharp, { type Metadata } from "sharp";
import type { ViteDevServer } from "vite";
import {
	createStudioMediaAssetService,
	MAX_ASSET_UPLOAD_BODY,
	StudioMediaAssetError,
	type StudioMediaKind,
} from "./studio-media-assets.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";

const imageExtensions = new Set([
	".avif",
	".bmp",
	".gif",
	".jpeg",
	".jpg",
	".png",
	".svg",
	".tif",
	".tiff",
	".webp",
]);
const uploadFormats = new Map([
	["jpeg", { extension: "jpg", mime: "image/jpeg" }],
	["png", { extension: "png", mime: "image/png" }],
	["webp", { extension: "webp", mime: "image/webp" }],
	["avif", { extension: "avif", mime: "image/avif" }],
	["gif", { extension: "gif", mime: "image/gif" }],
]);
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const MAX_UPLOAD_BODY = 24 * 1024 * 1024;
const MAX_PIXELS = 50_000_000;

function publicRoot(root: string): string {
	return process.env.INKBLOOM_PUBLIC_ROOT?.trim() || join(root, "public");
}

type RawAlbum = Record<string, unknown>;

export interface StudioMediaAsset {
	id: string;
	url: string;
	src: string;
	thumbnail: string;
	alt: string;
	title: string;
	name: string;
	album: string;
	format: string;
	size: number;
	modifiedAt: string;
	albumId: string;
	albumTitle: string;
	tags: string[];
	width?: number;
	height?: number;
}

export interface StudioMediaAlbum {
	id: string;
	title: string;
	description: string;
	cover: string;
	tags: string[];
	photos: StudioMediaAsset[];
}

export interface StudioMediaTarget {
	id: string;
	title: string;
	hidden: boolean;
}

export interface StudioMediaTrashItem {
	id: string;
	name: string;
	url: string;
	albumId: string;
	albumTitle: string;
	format: string;
	size: number;
	deletedAt: string;
}

export interface StudioManagedAlbum {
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
	photoMetadata: Record<string, StudioPhotoMetadata>;
	hash: string;
}

export interface StudioPhotoMetadata {
	alt?: string;
	title?: string;
	tags?: string[];
}

export interface StudioAlbumTrashItem {
	id: string;
	albumId: string;
	title: string;
	photoCount: number;
	deletedAt: string;
}

export interface StudioMediaSnapshot {
	albums: StudioMediaAlbum[];
	assets: StudioMediaAsset[];
	targets: StudioMediaTarget[];
	trash: StudioMediaTrashItem[];
	managedAlbums: StudioManagedAlbum[];
	albumTrash: StudioAlbumTrashItem[];
}

export interface StudioMediaService {
	load: () => Promise<StudioMediaSnapshot>;
	upload: (input: {
		albumId: string;
		fileName: string;
		dataUrl: string;
	}) => Promise<{ snapshot: StudioMediaSnapshot; asset: StudioMediaAsset }>;
	moveToTrash: (url: string) => Promise<StudioMediaSnapshot>;
	restore: (trashId: string) => Promise<StudioMediaSnapshot>;
	createAlbum: (input: AlbumMutationInput) => Promise<{
		snapshot: StudioMediaSnapshot;
		album: StudioManagedAlbum;
	}>;
	updateAlbum: (
		input: AlbumMutationInput & {
			albumId: string;
			expectedHash: string;
			clearPassword?: boolean;
		},
	) => Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }>;
	deleteAlbum: (
		albumId: string,
		expectedHash: string,
	) => Promise<StudioMediaSnapshot>;
	restoreAlbum: (trashId: string) => Promise<StudioMediaSnapshot>;
	setAlbumCover: (
		albumId: string,
		assetUrl: string,
		expectedHash: string,
	) => Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }>;
	updatePhotos: (input: {
		albumId: string;
		expectedHash: string;
		order: string[];
		metadata: Record<string, StudioPhotoMetadata>;
	}) => Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }>;
}

export interface AlbumMutationInput {
	albumId?: string;
	title?: string;
	description?: string;
	date?: string;
	location?: string;
	tags?: string[];
	layout?: "grid" | "masonry";
	columns?: 2 | 3 | 4;
	hidden?: boolean;
	password?: string;
	passwordHint?: string;
}

export class StudioMediaError extends Error {
	readonly status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = "StudioMediaError";
		this.status = status;
	}
}

function record(value: unknown): RawAlbum {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as RawAlbum)
		: {};
}

function stringValue(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value.trim() : fallback;
}

function stringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value
				.filter((entry): entry is string => typeof entry === "string")
				.map((entry) => entry.trim())
				.filter(Boolean)
		: [];
}

function sourceHash(value: string): string {
	return createHash("sha256").update(value, "utf8").digest("hex");
}

function boundedText(value: unknown, max = 4_000): string {
	const text = stringValue(value);
	if (text.length > max)
		throw new StudioMediaError(`文本不能超过 ${max} 个字符`, 422);
	if (/\p{Cc}/u.test(text))
		throw new StudioMediaError("文本不能包含控制字符", 422);
	return text;
}

function albumIdValue(value: unknown): string {
	const id = stringValue(value);
	if (
		!/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,63}$/u.test(id) ||
		id.includes("..") ||
		id.endsWith(".")
	)
		throw new StudioMediaError(
			"相册 ID 只能包含字母、数字、点、下划线或连字符，且不能包含 ..",
			422,
		);
	return id;
}

function albumDate(value: unknown): string {
	const date = stringValue(value) || new Date().toISOString().slice(0, 10);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))
		throw new StudioMediaError("日期格式必须为 YYYY-MM-DD", 422);
	return date;
}

function albumLayout(value: unknown): "grid" | "masonry" {
	if (value === undefined || value === "") return "masonry";
	if (value !== "grid" && value !== "masonry")
		throw new StudioMediaError("相册布局无效", 422);
	return value;
}

function albumColumns(value: unknown): 2 | 3 | 4 {
	const columns = value === undefined || value === "" ? 3 : Number(value);
	if (![2, 3, 4].includes(columns))
		throw new StudioMediaError("相册列数只能为 2、3 或 4", 422);
	return columns as 2 | 3 | 4;
}

function imageTitle(fileName: string): string {
	const base = fileName.replace(/\.[^.]+$/, "");
	const [title] = base.split("_");
	return title || base;
}

function fileNameTags(fileName: string): string[] {
	const base = fileName.replace(/\.[^.]+$/, "");
	return base.split("_").slice(1);
}

async function localAlbum(
	albumRoot: string,
	albumId: string,
	info: RawAlbum,
): Promise<StudioMediaAlbum | null> {
	if (info.hidden === true || info.password) return null;
	if (stringValue(info.mode) === "external") return null;
	const directory = join(albumRoot, albumId);
	const entries = await readdir(directory, { withFileTypes: true });
	const files = entries
		.filter(
			(entry) =>
				entry.isFile() &&
				entry.name !== "info.json" &&
				imageExtensions.has(entry.name.slice(entry.name.lastIndexOf("."))),
		)
		.map((entry) => entry.name)
		.toSorted((a, b) => a.localeCompare(b, "en"));
	if (files.length === 0) return null;
	const albumTitle = stringValue(info.title, albumId);
	const albumTags = stringArray(info.tags);
	const photos = await Promise.all(
		files.map(async (fileName): Promise<StudioMediaAsset> => {
			const title = imageTitle(fileName);
			const src = `/images/albums/${encodeURIComponent(albumId)}/${encodeURIComponent(fileName)}`;
			const metadata = await stat(join(directory, fileName));
			return {
				id: `${albumId}:${fileName}`,
				url: src,
				src,
				thumbnail: src,
				alt: title,
				title,
				name: fileName,
				album: albumTitle,
				format: fileName.slice(fileName.lastIndexOf(".") + 1).toUpperCase(),
				size: metadata.size,
				modifiedAt: metadata.mtime.toISOString(),
				albumId,
				albumTitle,
				tags: [...new Set([...albumTags, ...fileNameTags(fileName)])],
			};
		}),
	);
	const coverFile = files.find((fileName) => /^cover\./i.test(fileName));
	return {
		id: albumId,
		title: albumTitle,
		description: stringValue(info.description),
		cover: coverFile
			? `/images/albums/${encodeURIComponent(albumId)}/${encodeURIComponent(coverFile)}`
			: (photos[0]?.src ?? ""),
		tags: albumTags,
		photos,
	};
}

export async function loadStudioMediaAlbums(
	root: string,
): Promise<StudioMediaAlbum[]> {
	const albumRoot = join(publicRoot(root), "images", "albums");
	let entries: Dirent[] = [];
	try {
		entries = await readdir(albumRoot, { withFileTypes: true });
	} catch {
		return [];
	}
	const albums = await Promise.all(
		entries
			.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
			.map(async (entry): Promise<StudioMediaAlbum | null> => {
				try {
					const info = record(
						JSON.parse(
							await readFile(join(albumRoot, entry.name, "info.json"), "utf8"),
						),
					);
					return localAlbum(albumRoot, entry.name, info);
				} catch {
					return null;
				}
			}),
	);
	return albums
		.filter((album): album is StudioMediaAlbum => album !== null)
		.toSorted((a, b) => a.title.localeCompare(b.title, "en"));
}

async function loadStudioMediaTargets(
	root: string,
): Promise<StudioMediaTarget[]> {
	const albumRoot = join(publicRoot(root), "images", "albums");
	let entries: Dirent[] = [];
	try {
		entries = await readdir(albumRoot, { withFileTypes: true });
	} catch {
		return [];
	}
	const targets = await Promise.all(
		entries
			.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
			.map(async (entry): Promise<StudioMediaTarget | null> => {
				try {
					const info = record(
						JSON.parse(
							await readFile(join(albumRoot, entry.name, "info.json"), "utf8"),
						),
					);
					if (stringValue(info.mode) === "external") return null;
					if (info.hidden === true || stringValue(info.password)) return null;
					return {
						id: entry.name,
						title: stringValue(info.title, entry.name),
						hidden: false,
					};
				} catch {
					return null;
				}
			}),
	);
	return targets
		.filter((target): target is StudioMediaTarget => target !== null)
		.toSorted((a, b) => a.title.localeCompare(b.title, "en"));
}

async function loadManagedAlbums(root: string): Promise<StudioManagedAlbum[]> {
	const albumRoot = join(publicRoot(root), "images", "albums");
	let entries: Dirent[] = [];
	try {
		entries = await readdir(albumRoot, { withFileTypes: true });
	} catch {
		return [];
	}
	const albums = await Promise.all(
		entries
			.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
			.map(async (entry): Promise<StudioManagedAlbum | null> => {
				try {
					const directory = join(albumRoot, entry.name);
					const source = await readFile(join(directory, "info.json"), "utf8");
					const info = record(JSON.parse(source));
					const files = await readdir(directory, { withFileTypes: true });
					const photoNames = files
						.filter(
							(file) =>
								file.isFile() &&
								file.name !== "info.json" &&
								imageExtensions.has(extname(file.name).toLowerCase()),
						)
						.map((file) => file.name)
						.toSorted((a, b) => a.localeCompare(b, "en"));
					const requestedCover = basename(stringValue(info.cover));
					const coverName = photoNames.includes(requestedCover)
						? requestedCover
						: (photoNames.find((name) => /^cover\./i.test(name)) ??
							photoNames[0] ??
							"");
					const candidates = photoNames.filter(
						(name) => name !== coverName && !/^cover\./i.test(name),
					);
					const configuredOrder = stringArray(info.photoOrder);
					const photoOrder = [
						...new Set(
							configuredOrder.filter((name) => candidates.includes(name)),
						),
						...candidates.filter((name) => !configuredOrder.includes(name)),
					];
					const rawMetadata = record(info.photoMetadata);
					const photoMetadata: Record<string, StudioPhotoMetadata> = {};
					for (const name of candidates) {
						const value = record(rawMetadata[name]);
						const metadata: StudioPhotoMetadata = {};
						const alt = stringValue(value.alt);
						const title = stringValue(value.title);
						if (alt) metadata.alt = alt;
						if (title) metadata.title = title;
						if (Array.isArray(value.tags))
							metadata.tags = stringArray(value.tags).slice(0, 50);
						if (Object.keys(metadata).length) photoMetadata[name] = metadata;
					}
					return {
						id: entry.name,
						title: stringValue(info.title, entry.name),
						description: stringValue(info.description),
						date: stringValue(info.date, "1970-01-01"),
						location: stringValue(info.location),
						tags: stringArray(info.tags),
						layout: info.layout === "grid" ? "grid" : "masonry",
						columns:
							info.columns === 2 || info.columns === 4 ? info.columns : 3,
						hidden: info.hidden === true,
						external: stringValue(info.mode) === "external",
						passwordSet: Boolean(stringValue(info.password)),
						passwordHint: stringValue(info.passwordHint),
						cover: coverName
							? `/images/albums/${encodeURIComponent(entry.name)}/${encodeURIComponent(coverName)}`
							: "",
						coverName,
						photoNames,
						photoOrder,
						photoMetadata,
						hash: sourceHash(source),
					};
				} catch {
					return null;
				}
			}),
	);
	return albums
		.filter((album): album is StudioManagedAlbum => album !== null)
		.toSorted((a, b) => a.title.localeCompare(b.title, "en"));
}

async function loadAlbumTrash(root: string): Promise<StudioAlbumTrashItem[]> {
	const trashRoot = join(root, ".studio-trash", "media-albums");
	let entries: Dirent[] = [];
	try {
		entries = await readdir(trashRoot, { withFileTypes: true });
	} catch {
		return [];
	}
	const items = await Promise.all(
		entries
			.filter(
				(entry) => entry.isDirectory() && /^[a-f0-9-]{36}$/i.test(entry.name),
			)
			.map(async (entry): Promise<StudioAlbumTrashItem | null> => {
				try {
					const metadata = record(
						JSON.parse(
							await readFile(join(trashRoot, entry.name, "meta.json"), "utf8"),
						),
					);
					await lstat(join(trashRoot, entry.name, "album", "info.json"));
					return {
						id: entry.name,
						albumId: stringValue(metadata.albumId),
						title: stringValue(metadata.title, stringValue(metadata.albumId)),
						photoCount:
							typeof metadata.photoCount === "number" ? metadata.photoCount : 0,
						deletedAt: stringValue(metadata.deletedAt),
					};
				} catch {
					return null;
				}
			}),
	);
	return items
		.filter((item): item is StudioAlbumTrashItem => item !== null)
		.toSorted((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

async function loadStudioMediaTrash(
	root: string,
): Promise<StudioMediaTrashItem[]> {
	const trashRoot = join(root, ".studio-trash", "media");
	let entries: Dirent[] = [];
	try {
		entries = await readdir(trashRoot, { withFileTypes: true });
	} catch {
		return [];
	}
	const items = await Promise.all(
		entries
			.filter(
				(entry) => entry.isDirectory() && /^[a-f0-9-]{36}$/i.test(entry.name),
			)
			.map(async (entry): Promise<StudioMediaTrashItem | null> => {
				try {
					const metadata = JSON.parse(
						await readFile(join(trashRoot, entry.name, "meta.json"), "utf8"),
					) as Record<string, unknown>;
					const name = stringValue(metadata.name);
					if (!name || basename(name) !== name) return null;
					await lstat(join(trashRoot, entry.name, name));
					return {
						id: entry.name,
						name,
						url: stringValue(metadata.url),
						albumId: stringValue(metadata.albumId),
						albumTitle: stringValue(metadata.albumTitle),
						format: stringValue(
							metadata.format,
							extname(name).slice(1),
						).toUpperCase(),
						size:
							typeof metadata.size === "number" &&
							Number.isFinite(metadata.size)
								? metadata.size
								: 0,
						deletedAt: stringValue(metadata.deletedAt),
					};
				} catch {
					return null;
				}
			}),
	);
	return items
		.filter((item): item is StudioMediaTrashItem => item !== null)
		.toSorted((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

function readJsonBody(
	req: IncomingMessage,
	maxBytes = MAX_UPLOAD_BODY,
): Promise<unknown> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > maxBytes) {
				rejectBody(new StudioMediaError("上传请求超过大小限制", 413));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				rejectBody(new StudioMediaError("请求 JSON 无效", 400));
			}
		});
		req.on("error", rejectBody);
	});
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(payload));
}

function safeImageStem(value: string): string {
	const stem = basename(value, extname(value))
		.normalize("NFKC")
		.replace(/[<>:"/\\|?*]/g, "-")
		.replace(/\p{Cc}/gu, "-")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^[-.]+|[-.]+$/g, "")
		.slice(0, 80);
	return stem || "image";
}

async function existingMediaSnapshot(
	root: string,
): Promise<StudioMediaSnapshot> {
	const [albums, targets, trash, managedAlbums, albumTrash] = await Promise.all(
		[
			loadStudioMediaAlbums(root),
			loadStudioMediaTargets(root),
			loadStudioMediaTrash(root),
			loadManagedAlbums(root),
			loadAlbumTrash(root),
		],
	);
	return {
		albums,
		assets: albums.flatMap((album) => album.photos),
		targets,
		trash,
		managedAlbums,
		albumTrash,
	};
}

export function createStudioMediaService(root: string): StudioMediaService {
	const projectRoot = resolve(root);
	const albumRoot = join(publicRoot(projectRoot), "images", "albums");
	const trashRoot = join(projectRoot, ".studio-trash", "media");
	const albumTrashRoot = join(projectRoot, ".studio-trash", "media-albums");

	async function load(): Promise<StudioMediaSnapshot> {
		return existingMediaSnapshot(projectRoot);
	}

	async function upload(input: {
		albumId: string;
		fileName: string;
		dataUrl: string;
	}): Promise<{ snapshot: StudioMediaSnapshot; asset: StudioMediaAsset }> {
		const targets = await loadStudioMediaTargets(projectRoot);
		const album = targets.find((target) => target.id === input.albumId);
		if (!album) throw new StudioMediaError("目标相册不存在", 404);
		const match =
			/^data:image\/(?:png|jpeg|webp|avif|gif);base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(
				input.dataUrl,
			);
		if (!match)
			throw new StudioMediaError("只接受 JPEG、PNG、WebP、AVIF 或 GIF 图片");
		const encoded = match[1].replace(/\s+/g, "");
		const estimatedBytes = Math.floor((encoded.length * 3) / 4);
		if (estimatedBytes <= 0 || estimatedBytes > MAX_UPLOAD_BYTES)
			throw new StudioMediaError("图片不能超过 16 MB", 413);
		const bytes = Buffer.from(encoded, "base64");
		if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES)
			throw new StudioMediaError("图片不能超过 16 MB", 413);

		let metadata: Metadata;
		try {
			metadata = await sharp(bytes, {
				failOn: "error",
				limitInputPixels: MAX_PIXELS,
			}).metadata();
		} catch {
			throw new StudioMediaError("图片内容无法解码或尺寸过大", 422);
		}
		const format = metadata.format
			? uploadFormats.get(metadata.format)
			: undefined;
		if (!format || !metadata.width || !metadata.height)
			throw new StudioMediaError("不支持的图片格式", 422);

		const stem = safeImageStem(input.fileName);
		const directory = join(albumRoot, album.id);
		let targetPath = "";
		for (let suffix = 1; suffix <= 9999; suffix++) {
			const candidate = join(
				directory,
				suffix === 1
					? `${stem}.${format.extension}`
					: `${stem}-${suffix}.${format.extension}`,
			);
			try {
				await writeFile(candidate, bytes, { flag: "wx", mode: 0o644 });
				targetPath = candidate;
				break;
			} catch (error) {
				if (
					error &&
					typeof error === "object" &&
					"code" in error &&
					error.code === "EEXIST"
				)
					continue;
				throw error;
			}
		}
		if (!targetPath)
			throw new StudioMediaError("同名图片过多，请重命名后重试", 409);

		const snapshot = await load();
		const fileName = basename(targetPath);
		const url = `/images/albums/${encodeURIComponent(album.id)}/${encodeURIComponent(fileName)}`;
		const asset = snapshot.assets.find((item) => item.url === url);
		if (!asset) {
			await rm(targetPath, { force: true });
			throw new StudioMediaError("图片已写入但索引失败", 500);
		}
		return { snapshot, asset };
	}

	async function moveToTrash(url: string): Promise<StudioMediaSnapshot> {
		const snapshot = await load();
		const asset = snapshot.assets.find((item) => item.url === url);
		if (!asset) throw new StudioMediaError("图片不存在或已被移动", 404);
		if (/^cover\./i.test(asset.name))
			throw new StudioMediaError("相册封面不能直接删除，请先上传新封面", 409);
		const source = join(albumRoot, asset.albumId, asset.name);
		const sourceStat = await lstat(source);
		if (!sourceStat.isFile() || sourceStat.isSymbolicLink())
			throw new StudioMediaError("拒绝删除非普通图片文件", 422);
		const id = randomUUID();
		const directory = join(trashRoot, id);
		await mkdir(directory, { recursive: true });
		let moved = false;
		try {
			await rename(source, join(directory, asset.name));
			moved = true;
			await writeFile(
				join(directory, "meta.json"),
				`${JSON.stringify(
					{
						id,
						name: asset.name,
						url: asset.url,
						albumId: asset.albumId,
						albumTitle: asset.albumTitle,
						format: asset.format,
						size: asset.size,
						deletedAt: new Date().toISOString(),
					},
					null,
					2,
				)}\n`,
				"utf8",
			);
		} catch (error) {
			if (moved) {
				try {
					await rename(join(directory, asset.name), source);
					moved = false;
				} catch {
					/* Keep the file inside the trash directory if rollback fails. */
				}
			}
			if (!moved) await rm(directory, { recursive: true, force: true });
			if (error instanceof StudioMediaError) throw error;
			throw new StudioMediaError(
				moved
					? "无法完成媒体回收站记录；图片仍保留在 .studio-trash/media 中"
					: "无法移入媒体回收站",
				500,
			);
		}
		return load();
	}

	async function restore(trashId: string): Promise<StudioMediaSnapshot> {
		if (!/^[a-f0-9-]{36}$/i.test(trashId))
			throw new StudioMediaError("回收站记录无效", 400);
		const directory = join(trashRoot, trashId);
		let metadata: Record<string, unknown>;
		try {
			metadata = JSON.parse(
				await readFile(join(directory, "meta.json"), "utf8"),
			) as Record<string, unknown>;
		} catch {
			throw new StudioMediaError("回收站记录不存在", 404);
		}
		const albumId = stringValue(metadata.albumId);
		const name = stringValue(metadata.name);
		const targets = await loadStudioMediaTargets(projectRoot);
		if (!targets.some((target) => target.id === albumId))
			throw new StudioMediaError("原相册不存在，无法恢复", 409);
		if (!name || basename(name) !== name)
			throw new StudioMediaError("回收站文件名无效", 422);
		const source = join(directory, name);
		const target = join(albumRoot, albumId, name);
		try {
			await lstat(target);
			throw new StudioMediaError("原路径已有同名图片，无法覆盖恢复", 409);
		} catch (error) {
			if (error instanceof StudioMediaError) throw error;
			if (
				!error ||
				typeof error !== "object" ||
				!("code" in error) ||
				error.code !== "ENOENT"
			)
				throw error;
		}
		await rename(source, target);
		await rm(directory, { recursive: true, force: true });
		return load();
	}

	function mergeAlbumInfo(
		input: AlbumMutationInput,
		existing: RawAlbum,
	): RawAlbum {
		const next: RawAlbum = { ...existing };
		if (input.title !== undefined || !stringValue(next.title)) {
			const title = boundedText(input.title, 200);
			if (!title) throw new StudioMediaError("相册标题不能为空", 422);
			next.title = title;
		}
		if (input.description !== undefined)
			next.description = boundedText(input.description, 8_000);
		if (input.date !== undefined) next.date = albumDate(input.date);
		if (input.location !== undefined)
			next.location = boundedText(input.location, 500);
		if (input.tags !== undefined) {
			if (
				!Array.isArray(input.tags) ||
				input.tags.some((tag) => typeof tag !== "string")
			)
				throw new StudioMediaError("标签必须是字符串数组", 422);
			next.tags = [
				...new Set(
					input.tags.map((tag) => boundedText(tag, 80)).filter(Boolean),
				),
			].slice(0, 100);
		}
		if (input.layout !== undefined) next.layout = albumLayout(input.layout);
		if (input.columns !== undefined) next.columns = albumColumns(input.columns);
		if (input.hidden !== undefined) {
			if (typeof input.hidden !== "boolean")
				throw new StudioMediaError("隐藏状态必须是布尔值", 422);
			next.hidden = input.hidden;
		}
		if (input.password !== undefined) {
			const password = boundedText(input.password, 500);
			if (password) next.password = password;
		}
		if (input.passwordHint !== undefined)
			next.passwordHint = boundedText(input.passwordHint, 500);
		return next;
	}

	async function writeAlbumInfo(
		directory: string,
		info: RawAlbum,
		expectedHash?: string,
	): Promise<void> {
		const source = `${JSON.stringify(info, null, 2)}\n`;
		const temporary = join(directory, `.studio-album-${randomUUID()}.tmp`);
		try {
			await writeFile(temporary, source, "utf8");
			if (expectedHash) {
				const current = await readFile(join(directory, "info.json"), "utf8");
				if (sourceHash(current) !== expectedHash)
					throw new StudioMediaError(
						"相册配置已被其他操作修改，请重新载入",
						409,
					);
			}
			await rename(temporary, join(directory, "info.json"));
		} catch (error) {
			await rm(temporary, { force: true });
			throw error;
		}
	}

	async function createAlbum(
		input: AlbumMutationInput,
	): Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }> {
		const id = albumIdValue(input.albumId);
		const managed = await loadManagedAlbums(projectRoot);
		if (managed.some((album) => album.id === id))
			throw new StudioMediaError("相册 ID 已存在", 409);
		const info = mergeAlbumInfo(
			{ ...input, albumId: id },
			{
				title: stringValue(input.title, id),
				description: "",
				date: albumDate(input.date),
				location: "",
				tags: [],
				layout: albumLayout(input.layout),
				columns: albumColumns(input.columns),
				hidden: input.hidden === true,
			},
		);
		const directory = join(albumRoot, id);
		try {
			await mkdir(directory, { recursive: false });
			await writeAlbumInfo(directory, info);
		} catch (error) {
			await rm(directory, { recursive: true, force: true });
			if (error instanceof StudioMediaError) throw error;
			throw new StudioMediaError(
				error instanceof Error ? error.message : "无法创建相册",
				500,
			);
		}
		const snapshot = await load();
		const album = snapshot.managedAlbums.find((entry) => entry.id === id);
		if (!album) {
			await rm(directory, { recursive: true, force: true });
			throw new StudioMediaError("相册创建后索引失败", 500);
		}
		return { snapshot, album };
	}

	async function updateAlbum(
		input: AlbumMutationInput & {
			albumId: string;
			expectedHash: string;
			clearPassword?: boolean;
		},
	): Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }> {
		const id = albumIdValue(input.albumId);
		const managed = (await loadManagedAlbums(projectRoot)).find(
			(album) => album.id === id,
		);
		if (!managed) throw new StudioMediaError("相册不存在", 404);
		if (managed.hash !== input.expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const directory = join(albumRoot, id);
		const source = await readFile(join(directory, "info.json"), "utf8");
		if (sourceHash(source) !== input.expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const current = record(JSON.parse(source));
		const next = mergeAlbumInfo(input, current);
		if (input.clearPassword === true) {
			delete next.password;
			delete next.passwordHint;
		}
		if (input.password === "") delete next.password;
		await writeAlbumInfo(directory, next, input.expectedHash);
		const snapshot = await load();
		const album = snapshot.managedAlbums.find((entry) => entry.id === id);
		if (!album) throw new StudioMediaError("相册更新后索引失败", 500);
		return { snapshot, album };
	}

	async function deleteAlbum(
		albumId: string,
		expectedHash: string,
	): Promise<StudioMediaSnapshot> {
		const id = albumIdValue(albumId);
		const managed = (await loadManagedAlbums(projectRoot)).find(
			(album) => album.id === id,
		);
		if (!managed) throw new StudioMediaError("相册不存在", 404);
		if (managed.hash !== expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const latestInfo = await readFile(join(albumRoot, id, "info.json"), "utf8");
		if (sourceHash(latestInfo) !== expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const trashId = randomUUID();
		const directory = join(albumTrashRoot, trashId);
		const source = join(albumRoot, id);
		await mkdir(directory, { recursive: true });
		let moved = false;
		try {
			await rename(source, join(directory, "album"));
			moved = true;
			await writeFile(
				join(directory, "meta.json"),
				`${JSON.stringify(
					{
						id: trashId,
						albumId: id,
						title: managed.title,
						photoCount: managed.photoNames.length,
						deletedAt: new Date().toISOString(),
					},
					null,
					2,
				)}\n`,
				"utf8",
			);
		} catch (error) {
			if (moved) {
				try {
					await rename(join(directory, "album"), source);
					moved = false;
				} catch {
					/* Keep the entire album inside the trash directory if rollback fails. */
				}
			}
			if (!moved) await rm(directory, { recursive: true, force: true });
			if (error instanceof StudioMediaError) throw error;
			throw new StudioMediaError(
				moved
					? "无法完成相册回收站记录；相册仍保留在 .studio-trash/media-albums 中"
					: "无法将相册移入回收站",
				500,
			);
		}
		return load();
	}

	async function restoreAlbum(trashId: string): Promise<StudioMediaSnapshot> {
		if (!/^[a-f0-9-]{36}$/i.test(trashId))
			throw new StudioMediaError("相册回收站记录无效", 400);
		const directory = join(albumTrashRoot, trashId);
		let metadata: RawAlbum;
		try {
			metadata = record(
				JSON.parse(await readFile(join(directory, "meta.json"), "utf8")),
			);
		} catch {
			throw new StudioMediaError("相册回收站记录不存在", 404);
		}
		const albumId = albumIdValue(metadata.albumId);
		const target = join(albumRoot, albumId);
		try {
			await lstat(target);
			throw new StudioMediaError("原相册目录已存在，无法覆盖恢复", 409);
		} catch (error) {
			if (error instanceof StudioMediaError) throw error;
			if (
				!error ||
				typeof error !== "object" ||
				!("code" in error) ||
				error.code !== "ENOENT"
			)
				throw error;
		}
		await rename(join(directory, "album"), target);
		await rm(directory, { recursive: true, force: true });
		return load();
	}

	async function setAlbumCover(
		albumId: string,
		assetUrl: string,
		expectedHash: string,
	): Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }> {
		const id = albumIdValue(albumId);
		const managed = (await loadManagedAlbums(projectRoot)).find(
			(album) => album.id === id,
		);
		if (!managed) throw new StudioMediaError("相册不存在", 404);
		if (managed.external)
			throw new StudioMediaError("外链相册不能设置本地封面", 409);
		if (managed.hash !== expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const match = /^\/images\/albums\/([^/]+)\/([^/?#]+)$/.exec(assetUrl);
		if (!match) throw new StudioMediaError("封面图片路径无效", 422);
		let sourceAlbum: string;
		let sourceName: string;
		try {
			sourceAlbum = albumIdValue(decodeURIComponent(match[1]));
			sourceName = decodeURIComponent(match[2]);
		} catch {
			throw new StudioMediaError("封面图片路径编码无效", 422);
		}
		if (basename(sourceName) !== sourceName)
			throw new StudioMediaError("封面文件名无效", 422);
		if (
			!uploadFormats.has(
				extname(sourceName).slice(1).toLowerCase() === "jpg"
					? "jpeg"
					: extname(sourceName).slice(1).toLowerCase(),
			)
		)
			throw new StudioMediaError(
				"封面只支持 JPEG、PNG、WebP、AVIF 或 GIF",
				422,
			);
		const sourcePath = join(albumRoot, sourceAlbum, sourceName);
		const sourceStat = await lstat(sourcePath);
		if (!sourceStat.isFile() || sourceStat.isSymbolicLink())
			throw new StudioMediaError("封面来源不是普通图片文件", 422);
		const sourceBytes = await readFile(sourcePath);
		const cover = await sharp(sourceBytes, {
			failOn: "error",
			limitInputPixels: MAX_PIXELS,
		})
			.rotate()
			.resize({
				width: 1_600,
				height: 1_600,
				fit: "inside",
				withoutEnlargement: true,
			})
			.webp({ quality: 88 })
			.toBuffer();
		const targetDirectory = join(albumRoot, id);
		const current = await readFile(join(targetDirectory, "info.json"), "utf8");
		if (sourceHash(current) !== expectedHash)
			throw new StudioMediaError("相册配置已变化，请重新载入", 409);
		const coverName = `cover-${sourceHash(cover.toString("base64")).slice(0, 12)}.webp`;
		if (managed.coverName !== coverName) {
			const target = join(targetDirectory, coverName);
			let created = false;
			try {
				await writeFile(target, cover, { flag: "wx", mode: 0o644 });
				created = true;
			} catch (error) {
				if (
					!error ||
					typeof error !== "object" ||
					!("code" in error) ||
					error.code !== "EEXIST"
				)
					throw new StudioMediaError(
						`无法写入相册封面：${
							error instanceof Error ? error.message : "文件写入失败"
						}`,
						500,
					);
			}
			try {
				await writeAlbumInfo(
					targetDirectory,
					{ ...record(JSON.parse(current)), cover: coverName },
					expectedHash,
				);
			} catch (error) {
				if (created) await rm(target, { force: true });
				throw error;
			}
		}
		const snapshot = await load();
		const album = snapshot.managedAlbums.find((entry) => entry.id === id);
		if (!album) throw new StudioMediaError("封面写入后索引失败", 500);
		return { snapshot, album };
	}

	async function updatePhotos(input: {
		albumId: string;
		expectedHash: string;
		order: string[];
		metadata: Record<string, StudioPhotoMetadata>;
	}): Promise<{ snapshot: StudioMediaSnapshot; album: StudioManagedAlbum }> {
		const id = albumIdValue(input.albumId);
		const managed = (await loadManagedAlbums(projectRoot)).find(
			(album) => album.id === id,
		);
		if (!managed) throw new StudioMediaError("相册不存在", 404);
		if (managed.external)
			throw new StudioMediaError("外链相册不使用本地照片元数据", 409);
		const allowed = new Set(
			managed.photoNames.filter(
				(name) => name !== managed.coverName && !/^cover\./i.test(name),
			),
		);
		if (
			!Array.isArray(input.order) ||
			input.order.length !== allowed.size ||
			new Set(input.order).size !== allowed.size ||
			input.order.some((name) => !allowed.has(name))
		)
			throw new StudioMediaError("照片顺序与相册文件不一致", 422);
		const metadata: Record<string, StudioPhotoMetadata> = {};
		for (const [name, raw] of Object.entries(input.metadata)) {
			if (!allowed.has(name))
				throw new StudioMediaError(`未知照片：${name}`, 422);
			const value = record(raw);
			const next: StudioPhotoMetadata = {};
			const alt = boundedText(value.alt, 500);
			const title = boundedText(value.title, 500);
			if (alt) next.alt = alt;
			if (title) next.title = title;
			if (Array.isArray(value.tags)) {
				next.tags = [
					...new Set(
						value.tags
							.filter((tag): tag is string => typeof tag === "string")
							.map((tag) => boundedText(tag, 80))
							.filter(Boolean),
					),
				].slice(0, 50);
			}
			if (Object.keys(next).length) metadata[name] = next;
		}
		const directory = join(albumRoot, id);
		const source = await readFile(join(directory, "info.json"), "utf8");
		if (sourceHash(source) !== input.expectedHash)
			throw new StudioMediaError("相册配置已被其他操作修改，请重新载入", 409);
		const next = record(JSON.parse(source));
		next.photoOrder = input.order;
		if (Object.keys(metadata).length) next.photoMetadata = metadata;
		else delete next.photoMetadata;
		await writeAlbumInfo(directory, next, input.expectedHash);
		const snapshot = await load();
		const album = snapshot.managedAlbums.find((entry) => entry.id === id);
		if (!album) throw new StudioMediaError("照片信息写入后索引失败", 500);
		return { snapshot, album };
	}

	return {
		load,
		upload,
		moveToTrash,
		restore,
		createAlbum,
		updateAlbum,
		deleteAlbum,
		restoreAlbum,
		setAlbumCover,
		updatePhotos,
	};
}

export function registerStudioMedia(server: ViteDevServer, root: string): void {
	const base = server.config.base.replace(/\/$/, "");
	const mediaBase = `${base}/__studio/media`;
	const service = createStudioMediaService(root);
	const assetService = createStudioMediaAssetService(root);
	server.middlewares.use(`${base}/__studio/media/`, async (req, res) => {
		if (
			!isLoopbackStudioRequest(req) ||
			!isSameLoopbackOrigin(req, req.headers.origin)
		) {
			res.statusCode = 403;
			res.end();
			return;
		}
		const rawRoute = (req.url ?? "/").split("?")[0];
		const route =
			(rawRoute.startsWith(mediaBase)
				? rawRoute.slice(mediaBase.length)
				: rawRoute
			).replace(/\/+$/, "") || "/";
		try {
			if (req.method === "GET" && route === "/") {
				sendJson(res, 200, await service.load());
				return;
			}
			if (req.method === "GET" && route === "/assets") {
				const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");
				const rawKind = requestUrl.searchParams.get("kind");
				if (rawKind && !["image", "video", "audio"].includes(rawKind)) {
					sendJson(res, 400, { error: "媒体类型无效" });
					return;
				}
				sendJson(res, 200, {
					assets: await assetService.list(
						rawKind ? (rawKind as StudioMediaKind) : undefined,
					),
				});
				return;
			}
			if (req.method === "POST") {
				if (
					typeof req.headers["content-type"] !== "string" ||
					!req.headers["content-type"]
						.toLowerCase()
						.startsWith("application/json")
				) {
					sendJson(res, 415, { error: "请求必须使用 application/json" });
					return;
				}
				const body = record(
					await readJsonBody(
						req,
						route === "/assets/upload"
							? MAX_ASSET_UPLOAD_BODY
							: MAX_UPLOAD_BODY,
					),
				);
				if (route === "/assets/upload") {
					const kind = stringValue(body.kind);
					if (!["image", "video", "audio"].includes(kind))
						throw new StudioMediaAssetError("媒体类型无效", 400);
					sendJson(res, 200, {
						asset: await assetService.upload({
							kind: kind as StudioMediaKind,
							fileName: stringValue(body.fileName),
							dataUrl: stringValue(body.dataUrl),
						}),
					});
					return;
				}
				if (route === "/upload") {
					const result = await service.upload({
						albumId: stringValue(body.albumId),
						fileName: stringValue(body.fileName),
						dataUrl: stringValue(body.dataUrl),
					});
					sendJson(res, 200, result);
					return;
				}
				if (route === "/delete") {
					sendJson(res, 200, {
						snapshot: await service.moveToTrash(stringValue(body.url)),
					});
					return;
				}
				if (route === "/restore") {
					sendJson(res, 200, {
						snapshot: await service.restore(stringValue(body.trashId)),
					});
					return;
				}
				if (route === "/albums/create" || route === "/albums/update") {
					const mutation: AlbumMutationInput = {
						albumId: stringValue(body.albumId),
						title: typeof body.title === "string" ? body.title : undefined,
						description:
							typeof body.description === "string"
								? body.description
								: undefined,
						date: typeof body.date === "string" ? body.date : undefined,
						location:
							typeof body.location === "string" ? body.location : undefined,
						tags: Array.isArray(body.tags)
							? body.tags.filter(
									(tag): tag is string => typeof tag === "string",
								)
							: undefined,
						layout:
							body.layout === "grid" || body.layout === "masonry"
								? body.layout
								: undefined,
						columns:
							body.columns === 2 || body.columns === 3 || body.columns === 4
								? body.columns
								: undefined,
						hidden: typeof body.hidden === "boolean" ? body.hidden : undefined,
						password:
							typeof body.password === "string" ? body.password : undefined,
						passwordHint:
							typeof body.passwordHint === "string"
								? body.passwordHint
								: undefined,
					};
					if (route === "/albums/create") {
						sendJson(res, 200, await service.createAlbum(mutation));
						return;
					}
					sendJson(
						res,
						200,
						await service.updateAlbum({
							...mutation,
							albumId: stringValue(body.albumId),
							expectedHash: stringValue(body.expectedHash),
							clearPassword: body.clearPassword === true,
						}),
					);
					return;
				}
				if (route === "/albums/delete") {
					sendJson(res, 200, {
						snapshot: await service.deleteAlbum(
							stringValue(body.albumId),
							stringValue(body.expectedHash),
						),
					});
					return;
				}
				if (route === "/albums/restore") {
					sendJson(res, 200, {
						snapshot: await service.restoreAlbum(stringValue(body.trashId)),
					});
					return;
				}
				if (route === "/albums/cover") {
					sendJson(
						res,
						200,
						await service.setAlbumCover(
							stringValue(body.albumId),
							stringValue(body.url),
							stringValue(body.expectedHash),
						),
					);
					return;
				}
				if (route === "/photos/update") {
					const metadata: Record<string, StudioPhotoMetadata> = {};
					for (const [name, value] of Object.entries(record(body.metadata))) {
						const entry = record(value);
						metadata[name] = {
							alt: typeof entry.alt === "string" ? entry.alt : undefined,
							title: typeof entry.title === "string" ? entry.title : undefined,
							tags: Array.isArray(entry.tags)
								? entry.tags.filter(
										(tag): tag is string => typeof tag === "string",
									)
								: undefined,
						};
					}
					sendJson(
						res,
						200,
						await service.updatePhotos({
							albumId: stringValue(body.albumId),
							expectedHash: stringValue(body.expectedHash),
							order: Array.isArray(body.order)
								? body.order.filter(
										(name): name is string => typeof name === "string",
									)
								: [],
							metadata,
						}),
					);
					return;
				}
			}
			sendJson(res, req.method === "POST" ? 404 : 405, {
				error: "不支持的媒体操作",
			});
		} catch (error) {
			const status =
				error instanceof StudioMediaError ||
				error instanceof StudioMediaAssetError
					? error.status
					: 500;
			sendJson(res, status, {
				error: error instanceof Error ? error.message : "媒体操作失败",
			});
		}
	});
}
