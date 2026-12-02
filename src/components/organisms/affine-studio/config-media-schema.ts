import type { StudioMediaKind } from "@/integration/studio-media-assets";
import type { SiteConfigDomainId } from "./site-config-model";

export interface ConfigMediaFieldDescriptor {
	domain: SiteConfigDomainId;
	path: string;
	kind: StudioMediaKind;
	multiple?: boolean;
}

/**
 * Media semantics that cannot be inferred safely from a field name alone.
 * This registry is additive: upstream fields with self-describing names get a
 * useful fallback, while ambiguous fields opt into an explicit descriptor.
 */
export const configMediaFieldDescriptors: readonly ConfigMediaFieldDescriptor[] =
	[
		{ domain: "site", path: "ogImage", kind: "image" },
		{
			domain: "site",
			path: "banner.src.desktop",
			kind: "image",
			multiple: true,
		},
		{
			domain: "site",
			path: "banner.src.mobile",
			kind: "image",
			multiple: true,
		},
		{ domain: "site", path: "favicon[].src", kind: "image" },
		{ domain: "profile", path: "avatar", kind: "image" },
		{ domain: "music", path: "tracks[].cover", kind: "image" },
		{ domain: "music", path: "tracks[].source", kind: "audio" },
	];

const acceptByKind: Record<StudioMediaKind, string> = {
	image: "image/jpeg,image/png,image/webp,image/avif,image/gif",
	video: "video/mp4,video/webm",
	audio:
		"audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac,.mp3,.wav,.ogg,.m4a,.flac",
};

export function configMediaDescriptor(
	domain: SiteConfigDomainId,
	path: string,
): ConfigMediaFieldDescriptor | undefined {
	const normalizedPath = path.replace(/\[\d+\]/g, "[]");
	return configMediaFieldDescriptors.find(
		(descriptor) =>
			descriptor.domain === domain && descriptor.path === normalizedPath,
	);
}

export function configMediaKind(
	domain: SiteConfigDomainId,
	path: string,
): StudioMediaKind {
	const explicit = configMediaDescriptor(domain, path);
	if (explicit) return explicit.kind;
	const normalized = path.split(".").at(-1)?.toLowerCase() ?? "";
	if (
		/(?:avatar|image|cover|poster|thumbnail|ogimage|banner|wallpaper)/.test(
			normalized,
		)
	)
		return "image";
	if (/(?:video|movie|clip)/.test(normalized)) return "video";
	if (/(?:audio|sound|tracksource)/.test(normalized)) return "audio";
	return "image";
}

export function configMediaAccept(kind: StudioMediaKind): string {
	return acceptByKind[kind];
}

export function configMediaLabel(kind: StudioMediaKind): string {
	return kind === "image" ? "图片" : kind === "video" ? "视频" : "音频";
}
