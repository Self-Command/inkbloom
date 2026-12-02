import Key from "@i18n/i18nKey";

/**
 * Authoring capability registry. This describes where each Inkbloom surface
 * belongs; it does not imply that the current Studio UI can write it.
 */
export const studioModuleSurfaces = [
	"writer",
	"data",
	"config",
	"asset",
	"derived",
] as const;
export type StudioModuleSurface = (typeof studioModuleSurfaces)[number];

export const studioModuleStatuses = [
	"ready",
	"planned",
	"external",
	"derived",
] as const;
export type StudioModuleStatus = (typeof studioModuleStatuses)[number];

export interface StudioModuleCapabilities {
	list: boolean;
	read: boolean;
	create: boolean;
	update: boolean;
	delete: boolean;
	preview: boolean;
	history: boolean;
}

export interface StudioModuleDefinition {
	id: string;
	surface: StudioModuleSurface;
	labelKey: Key;
	descriptionKey?: Key;
	icon: string;
	sourcePaths: readonly string[];
	route?: string;
	status: StudioModuleStatus;
	readOnly: boolean;
	capabilities: StudioModuleCapabilities;
}

export interface StudioModuleGroup {
	surface: StudioModuleSurface;
	modules: readonly StudioModuleDefinition[];
}

export interface StudioModuleRegistryShape {
	surfaces: readonly StudioModuleSurface[];
	statuses: readonly StudioModuleStatus[];
	modules: readonly StudioModuleDefinition[];
	group: (
		modules?: readonly StudioModuleDefinition[],
	) => readonly StudioModuleGroup[];
	assert: () => number;
}

const unavailable: StudioModuleCapabilities = {
	list: false,
	read: false,
	create: false,
	update: false,
	delete: false,
	preview: false,
	history: false,
};
const capability = (
	overrides: Partial<StudioModuleCapabilities> = {},
): StudioModuleCapabilities => ({ ...unavailable, ...overrides });

export const studioModules: readonly StudioModuleDefinition[] = [
	{
		id: "posts",
		surface: "writer",
		labelKey: Key.asSModuleArticles,
		descriptionKey: Key.asCRepositoryContent,
		icon: "doc",
		sourcePaths: ["src/content/posts/**/*.md", "src/content/posts/**/*.mdx"],
		route: "/archive/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			preview: true,
		}),
	},
	{
		id: "moments",
		surface: "writer",
		labelKey: Key.moments,
		descriptionKey: Key.momentsBanner,
		icon: "edit",
		sourcePaths: ["src/content/moments/*.md"],
		route: "/moments/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
			preview: true,
		}),
	},
	{
		id: "series",
		surface: "writer",
		labelKey: Key.series,
		icon: "book",
		sourcePaths: ["src/content/series/*.md"],
		route: "/series/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
			preview: true,
		}),
	},
	{
		id: "pages",
		surface: "writer",
		labelKey: Key.asSModulePages,
		icon: "text",
		sourcePaths: ["src/content/spec/*.md"],
		route: "/about/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			preview: true,
		}),
	},
	{
		id: "friends",
		surface: "data",
		labelKey: Key.friends,
		descriptionKey: Key.friendsBanner,
		icon: "star",
		sourcePaths: [
			"src/data/friends.ts",
			"src/config/friendsConfig.ts",
			"src/types/friendsConfig.ts",
		],
		route: "/friends/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "projects",
		surface: "data",
		labelKey: Key.projects,
		descriptionKey: Key.projectsBanner,
		icon: "folder",
		sourcePaths: [
			"src/data/projects.ts",
			"src/config/projectsConfig.ts",
			"src/types/projectsConfig.ts",
		],
		route: "/projects/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "skills",
		surface: "data",
		labelKey: Key.skills,
		descriptionKey: Key.skillsBanner,
		icon: "check",
		sourcePaths: [
			"src/data/skills.ts",
			"src/config/skillsConfig.ts",
			"src/types/skillsConfig.ts",
		],
		route: "/skills/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "devices",
		surface: "data",
		labelKey: Key.devices,
		descriptionKey: Key.devicesBanner,
		icon: "monitor",
		sourcePaths: [
			"src/data/devices.ts",
			"src/config/devicesConfig.ts",
			"src/types/devicesConfig.ts",
		],
		route: "/devices/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "games",
		surface: "data",
		labelKey: Key.games,
		descriptionKey: Key.gamesBanner,
		icon: "grid",
		sourcePaths: [
			"src/data/games.ts",
			"src/config/gamesConfig.ts",
			"src/types/gamesConfig.ts",
		],
		route: "/games/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "timeline",
		surface: "data",
		labelKey: Key.timeline,
		descriptionKey: Key.timelineBanner,
		icon: "history",
		sourcePaths: [
			"src/data/timeline.ts",
			"src/config/timelineConfig.ts",
			"src/types/timelineConfig.ts",
		],
		route: "/timeline/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "compass",
		surface: "data",
		labelKey: Key.compass,
		descriptionKey: Key.compassBanner,
		icon: "filter",
		sourcePaths: [
			"src/data/compass.ts",
			"src/config/compassConfig.ts",
			"src/types/compassConfig.ts",
		],
		route: "/compass/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "git-history",
		surface: "data",
		labelKey: Key.asHistory,
		descriptionKey: Key.asGLocalReadOnly,
		icon: "git",
		sourcePaths: [
			"src/integration/studio-git.ts",
			"src/components/organisms/affine-studio/FilesView.tsx",
			"src/components/organisms/affine-studio/HistoryView.tsx",
		],
		route: "/studio/history/",
		status: "ready",
		readOnly: true,
		capabilities: capability({ list: true, read: true, history: true }),
	},
	{
		id: "site-config",
		surface: "config",
		labelKey: Key.asSModuleSite,
		icon: "settings",
		sourcePaths: ["content/config/site.yaml", "src/config/siteConfig.ts"],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "profile",
		surface: "config",
		labelKey: Key.asSModuleProfile,
		icon: "star",
		sourcePaths: ["content/config/profile.yaml", "src/config/profileConfig.ts"],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "navigation",
		surface: "config",
		labelKey: Key.asSModuleNavigation,
		icon: "panel",
		sourcePaths: ["content/config/nav-bar.yaml", "src/config/navBarConfig.ts"],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "sidebar",
		surface: "config",
		labelKey: Key.sidebar,
		icon: "panel",
		sourcePaths: [
			"content/config/sidebar.yaml",
			"src/config/sidebarConfig.ts",
			"src/types/sidebarConfig.ts",
		],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "music",
		surface: "config",
		labelKey: Key.musicPlayerTitle,
		icon: "star",
		sourcePaths: [
			"content/config/music.yaml",
			"src/config/musicConfig.ts",
			"src/data/music.ts",
		],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "announcement",
		surface: "config",
		labelKey: Key.announcement,
		icon: "info",
		sourcePaths: [
			"content/config/announcement.yaml",
			"src/config/announcementConfig.ts",
		],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "comments",
		surface: "config",
		labelKey: Key.comments,
		icon: "quote",
		sourcePaths: [
			"content/config/comment.yaml",
			"src/config/commentConfig.ts",
			"src/content.config.ts",
		],
		route: "/studio/settings/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
		}),
	},
	{
		id: "albums",
		surface: "asset",
		labelKey: Key.albums,
		descriptionKey: Key.albumsBanner,
		icon: "image",
		sourcePaths: [
			"public/images/albums/**",
			"src/config/albumsConfig.ts",
			"src/types/album.ts",
		],
		route: "/studio/write/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
			preview: true,
		}),
	},
	{
		id: "anime",
		surface: "data",
		labelKey: Key.anime,
		descriptionKey: Key.animeBanner,
		icon: "star",
		sourcePaths: [
			"src/data/anime.ts",
			"src/data/anime-snapshots/**",
			"content/config/anime.yaml",
			"src/config/animeConfig.ts",
			"scripts/anime/sync.mjs",
		],
		route: "/studio/data/",
		status: "ready",
		readOnly: false,
		capabilities: capability({
			list: true,
			read: true,
			create: true,
			update: true,
			delete: true,
		}),
	},
	{
		id: "categories",
		surface: "derived",
		labelKey: Key.categories,
		icon: "folder",
		sourcePaths: ["src/content/posts/**/*.md → frontmatter.category"],
		route: "/categories/",
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
	{
		id: "tags",
		surface: "derived",
		labelKey: Key.tags,
		icon: "filter",
		sourcePaths: ["src/content/posts/**/*.md → frontmatter.tags"],
		route: "/tags/",
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
	{
		id: "series-index",
		surface: "derived",
		labelKey: Key.series,
		icon: "book",
		sourcePaths: [
			"src/content/series/*.md",
			"src/content/posts/**/*.md → frontmatter.series",
		],
		route: "/series/",
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
	{
		id: "search",
		surface: "derived",
		labelKey: Key.searchPanel,
		icon: "search",
		sourcePaths: ["pagefind.yml", "dist/pagefind/**"],
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
	{
		id: "rss",
		surface: "derived",
		labelKey: Key.rss,
		descriptionKey: Key.rssSubtitle,
		icon: "book",
		sourcePaths: ["src/pages/rss.xml.ts", "src/pages/rss.astro"],
		route: "/rss/",
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
	{
		id: "atom",
		surface: "derived",
		labelKey: Key.atom,
		descriptionKey: Key.atomSubtitle,
		icon: "book",
		sourcePaths: ["src/pages/atom.xml.ts", "src/pages/atom.astro"],
		route: "/atom/",
		status: "derived",
		readOnly: true,
		capabilities: capability(),
	},
];

export function groupStudioModules(
	modules: readonly StudioModuleDefinition[] = studioModules,
): readonly StudioModuleGroup[] {
	return studioModuleSurfaces.map((surface) => ({
		surface,
		modules: modules.filter((module) => module.surface === surface),
	}));
}

export function assertStudioModuleRegistry(): number {
	const ids = new Set<string>();
	for (const module of studioModules) {
		if (ids.has(module.id))
			throw new Error(`Duplicate Studio module id: ${module.id}`);
		ids.add(module.id);
		if (!studioModuleSurfaces.includes(module.surface))
			throw new Error(`Unknown Studio surface: ${module.surface}`);
		if (!studioModuleStatuses.includes(module.status))
			throw new Error(`Unknown Studio status: ${module.status}`);
		if (!module.sourcePaths.length)
			throw new Error(`Studio module has no source path: ${module.id}`);
		if (module.route && !module.route.startsWith("/"))
			throw new Error(`Studio module route must be absolute: ${module.id}`);
	}
	return studioModules.length;
}

export const StudioModuleRegistry: StudioModuleRegistryShape = {
	surfaces: studioModuleSurfaces,
	statuses: studioModuleStatuses,
	modules: studioModules,
	group: groupStudioModules,
	assert: assertStudioModuleRegistry,
} as const;
