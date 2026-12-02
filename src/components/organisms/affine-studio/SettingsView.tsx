import {
	Button,
	Icon,
	Input,
	Select,
	Toggle,
} from "@components/molecules/affine/ui";
import { THEME_CHANGE_EVENT } from "@constants/constants";
import Key from "@i18n/i18nKey";
import { siteSettingsText as t } from "@i18n/site-settings-copy";
import {
	getHue,
	getMotionPreference,
	getStoredTheme,
	setHue,
	setMotionPreference,
	setTheme,
} from "@utils/setting-utils";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	aboutConfig,
	albumsConfig,
	animeConfig,
	compassConfig,
	contextMenuConfig,
	devicesConfig,
	expressiveCodeConfig,
	fabConfig,
	fontConfig,
	friendsConfig,
	gamesConfig,
	imageBloomConfig,
	llmsConfig,
	momentsConfig,
	projectsConfig,
	seriesConfig,
	skillsConfig,
	timelineConfig,
	umamiConfig,
} from "@/config";
import { announcementConfig } from "@/config/announcementConfig";
import { articleConfig } from "@/config/articleConfig";
import { commentConfig } from "@/config/commentConfig";
import { footerConfig } from "@/config/footerConfig";
import { licenseConfig } from "@/config/licenseConfig";
import { musicConfig } from "@/config/musicConfig";
import { navBarConfig } from "@/config/navBarConfig";
import { permalinkConfig } from "@/config/permalinkConfig";
import { postListConfig } from "@/config/postListConfig";
import { profileConfig } from "@/config/profileConfig";
import { sidebarConfig } from "@/config/sidebarConfig";
import { siteConfig } from "@/config/siteConfig";
import type { AnnouncementConfig } from "@/types/announcementConfig";
import type { ArticleConfig } from "@/types/articleConfig";
import type { CommentConfig } from "@/types/commentConfig";
import type {
	LIGHT_DARK_MODE,
	LicenseConfig,
	ProfileConfig,
	SiteConfig,
} from "@/types/config";
import type { FooterConfig } from "@/types/footerConfig";
import type { MusicConfig } from "@/types/musicConfig";
import type { NavBarConfig } from "@/types/navBarConfig";
import type { PermalinkConfig } from "@/types/permalinkConfig";
import type { PostListConfig } from "@/types/postListConfig";
import type { SidebarConfig } from "@/types/sidebarConfig";
import { AdvancedConfigFields } from "./AdvancedConfigFields";
import {
	AnnouncementConfigSection,
	ArticleConfigSection,
	CommentsConfigSection,
	ContextMenuConfigSection,
	type EditablePageConfig,
	ExpressiveCodeConfigSection,
	FabConfigSection,
	FontConfigSection,
	FooterConfigSection,
	ImageBloomConfigSection,
	LicenseConfigSection,
	LlmsConfigSection,
	MusicConfigSection,
	NavigationConfigSection,
	PageModuleConfigSection,
	PermalinkConfigSection,
	PostListConfigSection,
	ProfileConfigSection,
	SidebarConfigSection,
	SiteConfigSection,
	UmamiConfigSection,
} from "./SiteConfigSections";
import {
	cloneConfigValue,
	createSiteConfigPatch,
	extractUnknownConfigFields,
	permalinkFormatIssue,
	type SiteConfigDomainId,
	type SiteConfigFileState,
} from "./site-config-model";
import { studioText as i18n } from "./studio-locale";
import {
	groupStudioModules,
	type StudioModuleStatus,
	type StudioModuleSurface,
} from "./studio-modules";
import type { StudioPageProps } from "./types";
import "./settings.css";

/* AFFiNE 92fa9106 donor bodies, MIT:
 * packages/frontend/core/src/desktop/dialogs/setting/setting-sidebar/{index.tsx,style.css.ts}
 * general-setting/appearance/index.tsx, workspace-setting/preference/profile.tsx
 * packages/frontend/component/src/components/setting-components/{setting-row.tsx,
 * setting-header.tsx,wrapper.tsx,share.css.ts}. Their compact sidebar, 560px body,
 * separated groups and two-column rows are retained in a full-page route.
 */
type Preferences = {
	name: string;
	author: string;
	folder: string;
	defaultStatus: string;
	mode: string;
	hue: string;
	reduceMotion: boolean;
};
const storageKey = "inkbloom:affine-studio:settings:v1";
const defaults: Preferences = {
	name: siteConfig.title,
	author: profileConfig.name,
	folder: "src/content/posts",
	defaultStatus: "draft",
	mode: "auto",
	hue: String(siteConfig.themeColor.hue),
	reduceMotion: false,
};
const tr = (key: Key) => i18n(key);
const moduleSurfaceKey: Record<StudioModuleSurface, Key> = {
	writer: Key.asSModuleSurfaceWriter,
	data: Key.asSModuleSurfaceData,
	config: Key.asSModuleSurfaceConfig,
	asset: Key.asSModuleSurfaceAsset,
	derived: Key.asSModuleSurfaceDerived,
};
const moduleStatusKey: Record<StudioModuleStatus, Key> = {
	ready: Key.asSModuleReady,
	planned: Key.asSModulePlanned,
	external: Key.asSModuleExternal,
	derived: Key.asSModuleDerived,
};
const moduleGroups = groupStudioModules();

type SettingsSection =
	| "appearance"
	| "site"
	| "profile"
	| "navigation"
	| "sidebar"
	| "announcement"
	| "comments"
	| "music"
	| "article"
	| "postList"
	| "license"
	| "permalink"
	| "footer"
	| "pages"
	| "interactions"
	| "llms"
	| "umami"
	| "publishing"
	| "modules";

const pageConfigDomains = [
	"about",
	"friends",
	"moments",
	"anime",
	"albums",
	"compass",
	"series",
	"skills",
	"projects",
	"timeline",
	"devices",
	"games",
] as const;
type PageConfigDomain = (typeof pageConfigDomains)[number];
const pageDomainLabelKeys = {
	about: "pageAbout",
	friends: "pageFriends",
	moments: "pageMoments",
	anime: "pageAnime",
	albums: "pageAlbums",
	compass: "pageCompass",
	series: "pageSeries",
	skills: "pageSkills",
	projects: "pageProjects",
	timeline: "pageTimeline",
	devices: "pageDevices",
	games: "pageGames",
} as const;

const interactionConfigDomains = [
	"fab",
	"imageBloom",
	"contextMenu",
	"expressiveCode",
	"font",
] as const;
type InteractionConfigDomain = (typeof interactionConfigDomains)[number];
const interactionDomainLabelKeys = {
	fab: "fabGlobal",
	imageBloom: "imageBloom",
	contextMenu: "contextMenu",
	expressiveCode: "codeTheme",
	font: "fontFamilies",
} as const;

interface ConfigBundle {
	site: SiteConfig;
	profile: ProfileConfig;
	navigation: NavBarConfig;
	sidebar: SidebarConfig;
	announcement: AnnouncementConfig;
	comments: CommentConfig;
	music: MusicConfig;
	article: ArticleConfig;
	postList: PostListConfig;
	license: LicenseConfig;
	permalink: PermalinkConfig;
	footer: FooterConfig;
	about: typeof aboutConfig;
	friends: typeof friendsConfig;
	moments: typeof momentsConfig;
	anime: typeof animeConfig;
	albums: typeof albumsConfig;
	compass: typeof compassConfig;
	series: typeof seriesConfig;
	skills: typeof skillsConfig;
	projects: typeof projectsConfig;
	timeline: typeof timelineConfig;
	devices: typeof devicesConfig;
	games: typeof gamesConfig;
	fab: typeof fabConfig;
	imageBloom: typeof imageBloomConfig;
	contextMenu: typeof contextMenuConfig;
	expressiveCode: typeof expressiveCodeConfig;
	llms: typeof llmsConfig;
	font: typeof fontConfig;
	umami: typeof umamiConfig;
}

type ConfigDomainKey = keyof ConfigBundle;

function isPlainConfigObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeConfigDefaults(defaults: unknown, override: unknown): unknown {
	if (Array.isArray(override) || !isPlainConfigObject(override))
		return cloneConfigValue(override);
	if (!isPlainConfigObject(defaults)) return cloneConfigValue(override);
	const merged = cloneConfigValue(defaults);
	for (const [key, value] of Object.entries(override)) {
		if (key === "__proto__" || key === "constructor" || key === "prototype")
			continue;
		merged[key] = mergeConfigDefaults(merged[key], value);
	}
	return merged;
}

function stripUnknownConfigFields(source: unknown, unknown: unknown): unknown {
	if (!isPlainConfigObject(source) || !isPlainConfigObject(unknown))
		return source;
	const known = cloneConfigValue(source);
	for (const [key, value] of Object.entries(unknown)) {
		if (!Object.hasOwn(known, key)) continue;
		if (isPlainConfigObject(value) && isPlainConfigObject(known[key]))
			known[key] = stripUnknownConfigFields(known[key], value);
		else delete known[key];
	}
	return known;
}

const configDomainBySection: Partial<
	Record<SettingsSection, SiteConfigDomainId>
> = {
	site: "site",
	profile: "profile",
	navigation: "navigation",
	sidebar: "sidebar",
	announcement: "announcement",
	comments: "comments",
	music: "music",
	article: "article",
	postList: "postList",
	license: "license",
	permalink: "permalink",
	footer: "footer",
	llms: "llms",
	umami: "umami",
};

const configKeyByDomain: Record<SiteConfigDomainId, ConfigDomainKey> = {
	site: "site",
	profile: "profile",
	navigation: "navigation",
	sidebar: "sidebar",
	announcement: "announcement",
	comments: "comments",
	music: "music",
	article: "article",
	postList: "postList",
	license: "license",
	permalink: "permalink",
	footer: "footer",
	about: "about",
	friends: "friends",
	moments: "moments",
	anime: "anime",
	albums: "albums",
	compass: "compass",
	series: "series",
	skills: "skills",
	projects: "projects",
	timeline: "timeline",
	devices: "devices",
	games: "games",
	fab: "fab",
	imageBloom: "imageBloom",
	contextMenu: "contextMenu",
	expressiveCode: "expressiveCode",
	llms: "llms",
	font: "font",
	umami: "umami",
};

const configSectionLabels: Partial<Record<SettingsSection, string>> = {
	site: t("site"),
	profile: t("profile"),
	navigation: t("navigation"),
	sidebar: t("sidebar"),
	announcement: t("announcement"),
	comments: t("comments"),
	music: t("music"),
	article: t("article"),
	postList: t("postList"),
	license: t("license"),
	permalink: t("permalink"),
	footer: t("footer"),
	pages: t("pageModules"),
	interactions: t("interactions"),
	llms: t("llms"),
	umami: t("umami"),
};

const configSectionDescriptions: Partial<Record<SettingsSection, string>> = {
	site: t("siteIntro"),
	profile: t("profileIntro"),
	navigation: t("navigationIntro"),
	sidebar: t("sidebarIntro"),
	announcement: t("announcementIntro"),
	comments: t("commentsIntro"),
	music: t("musicIntro"),
	article: t("articleIntro"),
	postList: t("postListIntro"),
	license: t("licenseIntro"),
	permalink: t("permalinkIntro"),
	footer: t("footerIntro"),
	pages: t("pagesIntro"),
	interactions: t("interactionsIntro"),
	llms: t("llmsIntro"),
	umami: t("umamiIntro"),
};

function createConfigBundle(): ConfigBundle {
	return {
		site: cloneConfigValue(siteConfig),
		profile: cloneConfigValue(profileConfig),
		navigation: cloneConfigValue(navBarConfig),
		sidebar: cloneConfigValue(sidebarConfig),
		announcement: cloneConfigValue(announcementConfig),
		comments: cloneConfigValue(commentConfig),
		music: cloneConfigValue(musicConfig),
		article: cloneConfigValue(articleConfig),
		postList: cloneConfigValue(postListConfig),
		license: cloneConfigValue(licenseConfig),
		permalink: cloneConfigValue(permalinkConfig),
		footer: cloneConfigValue(footerConfig),
		about: cloneConfigValue(aboutConfig),
		friends: cloneConfigValue(friendsConfig),
		moments: cloneConfigValue(momentsConfig),
		anime: cloneConfigValue(animeConfig),
		albums: cloneConfigValue(albumsConfig),
		compass: cloneConfigValue(compassConfig),
		series: cloneConfigValue(seriesConfig),
		skills: cloneConfigValue(skillsConfig),
		projects: cloneConfigValue(projectsConfig),
		timeline: cloneConfigValue(timelineConfig),
		devices: cloneConfigValue(devicesConfig),
		games: cloneConfigValue(gamesConfig),
		fab: cloneConfigValue(fabConfig),
		imageBloom: cloneConfigValue(imageBloomConfig),
		contextMenu: cloneConfigValue(contextMenuConfig),
		expressiveCode: cloneConfigValue(expressiveCodeConfig),
		llms: cloneConfigValue(llmsConfig),
		font: cloneConfigValue(fontConfig),
		umami: cloneConfigValue(umamiConfig),
	};
}

function isWebOrLocalUrl(value: string): boolean {
	if (!value.trim()) return false;
	if (
		value.startsWith("/") ||
		value.startsWith("./") ||
		value.startsWith("../") ||
		value.startsWith("assets/") ||
		value.startsWith("images/") ||
		value.startsWith("#")
	)
		return true;
	try {
		return ["http:", "https:"].includes(new URL(value).protocol);
	} catch {
		return false;
	}
}

function navigationIsValid(links: NavBarConfig["links"], depth = 0): boolean {
	if (depth > 3) return false;
	return links.every(
		(link) =>
			link.name.trim().length > 0 &&
			(!link.url || isWebOrLocalUrl(link.url)) &&
			(!link.children || navigationIsValid(link.children, depth + 1)),
	);
}

function bannerSourceIsValid(
	source: SiteConfig["banner"]["src"]["desktop"],
): boolean {
	const lists = Array.isArray(source) ? [source] : [source.light, source.dark];
	return lists.every((list) => list.every((entry) => isWebOrLocalUrl(entry)));
}

function validateConfig(
	domain: SiteConfigDomainId,
	config: ConfigBundle,
): string {
	const site = config.site;
	const profile = config.profile;
	const announcement = config.announcement;
	const comments = config.comments;
	const music = config.music;
	if (domain === "site") {
		if (
			!site.title.trim() ||
			!isWebOrLocalUrl(site.site) ||
			!site.site.startsWith("http")
		)
			return t("validationRequired");
		if (
			!Number.isFinite(site.themeColor.hue) ||
			site.themeColor.hue < 0 ||
			site.themeColor.hue > 360
		)
			return t("validationHue");
		if (site.banner.carousel.interval < 3000) return t("validationRequired");
		if (
			(site.ogImage && !isWebOrLocalUrl(site.ogImage)) ||
			!bannerSourceIsValid(site.banner.src.desktop) ||
			!bannerSourceIsValid(site.banner.src.mobile)
		)
			return t("validationUrl");
	}
	if (domain === "profile") {
		if (
			!profile.name.trim() ||
			profile.links.some(
				(link) => !link.name.trim() || !isWebOrLocalUrl(link.url),
			)
		)
			return t("validationRequired");
	}
	if (domain === "navigation" && !navigationIsValid(config.navigation.links))
		return t("validationRequired");
	if (domain === "announcement") {
		if (!announcement.content.trim()) return t("validationRequired");
		if (
			announcement.link?.enable &&
			(!announcement.link.text.trim() ||
				!isWebOrLocalUrl(announcement.link.url))
		)
			return t("validationUrl");
	}
	if (domain === "comments" && comments.enable) {
		if (comments.provider === "none") return t("validationRequired");
		if (comments.provider === "twikoo" && !comments.twikoo.envId.trim())
			return t("validationRequired");
		if (
			comments.provider === "giscus" &&
			(!comments.giscus.repo.trim() ||
				!comments.giscus.repoId.trim() ||
				!comments.giscus.categoryId.trim())
		)
			return t("validationRequired");
		if (
			comments.provider === "waline" &&
			!isWebOrLocalUrl(comments.waline?.serverURL ?? "")
		)
			return t("validationUrl");
	}
	if (domain === "music") {
		if (
			!Number.isFinite(music.defaultVolume) ||
			music.defaultVolume < 0 ||
			music.defaultVolume > 1
		)
			return t("validationVolume");
		const provider = music.provider ?? "local";
		if (
			(provider === "meting" || provider === "mixed") &&
			!music.meting?.id?.trim()
		)
			return t("validationRequired");
		if (
			provider === "custom" &&
			(!music.tracks?.length ||
				music.tracks.some(
					(track) =>
						!track.id.trim() ||
						!track.title.trim() ||
						!isWebOrLocalUrl(track.source),
				))
		)
			return t("validationRequired");
	}
	if (domain === "article") {
		if (
			!Number.isInteger(config.article.lastUpdated.minimumAgeDays) ||
			config.article.lastUpdated.minimumAgeDays < 0 ||
			!Number.isInteger(config.article.discovery.related.count) ||
			config.article.discovery.related.count < 0 ||
			config.article.discovery.related.count > 6 ||
			!Number.isInteger(config.article.discovery.random.count) ||
			config.article.discovery.random.count < 0 ||
			config.article.discovery.random.count > 6
		)
			return t("validationRequired");
	}
	if (domain === "postList") {
		if (
			!Number.isInteger(config.postList.pageSize) ||
			config.postList.pageSize < 1 ||
			config.postList.pageSize > 60
		)
			return t("validationRequired");
	}
	if (
		domain === "license" &&
		config.license.enable &&
		(!config.license.name.trim() ||
			!config.license.url.startsWith("http") ||
			!isWebOrLocalUrl(config.license.url))
	)
		return t("validationUrl");
	if (domain === "permalink" && permalinkFormatIssue(config.permalink.format))
		return t("permalinkInvalid");
	return "";
}

function SettingRow({
	name,
	description,
	children,
}: {
	name: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<div className="ahs-setting-row">
			<div className="ahs-setting-label">
				<h3>{name}</h3>
				{description && <p>{description}</p>}
			</div>
			<div className="ahs-setting-control">{children}</div>
		</div>
	);
}
function SettingGroup({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="ahs-setting-group">
			<h2>{title}</h2>
			{children}
		</section>
	);
}

function ModuleCatalog() {
	return (
		<div className="ahs-modules" data-testid="studio-modules">
			{moduleGroups.map((group) => (
				<section
					className="ahs-module-group"
					key={group.surface}
					data-surface={group.surface}
				>
					<header className="ahs-module-group-heading">
						<h2>{tr(moduleSurfaceKey[group.surface])}</h2>
						<span>{group.modules.length}</span>
					</header>
					<div className="ahs-module-grid">
						{group.modules.map((module) => (
							<article
								className="ahs-module-card"
								key={module.id}
								data-module-id={module.id}
								data-status={module.status}
							>
								<span className="ahs-module-icon">
									<Icon name={module.icon} size={20} />
								</span>
								<div className="ahs-module-content">
									<div className="ahs-module-heading">
										<h3>{tr(module.labelKey)}</h3>
										<span
											className="ahs-module-status"
											data-status={module.status}
										>
											{tr(moduleStatusKey[module.status])}
										</span>
									</div>
									{module.descriptionKey && (
										<p className="ahs-module-description">
											{tr(module.descriptionKey)}
										</p>
									)}
									<div className="ahs-module-sources">
										<span>{tr(Key.asHSource)}</span>
										{module.sourcePaths.map((path) => (
											<code key={path}>{path}</code>
										))}
									</div>
									<div className="ahs-module-footer">
										<div className="ahs-module-capabilities">
											{module.readOnly && (
												<span>
													<Icon name="panel" size={14} />
													{tr(Key.asFReadOnly)}
												</span>
											)}
											{module.capabilities.preview && (
												<span>
													<Icon name="image" size={14} />
													{tr(Key.asLPreview)}
												</span>
											)}
											{module.capabilities.history && (
												<span>
													<Icon name="history" size={14} />
													{tr(Key.asHistory)}
												</span>
											)}
										</div>
										{module.route && (
											<a
												className="ahs-module-open"
												href={url(module.route)}
												target="_blank"
												rel="noreferrer"
											>
												{tr(Key.asSModuleOpen)}
												<Icon name="external" size={14} />
											</a>
										)}
									</div>
								</div>
							</article>
						))}
					</div>
				</section>
			))}
		</div>
	);
}

export function SettingsView({ files }: StudioPageProps): ReactElement {
	const [active, setActive] = useState<SettingsSection>("appearance");
	const [hydrated, setHydrated] = useState(false);
	const [draft, setDraft] = useState<Preferences>({ ...defaults });
	const [saved, setSaved] = useState<Preferences>({ ...defaults });
	const [storageError, setStorageError] = useState(false);
	const [validation, setValidation] = useState("");
	const [configDraft, setConfigDraft] = useState<ConfigBundle>(() =>
		createConfigBundle(),
	);
	const [configSaved, setConfigSaved] = useState<ConfigBundle>(() =>
		createConfigBundle(),
	);
	const [configUnknowns, setConfigUnknowns] = useState<
		Partial<Record<SiteConfigDomainId, Record<string, unknown>>>
	>({});
	const [configSavedUnknowns, setConfigSavedUnknowns] = useState<
		Partial<Record<SiteConfigDomainId, Record<string, unknown>>>
	>({});
	const [configFiles, setConfigFiles] = useState<
		Partial<Record<SiteConfigDomainId, SiteConfigFileState>>
	>({});
	const [configLoading, setConfigLoading] = useState(true);
	const [configSaving, setConfigSaving] = useState(false);
	const [configError, setConfigError] = useState("");
	const [configMessage, setConfigMessage] = useState("");
	const [configConflict, setConfigConflict] = useState(false);
	const [pageDomain, setPageDomain] = useState<PageConfigDomain>("about");
	const [interactionDomain, setInteractionDomain] =
		useState<InteractionConfigDomain>("fab");
	const current = useRef({ draft, saved });
	current.current = { draft, saved };
	const activeDomain: SiteConfigDomainId | null =
		active === "pages"
			? pageDomain
			: active === "interactions"
				? interactionDomain
				: (configDomainBySection[active] ?? null);
	const configDirty = activeDomain
		? Object.keys(
				createSiteConfigPatch(
					{
						...configSaved[configKeyByDomain[activeDomain]],
						...(configSavedUnknowns[activeDomain] ?? {}),
					},
					{
						...configDraft[configKeyByDomain[activeDomain]],
						...(configUnknowns[activeDomain] ?? {}),
					},
				),
			).length > 0
		: false;
	const configs = files.filter(
		(file) =>
			file.kind === "config" || /\.(?:ya?ml|json|toml)$/.test(file.path),
	);
	const footerHtml =
		files.find((file) => file.path.endsWith("/FooterConfig.html"))?.content ??
		"";
	const [configPath, setConfigPath] = useState(configs[0]?.path ?? "");
	const selectedConfig =
		configs.find((file) => file.path === configPath) ?? configs[0];
	const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
	const status = storageError
		? tr(Key.asSSaveError)
		: dirty
			? tr(Key.asSUnsaved)
			: tr(Key.asSSaved);

	useEffect(() => {
		setHydrated(true);
	}, []);

	useEffect(() => {
		try {
			const raw = localStorage.getItem(storageKey);
			const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
			const restored = { ...defaults };
			for (const key of Object.keys(defaults) as (keyof Preferences)[])
				if (typeof parsed?.[key] === typeof defaults[key])
					Object.assign(restored, { [key]: parsed[key] });
			if (!["draft", "published"].includes(restored.defaultStatus))
				restored.defaultStatus = "draft";
			restored.mode = getStoredTheme();
			restored.hue = String(getHue());
			restored.reduceMotion = getMotionPreference();
			setDraft(restored);
			setSaved(restored);
		} catch {
			setStorageError(true);
		}
		const synchronize = () => {
			try {
				const state = current.current;
				const theme = {
					mode: getStoredTheme(),
					hue: String(getHue()),
					reduceMotion: getMotionPreference(),
				};
				setDraft((value) => ({
					...value,
					...Object.fromEntries(
						Object.entries(theme).filter(
							([key]) =>
								state.draft[key as keyof Preferences] ===
								state.saved[key as keyof Preferences],
						),
					),
				}));
				setSaved((value) => ({ ...value, ...theme }));
			} catch {
				setStorageError(true);
			}
		};
		window.addEventListener(THEME_CHANGE_EVENT, synchronize);
		window.addEventListener("focus", synchronize);
		return () => {
			window.removeEventListener(THEME_CHANGE_EVENT, synchronize);
			window.removeEventListener("focus", synchronize);
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		async function load() {
			setConfigLoading(true);
			setConfigError("");
			try {
				const response = await fetch("/__studio/config/", {
					headers: { Accept: "application/json" },
					cache: "no-store",
				});
				if (!response.ok) throw new Error(String(response.status));
				const result = (await response.json()) as {
					domains?: SiteConfigFileState[];
				};
				if (!Array.isArray(result.domains))
					throw new Error("Invalid configuration response");
				if (cancelled) return;
				setConfigFiles(
					Object.fromEntries(
						result.domains.map((domain) => [domain.id, domain]),
					) as Partial<Record<SiteConfigDomainId, SiteConfigFileState>>,
				);
				const defaults = createConfigBundle();
				const loaded = cloneConfigValue(defaults);
				const loadedRecord = loaded as unknown as Record<string, unknown>;
				const unknowns: Partial<
					Record<SiteConfigDomainId, Record<string, unknown>>
				> = {};
				for (const domain of result.domains) {
					const key = configKeyByDomain[domain.id];
					const domainUnknown =
						domain.unknown ??
						extractUnknownConfigFields(domain.values ?? {}, defaults[key]);
					unknowns[domain.id] = domainUnknown;
					const known = stripUnknownConfigFields(
						domain.values ?? {},
						domainUnknown,
					);
					loadedRecord[key] = mergeConfigDefaults(defaults[key], known);
				}
				setConfigUnknowns(unknowns);
				setConfigSavedUnknowns(cloneConfigValue(unknowns));
				setConfigDraft(loaded);
				setConfigSaved(cloneConfigValue(loaded));
				setConfigLoading(false);
			} catch {
				if (cancelled) return;
				setConfigLoading(false);
				setConfigError(t("loadError"));
			}
		}
		void load();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const beforeUnload = (event: BeforeUnloadEvent) => {
			if (!configDirty) return;
			event.preventDefault();
		};
		window.addEventListener("beforeunload", beforeUnload);
		return () => window.removeEventListener("beforeunload", beforeUnload);
	}, [configDirty]);

	function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
		setDraft((previous) => ({ ...previous, [key]: value }));
		setValidation("");
	}
	function save() {
		if (!draft.name.trim()) {
			setActive("appearance");
			setValidation(tr(Key.asSRequired));
			return;
		}
		const hue = Number(draft.hue);
		if (!draft.hue.trim() || !Number.isFinite(hue) || hue < 0 || hue > 360) {
			setActive("appearance");
			setValidation(tr(Key.asSHueError));
			return;
		}
		try {
			const next = {
				...draft,
				name: draft.name.trim(),
				hue: String(Math.round(hue)),
			};
			localStorage.setItem(storageKey, JSON.stringify(next));
			setTheme(next.mode as LIGHT_DARK_MODE);
			if (!siteConfig.themeColor.fixed) setHue(Number(next.hue));
			if (siteConfig.displaySettings?.reduceMotion !== false)
				setMotionPreference(next.reduceMotion);
			setDraft(next);
			setSaved(next);
			setStorageError(false);
			setValidation("");
			window.dispatchEvent(
				new CustomEvent("inkbloom:affine-studio-settings", { detail: next }),
			);
		} catch {
			setStorageError(true);
		}
	}

	function updateConfig<K extends ConfigDomainKey>(
		key: K,
		value: ConfigBundle[K],
	) {
		setConfigDraft((previous) => ({ ...previous, [key]: value }));
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
	}

	function updateDomainConfig(domain: SiteConfigDomainId, value: unknown) {
		const key = configKeyByDomain[domain];
		setConfigDraft(
			(previous) =>
				({
					...previous,
					[key]: value,
				}) as ConfigBundle,
		);
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
	}

	async function saveConfig() {
		if (!activeDomain || configSaving || configLoading) return;
		const key = configKeyByDomain[activeDomain];
		const validationMessage = validateConfig(activeDomain, configDraft);
		if (validationMessage) {
			setConfigError(validationMessage);
			return;
		}
		const patch = createSiteConfigPatch(
			{
				...configSaved[key],
				...(configSavedUnknowns[activeDomain] ?? {}),
			},
			{
				...configDraft[key],
				...(configUnknowns[activeDomain] ?? {}),
			},
		);
		if (!Object.keys(patch).length) return;
		const file = configFiles[activeDomain];
		if (!file) {
			setConfigError(t("loadError"));
			return;
		}
		setConfigSaving(true);
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
		try {
			const response = await fetch("/__studio/config/write", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					domain: activeDomain,
					patch,
					expectedHash: file.hash,
				}),
			});
			const result = (await response.json().catch(() => ({}))) as {
				id?: SiteConfigDomainId;
				path?: string;
				present?: boolean;
				hash?: string;
				error?: { message?: string };
			};
			if (response.status === 409) {
				setConfigConflict(true);
				setConfigError(t("conflictHelp"));
				return;
			}
			if (!response.ok || !result.hash || !result.id)
				throw new Error(result.error?.message || String(response.status));
			setConfigSaved((previous) => ({
				...previous,
				[key]: cloneConfigValue(configDraft[key]),
			}));
			setConfigSavedUnknowns((previous) => ({
				...previous,
				[activeDomain]: cloneConfigValue(configUnknowns[activeDomain] ?? {}),
			}));
			setConfigFiles((previous) => ({
				...previous,
				[result.id as SiteConfigDomainId]: {
					id: result.id as SiteConfigDomainId,
					path: result.path ?? file.path,
					present: result.present !== false,
					hash: result.hash as string,
				},
			}));
			setConfigMessage(t("saved"));
		} catch (error) {
			setConfigError(
				error instanceof Error && error.message
					? `${t("saveError")} ${error.message}`
					: t("saveError"),
			);
		} finally {
			setConfigSaving(false);
		}
	}

	function selectSection(next: SettingsSection) {
		if (next === active) return;
		if (dirty || configDirty) {
			if (!window.confirm(t("unsavedLeave"))) return;
		}
		setActive(next);
		setValidation("");
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
	}

	function selectPageDomain(next: PageConfigDomain) {
		if (next === pageDomain) return;
		if (configDirty && !window.confirm(t("unsavedLeave"))) return;
		setPageDomain(next);
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
	}

	function selectInteractionDomain(next: InteractionConfigDomain) {
		if (next === interactionDomain) return;
		if (configDirty && !window.confirm(t("unsavedLeave"))) return;
		setInteractionDomain(next);
		setConfigError("");
		setConfigMessage("");
		setConfigConflict(false);
	}

	function reloadSource() {
		if (configDirty && !window.confirm(t("unsavedLeave"))) return;
		window.location.reload();
	}

	function download(
		content: string,
		filename: string,
		type = "application/json",
	) {
		const url = URL.createObjectURL(new Blob([content], { type }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = filename;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	const sectionTitle =
		configSectionLabels[active] ??
		(active === "appearance"
			? tr(Key.asSAppearance)
			: active === "publishing"
				? tr(Key.asSPublishing)
				: tr(Key.asSModules));
	const sectionDescription =
		configSectionDescriptions[active] ??
		tr(active === "modules" ? Key.asSModulesIntro : Key.asSIntro);
	const currentConfigFile = activeDomain
		? configFiles[activeDomain]
		: undefined;
	const configStatusLabel = configLoading
		? t("loading")
		: configSaving
			? t("saving")
			: configError
				? configConflict
					? t("conflict")
					: t("saveError")
				: configMessage
					? t("saved")
					: configDirty
						? t("dirty")
						: currentConfigFile?.present === false
							? t("inherited")
							: t("saved");
	return (
		<div className="ahs-settings" data-settings-ready={hydrated}>
			<nav className="ahs-settings-nav" aria-label={tr(Key.asSTitle)}>
				<h1>{tr(Key.asSTitle)}</h1>
				<p>{tr(Key.asSWorkspace)}</p>
				{[
					{
						value: "appearance" as const,
						label: tr(Key.asSAppearance),
						icon: "sun",
					},
					{
						value: "site" as const,
						label: t("site"),
						icon: "settings",
					},
					{
						value: "profile" as const,
						label: t("profile"),
						icon: "star",
					},
					{
						value: "navigation" as const,
						label: t("navigation"),
						icon: "grid",
					},
					{
						value: "sidebar" as const,
						label: t("sidebar"),
						icon: "panel",
					},
					{
						value: "announcement" as const,
						label: t("announcement"),
						icon: "info",
					},
					{
						value: "comments" as const,
						label: t("comments"),
						icon: "text",
					},
					{
						value: "music" as const,
						label: t("music"),
						icon: "ai",
					},
					{
						value: "article" as const,
						label: t("article"),
						icon: "doc",
					},
					{
						value: "postList" as const,
						label: t("postList"),
						icon: "list",
					},
					{
						value: "license" as const,
						label: t("license"),
						icon: "star",
					},
					{
						value: "permalink" as const,
						label: t("permalink"),
						icon: "external",
					},
					{
						value: "footer" as const,
						label: t("footer"),
						icon: "panel",
					},
					{
						value: "pages" as const,
						label: t("pageModules"),
						icon: "grid",
					},
					{
						value: "interactions" as const,
						label: t("interactions"),
						icon: "edit",
					},
					{
						value: "llms" as const,
						label: t("llms"),
						icon: "ai",
					},
					{
						value: "umami" as const,
						label: t("umami"),
						icon: "monitor",
					},
					{
						value: "publishing" as const,
						label: tr(Key.asSPublishing),
						icon: "git",
					},
					{
						value: "modules" as const,
						label: tr(Key.asSModules),
						icon: "list",
					},
				].map((item) => (
					<div
						className="ahs-settings-nav-item"
						data-active={active === item.value}
						key={item.value}
					>
						<Button
							variant={active === item.value ? "secondary" : "plain"}
							prefix={<Icon name={item.icon} size={17} />}
							aria-pressed={active === item.value}
							data-settings-section={item.value}
							onClick={() => selectSection(item.value)}
						>
							{item.label}
						</Button>
					</div>
				))}
				<div className="ahs-settings-local">
					<Icon name="monitor" size={17} />
					<span>
						{activeDomain ? t("configNotice") : tr(Key.asSLocalNotice)}
					</span>
				</div>
			</nav>
			<div className="ahs-settings-scroll">
				<div
					className={`ahs-settings-body ${active === "modules" || activeDomain ? "ahs-settings-body--wide" : ""}`}
				>
					<header className="ahs-setting-header">
						<div>
							<h2>{sectionTitle}</h2>
							<p>{sectionDescription}</p>
							{activeDomain && currentConfigFile && (
								<div className="ahs-config-source-line">
									<Icon name="code" size={13} />
									<code>{currentConfigFile.path}</code>
									<span>
										{currentConfigFile.present ? t("source") : t("willCreate")}
									</span>
								</div>
							)}
						</div>
						{active === "appearance" && (
							<Button
								variant="primary"
								disabled={!dirty && !storageError}
								onClick={save}
							>
								{tr(Key.asSSave)}
							</Button>
						)}
						{activeDomain && (
							<div className="ahs-config-actions">
								<Button
									variant="secondary"
									prefix={<Icon name="history" size={15} />}
									onClick={reloadSource}
								>
									{t("reload")}
								</Button>
								<Button
									variant="primary"
									prefix={
										configSaving ? (
											<span className="saving-dot" />
										) : (
											<Icon name="check" size={16} />
										)
									}
									disabled={
										!configDirty ||
										configLoading ||
										configSaving ||
										configConflict
									}
									onClick={() => void saveConfig()}
								>
									{configSaving ? t("saving") : t("saveConfig")}
								</Button>
							</div>
						)}
					</header>
					{active === "appearance" ? (
						<>
							<SettingGroup title={tr(Key.asSTheme)}>
								<SettingRow
									name={tr(Key.asSColorMode)}
									description={tr(Key.asSColorModeHelp)}
								>
									<div className="ahs-theme-options">
										{[
											{ value: "auto", label: Key.asSSystem, icon: "monitor" },
											{ value: "light", label: Key.asSLight, icon: "sun" },
											{ value: "dark", label: Key.asSDark, icon: "moon" },
										].map((item) => (
											<Button
												key={item.value}
												variant={
													draft.mode === item.value ? "secondary" : "plain"
												}
												aria-pressed={draft.mode === item.value}
												prefix={<Icon name={item.icon} size={16} />}
												onClick={() => update("mode", item.value)}
											>
												{tr(item.label)}
											</Button>
										))}
									</div>
								</SettingRow>
								<SettingRow
									name={tr(Key.asSHue)}
									description={tr(
										siteConfig.themeColor.fixed
											? Key.asSFixedHue
											: Key.asSHueHelp,
									)}
								>
									<Input
										label={tr(Key.asSHue)}
										value={draft.hue}
										disabled={siteConfig.themeColor.fixed}
										onChange={(value) => update("hue", value)}
									/>
								</SettingRow>
							</SettingGroup>
							<SettingGroup title={tr(Key.asSFonts)}>
								<SettingRow name="Inkbloom" description={tr(Key.asSFontsHelp)}>
									<span className="ahs-font-specimen">Aa 字</span>
								</SettingRow>
							</SettingGroup>
							{siteConfig.displaySettings?.reduceMotion !== false && (
								<SettingGroup title={tr(Key.asSMotion)}>
									<SettingRow
										name={tr(Key.asSMotion)}
										description={tr(Key.asSMotionHelp)}
									>
										<Toggle
											label={tr(Key.asSMotion)}
											checked={draft.reduceMotion}
											onChange={(value) => update("reduceMotion", value)}
										/>
									</SettingRow>
								</SettingGroup>
							)}
						</>
					) : active === "site" ? (
						<SiteConfigSection
							value={configDraft.site}
							onChange={(value) => updateConfig("site", value)}
						/>
					) : active === "profile" ? (
						<ProfileConfigSection
							value={configDraft.profile}
							onChange={(value) => updateConfig("profile", value)}
						/>
					) : active === "navigation" ? (
						<NavigationConfigSection
							value={configDraft.navigation}
							onChange={(value) => updateConfig("navigation", value)}
						/>
					) : active === "sidebar" ? (
						<SidebarConfigSection
							value={configDraft.sidebar}
							onChange={(value) => updateConfig("sidebar", value)}
						/>
					) : active === "announcement" ? (
						<AnnouncementConfigSection
							value={configDraft.announcement}
							onChange={(value) => updateConfig("announcement", value)}
						/>
					) : active === "comments" ? (
						<CommentsConfigSection
							value={configDraft.comments}
							onChange={(value) => updateConfig("comments", value)}
						/>
					) : active === "music" ? (
						<MusicConfigSection
							value={configDraft.music}
							onChange={(value) => updateConfig("music", value)}
						/>
					) : active === "article" ? (
						<ArticleConfigSection
							value={configDraft.article}
							onChange={(value) => updateConfig("article", value)}
						/>
					) : active === "postList" ? (
						<PostListConfigSection
							value={configDraft.postList}
							onChange={(value) => updateConfig("postList", value)}
						/>
					) : active === "license" ? (
						<LicenseConfigSection
							value={configDraft.license}
							onChange={(value) => updateConfig("license", value)}
						/>
					) : active === "permalink" ? (
						<PermalinkConfigSection
							value={configDraft.permalink}
							onChange={(value) => updateConfig("permalink", value)}
						/>
					) : active === "footer" ? (
						<FooterConfigSection
							value={configDraft.footer}
							html={footerHtml}
							onChange={(value) => updateConfig("footer", value)}
						/>
					) : active === "pages" ? (
						<>
							<div className="ahs-subnav" data-testid="page-config-subnav">
								{pageConfigDomains.map((domain) => (
									<Button
										key={domain}
										variant={pageDomain === domain ? "secondary" : "plain"}
										aria-pressed={pageDomain === domain}
										data-page-config={domain}
										onClick={() => selectPageDomain(domain)}
									>
										{t(pageDomainLabelKeys[domain])}
									</Button>
								))}
							</div>
							<PageModuleConfigSection
								domain={pageDomain}
								value={
									configDraft[
										configKeyByDomain[pageDomain]
									] as unknown as EditablePageConfig
								}
								onChange={(value) => {
									updateDomainConfig(pageDomain, value);
								}}
							/>
						</>
					) : active === "interactions" ? (
						<>
							<div
								className="ahs-subnav"
								data-testid="interaction-config-subnav"
							>
								{interactionConfigDomains.map((domain) => (
									<Button
										key={domain}
										variant={
											interactionDomain === domain ? "secondary" : "plain"
										}
										aria-pressed={interactionDomain === domain}
										data-interaction-config={domain}
										onClick={() => selectInteractionDomain(domain)}
									>
										{t(interactionDomainLabelKeys[domain])}
									</Button>
								))}
							</div>
							{interactionDomain === "fab" ? (
								<FabConfigSection
									value={configDraft.fab}
									onChange={(value) => updateConfig("fab", value)}
								/>
							) : interactionDomain === "imageBloom" ? (
								<ImageBloomConfigSection
									value={configDraft.imageBloom}
									onChange={(value) => updateConfig("imageBloom", value)}
								/>
							) : interactionDomain === "contextMenu" ? (
								<ContextMenuConfigSection
									value={configDraft.contextMenu}
									onChange={(value) => updateConfig("contextMenu", value)}
								/>
							) : interactionDomain === "expressiveCode" ? (
								<ExpressiveCodeConfigSection
									value={configDraft.expressiveCode}
									onChange={(value) => updateConfig("expressiveCode", value)}
								/>
							) : (
								<FontConfigSection
									value={configDraft.font}
									onChange={(value) => updateConfig("font", value)}
								/>
							)}
						</>
					) : active === "llms" ? (
						<LlmsConfigSection
							value={configDraft.llms}
							onChange={(value) => updateConfig("llms", value)}
						/>
					) : active === "umami" ? (
						<UmamiConfigSection
							value={configDraft.umami}
							onChange={(value) => updateConfig("umami", value)}
						/>
					) : active === "publishing" ? (
						<>
							<SettingGroup title={tr(Key.asSRepository)}>
								<SettingRow
									name={tr(Key.asSDisconnected)}
									description={tr(Key.asSConnectionHelp)}
								>
									<span className="ahs-disconnected-icon">
										<Icon name="git" size={23} />
									</span>
								</SettingRow>
							</SettingGroup>
							<SettingGroup title={tr(Key.asSConfig)}>
								<p className="ahs-setting-note">{tr(Key.asSConfigHelp)}</p>
								{selectedConfig ? (
									<>
										<Select
											label={tr(Key.asSConfig)}
											value={selectedConfig.path}
											options={configs.map((file) => ({
												value: file.path,
												label: file.path,
											}))}
											onChange={setConfigPath}
										/>
										<pre
											className="ahs-config-preview"
											// biome-ignore lint/a11y/noNoninteractiveTabindex: Read-only code needs keyboard scrolling in both axes.
											tabIndex={0}
										>
											{selectedConfig.content}
										</pre>
										<Button
											prefix={<Icon name="download" size={16} />}
											variant="secondary"
											onClick={() =>
												download(
													selectedConfig.content,
													selectedConfig.path.split("/").at(-1) ??
														"config.yaml",
													"text/plain",
												)
											}
										>
											{tr(Key.asSDownload)}
										</Button>
									</>
								) : (
									<p className="ahs-setting-note">{tr(Key.asSEmptyConfig)}</p>
								)}
							</SettingGroup>
							<SettingGroup title={tr(Key.asSExport)}>
								<SettingRow
									name={tr(Key.asSExport)}
									description={tr(Key.asSExportHelp)}
								>
									<Button
										variant="secondary"
										prefix={<Icon name="download" size={16} />}
										onClick={() =>
											download(
												JSON.stringify(saved, null, 2),
												"inkbloom-workspace-settings.json",
											)
										}
									>
										{tr(Key.asSDownload)}
									</Button>
								</SettingRow>
							</SettingGroup>
						</>
					) : (
						<ModuleCatalog />
					)}
					{activeDomain && (
						<AdvancedConfigFields
							domain={activeDomain}
							value={configUnknowns[activeDomain] ?? {}}
							onChange={(value) =>
								setConfigUnknowns((previous) => ({
									...previous,
									[activeDomain]: value,
								}))
							}
						/>
					)}
					{(active === "appearance" || activeDomain) && (
						<footer className="ahs-settings-footer">
							<span
								role="status"
								className={
									activeDomain
										? configError
											? "error"
											: ""
										: storageError
											? "error"
											: ""
								}
							>
								<Icon
									name={
										activeDomain
											? configError
												? "info"
												: configDirty
													? "edit"
													: "check"
											: storageError
												? "info"
												: dirty
													? "edit"
													: "check"
									}
									size={16}
								/>
								{activeDomain ? configStatusLabel : status}
							</span>
							<Button
								variant="plain"
								onClick={() => {
									if (activeDomain) {
										const key = configKeyByDomain[activeDomain];
										setConfigDraft((previous) => ({
											...previous,
											[key]: cloneConfigValue(configSaved[key]),
										}));
										setConfigUnknowns((previous) => ({
											...previous,
											[activeDomain]: cloneConfigValue(
												configSavedUnknowns[activeDomain] ?? {},
											),
										}));
										setConfigError("");
										setConfigMessage("");
										setConfigConflict(false);
									} else {
										setDraft({ ...defaults });
										setValidation("");
									}
								}}
							>
								{activeDomain ? t("resetSection") : tr(Key.asSReset)}
							</Button>
						</footer>
					)}
					{active === "appearance" && validation && (
						<p role="alert" className="ahs-validation">
							{validation}
						</p>
					)}
					{activeDomain && configError && (
						<div
							role="alert"
							className="ahs-config-error"
							data-kind={configConflict ? "conflict" : "error"}
						>
							<Icon name="info" size={16} />
							<span>{configError}</span>
							{configConflict && (
								<Button variant="secondary" onClick={reloadSource}>
									{t("reload")}
								</Button>
							)}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

export default SettingsView;
