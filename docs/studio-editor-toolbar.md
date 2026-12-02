# 写作台编辑器工具栏与 AI

Inkbloom 继续使用 CodeMirror 6 作为源码编辑器。没有切换到 TipTap/ProseMirror
富文本模型，因为 Inkbloom 的 183 条 Markdown/MDX 扩展、frontmatter、MDX JSX、
指令和原生 Astro 预览都必须保持原始源码语义。

## 设计调研

主工具栏完整移植自 **Tencent Cherry Markdown 0.11.14**：

- 源码：<https://github.com/Tencent/cherry-markdown>
- Commit：`4155c2a00e9033e5904bce2c081274de935fffd9`
- 许可证：Apache-2.0
- 保留：`Toolbar` / `ToolbarRight` / `MenuBase` / `HookCenter` 的紧凑图标栏、
  下拉菜单、搜索面板、分组、hover/active、快捷键和“更多”交互
- 不引入：Cherry 编辑器内核、Lute、Cherry 预览器或不可被 Inkbloom 渲染的私有语法
- 适配声明：`src/components/organisms/affine-studio/donors/cherry-markdown/`

候选比较：

- [Vditor](https://github.com/Vanessa219/vditor)：36+ 项 Markdown 工具栏、工具栏子菜单和选区操作；
- [MDXEditor](https://github.com/mdx-editor/editor)：Markdown/MDX 编辑器的命令栏分组；
- [Plate](https://github.com/udecode/plate)：编辑器 AI command menu、上下文命令、流式状态和接受/放弃交互；
- Cherry 是唯一原生使用 CodeMirror 6 且工具栏、菜单、搜索和边框交互都足够完整的候选。

## 格式工具栏

独立格式栏位于文档操作栏下方，使用 Cherry 的 `cherry-toolbar` /
`cherry-toolbar-button` / `cherry-dropdown` 信息架构。桌面端完整展示；
移动端隐藏次要按钮并通过 `更多` 菜单访问，不使用旧版换行堆叠。

- 撤销、重做；
- 正文/H1-H6；
- 粗体、斜体、删除线、行内代码、高亮；
- 引用、无序列表、有序列表、任务列表；
- 插入菜单：链接、媒体库、视频、音频、6×6 表格选择器、代码块语言网格、
  脚注、分隔线、提示块、折叠面板、选项组、步骤流、字段卡片、Mermaid 和
  Inkbloom 语法手册；
- `全部语法（实时目录数量）` 命令面板从 `syntaxCatalog` 直接生成，支持中文搜索和完整插入；
- 媒体库与 Inkbloom 语法手册各自还有工具栏一键入口；
- 查找/替换和编辑器 AI 保持为独立工具，不在主工具栏常驻输入表单。

所有按钮只插入或切换 Markdown 源码。链接直接插入可编辑占位文本，表格用
尺寸网格插入，代码块先选语言再插入围栏。旧版主工具栏中的图片属性表单已删除，
工具栏不再要求填写 URL、Alt、图注或宽度。

增强命令还包括：

- `Ctrl/Cmd+F` 查找、`Ctrl/Cmd+H` 替换，支持区分大小写、上一个/下一个、单次替换和全部替换；
- 代码围栏语言网格，覆盖项目常用语言、PowerShell、Python 和 Mermaid；
- 光标位于 Markdown 表格时，可插入/删除行、插入/删除列、切换表头行和设置列对齐；
- 选区 Bubble 完整移植 Cherry 的紧凑格式栏，包含粗体、斜体、下划线、删除线、
  行内代码、高亮、引用和 AI；
- 在编辑器中粘贴或拖入图片会读取真实媒体接口，自动匹配文档已有相册或使用首个本地相册，上传后插入服务端返回的路径；
- 底部显示中英文混合字数与阅读时间。

快捷键：

| 快捷键 | 操作 |
| --- | --- |
| `Mod/Ctrl+B` | 粗体 |
| `Mod/Ctrl+I` | 斜体 |
| `Mod/Ctrl+Shift+X` | 删除线 |
| `Mod/Ctrl+E` | 行内代码 |
| `Mod/Ctrl+K` | 插入链接占位 |
| `Mod/Ctrl+F` | 查找 |
| `Mod/Ctrl+H` | 替换 |
| `Mod/Ctrl+J` | 编辑器 AI |
| `Mod/Ctrl+S` | 保存本地草稿 |

所有命令直接插入/替换 Markdown 源码，不经过 HTML 中转。

## 显示模式

编辑器提供 Obsidian 三模式：实时预览、源代码、阅读。分屏已彻底移除。
实现与来源见 [`studio-editor-modes.md`](./studio-editor-modes.md)。

## 编辑器 AI

选中文字后出现单个 AI 入口。点击后打开 Plate 风格的 AI command menu，
不再展开自绘的常驻功能区：

- `Mod/Ctrl+J`、工具栏 AI 和选区 AI 使用同一个命令面；
- 输入框同时用于搜索操作和执行自定义指令；
- 选区/整篇上下文可在菜单内切换；
- 命令按“润色与编辑”“生成内容”分组；
- 语气和翻译使用二级命令列表。

命令包括润色、修正语法与拼写、改写、简化语言、继续写、总结、翻译、精简、
扩写、生成大纲、解释正文、编辑点评、添加少量表情、调整语气、修复 Inkbloom
语法和自定义指令。语气可选专业、亲切、自信、生动、学术和简洁。

AI 建议支持真实 SSE 流式生成、停止、重试、复制、插入、替换和放弃。结果可在
Inkbloom 原生渲染预览、逐行 diff 和 Markdown 源文之间切换；文档在请求后发生
变化时禁止应用旧结果。编辑器 AI 不携带 Workspace 文件工具。

语法上下文采用 always index + auto-attached + retrieved + output guard 四层，
完整设计见 [`studio-ai-syntax-context.md`](./studio-ai-syntax-context.md)。

## 主题

工具栏、下拉、插入网格、语言网格、表格选择器、搜索、选区 Bubble 和 diff 只使用
Inkbloom/AFFiNE 语义变量：
`--surface`、`--on-surface`、`--primary`、`--primary-container`、
`--outline-variant`、`--m3e-elevation-*`、`--m3e-type-*` 以及站点字体。
明暗主题切换时不维护第二套调色板。

## 验证

```powershell
pnpm.cmd exec playwright test tests/site/affine-editor.spec.ts --trace off
```

覆盖原始 Markdown 工具栏往返、标题/列表/表格/链接、撤销重做、媒体库与语法
手册入口、完整语法命令面板、AI command menu、选区/整篇切换、检索型语法卡、
原生预览、diff、流式停止/重试、粘贴图片上传、查找替换、代码语言、表格行列
操作，以及 390px 下“更多”菜单、完整语法面板和气泡工具栏。
