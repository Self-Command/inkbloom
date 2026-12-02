import { url } from "@utils/url-utils";
import type {
	StudioInsertAsset,
	StudioMediaKind,
} from "@/integration/studio-media-assets";

export const configMediaLimits: Record<StudioMediaKind, number> = {
	image: 16 * 1024 * 1024,
	video: 100 * 1024 * 1024,
	audio: 32 * 1024 * 1024,
};

function mimeMatchesKind(file: File, kind: StudioMediaKind): boolean {
	if (!file.type) return true;
	return file.type.startsWith(`${kind === "audio" ? "audio" : kind}/`);
}

export function readConfigMediaFile(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error("无法读取所选媒体文件"));
		reader.onload = () => {
			if (typeof reader.result !== "string")
				reject(new Error("无法读取所选媒体文件"));
			else resolve(reader.result);
		};
		reader.readAsDataURL(file);
	});
}

export async function uploadConfigMedia(
	file: File,
	kind: StudioMediaKind,
	fetcher: typeof fetch = fetch,
): Promise<StudioInsertAsset> {
	if (file.size > configMediaLimits[kind])
		throw new Error(
			`文件超过 ${Math.round(configMediaLimits[kind] / 1024 / 1024)} MB 限制`,
		);
	if (!mimeMatchesKind(file, kind))
		throw new Error(
			`所选文件不是${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}`,
		);
	const dataUrl = await readConfigMediaFile(file);
	const response = await fetcher(url("/__studio/media/assets/upload"), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ kind, fileName: file.name, dataUrl }),
	});
	const payload = (await response.json().catch(() => ({}))) as {
		asset?: StudioInsertAsset;
		error?: string | { message?: string };
	};
	if (!response.ok || !payload.asset) {
		const message =
			typeof payload.error === "string"
				? payload.error
				: payload.error?.message;
		throw new Error(message || `上传失败（${response.status}）`);
	}
	return payload.asset;
}

export async function loadConfigMediaAssets(
	kind: StudioMediaKind,
	fetcher: typeof fetch = fetch,
): Promise<StudioInsertAsset[]> {
	const response = await fetcher(
		url(`/__studio/media/assets?kind=${encodeURIComponent(kind)}`),
		{ headers: { Accept: "application/json" }, cache: "no-store" },
	);
	if (!response.ok) throw new Error(`媒体库读取失败（${response.status}）`);
	const payload = (await response.json().catch(() => ({}))) as {
		assets?: StudioInsertAsset[];
	};
	return Array.isArray(payload.assets) ? payload.assets : [];
}
