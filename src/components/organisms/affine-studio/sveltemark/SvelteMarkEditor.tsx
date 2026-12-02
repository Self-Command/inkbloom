import type { EditorView } from "@codemirror/view";
import {
	forwardRef,
	type ReactElement,
	useEffect,
	useImperativeHandle,
	useRef,
} from "react";
import { mount, unmount, type Component } from "svelte";
import Editor from "./Editor.svelte";
import "./sveltemark.css";

export interface SvelteMarkEditorHandle {
	getView: () => EditorView | null;
	focus: () => void;
	requestMeasure: () => void;
	setValue: (value: string) => void;
}

interface EditorComponent {
	getView: () => EditorView | null;
	focus: () => void;
	setValue: (value: string) => void;
	setExtensions: (extensions: import("@codemirror/state").Extension[]) => void;
	setWordWrap: (enabled: boolean) => void;
}

export interface SvelteMarkEditorProps {
	value: string;
	label: string;
	placeholder: string;
	wordWrap?: boolean;
	extensions: import("@codemirror/state").Extension[];
	onChange: (value: string) => void;
	onReady: (view: EditorView) => void;
}

const SvelteMarkEditor = forwardRef<SvelteMarkEditorHandle, SvelteMarkEditorProps>(
	function SvelteMarkEditor(
		{
			value,
			label,
			placeholder,
			wordWrap = true,
			extensions,
			onChange,
			onReady,
		},
		ref,
	): ReactElement {
		const target = useRef<HTMLDivElement>(null);
		const instance = useRef<EditorComponent | null>(null);
		const view = useRef<EditorView | null>(null);
		const callbacks = useRef({ onChange, onReady });
		callbacks.current = { onChange, onReady };
		const initial = useRef({ value, label, placeholder, wordWrap, extensions });

		useImperativeHandle(
			ref,
			() => ({
				getView: () => view.current,
				focus: () => instance.current?.focus(),
				requestMeasure: () => view.current?.requestMeasure(),
				setValue: (next: string) => instance.current?.setValue(next),
			}),
			[],
		);

		useEffect(() => {
			if (!target.current) return;
			const component = mount(Editor as Component<Record<string, unknown>>, {
				target: target.current,
				props: {
					value: initial.current.value,
					label: initial.current.label,
					placeholder: initial.current.placeholder,
					wordWrap: initial.current.wordWrap,
					extensions: initial.current.extensions,
					onchange: (next: string) => callbacks.current.onChange(next),
					onready: (next: EditorView) => {
						view.current = next;
						requestAnimationFrame(() => {
							if (view.current === next) callbacks.current.onReady(next);
						});
					},
				},
			}) as unknown as EditorComponent;
			instance.current = component;
			return () => {
				instance.current = null;
				view.current = null;
				void unmount(component);
			};
		}, []);

		useEffect(() => {
			instance.current?.setWordWrap(wordWrap);
		}, [wordWrap]);

		return (
			<div
				className="as-sveltemark-editor"
				ref={target}
				data-sveltemark-editor=""
			/>
		);
	},
);

export default SvelteMarkEditor;
