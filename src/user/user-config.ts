/**
 * 用户配置覆盖层（由 `pnpm content:sync` 生成，请勿手工编辑）。
 *
 * 内容来自内容仓的以下文件，改配置请改那边：
 * - config/site.yaml
 * - config/profile.yaml
 * - config/announcement.yaml
 * - config/sidebar.yaml
 * - config/skills.yaml
 * - config/projects.yaml
 * - config/timeline.yaml
 * - config/devices.yaml
 * - config/games.yaml
 * - config/music.yaml
 * - config/anime.yaml
 * - config/llms.yaml
 * - config/friends.yaml
 * - config/moments.yaml
 * - config/albums.yaml
 * - config/compass.yaml
 * - config/series.yaml
 * - config/nav-bar.yaml
 *
 * 每个领域的类型标注让 `tsc` 直接校验已知字段：越界的枚举、填错的类型
 * 都会在这里报错；上游新增/尚未建模的字段会被保留，避免阻断升级。
 */

import type { AlbumsConfig } from "@/types/albumsConfig";
import type { AnimeConfig } from "@/types/animeConfig";
import type { AnnouncementConfig } from "@/types/announcementConfig";
import type { CompassConfig } from "@/types/compassConfig";
import type { ProfileConfig, SiteConfig } from "@/types/config";
import type { DevicesConfig } from "@/types/devicesConfig";
import type { FriendsConfig } from "@/types/friendsConfig";
import type { GamesConfig } from "@/types/gamesConfig";
import type { LlmsConfig } from "@/types/llmsConfig";
import type { MomentsConfig } from "@/types/momentsConfig";
import type { MusicConfig } from "@/types/musicConfig";
import type { NavBarConfigOverride } from "@/types/navBarConfig";
import type { ProjectsConfig } from "@/types/projectsConfig";
import type { SeriesConfig } from "@/types/seriesConfig";
import type { SidebarConfig } from "@/types/sidebarConfig";
import type { SkillsConfig } from "@/types/skillsConfig";
import type { TimelineConfig } from "@/types/timelineConfig";

type WithUnknownObject<T> = T extends object ? T & Record<string, unknown> : T;
/**
 * 用户只需要写想改的键，因此每个领域都按「深度可选」校验。
 *
 * 数组保持原类型不放宽：清单类配置（侧栏 widget、社交链接）的覆盖语义是整体替换，
 * 半个元素没有意义，而且保留完整类型才能让判别联合的 `type` 字段继续生效。
 */
type DeepPartial<T> = T extends readonly (infer U)[]
	? Array<WithUnknownObject<DeepPartial<U>>>
	: T extends object
		? { [K in keyof T]?: DeepPartial<T[K]> } & Record<string, unknown>
		: T;

/**
 * Whole-replacement domains keep their required known fields while
 * accepting additional keys introduced by a newer content schema.
 */
type OpenObject<T> = T extends readonly (infer U)[]
	? Array<WithUnknownObject<OpenObject<U>>>
	: T extends object
		? { [K in keyof T]: OpenObject<T[K]> } & Record<string, unknown>
		: T;

// config/site.yaml
const site: DeepPartial<SiteConfig> = {
	site: "https://blog.spacedo.org",
	base: "/",
	title: "SpaceDo's Blog",
	subtitle: "写作、笔记，以及反复回看的东西。",
	ogImage: "/logo/icon.webp",
	lang: "zh_CN",
	timeZone: "Asia/Shanghai",
	topAppBar: {
		contentAlign: "center",
	},
	themeColor: {
		hue: 262,
		fixed: false,
		style: "tonalSpot",
		spec: "2025",
	},
	displaySettings: {
		colorStyle: true,
		colorSpec: true,
		wallpaperMode: false,
		layoutMode: true,
		reduceMotion: true,
		texture: true,
	},
	wallpaperMode: {
		defaultMode: "none",
	},
	banner: {
		src: {
			desktop: [],
			mobile: [],
		},
		homeText: {
			enable: false,
		},
	},
	texture: {
		enable: true,
		defaultPreset: "starlight",
		defaultOpacity: 0.12,
		allowMotion: true,
	},
};

// config/profile.yaml
const profile: DeepPartial<ProfileConfig> = {
	avatar: "assets/images/avatar.webp",
	name: "Hua Luo Shen",
	bio: "写作、笔记，以及反复回看的东西。",
	links: [
		{
			name: "RSS",
			icon: "fa7-solid:rss",
			url: "/rss.xml",
		},
	],
};

// config/announcement.yaml
const announcement: DeepPartial<AnnouncementConfig> = {
	title: "欢迎",
	content: "欢迎来到 SpaceDo's Blog。这里会持续记录写作、笔记与构建过程。",
	closable: true,
	link: {
		enable: false,
		text: "",
		url: "",
		external: false,
	},
};

// config/sidebar.yaml
const sidebar: DeepPartial<SidebarConfig> = {
	enable: true,
	arrangement: "dual",
	side: "left",
	components: [
		{
			type: "profile",
			enable: true,
			slot: "top",
		},
		{
			type: "music",
			enable: true,
			slot: "top",
		},
		{
			type: "announcement",
			enable: true,
			slot: "top",
			pages: [
				"home",
			],
		},
		{
			type: "categories",
			enable: true,
			slot: "sticky",
			collapseAfter: 5,
			pages: [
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
				"categories",
				"tags",
				"about",
				"post",
			],
		},
		{
			type: "series",
			enable: true,
			slot: "sticky",
			collapseAfter: 5,
			pages: [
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
				"post",
			],
		},
		{
			type: "tags",
			enable: true,
			slot: "sticky",
			collapseAfter: 6,
			pages: [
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
				"categories",
				"tags",
				"about",
				"post",
			],
		},
		{
			type: "stats",
			enable: true,
			slot: "top",
			column: "secondary",
			pages: [
				"home",
				"archive",
				"categories",
				"tags",
			],
		},
		{
			type: "calendar",
			enable: true,
			slot: "top",
			column: "secondary",
		},
		{
			type: "toc",
			enable: true,
			slot: "sticky",
			column: "secondary",
			pages: [
				"post",
			],
		},
	],
};

// config/skills.yaml
const skills: DeepPartial<SkillsConfig> = {
	enable: true,
};

// config/projects.yaml
const projects: DeepPartial<ProjectsConfig> = {
	enable: true,
};

// config/timeline.yaml
const timeline: DeepPartial<TimelineConfig> = {
	enable: true,
};

// config/devices.yaml
const devices: DeepPartial<DevicesConfig> = {
	enable: true,
};

// config/games.yaml
const games: DeepPartial<GamesConfig> = {
	enable: true,
};

// config/music.yaml
const music: DeepPartial<MusicConfig> = {
	enable: true,
	provider: "custom",
	tracks: [
		{
			id: "cl",
			title: "春雷の頃",
			artist: "22/7",
			cover: "/logo/icon.webp",
			source: "/assets/music/url/cl.mp3",
			duration: 242,
		},
	],
	defaultVolume: 0.7,
	defaultMode: "sequence",
};

// config/anime.yaml
const anime: DeepPartial<AnimeConfig> = {
	enable: true,
};

// config/llms.yaml
const llms: DeepPartial<LlmsConfig> = {
	enable: true,
	generateFull: true,
	siteSummary: "Hua Luo Shen 的个人博客，记录写作、笔记与持续构建的过程。",
	corePages: [
		{
			title: "首页",
			url: "/",
			description: "最新文章与站点入口。",
		},
		{
			title: "归档",
			url: "/archive/",
			description: "按时间浏览全部文章。",
		},
		{
			title: "关于",
			url: "/about/",
			description: "关于作者与本站。",
		},
	],
};

// config/friends.yaml
const friends: DeepPartial<FriendsConfig> = {
	enable: true,
};

// config/moments.yaml
const moments: DeepPartial<MomentsConfig> = {
	enable: true,
};

// config/albums.yaml
const albums: DeepPartial<AlbumsConfig> = {
	enable: true,
};

// config/compass.yaml
const compass: DeepPartial<CompassConfig> = {
	enable: true,
};

// config/series.yaml
const series: DeepPartial<SeriesConfig> = {
	enable: true,
};

// config/nav-bar.yaml
const navBar: OpenObject<NavBarConfigOverride> = {
	links: [
		{
			preset: "Home",
		},
		{
			preset: "Archive",
		},
		{
			preset: "Friends",
		},
		{
			preset: "Moments",
		},
		{
			preset: "Anime",
		},
		{
			preset: "Compass",
			name: "罗盘",
		},
		{
			preset: "Albums",
		},
		{
			name: "$t:more",
			icon: "material-symbols:apps-rounded",
			children: [
				{
					preset: "Timeline",
				},
				{
					preset: "Projects",
				},
				{
					preset: "Devices",
					name: "设备",
				},
				{
					preset: "Games",
				},
				{
					preset: "Skills",
				},
				{
					preset: "Categories",
				},
				{
					preset: "Tags",
				},
				{
					preset: "Series",
				},
				{
					preset: "About",
				},
				{
					preset: "GitHub",
					url: "https://github.com/Self-Command/Shirone",
				},
			],
		},
	],
};

/** 领域名 -> 该领域的用户覆盖值（仅包含用户显式声明的键）。 */
export const userConfigOverrides: Readonly<Record<string, unknown>> = {
	site,
	profile,
	announcement,
	sidebar,
	skills,
	projects,
	timeline,
	devices,
	games,
	music,
	anime,
	llms,
	friends,
	moments,
	albums,
	compass,
	series,
	navBar,
};

/** 本次生成消费了内容仓中的哪些文件，用于溯源与错误提示。 */
export const userConfigSources: readonly string[] = [
	"config/site.yaml",
	"config/profile.yaml",
	"config/announcement.yaml",
	"config/sidebar.yaml",
	"config/skills.yaml",
	"config/projects.yaml",
	"config/timeline.yaml",
	"config/devices.yaml",
	"config/games.yaml",
	"config/music.yaml",
	"config/anime.yaml",
	"config/llms.yaml",
	"config/friends.yaml",
	"config/moments.yaml",
	"config/albums.yaml",
	"config/compass.yaml",
	"config/series.yaml",
	"config/nav-bar.yaml",
];
