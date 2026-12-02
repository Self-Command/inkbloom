import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
	lstat,
	mkdir,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import sharp, { type Metadata } from "sharp";

export const studioMediaKinds = ["image", "video", "audio"] as const;
export type StudioMediaKind = (typeof studioMediaKinds)[number];

export interface StudioInsertAsset {
	id: string;
	url: string;
	kind: StudioMediaKind;
	mime: string;
	name: string;
	size: number;
	extension: string;
	modifiedAt: string;
	width?: number;
	height?: number;
}

export interface StudioMediaAssetService {
	list: (kind?: StudioMediaKind) => Promise<StudioInsertAsset[]>;
	upload: (input: {
		kind: StudioMediaKind;
		fileName: string;
		dataUrl: string;
	}) => Promise<StudioInsertAsset>;
}

export type StudioMediaAssetLimits = Record<StudioMediaKind, number>;

export class StudioMediaAssetError extends Error {
	readonly status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = "StudioMediaAssetError";
		this.status = status;
	}
}

const defaultLimits: StudioMediaAssetLimits = {
	image: 16 * 1024 * 1024,
	video: 100 * 1024 * 1024,
	audio: 32 * 1024 * 1024,
};

export const MAX_ASSET_UPLOAD_BODY: number =
	Math.ceil((defaultLimits.video * 4) / 3) + 4 * 1024 * 1024;

interface AssetFormat {
	extension: string;
	mime: string;
	aliases: readonly string[];
}

const imageFormats = new Map([
	["jpeg", { extension: "jpg", mime: "image/jpeg", aliases: ["image/jpg"] }],
	["png", { extension: "png", mime: "image/png", aliases: [] }],
	["webp", { extension: "webp", mime: "image/webp", aliases: [] }],
	["avif", { extension: "avif", mime: "image/avif", aliases: [] }],
	["gif", { extension: "gif", mime: "image/gif", aliases: [] }],
] satisfies Array<[string, AssetFormat]>);

const videoFormats = {
	mp4: {
		extension: "mp4",
		mime: "video/mp4",
		aliases: ["video/x-m4v", "application/mp4"],
	},
	webm: {
		extension: "webm",
		mime: "video/webm",
		aliases: ["video/x-webm"],
	},
} satisfies Record<string, AssetFormat>;

const audioFormats = {
	mp3: {
		extension: "mp3",
		mime: "audio/mpeg",
		aliases: ["audio/mp3", "audio/x-mp3"],
	},
	wav: {
		extension: "wav",
		mime: "audio/wav",
		aliases: ["audio/x-wav", "audio/wave"],
	},
	ogg: {
		extension: "ogg",
		mime: "audio/ogg",
		aliases: ["application/ogg"],
	},
	m4a: {
		extension: "m4a",
		mime: "audio/mp4",
		aliases: ["audio/x-m4a", "audio/m4a"],
	},
	flac: {
		extension: "flac",
		mime: "audio/flac",
		aliases: ["audio/x-flac"],
	},
} satisfies Record<string, AssetFormat>;

const allFormats = [
	...imageFormats.values(),
	...Object.values(videoFormats),
	...Object.values(audioFormats),
];
const extensionKinds = new Map<string, StudioMediaKind>([
	...[...imageFormats.values()].map(
		(format) => [format.extension, "image"] as const,
	),
	...Object.values(videoFormats).map(
		(format) => [format.extension, "video"] as const,
	),
	...Object.values(audioFormats).map(
		(format) => [format.extension, "audio"] as const,
	),
]);
const videoBrands = new Set([
	"isom",
	"iso2",
	"iso4",
	"iso5",
	"iso6",
	"mp41",
	"mp42",
	"M4V ",
	"avc1",
	"dash",
]);

function isStudioMediaKind(value: unknown): value is StudioMediaKind {
	return (
		typeof value === "string" &&
		(studioMediaKinds as readonly string[]).includes(value)
	);
}

function safeDisplayName(value: unknown, fallback: string): string {
	const normalized =
		typeof value === "string"
			? value.normalize("NFKC").replaceAll("\\", "/")
			: "";
	const leaf = basename(normalized)
		.replace(/[<>:"/\\|?*]/g, "-")
		.replace(/\p{Cc}/gu, "-")
		.replace(/\s+/g, " ")
		.replace(/^[-. ]+|[-. ]+$/g, "")
		.slice(0, 160);
	return leaf || fallback;
}

function parseDataUrl(value: string): { mime: string; bytes: Buffer } {
	const match =
		/^data:([\w.+-]+\/[\w.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(value);
	if (!match)
		throw new StudioMediaAssetError("上传内容必须是 base64 data URL", 400);
	const encoded = match[2].replace(/\s+/g, "");
	const estimated = Math.floor((encoded.length * 3) / 4);
	if (estimated <= 0) throw new StudioMediaAssetError("上传内容为空", 422);
	const bytes = Buffer.from(encoded, "base64");
	if (!bytes.length) throw new StudioMediaAssetError("上传内容为空", 422);
	return { mime: match[1].toLowerCase(), bytes };
}

function mp4Brand(bytes: Buffer): string {
	if (bytes.length < 12 || bytes.subarray(4, 8).toString("ascii") !== "ftyp")
		return "";
	return bytes.subarray(8, 12).toString("ascii");
}

function detectVideo(bytes: Buffer): AssetFormat | null {
	const brand = mp4Brand(bytes);
	if (videoBrands.has(brand)) return videoFormats.mp4;
	if (
		bytes.length >= 4 &&
		bytes[0] === 0x1a &&
		bytes[1] === 0x45 &&
		bytes[2] === 0xdf &&
		bytes[3] === 0xa3
	)
		return videoFormats.webm;
	return null;
}

function detectAudio(bytes: Buffer): AssetFormat | null {
	if (bytes.subarray(0, 3).toString("ascii") === "ID3") return audioFormats.mp3;
	if (
		bytes.length >= 4 &&
		bytes[0] === 0xff &&
		(bytes[1] & 0xe0) === 0xe0 &&
		(bytes[1] & 0x18) !== 0x08 &&
		(bytes[1] & 0x06) !== 0 &&
		(bytes[2] & 0xf0) !== 0xf0 &&
		(bytes[3] & 0x03) !== 0x03
	)
		return audioFormats.mp3;
	if (
		bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
		bytes.subarray(8, 12).toString("ascii") === "WAVE"
	)
		return audioFormats.wav;
	if (bytes.subarray(0, 4).toString("ascii") === "OggS")
		return audioFormats.ogg;
	if (
		["M4A ", "M4B "].includes(mp4Brand(bytes)) ||
		(bytes.subarray(4, 8).toString("ascii") === "ftyp" &&
			bytes.subarray(8, 11).toString("ascii") === "M4A")
	)
		return audioFormats.m4a;
	if (bytes.subarray(0, 4).toString("ascii") === "fLaC")
		return audioFormats.flac;
	return null;
}

async function detectAsset(
	kind: StudioMediaKind,
	bytes: Buffer,
): Promise<{ format: AssetFormat; width?: number; height?: number }> {
	if (kind === "image") {
		let metadata: Metadata;
		try {
			metadata = await sharp(bytes, {
				failOn: "error",
				limitInputPixels: 50_000_000,
			}).metadata();
		} catch {
			throw new StudioMediaAssetError("图片内容无法解码或尺寸过大", 422);
		}
		const format = metadata.format
			? imageFormats.get(metadata.format)
			: undefined;
		if (!format || !metadata.width || !metadata.height)
			throw new StudioMediaAssetError(
				"只接受 JPEG、PNG、WebP、AVIF 或 GIF 图片",
				422,
			);
		return {
			format,
			width: metadata.width,
			height: metadata.height,
		};
	}
	const format = kind === "video" ? detectVideo(bytes) : detectAudio(bytes);
	if (!format)
		throw new StudioMediaAssetError(
			kind === "video"
				? "只接受 MP4 或 WebM 视频"
				: "只接受 MP3、WAV、OGG、M4A 或 FLAC 音频",
			422,
		);
	return { format };
}

function mimeAllowed(format: AssetFormat, mime: string): boolean {
	return mime === format.mime || format.aliases.includes(mime);
}

function formatForExtension(extension: string): AssetFormat | undefined {
	return allFormats.find((format) => format.extension === extension);
}

interface AssetMetadata {
	id: string;
	kind: StudioMediaKind;
	name: string;
	mime: string;
	createdAt: string;
	width?: number;
	height?: number;
}

export function createStudioMediaAssetService(
	root: string,
	overrides: Partial<StudioMediaAssetLimits> = {},
): StudioMediaAssetService {
	const projectRoot = resolve(root);
	const publicRoot =
		process.env.INKBLOOM_PUBLIC_ROOT?.trim() || join(projectRoot, "public");
	const uploadRoot = join(publicRoot, "assets", "uploads");
	const limits: StudioMediaAssetLimits = { ...defaultLimits, ...overrides };

	async function list(kind?: StudioMediaKind): Promise<StudioInsertAsset[]> {
		if (kind !== undefined && !isStudioMediaKind(kind))
			throw new StudioMediaAssetError("媒体类型无效", 400);
		const kinds = kind ? [kind] : [...studioMediaKinds];
		const assets: StudioInsertAsset[] = [];
		for (const current of kinds) {
			const directory = join(uploadRoot, current);
			let entries: Dirent[];
			try {
				entries = await readdir(directory, { withFileTypes: true });
			} catch (error) {
				if (
					error &&
					typeof error === "object" &&
					"code" in error &&
					error.code === "ENOENT"
				)
					continue;
				throw error;
			}
			for (const entry of entries) {
				if (!entry.isFile()) continue;
				const extension = extname(entry.name).slice(1).toLowerCase();
				if (!extension || extensionKinds.get(extension) !== current) continue;
				if (!/^[a-f0-9-]{36}\./i.test(entry.name)) continue;
				const id = entry.name.slice(0, 36);
				const fullPath = join(directory, entry.name);
				const details = await lstat(fullPath);
				if (!details.isFile() || details.isSymbolicLink()) continue;
				let metadata: Partial<AssetMetadata> = {};
				try {
					metadata = JSON.parse(
						await readFile(join(directory, `${id}.meta.json`), "utf8"),
					) as Partial<AssetMetadata>;
				} catch {
					/* A legacy file without metadata remains listable. */
				}
				const format = formatForExtension(extension);
				if (!format) continue;
				assets.push({
					id,
					url: `/assets/uploads/${current}/${encodeURIComponent(entry.name)}`,
					kind: current,
					mime: format.mime,
					name:
						typeof metadata.name === "string" && metadata.name.trim()
							? metadata.name
							: entry.name,
					size: details.size,
					extension,
					modifiedAt: details.mtime.toISOString(),
					...(typeof metadata.width === "number"
						? { width: metadata.width }
						: {}),
					...(typeof metadata.height === "number"
						? { height: metadata.height }
						: {}),
				});
			}
		}
		return assets.toSorted((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
	}

	async function upload(input: {
		kind: StudioMediaKind;
		fileName: string;
		dataUrl: string;
	}): Promise<StudioInsertAsset> {
		if (!isStudioMediaKind(input.kind))
			throw new StudioMediaAssetError("媒体类型无效", 400);
		const { mime, bytes } = parseDataUrl(input.dataUrl);
		const limit = limits[input.kind];
		if (bytes.length > limit)
			throw new StudioMediaAssetError(
				`文件超过 ${Math.floor(limit / (1024 * 1024))} MB 限制`,
				413,
			);
		let detected: Awaited<ReturnType<typeof detectAsset>>;
		try {
			detected = await detectAsset(input.kind, bytes);
		} catch (error) {
			if (error instanceof StudioMediaAssetError) throw error;
			throw new StudioMediaAssetError("文件内容无效", 422);
		}
		if (!mimeAllowed(detected.format, mime))
			throw new StudioMediaAssetError("文件 MIME 与真实内容不一致", 422);

		const id = randomUUID();
		const extension = detected.format.extension;
		const directory = join(uploadRoot, input.kind);
		const fileName = `${id}.${extension}`;
		const target = join(directory, fileName);
		const displayName = safeDisplayName(input.fileName, fileName);
		const metadata: AssetMetadata = {
			id,
			kind: input.kind,
			name: displayName,
			mime: detected.format.mime,
			createdAt: new Date().toISOString(),
			...(detected.width ? { width: detected.width } : {}),
			...(detected.height ? { height: detected.height } : {}),
		};
		await mkdir(directory, { recursive: true });
		await writeFile(target, bytes, { flag: "wx", mode: 0o644 });
		try {
			await writeFile(
				join(directory, `${id}.meta.json`),
				`${JSON.stringify(metadata, null, 2)}\n`,
				{ flag: "wx", mode: 0o644 },
			);
		} catch (error) {
			await rm(target, { force: true });
			throw error;
		}
		const details = await lstat(target);
		return {
			id,
			url: `/assets/uploads/${input.kind}/${encodeURIComponent(fileName)}`,
			kind: input.kind,
			mime: detected.format.mime,
			name: displayName,
			size: details.size,
			extension,
			modifiedAt: details.mtime.toISOString(),
			...(detected.width ? { width: detected.width } : {}),
			...(detected.height ? { height: detected.height } : {}),
		};
	}

	return { list, upload };
}
