import { parse, stringify } from "yaml";
import type { StudioDocument, StudioLicenseOverride } from "./types";

const frontmatterPattern = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export type FrontmatterData = Record<string, unknown>;

export function frontmatterBody(frontmatter?: string): string {
	if (!frontmatter) return "";
	const match = frontmatterPattern.exec(frontmatter);
	if (match) return match[1];
	return frontmatter
		.replace(/^---\r?\n/, "")
		.replace(/\r?\n---\s*$/, "")
		.trimEnd();
}

export function parseFrontmatterData(frontmatter?: string): FrontmatterData {
	const body = frontmatterBody(frontmatter);
	if (!body.trim()) return {};
	try {
		const parsed: unknown = parse(body);
		if (
			parsed &&
			typeof parsed === "object" &&
			!Array.isArray(parsed) &&
			!(parsed instanceof Date)
		)
			return parsed as FrontmatterData;
	} catch {
		/* Invalid YAML remains intact until the author repairs the source. */
	}
	return {};
}

const text = (value: unknown): string | undefined =>
	typeof value === "string" && value.trim() ? value.trim() : undefined;

const boolean = (value: unknown): boolean | undefined =>
	typeof value === "boolean" ? value : undefined;

function dateInput(value: unknown): string | undefined {
	if (value instanceof Date) return value.toISOString().slice(0, 16);
	if (typeof value !== "string" || !value.trim()) return undefined;
	const candidate = value.trim().replace(" ", "T");
	if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return `${candidate}T00:00`;
	return candidate.slice(0, 16);
}

function numberInput(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim()) {
		const number = Number(value);
		return Number.isFinite(number) ? number : undefined;
	}
	return undefined;
}

function licenseValue(
	value: unknown,
): string | StudioLicenseOverride | undefined {
	if (typeof value === "string") return value;
	if (value && typeof value === "object" && !Array.isArray(value))
		return value as StudioLicenseOverride;
	return undefined;
}

export function metadataFromFrontmatter(frontmatter?: string): {
	data: FrontmatterData;
	metadata: Partial<StudioDocument>;
} {
	const data = parseFrontmatterData(frontmatter);
	return {
		data,
		metadata: {
			title: text(data.title),
			tags: Array.isArray(data.tags)
				? data.tags.map((tag) => String(tag))
				: [],
			status: data.draft === true ? "draft" : "published",
			pinned: boolean(data.pinned) ?? false,
			published: dateInput(data.published),
			publishedAt: dateInput(data.publishedAt),
			updated: dateInput(data.updated),
			description: text(data.description) ?? "",
			image: text(data.image) ?? "",
			series: text(data.series) ?? "",
			seriesOrder: numberInput(data.seriesOrder),
			comment: boolean(data.comment) ?? true,
			encrypted: boolean(data.encrypted) ?? false,
			passwordHint: text(data.passwordHint) ?? "",
			permalink: text(data.permalink) ?? "",
			alias: text(data.alias) ?? "",
			lang: text(data.lang) ?? "",
			license: licenseValue(data.license),
			hideHomeContent: boolean(data.hideHomeContent) ?? true,
		},
	};
}

export function hasStoredPassword(document: StudioDocument): boolean {
	const data =
		document.frontmatterData ?? parseFrontmatterData(document.frontmatter);
	return typeof data.password === "string" && data.password.length > 0;
}

function normalizedLicense(
	value: StudioDocument["license"],
): StudioLicenseOverride | undefined {
	if (!value) return undefined;
	if (typeof value === "string") return { name: value };
	return value;
}

export function licenseObject(document: StudioDocument): StudioLicenseOverride {
	return normalizedLicense(document.license) ?? {};
}

export function licenseAuthor(document: StudioDocument): {
	name: string;
	url: string;
} {
	const author = licenseObject(document).author;
	if (typeof author === "string") return { name: author, url: "" };
	return {
		name: typeof author?.name === "string" ? author.name : "",
		url: typeof author?.url === "string" ? author.url : "",
	};
}

function setOrDelete(
	data: FrontmatterData,
	key: string,
	value: unknown,
	removeWhen: (candidate: unknown) => boolean,
) {
	if (removeWhen(value)) delete data[key];
	else data[key] = value;
}

export function serializePostFrontmatter(document: StudioDocument): string {
	const data: FrontmatterData = {
		...(document.frontmatterData ?? parseFrontmatterData(document.frontmatter)),
	};
	if (document.title.trim()) data.title = document.title;
	data.category = document.category;
	data.tags = document.tags;
	data.draft = document.status === "draft";
	data.pinned = document.pinned === true;
	data.comment = document.comment !== false;
	data.hideHomeContent = document.hideHomeContent !== false;
	if (document.encrypted) {
		data.encrypted = true;
		if (document.password !== undefined && document.password.length > 0)
			data.password = document.password;
	} else {
		delete data.encrypted;
		delete data.password;
	}
	setOrDelete(
		data,
		"published",
		document.published?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"publishedAt",
		document.publishedAt?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"updated",
		document.updated?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"description",
		document.description?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"image",
		document.image?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"series",
		document.series?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"seriesOrder",
		document.seriesOrder,
		(value) => value === undefined || value === null,
	);
	setOrDelete(
		data,
		"passwordHint",
		document.passwordHint?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"permalink",
		document.permalink?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"alias",
		document.alias?.trim() || undefined,
		(value) => !value,
	);
	setOrDelete(
		data,
		"lang",
		document.lang?.trim() || undefined,
		(value) => !value,
	);
	const license = normalizedLicense(document.license);
	if (license && Object.keys(license).length) data.license = license;
	else delete data.license;
	const yaml = stringify(data, { lineWidth: 0, indent: 2 }).trimEnd();
	return `---\n${yaml}\n---`;
}

export function withSerializedFrontmatter(
	document: StudioDocument,
): StudioDocument {
	const frontmatter = serializePostFrontmatter(document);
	return {
		...document,
		frontmatter,
		frontmatterData: parseFrontmatterData(frontmatter),
	};
}

export function publicFrontmatter(frontmatter?: string): string | undefined {
	if (!frontmatter) return undefined;
	const data = { ...parseFrontmatterData(frontmatter) };
	delete data.password;
	const yaml = stringify(data, { lineWidth: 0, indent: 2 }).trimEnd();
	return yaml ? `---\n${yaml}\n---` : undefined;
}

export function replaceSourceFrontmatter(
	source: string,
	frontmatter: string,
): string {
	const closing = /^---\r?\n[\s\S]*?\r?\n---/.exec(source);
	if (closing) return `${frontmatter}${source.slice(closing[0].length)}`;
	return `${frontmatter}\n\n${source}`;
}
