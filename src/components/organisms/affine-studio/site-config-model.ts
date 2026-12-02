export const siteConfigDomainDefinitions = [
	{
		id: "site",
		file: "site.yaml",
		path: "config/site.yaml",
		label: { zh_CN: "站点信息", en: "Site" },
		description: {
			zh_CN: "站点地址、标题、语言、主题色与页面展示策略。",
			en: "Site URL, title, language, color and page presentation.",
		},
	},
	{
		id: "profile",
		file: "profile.yaml",
		path: "config/profile.yaml",
		label: { zh_CN: "个人资料", en: "Profile" },
		description: {
			zh_CN: "头像、名称、简介与社交链接。",
			en: "Avatar, name, biography and social links.",
		},
	},
	{
		id: "navigation",
		file: "nav-bar.yaml",
		path: "config/nav-bar.yaml",
		label: { zh_CN: "顶部导航", en: "Navigation" },
		description: {
			zh_CN: "顶栏顺序、分组、图标、外链与新窗口行为。",
			en: "Top navigation order, groups, icons and external links.",
		},
	},
	{
		id: "sidebar",
		file: "sidebar.yaml",
		path: "config/sidebar.yaml",
		label: { zh_CN: "侧边栏编排", en: "Sidebar" },
		description: {
			zh_CN: "单栏或双栏、左右位置，以及各组件显示页面。",
			en: "Single or dual columns, placement and widget visibility.",
		},
	},
	{
		id: "announcement",
		file: "announcement.yaml",
		path: "config/announcement.yaml",
		label: { zh_CN: "公告", en: "Announcement" },
		description: {
			zh_CN: "侧栏公告内容、类型、关闭策略与行动链接。",
			en: "Announcement content, type, dismissal and action link.",
		},
	},
	{
		id: "comments",
		file: "comment.yaml",
		path: "config/comment.yaml",
		label: { zh_CN: "评论", en: "Comments" },
		description: {
			zh_CN: "Twikoo、Giscus 或 Waline 的评论服务配置。",
			en: "Twikoo, Giscus or Waline comment configuration.",
		},
	},
	{
		id: "music",
		file: "music.yaml",
		path: "config/music.yaml",
		label: { zh_CN: "音乐", en: "Music" },
		description: {
			zh_CN: "播放器数据源、Meting 歌单、音量与播放模式。",
			en: "Player source, Meting playlist, volume and playback mode.",
		},
	},
	{
		id: "article",
		file: "article.yaml",
		path: "config/article.yaml",
		label: { zh_CN: "文章详情", en: "Article" },
		description: {
			zh_CN: "最后更新提示、延伸阅读与分享海报。",
			en: "Last-updated notice, related content and sharing.",
		},
	},
	{
		id: "postList",
		file: "post-list.yaml",
		path: "config/post-list.yaml",
		label: { zh_CN: "文章列表", en: "Post list" },
		description: {
			zh_CN: "分页数量、列表/网格布局、封面方向和卡片宽度。",
			en: "Pagination, list/grid layout, cover side and card width.",
		},
	},
	{
		id: "license",
		file: "license.yaml",
		path: "config/license.yaml",
		label: { zh_CN: "全站版权", en: "License" },
		description: {
			zh_CN: "文章版权区块的默认许可证和链接。",
			en: "Default article license and link.",
		},
	},
	{
		id: "permalink",
		file: "permalink.yaml",
		path: "config/permalink.yaml",
		label: { zh_CN: "固定链接", en: "Permalink" },
		description: {
			zh_CN: "文章 URL 模板；修改会影响已有链接和 SEO。",
			en: "Article URL template; changes affect existing links and SEO.",
		},
	},
	{
		id: "footer",
		file: "footer.yaml",
		path: "config/footer.yaml",
		label: { zh_CN: "自定义页脚", en: "Custom footer" },
		description: {
			zh_CN: "控制是否注入页脚 HTML；HTML 本身只读预览。",
			en: "Controls custom footer HTML injection; HTML is preview-only.",
		},
	},
	{
		id: "about",
		file: "about.yaml",
		path: "config/about.yaml",
		label: { zh_CN: "关于页面", en: "About page" },
		description: {
			zh_CN: "关于页启用状态、标题与说明。",
			en: "About page visibility, title and description.",
		},
	},
	{
		id: "friends",
		file: "friends.yaml",
		path: "config/friends.yaml",
		label: { zh_CN: "友链页面", en: "Friends page" },
		description: {
			zh_CN: "友链页显示、标题、说明与分页数量。",
			en: "Friends page display, copy and pagination.",
		},
	},
	{
		id: "moments",
		file: "moments.yaml",
		path: "config/moments.yaml",
		label: { zh_CN: "动态页面", en: "Moments page" },
		description: {
			zh_CN: "动态页启用状态、标题与说明。",
			en: "Moments page visibility, title and description.",
		},
	},
	{
		id: "anime",
		file: "anime.yaml",
		path: "config/anime.yaml",
		label: { zh_CN: "番剧页面", en: "Anime page" },
		description: {
			zh_CN: "番剧页启用状态、标题与说明。",
			en: "Anime page visibility, title and description.",
		},
	},
	{
		id: "albums",
		file: "albums.yaml",
		path: "config/albums.yaml",
		label: { zh_CN: "相册页面", en: "Albums page" },
		description: {
			zh_CN: "相册索引页启用状态、标题与说明。",
			en: "Album index visibility, title and description.",
		},
	},
	{
		id: "compass",
		file: "compass.yaml",
		path: "config/compass.yaml",
		label: { zh_CN: "罗盘页面", en: "Compass page" },
		description: {
			zh_CN: "站点罗盘启用状态、标题与说明。",
			en: "Compass page visibility, title and description.",
		},
	},
	{
		id: "series",
		file: "series.yaml",
		path: "config/series.yaml",
		label: { zh_CN: "系列索引", en: "Series" },
		description: {
			zh_CN: "系列索引、标题说明和文章内系列卡位置。",
			en: "Series index copy and article card position.",
		},
	},
	{
		id: "skills",
		file: "skills.yaml",
		path: "config/skills.yaml",
		label: { zh_CN: "技能页面", en: "Skills page" },
		description: {
			zh_CN: "技能页分类、禁用条目与页面信息。",
			en: "Skill categories, hidden items and page copy.",
		},
	},
	{
		id: "projects",
		file: "projects.yaml",
		path: "config/projects.yaml",
		label: { zh_CN: "项目页面", en: "Projects page" },
		description: {
			zh_CN: "项目分类、禁用条目与页面信息。",
			en: "Project categories, hidden items and page copy.",
		},
	},
	{
		id: "timeline",
		file: "timeline.yaml",
		path: "config/timeline.yaml",
		label: { zh_CN: "时间线页面", en: "Timeline page" },
		description: {
			zh_CN: "时间线分类、排序、隐藏节点与页面信息。",
			en: "Timeline categories, order, hidden items and copy.",
		},
	},
	{
		id: "devices",
		file: "devices.yaml",
		path: "config/devices.yaml",
		label: { zh_CN: "设备页面", en: "Devices page" },
		description: {
			zh_CN: "设备分类、禁用设备与页面信息。",
			en: "Device categories, hidden items and page copy.",
		},
	},
	{
		id: "games",
		file: "games.yaml",
		path: "config/games.yaml",
		label: { zh_CN: "游戏页面", en: "Games page" },
		description: {
			zh_CN: "游戏分类、禁用游戏与页面信息。",
			en: "Game categories, hidden items and page copy.",
		},
	},
	{
		id: "fab",
		file: "fab.yaml",
		path: "config/fab.yaml",
		label: { zh_CN: "悬浮操作按钮", en: "FAB navigation" },
		description: {
			zh_CN: "移动端悬浮操作、按钮顺序、设备与页面范围。",
			en: "Floating navigation actions, order and scope.",
		},
	},
	{
		id: "imageBloom",
		file: "image-bloom.yaml",
		path: "config/image-bloom.yaml",
		label: { zh_CN: "图片色调辉光", en: "Image bloom" },
		description: {
			zh_CN: "图片加载前的色调占位、模糊和过渡。",
			en: "Tonal image placeholder, blur and transition.",
		},
	},
	{
		id: "contextMenu",
		file: "context-menu.yaml",
		path: "config/context-menu.yaml",
		label: { zh_CN: "右键菜单", en: "Context menu" },
		description: {
			zh_CN: "复制选区、返回顶部和分享页面动作。",
			en: "Copy-selection, back-to-top and share actions.",
		},
	},
	{
		id: "expressiveCode",
		file: "expressive-code.yaml",
		path: "config/expressive-code.yaml",
		label: { zh_CN: "代码块主题", en: "Expressive Code" },
		description: {
			zh_CN: "代码块浅色、深色与回退主题。",
			en: "Light, dark and fallback code-block themes.",
		},
	},
	{
		id: "llms",
		file: "llms.yaml",
		path: "config/llms.yaml",
		label: { zh_CN: "LLMs 索引", en: "LLMs index" },
		description: {
			zh_CN: "llms.txt 入口、全量正文、排除标签与核心页面。",
			en: "llms.txt, full text, exclusions and core pages.",
		},
	},
	{
		id: "font",
		file: "font.yaml",
		path: "config/font.yaml",
		label: { zh_CN: "字体系统", en: "Fonts" },
		description: {
			zh_CN: "正文字体、CJK、等宽字体、变体和体积预算。",
			en: "Body, CJK and mono families, variants and budgets.",
		},
	},
	{
		id: "umami",
		file: "umami.yaml",
		path: "config/umami.yaml",
		label: { zh_CN: "Umami 统计", en: "Umami analytics" },
		description: {
			zh_CN: "可选的 Umami 分享页与访问采集配置。",
			en: "Optional Umami sharing and analytics.",
		},
	},
] as const;

export type SiteConfigDomainId =
	(typeof siteConfigDomainDefinitions)[number]["id"];
export type SiteConfigDomainDefinition =
	(typeof siteConfigDomainDefinitions)[number];

export const siteConfigDomainIds = siteConfigDomainDefinitions.map(
	(domain) => domain.id,
) as SiteConfigDomainId[];

export interface SiteConfigFileState {
	id: SiteConfigDomainId;
	path: string;
	present: boolean;
	hash: string;
	/**
	 * Parsed content of the override file. The structured forms only consume
	 * known fields; unknown fields are surfaced separately so a newer Inkbloom
	 * release can add configuration without making this Studio version reject it.
	 */
	values?: Record<string, unknown>;
	/** Future fields detected against the generated configuration JSON Schema. */
	unknown?: Record<string, unknown>;
}

export type SiteConfigPatch = Record<string, unknown>;

export const permalinkPlaceholderNames = [
	"year",
	"monthnum",
	"day",
	"hour",
	"minute",
	"second",
	"post_id",
	"postname",
	"raw_postname",
	"category",
] as const;

export type PermalinkFormatIssue =
	| "empty"
	| "too-long"
	| "leading-or-trailing-slash"
	| "unsafe-segment"
	| "unknown-token"
	| "missing-dynamic-token";

const uniquePermalinkTokens = new Set(["post_id", "postname", "raw_postname"]);

export function permalinkFormatIssue(
	format: string,
): PermalinkFormatIssue | null {
	const value = format.trim();
	if (!value) return "empty";
	if (value.length > 500) return "too-long";
	if (value.startsWith("/") || value.endsWith("/"))
		return "leading-or-trailing-slash";
	if (value.includes("//") || value.includes("..")) return "unsafe-segment";
	const tokens = [...value.matchAll(/%([a-z_]+)%/g)].map((match) => match[1]);
	if (
		tokens.some(
			(token) =>
				!permalinkPlaceholderNames.includes(
					token as (typeof permalinkPlaceholderNames)[number],
				),
		)
	)
		return "unknown-token";
	const literal = value.replace(/%[a-z_]+%/g, "");
	if (!/^[a-z0-9._/-]*$/i.test(literal)) return "unsafe-segment";
	if (!tokens.some((token) => uniquePermalinkTokens.has(token)))
		return "missing-dynamic-token";
	return null;
}

export function permalinkSample(format: string): string {
	const values: Record<(typeof permalinkPlaceholderNames)[number], string> = {
		year: "2026",
		monthnum: "11",
		day: "30",
		hour: "12",
		minute: "08",
		second: "30",
		post_id: "42",
		postname: "inkbloom",
		raw_postname: "Inkbloom-Post",
		category: "notes",
	};
	const rendered = format
		.replace(/%([a-z_]+)%/g, (token, name: string) => {
			const key = name as (typeof permalinkPlaceholderNames)[number];
			return key in values ? values[key] : token;
		})
		.replace(/^\/+|\/+$/g, "");
	return rendered ? `/${rendered}/` : "/";
}

export function cloneConfigValue<T>(value: T): T {
	return structuredClone(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function valuesEqual(left: unknown, right: unknown): boolean {
	if (Object.is(left, right)) return true;
	if (Array.isArray(left) && Array.isArray(right))
		return JSON.stringify(left) === JSON.stringify(right);
	if (isPlainObject(left) && isPlainObject(right)) {
		const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
		for (const key of keys)
			if (!valuesEqual(left[key], right[key])) return false;
		return true;
	}
	return false;
}

function diffValue(
	previous: unknown,
	next: unknown,
): { changed: boolean; value?: unknown } {
	if (valuesEqual(previous, next)) return { changed: false };
	if (next === undefined) return { changed: true, value: null };
	if (Array.isArray(next) || !isPlainObject(next))
		return { changed: true, value: cloneConfigValue(next) };
	if (!isPlainObject(previous))
		return { changed: true, value: cloneConfigValue(next) };

	const patch: Record<string, unknown> = {};
	const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
	for (const key of keys) {
		const result = diffValue(previous[key], next[key]);
		if (result.changed) patch[key] = result.value;
	}
	return Object.keys(patch).length
		? { changed: true, value: patch }
		: { changed: false };
}

/** Produce a minimal JSON-safe patch. `null` means delete an optional key. */
export function createSiteConfigPatch(
	previous: unknown,
	next: unknown,
): SiteConfigPatch {
	const result = diffValue(previous, next);
	if (!result.changed) return {};
	if (!isPlainObject(result.value))
		throw new TypeError("The top-level configuration must be an object");
	return result.value;
}

/**
 * Return the part of a configuration override not present in the known default
 * shape. Object keys are compared structurally; array entries are treated as
 * values because their item schema is owned by the corresponding typed form.
 */
export function extractUnknownConfigFields(
	source: unknown,
	known: unknown,
): Record<string, unknown> {
	if (!isPlainObject(source)) return {};
	if (!isPlainObject(known)) return cloneConfigValue(source);
	const unknown: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(source)) {
		// These names are never configuration fields. Copying `__proto__` with
		// assignment would mutate the result's prototype instead of adding data.
		if (key === "__proto__" || key === "constructor" || key === "prototype")
			continue;
		if (!Object.hasOwn(known, key)) {
			Object.defineProperty(unknown, key, {
				value: cloneConfigValue(value),
				enumerable: true,
				configurable: true,
				writable: true,
			});
			continue;
		}
		const nested = extractUnknownConfigFields(value, known[key]);
		if (Object.keys(nested).length)
			Object.defineProperty(unknown, key, {
				value: nested,
				enumerable: true,
				configurable: true,
				writable: true,
			});
	}
	return unknown;
}

export function siteConfigDomainDefinition(
	id: SiteConfigDomainId,
): SiteConfigDomainDefinition {
	const definition = siteConfigDomainDefinitions.find(
		(domain) => domain.id === id,
	);
	if (!definition) throw new Error(`Unknown site configuration domain: ${id}`);
	return definition;
}
