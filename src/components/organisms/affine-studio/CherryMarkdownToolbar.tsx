/**
 * Toolbar structure and interaction adapted from Tencent Cherry Markdown
 * (Apache-2.0, commit 4155c2a00e9033e5904bce2c081274de935fffd9).
 *
 * Cherry's toolbar information architecture, button geometry, dropdown,
 * searcher and bubble/float principles are retained. Inkbloom supplies the
 * CodeMirror command layer, the complete authoring catalog and M3 theme
 * tokens. No Cherry editor kernel or renderer is used here.
 */

import {
	BoldIcon,
	BulletedListIcon,
	ChartPanelIcon,
	CheckBoxUnIcon,
	CodeBlockIcon,
	CodeIcon,
	DividerIcon,
	Heading1Icon,
	Heading2Icon,
	Heading3Icon,
	Heading4Icon,
	Heading5Icon,
	Heading6Icon,
	ImageIcon,
	ItalicIcon,
	KeyboardIcon,
	LinkIcon,
	MoreHorizontalIcon,
	NumberedListIcon,
	PlusIcon,
	QuoteIcon,
	RedoIcon,
	SearchIcon,
	StrikeThroughIcon,
	TableIcon,
	TextIcon,
	TextTypeIcon,
	UnderLineIcon,
	UndoIcon,
} from "@blocksuite/icons/rc";
import type { EditorView } from "@codemirror/view";
import { Icon, IconButton } from "@components/molecules/affine/ui";
import { editorPlusText } from "@i18n/affine-editor-plus";
import Key from "@i18n/i18nKey";
import {
	type MouseEvent,
	type ReactElement,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	applyMarkdownTableAction,
	clearInlineMarkdown,
	type EditorFormatState,
	findMarkdownMatches,
	getMarkdownTableContext,
	insertMarkdown,
	insertMarkdownFence,
	insertMarkdownFootnote,
	insertMarkdownLinkPlaceholder,
	insertMarkdownTable,
	type MarkdownBlockType,
	type MarkdownSearchMatch,
	replaceAllMarkdownMatches,
	replaceMarkdownMatch,
	runEditorRedo,
	runEditorUndo,
	selectMarkdownMatch,
	setMarkdownBlock,
	toggleInlineMarkdown,
	wrapMarkdown,
} from "./editor-adapter";
import MediaTypeIcon from "./MediaTypeIcon";
import type { MediaInsertKind } from "./media-insert-types";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import {
	type SyntaxCatalogEntry,
	type SyntaxCatalogSectionId,
	syntaxCatalog,
	syntaxCatalogSections,
} from "./syntax-catalog";
import {
	syntaxDisplayDescription,
	syntaxDisplayName,
	syntaxSourceForLang,
} from "./syntax-localization";
import "./cherry-markdown-toolbar.css";

type OpenMenu =
	| "block"
	| "insert"
	| "code"
	| "table"
	| "graph"
	| "more"
	| "search"
	| "shortcut"
	| null;

const plus = (
	key: Parameters<typeof editorPlusText>[1],
	values: Record<string, string | number> = {},
) => editorPlusText(STUDIO_LANGUAGE, key, values);

const blocks: Array<{
	id: MarkdownBlockType;
	label: string;
	icon: ReactNode;
}> = [
	{ id: "paragraph", label: i18n(Key.asETbParagraph), icon: <TextIcon /> },
	{ id: "h1", label: i18n(Key.asETbHeading1), icon: <Heading1Icon /> },
	{ id: "h2", label: i18n(Key.asETbHeading2), icon: <Heading2Icon /> },
	{ id: "h3", label: i18n(Key.asETbHeading3), icon: <Heading3Icon /> },
	{ id: "h4", label: i18n(Key.asETbHeading4), icon: <Heading4Icon /> },
	{ id: "h5", label: i18n(Key.asETbHeading5), icon: <Heading5Icon /> },
	{ id: "h6", label: i18n(Key.asETbHeading6), icon: <Heading6Icon /> },
];

const sectionLabels: Record<SyntaxCatalogSectionId, Key> = {
	basic: Key.asLBasic,
	gfm: Key.asLGfm,
	inline: Key.asLInline,
	containers: Key.asLContainers,
	code: Key.asLCode,
	media: Key.asLMedia,
	files: Key.asLFiles,
	html: Key.asLHtml,
	mdx: Key.asLMdx,
	metadata: Key.asLMetadata,
};

const codeLanguages = [
	"",
	"js",
	"ts",
	"tsx",
	"jsx",
	"astro",
	"svelte",
	"html",
	"css",
	"json",
	"yaml",
	"bash",
	"powershell",
	"python",
	"mermaid",
];

const tableGridCells = Array.from({ length: 36 }, (_, index) => ({
	id: `table-${Math.floor(index / 6) + 1}-${(index % 6) + 1}`,
	rows: Math.floor(index / 6) + 1,
	columns: (index % 6) + 1,
}));

const mermaidTemplates: Array<{
	id: string;
	label: string;
	source: string;
}> = [
	{
		id: "flow",
		label: "流程图",
		source: "```mermaid\nflowchart LR\n  A[开始] --> B[结束]\n```",
	},
	{
		id: "sequence",
		label: "时序图",
		source:
			"```mermaid\nsequenceDiagram\n  participant A as 用户\n  participant B as 系统\n  A->>B: 请求\n  B-->>A: 响应\n```",
	},
	{
		id: "class",
		label: "类图",
		source:
			"```mermaid\nclassDiagram\n  class Article {\n    +String title\n    +render()\n  }\n```",
	},
	{
		id: "state",
		label: "状态图",
		source:
			"```mermaid\nstateDiagram-v2\n  [*] --> Draft\n  Draft --> Published\n  Published --> [*]\n```",
	},
	{
		id: "gantt",
		label: "甘特图",
		source:
			"```mermaid\ngantt\n  title 写作计划\n  dateFormat YYYY-MM-DD\n  section 内容\n  草稿 :a1, 2026-11-01, 3d\n  审核 :after a1, 2d\n```",
	},
	{
		id: "pie",
		label: "饼图",
		source:
			'```mermaid\npie title 内容分布\n  "文章" : 60\n  "动态" : 25\n  "页面" : 15\n```',
	},
];

const shortcuts = [
	["Ctrl/Cmd + B", "加粗"],
	["Ctrl/Cmd + I", "斜体"],
	["Ctrl/Cmd + Shift + X", "删除线"],
	["Ctrl/Cmd + E", "行内代码"],
	["Ctrl/Cmd + K", "链接"],
	["Ctrl/Cmd + F", "查找"],
	["Ctrl/Cmd + H", "替换"],
	["Ctrl/Cmd + J", "编辑器 AI"],
	["Ctrl/Cmd + S", "保存"],
];

function ToolButton({
	label,
	icon,
	testid,
	active = false,
	disabled = false,
	className = "",
	menuId,
	onClick,
}: {
	label: string;
	icon: ReactNode;
	testid?: string;
	active?: boolean;
	disabled?: boolean;
	className?: string;
	menuId?: string;
	onClick: () => void;
}): ReactElement {
	return (
		<button
			type="button"
			className={`cherry-toolbar-button ${active ? "is-active" : ""} ${className}`}
			title={label}
			aria-label={label}
			aria-haspopup={menuId ? "menu" : undefined}
			aria-expanded={menuId ? active : undefined}
			aria-controls={menuId && active ? menuId : undefined}
			aria-pressed={menuId ? undefined : active || undefined}
			disabled={disabled}
			data-testid={testid}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
		>
			{icon}
		</button>
	);
}

function DropdownItem({
	children,
	icon,
	testid,
	selected,
	onClick,
}: {
	children: ReactNode;
	icon?: ReactNode;
	testid?: string;
	selected?: boolean;
	onClick: () => void;
}): ReactElement {
	const content = (
		<>
			{icon && <span className="cherry-dropdown-item-icon">{icon}</span>}
			<span>{children}</span>
			{selected && <Icon name="check" size={14} />}
		</>
	);
	const props = {
		type: "button" as const,
		className: `cherry-dropdown-item ${selected ? "cherry-dropdown-item__selected" : ""}`,
		"data-testid": testid,
		onMouseDown: (event: MouseEvent<HTMLButtonElement>) =>
			event.preventDefault(),
		onClick,
	};
	if (selected === undefined)
		return (
			<button {...props} role="menuitem">
				{content}
			</button>
		);
	return (
		<button {...props} role="menuitemradio" aria-checked={selected}>
			{content}
		</button>
	);
}

export function MarkdownToolbar({
	editor,
	state,
	onOpenMedia,
	onOpenMediaInsert,
	onOpenSyntax,
	onOpenAi,
	onInsertSyntax,
	searchRequest = 0,
}: {
	editor: EditorView | null;
	state: EditorFormatState | null;
	onOpenMedia: () => void;
	onOpenMediaInsert: (kind: MediaInsertKind) => void;
	onOpenSyntax: () => void;
	onOpenAi: () => void;
	onInsertSyntax?: (entry: SyntaxCatalogEntry) => void;
	searchRequest?: number;
}): ReactElement {
	const [menu, setMenu] = useState<OpenMenu>(null);
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [activeSyntax, setActiveSyntax] = useState(0);
	const [searchQuery, setSearchQuery] = useState("");
	const [replaceQuery, setReplaceQuery] = useState("");
	const [matchCase, setMatchCase] = useState(false);
	const [matches, setMatches] = useState<MarkdownSearchMatch[]>([]);
	const [activeMatch, setActiveMatch] = useState(-1);
	const root = useRef<HTMLDivElement>(null);
	const menuTrigger = useRef<HTMLButtonElement | null>(null);
	const paletteInput = useRef<HTMLInputElement>(null);
	const searchInput = useRef<HTMLInputElement>(null);
	const block = blocks.find((item) => item.id === state?.block) ?? blocks[0];
	const tableContext =
		menu === "table" ? getMarkdownTableContext(editor) : null;

	const filteredSyntax = useMemo(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return syntaxCatalog;
		return syntaxCatalog.filter((entry) => {
			const name = syntaxDisplayName(entry, STUDIO_LANGUAGE).toLowerCase();
			const description = syntaxDisplayDescription(
				entry,
				STUDIO_LANGUAGE,
			).toLowerCase();
			return (
				name.includes(needle) ||
				description.includes(needle) ||
				entry.id.toLowerCase().includes(needle)
			);
		});
	}, [query]);

	const groupedSyntax = useMemo(
		() =>
			syntaxCatalogSections
				.map((section) => ({
					...section,
					entries: filteredSyntax.filter(
						(entry) => entry.section === section.id,
					),
				}))
				.filter((section) => section.entries.length > 0),
		[filteredSyntax],
	);

	useEffect(() => {
		const dismiss = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setMenu(null);
		};
		const keyboard = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				const restoreTrigger = Boolean(menu || paletteOpen);
				setMenu(null);
				setPaletteOpen(false);
				if (restoreTrigger)
					window.requestAnimationFrame(() => menuTrigger.current?.focus());
				return;
			}
			if (
				menu &&
				["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) &&
				!(event.target instanceof HTMLInputElement) &&
				!(event.target instanceof HTMLTextAreaElement) &&
				!(event.target instanceof HTMLSelectElement)
			) {
				const dropdown = [
					...(root.current?.querySelectorAll(".cherry-dropdown") ?? []),
				]
					.reverse()
					.find((element) => element instanceof HTMLElement);
				const items = [
					...(dropdown?.querySelectorAll<HTMLElement>(
						'[role="menuitem"], [role="menuitemradio"], button:not([disabled])',
					) ?? []),
				];
				if (items.length) {
					event.preventDefault();
					const current = items.indexOf(document.activeElement as HTMLElement);
					const next =
						event.key === "Home"
							? 0
							: event.key === "End"
								? items.length - 1
								: event.key === "ArrowUp"
									? current <= 0
										? items.length - 1
										: current - 1
									: current >= items.length - 1
										? 0
										: current + 1;
					items[next].focus();
				}
				return;
			}
			if (!editor?.hasFocus) return;
			const modifier = event.ctrlKey || event.metaKey;
			if (modifier && ["f", "h"].includes(event.key.toLowerCase())) {
				event.preventDefault();
				setMenu("search");
				return;
			}
			if (modifier && event.key.toLowerCase() === "j") {
				event.preventDefault();
				setMenu(null);
				onOpenAi();
			}
		};
		window.document.addEventListener("pointerdown", dismiss);
		window.addEventListener("keydown", keyboard);
		return () => {
			window.document.removeEventListener("pointerdown", dismiss);
			window.removeEventListener("keydown", keyboard);
		};
	}, [editor, menu, onOpenAi, paletteOpen]);

	useEffect(() => {
		if (menu === "search") {
			window.requestAnimationFrame(() => searchInput.current?.focus());
		}
	}, [menu]);

	useEffect(() => {
		if (!searchRequest) return;
		setMenu("search");
		window.requestAnimationFrame(() => searchInput.current?.focus());
	}, [searchRequest]);

	useEffect(() => {
		if (paletteOpen) {
			window.requestAnimationFrame(() => paletteInput.current?.focus());
		} else {
			setQuery("");
			setActiveSyntax(0);
		}
	}, [paletteOpen]);

	useEffect(() => {
		if (menu !== "search") return;
		const next = findMarkdownMatches(editor, searchQuery, matchCase);
		setMatches(next);
		setActiveMatch((current) =>
			next.length ? Math.min(Math.max(current, 0), next.length - 1) : -1,
		);
	}, [editor, matchCase, menu, searchQuery]);

	const run = (action: (view: EditorView) => void) => {
		if (!editor) return;
		action(editor);
		setMenu(null);
	};

	const closeAndInsert = (source: string) => {
		run((view) => insertMarkdown(view, `\n\n${source}\n\n`));
	};

	const insertSyntax = (entry: SyntaxCatalogEntry) => {
		if (onInsertSyntax) onInsertSyntax(entry);
		else closeAndInsert(syntaxSourceForLang(entry, STUDIO_LANGUAGE));
		setPaletteOpen(false);
		setMenu(null);
	};

	const findEntry = (manifestId: string) =>
		syntaxCatalog.find((entry) => entry.manifestId === manifestId);

	const insertManifest = (manifestId: string) => {
		const entry = findEntry(manifestId);
		if (entry) insertSyntax(entry);
	};

	const chooseBlock = (id: MarkdownBlockType) => {
		run((view) =>
			setMarkdownBlock(
				view,
				state?.block === id && id !== "paragraph" ? "paragraph" : id,
			),
		);
	};

	const activateMatch = (index: number) => {
		if (!matches.length) return;
		const next = ((index % matches.length) + matches.length) % matches.length;
		setActiveMatch(next);
		selectMarkdownMatch(editor, matches[next]);
		window.requestAnimationFrame(() => searchInput.current?.focus());
	};

	const toggleSearchMenu = () => {
		setActiveMatch(-1);
		setMenu(menu === "search" ? null : "search");
	};

	const chooseActiveSyntax = () => {
		const entry = filteredSyntax[activeSyntax];
		if (entry) insertSyntax(entry);
	};

	return (
		<div
			ref={root}
			className="cherry-toolbar as-cherry-toolbar"
			data-testid="as-format-toolbar"
			role="toolbar"
			aria-label={i18n(Key.asETbFormatting)}
			onClickCapture={(event) => {
				const target = event.target;
				if (!(target instanceof Element)) return;
				if (target.closest(".cherry-dropdown")) return;
				const trigger = target.closest("button");
				if (trigger) menuTrigger.current = trigger;
			}}
		>
			<div className="toolbar-left">
				<ToolButton
					label={i18n(Key.asETbUndo)}
					icon={<UndoIcon />}
					className="cherry-desktop-optional"
					onClick={() => run(runEditorUndo)}
				/>
				<ToolButton
					label={i18n(Key.asETbRedo)}
					icon={<RedoIcon />}
					className="cherry-desktop-optional"
					onClick={() => run(runEditorRedo)}
				/>
				<span className="cherry-toolbar-split" aria-hidden="true" />
				<div className="cherry-toolbar-menu-wrap">
					<button
						type="button"
						className="cherry-toolbar-button cherry-toolbar-dropdown as-cherry-block-trigger"
						data-testid="as-toolbar-block"
						aria-haspopup="menu"
						aria-expanded={menu === "block"}
						aria-controls={
							menu === "block" ? "as-cherry-block-menu" : undefined
						}
						title={block.label}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => setMenu(menu === "block" ? null : "block")}
					>
						{block.icon}
						<span className="as-cherry-current-block">{block.label}</span>
						<Icon name="chevronDown" size={12} />
					</button>
					{menu === "block" && (
						<div
							className="cherry-dropdown as-cherry-block-menu"
							id="as-cherry-block-menu"
							role="menu"
						>
							{blocks.map((item) => (
								<DropdownItem
									key={item.id}
									icon={item.icon}
									selected={state?.block === item.id}
									onClick={() => chooseBlock(item.id)}
								>
									{item.label}
								</DropdownItem>
							))}
						</div>
					)}
				</div>
				<ToolButton
					label={i18n(Key.asEBold)}
					icon={<BoldIcon />}
					active={state?.bold}
					testid="as-toolbar-bold"
					onClick={() =>
						run((view) => toggleInlineMarkdown(view, "**", "加粗文字"))
					}
				/>
				<ToolButton
					label={i18n(Key.asEItalic)}
					icon={<ItalicIcon />}
					active={state?.italic}
					testid="as-toolbar-italic"
					onClick={() =>
						run((view) => toggleInlineMarkdown(view, "*", "斜体文字"))
					}
				/>
				<ToolButton
					label="下划线"
					icon={<UnderLineIcon />}
					className="cherry-desktop-optional"
					onClick={() => run((view) => wrapMarkdown(view, "<u>", "</u>"))}
				/>
				<ToolButton
					label={i18n(Key.asETbStrike)}
					icon={<StrikeThroughIcon />}
					active={state?.strikethrough}
					className="cherry-desktop-optional"
					onClick={() =>
						run((view) => toggleInlineMarkdown(view, "~~", "删除线文字"))
					}
				/>
				<ToolButton
					label={i18n(Key.asETbInlineCode)}
					icon={<CodeIcon />}
					active={state?.inlineCode}
					testid="as-toolbar-inline-code"
					onClick={() => run((view) => toggleInlineMarkdown(view, "`", "code"))}
				/>
				<ToolButton
					label={i18n(Key.asETbHighlight)}
					icon={<TextTypeIcon />}
					testid="as-toolbar-highlight"
					className="cherry-desktop-optional"
					onClick={() =>
						run((view) => toggleInlineMarkdown(view, "==", "高亮文字"))
					}
				/>
				<span className="cherry-toolbar-split" aria-hidden="true" />
				<ToolButton
					label={i18n(Key.asETbBullet)}
					icon={<BulletedListIcon />}
					active={state?.block === "bullet"}
					testid="as-toolbar-bullet"
					onClick={() => run((view) => setMarkdownBlock(view, "bullet"))}
				/>
				<ToolButton
					label={i18n(Key.asETbOrdered)}
					icon={<NumberedListIcon />}
					active={state?.block === "ordered"}
					testid="as-toolbar-ordered"
					className="cherry-desktop-optional"
					onClick={() => run((view) => setMarkdownBlock(view, "ordered"))}
				/>
				<ToolButton
					label={i18n(Key.asETbTask)}
					icon={<CheckBoxUnIcon />}
					active={state?.block === "task"}
					testid="as-toolbar-task"
					className="cherry-desktop-optional"
					onClick={() => run((view) => setMarkdownBlock(view, "task"))}
				/>
				<ToolButton
					label={i18n(Key.asEQuote)}
					icon={<QuoteIcon />}
					active={state?.block === "quote"}
					testid="as-toolbar-quote"
					className="cherry-desktop-optional"
					onClick={() => run((view) => setMarkdownBlock(view, "quote"))}
				/>
				<span className="cherry-toolbar-split" aria-hidden="true" />
				<div className="cherry-toolbar-menu-wrap">
					<button
						type="button"
						className="cherry-toolbar-button cherry-toolbar-dropdown as-cherry-primary-action"
						data-testid="as-toolbar-insert"
						aria-haspopup="menu"
						aria-expanded={menu === "insert"}
						aria-controls={
							menu === "insert" ? "as-cherry-insert-menu" : undefined
						}
						title={plus("insertMenu")}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => setMenu(menu === "insert" ? null : "insert")}
					>
						<PlusIcon />
						<span className="as-cherry-current-block">
							{plus("insertMenu")}
						</span>
						<Icon name="chevronDown" size={12} />
					</button>
					{menu === "insert" && (
						<div
							className="cherry-dropdown as-cherry-insert-menu"
							id="as-cherry-insert-menu"
							data-testid="as-insert-menu"
							role="menu"
						>
							<div className="cherry-dropdown-group">
								<span>基础内容</span>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-link"
									onClick={() => run(insertMarkdownLinkPlaceholder)}
								>
									<LinkIcon />
									链接
								</button>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-image"
									onClick={() => {
										setMenu(null);
										onOpenMediaInsert("image");
									}}
								>
									<MediaTypeIcon kind="image" />
									图片
								</button>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-footnote"
									onClick={() => run(insertMarkdownFootnote)}
								>
									<TextIcon />
									脚注
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => closeAndInsert("<br>")}
								>
									<DividerIcon />
									换行
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => closeAndInsert("---")}
								>
									<DividerIcon />
									分隔线
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => run((view) => toggleInlineMarkdown(view, "$"))}
								>
									<TextTypeIcon />
									行内公式
								</button>
							</div>
							<div className="cherry-dropdown-group">
								<span>块与媒体</span>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-code"
									onClick={() => setMenu("code")}
								>
									<CodeBlockIcon />
									代码块
								</button>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-table"
									onClick={() => setMenu("table")}
								>
									<TableIcon />
									表格
								</button>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-video"
									onClick={() => {
										setMenu(null);
										onOpenMediaInsert("video");
									}}
								>
									<MediaTypeIcon kind="video" />
									视频
								</button>
								<button
									type="button"
									role="menuitem"
									data-testid="as-insert-audio"
									onClick={() => {
										setMenu(null);
										onOpenMediaInsert("audio");
									}}
								>
									<MediaTypeIcon kind="audio" />
									音频
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("image-grid")}
								>
									<ImageIcon />
									图片画廊
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("admonition")}
								>
									<Icon name="info" size={15} />
									提示块
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("collapse-panels")}
								>
									<Icon name="panel" size={15} />
									折叠面板
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("option-groups")}
								>
									<Icon name="grid" size={15} />
									选项组
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("steps")}
								>
									<NumberedListIcon />
									步骤流
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("fields")}
								>
									<TableIcon />
									字段卡片
								</button>
							</div>
							<div className="cherry-dropdown-group">
								<span>Inkbloom</span>
								<button
									type="button"
									role="menuitem"
									onClick={() => insertManifest("mermaid")}
								>
									<ChartPanelIcon />
									关系图表
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => setPaletteOpen(true)}
								>
									<TextTypeIcon />
									全部语法（{syntaxCatalog.length}）
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => {
										setMenu(null);
										onOpenSyntax();
									}}
								>
									<Icon name="book" size={15} />
									打开语法手册
								</button>
							</div>
						</div>
					)}
				</div>
				<ToolButton
					label="图表"
					icon={<ChartPanelIcon />}
					active={menu === "graph"}
					menuId="as-cherry-graph-menu"
					className="cherry-desktop-optional"
					onClick={() => setMenu(menu === "graph" ? null : "graph")}
				/>
				{menu === "graph" && (
					<div
						className="cherry-dropdown as-cherry-action-menu"
						id="as-cherry-graph-menu"
						role="menu"
					>
						{mermaidTemplates.map((template) => (
							<DropdownItem
								key={template.id}
								icon={<ChartPanelIcon />}
								onClick={() => closeAndInsert(template.source)}
							>
								{template.label}
							</DropdownItem>
						))}
					</div>
				)}
				<ToolButton
					label={plus("search")}
					icon={<SearchIcon />}
					active={menu === "search"}
					testid="as-toolbar-search"
					onClick={toggleSearchMenu}
				/>
				<ToolButton
					label={i18n(Key.asETbAi)}
					icon={<Icon name="ai" size={18} />}
					testid="as-toolbar-ai"
					className="as-cherry-ai"
					onClick={onOpenAi}
				/>
			</div>
			<div className="toolbar-right">
				<ToolButton
					label="全部语法"
					icon={<TextTypeIcon />}
					testid="as-toolbar-syntax-commands"
					className="cherry-desktop-optional"
					onClick={() => setPaletteOpen(true)}
				/>
				<ToolButton
					label={i18n(Key.asESyntax)}
					icon={<Icon name="book" size={18} />}
					testid="as-toolbar-syntax"
					className="cherry-desktop-optional"
					onClick={onOpenSyntax}
				/>
				<ToolButton
					label={i18n(Key.asEMediaLibrary)}
					icon={<ImageIcon />}
					testid="as-open-media-library"
					className="cherry-desktop-optional"
					onClick={onOpenMedia}
				/>
				<ToolButton
					label="快捷键"
					icon={<KeyboardIcon />}
					active={menu === "shortcut"}
					className="cherry-desktop-optional"
					onClick={() => setMenu(menu === "shortcut" ? null : "shortcut")}
				/>
				<ToolButton
					label={i18n(Key.more)}
					icon={<MoreHorizontalIcon />}
					active={menu === "more"}
					menuId="as-cherry-more-menu"
					testid="as-toolbar-more"
					onClick={() => setMenu(menu === "more" ? null : "more")}
				/>
				{menu === "shortcut" && (
					<div className="cherry-dropdown as-cherry-shortcut-menu">
						<header>快捷键</header>
						{shortcuts.map(([keys, label]) => (
							<div key={keys} className="as-cherry-shortcut-row">
								<span>{label}</span>
								<kbd>{keys}</kbd>
							</div>
						))}
					</div>
				)}
				{menu === "more" && (
					<div
						className="cherry-dropdown as-cherry-more-menu"
						id="as-cherry-more-menu"
						role="menu"
						data-testid="as-toolbar-more-menu"
					>
						<div className="cherry-dropdown-group">
							<span>格式</span>
							<DropdownItem
								icon={<UndoIcon />}
								onClick={() => run(runEditorUndo)}
							>
								撤销
							</DropdownItem>
							<DropdownItem
								icon={<RedoIcon />}
								onClick={() => run(runEditorRedo)}
							>
								重做
							</DropdownItem>
							<DropdownItem
								icon={<UnderLineIcon />}
								onClick={() => run((view) => wrapMarkdown(view, "<u>", "</u>"))}
							>
								下划线
							</DropdownItem>
							<DropdownItem
								icon={<StrikeThroughIcon />}
								onClick={() =>
									run((view) => toggleInlineMarkdown(view, "~~", "删除线文字"))
								}
							>
								删除线
							</DropdownItem>
							<DropdownItem
								icon={<NumberedListIcon />}
								onClick={() => run((view) => setMarkdownBlock(view, "ordered"))}
							>
								有序列表
							</DropdownItem>
							<DropdownItem
								icon={<CheckBoxUnIcon />}
								onClick={() => run((view) => setMarkdownBlock(view, "task"))}
							>
								任务列表
							</DropdownItem>
							<DropdownItem
								icon={<Icon name="eraser" size={15} />}
								onClick={() => run(clearInlineMarkdown)}
							>
								清除行内格式
							</DropdownItem>
						</div>
						<div className="cherry-dropdown-group">
							<span>工具</span>
							<DropdownItem
								icon={<SearchIcon />}
								onClick={() => setMenu("search")}
							>
								查找与替换
							</DropdownItem>
							<DropdownItem
								icon={<ImageIcon />}
								onClick={() => {
									setMenu(null);
									onOpenMedia();
								}}
							>
								媒体库
							</DropdownItem>
							<DropdownItem
								icon={<TextTypeIcon />}
								onClick={() => setPaletteOpen(true)}
							>
								全部语法（{syntaxCatalog.length}）
							</DropdownItem>
							<DropdownItem
								icon={<Icon name="book" size={15} />}
								onClick={() => {
									setMenu(null);
									onOpenSyntax();
								}}
							>
								语法手册
							</DropdownItem>
							<DropdownItem
								icon={<KeyboardIcon />}
								onClick={() => setMenu("shortcut")}
							>
								快捷键
							</DropdownItem>
						</div>
					</div>
				)}
			</div>
			{menu === "code" && (
				<div
					className="cherry-dropdown as-cherry-code-menu"
					data-testid="as-code-menu"
				>
					<header>代码语言</header>
					<div className="as-cherry-code-grid">
						{codeLanguages.map((language) => (
							<button
								type="button"
								key={language || "text"}
								className={state?.block === "paragraph" ? "" : ""}
								data-testid={`as-code-language-${language || "text"}`}
								onClick={() =>
									run((view) => insertMarkdownFence(view, language))
								}
							>
								{language || "纯文本"}
							</button>
						))}
					</div>
				</div>
			)}
			{menu === "table" && (
				<div
					className="cherry-dropdown as-cherry-table-menu"
					data-testid="as-table-menu"
				>
					<header>插入表格</header>
					<div className="cherry-insert-table-menu">
						{tableGridCells.map((cell) => (
							<button
								type="button"
								key={cell.id}
								className="cherry-insert-table-menu-item"
								aria-label={`${cell.rows} × ${cell.columns}`}
								onClick={() =>
									run((view) =>
										insertMarkdownTable(view, cell.rows, cell.columns),
									)
								}
							/>
						))}
					</div>
					{tableContext && (
						<div className="as-cherry-table-actions">
							<button
								type="button"
								data-testid="as-table-add-row"
								onClick={() => applyMarkdownTableAction(editor, "add-row")}
							>
								下方插入行
							</button>
							<button
								type="button"
								data-testid="as-table-delete-row"
								onClick={() => applyMarkdownTableAction(editor, "delete-row")}
							>
								删除当前行
							</button>
							<button
								type="button"
								data-testid="as-table-add-column"
								onClick={() => applyMarkdownTableAction(editor, "add-column")}
							>
								右侧插入列
							</button>
							<button
								type="button"
								data-testid="as-table-delete-column"
								onClick={() =>
									applyMarkdownTableAction(editor, "delete-column")
								}
							>
								删除当前列
							</button>
						</div>
					)}
				</div>
			)}
			{menu === "search" && (
				<section
					className="cherry-searcher as-cherry-searcher"
					data-testid="as-toolbar-search-panel"
					aria-label={plus("search")}
				>
					<div className="cherry-searcher__rows">
						<div className="cherry-searcher__row cherry-searcher__search-row">
							<div className="cherry-searcher__input-wrapper">
								<span className="cherry-searcher__icon">
									<SearchIcon />
								</span>
								<input
									ref={searchInput}
									className="cherry-searcher__input"
									value={searchQuery}
									placeholder={plus("searchFind")}
									aria-label={plus("searchFind")}
									spellCheck={false}
									onChange={(event) => {
										setSearchQuery(event.target.value);
										setActiveMatch(0);
									}}
								/>
								<span className="cherry-searcher__counter">
									{matches.length ? activeMatch + 1 : 0} / {matches.length}
								</span>
								<button
									type="button"
									className="cherry-searcher__nav-btn"
									aria-label={plus("searchPrevious")}
									onClick={() => activateMatch(activeMatch - 1)}
								>
									<Icon
										name="chevronRight"
										size={14}
										className="as-rotate-180"
									/>
								</button>
								<button
									type="button"
									className="cherry-searcher__nav-btn"
									aria-label={plus("searchNext")}
									onClick={() => activateMatch(activeMatch + 1)}
								>
									<Icon name="chevronRight" size={14} />
								</button>
								<button
									type="button"
									className="cherry-searcher__toggle"
									aria-label={plus("searchCase")}
									aria-pressed={matchCase}
									onClick={() => setMatchCase(!matchCase)}
								>
									Aa
								</button>
								<button
									type="button"
									className="cherry-searcher__clear"
									aria-label={i18n(Key.asClose)}
									onClick={() => setMenu(null)}
								>
									<Icon name="close" size={14} />
								</button>
							</div>
						</div>
						<div className="cherry-searcher__row cherry-searcher__replace-row">
							<div className="cherry-searcher__input-wrapper">
								<input
									className="cherry-searcher__replace-input"
									value={replaceQuery}
									placeholder={plus("searchReplace")}
									aria-label={plus("searchReplace")}
									spellCheck={false}
									onChange={(event) => setReplaceQuery(event.target.value)}
								/>
								<button
									type="button"
									className="cherry-searcher__replace-btn"
									onClick={() => {
										const current = matches[Math.max(activeMatch, 0)];
										if (current)
											replaceMarkdownMatch(editor, current, replaceQuery);
									}}
								>
									{plus("searchReplaceCurrent")}
								</button>
								<button
									type="button"
									className="cherry-searcher__replace-btn"
									onClick={() =>
										replaceAllMarkdownMatches(
											editor,
											searchQuery,
											replaceQuery,
											matchCase,
										)
									}
								>
									{plus("searchReplaceAll")}
								</button>
							</div>
						</div>
					</div>
					<p className="cherry-searcher__hint">{plus("searchHint")}</p>
				</section>
			)}
			{paletteOpen && (
				<div className="as-cherry-palette-backdrop" role="presentation">
					<section
						className="as-cherry-palette"
						role="dialog"
						aria-modal="true"
						aria-label="全部 Inkbloom 语法"
						data-testid="as-toolbar-syntax-palette"
					>
						<header>
							<div>
								<strong>全部 Inkbloom 语法</strong>
								<span>
									{filteredSyntax.length} / {syntaxCatalog.length}
								</span>
							</div>
							<IconButton
								label={i18n(Key.asClose)}
								icon={<Icon name="close" size={16} />}
								onClick={() => setPaletteOpen(false)}
							/>
						</header>
						<input
							ref={paletteInput}
							className="as-cherry-palette-input"
							value={query}
							placeholder="搜索语法、中文说明或 ID"
							aria-label="搜索 Inkbloom 语法"
							spellCheck={false}
							onChange={(event) => {
								setQuery(event.target.value);
								setActiveSyntax(0);
							}}
							onKeyDown={(event) => {
								if (event.key === "ArrowDown") {
									event.preventDefault();
									setActiveSyntax((value) =>
										Math.min(filteredSyntax.length - 1, value + 1),
									);
								} else if (event.key === "ArrowUp") {
									event.preventDefault();
									setActiveSyntax((value) => Math.max(0, value - 1));
								} else if (event.key === "Enter") {
									event.preventDefault();
									chooseActiveSyntax();
								}
							}}
						/>
						<div className="as-cherry-palette-list">
							{groupedSyntax.map((section) => (
								<section key={section.id}>
									<h3>{i18n(sectionLabels[section.id])}</h3>
									{section.entries.map((entry) => {
										const index = filteredSyntax.indexOf(entry);
										return (
											<button
												type="button"
												key={entry.id}
												className={index === activeSyntax ? "is-active" : ""}
												onMouseMove={() => setActiveSyntax(index)}
												onClick={() => insertSyntax(entry)}
											>
												<span>
													<strong>
														{syntaxDisplayName(entry, STUDIO_LANGUAGE)}
													</strong>
													<small>
														{syntaxDisplayDescription(entry, STUDIO_LANGUAGE)}
													</small>
												</span>
												<kbd>{entry.format === "mdx" ? "MDX" : "MD"}</kbd>
											</button>
										);
									})}
								</section>
							))}
							{!filteredSyntax.length && (
								<p className="as-cherry-palette-empty">没有匹配的语法</p>
							)}
						</div>
					</section>
				</div>
			)}
		</div>
	);
}

export default MarkdownToolbar;
