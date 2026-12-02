import type {
	SyntaxCatalogEntry,
	SyntaxCatalogSectionId,
} from "./syntax-catalog";

const chinese = (lang: string) => /^zh(?:[_-]|$)/i.test(lang);
const usesCjk = (text: string) => /[\u3400-\u9fff]/u.test(text);

const namesZh: Record<string, string> = {
	"basic:heading-1": "一级标题",
	"basic:heading-2": "二级标题",
	"basic:heading-3": "三级标题",
	"basic:heading-4": "四级标题",
	"basic:heading-5": "五级标题",
	"basic:heading-6": "六级标题",
	"basic:setext-heading": "下划线式标题",
	"basic:paragraph": "段落与软换行",
	"basic:hard-break-spaces": "硬换行 · 行尾空格",
	"basic:hard-break-escape": "硬换行 · 反斜杠",
	"basic:italic-star": "斜体 · 星号",
	"basic:italic-underscore": "斜体 · 下划线",
	"basic:bold-star": "粗体 · 星号",
	"basic:bold-underscore": "粗体 · 下划线",
	"basic:nested-emphasis": "粗斜体组合",
	"basic:inline-code": "行内代码",
	"basic:inline-code-delimiter": "含反引号的行内代码",
	"basic:blockquote": "引用块",
	"basic:nested-quote": "嵌套引用",
	"basic:unordered-0": "无序列表 · 短横线",
	"basic:unordered-1": "无序列表 · 星号",
	"basic:unordered-2": "无序列表 · 加号",
	"basic:ordered-list": "有序列表",
	"basic:ordered-parenthesis": "有序列表 · 右括号",
	"basic:nested-list": "嵌套列表",
	"basic:loose-list": "含块内容的列表",
	"basic:thematic-0": "分隔线 · 三条短横线",
	"basic:thematic-1": "分隔线 · 三个星号",
	"basic:thematic-2": "分隔线 · 三条下划线",
	"basic:link": "行内链接",
	"basic:reference-link": "引用式链接",
	"basic:collapsed-link": "简写引用链接",
	"basic:shortcut-link": "快捷引用链接",
	"basic:image": "图片",
	"basic:reference-image": "引用式图片",
	"basic:linked-image": "链接图片",
	"basic:fenced-code": "围栏代码块",
	"basic:tilde-fence": "波浪线代码围栏",
	"basic:indented-code": "缩进代码块",
	"basic:escaping": "转义标点",
	"basic:entities": "字符实体",
	"gfm:table": "表格",
	"gfm:table-alignment": "对齐表格",
	"gfm:task-list": "任务清单",
	"gfm:strikethrough": "删除线",
	"gfm:angle-autolink": "尖括号自动链接",
	"gfm:literal-autolink": "裸网址自动链接",
	"gfm:footnote": "脚注",
	"gfm:footnote-block": "多段脚注",
	"gfm:smart-punctuation": "智能标点",
	"manifest:abbreviation:0": "缩写释义 · 定义行",
	"manifest:acfun:0": "A 站视频 · 叶指令",
	"manifest:admonition:0": "提示块 · 容器指令（一）",
	"manifest:admonition:1": "提示块 · 容器指令（二）",
	"manifest:admonition:2": "提示块 · 引用块（三）",
	"manifest:artplayer:0": "视频播放器 · 叶指令",
	"manifest:audio-reader:0": "音频朗读 · 文本指令",
	"manifest:bilibili:0": "哔哩哔哩视频 · 叶指令",
	"manifest:code-tree:0": "多文件代码树 · 容器指令（一）",
	"manifest:code-tree:1": "多文件代码树 · 自定义写法（二）",
	"manifest:collapse-panels:0": "折叠面板 · 容器指令（一）",
	"manifest:collapse-panels:1": "折叠面板 · 容器指令（二）",
	"manifest:content-annotation:0": "内容批注 · 行内引用（一）",
	"manifest:content-annotation:1": "内容批注 · 块级定义（二）",
	"manifest:expressive-code:0": "代码增强 · 围栏元数据",
	"manifest:fields:0": "字段卡片 · 容器指令",
	"manifest:file-tree:0": "文件树 · 容器指令（一）",
	"manifest:file-tree:1": "文件树 · 围栏代码（二）",
	"manifest:github-card:0": "GitHub 仓库卡片 · 叶指令",
	"manifest:image-grid:0": "图片画廊 · 容器指令",
	"manifest:image-presentation:0": "图片宽度与图注 · 图片",
	"manifest:include:0": "文件引用 · 注释指令（一）",
	"manifest:include:1": "文件引用 · 行范围（二）",
	"manifest:include:2": "文件引用 · 命名区域（三）",
	"manifest:marker:0": "荧光笔高亮 · 行内（一）",
	"manifest:marker:1": "荧光笔高亮 · 带后缀（二）",
	"manifest:math:0": "数学公式 · 行内（一）",
	"manifest:math:1": "数学公式 · 独立公式（二）",
	"manifest:mermaid:0": "关系图表 · 围栏代码",
	"manifest:option-groups:0": "选项组 · 容器指令",
	"manifest:spoiler:0": "行内剧透 · 文本指令",
	"manifest:steps:0": "步骤流 · 容器指令（一）",
	"manifest:steps:1": "步骤流 · 容器指令（二）",
	"manifest:youtube:0": "油管视频 · 叶指令",
	"variant:admonition:note-label": "提示 · 方括号标题",
	"variant:admonition:note-spaced": "提示 · 空格标题",
	"variant:admonition:note-attributes": "提示 · 标题属性",
	"variant:admonition:info-label": "信息 · 方括号标题",
	"variant:admonition:info-spaced": "信息 · 空格标题",
	"variant:admonition:info-attributes": "信息 · 标题属性",
	"variant:admonition:tip-label": "技巧 · 方括号标题",
	"variant:admonition:tip-spaced": "技巧 · 空格标题",
	"variant:admonition:tip-attributes": "技巧 · 标题属性",
	"variant:admonition:important-label": "重要 · 方括号标题",
	"variant:admonition:important-spaced": "重要 · 空格标题",
	"variant:admonition:important-attributes": "重要 · 标题属性",
	"variant:admonition:warning-label": "警告 · 方括号标题",
	"variant:admonition:warning-spaced": "警告 · 空格标题",
	"variant:admonition:warning-attributes": "警告 · 标题属性",
	"variant:admonition:caution-label": "注意 · 方括号标题",
	"variant:admonition:caution-spaced": "注意 · 空格标题",
	"variant:admonition:caution-attributes": "注意 · 标题属性",
	"variant:admonition:details-label": "折叠 · 方括号标题",
	"variant:admonition:details-spaced": "折叠 · 空格标题",
	"variant:admonition:details-attributes": "折叠 · 标题属性",
	"variant:admonition:alert-note": "GitHub 警报 · 提示",
	"variant:admonition:alert-tip": "GitHub 警报 · 技巧",
	"variant:admonition:alert-important": "GitHub 警报 · 重要",
	"variant:admonition:alert-warning": "GitHub 警报 · 警告",
	"variant:admonition:alert-caution": "GitHub 警报 · 注意",
	"variant:marker:primary": "荧光笔 · 主色",
	"variant:marker:secondary": "荧光笔 · 次要色",
	"variant:marker:tertiary": "荧光笔 · 第三色",
	"variant:marker:error": "荧光笔 · 错误色",
	"variant:marker:tip": "荧光笔 · 提示色",
	"variant:content-annotation:multiple": "内容批注 · 多定义",
	"variant:collapse-panels:plain": "折叠面板 · 独立展开",
	"variant:collapse-panels:expanded": "折叠面板 · 全部展开",
	"variant:collapse-panels:item-state": "折叠面板 · 指定项目状态",
	"variant:option-groups:unsynced": "标签页 · 独立组",
	"variant:option-groups:sync": "标签页 · 同步组",
	"variant:steps:start": "步骤流 · 自定义起始",
	"variant:fields:required": "字段 · 必填与默认值",
	"variant:fields:deprecated": "字段 · 已弃用",
	"variant:file-tree:markers": "文件树 · 差异、注释与强调",
	"variant:file-tree:ascii": "文件树 · ASCII 分支结构",
	"variant:code-tree:multi-file": "代码树 · 多文件",
	"variant:include:range-open-end": "文件引用 · 从某行到结尾",
	"variant:include:range-open-start": "文件引用 · 从开头到某行",
	"variant:image-presentation:width-only": "图片 · 仅设置宽度",
	"variant:image-presentation:caption-only": "图片 · 仅设置图注",
	"variant:image-grid:contain": "图片画廊 · 完整显示",
	"variant:image-grid:columns-1": "图片画廊 · 一列",
	"variant:image-grid:columns-2": "图片画廊 · 两列",
	"variant:image-grid:columns-3": "图片画廊 · 三列",
	"variant:image-grid:columns-4": "图片画廊 · 四列",
	"variant:image-grid:columns-5": "图片画廊 · 五列",
	"variant:image-grid:columns-6": "图片画廊 · 六列",
	"variant:audio-reader:local": "音频朗读 · 本地录音",
	"variant:bilibili:part": "哔哩哔哩 · 指定分 P",
	"variant:youtube:facade": "油管 · 离线封面",
	"variant:acfun:facade": "A 站 · 离线封面",
	"variant:artplayer:native": "原生视频 · 不预加载",
	"variant:expressive-code:frame-code": "代码框 · 代码样式",
	"variant:expressive-code:frame-terminal": "代码框 · 终端样式",
	"variant:expressive-code:frame-none": "代码框 · 无边框",
	"variant:expressive-code:frame-auto": "代码框 · 自动选择",
	"variant:expressive-code:line-markers": "代码 · 行与范围高亮",
	"variant:expressive-code:insert-delete": "代码 · 插入与删除标记",
	"variant:expressive-code:labels": "代码 · 行标记标签",
	"variant:expressive-code:text-marker": "代码 · 文本高亮",
	"variant:expressive-code:regex-marker": "代码 · 正则高亮",
	"variant:expressive-code:diff": "代码 · 差异标记",
	"variant:expressive-code:wrap": "代码 · 换行与缩进",
	"variant:expressive-code:line-numbers": "代码 · 行号",
	"variant:expressive-code:collapse": "代码 · 可折叠行",
	"variant:expressive-code:filename-comment": "代码 · 文件名注释",
	"variant:expressive-code:ansi": "代码 · ANSI 配色",
	"html:details": "网页详情折叠",
	"html:semantic-inline": "行内网页标记",
	"html:block": "网页标记区块",
	"html:comment": "网页注释",
	"html:audio": "原生音频",
	"html:video": "原生视频",
	"mdx:imports": "组件导入",
	"mdx:exports": "导出数据",
	"mdx:expression": "行内脚本表达式",
	"mdx:jsx-block": "JSX 区块",
	"mdx:fragment": "JSX 片段",
	"mdx:map": "JSX 列表映射",
	"mdx:conditional": "JSX 条件渲染",
	"mdx:component-props": "Inkbloom 组件属性",
	"mdx:client-visible": "Svelte 岛 · 可见时加载",
	"mdx:client-load": "Svelte 岛 · 立即加载",
	"mdx:client-idle": "Svelte 岛 · 空闲时加载",
	"mdx:client-media": "Svelte 岛 · 媒体查询加载",
	"mdx:client-only": "Svelte 岛 · 仅客户端",
	"mdx:jsx-comment": "MDX 表达式注释",
	"mdx:spread-props": "JSX 展开属性",
	"mdx:named-import": "ESM 具名导入",
	"mdx:image-import": "导入本地资源",
	"mdx:astro-component": "导入 Astro 组件",
	"metadata:frontmatter": "文章元信息",
};

const descriptionsZh: Record<string, string> = {
	"basic:heading-1": "使用一级标题组织文章层级，发布页会生成对应的标题锚点。",
	"basic:heading-2": "使用二级标题划分正文小节，适合作为文章主要内容结构。",
	"basic:heading-3": "使用三级标题继续拆分小节，可与目录、阅读进度配合。",
	"basic:heading-4": "使用四级标题标记更细的层级，保持页面层次清晰。",
	"basic:heading-5": "使用五级标题表达较深的内容层级。",
	"basic:heading-6": "使用六级标题表达最深的内容层级。",
	"basic:setext-heading": "用下一行等号或短横线标记一、二级标题。",
	"basic:paragraph": "空行分隔段落，单个换行会形成软换行。",
	"basic:hard-break-spaces": "在行尾保留两个空格，使下一行强制换行。",
	"basic:hard-break-escape": "在换行前使用反斜杠，使下一行强制换行。",
	"basic:italic-star": "用星号包裹文字，表示行内斜体强调。",
	"basic:italic-underscore": "用下划线包裹文字，是行内斜体的另一种写法。",
	"basic:bold-star": "用双星号包裹文字，表示加粗强调。",
	"basic:bold-underscore": "用双下划线包裹文字，是加粗的另一种写法。",
	"basic:nested-emphasis": "粗体与斜体可以组合或互相嵌套。",
	"basic:inline-code": "用反引号保留命令、变量名等原始文本。",
	"basic:inline-code-delimiter":
		"使用更长的反引号分隔符，可以在行内显示反引号本身。",
	"basic:blockquote": "引用段落可以包含强调、列表和其他 Markdown 块。",
	"basic:nested-quote": "连续增加引用符号，可以形成多层引用。",
	"basic:unordered-0": "短横线是最常用的无序列表标记。",
	"basic:unordered-1": "星号与短横线等价，都可用于无序列表。",
	"basic:unordered-2": "加号与短横线等价，也可用于无序列表。",
	"basic:ordered-list": "用数字和句点生成有序列表，并从任意编号开始。",
	"basic:ordered-parenthesis": "有序列表也接受右括号作为编号分隔符。",
	"basic:nested-list": "将子列表缩进到父项文字下方，形成嵌套结构。",
	"basic:loose-list": "列表项中可以放置段落、引用和代码等块内容。",
	"basic:thematic-0": "使用三个或更多短横线分隔正文区块。",
	"basic:thematic-1": "使用三个或更多星号生成分隔线。",
	"basic:thematic-2": "使用三个或更多下划线生成分隔线。",
	"basic:link": "组合链接文字、地址和可选标题，创建行内链接。",
	"basic:reference-link": "把链接地址放到单独的引用定义中，正文只保留标签。",
	"basic:collapsed-link": "第二组方括号留空时，会复用链接文字作为引用标签。",
	"basic:shortcut-link": "已定义的引用标签可以直接放在方括号中使用。",
	"basic:image": "使用站点内真实图片，并为图片编写替代文字。",
	"basic:reference-image": "通过引用定义提供图片地址，适合重复使用资源。",
	"basic:linked-image": "在图片外再包一层链接，点击图片即可跳转。",
	"basic:fenced-code": "使用反引号围栏和可选语言标记代码块。",
	"basic:tilde-fence": "波浪线也是有效的围栏代码块分隔符。",
	"basic:indented-code": "行首四个空格可生成不参与解析的代码块。",
	"basic:escaping": "反斜杠可以让 Markdown 标点保持字面含义。",
	"basic:entities": "使用命名或数字字符实体显示特殊字符。",
	"gfm:table": "用表头和分隔行创建表格，Inkbloom 会补充响应式滚动。",
	"gfm:table-alignment": "在分隔行使用冒号控制左对齐、居中或右对齐。",
	"gfm:task-list": "使用方括号勾选状态创建可读的任务清单。",
	"gfm:strikethrough": "用双波浪线标记已删除或被修订的文字。",
	"gfm:angle-autolink": "用尖括号包裹网址或邮箱，自动生成链接。",
	"gfm:literal-autolink": "GFM 会自动识别裸网址、www 地址和邮箱。",
	"gfm:footnote": "脚注引用与定义配合，生成可访问的脚注区域。",
	"gfm:footnote-block": "脚注定义可以包含多个缩进段落和列表。",
	"gfm:smart-punctuation": "站点默认启用智能标点，转换弯引号、破折号和省略号。",
	"manifest:abbreviation": "使用标准缩写定义行，为正文中的术语提供完整释义。",
	"manifest:acfun": "把受限的 A 站视频编号渲染为可按需加载的视频封面。",
	"manifest:admonition":
		"用容器指令或 GitHub 警报表达提示、警告和可折叠补充内容。",
	"manifest:artplayer":
		"把经过校验的视频地址渲染为原生视频播放器，不引入客户端播放器依赖。",
	"manifest:audio-reader":
		"把音频地址渲染为紧凑的行内朗读控件，只在激活时播放。",
	"manifest:bilibili": "把受限的哔哩哔哩 BV 号渲染为可按需加载的视频封面。",
	"manifest:code-tree":
		"把多文件代码或仓库目录渲染为可折叠导航与可切换代码面板。",
	"manifest:collapse-panels":
		"把顶层列表增强为原生折叠面板，支持独立展开或手风琴模式。",
	"manifest:content-annotation":
		"用行内标签引用集中定义的补充说明，并按需显示原生浮层。",
	"manifest:expressive-code": "为代码围栏增加标题、边框、行标记、折叠和行号。",
	"manifest:fields": "把接口、组件属性或配置字段渲染成结构化参数卡片。",
	"manifest:file-tree": "把嵌套列表或终端目录输出转换为可折叠文件树。",
	"manifest:github-card":
		"按仓库名生成可访问的卡片，并按需补充 GitHub 仓库信息。",
	"manifest:image-grid": "把容器内的图片渲染为响应式画廊，并按容器隔离灯箱。",
	"manifest:image-presentation":
		"在图片替代文字中控制宽度，并把标题渲染为图注。",
	"manifest:include": "在构建时把仓库内文件、行范围或命名区域展开到当前文章。",
	"manifest:marker": "用双等号高亮正文短语，并可选择不同的语义色。",
	"manifest:math": "用美元符号分隔公式，并在构建期渲染为数学排版。",
	"manifest:mermaid": "保留可读的图表源码，并在浏览器中按需渲染为关系图。",
	"manifest:option-groups":
		"把多段 Markdown 渲染为可同步、可记忆并支持键盘的选项组。",
	"manifest:spoiler": "把行内剧透内容隐藏起来，读者操作后再显示。",
	"manifest:steps": "把单个有序列表增强为带序号导轨的步骤流程。",
	"manifest:youtube":
		"把受限的油管视频编号渲染为隐私增强、按需加载的视频封面。",
	"variant:content-annotation:multiple":
		"同一个术语可以关联多条补充说明，并按需显示原生浮层。",
	"variant:collapse-panels:plain":
		"每个折叠面板可以独立打开，适合并列的常见问题。",
	"variant:collapse-panels:expanded":
		"默认展开所有面板，适合需要先展示完整内容的场景。",
	"variant:collapse-panels:item-state":
		"在列表项内显式声明默认展开或收起状态。",
	"variant:option-groups:unsynced": "每个标签组独立记忆当前选项，互不影响。",
	"variant:option-groups:sync": "多个标签组共享当前选项，适合并列对比。",
	"variant:steps:start": "从自定义编号开始步骤流，保留真实的步骤顺序。",
	"variant:fields:required": "在字段卡片中标记必填状态和默认值。",
	"variant:fields:deprecated":
		"在字段卡片中标记弃用状态，提醒读者改用替代方案。",
	"variant:file-tree:markers": "在文件树中表达新增、删除、注释与强调标记。",
	"variant:file-tree:ascii":
		"使用 ASCII 分支线表达目录层级，保持纯文本可读性。",
	"variant:code-tree:multi-file":
		"在同一面板中组织多个文件，并切换查看各自源码。",
	"variant:include:range-open-end":
		"从指定行开始引用到文件结尾，无需手写结束行。",
	"variant:include:range-open-start":
		"从文件开头引用到指定行，适合引用文件前半段。",
	"variant:image-presentation:width-only":
		"只控制图片显示宽度，不添加可见图注。",
	"variant:image-presentation:caption-only":
		"只添加可见图注，让图片保持默认宽度。",
	"variant:image-grid:contain": "让图片完整显示在画廊单元格内，不裁切主体。",
	"variant:image-grid:columns-1": "使用单列大图展示，适合强调每个画面。",
	"variant:image-grid:columns-2": "使用两列画廊平衡画面尺寸与浏览密度。",
	"variant:image-grid:columns-3": "使用三列画廊快速浏览一组照片。",
	"variant:image-grid:columns-4":
		"使用四列画廊展示较多图片，移动端会自动收敛。",
	"variant:image-grid:columns-5": "使用五列画廊展示密集图片集合。",
	"variant:image-grid:columns-6": "使用六列画廊展示缩略图集合。",
	"variant:audio-reader:local":
		"播放投稿内已有的本地录音，避免首次进入时预加载。",
	"variant:bilibili:part": "在哔哩哔哩视频中直接指定要播放的分 P。",
	"variant:youtube:facade":
		"先显示无需第三方请求的视频封面，激活后再加载播放器。",
	"variant:acfun:facade": "先显示离线可用的视频封面，激活后再加载 A 站播放器。",
	"variant:artplayer:native":
		"使用浏览器原生视频控件，并在播放前不请求视频资源。",
	"html:details": "原生详情折叠可以包含 Markdown 内容，并保持键盘可操作。",
	"html:semantic-inline": "行内网页标记可以表达按键、下标、上标和语义强调。",
	"html:block": "站点允许经过安全流水线处理的网页标记区块。",
	"html:comment": "普通网页注释会保留在 HTML 中，但不会显示在页面上。",
	"html:audio": "使用站点已有的本地录音，并保持不预加载。",
	"html:video": "使用原生视频控件，不声称占位视频文件真实存在。",
	"mdx:imports": "通过站点原生 Astro MDX 编译器执行真实组件导入。",
	"mdx:exports": "在 MDX 模块中导出数据，供页面中的表达式和组件使用。",
	"mdx:expression": "在正文中插入真实的脚本表达式，并在构建期求值。",
	"mdx:jsx-block": "在 MDX 页面中直接编写结构化 JSX 内容。",
	"mdx:fragment": "使用 JSX 片段组织多个相邻子元素。",
	"mdx:map": "使用 JSX 列表映射批量渲染重复内容。",
	"mdx:conditional": "根据真实表达式条件决定是否渲染内容。",
	"mdx:component-props": "把属性传给站点真实存在的 Inkbloom 组件。",
	"mdx:client-visible": "组件进入视口后才加载客户端脚本。",
	"mdx:client-load": "页面加载后立即激活客户端组件。",
	"mdx:client-idle": "浏览器空闲时再激活客户端组件。",
	"mdx:client-media": "只有媒体查询匹配时才激活客户端组件。",
	"mdx:client-only": "跳过服务端输出，只在浏览器中挂载组件。",
	"mdx:jsx-comment": "在 MDX 表达式中添加不会显示的注释。",
	"mdx:spread-props": "用展开语法把一组属性传给组件。",
	"mdx:named-import": "使用模块具名导入引入真实组件或工具。",
	"mdx:image-import": "导入构建图中真实存在的本地资源。",
	"mdx:astro-component": "导入并在 MDX 中渲染真实的 Astro 组件。",
	"metadata:frontmatter":
		"文章元信息由内容集合在正文渲染前解析，不属于普通正文语法。",
};

const sectionFallbackZh: Record<SyntaxCatalogSectionId, string> = {
	basic: "标准 Markdown 排版写法，保持源码可读并在发布页原生渲染。",
	gfm: "GitHub 风格 Markdown 扩展，由站点原生解析链处理。",
	inline: "Inkbloom 原生行内增强语法，可直接用于文章正文。",
	containers: "Inkbloom 原生容器与交互组件语法。",
	code: "Inkbloom 原生代码与图表增强语法。",
	media: "Inkbloom 原生图片、音频与视频语法。",
	files: "Inkbloom 原生文件树与文件引用语法。",
	html: "由站点原生 Markdown 管线处理的网页标记。",
	mdx: "由站点原生 Astro MDX 编译器处理的组件与表达式语法。",
	metadata: "由内容集合解析的文章元信息。",
};

const familyFallbackZh: Record<string, string> = {
	abbreviation: "缩写释义",
	acfun: "A 站视频",
	admonition: "提示块",
	artplayer: "视频播放器",
	"audio-reader": "音频朗读",
	bilibili: "哔哩哔哩视频",
	"code-tree": "多文件代码树",
	"collapse-panels": "折叠面板",
	"content-annotation": "内容批注",
	"expressive-code": "代码增强",
	fields: "字段卡片",
	"file-tree": "文件树",
	"github-card": "GitHub 仓库卡片",
	"image-grid": "图片画廊",
	"image-presentation": "图片宽度与图注",
	include: "文件引用",
	marker: "荧光笔高亮",
	math: "数学公式",
	mermaid: "关系图表",
	"option-groups": "选项组",
	spoiler: "行内剧透",
	steps: "步骤流",
	youtube: "油管视频",
};

const sourceReplacementsZh: readonly (readonly [string, string])[] = [
	["Heading one", "一级标题"],
	["Heading two", "二级标题"],
	["A paragraph of text.", "一段正文。"],
	["A soft line break.", "这一行是软换行。"],
	["A second paragraph.", "第二段正文。"],
	["First line.", "第一行。"],
	["Second line.", "第二行。"],
	["A phrase with *emphasis*.", "这是一个带 *强调* 的句子。"],
	["A phrase with _emphasis_.", "这是一个带 _强调_ 的句子。"],
	["A **strong statement**.", "这是一句 **有力的陈述**。"],
	["A __strong statement__.", "这是一句 __有力的陈述__。"],
	[
		"***Strong emphasis*** and **bold with _italic_ inside**.",
		"***粗斜体强调*** 与 **包含 _斜体_ 的粗体**。",
	],
	["Use `pnpm.cmd dev` to start the site.", "使用 `pnpm.cmd dev` 启动站点。"],
	["literal backticks", "字面反引号"],
	[" in prose.", "。"],
	["A quoted paragraph.", "一段引用文字。"],
	["**Formatting** works inside quotes.", "引用中也可以使用**格式**。"],
	["A quotation inside it.", "嵌套在其中的引用。"],
	["A quotation.", "一段引用。"],
	["First item", "第一项"],
	["Second item", "第二项"],
	["Third item", "第三项"],
	["Numbered child", "编号子项"],
	["Another child", "另一个子项"],
	["Second parent", "第二个父项"],
	["  - Child", "  - 子项"],
	["- Parent", "- 父项"],
	["A second paragraph in the item.", "列表项中的第二段正文。"],
	["First section.", "第一节。"],
	["Second section.", "第二节。"],
	["Inkbloom documentation", "Inkbloom 使用文档"],
	['"About this site"', '"关于本站"'],
	["Read the [documentation][docs].", "阅读[文档][docs]。"],
	['[docs]: /about/ "Documentation"', '[docs]: /about/ "文档"'],
	["Read [documentation][].", "阅读[文档][]。"],
	["Read [documentation].", "阅读[文档]。"],
	["[documentation]: /about/", "[文档]: /about/"],
	["Local album photograph", "本地相册照片"],
	["Local photograph", "本地照片"],
	["Local image", "本地图片"],
	["First local image", "第一张本地图片"],
	["Second local image", "第二张本地图片"],
	["First image", "第一张图片"],
	["Second image", "第二张图片"],
	["A local image caption", "本地图片图注"],
	["Caption without a width token", "不带宽度参数的图注"],
	["'Hello, Inkbloom'", "'你好，Inkbloom'"],
	["'Hello'", "'你好'"],
	["\\*Not emphasis\\*", "\\*不是强调\\*"],
	["\\[not a link\\]", "\\[不是链接\\]"],
	[
		"Copyright &copy; · ampersand &amp; · Unicode &#x2665;.",
		"版权 &copy; · 与号 &amp; · Unicode 字符 &#x2665;。",
	],
	["| Name | Value |", "| 名称 | 值 |"],
	["| Theme | Inkbloom |", "| 主题 | Inkbloom |"],
	["| Rendering | Native |", "| 渲染 | 原生 |"],
	["| Left | Center | Right |", "| 左对齐 | 居中 | 右对齐 |"],
	["| Alpha | Beta | 42 |", "| 甲 | 乙 | 42 |"],
	["Read the source", "阅读源码"],
	["Write a draft", "撰写草稿"],
	["Review the preview", "检查预览"],
	["The ~~old wording~~ has been revised.", "这处~~旧措辞~~已经修订。"],
	["A statement with a footnote[^note].", "一句带脚注的陈述[^note]。"],
	["Supporting information for the statement.", "为该陈述提供补充说明。"],
	["A longer explanation[^long].", "一段较长的说明[^long]。"],
	["First paragraph.", "第一段。"],
	["Second paragraph.", "第二段。"],
	["A supporting item.", "一条补充事项。"],
	[
		'"A quoted phrase" -- a pause --- and an ellipsis...',
		"“一段引用的文字” -- 停顿 --- 以及省略号……",
	],
	['title="AcFun video"', 'title="A 站视频"'],
	['title="Example video"', 'title="示例视频"'],
	["Pronunciation sample", "发音示例"],
	['title="Bilibili video"', 'title="哔哩哔哩视频"'],
	['title="Bilibili part two"', 'title="哔哩哔哩视频第二分 P"'],
	["<button>Click</button>", "<button>点击</button>"],
	["Astro renders islands [+islands].", "Astro 将岛屿渲染为 [+islands]。"],
	[
		"Interactive components surrounded by server-rendered HTML.",
		"由服务端 HTML 包围的交互组件。",
	],
	["Description.", "字段说明。"],
	["A local image caption", "本地图片图注"],
	["Euler:", "欧拉公式："],
	["A useful note", "一条实用提示"],
	["A useful info", "一条实用信息"],
	["A useful tip", "一条实用技巧"],
	["A useful important", "一条重要提醒"],
	["A useful warning", "一条警告"],
	["A useful caution", "一条注意事项"],
	["A useful details", "一段折叠说明"],
	["A **formatted** message.", "这是一条 **带格式的** 消息。"],
	["A message with an explicit title attribute.", "这条消息使用显式标题属性。"],
	["A formatted **alert** message.", "这是一条**警报**消息。"],
	["A ==highlighted phrase==", "句子中的 ==高亮短语=="],
	[" in a sentence.", "。"],
	["A word with context", "一个带补充说明的词"],
	["First annotation.", "第一条补充说明。"],
	["Second annotation on the same term.", "同一术语的第二条补充说明。"],
	["First panel body.", "第一个面板的正文。"],
	["Second panel body.", "第二个面板的正文。"],
	["First panel", "第一个面板"],
	["Second panel", "第二个面板"],
	["Expanded body.", "默认展开的正文。"],
	["Another expanded body.", "另一段默认展开的正文。"],
	["Starts closed", "默认收起"],
	["Starts open", "默认展开"],
	["First body.", "第一个面板正文。"],
	["Second body.", "第二个面板正文。"],
	["@tab First", "@tab 第一页"],
	["First body.", "第一页正文。"],
	["@tab:active Second", "@tab:active 第二页"],
	["Second body.", "第二页正文。"],
	["Linux instructions.", "Linux 使用说明。"],
	["Windows instructions.", "Windows 使用说明。"],
	["Linux commands.", "Linux 命令。"],
	["Windows commands.", "Windows 命令。"],
	['title="Continue deployment"', 'title="继续部署"'],
	["Review configuration", "检查配置"],
	["Start the preview", "启动预览"],
	["The site title.", "站点标题。"],
	["Use the current option instead.", "请改用当前选项。"],
	['title="Source files"', 'title="源码文件"'],
	['title="Build output"', 'title="构建产物"'],
	["- ++ New.svelte # added", "- ++ New.svelte # 新增"],
	["- -- Old.svelte # removed", "- -- Old.svelte # 已删除"],
	["# important", "# 重要"],
	['title="Two files"', 'title="两个文件"'],
	['title="Example"', 'title="示例"'],
	['"Review this"', '"检查这里"'],
	['ins={"Added":2}', 'ins={"新增":2}'],
	[
		'"This is a longer line that demonstrates native Expressive Code wrapping and indentation."',
		'"这一行用于演示 Expressive Code 的原生换行与缩进。"',
	],
	["// visible", "// 可见"],
	[
		'"A code frame title inferred from a filename comment."',
		'"从文件名注释推断出的代码框标题。"',
	],
	["Red text", "红色文字"],
	["Bold text", "粗体文字"],
	["More information", "更多信息"],
	[
		"A **Markdown** paragraph separated by blank lines.",
		"由空行分隔的 **Markdown** 段落。",
	],
	[
		"Press <kbd>Ctrl</kbd> + <kbd>S</kbd>.",
		"按下 <kbd>Ctrl</kbd> + <kbd>S</kbd>。",
	],
	["Marked text", "标记文字"],
	['aria-label="Example"', 'aria-label="示例"'],
	[
		"A native <strong>HTML</strong> paragraph.",
		"一个原生 <strong>HTML</strong> 段落。",
	],
	["Visible content.", "可见内容。"],
	["An author comment.", "作者注释。"],
	["More visible content.", "更多可见内容。"],
	["Local recording", "本地录音"],
	['aria-label="Video example"', 'aria-label="视频示例"'],
	["A Inkbloom card.", "一张 Inkbloom 卡片。"],
	['export const topic = "Inkbloom";', 'export const topic = "Inkbloom";'],
	["The current topic is {topic}.", "当前主题是 {topic}。"],
	["Two plus two is {2 + 2}.", "二加二等于 {2 + 2}。"],
	["A JSX element in MDX.", "MDX 中的 JSX 元素。"],
	["A paragraph inside a fragment.", "片段中的一段正文。"],
	[
		'export const items = ["Writing", "Notes"];',
		'export const items = ["写作", "笔记"];',
	],
	["A visible note.", "一条可见说明。"],
	['label="Example switch"', 'label="示例开关"'],
	["A hydrated button", "一个已水合的按钮"],
	["Hydrate when idle", "空闲时水合"],
	['label="Desktop switch"', 'label="桌面端开关"'],
	["Client-only example", "仅客户端示例"],
	[
		"An MDX comment is a JavaScript expression, not an HTML comment.",
		"MDX 表达式注释属于脚本表达式，而不是网页注释。",
	],
	["Props from module data.", "来自模块数据的属性。"],
	["The site title is {siteConfig.title}.", "站点标题是 {siteConfig.title}。"],
	['alt="A local avatar"', 'alt="本地头像"'],
	['title="A composed page"', 'title="组合页面"'],
	["title: A new post", "title: 一篇新文章"],
	["description: A short description", "description: 一段简短描述"],
	["tags: [Writing, Notes]", "tags: [写作, 笔记]"],
	["category: Journal", "category: 日志"],
	["Post body.", "文章正文。"],
];

const notesZh: Record<string, string> = {
	include: "本地文件引用需要有效的仓库路径和文章源文件上下文。",
	"code-tree": "本地目录读取需要有效的仓库内路径。",
	"github-card": "服务端链接始终可读；原生增强会请求 GitHub 元数据。",
	acfun: "默认只渲染无外部请求的离线封面，激活后再加载 A 站播放器。",
	bilibili: "默认只渲染无外部请求的离线封面，激活后再加载哔哩哔哩播放器。",
	youtube: "默认只渲染无外部请求的离线封面，激活后再加载隐私增强播放器。",
	artplayer: "示例视频地址是占位符，请在正式文章中替换为真实文件。",
};

const sourceOverridesZh: Record<string, string> = {
	"gfm:angle-autolink":
		"自动链接：<https://example.com> 与 <writer@example.com>",
	"gfm:literal-autolink":
		"裸网址：https://example.com · www.example.com · writer@example.com",
	"manifest:expressive-code:0":
		'```js title="app.js" ins={2} collapse={4-8} showLineNumbers\n// 应用已启用\nconst app = true\n```',
	"manifest:file-tree:0":
		':::file-tree{title="源码目录"}\n- src/\n  - index.ts\n:::',
	"manifest:file-tree:1":
		'```file-tree title="构建产物" icon="simple"\ndist\n└── index.html\n```',
	"manifest:github-card:0": '仓库卡片：\n\n::github{repo="Self-Command/inkbloom"}',
	"manifest:include:0":
		"<!-- 引用仓库中的示例文件 -->\n<!-- @include: src/content/snippets/include-example.md -->",
	"manifest:include:1":
		"<!-- 引用示例文件的第 1 至 4 行 -->\n<!-- @include: src/content/snippets/include-example.md{1-4} -->",
	"manifest:include:2":
		"<!-- 引用示例文件的公开接口区域 -->\n<!-- @include: src/content/snippets/include-example.md#public-api -->",
	"manifest:math:1": "质能方程：\n\n$\nE = mc^2\n$",
	"manifest:mermaid:0": "```mermaid\nflowchart LR\n  A[开始] --> B[结束]\n```",
	"manifest:youtube:0": '::youtube{id="5gIf0_xpFPI" title="油管视频示例"}',
	"variant:include:range-open-end":
		"<!-- 引用示例文件第 5 行至结尾 -->\n<!-- @include: src/content/snippets/include-example.md{5-} -->",
	"variant:include:range-open-start":
		"<!-- 引用示例文件开头至第 4 行 -->\n<!-- @include: src/content/snippets/include-example.md{-4} -->",
	"variant:youtube:facade":
		'::youtube{id="5gIf0_xpFPI" title="油管视频示例" preload="none"}',
	"variant:artplayer:native":
		'::artplayer{src="/videos/example.mp4" title="本地视频源" preload="none"}',
	"variant:expressive-code:line-markers":
		"```js {1,3-4}\n// 高亮第 1 行和第 3 至 4 行\nconst first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\n```",
	"variant:expressive-code:insert-delete":
		"```js del={1} ins={2} mark={3}\n// 演示删除、插入与标记\nconst value = false;\nconst value = true;\nconsole.log(value);\n```",
	"variant:expressive-code:text-marker":
		'```js "message" ins="Hello" del="Goodbye"\n// 高亮消息文本\nconst message = "Hello";\n// Goodbye\n```',
	"variant:expressive-code:regex-marker":
		'```ts /ye[sp]/\n// 高亮 yes 和 yep\nconsole.log("yes, yep");\n```',
	"variant:expressive-code:diff":
		'代码差异：\n\n```diff lang="js"\n- const value = false;\n+ const value = true;\n```',
	"variant:expressive-code:line-numbers":
		"```ts showLineNumbers startLineNumber=12\n// 行号从 12 开始\nconst first = 1;\nconst second = 2;\n```",
	"mdx:component-props":
		'import Badge from "@components/atoms/display/Badge.svelte";\n\n<p>组件属性示例。</p>\n\n<Badge content="3" />',
};

export function syntaxSourceForLang(
	entry: SyntaxCatalogEntry,
	lang: string,
): string {
	if (!chinese(lang)) return entry.source;
	let source = entry.source;
	for (const [search, replacement] of sourceReplacementsZh)
		source = source.replaceAll(search, replacement);
	source = source.replace(/Heading ([1-6])/g, (_, level: string) => {
		return (
			["一级标题", "二级标题", "三级标题", "四级标题", "五级标题", "六级标题"][
				Number(level) - 1
			] ?? `标题 ${level}`
		);
	});
	source = sourceOverridesZh[entry.id] ?? source;
	return source;
}

export function syntaxDisplayNotes(
	entry: SyntaxCatalogEntry,
	lang: string,
): string | undefined {
	if (!entry.previewNotes) return undefined;
	if (!chinese(lang)) return entry.previewNotes;
	if (entry.manifestId && notesZh[entry.manifestId])
		return notesZh[entry.manifestId];
	return "此示例由 Inkbloom 原生渲染管线生成。";
}

function variantDescription(entry: SyntaxCatalogEntry): string {
	if (entry.id.startsWith("variant:marker:"))
		return "用双等号高亮正文短语，并选择适合内容的语义色。";
	if (entry.id.startsWith("variant:admonition:alert-"))
		return "使用 GitHub 警报语法表达需要读者注意的提示信息。";
	if (entry.id.startsWith("variant:admonition:"))
		return "使用原生提示容器组织提示标题和可折叠的补充内容。";
	if (entry.id.startsWith("variant:expressive-code:"))
		return "通过代码围栏元数据控制标题、边框、标记、换行与折叠。";
	if (entry.id.startsWith("variant:image-grid:"))
		return "调整图片画廊的列数或填充方式，并保持原生灯箱行为。";
	if (entry.id.startsWith("variant:image-presentation:"))
		return "控制单张图片的宽度和图注呈现方式。";
	return "";
}

export function syntaxDisplayName(
	entry: SyntaxCatalogEntry,
	lang: string,
): string {
	if (!chinese(lang)) return entry.name;
	return (
		namesZh[entry.id] ??
		(entry.manifestId
			? `${familyFallbackZh[entry.manifestId] ?? "Inkbloom"} · 示例`
			: null) ??
		`${sectionFallbackZh[entry.section]}示例`
	);
}

export function hasCuratedChineseSyntaxName(
	entry: SyntaxCatalogEntry,
): boolean {
	return Object.hasOwn(namesZh, entry.id);
}

export function syntaxDisplayDescription(
	entry: SyntaxCatalogEntry,
	lang: string,
): string {
	if (!chinese(lang)) return entry.description;
	const direct = descriptionsZh[entry.id];
	if (direct) return direct;
	const variant = variantDescription(entry);
	if (variant) return variant;
	if (entry.manifestId && descriptionsZh[`manifest:${entry.manifestId}`])
		return descriptionsZh[`manifest:${entry.manifestId}`];
	if (usesCjk(entry.description)) return entry.description;
	return sectionFallbackZh[entry.section];
}

export function syntaxFormatLabel(
	entry: SyntaxCatalogEntry,
	lang: string,
): string {
	if (!chinese(lang)) return entry.format.toUpperCase();
	if (entry.section === "metadata") return "元数据";
	return entry.format === "mdx" ? "MDX 组件" : "标准文档";
}

export function syntaxSearchText(
	entry: SyntaxCatalogEntry,
	lang: string,
): string {
	return `${syntaxDisplayName(entry, lang)} ${syntaxDisplayDescription(entry, lang)} ${entry.name} ${entry.id} ${entry.manifestId ?? ""} ${syntaxSourceForLang(entry, lang)}`;
}

export const chineseSyntaxNameCount: number = Object.keys(namesZh).length;
