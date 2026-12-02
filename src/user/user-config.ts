/**
 * 用户配置覆盖层（由 `pnpm content:sync` 生成，请勿手工编辑）。
 *
 * 内容来自内容仓的以下文件，改配置请改那边：
 * - config/site.yaml
 * - config/profile.yaml
 *
 * 每个领域的类型标注让 `tsc` 直接校验已知字段：越界的枚举、填错的类型
 * 都会在这里报错；上游新增/尚未建模的字段会被保留，避免阻断升级。
 */

import type { ProfileConfig, SiteConfig } from "@/types/config";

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

// config/site.yaml
const site: DeepPartial<SiteConfig> = {
	site: "https://blog.spacedo.org",
	base: "/",
	title: "SpaceDo Blog",
	subtitle: "Writing, notes and things I keep coming back to",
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
		wallpaperMode: true,
		layoutMode: true,
		reduceMotion: true,
		texture: true,
	},
	wallpaperMode: {
		defaultMode: "banner",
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
	avatar: "assets/images/demo-avatar.webp",
	name: "SpaceDo",
	bio: "记录一些想法、笔记和反复回来看的东西。",
	links: [
		{
			name: "GitHub",
			icon: "fa7-brands:github",
			url: "https://github.com/Self-Command",
		},
		{
			name: "RSS",
			icon: "fa7-solid:rss",
			url: "/rss.xml",
		},
	],
};

/** 领域名 -> 该领域的用户覆盖值（仅包含用户显式声明的键）。 */
export const userConfigOverrides: Readonly<Record<string, unknown>> = {
	site,
	profile,
};

/** 本次生成消费了内容仓中的哪些文件，用于溯源与错误提示。 */
export const userConfigSources: readonly string[] = [
	"config/site.yaml",
	"config/profile.yaml",
];
