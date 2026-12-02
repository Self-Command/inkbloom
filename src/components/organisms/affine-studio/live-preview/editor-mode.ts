import {
	imageBlocks,
	inlinePreview,
	readOnlyExtension,
	tables,
} from "@atomic-editor/editor";
import { Compartment, type Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import "@atomic-editor/editor/styles.css";
import {
	type LivePreviewContext,
	shiRoneBlockPreview,
} from "./shi-rone-block-preview";
import "./live-preview.css";

export type EditorDisplayMode = "live" | "source" | "reading";

export const editorDisplayModeCompartment: Compartment = new Compartment();

function liveExtensions(context: LivePreviewContext): Extension[] {
	return [
		inlinePreview({
			onLinkClick: (href) => {
				window.open(href, "_blank", "noopener,noreferrer");
			},
		}),
		imageBlocks(),
		tables({
			onLinkClick: (href) => {
				window.open(href, "_blank", "noopener,noreferrer");
			},
		}),
		shiRoneBlockPreview(context),
	];
}

export function editorDisplayModeExtension(
	mode: EditorDisplayMode,
	context: LivePreviewContext,
): Extension {
	const extension =
		mode === "source"
			? []
			: mode === "reading"
				? [...liveExtensions(context), readOnlyExtension(true)]
				: liveExtensions(context);
	return editorDisplayModeCompartment.of(extension);
}

export function configureEditorDisplayMode(
	view: EditorView,
	mode: EditorDisplayMode,
	context: LivePreviewContext,
): void {
	view.dispatch({
		effects: editorDisplayModeCompartment.reconfigure(
			mode === "source"
				? []
				: mode === "reading"
					? [...liveExtensions(context), readOnlyExtension(true)]
					: liveExtensions(context),
		),
	});
	view.dom.dataset.editorMode = mode;
	view.dom.classList.toggle("atomic-cm-editor", mode !== "source");
}

export type { LivePreviewContext } from "./shi-rone-block-preview";
