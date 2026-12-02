/** Server/build-only adapter. Source data belongs to Shirone, not to the donor. */
import { createHash } from "node:crypto";
import { contentCapabilitiesFor } from "./content-models";
import { metadataFromFrontmatter } from "./post-metadata";
import type { StudioDocument, StudioFile } from "./types";

const posts = import.meta.glob("../../../content/posts/**/*.{md,mdx}", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;
const moments = import.meta.glob("../../../content/moments/*.md", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;
const series = import.meta.glob("../../../content/series/*.md", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;
const pages = import.meta.glob("../../../content/spec/*.{md,mdx}", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;
const configFiles = import.meta.glob(
	"../../../config/{siteConfig,profileConfig,navBarConfig,fontConfig}.ts",
	{ query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const footerHtml = import.meta.glob("../../../config/FooterConfig.html", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;

const frontmatterPattern = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const sha256 = (value: string) =>
	createHash("sha256").update(value).digest("hex");
const isoDate = (value: unknown): string => {
	const date = new Date(String(value ?? "2026-11-29"));
	return Number.isFinite(date.getTime())
		? date.toISOString()
		: new Date("2026-11-29").toISOString();
};
const excerptFrom = (markdown: string): string =>
	markdown
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[#>*_`~|]/g, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 68);
export function loadStudioRepository(): {
	documents: StudioDocument[];
	files: StudioFile[];
} {
	const documents: StudioDocument[] = [];
	const files: StudioFile[] = [];
	for (const [path, raw] of Object.entries(posts)) {
		const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
		const { data, metadata } = metadataFromFrontmatter(match?.[0]);
		const sourcePath = path.split("/posts/")[1];
		const slug = sourcePath.replace(/\.mdx?$/, "").replace(/\/index$/, "");
		documents.push({
			id: slug,
			kind: "post",
			collection: "posts",
			sourcePath: `src/content/posts/${sourcePath}`,
			sourceHash: sha256(raw),
			capabilities: contentCapabilitiesFor("post"),
			slug,
			title: metadata.title ?? slug,
			markdown: raw.slice(match?.[0].length ?? 0),
			category: typeof data.category === "string" ? data.category : "",
			tags: Array.isArray(data.tags)
				? data.tags.filter((tag): tag is string => typeof tag === "string")
				: [],
			updatedAt: new Date(
				String(data.updated ?? data.published ?? "2026-11-29"),
			).toISOString(),
			status: data.draft === true ? "draft" : "published",
			...metadata,
			frontmatter: match?.[0].trimEnd(),
			frontmatterData: data,
			format: sourcePath.endsWith(".mdx") ? "mdx" : "markdown",
		});
		files.push({
			path: `src/content/posts/${sourcePath}`,
			content: raw,
			kind: "markdown",
			size: new TextEncoder().encode(raw).length,
		});
	}
	for (const [path, raw] of Object.entries(moments)) {
		const match = frontmatterPattern.exec(raw);
		const { data, metadata } = metadataFromFrontmatter(match?.[0]);
		const sourcePath = path.split("/moments/")[1];
		const stem = sourcePath.replace(/\.md$/, "");
		const markdown = raw.slice(match?.[0].length ?? 0);
		documents.push({
			...metadata,
			id: `moment:${stem}`,
			kind: "moment",
			collection: "moments",
			sourcePath: `src/content/moments/${sourcePath}`,
			sourceHash: sha256(raw),
			capabilities: contentCapabilitiesFor("moment"),
			slug: `moments/${stem}`,
			title: excerptFrom(markdown).slice(0, 42) || stem,
			markdown,
			category: "",
			tags: Array.isArray(data.tags)
				? data.tags.filter((tag): tag is string => typeof tag === "string")
				: [],
			updatedAt: isoDate(data.updated ?? data.published),
			status: data.draft === true ? "draft" : "published",
			frontmatter: match?.[0].trimEnd(),
			frontmatterData: data,
			format: "markdown",
		});
		files.push({
			path: `src/content/moments/${sourcePath}`,
			content: raw,
			kind: "markdown",
			size: new TextEncoder().encode(raw).length,
		});
	}
	for (const [path, raw] of Object.entries(series)) {
		const match = frontmatterPattern.exec(raw);
		const { data, metadata } = metadataFromFrontmatter(match?.[0]);
		const sourcePath = path.split("/series/")[1];
		const stem = sourcePath.replace(/\.md$/, "");
		documents.push({
			...metadata,
			id: `series:${stem}`,
			kind: "series",
			collection: "series",
			sourcePath: `src/content/series/${sourcePath}`,
			sourceHash: sha256(raw),
			capabilities: contentCapabilitiesFor("series"),
			slug: `series/${stem}`,
			title: metadata.title ?? stem,
			markdown: raw.slice(match?.[0].length ?? 0),
			category:
				typeof data.defaultCategory === "string" ? data.defaultCategory : "",
			tags: Array.isArray(data.tags)
				? data.tags.filter((tag): tag is string => typeof tag === "string")
				: [],
			updatedAt: isoDate(data.updated ?? data.published),
			status: data.draft === true ? "draft" : "published",
			frontmatter: match?.[0].trimEnd(),
			frontmatterData: data,
			format: "markdown",
		});
		files.push({
			path: `src/content/series/${sourcePath}`,
			content: raw,
			kind: "markdown",
			size: new TextEncoder().encode(raw).length,
		});
	}
	for (const [path, raw] of Object.entries(pages)) {
		const match = frontmatterPattern.exec(raw);
		const { data, metadata } = metadataFromFrontmatter(match?.[0]);
		const sourcePath = path.split("/spec/")[1];
		const stem = sourcePath.replace(/\.mdx?$/, "").replace(/\/index$/, "");
		const markdown = raw.slice(match?.[0].length ?? 0);
		const heading = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim();
		documents.push({
			...metadata,
			id: `page:${stem}`,
			kind: "page",
			collection: "spec",
			sourcePath: `src/content/spec/${sourcePath}`,
			sourceHash: sha256(raw),
			capabilities: contentCapabilitiesFor("page"),
			slug: stem,
			title: metadata.title ?? heading ?? stem,
			markdown,
			category: typeof data.category === "string" ? data.category : "",
			tags: Array.isArray(data.tags)
				? data.tags.filter((tag): tag is string => typeof tag === "string")
				: [],
			updatedAt: isoDate(data.updated ?? data.published),
			status: data.draft === true ? "draft" : "published",
			frontmatter: match?.[0].trimEnd(),
			frontmatterData: data,
			format: sourcePath.endsWith(".mdx") ? "mdx" : "markdown",
		});
		files.push({
			path: `src/content/spec/${sourcePath}`,
			content: raw,
			kind: "markdown",
			size: new TextEncoder().encode(raw).length,
		});
	}
	for (const [path, content] of Object.entries(configFiles))
		files.push({
			path: `src/config/${path.split("/").at(-1)}`,
			content,
			kind: "config",
			size: new TextEncoder().encode(content).length,
		});
	for (const [, content] of Object.entries(footerHtml))
		files.push({
			path: "src/config/FooterConfig.html",
			content,
			kind: "config",
			size: new TextEncoder().encode(content).length,
		});
	documents.sort((a, b) =>
		a.slug === "guide"
			? -1
			: b.slug === "guide"
				? 1
				: a.title.localeCompare(b.title),
	);
	return { documents, files };
}
