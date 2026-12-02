import {
	Button,
	Icon,
	IconButton,
	Input,
	Select,
	Toggle,
} from "@components/molecules/affine/ui";
import {
	type SiteSettingsKey,
	siteSettingsText as t,
} from "@i18n/site-settings-copy";
import {
	type ReactElement,
	type ReactNode,
	useEffect,
	useMemo,
	useState,
} from "react";
import type { AnnouncementConfig } from "@/types/announcementConfig";
import type { ArticleConfig } from "@/types/articleConfig";
import type { CommentConfig, CommentProvider } from "@/types/commentConfig";
import type {
	ExpressiveCodeConfig,
	LicenseConfig,
	ProfileConfig,
	SiteConfig,
} from "@/types/config";
import type { ContextMenuConfig } from "@/types/contextMenuConfig";
import type {
	FabConfig,
	FabDeviceTarget,
	FabItemConfig,
} from "@/types/fabConfig";
import type { FontConfig, FontFamilyDefinition } from "@/types/fontConfig";
import type { FooterConfig } from "@/types/footerConfig";
import type { ImageBloomConfig } from "@/types/imageBloomConfig";
import type {
	LlmsConfig,
	LlmsCustomLink,
	LlmsCustomSection,
} from "@/types/llmsConfig";
import type {
	MusicConfig,
	MusicProvider,
	TrackDescriptor,
} from "@/types/musicConfig";
import type { NavBarConfig, NavBarLink } from "@/types/navBarConfig";
import type { PermalinkConfig } from "@/types/permalinkConfig";
import type { PostListConfig } from "@/types/postListConfig";
import type {
	SidebarConfig,
	SidebarPage,
	SidebarWidget,
} from "@/types/sidebarConfig";
import type { TextureConfig, TexturePreset } from "@/types/textureConfig";
import type { UmamiConfig } from "@/types/umamiConfig";
import { ConfigMediaField, ConfigMediaListField } from "./ConfigMediaField";
import { permalinkFormatIssue, permalinkSample } from "./site-config-model";

function Group({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}): ReactElement {
	return (
		<section className="ahs-setting-group">
			<header className="ahs-config-group-heading">
				<h2>{title}</h2>
				{description && <p>{description}</p>}
			</header>
			{children}
		</section>
	);
}

function Row({
	label,
	help,
	wide = false,
	children,
}: {
	label: string;
	help?: string;
	wide?: boolean;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={`ahs-setting-row ${wide ? "ahs-setting-row--wide" : ""}`}>
			<div className="ahs-setting-label">
				<h3>{label}</h3>
				{help && <p>{help}</p>}
			</div>
			<div className="ahs-setting-control">{children}</div>
		</div>
	);
}

function TextArea({
	label,
	value,
	onChange,
	rows = 3,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	rows?: number;
	placeholder?: string;
}): ReactElement {
	return (
		<textarea
			className="ahs-config-textarea"
			aria-label={label}
			value={value}
			rows={rows}
			placeholder={placeholder ?? label}
			onChange={(event) => onChange(event.target.value)}
		/>
	);
}

function ArrayActions({
	index,
	length,
	onMove,
	onRemove,
	removeLabel,
}: {
	index: number;
	length: number;
	onMove: (direction: -1 | 1) => void;
	onRemove: () => void;
	removeLabel: string;
}): ReactElement {
	return (
		<div className="ahs-array-actions">
			<IconButton
				label={t("moveUp")}
				disabled={index === 0}
				icon={<Icon name="chevronDown" size={15} className="ahs-icon-up" />}
				onClick={() => onMove(-1)}
			/>
			<IconButton
				label={t("moveDown")}
				disabled={index === length - 1}
				icon={<Icon name="chevronDown" size={15} />}
				onClick={() => onMove(1)}
			/>
			<IconButton
				label={removeLabel}
				variant="danger"
				icon={<Icon name="trash" size={15} />}
				onClick={onRemove}
			/>
		</div>
	);
}

function moveAt<T>(items: readonly T[], index: number, direction: -1 | 1): T[] {
	const target = index + direction;
	if (target < 0 || target >= items.length) return [...items];
	const next = [...items];
	[next[index], next[target]] = [next[target], next[index]];
	return next;
}

function useRowKeys(
	length: number,
): [keys: string[], setKeys: (updater: (keys: string[]) => string[]) => void] {
	const [storedKeys, setKeysState] = useState<string[]>(() =>
		Array.from({ length }, () => crypto.randomUUID()),
	);
	const keys = useMemo(() => {
		if (storedKeys.length === length) return storedKeys;
		if (storedKeys.length > length) return storedKeys.slice(0, length);
		return [
			...storedKeys,
			...Array.from({ length: length - storedKeys.length }, () =>
				crypto.randomUUID(),
			),
		];
	}, [length, storedKeys]);
	useEffect(() => {
		setKeysState((previous) => (previous.length === length ? previous : keys));
	}, [keys, length]);
	return [keys, (updater) => setKeysState((previous) => updater(previous))];
}

function textLines(values: readonly string[]): string {
	return values.join("\n");
}

function parseTextLines(value: string): string[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
}

const languageOptions = [
	{ value: "zh_CN", label: "简体中文" },
	{ value: "zh_TW", label: "繁体中文" },
	{ value: "en", label: "英语" },
	{ value: "ja", label: "日语" },
	{ value: "ko", label: "韩语" },
	{ value: "es", label: "西班牙语" },
	{ value: "th", label: "泰语" },
	{ value: "vi", label: "越南语" },
	{ value: "tr", label: "土耳其语" },
	{ value: "id", label: "印度尼西亚语" },
];

const paletteOptions = [
	{ value: "tonalSpot", label: "色调点" },
	{ value: "vibrant", label: "鲜艳" },
	{ value: "content", label: "内容" },
	{ value: "expressive", label: "表现力" },
	{ value: "rainbow", label: "彩虹" },
	{ value: "fruitSalad", label: "缤纷" },
	{ value: "monochrome", label: "单色" },
	{ value: "neutral", label: "中性" },
	{ value: "fidelity", label: "保真" },
];

export function SiteConfigSection({
	value,
	onChange,
}: {
	value: SiteConfig;
	onChange: (value: SiteConfig) => void;
}): ReactElement {
	const texture: TextureConfig =
		typeof value.texture === "object" && value.texture
			? value.texture
			: {
					enable: true,
					defaultPreset: "starlight",
					defaultOpacity: 0.12,
					allowMotion: true,
				};
	const subtitle = Array.isArray(value.banner.homeText.subtitle)
		? value.banner.homeText.subtitle.join("\n")
		: value.banner.homeText.subtitle;
	const imageDomains = value.imageOptimization?.noReferrerDomains ?? [];
	const favicons = Array.isArray(value.favicon) ? value.favicon : [];
	const [faviconKeys, setFaviconKeys] = useRowKeys(favicons.length);
	const updateFavicon = (
		index: number,
		patch: Partial<SiteConfig["favicon"][number]>,
	) => {
		onChange({
			...value,
			favicon: favicons.map((favicon, faviconIndex) =>
				faviconIndex === index ? { ...favicon, ...patch } : favicon,
			),
		});
	};
	const sourceEditor = (side: "desktop" | "mobile", label: string) => {
		const source = value.banner.src[side];
		if (!Array.isArray(source)) {
			return (
				<>
					<Row label={`${label} · ${t("lightImages")}`} wide>
						<ConfigMediaListField
							domain="site"
							path={`banner.src.${side}.light`}
							label={`${label} · ${t("lightImages")}`}
							value={source.light}
							onChange={(light) =>
								onChange({
									...value,
									banner: {
										...value.banner,
										src: {
											...value.banner.src,
											[side]: { ...source, light },
										},
									},
								})
							}
						/>
					</Row>
					<Row label={`${label} · ${t("darkImages")}`} wide>
						<ConfigMediaListField
							domain="site"
							path={`banner.src.${side}.dark`}
							label={`${label} · ${t("darkImages")}`}
							value={source.dark}
							onChange={(dark) =>
								onChange({
									...value,
									banner: {
										...value.banner,
										src: {
											...value.banner.src,
											[side]: { ...source, dark },
										},
									},
								})
							}
						/>
					</Row>
				</>
			);
		}
		return (
			<Row label={label} help={t("bannerImagesHelp")} wide>
				<ConfigMediaListField
					domain="site"
					path={`banner.src.${side}`}
					label={label}
					value={source}
					onChange={(next) =>
						onChange({
							...value,
							banner: {
								...value.banner,
								src: {
									...value.banner.src,
									[side]: next,
								},
							},
						})
					}
				/>
			</Row>
		);
	};
	return (
		<>
			<Group title={t("site")} description={t("sourceHelp")}>
				<Row label={t("siteUrl")}>
					<Input
						label={t("siteUrl")}
						type="url"
						value={value.site}
						onChange={(site) => onChange({ ...value, site })}
					/>
				</Row>
				<Row label={t("basePath")}>
					<Input
						label={t("basePath")}
						value={value.base ?? "/"}
						onChange={(base) => onChange({ ...value, base })}
					/>
				</Row>
				<Row label={t("siteTitle")}>
					<Input
						label={t("siteTitle")}
						value={value.title}
						onChange={(title) => onChange({ ...value, title })}
					/>
				</Row>
				<Row label={t("siteSubtitle")}>
					<Input
						label={t("siteSubtitle")}
						value={value.subtitle}
						onChange={(subtitleValue) =>
							onChange({ ...value, subtitle: subtitleValue })
						}
					/>
				</Row>
				<Row label={t("ogImage")}>
					<ConfigMediaField
						domain="site"
						path="ogImage"
						label={t("ogImage")}
						value={value.ogImage ?? ""}
						onChange={(ogImage) => onChange({ ...value, ogImage })}
					/>
				</Row>
				<Row label={t("language")}>
					<Select
						label={t("language")}
						value={value.lang}
						options={languageOptions}
						onChange={(lang) =>
							onChange({ ...value, lang: lang as SiteConfig["lang"] })
						}
					/>
				</Row>
				<Row label={t("timeZone")}>
					<Input
						label={t("timeZone")}
						value={value.timeZone}
						onChange={(timeZone) => onChange({ ...value, timeZone })}
					/>
				</Row>
				<Row label={t("topBarAlign")}>
					<Select
						label={t("topBarAlign")}
						value={value.topAppBar.contentAlign}
						options={[
							{ value: "left", label: t("left") },
							{ value: "center", label: t("center") },
						]}
						onChange={(contentAlign) =>
							onChange({
								...value,
								topAppBar: {
									...value.topAppBar,
									contentAlign: contentAlign as "left" | "center",
								},
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("favicon")} description={t("faviconHelp")}>
				<div className="ahs-array-editor" data-testid="as-favicon-editor">
					{favicons.map((favicon, index) => (
						<div className="ahs-array-row" key={faviconKeys[index]}>
							<header>
								<strong>
									#{index + 1} {favicon.src || t("faviconSource")}
								</strong>
								<ArrayActions
									index={index}
									length={favicons.length}
									removeLabel={t("removeFavicon")}
									onMove={(direction) => {
										setFaviconKeys((keys) => moveAt(keys, index, direction));
										onChange({
											...value,
											favicon: moveAt(favicons, index, direction),
										});
									}}
									onRemove={() => {
										setFaviconKeys((keys) =>
											keys.filter((_, faviconIndex) => faviconIndex !== index),
										);
										onChange({
											...value,
											favicon: favicons.filter(
												(_, faviconIndex) => faviconIndex !== index,
											),
										});
									}}
								/>
							</header>
							<div className="ahs-field-grid">
								<Row label={t("faviconSource")} wide>
									<ConfigMediaField
										domain="site"
										path={`favicon[${index}].src`}
										label={t("faviconSource")}
										value={favicon.src}
										onChange={(src) =>
											updateFavicon(index, {
												src,
											})
										}
									/>
								</Row>
								<Select
									label={t("faviconTheme")}
									value={favicon.theme ?? ""}
									options={[
										{ value: "", label: t("faviconInherit") },
										{ value: "light", label: t("faviconLight") },
										{ value: "dark", label: t("faviconDark") },
									]}
									onChange={(theme) =>
										updateFavicon(index, {
											theme:
												theme === "light" || theme === "dark"
													? theme
													: undefined,
										})
									}
								/>
								<Input
									label={t("faviconSizes")}
									value={favicon.sizes ?? ""}
									placeholder="32x32 或 16x16 32x32"
									onChange={(sizes) =>
										updateFavicon(index, {
											sizes: sizes.trim() || undefined,
										})
									}
								/>
							</div>
						</div>
					))}
				</div>
				<Button
					variant="secondary"
					prefix={<Icon name="plus" size={15} />}
					onClick={() => {
						setFaviconKeys((keys) => [...keys, crypto.randomUUID()]);
						onChange({
							...value,
							favicon: [
								...favicons,
								{
									src: "",
								},
							],
						});
					}}
				>
					{t("addFavicon")}
				</Button>
			</Group>

			<Group title={t("displaySettings")}>
				{(
					[
						["colorStyle", "colorStyle"],
						["colorSpec", "colorSpec"],
						["wallpaperMode", "wallpaperToggle"],
						["layoutMode", "layoutToggle"],
						["reduceMotion", "reduceMotionToggle"],
						["texture", "textureToggle"],
					] as const
				).map(([key, label]) => (
					<Row key={key} label={t(label)}>
						<Toggle
							label={t(label)}
							checked={value.displaySettings?.[key] !== false}
							onChange={(checked) =>
								onChange({
									...value,
									displaySettings: {
										...value.displaySettings,
										[key]: checked,
									},
								})
							}
						/>
					</Row>
				))}
			</Group>

			<Group title={t("themeColor")}>
				<Row label={t("hue")}>
					<Input
						label={t("hue")}
						type="number"
						min={0}
						max={360}
						value={String(value.themeColor.hue)}
						onChange={(hue) =>
							onChange({
								...value,
								themeColor: { ...value.themeColor, hue: Number(hue) },
							})
						}
					/>
				</Row>
				<Row label={t("colorStyleName")}>
					<Select
						label={t("colorStyleName")}
						value={value.themeColor.style}
						options={paletteOptions}
						onChange={(style) =>
							onChange({
								...value,
								themeColor: { ...value.themeColor, style },
							})
						}
					/>
				</Row>
				<Row label={t("colorSpecName")}>
					<Select
						label={t("colorSpecName")}
						value={value.themeColor.spec}
						options={[
							{ value: "2021", label: "Material Design 3 · 2021" },
							{ value: "2025", label: "Material 3 Expressive · 2025" },
						]}
						onChange={(spec) =>
							onChange({
								...value,
								themeColor: { ...value.themeColor, spec },
							})
						}
					/>
				</Row>
				<Row label={t("fixedHue")}>
					<Toggle
						label={t("fixedHue")}
						checked={value.themeColor.fixed}
						onChange={(fixed) =>
							onChange({
								...value,
								themeColor: { ...value.themeColor, fixed },
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("wallpaper")}>
				<Row label={t("defaultWallpaper")}>
					<Select
						label={t("defaultWallpaper")}
						value={value.wallpaperMode.defaultMode}
						options={[
							{ value: "banner", label: t("banner") },
							{ value: "none", label: t("wallpaper") },
						]}
						onChange={(defaultMode) =>
							onChange({
								...value,
								wallpaperMode: {
									...value.wallpaperMode,
									defaultMode: defaultMode as "banner" | "none",
								},
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("texture")}>
				<Row label={t("enableTexture")}>
					<Toggle
						label={t("enableTexture")}
						checked={texture.enable !== false}
						onChange={(enable) =>
							onChange({ ...value, texture: { ...texture, enable } })
						}
					/>
				</Row>
				<Row label={t("texturePreset")}>
					<Select
						label={t("texturePreset")}
						value={texture.defaultPreset ?? "starlight"}
						options={[
							{ value: "none", label: "无" },
							{ value: "starlight", label: "星光" },
							{ value: "cyber-dots", label: "赛博点阵" },
							{ value: "topography", label: "地形" },
							{ value: "geometric", label: "几何" },
							{ value: "sakura", label: "樱花" },
						]}
						onChange={(defaultPreset) =>
							onChange({
								...value,
								texture: {
									...texture,
									defaultPreset: defaultPreset as TexturePreset,
								},
							})
						}
					/>
				</Row>
				<Row label={t("textureOpacity")}>
					<Input
						label={t("textureOpacity")}
						type="number"
						min={0}
						max={1}
						step={0.01}
						value={String(texture.defaultOpacity ?? 0.12)}
						onChange={(defaultOpacity) =>
							onChange({
								...value,
								texture: {
									...texture,
									defaultOpacity: Number(defaultOpacity),
								},
							})
						}
					/>
				</Row>
				<Row label={t("textureMotion")}>
					<Toggle
						label={t("textureMotion")}
						checked={texture.allowMotion !== false}
						onChange={(allowMotion) =>
							onChange({
								...value,
								texture: { ...texture, allowMotion },
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("noReferrerDomains")}>
				<Row label={t("noReferrerDomains")} wide>
					<TextArea
						label={t("noReferrerDomains")}
						value={textLines(imageDomains)}
						rows={3}
						onChange={(next) =>
							onChange({
								...value,
								imageOptimization: {
									...value.imageOptimization,
									noReferrerDomains: parseTextLines(next),
								},
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("banner")}>
				{sourceEditor("desktop", t("desktopBanner"))}
				{sourceEditor("mobile", t("mobileBanner"))}
				<Row label={t("bannerPosition")}>
					<Select
						label={t("bannerPosition")}
						value={value.banner.position ?? "center"}
						options={[
							{ value: "top", label: t("topPosition") },
							{ value: "center", label: t("centerPosition") },
							{ value: "bottom", label: t("bottomPosition") },
						]}
						onChange={(position) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									position: position as "top" | "center" | "bottom",
								},
							})
						}
					/>
				</Row>
				<Row label={t("dimOverlay")}>
					<Toggle
						label={t("dimOverlay")}
						checked={value.banner.dim.enable}
						onChange={(enable) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									dim: { ...value.banner.dim, enable },
								},
							})
						}
					/>
				</Row>
				<Row label={t("dimOpacity")}>
					<Input
						label={t("dimOpacity")}
						type="number"
						min={0}
						max={1}
						step={0.01}
						value={String(value.banner.dim.opacity)}
						onChange={(opacity) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									dim: {
										...value.banner.dim,
										opacity: Number(opacity),
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("showHomeText")}>
					<Toggle
						label={t("showHomeText")}
						checked={value.banner.homeText.enable}
						onChange={(enable) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: { ...value.banner.homeText, enable },
								},
							})
						}
					/>
				</Row>
				<Row label={t("homeTitle")}>
					<Input
						label={t("homeTitle")}
						value={value.banner.homeText.title}
						onChange={(title) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: { ...value.banner.homeText, title },
								},
							})
						}
					/>
				</Row>
				<Row label={t("homeSubtitle")} wide>
					<TextArea
						label={t("homeSubtitle")}
						value={subtitle}
						rows={4}
						onChange={(next) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										subtitle: next.split(/\r?\n/).filter(Boolean),
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("typewriter")}>
					<Toggle
						label={t("typewriter")}
						checked={value.banner.homeText.typewriter.enable}
						onChange={(enable) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										typewriter: { ...value.banner.homeText.typewriter, enable },
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("typewriterSpeed")}>
					<Input
						label={t("typewriterSpeed")}
						type="number"
						min={0}
						value={String(value.banner.homeText.typewriter.speed)}
						onChange={(speed) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										typewriter: {
											...value.banner.homeText.typewriter,
											speed: Number(speed),
										},
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("typewriterDeleteSpeed")}>
					<Input
						label={t("typewriterDeleteSpeed")}
						type="number"
						min={0}
						value={String(value.banner.homeText.typewriter.deleteSpeed ?? 50)}
						onChange={(deleteSpeed) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										typewriter: {
											...value.banner.homeText.typewriter,
											deleteSpeed: Number(deleteSpeed),
										},
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("typewriterPause")}>
					<Input
						label={t("typewriterPause")}
						type="number"
						min={0}
						value={String(value.banner.homeText.typewriter.pauseTime ?? 2000)}
						onChange={(pauseTime) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										typewriter: {
											...value.banner.homeText.typewriter,
											pauseTime: Number(pauseTime),
										},
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("typewriterLoop")}>
					<Toggle
						label={t("typewriterLoop")}
						checked={value.banner.homeText.typewriter.loop}
						onChange={(loop) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									homeText: {
										...value.banner.homeText,
										typewriter: {
											...value.banner.homeText.typewriter,
											loop,
										},
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("carouselEnabled")}>
					<Toggle
						label={t("carouselEnabled")}
						checked={value.banner.carousel.enable}
						onChange={(enable) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									carousel: { ...value.banner.carousel, enable },
								},
							})
						}
					/>
				</Row>
				<Row label={t("carouselInterval")}>
					<Input
						label={t("carouselInterval")}
						type="number"
						min={3000}
						value={String(value.banner.carousel.interval)}
						onChange={(interval) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									carousel: {
										...value.banner.carousel,
										interval: Number(interval),
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("fadeDuration")}>
					<Input
						label={t("fadeDuration")}
						type="number"
						min={0}
						value={String(value.banner.carousel.fadeDuration ?? 1200)}
						onChange={(fadeDuration) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									carousel: {
										...value.banner.carousel,
										fadeDuration: Number(fadeDuration),
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("carouselAnimation")}>
					<Select
						label={t("carouselAnimation")}
						value={value.banner.carousel.animation ?? "ken-burns"}
						options={[
							{ value: "ken-burns", label: "缓慢缩放" },
							{ value: "zoom-in", label: "缓慢放大" },
							{ value: "zoom-out", label: "缓慢缩小" },
							{ value: "pan-left", label: "向左平移" },
							{ value: "pan-right", label: "向右平移" },
							{ value: "none", label: t("none") },
						]}
						onChange={(animation) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									carousel: {
										...value.banner.carousel,
										animation: animation as NonNullable<
											typeof value.banner.carousel.animation
										>,
									},
								},
							})
						}
					/>
				</Row>
				<Row label={t("bannerWaves")}>
					<Toggle
						label={t("bannerWaves")}
						checked={value.banner.waves.enable}
						onChange={(enable) =>
							onChange({
								...value,
								banner: {
									...value.banner,
									waves: { ...value.banner.waves, enable },
								},
							})
						}
					/>
				</Row>
			</Group>

			<Group title={t("tableOfContents")}>
				<Row label={t("tocEnabled")}>
					<Toggle
						label={t("tocEnabled")}
						checked={value.toc.enable}
						onChange={(enable) =>
							onChange({ ...value, toc: { ...value.toc, enable } })
						}
					/>
				</Row>
				<Row label={t("tocDepth")}>
					<Select
						label={t("tocDepth")}
						value={String(value.toc.depth)}
						options={[
							{ value: "1", label: "H1" },
							{ value: "2", label: "H1–H2" },
							{ value: "3", label: "H1–H3" },
						]}
						onChange={(depth) =>
							onChange({
								...value,
								toc: {
									...value.toc,
									depth: Number(depth) as 1 | 2 | 3,
								},
							})
						}
					/>
				</Row>
				<Row label={t("progressStyle")}>
					<Select
						label={t("progressStyle")}
						value={value.progressIndicator.style}
						options={[
							{ value: "dual", label: "双向" },
							{ value: "single", label: "单向" },
						]}
						onChange={(style) =>
							onChange({
								...value,
								progressIndicator: {
									...value.progressIndicator,
									style: style as "dual" | "single",
								},
							})
						}
					/>
				</Row>
			</Group>
		</>
	);
}

export function ProfileConfigSection({
	value,
	onChange,
}: {
	value: ProfileConfig;
	onChange: (value: ProfileConfig) => void;
}): ReactElement {
	const [linkKeys, setLinkKeys] = useRowKeys(value.links.length);
	const updateLink = (
		index: number,
		patch: Partial<ProfileConfig["links"][number]>,
	) =>
		onChange({
			...value,
			links: value.links.map((link, linkIndex) =>
				linkIndex === index ? { ...link, ...patch } : link,
			),
		});
	return (
		<>
			<Group title={t("profile")}>
				<Row label={t("avatar")} help={t("sourceHelp")}>
					<ConfigMediaField
						domain="profile"
						path="avatar"
						label={t("avatar")}
						value={value.avatar ?? ""}
						onChange={(avatar) => onChange({ ...value, avatar })}
					/>
				</Row>
				<Row label={t("name")}>
					<Input
						label={t("name")}
						value={value.name}
						onChange={(name) => onChange({ ...value, name })}
					/>
				</Row>
				<Row label={t("bio")} wide>
					<TextArea
						label={t("bio")}
						value={value.bio ?? ""}
						onChange={(bio) => onChange({ ...value, bio })}
					/>
				</Row>
			</Group>
			<Group title={t("links")}>
				<div className="ahs-array-editor">
					{value.links.map((link, index) => (
						<div className="ahs-array-row" key={linkKeys[index]}>
							<header>
								<strong>
									#{index + 1} {link.name || t("linkName")}
								</strong>
								<ArrayActions
									index={index}
									length={value.links.length}
									removeLabel={t("removeLink")}
									onMove={(direction) => {
										setLinkKeys((keys) => moveAt(keys, index, direction));
										onChange({
											...value,
											links: moveAt(value.links, index, direction),
										});
									}}
									onRemove={() => {
										setLinkKeys((keys) =>
											keys.filter((_, linkIndex) => linkIndex !== index),
										);
										onChange({
											...value,
											links: value.links.filter(
												(_, linkIndex) => linkIndex !== index,
											),
										});
									}}
								/>
							</header>
							<div className="ahs-field-grid">
								<Input
									label={t("linkName")}
									value={link.name}
									onChange={(name) => updateLink(index, { name })}
								/>
								<Input
									label={t("linkIcon")}
									value={link.icon}
									onChange={(icon) => updateLink(index, { icon })}
								/>
								<Input
									label={t("linkUrl")}
									type="url"
									value={link.url}
									onChange={(url) => updateLink(index, { url })}
								/>
							</div>
						</div>
					))}
				</div>
				<Button
					variant="secondary"
					prefix={<Icon name="plus" size={15} />}
					onClick={() => {
						setLinkKeys((keys) => [...keys, crypto.randomUUID()]);
						onChange({
							...value,
							links: [
								...value.links,
								{
									name: "",
									icon: "material-symbols:link-rounded",
									url: "",
								},
							],
						});
					}}
				>
					{t("addLink")}
				</Button>
			</Group>
		</>
	);
}

function NavigationLinkEditor({
	link,
	index,
	length,
	depth,
	onChange,
	onMove,
	onRemove,
}: {
	link: NavBarLink;
	index: number;
	length: number;
	depth: number;
	onChange: (value: NavBarLink) => void;
	onMove: (direction: -1 | 1) => void;
	onRemove: () => void;
}): ReactElement {
	const children = link.children ?? [];
	const [childKeys, setChildKeys] = useRowKeys(children.length);
	return (
		<div className="ahs-array-row" data-depth={depth}>
			<header>
				<strong>
					#{index + 1} {link.name || t("linkName")}
				</strong>
				<ArrayActions
					index={index}
					length={length}
					removeLabel={t("removeItem")}
					onMove={onMove}
					onRemove={onRemove}
				/>
			</header>
			<div className="ahs-field-grid">
				<Input
					label={t("name")}
					value={link.name}
					onChange={(name) => onChange({ ...link, name })}
				/>
				<Input
					label={t("linkIcon")}
					value={link.icon ?? ""}
					onChange={(icon) => onChange({ ...link, icon })}
				/>
				<Input
					label={t("linkUrl")}
					value={link.url ?? ""}
					onChange={(url) => onChange({ ...link, url })}
				/>
			</div>
			<div className="ahs-inline-toggle">
				<span>{t("external")}</span>
				<Toggle
					label={t("external")}
					checked={link.external === true}
					onChange={(external) => onChange({ ...link, external })}
				/>
			</div>
			{children.length > 0 && (
				<div className="ahs-array-nested">
					<span className="ahs-array-label">{t("children")}</span>
					{children.map((child, childIndex) => (
						<NavigationLinkEditor
							key={childKeys[childIndex]}
							link={child}
							index={childIndex}
							length={children.length}
							depth={depth + 1}
							onChange={(nextChild) =>
								onChange({
									...link,
									children: children.map((entry, entryIndex) =>
										entryIndex === childIndex ? nextChild : entry,
									),
								})
							}
							onMove={(direction) => {
								setChildKeys((keys) => moveAt(keys, childIndex, direction));
								onChange({
									...link,
									children: moveAt(children, childIndex, direction),
								});
							}}
							onRemove={() => {
								setChildKeys((keys) =>
									keys.filter((_, entryIndex) => entryIndex !== childIndex),
								);
								onChange({
									...link,
									children: children.filter(
										(_, entryIndex) => entryIndex !== childIndex,
									),
								});
							}}
						/>
					))}
				</div>
			)}
			<Button
				variant="plain"
				prefix={<Icon name="plus" size={14} />}
				onClick={() => {
					setChildKeys((keys) => [...keys, crypto.randomUUID()]);
					onChange({
						...link,
						children: [
							...children,
							{
								name: "",
								url: "/",
								icon: "material-symbols:link-rounded",
							},
						],
					});
				}}
			>
				{t("addChild")}
			</Button>
		</div>
	);
}

export function NavigationConfigSection({
	value,
	onChange,
}: {
	value: NavBarConfig;
	onChange: (value: NavBarConfig) => void;
}): ReactElement {
	const [rowKeys, setRowKeys] = useRowKeys(value.links.length);
	const update = (index: number, link: NavBarLink) =>
		onChange({
			...value,
			links: value.links.map((entry, entryIndex) =>
				entryIndex === index ? link : entry,
			),
		});
	return (
		<Group title={t("navigationLinks")}>
			<div className="ahs-array-editor">
				{value.links.map((link, index) => (
					<NavigationLinkEditor
						key={rowKeys[index]}
						link={link}
						index={index}
						length={value.links.length}
						depth={0}
						onChange={(next) => update(index, next)}
						onMove={(direction) => {
							setRowKeys((keys) => moveAt(keys, index, direction));
							onChange({
								...value,
								links: moveAt(value.links, index, direction),
							});
						}}
						onRemove={() => {
							setRowKeys((keys) =>
								keys.filter((_, entryIndex) => entryIndex !== index),
							);
							onChange({
								...value,
								links: value.links.filter(
									(_, entryIndex) => entryIndex !== index,
								),
							});
						}}
					/>
				))}
			</div>
			<Button
				variant="secondary"
				prefix={<Icon name="plus" size={15} />}
				onClick={() => {
					setRowKeys((keys) => [...keys, crypto.randomUUID()]);
					onChange({
						...value,
						links: [
							...value.links,
							{
								name: "",
								url: "/",
								icon: "material-symbols:link-rounded",
							},
						],
					});
				}}
			>
				{t("addNavigationItem")}
			</Button>
		</Group>
	);
}

const widgetTypeLabels: Record<SidebarWidget["type"], Parameters<typeof t>[0]> =
	{
		profile: "widgetProfile",
		categories: "widgetCategories",
		tags: "widgetTags",
		series: "widgetSeries",
		announcement: "widgetAnnouncement",
		stats: "widgetStats",
		calendar: "widgetCalendar",
		toc: "widgetToc",
		music: "widgetMusic",
	};

const pageLabels: Record<SidebarPage, Parameters<typeof t>[0]> = {
	home: "pageHome",
	archive: "pageArchive",
	friends: "pageFriends",
	moments: "pageMoments",
	anime: "pageAnime",
	compass: "pageCompass",
	skills: "pageSkills",
	projects: "pageProjects",
	devices: "pageDevices",
	games: "pageGames",
	timeline: "pageTimeline",
	albums: "pageAlbums",
	about: "pageAbout",
	categories: "pageCategories",
	tags: "pageTags",
	series: "pageSeries",
	rss: "pageRss",
	atom: "pageAtom",
	post: "pagePost",
	notFound: "pageNotFound",
};

function createWidget(type: SidebarWidget["type"]): SidebarWidget {
	const base = { type, enable: true, slot: "top" as const };
	if (["categories", "tags", "series"].includes(type))
		return { ...base, collapseAfter: 5 } as SidebarWidget;
	return base as SidebarWidget;
}

export function SidebarConfigSection({
	value,
	onChange,
}: {
	value: SidebarConfig;
	onChange: (value: SidebarConfig) => void;
}): ReactElement {
	const [newType, setNewType] = useState<SidebarWidget["type"]>("categories");
	const [widgetKeys, setWidgetKeys] = useRowKeys(value.components.length);
	const updateWidget = (index: number, patch: Partial<SidebarWidget>) =>
		onChange({
			...value,
			components: value.components.map((widget, widgetIndex) =>
				widgetIndex === index
					? ({ ...widget, ...patch } as SidebarWidget)
					: widget,
			),
		});
	return (
		<>
			<Group title={t("sidebar")}>
				<Row label={t("sidebarEnabled")}>
					<Toggle
						label={t("sidebarEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("arrangement")}>
					<Select
						label={t("arrangement")}
						value={value.arrangement}
						options={[
							{ value: "single", label: t("single") },
							{ value: "dual", label: t("dual") },
						]}
						onChange={(arrangement) =>
							onChange({
								...value,
								arrangement: arrangement as "single" | "dual",
							})
						}
					/>
				</Row>
				<Row label={t("side")}>
					<Select
						label={t("side")}
						value={value.side}
						options={[
							{ value: "left", label: t("left") },
							{ value: "right", label: t("right") },
						]}
						onChange={(side) =>
							onChange({ ...value, side: side as "left" | "right" })
						}
					/>
				</Row>
			</Group>
			<Group title={t("widgets")}>
				<div className="ahs-array-editor">
					{value.components.map((widget, index) => (
						<div className="ahs-array-row" key={widgetKeys[index]}>
							<header>
								<strong>
									<Icon
										name={widget.type === "music" ? "ai" : "panel"}
										size={16}
									/>
									{t(widgetTypeLabels[widget.type])}
								</strong>
								<ArrayActions
									index={index}
									length={value.components.length}
									removeLabel={t("removeWidget")}
									onMove={(direction) => {
										setWidgetKeys((keys) => moveAt(keys, index, direction));
										onChange({
											...value,
											components: moveAt(value.components, index, direction),
										});
									}}
									onRemove={() => {
										setWidgetKeys((keys) =>
											keys.filter((_, widgetIndex) => widgetIndex !== index),
										);
										onChange({
											...value,
											components: value.components.filter(
												(_, widgetIndex) => widgetIndex !== index,
											),
										});
									}}
								/>
							</header>
							<div className="ahs-field-grid ahs-field-grid--compact">
								<div className="ahs-inline-toggle">
									<span>{t("widgetEnabled")}</span>
									<Toggle
										label={t("widgetEnabled")}
										checked={widget.enable}
										onChange={(enable) => updateWidget(index, { enable })}
									/>
								</div>
								<Select
									label={t("slot")}
									value={widget.slot}
									options={[
										{ value: "top", label: t("top") },
										{ value: "sticky", label: t("sticky") },
									]}
									onChange={(slot) =>
										updateWidget(index, {
											slot: slot as SidebarWidget["slot"],
										})
									}
								/>
								<Select
									label={t("column")}
									value={widget.column ?? "primary"}
									options={[
										{ value: "primary", label: t("primary") },
										{ value: "secondary", label: t("secondary") },
									]}
									onChange={(column) =>
										updateWidget(index, {
											column: column as SidebarWidget["column"],
										})
									}
								/>
								{["categories", "tags", "series"].includes(widget.type) && (
									<Input
										label={t("collapseAfter")}
										type="number"
										min={1}
										value={String(
											"collapseAfter" in widget
												? (widget.collapseAfter ?? 5)
												: 5,
										)}
										onChange={(next) =>
											updateWidget(index, {
												collapseAfter: Number(next),
											} as Partial<SidebarWidget>)
										}
									/>
								)}
								{widget.type === "calendar" && (
									<Select
										label={t("weekStart")}
										value={widget.startOfWeek ?? "mon"}
										options={[
											{ value: "mon", label: t("monday") },
											{ value: "sun", label: t("sunday") },
										]}
										onChange={(startOfWeek) =>
											updateWidget(index, {
												startOfWeek: startOfWeek as "mon" | "sun",
											} as Partial<SidebarWidget>)
										}
									/>
								)}
							</div>
							<div className="ahs-field-stack">
								<label
									className="ahs-config-label"
									htmlFor={`sidebar-pages-${index}`}
								>
									{t("pages")}
								</label>
								<input
									id={`sidebar-pages-${index}`}
									className="ahs-config-textarea ahs-config-textarea--single"
									value={(widget.pages ?? []).join(", ")}
									placeholder={t("pagesHelp")}
									onChange={(event) =>
										updateWidget(index, {
											pages: event.target.value
												.split(/[,，\s]+/)
												.map((entry) => entry.trim())
												.filter((entry): entry is SidebarPage =>
													Object.hasOwn(pageLabels, entry),
												),
										})
									}
								/>
								<p className="ahs-field-help">{t("pagesHelp")}</p>
							</div>
						</div>
					))}
				</div>
				<div className="ahs-add-row">
					<Select
						label={t("widgetType")}
						value={newType}
						options={Object.entries(widgetTypeLabels).map(([value, label]) => ({
							value,
							label: t(label),
						}))}
						onChange={(next) => setNewType(next as SidebarWidget["type"])}
					/>
					<Button
						variant="secondary"
						prefix={<Icon name="plus" size={15} />}
						onClick={() => {
							setWidgetKeys((keys) => [...keys, crypto.randomUUID()]);
							onChange({
								...value,
								components: [...value.components, createWidget(newType)],
							});
						}}
					>
						{t("addWidget")}
					</Button>
				</div>
			</Group>
		</>
	);
}

export function AnnouncementConfigSection({
	value,
	onChange,
}: {
	value: AnnouncementConfig;
	onChange: (value: AnnouncementConfig) => void;
}): ReactElement {
	const link = value.link ?? {
		enable: false,
		text: "",
		url: "",
		external: true,
	};
	return (
		<>
			<Group title={t("announcement")}>
				<Row label={t("announcementTitle")}>
					<Input
						label={t("announcementTitle")}
						value={value.title ?? ""}
						onChange={(title) => onChange({ ...value, title })}
					/>
				</Row>
				<Row label={t("announcementContent")} wide>
					<TextArea
						label={t("announcementContent")}
						value={value.content ?? value.text ?? ""}
						rows={4}
						onChange={(content) => onChange({ ...value, content })}
					/>
				</Row>
				<Row label={t("announcementIcon")}>
					<Input
						label={t("announcementIcon")}
						value={value.icon ?? ""}
						onChange={(icon) => onChange({ ...value, icon })}
					/>
				</Row>
				<Row label={t("announcementType")}>
					<Select
						label={t("announcementType")}
						value={value.type ?? "info"}
						options={[
							{ value: "info", label: t("info") },
							{ value: "warning", label: t("warning") },
							{ value: "success", label: t("success") },
							{ value: "error", label: t("error") },
						]}
						onChange={(type) =>
							onChange({
								...value,
								type: type as AnnouncementConfig["type"],
							})
						}
					/>
				</Row>
				<Row label={t("closable")}>
					<Toggle
						label={t("closable")}
						checked={value.closable !== false}
						onChange={(closable) => onChange({ ...value, closable })}
					/>
				</Row>
				<Row label={t("closeDuration")}>
					<Input
						label={t("closeDuration")}
						type="number"
						min={0}
						value={String(value.closeDuration ?? 0)}
						onChange={(duration) =>
							onChange({ ...value, closeDuration: Number(duration) })
						}
					/>
				</Row>
			</Group>
			<Group title={t("actionLink")}>
				<Row label={t("enableLink")}>
					<Toggle
						label={t("enableLink")}
						checked={link.enable}
						onChange={(enable) =>
							onChange({ ...value, link: { ...link, enable } })
						}
					/>
				</Row>
				<Row label={t("linkText")}>
					<Input
						label={t("linkText")}
						value={link.text}
						onChange={(text) => onChange({ ...value, link: { ...link, text } })}
					/>
				</Row>
				<Row label={t("linkUrl")}>
					<Input
						label={t("linkUrl")}
						value={link.url}
						onChange={(linkUrl) =>
							onChange({ ...value, link: { ...link, url: linkUrl } })
						}
					/>
				</Row>
				<Row label={t("external")}>
					<Toggle
						label={t("external")}
						checked={link.external !== false}
						onChange={(external) =>
							onChange({ ...value, link: { ...link, external } })
						}
					/>
				</Row>
			</Group>
		</>
	);
}

export function CommentsConfigSection({
	value,
	onChange,
}: {
	value: CommentConfig;
	onChange: (value: CommentConfig) => void;
}): ReactElement {
	const waline = value.waline ?? {
		serverURL: "",
		scriptUrl:
			"https://cdn.jsdelivr.net/npm/@waline/client@3.16.1/dist/waline.umd.js",
		styleUrl:
			"https://cdn.jsdelivr.net/npm/@waline/client@3.16.1/dist/waline.css",
		lang: "auto",
		locale: { placeholder: "" },
		login: "enable",
		pageSize: 10,
		imageUploader: true,
	};
	return (
		<>
			<Group title={t("comments")}>
				<Row label={t("commentsEnabled")}>
					<Toggle
						label={t("commentsEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("provider")}>
					<Select
						label={t("provider")}
						value={value.provider}
						options={[
							{ value: "none", label: t("none") },
							{ value: "twikoo", label: "Twikoo" },
							{ value: "giscus", label: "Giscus" },
							{ value: "waline", label: "Waline" },
						]}
						onChange={(provider) =>
							onChange({
								...value,
								provider: provider as CommentProvider,
							})
						}
					/>
				</Row>
				<Row label={t("lazyComments")}>
					<Toggle
						label={t("lazyComments")}
						checked={value.lazy}
						onChange={(lazy) => onChange({ ...value, lazy })}
					/>
				</Row>
			</Group>
			{value.provider === "twikoo" && (
				<Group title="Twikoo">
					<Row label={t("twikooEnv")}>
						<Input
							label={t("twikooEnv")}
							value={value.twikoo.envId}
							onChange={(envId) =>
								onChange({
									...value,
									twikoo: { ...value.twikoo, envId },
								})
							}
						/>
					</Row>
					<Row label={t("scriptUrl")}>
						<Input
							label={t("scriptUrl")}
							value={value.twikoo.scriptUrl}
							onChange={(scriptUrl) =>
								onChange({
									...value,
									twikoo: { ...value.twikoo, scriptUrl },
								})
							}
						/>
					</Row>
					<Row label={t("commentLanguage")}>
						<Input
							label={t("commentLanguage")}
							value={value.twikoo.lang}
							onChange={(lang) =>
								onChange({ ...value, twikoo: { ...value.twikoo, lang } })
							}
						/>
					</Row>
					<Row label={t("commentPlaceholder")} wide>
						<Input
							label={t("commentPlaceholder")}
							value={value.twikoo.placeholder ?? ""}
							onChange={(placeholder) =>
								onChange({
									...value,
									twikoo: { ...value.twikoo, placeholder },
								})
							}
						/>
					</Row>
				</Group>
			)}
			{value.provider === "giscus" && (
				<Group title="Giscus">
					<Row label={t("giscusRepo")}>
						<Input
							label={t("giscusRepo")}
							value={value.giscus.repo}
							onChange={(repo) =>
								onChange({
									...value,
									giscus: { ...value.giscus, repo },
								})
							}
						/>
					</Row>
					<Row label={t("giscusRepoId")}>
						<Input
							label={t("giscusRepoId")}
							value={value.giscus.repoId}
							onChange={(repoId) =>
								onChange({
									...value,
									giscus: { ...value.giscus, repoId },
								})
							}
						/>
					</Row>
					<Row label={t("giscusCategory")}>
						<Input
							label={t("giscusCategory")}
							value={value.giscus.category}
							onChange={(category) =>
								onChange({
									...value,
									giscus: { ...value.giscus, category },
								})
							}
						/>
					</Row>
					<Row label={t("giscusCategoryId")}>
						<Input
							label={t("giscusCategoryId")}
							value={value.giscus.categoryId}
							onChange={(categoryId) =>
								onChange({
									...value,
									giscus: { ...value.giscus, categoryId },
								})
							}
						/>
					</Row>
					<Row label={t("mapping")}>
						<Select
							label={t("mapping")}
							value={value.giscus.mapping}
							options={[
								{ value: "pathname", label: "路径名" },
								{ value: "url", label: "网址" },
								{ value: "title", label: "标题" },
								{ value: "og:title", label: "OG 标题" },
								{ value: "specific", label: "特定值" },
								{ value: "number", label: "编号" },
							]}
							onChange={(mapping) =>
								onChange({
									...value,
									giscus: {
										...value.giscus,
										mapping: mapping as typeof value.giscus.mapping,
									},
								})
							}
						/>
					</Row>
					<Row label={t("inputPosition")}>
						<Select
							label={t("inputPosition")}
							value={value.giscus.inputPosition}
							options={[
								{ value: "bottom", label: t("bottom") },
								{ value: "top", label: t("top") },
							]}
							onChange={(inputPosition) =>
								onChange({
									...value,
									giscus: {
										...value.giscus,
										inputPosition: inputPosition as "top" | "bottom",
									},
								})
							}
						/>
					</Row>
					<Row label={t("reactions")}>
						<Toggle
							label={t("reactions")}
							checked={value.giscus.reactionsEnabled}
							onChange={(reactionsEnabled) =>
								onChange({
									...value,
									giscus: { ...value.giscus, reactionsEnabled },
								})
							}
						/>
					</Row>
					<Row label={t("strictMatching")}>
						<Toggle
							label={t("strictMatching")}
							checked={value.giscus.strict}
							onChange={(strict) =>
								onChange({ ...value, giscus: { ...value.giscus, strict } })
							}
						/>
					</Row>
					<Row label={t("themeLight")}>
						<Input
							label={t("themeLight")}
							value={value.giscus.theme.light}
							onChange={(light) =>
								onChange({
									...value,
									giscus: {
										...value.giscus,
										theme: { ...value.giscus.theme, light },
									},
								})
							}
						/>
					</Row>
					<Row label={t("themeDark")}>
						<Input
							label={t("themeDark")}
							value={value.giscus.theme.dark}
							onChange={(dark) =>
								onChange({
									...value,
									giscus: {
										...value.giscus,
										theme: { ...value.giscus.theme, dark },
									},
								})
							}
						/>
					</Row>
				</Group>
			)}
			{value.provider === "waline" && (
				<Group title="Waline">
					<Row label={t("walineServer")}>
						<Input
							label={t("walineServer")}
							value={waline.serverURL}
							onChange={(serverURL) =>
								onChange({ ...value, waline: { ...waline, serverURL } })
							}
						/>
					</Row>
					<Row label={t("scriptUrl")}>
						<Input
							label={t("scriptUrl")}
							value={waline.scriptUrl}
							onChange={(scriptUrl) =>
								onChange({ ...value, waline: { ...waline, scriptUrl } })
							}
						/>
					</Row>
					<Row label={t("styleUrl")}>
						<Input
							label={t("styleUrl")}
							value={waline.styleUrl}
							onChange={(styleUrl) =>
								onChange({ ...value, waline: { ...waline, styleUrl } })
							}
						/>
					</Row>
					<Row label={t("loginMode")}>
						<Select
							label={t("loginMode")}
							value={waline.login ?? "enable"}
							options={[
								{ value: "enable", label: t("enable") },
								{ value: "disable", label: t("disable") },
								{ value: "force", label: t("force") },
							]}
							onChange={(login) =>
								onChange({
									...value,
									waline: {
										...waline,
										login: login as "enable" | "disable" | "force",
									},
								})
							}
						/>
					</Row>
					<Row label={t("pageSize")}>
						<Input
							label={t("pageSize")}
							type="number"
							min={1}
							value={String(waline.pageSize ?? 10)}
							onChange={(pageSize) =>
								onChange({
									...value,
									waline: { ...waline, pageSize: Number(pageSize) },
								})
							}
						/>
					</Row>
					<Row label={t("commentSorting")}>
						<Select
							label={t("commentSorting")}
							value={waline.commentSorting ?? "latest"}
							options={[
								{ value: "latest", label: t("latest") },
								{ value: "oldest", label: t("oldest") },
								{ value: "hottest", label: t("hottest") },
							]}
							onChange={(commentSorting) =>
								onChange({
									...value,
									waline: {
										...waline,
										commentSorting: commentSorting as
											| "latest"
											| "oldest"
											| "hottest",
									},
								})
							}
						/>
					</Row>
					<Row label={t("imageUploader")}>
						<Toggle
							label={t("imageUploader")}
							checked={waline.imageUploader !== false}
							onChange={(imageUploader) =>
								onChange({
									...value,
									waline: { ...waline, imageUploader },
								})
							}
						/>
					</Row>
					<Row label={t("commentPlaceholder")} wide>
						<Input
							label={t("commentPlaceholder")}
							value={waline.locale?.placeholder ?? ""}
							onChange={(placeholder) =>
								onChange({
									...value,
									waline: {
										...waline,
										locale: { ...waline.locale, placeholder },
									},
								})
							}
						/>
					</Row>
				</Group>
			)}
		</>
	);
}

export function MusicConfigSection({
	value,
	onChange,
}: {
	value: MusicConfig;
	onChange: (value: MusicConfig) => void;
}): ReactElement {
	const provider = value.provider ?? "local";
	const meting = value.meting ?? {
		server: "netease",
		type: "playlist",
		id: "",
		preload: "none",
	};
	const tracks = value.tracks ?? [];
	const [trackKeys, setTrackKeys] = useRowKeys(tracks.length);
	const updateTrack = (index: number, patch: Partial<TrackDescriptor>) =>
		onChange({
			...value,
			tracks: tracks.map((track, trackIndex) =>
				trackIndex === index ? { ...track, ...patch } : track,
			),
		});
	return (
		<>
			<Group title={t("music")}>
				<Row label={t("musicEnabled")}>
					<Toggle
						label={t("musicEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("musicProvider")}>
					<Select
						label={t("musicProvider")}
						value={provider}
						options={[
							{ value: "local", label: t("local") },
							{ value: "custom", label: t("custom") },
							{ value: "meting", label: t("meting") },
							{ value: "mixed", label: t("mixed") },
						]}
						onChange={(next) =>
							onChange({ ...value, provider: next as MusicProvider })
						}
					/>
				</Row>
				<Row label={t("defaultVolume")}>
					<Input
						label={t("defaultVolume")}
						type="number"
						min={0}
						max={1}
						step={0.01}
						value={String(value.defaultVolume)}
						onChange={(volume) =>
							onChange({ ...value, defaultVolume: Number(volume) })
						}
					/>
				</Row>
				<Row label={t("defaultMode")}>
					<Select
						label={t("defaultMode")}
						value={value.defaultMode}
						options={[
							{ value: "sequence", label: t("sequence") },
							{ value: "repeat-one", label: t("repeatOne") },
							{ value: "shuffle", label: t("shuffle") },
						]}
						onChange={(defaultMode) =>
							onChange({
								...value,
								defaultMode: defaultMode as MusicConfig["defaultMode"],
							})
						}
					/>
				</Row>
			</Group>
			{(provider === "meting" || provider === "mixed") && (
				<Group title={t("meting")}>
					<Row label={t("metingServer")}>
						<Select
							label={t("metingServer")}
							value={meting.server ?? "netease"}
							options={[
								{ value: "netease", label: "网易云音乐" },
								{ value: "tencent", label: "QQ 音乐" },
								{ value: "kugou", label: "酷狗音乐" },
								{ value: "xiami", label: "虾米音乐" },
								{ value: "baidu", label: "百度音乐" },
							]}
							onChange={(server) =>
								onChange({
									...value,
									meting: {
										...meting,
										server: server as NonNullable<typeof meting.server>,
									},
								})
							}
						/>
					</Row>
					<Row label={t("metingType")}>
						<Select
							label={t("metingType")}
							value={meting.type ?? "playlist"}
							options={[
								{ value: "playlist", label: "歌单" },
								{ value: "song", label: "歌曲" },
								{ value: "album", label: "专辑" },
								{ value: "artist", label: "歌手" },
							]}
							onChange={(type) =>
								onChange({
									...value,
									meting: {
										...meting,
										type: type as NonNullable<typeof meting.type>,
									},
								})
							}
						/>
					</Row>
					<Row label={t("metingId")}>
						<Input
							label={t("metingId")}
							value={meting.id ?? ""}
							onChange={(id) =>
								onChange({ ...value, meting: { ...meting, id } })
							}
						/>
					</Row>
					<Row label={t("metingPreload")}>
						<Select
							label={t("metingPreload")}
							value={meting.preload ?? "none"}
							options={[
								{ value: "none", label: t("noPreload") },
								{ value: "metadata", label: t("metadataPreload") },
							]}
							onChange={(preload) =>
								onChange({
									...value,
									meting: {
										...meting,
										preload: preload as "metadata" | "none",
									},
								})
							}
						/>
					</Row>
				</Group>
			)}
			{provider === "local" && (
				<Group title={t("local")}>
					<p className="ahs-setting-note">{t("localTracksHelp")}</p>
				</Group>
			)}
			{provider === "custom" && (
				<Group title={t("tracks")}>
					<div className="ahs-array-editor">
						{tracks.map((track, index) => (
							<div className="ahs-array-row" key={trackKeys[index]}>
								<header>
									<strong>
										#{index + 1} {track.title || t("trackTitle")}
									</strong>
									<ArrayActions
										index={index}
										length={tracks.length}
										removeLabel={t("removeTrack")}
										onMove={(direction) => {
											setTrackKeys((keys) => moveAt(keys, index, direction));
											onChange({
												...value,
												tracks: moveAt(tracks, index, direction),
											});
										}}
										onRemove={() => {
											setTrackKeys((keys) =>
												keys.filter((_, trackIndex) => trackIndex !== index),
											);
											onChange({
												...value,
												tracks: tracks.filter(
													(_, trackIndex) => trackIndex !== index,
												),
											});
										}}
									/>
								</header>
								<div className="ahs-field-grid">
									<Input
										label={t("trackId")}
										value={track.id}
										onChange={(id) => updateTrack(index, { id })}
									/>
									<Input
										label={t("trackTitle")}
										value={track.title}
										onChange={(title) => updateTrack(index, { title })}
									/>
									<Input
										label={t("trackArtist")}
										value={track.artist ?? ""}
										onChange={(artist) => updateTrack(index, { artist })}
									/>
									<ConfigMediaField
										domain="music"
										path="tracks[].source"
										label={t("trackSource")}
										value={track.source}
										onChange={(source) => updateTrack(index, { source })}
									/>
									<ConfigMediaField
										domain="music"
										path="tracks[].cover"
										label={t("trackCover")}
										value={track.cover ?? ""}
										onChange={(cover) => updateTrack(index, { cover })}
									/>
									<Input
										label={t("trackDuration")}
										type="number"
										min={0}
										value={String(track.duration ?? "")}
										onChange={(duration) =>
											updateTrack(index, {
												duration:
													duration.trim() === "" ? undefined : Number(duration),
											})
										}
									/>
								</div>
							</div>
						))}
					</div>
					<Button
						variant="secondary"
						prefix={<Icon name="plus" size={15} />}
						onClick={() => {
							setTrackKeys((keys) => [...keys, crypto.randomUUID()]);
							onChange({
								...value,
								tracks: [
									...tracks,
									{
										id: `track-${tracks.length + 1}`,
										title: "",
										artist: "",
										source: "",
										cover: "",
									},
								],
							});
						}}
					>
						{t("addTrack")}
					</Button>
				</Group>
			)}
		</>
	);
}

export function ArticleConfigSection({
	value,
	onChange,
}: {
	value: ArticleConfig;
	onChange: (value: ArticleConfig) => void;
}): ReactElement {
	const updateLastUpdated = (patch: Partial<ArticleConfig["lastUpdated"]>) =>
		onChange({ ...value, lastUpdated: { ...value.lastUpdated, ...patch } });
	const updateDiscovery = (patch: Partial<ArticleConfig["discovery"]>) =>
		onChange({ ...value, discovery: { ...value.discovery, ...patch } });
	return (
		<>
			<Group
				title={t("articleLastUpdated")}
				description={t("articleLastUpdatedHelp")}
			>
				<Row label={t("lastUpdatedEnabled")}>
					<Toggle
						label={t("lastUpdatedEnabled")}
						checked={value.lastUpdated.enable}
						onChange={(enable) => updateLastUpdated({ enable })}
					/>
				</Row>
				<Row label={t("lastUpdatedAgeDays")} help={t("lastUpdatedAgeHelp")}>
					<Input
						label={t("lastUpdatedAgeDays")}
						type="number"
						min={0}
						max={3650}
						step={1}
						value={String(value.lastUpdated.minimumAgeDays)}
						onChange={(next) =>
							updateLastUpdated({ minimumAgeDays: Number(next) })
						}
					/>
				</Row>
			</Group>
			<Group
				title={t("articleDiscovery")}
				description={t("articleDiscoveryHelp")}
			>
				<Row label={t("discoveryEnabled")}>
					<Toggle
						label={t("discoveryEnabled")}
						checked={value.discovery.enable}
						onChange={(enable) => updateDiscovery({ enable })}
					/>
				</Row>
				<Row label={t("relatedArticles")}>
					<Toggle
						label={t("relatedArticles")}
						checked={value.discovery.related.enable}
						onChange={(enable) =>
							updateDiscovery({
								related: { ...value.discovery.related, enable },
							})
						}
					/>
				</Row>
				<Row label={t("relatedCount")} help={t("discoveryCountHelp")}>
					<Input
						label={t("relatedCount")}
						type="number"
						min={0}
						max={6}
						step={1}
						value={String(value.discovery.related.count)}
						onChange={(next) =>
							updateDiscovery({
								related: {
									...value.discovery.related,
									count: Number(next),
								},
							})
						}
					/>
				</Row>
				<Row label={t("randomArticles")}>
					<Toggle
						label={t("randomArticles")}
						checked={value.discovery.random.enable}
						onChange={(enable) =>
							updateDiscovery({
								random: { ...value.discovery.random, enable },
							})
						}
					/>
				</Row>
				<Row label={t("randomCount")} help={t("discoveryCountHelp")}>
					<Input
						label={t("randomCount")}
						type="number"
						min={0}
						max={6}
						step={1}
						value={String(value.discovery.random.count)}
						onChange={(next) =>
							updateDiscovery({
								random: {
									...value.discovery.random,
									count: Number(next),
								},
							})
						}
					/>
				</Row>
			</Group>
			<Group title={t("articleShare")} description={t("articleShareHelp")}>
				<Row label={t("shareEnabled")}>
					<Toggle
						label={t("shareEnabled")}
						checked={value.share.enable}
						onChange={(enable) =>
							onChange({ ...value, share: { ...value.share, enable } })
						}
					/>
				</Row>
				<Row label={t("includeCover")} help={t("includeCoverHelp")}>
					<Toggle
						label={t("includeCover")}
						checked={value.share.includeCover}
						onChange={(includeCover) =>
							onChange({
								...value,
								share: { ...value.share, includeCover },
							})
						}
					/>
				</Row>
			</Group>
		</>
	);
}

export function PostListConfigSection({
	value,
	onChange,
}: {
	value: PostListConfig;
	onChange: (value: PostListConfig) => void;
}): ReactElement {
	const updateLayout = (patch: Partial<PostListConfig["layout"]>) =>
		onChange({ ...value, layout: { ...value.layout, ...patch } });
	return (
		<>
			<Group title={t("postListPagination")}>
				<Row label={t("postsPerPage")} help={t("postsPerPageHelp")}>
					<Input
						label={t("postsPerPage")}
						type="number"
						min={1}
						max={60}
						step={1}
						value={String(value.pageSize)}
						onChange={(next) => onChange({ ...value, pageSize: Number(next) })}
					/>
				</Row>
			</Group>
			<Group title={t("postListLayout")} description={t("postListLayoutHelp")}>
				<Row label={t("layoutMode")}>
					<Select
						label={t("layoutMode")}
						value={value.layout.mode}
						options={[
							{ value: "list", label: t("listLayout") },
							{ value: "grid", label: t("gridLayout") },
						]}
						onChange={(mode) =>
							updateLayout({
								mode: mode as PostListConfig["layout"]["mode"],
							})
						}
					/>
				</Row>
				<Row label={t("coverSide")} help={t("coverSideHelp")}>
					<Select
						label={t("coverSide")}
						value={value.layout.cover}
						options={[
							{ value: "left", label: t("coverLeft") },
							{ value: "right", label: t("coverRight") },
						]}
						onChange={(cover) =>
							updateLayout({
								cover: cover as PostListConfig["layout"]["cover"],
							})
						}
					/>
				</Row>
				<Row label={t("cardWidth")} help={t("cardWidthHelp")}>
					<Select
						label={t("cardWidth")}
						value={value.layout.cardWidth}
						options={[
							{ value: "compact", label: t("cardCompact") },
							{ value: "regular", label: t("cardRegular") },
							{ value: "relaxed", label: t("cardRelaxed") },
						]}
						onChange={(cardWidth) =>
							updateLayout({
								cardWidth: cardWidth as PostListConfig["layout"]["cardWidth"],
							})
						}
					/>
				</Row>
			</Group>
		</>
	);
}

export function LicenseConfigSection({
	value,
	onChange,
}: {
	value: LicenseConfig;
	onChange: (value: LicenseConfig) => void;
}): ReactElement {
	return (
		<Group title={t("globalLicense")} description={t("globalLicenseHelp")}>
			<Row label={t("licenseEnabled")}>
				<Toggle
					label={t("licenseEnabled")}
					checked={value.enable}
					onChange={(enable) => onChange({ ...value, enable })}
				/>
			</Row>
			<Row label={t("licenseName")}>
				<Input
					label={t("licenseName")}
					value={value.name}
					onChange={(name) => onChange({ ...value, name })}
				/>
			</Row>
			<Row label={t("licenseUrl")} help={t("licenseUrlHelp")}>
				<Input
					label={t("licenseUrl")}
					type="url"
					value={value.url}
					onChange={(url) => onChange({ ...value, url })}
				/>
			</Row>
		</Group>
	);
}

export function PermalinkConfigSection({
	value,
	onChange,
}: {
	value: PermalinkConfig;
	onChange: (value: PermalinkConfig) => void;
}): ReactElement {
	const issue = permalinkFormatIssue(value.format);
	return (
		<>
			<Group title={t("permalinkSettings")} description={t("permalinkHelp")}>
				<Row label={t("permalinkEnabled")} help={t("permalinkEnabledHelp")}>
					<Toggle
						label={t("permalinkEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("permalinkFormat")} help={t("permalinkTokens")} wide>
					<Input
						label={t("permalinkFormat")}
						value={value.format}
						onChange={(format) => onChange({ ...value, format })}
						aria-invalid={Boolean(issue)}
					/>
				</Row>
			</Group>
			<Group title={t("permalinkPreview")}>
				<div className="ahs-permalink-preview" data-valid={!issue}>
					<code>{permalinkSample(value.format)}</code>
					<span>{issue ? t("permalinkInvalid") : t("permalinkExample")}</span>
				</div>
			</Group>
		</>
	);
}

export function FooterConfigSection({
	value,
	html,
	onChange,
}: {
	value: FooterConfig;
	html: string;
	onChange: (value: FooterConfig) => void;
}): ReactElement {
	return (
		<>
			<Group title={t("customFooter")} description={t("customFooterHelp")}>
				<Row label={t("footerEnabled")} help={t("footerEnabledHelp")}>
					<Toggle
						label={t("footerEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
			</Group>
			<Group title={t("footerHtmlPreview")} description={t("footerHtmlSafety")}>
				{html.trim() ? (
					<pre
						className="ahs-config-preview"
						// biome-ignore lint/a11y/noNoninteractiveTabindex: Read-only HTML needs keyboard scrolling in both axes.
						tabIndex={0}
					>
						{html}
					</pre>
				) : (
					<p className="ahs-setting-note">{t("footerHtmlEmpty")}</p>
				)}
				<p className="ahs-setting-note">{t("footerHtmlSource")}</p>
			</Group>
		</>
	);
}

export type PageModuleDomain =
	| "about"
	| "friends"
	| "moments"
	| "anime"
	| "albums"
	| "compass"
	| "series"
	| "skills"
	| "projects"
	| "timeline"
	| "devices"
	| "games";

interface EditablePageCategory {
	key: string;
	label: string;
	icon?: string;
	description?: string;
}

export interface EditablePageConfig {
	enable?: boolean;
	title?: string;
	description?: string;
	pageSize?: number;
	cardPosition?: "top" | "bottom";
	order?: "desc" | "asc";
	categories?: EditablePageCategory[];
	disabledNames?: string[];
	disabledKeys?: string[];
	disabledIds?: string[];
	disabledTitles?: string[];
	[key: string]: unknown;
}

const pageModuleLabels: Record<PageModuleDomain, SiteSettingsKey> = {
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
};

const categoryDomains = new Set<PageModuleDomain>([
	"skills",
	"projects",
	"timeline",
	"devices",
	"games",
]);

function pageDisabledFields(domain: PageModuleDomain): string[] {
	if (domain === "skills") return ["disabledNames", "disabledKeys"];
	if (domain === "projects") return ["disabledKeys"];
	if (domain === "timeline") return ["disabledTitles", "disabledKeys"];
	if (domain === "devices" || domain === "games")
		return ["disabledIds", "disabledKeys"];
	return [];
}

export function PageModuleConfigSection({
	domain,
	value,
	onChange,
}: {
	domain: PageModuleDomain;
	value: EditablePageConfig;
	onChange: (value: EditablePageConfig) => void;
}): ReactElement {
	const categories = value.categories ?? [];
	const [categoryKeys, setCategoryKeys] = useRowKeys(categories.length);
	const update = (patch: Partial<EditablePageConfig>) =>
		onChange({ ...value, ...patch });
	const updateCategory = (
		index: number,
		patch: Partial<EditablePageCategory>,
	) =>
		update({
			categories: categories.map((category, categoryIndex) =>
				categoryIndex === index ? { ...category, ...patch } : category,
			),
		});
	return (
		<>
			<Group title={t(pageModuleLabels[domain])} description={t("pagesIntro")}>
				<Row label={t("pageEnabled")}>
					<Toggle
						label={t("pageEnabled")}
						checked={value.enable !== false}
						onChange={(enable) => update({ enable })}
					/>
				</Row>
				<Row label={t("pageTitle")} wide>
					<Input
						label={t("pageTitle")}
						value={value.title ?? ""}
						placeholder={`$t:${domain}`}
						onChange={(title) => update({ title })}
					/>
				</Row>
				<Row label={t("pageDescription")} wide>
					<TextArea
						label={t("pageDescription")}
						value={value.description ?? ""}
						onChange={(description) => update({ description })}
					/>
				</Row>
				{domain === "friends" && (
					<Row label={t("pageSize")}>
						<Input
							label={t("pageSize")}
							type="number"
							min={1}
							max={100}
							value={String(value.pageSize ?? 12)}
							onChange={(pageSize) =>
								update({ pageSize: Number(pageSize) || 12 })
							}
						/>
					</Row>
				)}
				{domain === "series" && (
					<Row label={t("seriesCardPosition")}>
						<Select
							label={t("seriesCardPosition")}
							value={value.cardPosition ?? "bottom"}
							options={[
								{ value: "top", label: t("cardTop") },
								{ value: "bottom", label: t("cardBottom") },
							]}
							onChange={(cardPosition) =>
								update({
									cardPosition: cardPosition as "top" | "bottom",
								})
							}
						/>
					</Row>
				)}
				{domain === "timeline" && (
					<Row label={t("timelineOrder")}>
						<Select
							label={t("timelineOrder")}
							value={value.order ?? "desc"}
							options={[
								{ value: "desc", label: t("descOrder") },
								{ value: "asc", label: t("ascOrder") },
							]}
							onChange={(order) => update({ order: order as "desc" | "asc" })}
						/>
					</Row>
				)}
			</Group>
			{categoryDomains.has(domain) && (
				<Group title={t("filterCategories")} description={t("pagesIntro")}>
					<div className="ahs-array-list">
						{categories.map((category, index) => (
							<div className="ahs-array-row" key={categoryKeys[index]}>
								<div className="ahs-field-grid">
									<Input
										label={t("categoryKey")}
										value={category.key}
										onChange={(key) => updateCategory(index, { key })}
									/>
									<Input
										label={t("categoryLabel")}
										value={category.label}
										onChange={(label) => updateCategory(index, { label })}
									/>
									<Input
										label={t("categoryIcon")}
										value={category.icon ?? ""}
										onChange={(icon) => updateCategory(index, { icon })}
									/>
								</div>
								<TextArea
									label={t("categoryDescription")}
									value={category.description ?? ""}
									rows={2}
									onChange={(description) =>
										updateCategory(index, { description })
									}
								/>
								<ArrayActions
									index={index}
									length={categories.length}
									removeLabel={t("removeCategory")}
									onMove={(direction) => {
										setCategoryKeys((keys) => moveAt(keys, index, direction));
										update({
											categories: moveAt(categories, index, direction),
										});
									}}
									onRemove={() => {
										setCategoryKeys((keys) =>
											keys.filter((_, keyIndex) => keyIndex !== index),
										);
										update({
											categories: categories.filter(
												(_, categoryIndex) => categoryIndex !== index,
											),
										});
									}}
								/>
							</div>
						))}
					</div>
					<Button
						variant="secondary"
						prefix={<Icon name="plus" size={15} />}
						onClick={() => {
							setCategoryKeys((keys) => [...keys, crypto.randomUUID()]);
							update({
								categories: [
									...categories,
									{
										key: `category-${categories.length + 1}`,
										label: "新分类",
									},
								],
							});
						}}
					>
						{t("addCategory")}
					</Button>
				</Group>
			)}
			{pageDisabledFields(domain).map((field) => (
				<Group key={field} title={`${t("disabledItems")} · ${field}`}>
					<TextArea
						label={`${t("disabledItems")} · ${field}`}
						value={textLines((value[field] as string[] | undefined) ?? [])}
						onChange={(text) => update({ [field]: parseTextLines(text) })}
					/>
					<p className="ahs-setting-note">{t("disabledItemsHelp")}</p>
				</Group>
			))}
		</>
	);
}

const fabTypeLabels: Record<FabItemConfig["type"], SiteSettingsKey> = {
	top: "fabTop",
	toc: "fabToc",
	comment: "fabComment",
	home: "fabHome",
};

function parseCommaList(value: string): string[] {
	return value
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
}

function defaultFabItem(type: FabItemConfig["type"]): FabItemConfig {
	const base = {
		type,
		enable: true,
		devices: ["mobile", "tablet", "desktop"] as FabDeviceTarget[],
	};
	if (type === "top") return { ...base, type };
	if (type === "toc")
		return { ...base, type, pages: ["post"], depth: 3, closeOnSelect: true };
	if (type === "comment") return { ...base, type, pages: ["post"] };
	return { ...base, type, onlySubPages: true };
}

export function FabConfigSection({
	value,
	onChange,
}: {
	value: FabConfig;
	onChange: (value: FabConfig) => void;
}): ReactElement {
	const [itemKeys, setItemKeys] = useRowKeys(value.items.length);
	const [newType, setNewType] = useState<FabItemConfig["type"]>("top");
	const updateItem = (index: number, patch: Partial<FabItemConfig>) =>
		onChange({
			...value,
			items: value.items.map((item, itemIndex) =>
				itemIndex === index ? ({ ...item, ...patch } as FabItemConfig) : item,
			),
		});
	return (
		<>
			<Group title={t("fabGlobal")}>
				<Row label={t("enable")}>
					<Toggle
						label={t("enable")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("fabAlign")}>
					<Select
						label={t("fabAlign")}
						value={value.align ?? "end"}
						options={[
							{ value: "start", label: t("alignStart") },
							{ value: "end", label: t("alignEnd") },
						]}
						onChange={(align) =>
							onChange({ ...value, align: align as "start" | "end" })
						}
					/>
				</Row>
				<Row label={t("fabSize")}>
					<Select
						label={t("fabSize")}
						value={value.size ?? "regular"}
						options={[
							{ value: "small", label: t("fabSmall") },
							{ value: "regular", label: t("fabRegular") },
						]}
						onChange={(size) =>
							onChange({ ...value, size: size as "small" | "regular" })
						}
					/>
				</Row>
				<Row label={t("fabOffsetBottom")}>
					<Input
						label={t("fabOffsetBottom")}
						value={value.offset?.bottom ?? ""}
						onChange={(bottom) =>
							onChange({
								...value,
								offset: { ...value.offset, bottom },
							})
						}
					/>
				</Row>
				<Row label={t("fabOffsetRight")}>
					<Input
						label={t("fabOffsetRight")}
						value={value.offset?.right ?? ""}
						onChange={(right) =>
							onChange({
								...value,
								offset: { ...value.offset, right },
							})
						}
					/>
				</Row>
			</Group>
			<Group title={t("fabItems")}>
				<div className="ahs-array-list">
					{value.items.map((item, index) => (
						<div className="ahs-array-row" key={itemKeys[index]}>
							<Row label={`${t("fabType")} · ${t(fabTypeLabels[item.type])}`}>
								<Toggle
									label={t("enable")}
									checked={item.enable}
									onChange={(enable) => updateItem(index, { enable })}
								/>
							</Row>
							<div className="ahs-field-grid">
								<Input
									label={t("devices")}
									value={item.devices?.join(", ") ?? ""}
									onChange={(devices) =>
										updateItem(index, {
											devices: parseCommaList(devices) as FabDeviceTarget[],
										})
									}
								/>
								<Input
									label={t("pages")}
									value={item.pages?.join(", ") ?? ""}
									onChange={(pages) =>
										updateItem(index, {
											pages: parseCommaList(pages) as SidebarPage[],
										})
									}
								/>
								{item.type === "top" && (
									<Input
										label={t("scrollThreshold")}
										type="number"
										step="0.05"
										value={String(item.scrollThresholdRatio ?? 1)}
										onChange={(scrollThresholdRatio) =>
											updateItem(index, {
												scrollThresholdRatio: Number(scrollThresholdRatio),
											} as Partial<FabItemConfig>)
										}
									/>
								)}
								{item.type === "toc" && (
									<Select
										label={t("fabTocDepth")}
										value={String(item.depth ?? 3)}
										options={[
											{ value: "1", label: "1" },
											{ value: "2", label: "2" },
											{ value: "3", label: "3" },
										]}
										onChange={(depth) =>
											updateItem(index, {
												depth: Number(depth) as 1 | 2 | 3,
											} as Partial<FabItemConfig>)
										}
									/>
								)}
								{item.type === "comment" && (
									<Input
										label={t("commentSelector")}
										value={item.targetSelector ?? "#comment-container"}
										onChange={(targetSelector) =>
											updateItem(index, {
												targetSelector,
											} as Partial<FabItemConfig>)
										}
									/>
								)}
							</div>
							{item.type === "toc" && (
								<Row label={t("closeAfterSelect")}>
									<Toggle
										label={t("closeAfterSelect")}
										checked={item.closeOnSelect !== false}
										onChange={(closeOnSelect) =>
											updateItem(index, {
												closeOnSelect,
											} as Partial<FabItemConfig>)
										}
									/>
								</Row>
							)}
							{item.type === "home" && (
								<Row label={t("onlySubPages")}>
									<Toggle
										label={t("onlySubPages")}
										checked={item.onlySubPages !== false}
										onChange={(onlySubPages) =>
											updateItem(index, {
												onlySubPages,
											} as Partial<FabItemConfig>)
										}
									/>
								</Row>
							)}
							<ArrayActions
								index={index}
								length={value.items.length}
								removeLabel={t("removeFabAction")}
								onMove={(direction) => {
									setItemKeys((keys) => moveAt(keys, index, direction));
									onChange({
										...value,
										items: moveAt(value.items, index, direction),
									});
								}}
								onRemove={() => {
									setItemKeys((keys) =>
										keys.filter((_, keyIndex) => keyIndex !== index),
									);
									onChange({
										...value,
										items: value.items.filter(
											(_, itemIndex) => itemIndex !== index,
										),
									});
								}}
							/>
						</div>
					))}
				</div>
				<div className="ahs-inline-actions">
					<Select
						label={t("fabType")}
						value={newType}
						options={Object.entries(fabTypeLabels).map(([type, label]) => ({
							value: type,
							label: t(label),
						}))}
						onChange={(type) => setNewType(type as FabItemConfig["type"])}
					/>
					<Button
						variant="secondary"
						prefix={<Icon name="plus" size={15} />}
						onClick={() => {
							setItemKeys((keys) => [...keys, crypto.randomUUID()]);
							onChange({
								...value,
								items: [...value.items, defaultFabItem(newType)],
							});
						}}
					>
						{t("addFabAction")}
					</Button>
				</div>
			</Group>
		</>
	);
}

export function ImageBloomConfigSection({
	value,
	onChange,
}: {
	value: ImageBloomConfig;
	onChange: (value: ImageBloomConfig) => void;
}): ReactElement {
	return (
		<Group title={t("imageBloom")}>
			<Row label={t("enable")}>
				<Toggle
					label={t("enable")}
					checked={value.enable}
					onChange={(enable) => onChange({ ...value, enable })}
				/>
			</Row>
			<Row label={t("blurRadius")}>
				<Input
					label={t("blurRadius")}
					type="number"
					min={0}
					max={100}
					value={String(value.blurRadius ?? 20)}
					onChange={(blurRadius) =>
						onChange({ ...value, blurRadius: Number(blurRadius) })
					}
				/>
			</Row>
			<Row label={t("opacity")}>
				<Input
					label={t("opacity")}
					type="number"
					min={0}
					max={1}
					step="0.05"
					value={String(value.opacity ?? 0.7)}
					onChange={(opacity) =>
						onChange({ ...value, opacity: Number(opacity) })
					}
				/>
			</Row>
			<Row label={t("transitionDuration")}>
				<Input
					label={t("transitionDuration")}
					type="number"
					min={0}
					max={5000}
					value={String(value.transitionDuration ?? 300)}
					onChange={(transitionDuration) =>
						onChange({
							...value,
							transitionDuration: Number(transitionDuration),
						})
					}
				/>
			</Row>
		</Group>
	);
}

export function ContextMenuConfigSection({
	value,
	onChange,
}: {
	value: ContextMenuConfig;
	onChange: (value: ContextMenuConfig) => void;
}): ReactElement {
	const actions: ContextMenuConfig["actions"] = [
		"copySelection",
		"backToTop",
		"sharePageLink",
	];
	const labels: Record<ContextMenuConfig["actions"][number], SiteSettingsKey> =
		{
			copySelection: "copySelection",
			backToTop: "fabTop",
			sharePageLink: "sharePageLink",
		};
	return (
		<>
			<Group title={t("contextMenu")}>
				<Row label={t("enable")}>
					<Toggle
						label={t("enable")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("pages")} help={t("pageFilterHelp")}>
					<Input
						label={t("pages")}
						value={value.pages?.join(", ") ?? ""}
						onChange={(pages) =>
							onChange({
								...value,
								pages: parseCommaList(pages) as SidebarPage[],
							})
						}
					/>
				</Row>
			</Group>
			<Group title={t("contextActions")}>
				<div className="ahs-toggle-list">
					{actions.map((action) => (
						<Button
							key={action}
							variant={value.actions.includes(action) ? "secondary" : "plain"}
							aria-pressed={value.actions.includes(action)}
							onClick={() =>
								onChange({
									...value,
									actions: value.actions.includes(action)
										? value.actions.filter((entry) => entry !== action)
										: [...value.actions, action],
								})
							}
						>
							{t(labels[action])}
						</Button>
					))}
				</div>
			</Group>
		</>
	);
}

export function ExpressiveCodeConfigSection({
	value,
	onChange,
}: {
	value: ExpressiveCodeConfig;
	onChange: (value: ExpressiveCodeConfig) => void;
}): ReactElement {
	return (
		<Group title={t("codeTheme")}>
			<Row label={t("fallbackThemeKey")}>
				<Input
					label={t("fallbackThemeKey")}
					value={value.theme}
					onChange={(theme) => onChange({ ...value, theme })}
				/>
			</Row>
			<Row label={t("lightThemeKey")}>
				<Input
					label={t("lightThemeKey")}
					value={value.lightTheme ?? ""}
					onChange={(lightTheme) => onChange({ ...value, lightTheme })}
				/>
			</Row>
			<Row label={t("darkThemeKey")}>
				<Input
					label={t("darkThemeKey")}
					value={value.darkTheme ?? ""}
					onChange={(darkTheme) => onChange({ ...value, darkTheme })}
				/>
			</Row>
		</Group>
	);
}

function FontVariantsEditor({
	family,
	onChange,
}: {
	family: FontFamilyDefinition;
	onChange: (family: FontFamilyDefinition) => void;
}): ReactElement {
	const [variantKeys, setVariantKeys] = useRowKeys(family.variants.length);
	return (
		<Group title={t("fontVariants")}>
			<div className="ahs-array-list">
				{family.variants.map((variant, index) => (
					<div className="ahs-array-row" key={variantKeys[index]}>
						<div className="ahs-field-grid">
							<Input
								label={t("variantFile")}
								value={variant.file}
								onChange={(file) =>
									onChange({
										...family,
										variants: family.variants.map((entry, variantIndex) =>
											variantIndex === index ? { ...entry, file } : entry,
										),
									})
								}
							/>
							<Input
								label={t("variantWeight")}
								value={String(variant.weight)}
								onChange={(weight) =>
									onChange({
										...family,
										variants: family.variants.map((entry, variantIndex) =>
											variantIndex === index
												? {
														...entry,
														weight: /^\d+$/.test(weight.trim())
															? Number(weight)
															: (weight as FontFamilyDefinition["variants"][number]["weight"]),
													}
												: entry,
										),
									})
								}
							/>
							<Select
								label={t("variantStyle")}
								value={variant.style}
								options={[
									{ value: "normal", label: "常规" },
									{ value: "italic", label: "斜体" },
								]}
								onChange={(style) =>
									onChange({
										...family,
										variants: family.variants.map((entry, variantIndex) =>
											variantIndex === index
												? { ...entry, style: style as "normal" | "italic" }
												: entry,
										),
									})
								}
							/>
						</div>
						<ArrayActions
							index={index}
							length={family.variants.length}
							removeLabel={t("removeFontVariant")}
							onMove={(direction) => {
								setVariantKeys((keys) => moveAt(keys, index, direction));
								onChange({
									...family,
									variants: moveAt(family.variants, index, direction),
								});
							}}
							onRemove={() => {
								setVariantKeys((keys) =>
									keys.filter((_, keyIndex) => keyIndex !== index),
								);
								onChange({
									...family,
									variants: family.variants.filter(
										(_, variantIndex) => variantIndex !== index,
									),
								});
							}}
						/>
					</div>
				))}
			</div>
			<Button
				variant="secondary"
				prefix={<Icon name="plus" size={15} />}
				onClick={() => {
					setVariantKeys((keys) => [...keys, crypto.randomUUID()]);
					onChange({
						...family,
						variants: [
							...family.variants,
							{ file: "", weight: 400, style: "normal" },
						],
					});
				}}
			>
				{t("addFontVariant")}
			</Button>
		</Group>
	);
}

export function FontConfigSection({
	value,
	onChange,
}: {
	value: FontConfig;
	onChange: (value: FontConfig) => void;
}): ReactElement {
	const [familyKeys, setFamilyKeys] = useRowKeys(value.fontFamilies.length);
	const updateFamily = (index: number, family: FontFamilyDefinition) =>
		onChange({
			...value,
			fontFamilies: value.fontFamilies.map((entry, familyIndex) =>
				familyIndex === index ? family : entry,
			),
		});
	return (
		<>
			<Group title={t("fontMode")}>
				<Row label={t("fontMode")}>
					<Select
						label={t("fontMode")}
						value={value.mode}
						options={[
							{ value: "system", label: t("systemFonts") },
							{ value: "custom", label: t("customFonts") },
						]}
						onChange={(mode) =>
							onChange({ ...value, mode: mode as FontConfig["mode"] })
						}
					/>
				</Row>
			</Group>
			<Group title={t("fontFamilies")}>
				<div className="ahs-array-list">
					{value.fontFamilies.map((family, index) => (
						<div className="ahs-array-row" key={familyKeys[index]}>
							<div className="ahs-field-grid">
								<Input
									label={t("fontId")}
									value={family.id}
									onChange={(id) => updateFamily(index, { ...family, id })}
								/>
								<Input
									label={t("fontFamilyName")}
									value={family.family}
									onChange={(name) =>
										updateFamily(index, { ...family, family: name })
									}
								/>
								<Select
									label={t("fontRole")}
									value={family.role}
									options={[
										{ value: "body", label: "正文" },
										{ value: "cjk", label: "中日韩" },
										{ value: "mono", label: "等宽" },
										{ value: "mono-cjk", label: "等宽中日韩" },
									]}
									onChange={(role) =>
										updateFamily(index, {
											...family,
											role: role as FontFamilyDefinition["role"],
										})
									}
								/>
								<Select
									label={t("fontSource")}
									value={family.source}
									options={[
										{ value: "local", label: "本地文件" },
										{ value: "fontsource", label: "字体包" },
									]}
									onChange={(source) =>
										updateFamily(index, {
											...family,
											source: source as FontFamilyDefinition["source"],
										})
									}
								/>
								<Select
									label={t("displayStrategy")}
									value={family.display}
									options={[
										{ value: "swap", label: "交换显示" },
										{ value: "optional", label: "可选加载" },
										{ value: "block", label: "阻塞加载" },
									]}
									onChange={(display) =>
										updateFamily(index, {
											...family,
											display: display as FontFamilyDefinition["display"],
										})
									}
								/>
							</div>
							<Row label={t("preloadFont")}>
								<Toggle
									label={t("preloadFont")}
									checked={family.preload}
									onChange={(preload) =>
										updateFamily(index, { ...family, preload })
									}
								/>
							</Row>
							<TextArea
								label={t("fallbackFonts")}
								value={textLines(family.fallback)}
								onChange={(fallback) =>
									updateFamily(index, {
										...family,
										fallback: parseTextLines(fallback),
									})
								}
							/>
							<FontVariantsEditor
								family={family}
								onChange={(next) => updateFamily(index, next)}
							/>
							<ArrayActions
								index={index}
								length={value.fontFamilies.length}
								removeLabel={t("removeFontFamily")}
								onMove={(direction) => {
									setFamilyKeys((keys) => moveAt(keys, index, direction));
									onChange({
										...value,
										fontFamilies: moveAt(value.fontFamilies, index, direction),
									});
								}}
								onRemove={() => {
									setFamilyKeys((keys) =>
										keys.filter((_, keyIndex) => keyIndex !== index),
									);
									onChange({
										...value,
										fontFamilies: value.fontFamilies.filter(
											(_, familyIndex) => familyIndex !== index,
										),
									});
								}}
							/>
						</div>
					))}
				</div>
				<Button
					variant="secondary"
					prefix={<Icon name="plus" size={15} />}
					onClick={() => {
						setFamilyKeys((keys) => [...keys, crypto.randomUUID()]);
						onChange({
							...value,
							fontFamilies: [
								...value.fontFamilies,
								{
									id: `font-${value.fontFamilies.length + 1}`,
									family: "",
									role: "body",
									source: "fontsource",
									variants: [{ file: "", weight: 400, style: "normal" }],
									fallback: ["system-ui", "sans-serif"],
									display: "swap",
									preload: false,
								},
							],
						});
					}}
				>
					{t("addFontFamily")}
				</Button>
			</Group>
			<Group title={t("fontBudget")}>
				<Row label={t("maxTotalBytes")}>
					<Input
						label={t("maxTotalBytes")}
						type="number"
						value={String(value.budget.maxTotalBytes)}
						onChange={(maxTotalBytes) =>
							onChange({
								...value,
								budget: {
									...value.budget,
									maxTotalBytes: Number(maxTotalBytes),
								},
							})
						}
					/>
				</Row>
				<Row label={t("maxFamilyBytes")}>
					<Input
						label={t("maxFamilyBytes")}
						type="number"
						value={String(value.budget.maxFamilyBytes)}
						onChange={(maxFamilyBytes) =>
							onChange({
								...value,
								budget: {
									...value.budget,
									maxFamilyBytes: Number(maxFamilyBytes),
								},
							})
						}
					/>
				</Row>
			</Group>
			<Group title={t("subsetting")}>
				{(
					[
						["enable", t("enable")],
						["includeContent", t("includeContent")],
						["includeI18n", t("includeI18n")],
						["includeConfig", t("includeConfigText")],
						["includeCommon", t("includeCommon")],
						["allowRemoteText", t("allowRemoteText")],
					] as const
				).map(([key, label]) => (
					<Row key={key} label={label}>
						<Toggle
							label={label}
							checked={Boolean(value.subsetting[key])}
							onChange={(checked) =>
								onChange({
									...value,
									subsetting: { ...value.subsetting, [key]: checked },
								})
							}
						/>
					</Row>
				))}
				<p className="ahs-setting-note">{t("analyticsHelp")}</p>
			</Group>
		</>
	);
}

function LlmsLinksEditor({
	links,
	onChange,
	title,
}: {
	links: LlmsCustomLink[];
	onChange: (links: LlmsCustomLink[]) => void;
	title: string;
}): ReactElement {
	const [keys, setKeys] = useRowKeys(links.length);
	return (
		<div className="ahs-array-list">
			{links.map((link, index) => (
				<div className="ahs-array-row" key={keys[index]}>
					<div className="ahs-field-grid">
						<Input
							label={t("linkTitle")}
							value={link.title}
							onChange={(value) =>
								onChange(
									links.map((entry, entryIndex) =>
										entryIndex === index ? { ...entry, title: value } : entry,
									),
								)
							}
						/>
						<Input
							label={t("llmsLinkUrl")}
							value={link.url}
							onChange={(value) =>
								onChange(
									links.map((entry, entryIndex) =>
										entryIndex === index ? { ...entry, url: value } : entry,
									),
								)
							}
						/>
					</div>
					<TextArea
						label={t("linkDescription")}
						value={link.description ?? ""}
						rows={2}
						onChange={(value) =>
							onChange(
								links.map((entry, entryIndex) =>
									entryIndex === index
										? { ...entry, description: value }
										: entry,
								),
							)
						}
					/>
					<ArrayActions
						index={index}
						length={links.length}
						removeLabel={t("removeItem")}
						onMove={(direction) => {
							setKeys((current) => moveAt(current, index, direction));
							onChange(moveAt(links, index, direction));
						}}
						onRemove={() => {
							setKeys((current) =>
								current.filter((_, keyIndex) => keyIndex !== index),
							);
							onChange(links.filter((_, linkIndex) => linkIndex !== index));
						}}
					/>
				</div>
			))}
			<Button
				variant="secondary"
				prefix={<Icon name="plus" size={15} />}
				onClick={() => {
					setKeys((current) => [...current, crypto.randomUUID()]);
					onChange([
						...links,
						{ title: `Page ${links.length + 1}`, url: "/", description: "" },
					]);
				}}
			>
				{t("addPage")}
			</Button>
			<p className="ahs-setting-note">{title}</p>
		</div>
	);
}

function LlmsSectionsEditor({
	sections,
	onChange,
}: {
	sections: LlmsCustomSection[];
	onChange: (sections: LlmsCustomSection[]) => void;
}): ReactElement {
	const [keys, setKeys] = useRowKeys(sections.length);
	return (
		<div className="ahs-array-list">
			{sections.map((section, index) => (
				<div className="ahs-array-row" key={keys[index]}>
					<Input
						label={t("linkTitle")}
						value={section.title}
						onChange={(title) =>
							onChange(
								sections.map((entry, entryIndex) =>
									entryIndex === index ? { ...entry, title } : entry,
								),
							)
						}
					/>
					<TextArea
						label={t("linkDescription")}
						value={section.description ?? ""}
						rows={2}
						onChange={(description) =>
							onChange(
								sections.map((entry, entryIndex) =>
									entryIndex === index ? { ...entry, description } : entry,
								),
							)
						}
					/>
					<LlmsLinksEditor
						title={t("sectionItems")}
						links={section.items}
						onChange={(items) =>
							onChange(
								sections.map((entry, entryIndex) =>
									entryIndex === index ? { ...entry, items } : entry,
								),
							)
						}
					/>
					<ArrayActions
						index={index}
						length={sections.length}
						removeLabel={t("removeItem")}
						onMove={(direction) => {
							setKeys((current) => moveAt(current, index, direction));
							onChange(moveAt(sections, index, direction));
						}}
						onRemove={() => {
							setKeys((current) =>
								current.filter((_, keyIndex) => keyIndex !== index),
							);
							onChange(
								sections.filter((_, sectionIndex) => sectionIndex !== index),
							);
						}}
					/>
				</div>
			))}
			<Button
				variant="secondary"
				prefix={<Icon name="plus" size={15} />}
				onClick={() => {
					setKeys((current) => [...current, crypto.randomUUID()]);
					onChange([
						...sections,
						{
							title: `Section ${sections.length + 1}`,
							description: "",
							items: [],
						},
					]);
				}}
			>
				{t("addSection")}
			</Button>
		</div>
	);
}

export function LlmsConfigSection({
	value,
	onChange,
}: {
	value: LlmsConfig;
	onChange: (value: LlmsConfig) => void;
}): ReactElement {
	return (
		<>
			<Group title={t("llmsEnabled")} description={t("llmsIntro")}>
				<Row label={t("llmsEnabled")}>
					<Toggle
						label={t("llmsEnabled")}
						checked={value.enable}
						onChange={(enable) => onChange({ ...value, enable })}
					/>
				</Row>
				<Row label={t("generateFull")}>
					<Toggle
						label={t("generateFull")}
						checked={value.generateFull}
						onChange={(generateFull) => onChange({ ...value, generateFull })}
					/>
				</Row>
				<Row label={t("siteSummary")} wide>
					<TextArea
						label={t("siteSummary")}
						value={value.siteSummary ?? ""}
						onChange={(siteSummary) => onChange({ ...value, siteSummary })}
					/>
				</Row>
				<Row label={t("descriptionMaxLength")}>
					<Input
						label={t("descriptionMaxLength")}
						type="number"
						min={0}
						value={String(value.descriptionMaxLength ?? 200)}
						onChange={(descriptionMaxLength) =>
							onChange({
								...value,
								descriptionMaxLength: Number(descriptionMaxLength),
							})
						}
					/>
				</Row>
			</Group>
			<Group title={t("excludeTags")} description={t("textLinesHelp")}>
				<TextArea
					label={t("excludeTags")}
					value={textLines(value.excludeTags ?? [])}
					onChange={(tags) =>
						onChange({ ...value, excludeTags: parseTextLines(tags) })
					}
				/>
			</Group>
			<Group title={t("excludeCategories")} description={t("textLinesHelp")}>
				<TextArea
					label={t("excludeCategories")}
					value={textLines(value.excludeCategories ?? [])}
					onChange={(categories) =>
						onChange({
							...value,
							excludeCategories: parseTextLines(categories),
						})
					}
				/>
			</Group>
			<Group title={t("corePages")}>
				<LlmsLinksEditor
					title={t("corePages")}
					links={value.corePages ?? []}
					onChange={(corePages) => onChange({ ...value, corePages })}
				/>
			</Group>
			<Group title={t("customSections")}>
				<LlmsSectionsEditor
					sections={value.customSections ?? []}
					onChange={(customSections) => onChange({ ...value, customSections })}
				/>
			</Group>
		</>
	);
}

export function UmamiConfigSection({
	value,
	onChange,
}: {
	value: UmamiConfig;
	onChange: (value: UmamiConfig) => void;
}): ReactElement {
	return (
		<Group title={t("umamiEnabled")} description={t("analyticsHelp")}>
			<Row label={t("umamiEnabled")}>
				<Toggle
					label={t("umamiEnabled")}
					checked={value.enable}
					onChange={(enable) => onChange({ ...value, enable })}
				/>
			</Row>
			<Row label={t("shareUrl")} wide>
				<Input
					label={t("shareUrl")}
					type="url"
					value={value.shareUrl}
					onChange={(shareUrl) => onChange({ ...value, shareUrl })}
				/>
			</Row>
			<Row label={t("websiteId")}>
				<Input
					label={t("websiteId")}
					value={value.websiteId ?? ""}
					onChange={(websiteId) => onChange({ ...value, websiteId })}
				/>
			</Row>
			<Row label={t("scriptUrl")}>
				<Input
					label={t("scriptUrl")}
					type="url"
					value={value.scriptUrl ?? ""}
					onChange={(scriptUrl) => onChange({ ...value, scriptUrl })}
				/>
			</Row>
		</Group>
	);
}
