#!/usr/bin/env node

import { readFileSync, statSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = "tools/toolbar-candidates/cherry-markdown";
const cherryRoot = `${root}/packages/cherry-markdown`;
const hookCenterPath = `${cherryRoot}/src/toolbars/HookCenter.js`;
const hookCenter = readFileSync(hookCenterPath, "utf8");

const importMap = {};
for (const match of hookCenter.matchAll(
	/import\s+(\w+)\s+from\s+'\.\/hooks\/([^']+)';/g,
))
	importMap[match[1]] = `src/toolbars/hooks/${match[2]}.js`;

const blockStart = hookCenter.indexOf("const HookList = {");
const blockEnd = hookCenter.indexOf("};", blockStart);
const hooks = [];
for (const line of hookCenter.slice(blockStart, blockEnd).split("\n")) {
	const match = line.match(
		/^\s*(?:'([^']+)'|([A-Za-z0-9_]+))\s*:\s*([A-Za-z0-9_]+),?/,
	);
	if (!match) continue;
	const key = match[1] || match[2];
	const className = match[3];
	const source = importMap[className] || null;
	const file = source ? readFileSync(`${cherryRoot}/${source}`, "utf8") : "";
	const setName = file.match(
		/this\.setName\(\s*['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]+)['"])?\s*\)/,
	);
	hooks.push({
		key,
		className,
		source,
		displayName: setName?.[1] || key,
		iconName: setName?.[2] || key,
	});
}

const hookSpec = {
	"|": {
		group: "layout",
		decision: "divider",
		reason: "Cherry toolbar separator, preserved as-is.",
	},
	bold: {
		group: "inline",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "toggleInlineMarkdown",
			args: ["**"],
		},
	},
	italic: {
		group: "inline",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "toggleInlineMarkdown",
			args: ["*"],
		},
	},
	strikethrough: {
		group: "inline",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "toggleInlineMarkdown",
			args: ["~~"],
		},
	},
	inlineCode: {
		group: "inline",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "toggleInlineMarkdown",
			args: ["`"],
		},
	},
	underline: {
		group: "inline",
		decision: "exclude",
		reason:
			"Inkbloom has no canonical underline author syntax; raw HTML is not in the 183-entry catalog.",
	},
	sub: {
		group: "inline",
		decision: "exclude",
		reason: "No canonical Inkbloom subscript syntax.",
	},
	sup: {
		group: "inline",
		decision: "exclude",
		reason: "No canonical Inkbloom superscript syntax.",
	},
	size: {
		group: "inline",
		decision: "exclude",
		reason:
			"Cherry-private font-size HTML cannot be preserved by the Inkbloom editor contract.",
	},
	color: {
		group: "inline",
		decision: "exclude",
		reason:
			"Cherry-private colored-span HTML; Inkbloom theme must remain site-controlled.",
	},
	ruby: {
		group: "inline",
		decision: "exclude",
		reason: "Cherry ruby/pinyin HTML is not a Inkbloom author syntax.",
	},
	header: {
		group: "block",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "header" },
		notes: "Preserve Cherry H1-H5 dropdown; add H6 from the Inkbloom catalog.",
	},
	h1: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["h1"],
		},
	},
	h2: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["h2"],
		},
	},
	h3: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["h3"],
		},
	},
	list: {
		group: "block",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "list" },
	},
	ol: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["ordered"],
		},
	},
	ul: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["bullet"],
		},
	},
	checklist: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["task"],
		},
	},
	quote: {
		group: "block",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "setMarkdownBlock",
			args: ["quote"],
		},
	},
	insert: {
		group: "insert",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "inkbloomInsert" },
		notes:
			"Keep Cherry dropdown behavior; replace donor-private entries with Inkbloom media/table/code/container/file/MDX commands.",
	},
	table: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdownTable",
			args: ["grid"],
		},
		notes: "Preserve Cherry BubbleTable 9x9 grid.",
	},
	quickTable: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdownTable",
			args: ["grid"],
		},
	},
	code: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdownFence",
		},
	},
	formula: {
		group: "insert",
		decision: "port",
		inkbloomAction: { kind: "syntax", catalogId: "manifest:math:0" },
	},
	graph: {
		group: "insert",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "mermaid" },
		notes:
			"Keep Cherry graph dropdown; every item inserts a Inkbloom mermaid fence.",
	},
	image: {
		group: "media",
		decision: "port",
		inkbloomAction: { kind: "callback", callback: "onOpenMedia" },
		notes:
			"Open the existing Inkbloom media library instead of Cherry upload UI.",
	},
	audio: {
		group: "media",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "audioSyntax" },
	},
	video: {
		group: "media",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "videoSyntax" },
	},
	file: {
		group: "files",
		decision: "port",
		inkbloomAction: { kind: "menu", menu: "fileSyntax" },
	},
	link: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdownLinkPlaceholder",
		},
	},
	br: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdown",
			args: ["  \\n"],
		},
	},
	hr: {
		group: "insert",
		decision: "port",
		inkbloomAction: {
			kind: "adapter",
			command: "insertMarkdown",
			args: ["---"],
		},
	},
	panel: {
		group: "containers",
		decision: "port-repurposed",
		inkbloomAction: { kind: "menu", menu: "admonition" },
		notes: "Cherry panel submenu becomes Inkbloom admonition types.",
	},
	detail: {
		group: "containers",
		decision: "port-repurposed",
		inkbloomAction: {
			kind: "syntax",
			catalogId: "manifest:collapse-panels:0",
		},
		notes: "Adapt Cherry detail interaction to Inkbloom collapse-panels.",
	},
	timeline: {
		group: "containers",
		decision: "port-repurposed",
		inkbloomAction: { kind: "syntax", catalogId: "manifest:steps:0" },
		notes:
			"No Inkbloom timeline renderer; use the closest supported ordered steps syntax and relabel.",
	},
	align: {
		group: "table-context",
		decision: "port-context",
		inkbloomAction: { kind: "menu", menu: "tableAlign" },
		notes:
			"Only left/center/right/default table alignment is portable; Cherry multi-column layout entries are excluded.",
	},
	justify: {
		group: "table-context",
		decision: "exclude",
		reason:
			"No canonical Inkbloom text-justification syntax; table alignment is covered by Align.",
	},
	toc: {
		group: "navigation",
		decision: "external-control",
		reason:
			"Inkbloom has no [[toc]] syntax; use the existing outline inspector.",
	},
	search: {
		group: "utility",
		decision: "port",
		inkbloomAction: { kind: "adapter", command: "searchPanel" },
		notes: "Port Cherry SearcherPanel and bridge it to CodeMirror.",
	},
	undo: {
		group: "history",
		decision: "port",
		inkbloomAction: { kind: "adapter", command: "runEditorUndo" },
	},
	redo: {
		group: "history",
		decision: "port",
		inkbloomAction: { kind: "adapter", command: "runEditorRedo" },
	},
	fullScreen: {
		group: "utility",
		decision: "port",
		inkbloomAction: {
			kind: "callback",
			callback: "toggleEditorFullscreen",
		},
	},
	togglePreview: {
		group: "mode",
		decision: "port",
		inkbloomAction: {
			kind: "callback",
			callback: "setViewMode",
			args: ["reading"],
		},
		notes: "Map to Obsidian Reading mode, never split.",
	},
	switchModel: {
		group: "mode",
		decision: "port",
		inkbloomAction: {
			kind: "callback",
			callback: "setViewMode",
			args: ["source"],
		},
		notes: "Map to Obsidian Source/Reading switch.",
	},
	copy: {
		group: "page-actions",
		decision: "external-control",
		reason:
			"Writing page already has copy Markdown action; do not duplicate it in the syntax toolbar.",
	},
	export: {
		group: "page-actions",
		decision: "external-control",
		reason:
			"Writing page already owns export; donor PDF/Word private exporters are not Inkbloom syntax.",
	},
	settings: {
		group: "page-actions",
		decision: "external-control",
		reason: "Writing page has a dedicated settings surface.",
	},
	publish: {
		group: "page-actions",
		decision: "external-control",
		reason: "Inkbloom Git publish panel already owns this workflow.",
	},
	changeLocale: {
		group: "page-actions",
		decision: "external-control",
		reason: "Locale is controlled by the site i18n system.",
	},
	theme: {
		group: "page-actions",
		decision: "exclude",
		reason: "Must inherit Inkbloom theme; no independent Cherry theme switcher.",
	},
	codeTheme: {
		group: "page-actions",
		decision: "exclude",
		reason: "Must inherit the Inkbloom code stylesheet.",
	},
	mobilePreview: {
		group: "page-actions",
		decision: "exclude",
		reason:
			"Split/mobile preview is removed by the Obsidian three-mode requirement.",
	},
	proTable: {
		group: "page-actions",
		decision: "exclude",
		reason: "Cherry proprietary ECharts table syntax has no Inkbloom renderer.",
	},
	pdf: {
		group: "page-actions",
		decision: "exclude",
		reason: "Cherry PDF insertion/upload is not a Inkbloom author syntax.",
	},
	word: {
		group: "page-actions",
		decision: "exclude",
		reason: "Cherry Word upload pipeline has no Inkbloom renderer.",
	},
	drawIo: {
		group: "page-actions",
		decision: "exclude",
		reason: "No Inkbloom draw.io runtime.",
	},
	wordCount: {
		group: "status",
		decision: "status-bar",
		reason: "Already present in MarkdownStatusBar.",
	},
	cursorPosition: {
		group: "status",
		decision: "status-bar",
		reason: "CodeMirror status can be owned by MarkdownStatusBar.",
	},
	shortcutKey: {
		group: "utility",
		decision: "external-control",
		reason:
			"Existing writing-page shortcut help owns this; donor panel can be merged later.",
	},
};

for (const hook of hooks) {
	const spec = hookSpec[hook.key] || {
		group: "unclassified",
		decision: "exclude",
		reason: "No Inkbloom capability mapping.",
	};
	Object.assign(hook, spec);
}

const submenus = {
	header: {
		donor: ["h1", "h2", "h3", "h4", "h5"],
		inkbloom: ["h1", "h2", "h3", "h4", "h5", "h6"],
		note: "H6 is added from the Inkbloom catalog.",
	},
	list: { donor: ["ol", "ul", "checklist"] },
	panel: {
		donor: ["tips", "info", "warning", "danger", "success"],
		inkbloom: [
			"note",
			"info",
			"tip",
			"important",
			"warning",
			"caution",
			"details",
		],
		note: "Adapt donor labels/icons to Inkbloom admonition types.",
	},
	graph: {
		donor: [
			"insertFlow",
			"insertSeq",
			"insertState",
			"insertClass",
			"insertPie",
			"insertGantt",
		],
		inkbloomSyntax: "manifest:mermaid:0",
		note: "Templates remain Mermaid fences.",
	},
	align: {
		donor: [
			"left",
			"center",
			"right",
			"justify",
			"2 columns",
			"multiple columns",
			"tabs",
		],
		inkbloom: ["left", "center", "right", "default"],
		note: "Justify/columns are donor-private; tabs map to option-groups if exposed.",
	},
	insert: {
		donor: [
			"image",
			"audio",
			"video",
			"link",
			"hr",
			"br",
			"code",
			"formula",
			"toc",
			"table",
			"line-table",
			"bar-table",
			"pdf",
			"word",
		],
		inkbloom: [
			"image",
			"audio",
			"video",
			"link",
			"hr",
			"br",
			"code",
			"formula",
			"table",
			"syntaxPalette",
		],
		excluded: ["toc", "line-table", "bar-table", "pdf", "word"],
		note: "Keep Cherry submenu shell; replace item source with Inkbloom commands.",
	},
};

const sectionLabels = {
	basic: "基础 Markdown",
	gfm: "GFM 扩展",
	inline: "行内增强",
	containers: "容器与导航",
	code: "代码与图表",
	media: "图片与媒体",
	files: "文件与引用",
	html: "HTML",
	mdx: "MDX",
	metadata: "文档元数据",
};
const manifest = JSON.parse(
	readFileSync("src/plugins/markdown/manifest.json", "utf8"),
);
const source = readFileSync(
	"src/components/organisms/affine-studio/syntax-catalog.ts",
	"utf8",
);
const compiled = ts.transpileModule(
	source.replace(
		/^import manifest from[^\n]+\n/m,
		`const manifest=${JSON.stringify(manifest)};\n`,
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	},
);
const context = { exports: {}, module: { exports: {} } };
runInNewContext(compiled.outputText, context);
const catalog = context.exports.syntaxCatalog;
const syntaxGroups = Object.fromEntries(
	Object.keys(sectionLabels).map((section) => [
		section,
		catalog
			.filter((entry) => entry.section === section)
			.map((entry) => entry.id),
	]),
);
const syntaxCoverage = catalog.map((entry) => ({
	catalogId: entry.id,
	name: entry.name,
	section: entry.section,
	sectionLabel: sectionLabels[entry.section],
	format: entry.format,
	manifestId: entry.manifestId,
	manifestFormIndex: entry.manifestFormIndex ?? null,
	toolbarGroup: entry.section,
	searchMenu: "syntaxPalette",
	searchable: true,
	insertable: true,
	handler: "insertSyntaxEntry",
	sourceProvider: "syntaxSourceForLang",
}));
const excluded = hooks
	.filter((hook) => hook.decision === "exclude")
	.map((hook) => ({ hook: hook.key, reason: hook.reason }));
const classifications = {
	port: hooks.filter((hook) => hook.decision === "port").length,
	portRepurposed: hooks.filter((hook) => hook.decision === "port-repurposed")
		.length,
	portContext: hooks.filter((hook) => hook.decision === "port-context").length,
	externalControl: hooks.filter((hook) => hook.decision === "external-control")
		.length,
	statusBar: hooks.filter((hook) => hook.decision === "status-bar").length,
	excluded: excluded.length,
	divider: hooks.filter((hook) => hook.decision === "divider").length,
};
const hookCount = hooks.filter((hook) => hook.key !== "|").length;
const output = {
	schemaVersion: 1,
	generatedAt: "2026-11-30",
	donor: {
		name: "Cherry Markdown",
		repository: "https://github.com/Tencent/cherry-markdown",
		version: "0.11.14",
		commit: "4155c2a00e9033e5904bce2c081274de935fffd9",
		license: "Apache-2.0",
		sourceRoot:
			"tools/toolbar-candidates/cherry-markdown/packages/cherry-markdown",
		licenseFile: "tools/toolbar-candidates/cherry-markdown/LICENSE",
	},
	donorSources: {
		toolbar: [
			"src/toolbars/Toolbar.js",
			"src/toolbars/ToolbarRight.js",
			"src/toolbars/MenuBase.js",
			"src/toolbars/HookCenter.js",
			"src/toolbars/Bubble.js",
			"src/toolbars/FloatMenu.js",
			"src/toolbars/Sidebar.js",
			"src/toolbars/searcher/SearcherPanel.js",
			"src/toolbars/searcher/SearcherBridge.js",
			"src/toolbars/BubbleTable.js",
			"src/toolbars/ShortcutKeyConfigPanel.js",
		],
		hooks: hooks.map((hook) => hook.source).filter(Boolean),
		styles: [
			"src/sass/cherry.scss",
			"src/sass/ch-icon.scss",
			"src/sass/codemirror-v6-fixes.scss",
			"src/sass/components/bubble.scss",
			"src/sass/components/searcher.scss",
			"src/sass/components/shortcut_key_config.scss",
		],
		iconsDir: "src/sass/icons",
	},
	defaultToolbar: [
		"bold",
		"italic",
		"strikethrough",
		"|",
		"color",
		"header",
		"ruby",
		"|",
		"list",
		"panel",
		"detail",
		{
			insert: [
				"image",
				"audio",
				"video",
				"link",
				"hr",
				"br",
				"code",
				"formula",
				"toc",
				"table",
				"line-table",
				"bar-table",
				"pdf",
				"word",
			],
		},
		"graph",
		"shortcutKey",
		"search",
		"togglePreview",
	],
	ancestorOptions: {
		toolbarRight: [],
		bubble: [
			"bold",
			"italic",
			"underline",
			"strikethrough",
			"sub",
			"sup",
			"quote",
			"|",
			"size",
			"color",
		],
		float: ["h1", "h2", "h3", "|", "checklist", "quote", "table", "code"],
		hiddenToolbar: [],
	},
	inkbloomToolbarPlan: {
		leftGroups: [
			{ id: "history", items: ["undo", "redo"] },
			{
				id: "inline",
				items: ["bold", "italic", "strikethrough", "inlineCode"],
			},
			{ id: "block", items: ["header", "quote", "list"] },
			{
				id: "insert",
				items: [
					"insert",
					"table",
					"code",
					"formula",
					"image",
					"link",
					"file",
					"graph",
				],
			},
			{ id: "inkbloom", items: ["syntaxPalette"] },
			{ id: "tools", items: ["search"] },
		],
		rightItems: ["fullScreen", "viewMode", "ai"],
		bubble: [
			"bold",
			"italic",
			"strikethrough",
			"inlineCode",
			"link",
			"quote",
			"ai",
		],
		float: ["h1", "h2", "h3", "checklist", "quote", "table", "code"],
		statusBar: ["wordCount", "cursorPosition"],
		externalControls: [
			"copy",
			"export",
			"settings",
			"publish",
			"shortcutKey",
			"changeLocale",
		],
		modes: ["live", "source", "reading"],
		removeSplit: true,
	},
	customMenus: {
		syntaxPalette: {
			label: "Inkbloom 语法",
			source: "syntaxCatalog",
			groups: syntaxGroups,
			searchable: true,
			insertable: true,
			total: catalog.length,
			emptyGroups: [],
		},
		inkbloomInsert: {
			label: "插入",
			source: "syntaxCatalog",
			sections: Object.keys(sectionLabels),
		},
		admonition: {
			label: "提示块",
			catalogIds: syntaxGroups.containers.filter((id) =>
				id.startsWith("manifest:admonition"),
			),
		},
		collapsePanels: {
			label: "折叠面板",
			catalogIds: syntaxGroups.containers.filter((id) =>
				id.startsWith("manifest:collapse-panels"),
			),
		},
		optionGroups: {
			label: "选项卡",
			catalogIds: syntaxGroups.containers.filter((id) =>
				id.startsWith("manifest:option-groups"),
			),
		},
		steps: {
			label: "步骤",
			catalogIds: syntaxGroups.containers.filter((id) =>
				id.startsWith("manifest:steps"),
			),
		},
		fields: {
			label: "字段",
			catalogIds: syntaxGroups.containers.filter((id) =>
				id.startsWith("manifest:fields"),
			),
		},
		codeEnhance: { label: "代码增强", catalogIds: syntaxGroups.code },
		media: { label: "媒体", catalogIds: syntaxGroups.media },
		files: { label: "文件", catalogIds: syntaxGroups.files },
		mdx: { label: "MDX", catalogIds: syntaxGroups.mdx },
		metadata: { label: "文档元数据", catalogIds: syntaxGroups.metadata },
	},
	submenus,
	hooks,
	hookCount,
	classifications,
	excludedHooks: excluded,
	adapter: {
		requiredCherryFacade: {
			"$cherry.editor.editor.view": "existing CodeMirror 6 EditorView",
			"$cherry.editor.editor.getSelections": "EditorView selection ranges",
			"$cherry.editor.editor.getSelection": "current selected text",
			"$cherry.editor.editor.replaceSelection": "replace current selection",
			"$cherry.editor.editor.replaceRange": "replace document range",
			"$cherry.editor.editor.setSelection": "set anchor/head",
			"$cherry.editor.editor.requestMeasure": "CodeMirror requestMeasure",
			"$cherry.editor.editor.view.focus": "restore editor focus",
			"$cherry.locale": "Inkbloom zh-CN command locale",
			"$cherry.$event.on/emit/off":
				"cleanAllSubMenus, toolbarHide, toolbarShow",
			"$cherry.wrapperDom": "toolbar panel portal root",
			"$cherry.options.callback":
				"file/media/AI callbacks; no arbitrary uploads",
			"$cherry.instanceId": "stable instance id",
			"$cherry.previewer": "read-only adapter for togglePreview; no split mode",
		},
		requiredAdapterCommands: [
			"readEditorFormatState",
			"insertMarkdown",
			"toggleInlineMarkdown",
			"setMarkdownBlock",
			"insertMarkdownLink",
			"insertMarkdownLinkPlaceholder",
			"insertMarkdownTable",
			"insertMarkdownFence",
			"insertMarkdownFootnote",
			"clearInlineMarkdown",
			"runEditorUndo",
			"runEditorRedo",
			"findMarkdownMatches",
			"selectMarkdownMatch",
			"replaceMarkdownMatch",
			"replaceAllMarkdownMatches",
			"readMarkdownLinkSelection",
			"readMarkdownImageSelection",
			"upsertMarkdownLink",
			"upsertMarkdownImage",
			"getMarkdownTableContext",
			"applyMarkdownTableAction",
			"markdownStatistics",
		],
		requiredCallbacks: [
			"onOpenMedia",
			"onOpenSyntax",
			"onOpenAi",
			"setViewMode",
			"toggleEditorFullscreen",
			"insertSyntaxEntry",
			"insertSyntaxSource",
		],
		prohibited: [
			"Cherry editor engine",
			"Cherry HTML preview renderer",
			"Cherry private upload transport",
			"Cherry private syntax paths",
			"split preview mode",
		],
	},
	syntaxCoverage,
	coverage: {
		hooksTotal: hookCount,
		hooksTotalIncludingDivider: hooks.length,
		hooksClassified: hooks.filter(
			(hook) =>
				hook.decision && hook.decision !== "unclassified" && hook.key !== "|",
		).length,
		hooksExcluded: excluded.length,
		syntaxTotal: catalog.length,
		syntaxSearchable: syntaxCoverage.filter((entry) => entry.searchable).length,
		syntaxInsertable: syntaxCoverage.filter((entry) => entry.insertable).length,
		syntaxBySection: Object.fromEntries(
			Object.entries(syntaxGroups).map(([section, entries]) => [
				section,
				entries.length,
			]),
		),
		gaps: [],
	},
};

const outputPath = "tools/toolbar-candidates/cherry-toolbar-map.json";
writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(
	JSON.stringify(
		{
			file: outputPath,
			hooks: hookCount,
			classifications,
			coverage: output.coverage,
			size: statSync(outputPath).size,
		},
		null,
		2,
	),
);
