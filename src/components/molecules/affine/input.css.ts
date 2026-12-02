/** Adapted from AFFiNE 92fa9106, packages/frontend/component/src/ui/input/style.css.ts; MIT. See LICENSE.affine.
 * Changes: removed application build flags/services; mapped theme to Inkbloom. */

import { style } from "@vanilla-extract/css";
import { cssVar, cssVarV2 } from "./theme";
export const inputWrapper: string = style({
	width: "100%",
	height: 28,
	lineHeight: "22px",
	gap: "10px",
	color: cssVarV2("text/primary"),
	border: "1px solid",
	backgroundColor: cssVarV2("input/background"),
	borderRadius: 8,
	display: "flex",
	justifyContent: "center",
	alignItems: "center",
	fontSize: cssVar("fontBase"),
	boxSizing: "border-box",
	overflow: "hidden",
	selectors: {
		"&.no-border": {
			border: "unset",
		},
		// size
		"&.large": {
			height: 32,
		},
		"&.extra-large": {
			height: 40,
			fontWeight: 600,
		},
		// color
		"&.disabled": {
			background: cssVarV2("layer/background/hoverOverlay"),
		},
		"&.error": {
			borderColor: cssVarV2("input/border/error"),
		},
		"&.success": {
			borderColor: cssVarV2("input/border/active"),
		},
		"&.warning": {
			borderColor: cssVarV2("input/border/error"),
		},
		"&.default": {
			borderColor: cssVarV2.layer.insideBorder.blackBorder,
		},
		"&.default:is(:focus-within, :focus, :focus-visible)": {
			borderColor: cssVarV2("button/primary"),
			outline: "none",
			boxShadow:
				"0 0 0 2px color-mix(in oklab, var(--primary) 22%, transparent)",
		},
	},
});

export const mobileInputWrapper: string = style([
	inputWrapper,
	{
		height: 30,
		borderRadius: 4,
	},
]);

export const input: string = style({
	height: "100%",
	width: "0",
	flex: 1,
	boxSizing: "border-box",
	padding: "0 12px",
	// prevent default style
	WebkitAppearance: "none",
	WebkitTapHighlightColor: "transparent",
	outline: "none",
	border: "none",
	background: "transparent",
	selectors: {
		"&::placeholder": {
			color: cssVarV2("text/placeholder"),
		},
		"&:disabled": {
			color: cssVarV2("text/disable"),
		},
		"&:-webkit-autofill": {
			WebkitBoxShadow: `0 0 0 1000px ${cssVarV2("layer/white")} inset`,
		},
	},
});
