import { url } from "@utils/url-utils";
import { siteConfig } from "@/config/siteConfig";
import { STUDIO_DATE_LOCALE } from "./studio-locale";

export const repositoryFileUrl = (path: string): string =>
	url(`/studio/files/${path ? `?path=${encodeURIComponent(path)}` : ""}`);

export const commitUrl = (sha?: string, path?: string): string =>
	url(
		`/studio/history/${
			sha || path
				? `?${new URLSearchParams({
						...(sha ? { commit: sha } : {}),
						...(path ? { path } : {}),
					})}`
				: ""
		}`,
	);

export const repositoryReadUrl = (
	path: string,
	action?: "raw" | "download",
): string =>
	url(
		`/__studio/repository/?${new URLSearchParams({
			path,
			...(action ? { [action]: "1" } : {}),
		})}`,
	);

export function gitDate(value: string, compact = false): string {
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "—";
	return new Intl.DateTimeFormat(STUDIO_DATE_LOCALE, {
		timeZone: siteConfig.timeZone,
		year: "numeric",
		month: "short",
		day: "numeric",
		...(compact ? {} : { hour: "2-digit", minute: "2-digit", hour12: false }),
	}).format(date);
}

export function gitDateShort(value: string): string {
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "—";
	const datePart = new Intl.DateTimeFormat("en-CA", {
		timeZone: siteConfig.timeZone,
		month: "2-digit",
		day: "2-digit",
	}).format(date);
	const timePart = new Intl.DateTimeFormat("en-GB", {
		timeZone: siteConfig.timeZone,
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).format(date);
	return `${datePart} ${timePart}`;
}

export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return "—";
	if (bytes < 1024) return `${bytes} B`;
	const units = ["KB", "MB", "GB"] as const;
	let value = bytes / 1024;
	let index = 0;
	while (value >= 1024 && index < units.length - 1) {
		value /= 1024;
		index += 1;
	}
	return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function downloadGitText(
	source: string,
	name: string,
	raw = false,
): void {
	const objectUrl = URL.createObjectURL(
		new Blob([source], { type: "text/plain;charset=utf-8" }),
	);
	if (raw) window.open(objectUrl, "_blank", "noopener,noreferrer");
	else {
		const anchor = document.createElement("a");
		anchor.href = objectUrl;
		anchor.download = name;
		anchor.click();
	}
	setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function writerUrlForRepositoryPath(path: string): string | null {
	const routes = [
		{
			pattern: /^src\/content\/posts\/(.+)\.(?:md|mdx)$/,
			prefix: "",
			kind: "post",
		},
		{
			pattern: /^src\/content\/moments\/(.+)\.md$/,
			prefix: "moment:",
			kind: "moment",
		},
		{
			pattern: /^src\/content\/series\/(.+)\.md$/,
			prefix: "series:",
			kind: "series",
		},
		{
			pattern: /^src\/content\/spec\/(.+)\.md$/,
			prefix: "page:",
			kind: "page",
		},
	] as const;
	for (const route of routes) {
		const match = route.pattern.exec(path);
		if (!match) continue;
		const slug = match[1].replace(/\/index$/, "");
		return url(
			`/studio/write/?${new URLSearchParams({
				doc: `${route.prefix}${slug}`,
				kind: route.kind,
			})}`,
		);
	}
	return null;
}
