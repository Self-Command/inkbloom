import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { ViteDevServer } from "vite";
import { isMap, parseDocument } from "yaml";
import {
	permalinkFormatIssue,
	type SiteConfigDomainId,
	type SiteConfigFileState,
	type SiteConfigPatch,
	siteConfigDomainDefinition,
	siteConfigDomainIds,
} from "../components/organisms/affine-studio/site-config-model.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";

const execFileAsync = promisify(execFile);
const MAX_BODY_BYTES = 2_000_000;
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);

export class StudioSiteConfigError extends Error {
	readonly code:
		| "invalid-request"
		| "invalid-domain"
		| "invalid-config"
		| "hash-conflict"
		| "write-failed"
		| "sync-failed";
	readonly status: number;

	constructor(
		code:
			| "invalid-request"
			| "invalid-domain"
			| "invalid-config"
			| "hash-conflict"
			| "write-failed"
			| "sync-failed",
		message: string,
		status: number,
	) {
		super(message);
		this.name = "StudioSiteConfigError";
		this.code = code;
		this.status = status;
	}
}

export interface StudioSiteConfigSnapshot {
	domains: SiteConfigFileState[];
}

export interface StudioSiteConfigWriteResult extends SiteConfigFileState {
	synced: boolean;
}

interface StudioSiteConfigOptions {
	contentRoot?: string;
	sync?: () => Promise<void>;
}

interface ConfigSchemaNode {
	type?: string;
	properties?: Record<string, ConfigSchemaNode>;
	additionalProperties?: boolean | ConfigSchemaNode;
	anyOf?: ConfigSchemaNode[];
	items?: ConfigSchemaNode;
}

export interface StudioSiteConfigService {
	load: () => Promise<StudioSiteConfigSnapshot>;
	write: (input: {
		domain: SiteConfigDomainId;
		patch: SiteConfigPatch;
		expectedHash: string;
	}) => Promise<StudioSiteConfigWriteResult>;
}

const hash = (source: string) =>
	createHash("sha256").update(source, "utf8").digest("hex");

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function fail(message: string): never {
	throw new StudioSiteConfigError("invalid-config", message, 422);
}

function hasControlCharacter(value: string): boolean {
	for (const character of value) {
		const code = character.codePointAt(0) ?? 0;
		if (code < 32 || code === 127) return true;
	}
	return false;
}

function assertAllowedKeys(
	value: Record<string, unknown>,
	_allowed: readonly string[],
	path: string,
): void {
	// The allowlist documents fields with first-class editors. It is deliberately
	// not a write allowlist: Inkbloom upgrades may add fields before Studio ships a
	// matching control, and silently rejecting those fields would make the CMS
	// version-coupled. Unknown JSON/YAML values remain safe because they are
	// checked structurally below and patched through the YAML document API.
	for (const key of Object.keys(value)) {
		if (forbiddenKeys.has(key)) fail(`${path}.${key} 是不可接受的字段`);
		if (!key.trim() || key.length > 200 || hasControlCharacter(key))
			fail(`${path} 包含无效字段名`);
	}
}

function objectValue(
	value: unknown,
	path: string,
	allowed: readonly string[],
): Record<string, unknown> {
	if (!isRecord(value)) fail(`${path} 必须是对象`);
	assertAllowedKeys(value, allowed, path);
	return value;
}

function stringValue(
	value: unknown,
	path: string,
	options: {
		required?: boolean;
		max?: number;
		url?: boolean;
		localPath?: boolean;
	} = {},
): void {
	if (typeof value !== "string") fail(`${path} 必须是文本`);
	if (options.required && !value.trim()) fail(`${path} 不能为空`);
	if (value.length > (options.max ?? 100_000)) fail(`${path} 过长`);
	if (options.url && value.trim() && !webUrl(value))
		fail(`${path} 必须是 HTTP(S) 地址`);
	if (options.localPath && value.trim() && !localPathOrUrl(value))
		fail(`${path} 必须是本地路径或 HTTP(S) 地址`);
}

function booleanValue(value: unknown, path: string): void {
	if (typeof value !== "boolean") fail(`${path} 必须是布尔值`);
}

function numberValue(
	value: unknown,
	path: string,
	options: { min?: number; max?: number; integer?: boolean } = {},
): void {
	if (
		typeof value !== "number" ||
		!Number.isFinite(value) ||
		(options.integer && !Number.isInteger(value)) ||
		(options.min !== undefined && value < options.min) ||
		(options.max !== undefined && value > options.max)
	)
		fail(`${path} 超出允许范围`);
}

function enumValue(
	value: unknown,
	path: string,
	values: readonly string[],
): void {
	if (typeof value !== "string" || !values.includes(value))
		fail(`${path} 必须是 ${values.join(" / ")} 之一`);
}

function arrayValue(value: unknown, path: string, max = 100): unknown[] {
	if (!Array.isArray(value)) fail(`${path} 必须是数组`);
	if (value.length > max) fail(`${path} 最多允许 ${max} 项`);
	return value;
}

function stringArray(value: unknown, path: string, max = 100): void {
	for (const [index, entry] of arrayValue(value, path, max).entries())
		stringValue(entry, `${path}[${index}]`, { max: 10_000 });
}

function webUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return ["http:", "https:"].includes(url.protocol);
	} catch {
		return false;
	}
}

function localPathOrUrl(value: string): boolean {
	if (
		value.startsWith("/") ||
		value.startsWith("#") ||
		value.startsWith("./") ||
		value.startsWith("../") ||
		value.startsWith("assets/") ||
		value.startsWith("images/")
	)
		return true;
	return webUrl(value);
}

function validateFavicons(value: unknown): void {
	const favicons = arrayValue(value, "site.favicon", 20);
	for (const [index, entry] of favicons.entries()) {
		const path = `site.favicon[${index}]`;
		const favicon = objectValue(entry, path, ["src", "theme", "sizes"]);
		if (!("src" in favicon)) fail(`${path}.src 不能为空`);
		stringValue(favicon.src, `${path}.src`, {
			required: true,
			max: 2_000,
			localPath: true,
		});
		if ("theme" in favicon)
			enumValue(favicon.theme, `${path}.theme`, ["light", "dark"]);
		if ("sizes" in favicon) {
			stringValue(favicon.sizes, `${path}.sizes`, { max: 200 });
			if (
				typeof favicon.sizes === "string" &&
				favicon.sizes.trim() &&
				!/^(?:any|\d{1,4}x\d{1,4}(?:\s+\d{1,4}x\d{1,4})*)$/.test(
					favicon.sizes.trim(),
				)
			)
				fail(`${path}.sizes 必须是 any 或空格分隔的宽x高尺寸`);
		}
	}
}

function validateSite(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		[
			"site",
			"base",
			"title",
			"subtitle",
			"ogImage",
			"topAppBar",
			"displaySettings",
			"lang",
			"timeZone",
			"themeColor",
			"wallpaperMode",
			"texture",
			"banner",
			"imageOptimization",
			"toc",
			"progressIndicator",
			"favicon",
		],
		"site",
	);
	for (const key of ["site"] as const)
		if (key in value)
			stringValue(value[key], `site.${key}`, { required: true, url: true });
	for (const key of ["base", "title", "subtitle", "ogImage"] as const)
		if (key in value) stringValue(value[key], `site.${key}`, { max: 20_000 });
	if ("favicon" in value) validateFavicons(value.favicon);
	if ("lang" in value)
		enumValue(value.lang, "site.lang", [
			"en",
			"zh_CN",
			"zh_TW",
			"ja",
			"ko",
			"es",
			"th",
			"vi",
			"tr",
			"id",
		]);
	if ("timeZone" in value)
		stringValue(value.timeZone, "site.timeZone", { required: true, max: 200 });
	if ("topAppBar" in value) {
		const topAppBar = objectValue(value.topAppBar, "site.topAppBar", [
			"contentAlign",
		]);
		if ("contentAlign" in topAppBar)
			enumValue(topAppBar.contentAlign, "site.topAppBar.contentAlign", [
				"left",
				"center",
			]);
	}
	if ("displaySettings" in value) {
		const display = objectValue(value.displaySettings, "site.displaySettings", [
			"colorStyle",
			"colorSpec",
			"wallpaperMode",
			"layoutMode",
			"reduceMotion",
			"texture",
		]);
		for (const [key, entry] of Object.entries(display))
			booleanValue(entry, `site.displaySettings.${key}`);
	}
	if ("themeColor" in value) {
		const theme = objectValue(value.themeColor, "site.themeColor", [
			"hue",
			"fixed",
			"style",
			"spec",
		]);
		if ("hue" in theme)
			numberValue(theme.hue, "site.themeColor.hue", { min: 0, max: 360 });
		if ("fixed" in theme) booleanValue(theme.fixed, "site.themeColor.fixed");
		if ("style" in theme)
			enumValue(theme.style, "site.themeColor.style", [
				"tonalSpot",
				"vibrant",
				"content",
				"expressive",
				"rainbow",
				"fruitSalad",
				"monochrome",
				"neutral",
				"fidelity",
			]);
		if ("spec" in theme)
			enumValue(theme.spec, "site.themeColor.spec", ["2021", "2025"]);
	}
	if ("wallpaperMode" in value) {
		const wallpaper = objectValue(value.wallpaperMode, "site.wallpaperMode", [
			"defaultMode",
		]);
		if ("defaultMode" in wallpaper)
			enumValue(wallpaper.defaultMode, "site.wallpaperMode.defaultMode", [
				"banner",
				"none",
			]);
	}
	if ("texture" in value && typeof value.texture !== "boolean") {
		const texture = objectValue(value.texture, "site.texture", [
			"enable",
			"defaultPreset",
			"defaultOpacity",
			"allowMotion",
		]);
		if ("enable" in texture)
			booleanValue(texture.enable, "site.texture.enable");
		if ("defaultPreset" in texture)
			enumValue(texture.defaultPreset, "site.texture.defaultPreset", [
				"none",
				"starlight",
				"cyber-dots",
				"topography",
				"geometric",
				"sakura",
			]);
		if ("defaultOpacity" in texture)
			numberValue(texture.defaultOpacity, "site.texture.defaultOpacity", {
				min: 0,
				max: 1,
			});
		if ("allowMotion" in texture)
			booleanValue(texture.allowMotion, "site.texture.allowMotion");
	}
	if ("banner" in value) {
		const banner = objectValue(value.banner, "site.banner", [
			"src",
			"position",
			"dim",
			"homeText",
			"carousel",
			"waves",
		]);
		if ("src" in banner) {
			const src = objectValue(banner.src, "site.banner.src", [
				"desktop",
				"mobile",
			]);
			for (const side of ["desktop", "mobile"] as const) {
				if (!(side in src)) continue;
				const source = src[side];
				if (Array.isArray(source)) {
					stringArray(source, `site.banner.src.${side}`, 20);
					continue;
				}
				const themed = objectValue(source, `site.banner.src.${side}`, [
					"light",
					"dark",
				]);
				for (const theme of ["light", "dark"] as const)
					if (theme in themed)
						stringArray(themed[theme], `site.banner.src.${side}.${theme}`, 20);
			}
		}
		if ("position" in banner)
			enumValue(banner.position, "site.banner.position", [
				"top",
				"center",
				"bottom",
			]);
		if ("dim" in banner) {
			const dim = objectValue(banner.dim, "site.banner.dim", [
				"enable",
				"opacity",
			]);
			if ("enable" in dim) booleanValue(dim.enable, "site.banner.dim.enable");
			if ("opacity" in dim)
				numberValue(dim.opacity, "site.banner.dim.opacity", {
					min: 0,
					max: 1,
				});
		}
		if ("homeText" in banner) {
			const homeText = objectValue(banner.homeText, "site.banner.homeText", [
				"enable",
				"title",
				"subtitle",
				"typewriter",
			]);
			if ("enable" in homeText)
				booleanValue(homeText.enable, "site.banner.homeText.enable");
			if ("title" in homeText)
				stringValue(homeText.title, "site.banner.homeText.title", {
					max: 10_000,
				});
			if ("subtitle" in homeText) {
				if (Array.isArray(homeText.subtitle))
					stringArray(homeText.subtitle, "site.banner.homeText.subtitle", 20);
				else stringValue(homeText.subtitle, "site.banner.homeText.subtitle");
			}
			if ("typewriter" in homeText) {
				const typewriter = objectValue(
					homeText.typewriter,
					"site.banner.homeText.typewriter",
					["enable", "speed", "deleteSpeed", "pauseTime", "loop"],
				);
				if ("enable" in typewriter)
					booleanValue(
						typewriter.enable,
						"site.banner.homeText.typewriter.enable",
					);
				for (const key of ["speed", "deleteSpeed", "pauseTime"] as const)
					if (key in typewriter)
						numberValue(
							typewriter[key],
							`site.banner.homeText.typewriter.${key}`,
							{
								min: 0,
								max: 60_000,
								integer: true,
							},
						);
				if ("loop" in typewriter)
					booleanValue(typewriter.loop, "site.banner.homeText.typewriter.loop");
			}
		}
		if ("carousel" in banner) {
			const carousel = objectValue(banner.carousel, "site.banner.carousel", [
				"enable",
				"interval",
				"fadeDuration",
				"animation",
			]);
			if ("enable" in carousel)
				booleanValue(carousel.enable, "site.banner.carousel.enable");
			if ("interval" in carousel)
				numberValue(carousel.interval, "site.banner.carousel.interval", {
					min: 3_000,
					max: 120_000,
					integer: true,
				});
			if ("fadeDuration" in carousel)
				numberValue(
					carousel.fadeDuration,
					"site.banner.carousel.fadeDuration",
					{
						min: 0,
						max: 10_000,
						integer: true,
					},
				);
			if ("animation" in carousel)
				enumValue(carousel.animation, "site.banner.carousel.animation", [
					"ken-burns",
					"zoom-in",
					"zoom-out",
					"pan-left",
					"pan-right",
					"none",
				]);
		}
		if ("waves" in banner) {
			const waves = objectValue(banner.waves, "site.banner.waves", ["enable"]);
			if ("enable" in waves)
				booleanValue(waves.enable, "site.banner.waves.enable");
		}
	}
	if ("toc" in value) {
		const toc = objectValue(value.toc, "site.toc", ["enable", "depth"]);
		if ("enable" in toc) booleanValue(toc.enable, "site.toc.enable");
		if ("depth" in toc)
			enumValue(String(toc.depth), "site.toc.depth", ["1", "2", "3"]);
	}
	if ("progressIndicator" in value) {
		const progress = objectValue(
			value.progressIndicator,
			"site.progressIndicator",
			["style"],
		);
		if ("style" in progress)
			enumValue(progress.style, "site.progressIndicator.style", [
				"dual",
				"single",
			]);
	}
	if ("imageOptimization" in value) {
		const image = objectValue(
			value.imageOptimization,
			"site.imageOptimization",
			["noReferrerDomains"],
		);
		if ("noReferrerDomains" in image)
			stringArray(
				image.noReferrerDomains,
				"site.imageOptimization.noReferrerDomains",
			);
	}
	if ("favicon" in value) {
		for (const [index, entry] of arrayValue(
			value.favicon,
			"site.favicon",
			20,
		).entries()) {
			const favicon = objectValue(entry, `site.favicon[${index}]`, [
				"src",
				"theme",
				"sizes",
			]);
			if ("src" in favicon)
				stringValue(favicon.src, `site.favicon[${index}].src`, {
					required: true,
					localPath: true,
				});
			if ("theme" in favicon)
				enumValue(favicon.theme, `site.favicon[${index}].theme`, [
					"light",
					"dark",
				]);
			if ("sizes" in favicon)
				stringValue(favicon.sizes, `site.favicon[${index}].sizes`);
		}
	}
}

function validateProfile(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["avatar", "name", "bio", "links"], "profile");
	if ("avatar" in value)
		stringValue(value.avatar, "profile.avatar", { localPath: true });
	if ("name" in value)
		stringValue(value.name, "profile.name", { required: true, max: 500 });
	if ("bio" in value) stringValue(value.bio, "profile.bio", { max: 20_000 });
	if ("links" in value) {
		for (const [index, entry] of arrayValue(
			value.links,
			"profile.links",
			30,
		).entries()) {
			const link = objectValue(entry, `profile.links[${index}]`, [
				"name",
				"url",
				"icon",
			]);
			for (const key of ["name", "icon"] as const)
				if (key in link)
					stringValue(link[key], `profile.links[${index}].${key}`, {
						required: key === "name",
					});
			if ("url" in link)
				stringValue(link.url, `profile.links[${index}].url`, {
					required: true,
					localPath: true,
				});
		}
	}
}

function validateNavigationLink(value: unknown, path: string, depth = 0): void {
	if (depth > 3) fail(`${path} 层级过深`);
	const link = objectValue(value, path, [
		"preset",
		"name",
		"url",
		"icon",
		"pageKey",
		"external",
		"children",
	]);
	if (!("preset" in link) && !("name" in link))
		fail(`${path} 必须填写名称或内置预设`);
	for (const key of ["preset", "name", "icon", "pageKey"] as const)
		if (key in link)
			stringValue(link[key], `${path}.${key}`, {
				required: key === "preset" || key === "name",
				max: 500,
			});
	if ("url" in link)
		stringValue(link.url, `${path}.url`, { localPath: true, max: 20_000 });
	if ("external" in link) booleanValue(link.external, `${path}.external`);
	if ("children" in link)
		for (const [index, child] of arrayValue(
			link.children,
			`${path}.children`,
			30,
		).entries())
			validateNavigationLink(child, `${path}.children[${index}]`, depth + 1);
}

function validateNavigation(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["links"], "navigation");
	if ("links" in value)
		for (const [index, link] of arrayValue(
			value.links,
			"navigation.links",
			60,
		).entries())
			validateNavigationLink(link, `navigation.links[${index}]`);
}

const sidebarWidgetTypes = [
	"profile",
	"categories",
	"tags",
	"series",
	"announcement",
	"stats",
	"calendar",
	"toc",
	"music",
] as const;
const sidebarPages = [
	"notFound",
	"home",
	"archive",
	"friends",
	"moments",
	"anime",
	"compass",
	"skills",
	"projects",
	"devices",
	"games",
	"timeline",
	"albums",
	"about",
	"categories",
	"tags",
	"series",
	"rss",
	"atom",
	"post",
] as const;

function validateSidebar(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "arrangement", "side", "components"],
		"sidebar",
	);
	if ("enable" in value) booleanValue(value.enable, "sidebar.enable");
	if ("arrangement" in value)
		enumValue(value.arrangement, "sidebar.arrangement", ["single", "dual"]);
	if ("side" in value) enumValue(value.side, "sidebar.side", ["left", "right"]);
	if ("components" in value) {
		for (const [index, entry] of arrayValue(
			value.components,
			"sidebar.components",
			30,
		).entries()) {
			const widget = objectValue(entry, `sidebar.components[${index}]`, [
				"type",
				"enable",
				"slot",
				"column",
				"pages",
				"collapseAfter",
				"startOfWeek",
			]);
			if ("type" in widget)
				enumValue(
					widget.type,
					`sidebar.components[${index}].type`,
					sidebarWidgetTypes,
				);
			if ("enable" in widget)
				booleanValue(widget.enable, `sidebar.components[${index}].enable`);
			if ("slot" in widget)
				enumValue(widget.slot, `sidebar.components[${index}].slot`, [
					"top",
					"sticky",
				]);
			if ("column" in widget)
				enumValue(widget.column, `sidebar.components[${index}].column`, [
					"primary",
					"secondary",
				]);
			if ("pages" in widget)
				for (const [pageIndex, page] of arrayValue(
					widget.pages,
					`sidebar.components[${index}].pages`,
					sidebarPages.length,
				).entries())
					enumValue(
						page,
						`sidebar.components[${index}].pages[${pageIndex}]`,
						sidebarPages,
					);
			if ("collapseAfter" in widget)
				numberValue(
					widget.collapseAfter,
					`sidebar.components[${index}].collapseAfter`,
					{ min: 1, max: 100, integer: true },
				);
			if ("startOfWeek" in widget)
				enumValue(
					widget.startOfWeek,
					`sidebar.components[${index}].startOfWeek`,
					["mon", "sun"],
				);
		}
	}
}

function validateAnnouncement(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		[
			"title",
			"content",
			"text",
			"icon",
			"type",
			"closable",
			"closeDuration",
			"link",
		],
		"announcement",
	);
	for (const key of ["title", "content", "text", "icon"] as const)
		if (key in value)
			stringValue(value[key], `announcement.${key}`, {
				required: key === "content",
				max: 50_000,
			});
	if ("type" in value)
		enumValue(value.type, "announcement.type", [
			"info",
			"warning",
			"success",
			"error",
		]);
	if ("closable" in value)
		booleanValue(value.closable, "announcement.closable");
	if ("closeDuration" in value)
		numberValue(value.closeDuration, "announcement.closeDuration", {
			min: 0,
			max: 31_536_000,
			integer: true,
		});
	if ("link" in value) {
		const link = objectValue(value.link, "announcement.link", [
			"enable",
			"text",
			"url",
			"external",
		]);
		if ("enable" in link) booleanValue(link.enable, "announcement.link.enable");
		if ("text" in link)
			stringValue(link.text, "announcement.link.text", { max: 1000 });
		if ("url" in link)
			stringValue(link.url, "announcement.link.url", {
				localPath: true,
				max: 20_000,
			});
		if ("external" in link)
			booleanValue(link.external, "announcement.link.external");
	}
}

function validateComments(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "provider", "lazy", "twikoo", "giscus", "waline"],
		"comments",
	);
	if ("enable" in value) booleanValue(value.enable, "comments.enable");
	if ("lazy" in value) booleanValue(value.lazy, "comments.lazy");
	if ("provider" in value)
		enumValue(value.provider, "comments.provider", [
			"none",
			"twikoo",
			"giscus",
			"waline",
		]);
	if ("twikoo" in value) {
		const twikoo = objectValue(value.twikoo, "comments.twikoo", [
			"envId",
			"scriptUrl",
			"lang",
			"placeholder",
		]);
		if ("envId" in twikoo)
			stringValue(twikoo.envId, "comments.twikoo.envId", {
				localPath: true,
				max: 20_000,
			});
		if ("scriptUrl" in twikoo)
			stringValue(twikoo.scriptUrl, "comments.twikoo.scriptUrl", {
				localPath: true,
				max: 20_000,
			});
		for (const key of ["lang", "placeholder"] as const)
			if (key in twikoo)
				stringValue(twikoo[key], `comments.twikoo.${key}`, { max: 20_000 });
	}
	if ("giscus" in value) {
		const giscus = objectValue(value.giscus, "comments.giscus", [
			"repo",
			"repoId",
			"category",
			"categoryId",
			"mapping",
			"strict",
			"reactionsEnabled",
			"emitMetadata",
			"inputPosition",
			"theme",
			"lang",
			"scriptUrl",
		]);
		for (const key of [
			"repo",
			"repoId",
			"category",
			"categoryId",
			"lang",
		] as const)
			if (key in giscus)
				stringValue(giscus[key], `comments.giscus.${key}`, { max: 20_000 });
		if ("mapping" in giscus)
			enumValue(giscus.mapping, "comments.giscus.mapping", [
				"pathname",
				"url",
				"title",
				"og:title",
				"specific",
				"number",
			]);
		for (const key of ["strict", "reactionsEnabled", "emitMetadata"] as const)
			if (key in giscus) booleanValue(giscus[key], `comments.giscus.${key}`);
		if ("inputPosition" in giscus)
			enumValue(giscus.inputPosition, "comments.giscus.inputPosition", [
				"bottom",
				"top",
			]);
		if ("theme" in giscus) {
			const theme = objectValue(giscus.theme, "comments.giscus.theme", [
				"light",
				"dark",
			]);
			for (const [key, entry] of Object.entries(theme))
				stringValue(entry, `comments.giscus.theme.${key}`, { max: 20_000 });
		}
		if ("scriptUrl" in giscus)
			stringValue(giscus.scriptUrl, "comments.giscus.scriptUrl", {
				localPath: true,
				max: 20_000,
			});
	}
	if ("waline" in value) {
		const waline = objectValue(value.waline, "comments.waline", [
			"serverURL",
			"scriptUrl",
			"styleUrl",
			"lang",
			"locale",
			"emoji",
			"commentSorting",
			"meta",
			"requiredMeta",
			"login",
			"wordLimit",
			"pageSize",
			"imageUploader",
			"highlighter",
			"texRenderer",
			"noCopyright",
			"noRss",
			"recaptchaV3Key",
			"turnstileKey",
			"reaction",
		]);
		for (const key of ["serverURL", "scriptUrl", "styleUrl", "lang"] as const)
			if (key in waline)
				stringValue(waline[key], `comments.waline.${key}`, {
					localPath: key !== "lang",
					max: 20_000,
				});
		if ("locale" in waline) {
			const locale = objectValue(waline.locale, "comments.waline.locale", [
				"placeholder",
			]);
			if ("placeholder" in locale)
				stringValue(locale.placeholder, "comments.waline.locale.placeholder", {
					max: 20_000,
				});
		}
		if ("commentSorting" in waline)
			enumValue(waline.commentSorting, "comments.waline.commentSorting", [
				"latest",
				"oldest",
				"hottest",
			]);
		if ("login" in waline)
			enumValue(waline.login, "comments.waline.login", [
				"enable",
				"disable",
				"force",
			]);
		if ("meta" in waline)
			for (const [index, entry] of arrayValue(
				waline.meta,
				"comments.waline.meta",
				3,
			).entries())
				enumValue(entry, `comments.waline.meta[${index}]`, [
					"nick",
					"mail",
					"link",
				]);
		if ("requiredMeta" in waline)
			stringArray(waline.requiredMeta, "comments.waline.requiredMeta", 3);
		for (const key of ["wordLimit", "pageSize"] as const)
			if (key in waline)
				numberValue(waline[key], `comments.waline.${key}`, {
					min: 0,
					max: 100_000,
					integer: true,
				});
		for (const key of [
			"imageUploader",
			"highlighter",
			"texRenderer",
			"noCopyright",
			"noRss",
			"reaction",
		] as const)
			if (key in waline) booleanValue(waline[key], `comments.waline.${key}`);
		for (const key of ["recaptchaV3Key", "turnstileKey"] as const)
			if (key in waline)
				stringValue(waline[key], `comments.waline.${key}`, { max: 20_000 });
	}
}

function validateMusic(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "provider", "tracks", "meting", "defaultVolume", "defaultMode"],
		"music",
	);
	if ("enable" in value) booleanValue(value.enable, "music.enable");
	if ("provider" in value)
		enumValue(value.provider, "music.provider", [
			"local",
			"meting",
			"custom",
			"mixed",
		]);
	if ("tracks" in value) {
		for (const [index, entry] of arrayValue(
			value.tracks,
			"music.tracks",
			500,
		).entries()) {
			const track = objectValue(entry, `music.tracks[${index}]`, [
				"id",
				"title",
				"artist",
				"source",
				"cover",
				"duration",
			]);
			for (const key of ["id", "title"] as const)
				if (key in track)
					stringValue(track[key], `music.tracks[${index}].${key}`, {
						required: true,
						max: 2000,
					});
			if ("source" in track)
				stringValue(track.source, `music.tracks[${index}].source`, {
					required: true,
					localPath: true,
					max: 20_000,
				});
			for (const key of ["artist", "cover"] as const)
				if (key in track)
					stringValue(track[key], `music.tracks[${index}].${key}`, {
						localPath: key === "cover",
						max: 20_000,
					});
			if ("duration" in track)
				numberValue(track.duration, `music.tracks[${index}].duration`, {
					min: 0,
					max: 86_400,
				});
		}
	}
	if ("meting" in value) {
		const meting = objectValue(value.meting, "music.meting", [
			"server",
			"type",
			"id",
			"api",
			"preload",
		]);
		if ("server" in meting)
			enumValue(meting.server, "music.meting.server", [
				"netease",
				"tencent",
				"kugou",
				"xiami",
				"baidu",
			]);
		if ("type" in meting)
			enumValue(meting.type, "music.meting.type", [
				"playlist",
				"song",
				"album",
				"artist",
			]);
		for (const key of ["id", "api"] as const)
			if (key in meting)
				stringValue(meting[key], `music.meting.${key}`, {
					localPath: key === "api",
					max: 20_000,
				});
		if ("preload" in meting)
			enumValue(meting.preload, "music.meting.preload", ["metadata", "none"]);
	}
	if ("defaultVolume" in value)
		numberValue(value.defaultVolume, "music.defaultVolume", {
			min: 0,
			max: 1,
		});
	if ("defaultMode" in value)
		enumValue(value.defaultMode, "music.defaultMode", [
			"sequence",
			"repeat-one",
			"shuffle",
		]);
}

function validateArticle(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["lastUpdated", "discovery", "share"], "article");
	if ("lastUpdated" in value) {
		const lastUpdated = objectValue(value.lastUpdated, "article.lastUpdated", [
			"enable",
			"minimumAgeDays",
		]);
		if ("enable" in lastUpdated)
			booleanValue(lastUpdated.enable, "article.lastUpdated.enable");
		if ("minimumAgeDays" in lastUpdated)
			numberValue(
				lastUpdated.minimumAgeDays,
				"article.lastUpdated.minimumAgeDays",
				{ min: 0, max: 3650, integer: true },
			);
	}
	if ("discovery" in value) {
		const discovery = objectValue(value.discovery, "article.discovery", [
			"enable",
			"related",
			"random",
		]);
		if ("enable" in discovery)
			booleanValue(discovery.enable, "article.discovery.enable");
		for (const group of ["related", "random"] as const) {
			if (!(group in discovery)) continue;
			const entry = objectValue(
				discovery[group],
				`article.discovery.${group}`,
				["enable", "count"],
			);
			if ("enable" in entry)
				booleanValue(entry.enable, `article.discovery.${group}.enable`);
			if ("count" in entry)
				numberValue(entry.count, `article.discovery.${group}.count`, {
					min: 0,
					max: 6,
					integer: true,
				});
		}
	}
	if ("share" in value) {
		const share = objectValue(value.share, "article.share", [
			"enable",
			"includeCover",
		]);
		if ("enable" in share) booleanValue(share.enable, "article.share.enable");
		if ("includeCover" in share)
			booleanValue(share.includeCover, "article.share.includeCover");
	}
}

function validatePostList(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["pageSize", "layout"], "postList");
	if ("pageSize" in value)
		numberValue(value.pageSize, "postList.pageSize", {
			min: 1,
			max: 60,
			integer: true,
		});
	if ("layout" in value) {
		const layout = objectValue(value.layout, "postList.layout", [
			"mode",
			"cover",
			"cardWidth",
		]);
		if ("mode" in layout)
			enumValue(layout.mode, "postList.layout.mode", ["list", "grid"]);
		if ("cover" in layout)
			enumValue(layout.cover, "postList.layout.cover", ["left", "right"]);
		if ("cardWidth" in layout)
			enumValue(layout.cardWidth, "postList.layout.cardWidth", [
				"compact",
				"regular",
				"relaxed",
			]);
	}
}

function validateLicense(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["enable", "name", "url"], "license");
	if ("enable" in value) booleanValue(value.enable, "license.enable");
	if ("name" in value)
		stringValue(value.name, "license.name", {
			required: true,
			max: 2000,
		});
	if ("url" in value)
		stringValue(value.url, "license.url", {
			required: true,
			url: true,
			max: 20_000,
		});
}

function validatePermalink(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["enable", "format"], "permalink");
	if ("enable" in value) booleanValue(value.enable, "permalink.enable");
	if ("format" in value) {
		if (typeof value.format !== "string") fail("permalink.format 必须是文本");
		const issue = permalinkFormatIssue(value.format);
		if (issue) fail(`permalink.format 无效：${issue}`);
	}
}

function validateFooter(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["enable"], "footer");
	if ("enable" in value) booleanValue(value.enable, "footer.enable");
}

const sidebarPageKeys = [
	"notFound",
	"home",
	"archive",
	"friends",
	"moments",
	"anime",
	"compass",
	"skills",
	"projects",
	"devices",
	"games",
	"timeline",
	"albums",
	"about",
	"categories",
	"tags",
	"series",
	"rss",
	"atom",
	"post",
] as const;

function optionalPageMeta(
	value: Record<string, unknown>,
	path: string,
	extraKeys: readonly string[] = [],
): void {
	assertAllowedKeys(
		value,
		["enable", "title", "description", ...extraKeys],
		path,
	);
	if ("enable" in value) booleanValue(value.enable, `${path}.enable`);
	for (const key of ["title", "description"] as const)
		if (key in value)
			stringValue(value[key], `${path}.${key}`, { max: 10_000 });
}

function pageCategories(value: unknown, path: string, max = 30): void {
	const seen = new Set<string>();
	for (const [index, entry] of arrayValue(value, path, max).entries()) {
		const category = objectValue(entry, `${path}[${index}]`, [
			"key",
			"label",
			"icon",
			"description",
		]);
		for (const key of ["key", "label"] as const)
			if (key in category)
				stringValue(category[key], `${path}[${index}].${key}`, {
					required: true,
					max: 200,
				});
		for (const key of ["icon", "description"] as const)
			if (key in category)
				stringValue(category[key], `${path}[${index}].${key}`, {
					max: 10_000,
				});
		const key = category.key;
		if (typeof key === "string") {
			if (seen.has(key)) fail(`${path} 包含重复 key：${key}`);
			seen.add(key);
		}
	}
}

function disabledList(value: unknown, path: string): void {
	if (value !== undefined) stringArray(value, path, 500);
}

function validatePageDomain(
	value: Record<string, unknown>,
	domain: "about" | "friends" | "moments" | "anime" | "albums" | "compass",
): void {
	optionalPageMeta(value, domain, domain === "friends" ? ["pageSize"] : []);
	if (domain === "friends" && "pageSize" in value)
		numberValue(value.pageSize, "friends.pageSize", {
			min: 1,
			max: 100,
			integer: true,
		});
}

function validateSeries(value: Record<string, unknown>): void {
	optionalPageMeta(value, "series", ["cardPosition"]);
	if ("cardPosition" in value)
		enumValue(value.cardPosition, "series.cardPosition", ["top", "bottom"]);
}

function validateCategorizedPage(
	value: Record<string, unknown>,
	domain: "skills" | "projects" | "timeline" | "devices" | "games",
): void {
	optionalPageMeta(value, domain, [
		"categories",
		"disabledNames",
		"disabledKeys",
		"disabledIds",
		"disabledTitles",
		"order",
	]);
	if ("categories" in value)
		pageCategories(value.categories, `${domain}.categories`);
	for (const key of [
		"disabledNames",
		"disabledKeys",
		"disabledIds",
		"disabledTitles",
	] as const)
		if (key in value) disabledList(value[key], `${domain}.${key}`);
	if (domain === "timeline" && "order" in value)
		enumValue(value.order, "timeline.order", ["desc", "asc"]);
}

function validateFab(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "align", "offset", "size", "items"],
		"fab",
	);
	if ("enable" in value) booleanValue(value.enable, "fab.enable");
	if ("align" in value) enumValue(value.align, "fab.align", ["start", "end"]);
	if ("size" in value) enumValue(value.size, "fab.size", ["small", "regular"]);
	if ("offset" in value) {
		const offset = objectValue(value.offset, "fab.offset", ["bottom", "right"]);
		for (const key of ["bottom", "right"] as const)
			if (key in offset)
				stringValue(offset[key], `fab.offset.${key}`, { max: 200 });
	}
	if ("items" in value) {
		for (const [index, entry] of arrayValue(
			value.items,
			"fab.items",
			20,
		).entries()) {
			const item = objectValue(entry, `fab.items[${index}]`, [
				"type",
				"enable",
				"devices",
				"pages",
				"scrollThresholdRatio",
				"depth",
				"closeOnSelect",
				"targetSelector",
				"onlySubPages",
			]);
			if ("type" in item)
				enumValue(item.type, `fab.items[${index}].type`, [
					"top",
					"toc",
					"comment",
					"home",
				]);
			if ("enable" in item)
				booleanValue(item.enable, `fab.items[${index}].enable`);
			if ("devices" in item) {
				for (const [deviceIndex, device] of arrayValue(
					item.devices,
					`fab.items[${index}].devices`,
					3,
				).entries())
					enumValue(device, `fab.items[${index}].devices[${deviceIndex}]`, [
						"mobile",
						"tablet",
						"desktop",
					]);
			}
			if ("pages" in item) {
				for (const [pageIndex, page] of arrayValue(
					item.pages,
					`fab.items[${index}].pages`,
					sidebarPageKeys.length,
				).entries())
					enumValue(
						page,
						`fab.items[${index}].pages[${pageIndex}]`,
						sidebarPageKeys,
					);
			}
			if ("scrollThresholdRatio" in item)
				numberValue(
					item.scrollThresholdRatio,
					`fab.items[${index}].scrollThresholdRatio`,
					{ min: 0, max: 2 },
				);
			if ("depth" in item)
				numberValue(item.depth, `fab.items[${index}].depth`, {
					min: 1,
					max: 3,
					integer: true,
				});
			for (const key of ["closeOnSelect", "onlySubPages"] as const)
				if (key in item) booleanValue(item[key], `fab.items[${index}].${key}`);
			if ("targetSelector" in item)
				stringValue(item.targetSelector, `fab.items[${index}].targetSelector`, {
					required: true,
					max: 500,
				});
		}
	}
}

function validateImageBloom(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "blurRadius", "opacity", "transitionDuration"],
		"imageBloom",
	);
	if ("enable" in value) booleanValue(value.enable, "imageBloom.enable");
	if ("blurRadius" in value)
		numberValue(value.blurRadius, "imageBloom.blurRadius", {
			min: 0,
			max: 100,
		});
	if ("opacity" in value)
		numberValue(value.opacity, "imageBloom.opacity", { min: 0, max: 1 });
	if ("transitionDuration" in value)
		numberValue(value.transitionDuration, "imageBloom.transitionDuration", {
			min: 0,
			max: 5000,
			integer: true,
		});
}

function validateContextMenu(value: Record<string, unknown>): void {
	assertAllowedKeys(value, ["enable", "pages", "actions"], "contextMenu");
	if ("enable" in value) booleanValue(value.enable, "contextMenu.enable");
	if ("pages" in value) {
		for (const [index, page] of arrayValue(
			value.pages,
			"contextMenu.pages",
			sidebarPageKeys.length,
		).entries())
			enumValue(page, `contextMenu.pages[${index}]`, sidebarPageKeys);
	}
	if ("actions" in value) {
		for (const [index, action] of arrayValue(
			value.actions,
			"contextMenu.actions",
			3,
		).entries())
			enumValue(action, `contextMenu.actions[${index}]`, [
				"copySelection",
				"backToTop",
				"sharePageLink",
			]);
	}
}

function validateExpressiveCode(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["theme", "lightTheme", "darkTheme"],
		"expressiveCode",
	);
	for (const key of ["theme", "lightTheme", "darkTheme"] as const)
		if (key in value)
			stringValue(value[key], `expressiveCode.${key}`, {
				required: key === "theme",
				max: 500,
			});
}

function validateLlmsLink(value: unknown, path: string): void {
	const link = objectValue(value, path, ["title", "url", "description"]);
	for (const key of ["title", "url"] as const)
		if (key in link)
			stringValue(link[key], `${path}.${key}`, {
				required: true,
				localPath: key === "url",
				max: 20_000,
			});
	if ("description" in link)
		stringValue(link.description, `${path}.description`, { max: 20_000 });
}

function validateLlms(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		[
			"enable",
			"generateFull",
			"siteSummary",
			"corePages",
			"customSections",
			"excludeTags",
			"excludeCategories",
			"descriptionMaxLength",
		],
		"llms",
	);
	for (const key of ["enable", "generateFull"] as const)
		if (key in value) booleanValue(value[key], `llms.${key}`);
	if ("siteSummary" in value)
		stringValue(value.siteSummary, "llms.siteSummary", { max: 50_000 });
	if ("descriptionMaxLength" in value)
		numberValue(value.descriptionMaxLength, "llms.descriptionMaxLength", {
			min: 0,
			max: 100_000,
			integer: true,
		});
	for (const key of ["excludeTags", "excludeCategories"] as const)
		if (key in value) stringArray(value[key], `llms.${key}`, 500);
	if ("corePages" in value) {
		const entries = arrayValue(value.corePages, "llms.corePages", 100);
		for (const [index, entry] of entries.entries())
			validateLlmsLink(entry, `llms.corePages[${index}]`);
	}
	if ("customSections" in value) {
		for (const [index, entry] of arrayValue(
			value.customSections,
			"llms.customSections",
			30,
		).entries()) {
			const section = objectValue(entry, `llms.customSections[${index}]`, [
				"title",
				"description",
				"items",
			]);
			if ("title" in section)
				stringValue(section.title, `llms.customSections[${index}].title`, {
					required: true,
					max: 500,
				});
			if ("description" in section)
				stringValue(
					section.description,
					`llms.customSections[${index}].description`,
					{ max: 20_000 },
				);
			if ("items" in section) {
				const items = arrayValue(
					section.items,
					`llms.customSections[${index}].items`,
					100,
				);
				for (const [itemIndex, item] of items.entries())
					validateLlmsLink(
						item,
						`llms.customSections[${index}].items[${itemIndex}]`,
					);
			}
		}
	}
}

function validateFont(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["mode", "fontFamilies", "subsetting", "budget"],
		"font",
	);
	if ("mode" in value) enumValue(value.mode, "font.mode", ["system", "custom"]);
	if ("budget" in value) {
		const budget = objectValue(value.budget, "font.budget", [
			"maxTotalBytes",
			"maxFamilyBytes",
		]);
		for (const [key, entry] of Object.entries(budget))
			numberValue(entry, `font.budget.${key}`, {
				min: 0,
				max: 100_000_000,
				integer: true,
			});
	}
	if ("subsetting" in value) {
		const subsetting = objectValue(value.subsetting, "font.subsetting", [
			"enable",
			"includeContent",
			"includeI18n",
			"includeConfig",
			"includeCommon",
			"allowRemoteText",
		]);
		for (const [key, entry] of Object.entries(subsetting))
			booleanValue(entry, `font.subsetting.${key}`);
	}
	if ("fontFamilies" in value) {
		const ids = new Set<string>();
		const roles = new Set<string>();
		for (const [index, entry] of arrayValue(
			value.fontFamilies,
			"font.fontFamilies",
			20,
		).entries()) {
			const family = objectValue(entry, `font.fontFamilies[${index}]`, [
				"id",
				"family",
				"role",
				"source",
				"variants",
				"fallback",
				"display",
				"preload",
				"licenseFile",
			]);
			for (const key of ["id", "family"] as const)
				if (key in family)
					stringValue(family[key], `font.fontFamilies[${index}].${key}`, {
						required: true,
						max: 200,
					});
			if ("role" in family) {
				enumValue(family.role, `font.fontFamilies[${index}].role`, [
					"body",
					"cjk",
					"mono",
					"mono-cjk",
				]);
				if (typeof family.role === "string") {
					if (roles.has(family.role))
						fail(`font.fontFamilies 角色重复：${family.role}`);
					roles.add(family.role);
				}
			}
			if ("source" in family)
				enumValue(family.source, `font.fontFamilies[${index}].source`, [
					"local",
					"fontsource",
				]);
			if ("id" in family && typeof family.id === "string") {
				if (ids.has(family.id)) fail(`font.fontFamilies id 重复：${family.id}`);
				ids.add(family.id);
			}
			if ("display" in family)
				enumValue(family.display, `font.fontFamilies[${index}].display`, [
					"swap",
					"optional",
					"block",
				]);
			if ("preload" in family)
				booleanValue(family.preload, `font.fontFamilies[${index}].preload`);
			if ("fallback" in family)
				stringArray(
					family.fallback,
					`font.fontFamilies[${index}].fallback`,
					20,
				);
			if ("licenseFile" in family)
				stringValue(
					family.licenseFile,
					`font.fontFamilies[${index}].licenseFile`,
					{ max: 1000 },
				);
			if ("variants" in family) {
				for (const [variantIndex, variantEntry] of arrayValue(
					family.variants,
					`font.fontFamilies[${index}].variants`,
					50,
				).entries()) {
					const variant = objectValue(
						variantEntry,
						`font.fontFamilies[${index}].variants[${variantIndex}]`,
						["file", "weight", "style", "subset", "unicodeRange"],
					);
					if ("file" in variant)
						stringValue(
							variant.file,
							`font.fontFamilies[${index}].variants[${variantIndex}].file`,
							{ required: true, max: 2000 },
						);
					if ("weight" in variant) {
						const weight = variant.weight;
						if (
							!(typeof weight === "number" && Number.isFinite(weight)) &&
							!(typeof weight === "string" && weight.trim())
						)
							fail(
								`font.fontFamilies[${index}].variants[${variantIndex}].weight 无效`,
							);
					}
					if ("style" in variant)
						enumValue(
							variant.style,
							`font.fontFamilies[${index}].variants[${variantIndex}].style`,
							["normal", "italic"],
						);
					for (const key of ["subset", "unicodeRange"] as const)
						if (key in variant)
							stringValue(
								variant[key],
								`font.fontFamilies[${index}].variants[${variantIndex}].${key}`,
								{ max: 1000 },
							);
				}
			}
		}
	}
}

function validateUmami(value: Record<string, unknown>): void {
	assertAllowedKeys(
		value,
		["enable", "shareUrl", "websiteId", "scriptUrl"],
		"umami",
	);
	if ("enable" in value) booleanValue(value.enable, "umami.enable");
	if ("shareUrl" in value)
		stringValue(value.shareUrl, "umami.shareUrl", {
			required: true,
			url: true,
			max: 20_000,
		});
	if ("websiteId" in value)
		stringValue(value.websiteId, "umami.websiteId", { max: 500 });
	if ("scriptUrl" in value)
		stringValue(value.scriptUrl, "umami.scriptUrl", {
			url: true,
			max: 20_000,
		});
}

const validators: Record<
	SiteConfigDomainId,
	(value: Record<string, unknown>) => void
> = {
	site: validateSite,
	profile: validateProfile,
	navigation: validateNavigation,
	sidebar: validateSidebar,
	announcement: validateAnnouncement,
	comments: validateComments,
	music: validateMusic,
	article: validateArticle,
	postList: validatePostList,
	license: validateLicense,
	permalink: validatePermalink,
	footer: validateFooter,
	about: (value) => validatePageDomain(value, "about"),
	friends: (value) => validatePageDomain(value, "friends"),
	moments: (value) => validatePageDomain(value, "moments"),
	anime: (value) => validatePageDomain(value, "anime"),
	albums: (value) => validatePageDomain(value, "albums"),
	compass: (value) => validatePageDomain(value, "compass"),
	series: validateSeries,
	skills: (value) => validateCategorizedPage(value, "skills"),
	projects: (value) => validateCategorizedPage(value, "projects"),
	timeline: (value) => validateCategorizedPage(value, "timeline"),
	devices: (value) => validateCategorizedPage(value, "devices"),
	games: (value) => validateCategorizedPage(value, "games"),
	fab: validateFab,
	imageBloom: validateImageBloom,
	contextMenu: validateContextMenu,
	expressiveCode: validateExpressiveCode,
	llms: validateLlms,
	font: validateFont,
	umami: validateUmami,
};

function validatePatch(
	domain: SiteConfigDomainId,
	patch: unknown,
): SiteConfigPatch {
	if (!isRecord(patch)) fail("配置补丁必须是对象");
	if (!Object.keys(patch).length) fail("没有需要保存的更改");
	assertSafePatchValue(patch, "patch", 0);
	validators[domain](patch);
	return patch;
}

function assertSafePatchValue(
	value: unknown,
	path: string,
	depth: number,
): void {
	if (depth > 32) fail(`${path} 嵌套层级过深`);
	if (value === null || typeof value === "string" || typeof value === "boolean")
		return;
	if (typeof value === "number") {
		if (!Number.isFinite(value)) fail(`${path} 必须是有限数字`);
		return;
	}
	if (Array.isArray(value)) {
		for (const [index, entry] of value.entries())
			assertSafePatchValue(entry, `${path}[${index}]`, depth + 1);
		return;
	}
	if (!isRecord(value)) fail(`${path} 必须是 JSON 值`);
	for (const [key, entry] of Object.entries(value)) {
		if (forbiddenKeys.has(key)) fail(`${path}.${key} 是不可接受的字段`);
		if (!key.trim() || key.length > 200 || hasControlCharacter(key))
			fail(`${path} 包含无效字段名`);
		assertSafePatchValue(entry, `${path}.${key}`, depth + 1);
	}
}

function applyDocumentPatch(
	document: ReturnType<typeof parseDocument>,
	patch: Record<string, unknown>,
	basePath: string[] = [],
): void {
	for (const [key, value] of Object.entries(patch)) {
		const path = [...basePath, key];
		if (value === null) {
			document.deleteIn(path);
			continue;
		}
		const existing = document.getIn(path);
		if (Array.isArray(value)) {
			const existingValue =
				existing &&
				typeof existing === "object" &&
				"toJSON" in existing &&
				typeof existing.toJSON === "function"
					? existing.toJSON()
					: existing;
			document.setIn(path, mergeArrayPatch(existingValue, value));
			continue;
		}
		if (isRecord(value) && isMap(existing)) {
			applyDocumentPatch(document, value, path);
			continue;
		}
		document.setIn(path, value);
	}
}

const arrayIdentityFields = [
	"id",
	"key",
	"name",
	"title",
	"url",
	"href",
	"label",
] as const;

function arrayEntryIdentity(value: unknown): string | null {
	if (!isRecord(value)) return null;
	for (const field of arrayIdentityFields) {
		const entry = value[field];
		if (
			(typeof entry === "string" && entry.trim()) ||
			(typeof entry === "number" && Number.isFinite(entry))
		)
			return `${field}:${String(entry)}`;
	}
	return null;
}

/**
 * Array patches represent the user-visible ordered list, not the complete YAML
 * payload. Match existing object entries by stable identity (or index when no
 * identity exists) and merge known fields into them so fields introduced by a
 * newer Inkbloom release are not deleted just because this Studio version has
 * not exposed them yet.
 */
function mergeArrayPatch(
	existing: unknown,
	incoming: readonly unknown[],
): unknown[] {
	const previous = Array.isArray(existing) ? existing : [];
	const used = new Set<number>();
	return incoming.map((entry, index) => {
		if (!isRecord(entry)) return entry;
		const identity = arrayEntryIdentity(entry);
		let match = -1;
		if (identity)
			match = previous.findIndex(
				(candidate, candidateIndex) =>
					!used.has(candidateIndex) &&
					arrayEntryIdentity(candidate) === identity,
			);
		if (match < 0) {
			const candidate = previous[index];
			if (!identity && !arrayEntryIdentity(candidate)) match = index;
		}
		if (match < 0 || match >= previous.length || used.has(match)) return entry;
		used.add(match);
		const candidate = previous[match];
		return isRecord(candidate) ? mergeObjectPatch(candidate, entry) : entry;
	});
}

function mergeObjectPatch(
	existing: Record<string, unknown>,
	incoming: Record<string, unknown>,
): Record<string, unknown> {
	const merged: Record<string, unknown> = { ...existing };
	for (const [key, value] of Object.entries(incoming)) {
		if (forbiddenKeys.has(key)) continue;
		const previous = merged[key];
		if (isRecord(value) && isRecord(previous))
			merged[key] = mergeObjectPatch(previous, value);
		else if (Array.isArray(value) && Array.isArray(previous))
			merged[key] = mergeArrayPatch(previous, value);
		else merged[key] = value;
	}
	return merged;
}

async function contentRootFor(projectRoot: string): Promise<string> {
	const configured = process.env.INKBLOOM_CONTENT_ROOT?.trim();
	if (configured)
		return isAbsolute(configured)
			? configured
			: resolve(projectRoot, configured);
	try {
		const lock = JSON.parse(
			await readFile(join(projectRoot, "content.lock.json"), "utf8"),
		) as { source?: { type?: string; path?: string } };
		if (lock.source?.type === "path" && typeof lock.source.path === "string")
			return resolve(lock.source.path);
	} catch {
		/* Fall back to the repository-local content directory. */
	}
	return join(projectRoot, "content");
}

function fileFor(contentRoot: string, domain: SiteConfigDomainId): string {
	return join(contentRoot, "config", siteConfigDomainDefinition(domain).file);
}

async function stateFor(
	contentRoot: string,
	domain: SiteConfigDomainId,
	schemaRoot: string,
): Promise<SiteConfigFileState> {
	const definition = siteConfigDomainDefinition(domain);
	const file = fileFor(contentRoot, domain);
	try {
		const source = await readFile(file, "utf8");
		const parsed = parseDocument(source).toJS();
		const unknown = await unknownFieldsFor(
			schemaRoot,
			definition.file.replace(/\.ya?ml$/i, ""),
			parsed,
		);
		return {
			id: domain,
			path: definition.path,
			present: true,
			hash: hash(source),
			...(isRecord(parsed) ? { values: parsed } : {}),
			...(unknown ? { unknown } : {}),
		};
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		return {
			id: domain,
			path: definition.path,
			present: false,
			hash: hash(""),
		};
	}
}

async function unknownFieldsFor(
	schemaRoot: string,
	file: string,
	value: unknown,
): Promise<Record<string, unknown> | undefined> {
	if (!isRecord(value)) return undefined;
	try {
		const schema = JSON.parse(
			await readFile(join(schemaRoot, `${file}.schema.json`), "utf8"),
		) as ConfigSchemaNode;
		const unknown = unknownFieldsFromSchema(value, schema);
		return Object.keys(unknown).length ? unknown : undefined;
	} catch {
		return undefined;
	}
}

function schemaShape(schema: ConfigSchemaNode): {
	properties: Record<string, ConfigSchemaNode>;
	additionalProperties: boolean | ConfigSchemaNode;
} {
	const branches = [
		schema,
		...(Array.isArray(schema.anyOf) ? schema.anyOf : []),
	];
	const properties: Record<string, ConfigSchemaNode> = {};
	let additionalProperties: boolean | ConfigSchemaNode = false;
	for (const branch of branches) {
		Object.assign(properties, branch.properties ?? {});
		if (branch.additionalProperties !== undefined)
			additionalProperties = branch.additionalProperties;
	}
	return { properties, additionalProperties };
}

function unknownFieldsFromSchema(
	value: Record<string, unknown>,
	schema: ConfigSchemaNode,
): Record<string, unknown> {
	const { properties, additionalProperties } = schemaShape(schema);
	const unknown: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(value)) {
		const childSchema = properties[key];
		if (!childSchema) {
			if (additionalProperties === true || isRecord(additionalProperties))
				continue;
			unknown[key] = entry;
			continue;
		}
		if (!isRecord(entry)) continue;
		const nested = unknownFieldsFromSchema(entry, childSchema);
		if (Object.keys(nested).length) unknown[key] = nested;
	}
	return unknown;
}

async function defaultSync(projectRoot: string): Promise<void> {
	await execFileAsync(
		process.execPath,
		[
			join(projectRoot, "scripts", "content", "sync.mjs"),
			"--no-prune",
			"--quiet",
		],
		{
			cwd: projectRoot,
			timeout: 120_000,
			maxBuffer: 2_000_000,
			env: { ...process.env, NODE_ENV: "development" },
		},
	);
}

export function createStudioSiteConfig(
	projectRoot: string,
	options: StudioSiteConfigOptions = {},
): StudioSiteConfigService {
	const root = resolve(projectRoot);
	const schemaRoot = join(root, ".vscode", "schemas");
	const sync = options.sync ?? (() => defaultSync(root));
	let contentRootPromise: Promise<string> | null = null;
	const contentRoot = () =>
		(contentRootPromise ??= options.contentRoot
			? Promise.resolve(resolve(options.contentRoot))
			: contentRootFor(root));

	async function load(): Promise<StudioSiteConfigSnapshot> {
		const directory = await contentRoot();
		return {
			domains: await Promise.all(
				siteConfigDomainIds.map((domain) =>
					stateFor(directory, domain, schemaRoot),
				),
			),
		};
	}

	async function write(input: {
		domain: SiteConfigDomainId;
		patch: SiteConfigPatch;
		expectedHash: string;
	}): Promise<StudioSiteConfigWriteResult> {
		if (!siteConfigDomainIds.includes(input.domain))
			throw new StudioSiteConfigError("invalid-domain", "未知的配置域", 404);
		if (!/^[a-f0-9]{64}$/i.test(input.expectedHash))
			throw new StudioSiteConfigError(
				"invalid-request",
				"expectedHash 必须是 SHA-256",
				400,
			);
		const patch = validatePatch(input.domain, input.patch);
		const directory = await contentRoot();
		const file = fileFor(directory, input.domain);
		let current = "";
		let existed = false;
		try {
			current = await readFile(file, "utf8");
			existed = true;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
		if (hash(current) !== input.expectedHash)
			throw new StudioSiteConfigError(
				"hash-conflict",
				"配置文件已被其他操作修改，请重新载入",
				409,
			);

		const document = parseDocument(current.trim() ? current : "{}\n");
		if (document.errors.length)
			throw new StudioSiteConfigError(
				"invalid-config",
				document.errors[0]?.message ?? "YAML 无法解析",
				422,
			);
		const parsed = document.toJS();
		if (parsed !== null && parsed !== undefined && !isRecord(parsed))
			throw new StudioSiteConfigError(
				"invalid-config",
				"配置文件顶层必须是映射",
				422,
			);
		applyDocumentPatch(document, patch);
		const definition = siteConfigDomainDefinition(input.domain);
		let candidate = document.toString({ lineWidth: 0 });
		if (!existed)
			candidate = `# ${definition.label.zh_CN} —— 由 Inkbloom 写作台维护\n${candidate}`;
		if (!candidate.endsWith("\n")) candidate += "\n";
		const check = parseDocument(candidate).toJS();
		if (!isRecord(check)) fail("写回后的配置顶层必须是映射");

		const temporary = join(
			directory,
			"config",
			`.${definition.file}.${randomUUID()}.tmp`,
		);
		try {
			await mkdir(join(directory, "config"), { recursive: true });
			await writeFile(temporary, candidate, {
				encoding: "utf8",
				mode: 0o600,
			});
			const latest = await readFile(file, "utf8").catch(() => "");
			if (hash(latest) !== input.expectedHash) {
				throw new StudioSiteConfigError(
					"hash-conflict",
					"保存期间配置文件再次变化，请重新载入",
					409,
				);
			}
			await rename(temporary, file);
		} catch (error) {
			await rm(temporary, { force: true });
			if (error instanceof StudioSiteConfigError) throw error;
			throw new StudioSiteConfigError(
				"write-failed",
				error instanceof Error ? error.message : "写入配置失败",
				500,
			);
		}

		try {
			await sync();
		} catch (error) {
			try {
				if (existed) await writeFile(file, current, "utf8");
				else await rm(file, { force: true });
				await sync();
			} catch {
				/* Preserve the original sync failure for the caller. */
			}
			throw new StudioSiteConfigError(
				"sync-failed",
				error instanceof Error ? error.message : "配置同步失败",
				422,
			);
		}

		return {
			...((await stateFor(
				directory,
				input.domain,
				schemaRoot,
			)) as SiteConfigFileState),
			synced: true,
		};
	}

	return { load, write };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				rejectBody(
					new StudioSiteConfigError("invalid-request", "请求体超过 2 MB", 413),
				);
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				rejectBody(
					new StudioSiteConfigError(
						"invalid-request",
						"请求体必须是合法 JSON",
						400,
					),
				);
			}
		});
		req.on("error", rejectBody);
	});
}

export function registerStudioSiteConfig(
	server: ViteDevServer,
	projectRoot: string,
): void {
	const base = server.config.base.replace(/\/$/, "");
	const service = createStudioSiteConfig(projectRoot);
	const prefix = `${base}/__studio/config/`;
	server.middlewares.use(prefix, async (req, res) => {
		if (
			!isLoopbackStudioRequest(req) ||
			!isSameLoopbackOrigin(req, req.headers.origin)
		) {
			sendJson(res, 403, {
				error: { code: "forbidden", message: "仅允许本机写作台访问" },
			});
			return;
		}
		const relativePath = (req.url ?? "/")
			.split("?")[0]
			?.replace(/^\/+|\/+$/g, "");
		if (!relativePath) {
			if (req.method !== "GET") {
				res.setHeader("Allow", "GET");
				sendJson(res, 405, {
					error: { code: "method-not-allowed", message: "仅支持 GET" },
				});
				return;
			}
			try {
				sendJson(res, 200, await service.load());
			} catch (error) {
				sendJson(res, 500, {
					error: {
						code: "load-failed",
						message: error instanceof Error ? error.message : "读取配置失败",
					},
				});
			}
			return;
		}
		if (relativePath !== "write") {
			sendJson(res, 404, {
				error: { code: "not-found", message: "未知设置接口" },
			});
			return;
		}
		if (req.method !== "POST") {
			res.setHeader("Allow", "POST");
			sendJson(res, 405, {
				error: { code: "method-not-allowed", message: "仅支持 POST" },
			});
			return;
		}
		if (
			typeof req.headers["content-type"] !== "string" ||
			!req.headers["content-type"].toLowerCase().startsWith("application/json")
		) {
			sendJson(res, 415, {
				error: { code: "unsupported-media-type", message: "请使用 JSON" },
			});
			return;
		}
		try {
			const body = await readJsonBody(req);
			if (!isRecord(body))
				throw new StudioSiteConfigError(
					"invalid-request",
					"请求体必须是对象",
					400,
				);
			const domain =
				typeof body.domain === "string" &&
				siteConfigDomainIds.includes(body.domain as SiteConfigDomainId)
					? (body.domain as SiteConfigDomainId)
					: null;
			if (!domain)
				throw new StudioSiteConfigError("invalid-domain", "未知的配置域", 404);
			const result = await service.write({
				domain,
				patch: isRecord(body.patch) ? body.patch : {},
				expectedHash:
					typeof body.expectedHash === "string" ? body.expectedHash : "",
			});
			sendJson(res, 200, result);
		} catch (error) {
			const status =
				error instanceof StudioSiteConfigError ? error.status : 500;
			sendJson(res, status, {
				error: {
					code:
						error instanceof StudioSiteConfigError
							? error.code
							: "write-failed",
					message: error instanceof Error ? error.message : "保存配置失败",
				},
			});
		}
	});
}
