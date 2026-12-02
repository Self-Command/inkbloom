import { stringify } from "yaml";
import type { StudioContentKind, StudioDocument } from "./types";
import {
	type FrontmatterData,
	parseFrontmatterData,
} from "./post-metadata";

export interface MomentImage {
	src: string;
	alt: string;
}

const stringValue = (value: unknown): string =>
	typeof value === "string" ? value : "";

const boolValue = (value: unknown): boolean | undefined =>
	typeof value === "boolean" ? value : undefined;

const dateValue = (value: unknown): string | undefined => {
	if (value instanceof Date) return value.toISOString().slice(0, 16);
	if (typeof value !== "string" || !value.trim()) return undefined;
	const candidate = value.trim().replace(" ", "T");
	if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return `${candidate}T00:00`;
	return candidate.slice(0, 16);
};

const momentImages = (value: unknown): MomentImage[] => {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry) => {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
		const item = entry as Record<string, unknown>;
		return [{ src: stringValue(item.src), alt: stringValue(item.alt) }];
	});
};

export function contentFrontmatterData(
	document: StudioDocument,
): FrontmatterData {
	return {
		...(document.frontmatterData ??
			parseFrontmatterData(document.frontmatter)),
	};
}

export function contentMetadataFromFrontmatter(
	kind: StudioContentKind,
	frontmatter?: string,
): {
	data: FrontmatterData;
	metadata: Partial<StudioDocument>;
	tags?: string[];
	images?: MomentImage[];
} {
	const data = parseFrontmatterData(frontmatter);
	const tags = Array.isArray(data.tags)
		? data.tags.filter((tag): tag is string => typeof tag === "string")
		: undefined;
	if (kind === "moment") {
		return {
			data,
			metadata: {
				status: data.draft === true ? "draft" : "published",
				pinned: boolValue(data.pinned) ?? false,
				published: dateValue(data.published),
				encrypted: boolValue(data.encrypted) ?? false,
				passwordHint: stringValue(data.passwordHint),
			},
			tags,
			images: momentImages(data.images),
		};
	}
	if (kind === "series") {
		return {
			data,
			metadata: {
				title: stringValue(data.title) || undefined,
				description: stringValue(data.description),
				category: stringValue(data.defaultCategory),
			},
			tags,
		};
	}
	return {
		data,
		metadata: {
			title: stringValue(data.title) || undefined,
			description: stringValue(data.description),
		},
		tags,
	};
}

export function serializeContentFrontmatter(
	kind: StudioContentKind,
	data: FrontmatterData,
): string {
	const next: FrontmatterData = {};
	for (const [key, value] of Object.entries(data)) {
		if (value === undefined) continue;
		if (key === "tags" && Array.isArray(value) && value.length === 0) continue;
		if (key === "images" && Array.isArray(value) && value.length === 0)
			continue;
		next[key] = value;
	}
	if (kind === "moment" && Array.isArray(next.images)) {
		const images = momentImages(next.images)
			.map((image) => ({ ...image, src: image.src.trim() }))
			.filter((image) => image.src);
		if (images.length) next.images = images;
		else delete next.images;
	}
	const yaml = stringify(next, { lineWidth: 0, indent: 2 }).trimEnd();
	return yaml ? `---\n${yaml}\n---` : "";
}

export function withSerializedContentMetadata(
	document: StudioDocument,
	patch: FrontmatterData = {},
): StudioDocument {
	const kind = document.kind ?? "post";
	if (kind === "post") {
		return {
			...document,
			...patch,
			frontmatterData: {
				...contentFrontmatterData(document),
				...patch,
			},
			frontmatter: serializeContentFrontmatter(kind, {
				...contentFrontmatterData(document),
				...patch,
			}),
		};
	}
	const data = { ...contentFrontmatterData(document), ...patch };
	const metadata: Partial<StudioDocument> = {};
	if (kind === "moment") {
		metadata.status = data.draft === true ? "draft" : "published";
		metadata.pinned = boolValue(data.pinned) ?? false;
		metadata.published = dateValue(data.published);
		metadata.encrypted = boolValue(data.encrypted) ?? false;
		metadata.passwordHint = stringValue(data.passwordHint);
	} else if (kind === "series") {
		metadata.title = stringValue(data.title) || document.title;
		metadata.category = stringValue(data.defaultCategory);
		metadata.description = stringValue(data.description);
	} else {
		metadata.title = stringValue(data.title) || document.title;
		metadata.description = stringValue(data.description);
	}
	const tags = Array.isArray(data.tags)
		? data.tags.filter((tag): tag is string => typeof tag === "string")
		: document.tags;
	return {
		...document,
		...metadata,
		tags,
		frontmatter: serializeContentFrontmatter(kind, data),
		frontmatterData: data,
	};
}

export function momentImagesFromDocument(
	document: StudioDocument,
): MomentImage[] {
	return momentImages(contentFrontmatterData(document).images);
}

export function serializeDocumentForKind(document: StudioDocument): StudioDocument {
	const kind = document.kind ?? "post";
	return kind === "post"
		? document
		: withSerializedContentMetadata(document);
}
