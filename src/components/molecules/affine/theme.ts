/** AFFiNE token adapter: geometry comes from the donor, color and fonts from Inkbloom. */
const legacy: Record<string, string> = {
	fontXs: "12px",
	fontSm: "14px",
	fontBase: "15px",
	backgroundPrimaryColor: "var(--surface)",
	backgroundSecondaryColor: "var(--surface-container-low)",
	textPrimaryColor: "var(--on-surface)",
	textSecondaryColor: "var(--on-surface-variant)",
	borderColor: "var(--outline-variant)",
	primaryColor: "var(--primary)",
	backgroundErrorColor: "var(--error-container)",
	errorColor: "var(--error)",
	"--affine-popover-shadow": "var(--m3e-elevation-2)",
};
export function cssVar(name: string): string {
	return (
		legacy[name] ??
		`var(--affine-${name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)})`
	);
}
const semantic: Record<string, string> = {
	"text/primary": "var(--on-surface)",
	"text/secondary": "var(--on-surface-variant)",
	"text/disable": "var(--outline)",
	"text/placeholder": "var(--on-surface-variant)",
	"icon/primary": "var(--on-surface-variant)",
	"layer/background/primary": "var(--surface)",
	"layer/background/secondary": "var(--surface-container-low)",
	"layer/background/overlayPanel": "var(--surface-container)",
	"layer/background/hoverOverlay":
		"color-mix(in oklab, var(--on-surface) 7%, transparent)",
	"layer/background/modal":
		"color-mix(in oklab, var(--on-surface) 25%, transparent)",
	"layer/insideBorder/blackBorder": "var(--outline-variant)",
	"layer/insideBorder/border": "var(--outline-variant)",
	"layer/insideBorder/primaryBorder": "var(--primary)",
	"layer/white": "var(--surface)",
	"button/primary": "var(--primary)",
	"button/secondary": "var(--surface)",
	"button/pureWhiteText": "var(--on-primary)",
	"button/error": "var(--error)",
	"button/success": "var(--primary)",
	"button/iconButtonSolid": "var(--surface-container)",
	"input/background": "var(--surface)",
	"input/border/error": "var(--error)",
	"input/border/active": "var(--primary)",
};
interface CssVarV2 {
	(name: string): string;
	layer: {
		background: {
			primary: string;
			secondary: string;
			hoverOverlay: string;
		};
		insideBorder: { blackBorder: string };
	};
	text: { disable: string };
}

export const cssVarV2: CssVarV2 = Object.assign(
	(name: string) => semantic[name] ?? "var(--on-surface)",
	{
		layer: {
			background: {
				primary: semantic["layer/background/primary"],
				secondary: semantic["layer/background/secondary"],
				hoverOverlay: semantic["layer/background/hoverOverlay"],
			},
			insideBorder: { blackBorder: semantic["layer/insideBorder/blackBorder"] },
		},
		text: { disable: semantic["text/disable"] },
	},
);
