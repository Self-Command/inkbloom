/** Adapted from AFFiNE 92fa9106, packages/frontend/core/src/modules/app-sidebar/views/menu-item/index.css.ts; MIT. See LICENSE.affine.
 * Changes: removed application build flags/services; mapped theme to Inkbloom. */

import { style } from "@vanilla-extract/css";
import { cssVar, cssVarV2 } from "./theme";
export const linkItemRoot: string = style({
	color: "inherit",
});
export const root: string = style({
	display: "inline-flex",
	alignItems: "center",
	borderRadius: "4px",
	textAlign: "left",
	color: "inherit",
	width: "100%",
	minHeight: "30px",
	userSelect: "none",
	cursor: "pointer",
	padding: "0 2px 0 0",
	fontSize: cssVar("fontSm"),
	marginTop: "4px",
	position: "relative",
	selectors: {
		"&:hover": {
			background: cssVarV2.layer.background.hoverOverlay,
		},
		'&[data-active="true"]': {
			background: cssVarV2.layer.background.hoverOverlay,
		},
		'&[data-disabled="true"]': {
			cursor: "default",
			color: cssVarV2.text.disable,
			pointerEvents: "none",
		},
		// this is not visible in dark mode
		// '&[data-active="true"]:hover': {
		//   background:
		//     // make this a variable?
		//     'linear-gradient(0deg, rgba(0, 0, 0, 0.04), rgba(0, 0, 0, 0.04)), rgba(0, 0, 0, 0.04)',
		// },
		'&[data-collapsible="true"]': {
			paddingLeft: "4px",
			paddingRight: "4px",
		},
		'&[data-collapsible="false"]:is([data-active="true"], :hover)': {
			width: "calc(100% + 8px + 8px)",
			transform: "translateX(-8px)",
			paddingLeft: "8px",
			paddingRight: "10px",
		},
		[`${linkItemRoot}:first-of-type &`]: {
			marginTop: "0px",
		},
	},
});
export const content: string = style({
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
	flex: 1,
});
export const postfix: string = style({
	right: "4px",
	position: "absolute",
	opacity: 0,
	pointerEvents: "none",
	selectors: {
		[`${root}:hover &, &[data-postfix-display="always"]`]: {
			justifySelf: "flex-end",
			position: "initial",
			opacity: 1,
			pointerEvents: "all",
		},
	},
});
export const icon: string = style({
	color: cssVarV2("icon/primary"),
	fontSize: "20px",
});
export const collapsedIconContainer: string = style({
	width: "16px",
	height: "16px",
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	borderRadius: "2px",
	transition: "transform 0.2s",
	color: "inherit",
	selectors: {
		'&[data-collapsed="true"]': {
			transform: "rotate(-90deg)",
		},
		'&[data-disabled="true"]': {
			opacity: 0.3,
			pointerEvents: "none",
		},
		"&:hover": {
			background: cssVarV2.layer.background.hoverOverlay,
		},
	},
});
export const iconsContainer: string = style({
	display: "flex",
	alignItems: "center",
	justifyContent: "flex-start",
	width: "32px",
	flexShrink: 0,
	selectors: {
		'&[data-collapsible="true"]': {
			width: "44px",
		},
	},
});
export const collapsedIcon: string = style({
	transition: "transform 0.2s ease-in-out",
	selectors: {
		'&[data-collapsed="true"]': {
			transform: "rotate(-90deg)",
		},
	},
});
export const spacer: string = style({
	flex: 1,
});
