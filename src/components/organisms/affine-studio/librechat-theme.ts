import { url } from "@utils/url-utils";

export const LIBRECHAT_PARENT_ORIGINS: readonly string[] = [
	"http://127.0.0.1:4321",
	"http://localhost:4321",
];

export interface LibreChatTarget {
	origin: string;
	url: string;
}

const LIBRECHAT_ROUTE_STORAGE_KEY = "inkbloom:librechat:route";

function normalizeLibreChatRoute(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 256) return null;
	const path = value.split(/[?#]/, 1)[0];
	if (path === "/") return "/";
	if (!/^\/c\/(?:new|[A-Za-z0-9_-]{1,200})$/.test(path)) return null;
	return path;
}

export function readLibreChatRoute(): string {
	if (typeof window === "undefined") return "/";
	try {
		return (
			normalizeLibreChatRoute(
				window.localStorage.getItem(LIBRECHAT_ROUTE_STORAGE_KEY),
			) ?? "/"
		);
	} catch {
		return "/";
	}
}

export function rememberLibreChatRoute(value: unknown): string | null {
	const route = normalizeLibreChatRoute(value);
	if (route == null || typeof window === "undefined") return route;
	try {
		window.localStorage.setItem(LIBRECHAT_ROUTE_STORAGE_KEY, route);
	} catch {
		/* Storage can be disabled; the native conversation remains in MongoDB. */
	}
	return route;
}

export function libreChatFrameUrl({
	base,
	route,
	reloadKey,
	embedded = false,
}: {
	base: string;
	route: string;
	reloadKey: number;
	embedded?: boolean;
}): string {
	const next = new URL(base);
	const basePath = next.pathname.replace(/\/+$/, "");
	const normalized = normalizeLibreChatRoute(route) ?? "/";
	next.pathname =
		normalized === "/" ? `${basePath}/` : `${basePath}${normalized}`;
	next.searchParams.set("studioReload", String(reloadKey));
	if (embedded) next.searchParams.set("embedded", "sidebar");
	return next.href;
}

export function getLibreChatTarget(): LibreChatTarget {
	const origin =
		typeof window === "undefined"
			? "http://127.0.0.1:4321"
			: window.location.origin;
	return {
		origin,
		url: new URL(url("/studio/ai-app/"), origin).href,
	};
}

export interface LibreChatThemeSnapshot {
	type: "inkbloom:librechat-theme";
	variables: Record<string, string>;
	fontFamily: string;
	monoFontFamily: string;
	fontCss: string;
	dark: boolean;
	lang: string;
}

export interface LibreChatContextFile {
	name: string;
	type: string;
	text: string;
}

function collectFontCss(): string {
	const rules: string[] = [];
	for (const sheet of Array.from(document.styleSheets)) {
		try {
			for (const rule of Array.from(sheet.cssRules)) {
				if (rule.constructor.name === "CSSFontFaceRule")
					rules.push(
						rule.cssText.replace(
							/url\((['"]?)([^'")]+)\1\)/g,
							(_match, _quote, value: string) =>
								/^(?:data|blob):/.test(value)
									? `url("${value}")`
									: `url("${new URL(value, document.baseURI).href}")`,
						),
					);
			}
		} catch {
			/* Cross-origin sheets cannot be inspected; Inkbloom fonts are local. */
		}
	}
	return rules.join("\n");
}

export function collectLibreChatTheme(): LibreChatThemeSnapshot {
	const root = document.documentElement;
	const rootStyle = getComputedStyle(root);
	const bodyStyle = getComputedStyle(document.body);
	const probe = document.createElement("span");
	probe.setAttribute("aria-hidden", "true");
	probe.style.position = "fixed";
	probe.style.visibility = "hidden";
	probe.style.pointerEvents = "none";
	probe.style.setProperty("transition", "none", "important");
	probe.style.setProperty("animation", "none", "important");
	document.body.append(probe);
	const resolve = (value: string) => {
		probe.style.color = value;
		probe.getBoundingClientRect();
		const parsed = getComputedStyle(probe).color.match(
			/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/,
		);
		if (!parsed) return "0 0 0";
		return parsed
			.slice(1, 4)
			.map((channel) => Math.round(Number(channel)).toString())
			.join(" ");
	};
	const role = (name: string) => resolve(`var(--${name})`);
	const mixed = (first: string, amount: number, second: string) =>
		resolve(
			`color-mix(in oklab, var(--${first}) ${amount}%, var(--${second}))`,
		);
	const surface = role("surface");
	const surfaceLowest = role("surface-container-lowest");
	const surfaceLow = role("surface-container-low");
	const surfaceContainer = role("surface-container");
	const surfaceHigh = role("surface-container-high");
	const surfaceHighest = role("surface-container-highest");
	const onSurface = role("on-surface");
	const onSurfaceVariant = role("on-surface-variant");
	const primary = role("primary");
	const onPrimary = role("on-primary");
	const primaryContainer = role("primary-container");
	const onPrimaryContainer = role("on-primary-container");
	const secondaryContainer = role("secondary-container");
	const outline = role("outline");
	const outlineVariant = role("outline-variant");
	const error = role("error");
	const errorContainer = role("error-container");
	const onError = role("on-error");
	const inverseSurface = role("inverse-surface");
	const inverseOnSurface = role("inverse-on-surface");
	const variables: Record<string, string> = {
		"--text-primary": onSurface,
		"--text-secondary": onSurfaceVariant,
		"--text-secondary-alt": onSurfaceVariant,
		"--text-tertiary": onSurfaceVariant,
		"--text-muted": onSurfaceVariant,
		"--text-disabled": outline,
		"--badge-label": onSurface,
		"--dialog-title": onSurface,
		"--link": primary,
		"--link-hover": mixed("primary", 84, "on-surface"),
		"--link-visited": role("tertiary"),
		"--link-prose": primary,
		"--link-inline": primary,
		"--accent-primary": primary,
		"--accent-primary-hover": mixed("primary", 84, "on-surface"),
		"--ring-primary": primary,
		"--focus-outline": primary,
		"--focus-control": primary,
		"--focus-subtle": outline,
		"--header-primary": surface,
		"--header-hover": surfaceLow,
		"--header-button-hover": surfaceContainer,
		"--surface-active": surfaceHigh,
		"--surface-active-alt": surfaceHighest,
		"--surface-hover": surfaceContainer,
		"--surface-hover-alt": surfaceHigh,
		"--surface-pressed": surfaceHigh,
		"--surface-composer-hover": surfaceContainer,
		"--surface-primary": surface,
		"--surface-primary-alt": surfaceLow,
		"--surface-primary-contrast": surfaceContainer,
		"--surface-secondary": surfaceLow,
		"--surface-secondary-alt": surfaceHigh,
		"--surface-tertiary": surfaceContainer,
		"--surface-tertiary-alt": surface,
		"--surface-dialog": surfaceLow,
		"--surface-overlay": mixed("on-surface", 46, "surface"),
		"--surface-submit": primary,
		"--surface-submit-hover": mixed("primary", 84, "on-surface"),
		"--surface-destructive": error,
		"--surface-destructive-hover": mixed("error", 84, "on-surface"),
		"--surface-chat": surface,
		"--surface-code": surfaceLow,
		"--surface-code-body": surface,
		"--surface-code-inline": surfaceHigh,
		"--prose-bullet": outline,
		"--prose-quote-bar": outlineVariant,
		"--surface-qr": "255 255 255",
		"--surface-inverted": primary,
		"--surface-inverted-hover": mixed("primary", 84, "on-surface"),
		"--surface-inverted-pressed": mixed("primary", 76, "on-surface"),
		"--button-primary": primary,
		"--button-primary-hover": mixed("primary", 84, "on-surface"),
		"--text-inverted": onPrimary,
		"--border-light": outlineVariant,
		"--border-medium": outlineVariant,
		"--border-medium-alt": outline,
		"--border-heavy": outline,
		"--border-xheavy": outline,
		"--drawer-edge": outlineVariant,
		"--border-destructive": error,
		"--border-control": outlineVariant,
		"--border-field-focus": primary,
		"--field-fill": surfaceLow,
		"--field-text": onSurface,
		"--surface-tooltip": inverseSurface,
		"--text-tooltip": inverseOnSurface,
		"--alert-error-fill": errorContainer,
		"--alert-error-border": error,
		"--surface-canvas": surfaceLowest,
		"--surface-user-message": secondaryContainer,
		"--surface-card": surfaceLow,
		"--surface-card-hover": surfaceContainer,
		"--surface-nav-hover": surfaceContainer,
		"--surface-nav-selected": secondaryContainer,
		"--surface-tab-selected": surfaceHigh,
		"--surface-menu": surfaceLow,
		"--surface-popover": surfaceLow,
		"--border-menu": outlineVariant,
		"--surface-composer": surfaceLowest,
		"--surface-search": surfaceLow,
		"--surface-sidebar": surfaceLow,
		"--surface-disabled": surfaceContainer,
		"--border-disabled": outlineVariant,
		"--text-warning": role("tertiary"),
		"--text-destructive": error,
		"--status-success": role("tertiary"),
		"--status-success-subtle": role("tertiary-container"),
		"--status-success-border": role("tertiary"),
		"--status-info": primary,
		"--status-info-subtle": primaryContainer,
		"--status-info-border": primary,
		"--status-warning": role("tertiary"),
		"--status-warning-subtle": role("tertiary-container"),
		"--status-warning-border": role("tertiary"),
		"--status-error": error,
		"--status-error-subtle": errorContainer,
		"--status-error-border": error,
		"--status-neutral": onSurfaceVariant,
		"--status-neutral-subtle": surfaceContainer,
		"--status-neutral-border": outlineVariant,
		"--status-verified": primary,
		"--text-on-status": onError,
		"--avatar-fill": primaryContainer,
		"--avatar-text": onPrimaryContainer,
		"--avatar-placeholder": surfaceContainer,
		"--avatar-edge": outlineVariant,
		"--illustration-subtle": mixed("primary", 24, "surface"),
		"--illustration": primary,
		"--illustration-strong": mixed("primary", 78, "on-surface"),
		"--scrollbar-thumb": outline,
		"--page-canvas": surfaceLowest,
		"--select-fill": surfaceLowest,
		"--select-edge": outline,
		"--button-neutral-border": outlineVariant,
		"--button-neutral-text": onSurface,
		"--button-neutral-hover": surfaceContainer,
		"--toast-edge": outlineVariant,
		"--stroke-ink": outline,
		"--switch-unchecked": outline,
		"--switch-thumb": onPrimary,
		"--checkbox-fill": surface,
		"--table-header-text": onSurfaceVariant,
		"--table-header-fill": surfaceLow,
		"--presentation": surfaceLowest,
		"--shimmer-base": onSurface,
		"--shimmer-dip": onSurfaceVariant,
	};
	probe.remove();
	return {
		type: "inkbloom:librechat-theme",
		variables,
		fontFamily: bodyStyle.fontFamily,
		monoFontFamily:
			rootStyle.getPropertyValue("--m3e-font-mono-family").trim() ||
			bodyStyle.fontFamily,
		fontCss: collectFontCss(),
		dark: root.classList.contains("dark"),
		// The Studio's working language is Simplified Chinese regardless of the
		// public site language; the embedded assistant must match the desk.
		lang: "zh-Hans",
	};
}
