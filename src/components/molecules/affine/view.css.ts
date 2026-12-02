/** Adapted from AFFiNE 92fa9106, packages/frontend/core/src/modules/workbench/view/route-container.css.ts; MIT. See LICENSE.affine.
 * Changes: removed application build flags/services; mapped theme to Inkbloom. */

import { style } from "@vanilla-extract/css";
import { cssVar } from "./theme";

export const root: string = style({
	display: "flex",
	height: "100%",
	overflow: "clip",
	width: "100%",
	position: "relative",
	flexDirection: "column",
	minWidth: 0,
	background: cssVar("backgroundPrimaryColor"),
});

export const header: string = style({
	display: "flex",
	height: "52px",
	width: "100%",
	alignItems: "center",
	flexShrink: 0,
	background: cssVar("backgroundPrimaryColor"),
	padding: "0 16px",
	contain: "strict",
	"@media": {
		print: {
			display: "none",
		},
	},
	selectors: {
		"&[data-show-switch=true]": {
			paddingLeft: 8,
		},
	},
});

export const viewBodyContainer: string = style({
	display: "flex",
	flex: 1,
	overflow: "hidden",
	contain: "strict",
});

export const leftSidebarButton: string = style({
	margin: "0 16px 0 0",
});

export const rightSidebarButton: string = style({
	transition: "all 0.2s ease-in-out",
	selectors: {
		"&[data-show=true]": {
			opacity: 1,
			width: 32,
			maxWidth: 32,
			marginLeft: 16,
		},
		"&[data-show=false]": {
			opacity: 0,
			maxWidth: 0,
			marginLeft: 0,
			// prevent click event from being triggered
			pointerEvents: "none",
		},
	},
});

export const viewHeaderContainer: string = style({
	display: "flex",
	height: "100%",
	width: 0,
	flexGrow: 1,
	minWidth: 12,
});
