export type EditorAiAction =
	| "polish"
	| "grammar"
	| "rewrite"
	| "continue"
	| "summarize"
	| "translate"
	| "shorten"
	| "expand"
	| "simplify"
	| "emojify"
	| "comment"
	| "explain"
	| "outline"
	| "tone"
	| "syntax"
	| "custom";

export type EditorAiScope = "selection" | "document";
export type EditorAiApplyMode = "replace" | "insert";

export interface EditorAiLaunch {
	id: number;
	action?: EditorAiAction;
	scope?: EditorAiScope;
	language?: string;
	tone?: string;
}
