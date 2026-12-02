/**
 * Command definitions adapted from Plate's AI menu (MIT, udecode/plate).
 * The interaction model is preserved; commands and prompts are mapped to
 * Inkbloom Markdown and the editor's document-only safety boundary.
 */

import Key from "@i18n/i18nKey";
import type {
	EditorAiAction,
	EditorAiApplyMode,
	EditorAiScope,
} from "./editor-ai-types";
import { studioText as i18n } from "./studio-locale";

export type EditorAiCommandGroup = "edit" | "generate";

export interface EditorAiCommand {
	id: EditorAiAction;
	label: Key;
	group: EditorAiCommandGroup;
	contexts: readonly EditorAiScope[];
	applyMode: EditorAiApplyMode;
	icon: string;
	instruction: string;
}

export interface EditorAiToneOption {
	value: string;
	label: Key;
}

export interface EditorAiLanguageOption {
	value: string;
	label: string;
}

export const toneOptions: readonly EditorAiToneOption[] = [
	{ value: "professional", label: Key.asETbToneProfessional },
	{ value: "friendly", label: Key.asETbToneFriendly },
	{ value: "confident", label: Key.asETbToneConfident },
	{ value: "vivid", label: Key.asETbToneVivid },
	{ value: "academic", label: Key.asETbToneAcademic },
	{ value: "concise", label: Key.asETbToneConcise },
];

export const languageOptions: readonly EditorAiLanguageOption[] = [
	{ value: "en", label: "英语" },
	{ value: "zh-CN", label: "简体中文" },
	{ value: "zh-TW", label: "繁体中文" },
	{ value: "ja", label: "日语" },
	{ value: "ko", label: "韩语" },
	{ value: "es", label: "西班牙语" },
	{ value: "id", label: "印度尼西亚语" },
	{ value: "tr", label: "土耳其语" },
	{ value: "th", label: "泰语" },
	{ value: "vi", label: "越南语" },
];

const preserve =
	"Preserve facts, links, image paths, code, math, frontmatter and every Inkbloom Markdown directive. Never invent a syntax.";

export const editorAiCommands: readonly EditorAiCommand[] = [
	{
		id: "polish",
		label: Key.asETbAiPolish,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "edit",
		instruction: `Polish the selected passage for grammar, clarity, rhythm and natural expression. ${preserve}`,
	},
	{
		id: "grammar",
		label: Key.asETbAiGrammar,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "check",
		instruction: `Correct spelling, grammar and punctuation only. Do not change voice, meaning or structure. ${preserve}`,
	},
	{
		id: "rewrite",
		label: Key.asEARewrite,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "edit",
		instruction: `Rewrite the selected passage for clarity and a natural editorial voice. ${preserve}`,
	},
	{
		id: "simplify",
		label: Key.asEASimplify,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "text",
		instruction: `Simplify the language with clearer, more direct wording. Do not remove essential information. ${preserve}`,
	},
	{
		id: "shorten",
		label: Key.asEAShorten,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "text",
		instruction: `Make the selected passage more concise while keeping its key facts and useful examples. ${preserve}`,
	},
	{
		id: "expand",
		label: Key.asEAExpand,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "plus",
		instruction: `Expand the selected passage with clearer explanation and useful examples. Do not invent facts or sources. ${preserve}`,
	},
	{
		id: "tone",
		label: Key.asETbAiTone,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "text",
		instruction: `Rewrite the selected passage in the requested tone without changing its meaning. ${preserve}`,
	},
	{
		id: "translate",
		label: Key.asEATranslate,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "book",
		instruction: `Translate the selected passage into the requested target language. ${preserve}`,
	},
	{
		id: "emojify",
		label: Key.asEAEmojify,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "star",
		instruction:
			"Add a small number of contextually appropriate emojis. Do not remove, replace or rewrite existing text, and do not modify Markdown syntax or links.",
	},
	{
		id: "syntax",
		label: Key.asEAFixSyntax,
		group: "edit",
		contexts: ["selection", "document"],
		applyMode: "replace",
		icon: "code",
		instruction:
			"Fix malformed Inkbloom Markdown using the authoritative syntax supplied by the system. Preserve prose and author intent. Return corrected Markdown only.",
	},
	{
		id: "continue",
		label: Key.asEAContinue,
		group: "generate",
		contexts: ["document"],
		applyMode: "insert",
		icon: "arrowRight",
		instruction: `Continue naturally from the current writing context. Return only the new continuation, without repeating existing text. ${preserve}`,
	},
	{
		id: "summarize",
		label: Key.asEASummarize,
		group: "generate",
		contexts: ["selection", "document"],
		applyMode: "insert",
		icon: "list",
		instruction:
			"Summarize the supplied context concisely. Preserve its important facts and qualifications. Return Markdown only.",
	},
	{
		id: "outline",
		label: Key.asEAOutline,
		group: "generate",
		contexts: ["selection", "document"],
		applyMode: "insert",
		icon: "list",
		instruction:
			"Create a useful Markdown outline for the supplied context. Use H2 and H3 headings, never H1. Return the outline only.",
	},
	{
		id: "explain",
		label: Key.asEAExplain,
		group: "generate",
		contexts: ["selection"],
		applyMode: "insert",
		icon: "info",
		instruction:
			"Explain the selected passage clearly for the reader. Do not rewrite the original text. Return a Markdown explanation only.",
	},
	{
		id: "comment",
		label: Key.asEAReview,
		group: "generate",
		contexts: ["selection"],
		applyMode: "insert",
		icon: "info",
		instruction:
			"Review the selected passage as a careful editor. Give concise, actionable feedback about clarity, structure, factual qualifications and language. Return Markdown only.",
	},
];

export function commandsForScope(scope: EditorAiScope): EditorAiCommand[] {
	return editorAiCommands.filter((command) => command.contexts.includes(scope));
}

export function buildCommandInstruction({
	command,
	scope,
	applyMode,
	tone,
	language,
	customInstruction,
}: {
	command: EditorAiCommand | null;
	scope: EditorAiScope;
	applyMode: EditorAiApplyMode;
	tone: string;
	language: string;
	customInstruction: string;
}): string {
	const mode =
		applyMode === "insert"
			? "Return only the new Markdown to insert. Do not wrap it in a code fence and do not add commentary."
			: scope === "selection"
				? "Return only the replacement Markdown for the selection. Do not wrap it in a code fence and do not add commentary."
				: "Return the complete revised document. Include exactly one opening H1 title followed by the article body. Do not wrap it in a code fence.";
	const toneLabel = i18n(
		toneOptions.find((option) => option.value === tone)?.label ??
			Key.asETbToneProfessional,
	);
	const languageLabel =
		languageOptions.find((option) => option.value === language)?.label ??
		language;
	return [
		command?.instruction ??
			(customInstruction.trim() ||
				"Improve the supplied passage while preserving the author's intent."),
		command && customInstruction.trim()
			? `Additional author instruction: ${customInstruction.trim()}`
			: "",
		command?.id === "tone" ? `Requested tone: ${toneLabel}.` : "",
		command?.id === "translate"
			? `Target language: ${languageLabel} (${language}).`
			: "",
		`Context scope: ${scope}.`,
		mode,
		preserve,
	]
		.filter(Boolean)
		.join("\n\n");
}
