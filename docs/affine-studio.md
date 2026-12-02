# Inkbloom 写作台与 AI 工作区

启动：在仓库根目录运行 `pnpm dev`，它会同时启动 Astro、内部 LibreChat 和本地 MongoDB；打开
`http://127.0.0.1:4321/studio/`。用户不需要直接访问或管理 `3080/27017`。
`pnpm studio:ai` 只保留为 AI 服务的独立诊断/维护命令。写作台只在本地开发环境注册；
生产构建不会生成 `/studio/` 页面、作者源码、AI 应用或文件工具接口。

## 页面

| 路由 | 内容 |
| --- | --- |
| `/studio/` | 当前仓库内容、搜索、分类与状态筛选、排序、列表/网格、选择与分页 |
| `/studio/data/` | 独立结构化数据工作台：友链、项目、技能、设备、游戏、时间线、站点罗盘的 schema 表单与安全写回 |
| `/studio/write/` | CodeMirror 单一全宽文档，首行标题与正文共同编辑；Obsidian 实时预览/源代码/阅读三模式；本地草稿、导出、侧边语法手册、全屏语法库、编辑器 AI |
| `/studio/ai/` | 完整 LibreChat 应用，全屏挂载 |
| `/studio/files/` | Payload CMS 风格文件工作台：仓库树、类型筛选、列表/网格、原生预览、元数据与回写作台入口 |
| `/studio/history/` | Payload CMS 风格版本历史：作者/关键词筛选、提交前后对比、变更文件与真实 Git diff |
| `/studio/settings/` | 浏览器偏好与真实站点 CMS：站点信息、个人资料、顶部导航、侧边栏、公告、评论、音乐、发布源码和内容模型 |

内容、数据、写作、AI、文件、历史、设置都是真实 Astro 路由。写作页的 AI 侧栏不是抽屉：它在桌面端占据独立右侧区域，在移动端替换编辑画布；再次点击工具栏 AI 按钮即可关闭。首次加载 LibreChat 时面板会显示 Inkbloom 主题的连接状态，不会裸露空白 iframe。语法手册同样是独立的右侧工作区，可连续预览和插入；侧栏内的“全屏”进入完整语法卡库，移动端则替换编辑画布。

内容中心读取四类真实内容：文章、动态、系列和 `content/spec` 页面。文章继续使用首行 H1；动态、系列和页面按各自 frontmatter/正文约定打开，不再由编辑器凭空插入文章标题。属性面板会按 kind 显示动态、系列或页面专用字段，并在保存和 Git 发布前写回对应的 frontmatter。

`/studio/data/` 不把 TypeScript 数组当自由文本编辑。7 个模块使用固定 schema 和固定源码路径；保存时校验字段、URL/路径、数值范围、重复键和当前 SHA-256，再通过 TypeScript AST 只替换数据数组。未知字段会保留，hash 冲突会拒绝覆盖。详见 [`studio-data-workspace.md`](./studio-data-workspace.md)。

写作工具栏还提供完整 Markdown 格式栏、本地媒体库和“发布到 Git”。格式栏包含撤销/重做、标题、行内格式、列表、链接、表格、代码块、脚注和 Inkbloom 语法入口；选中文字会出现润色/改写/扩写/精简 AI 浮层。媒体库可浏览、受限上传、维护相册元数据和封面，并把图片或整个相册移入可恢复回收站。发布面板区分保存到工作区、选择性提交和显式推送，使用本机 Git 凭据，不存 Token、不 force push。工具栏与 AI 细节见 [`studio-editor-toolbar.md`](./studio-editor-toolbar.md)。

设置页直接编辑内容仓的 `config/site.yaml`、`profile.yaml`、`nav-bar.yaml`、`sidebar.yaml`、`announcement.yaml`、`comment.yaml` 和 `music.yaml`。保存只提交差异补丁，后端校验固定域和字段、依赖 SHA-256 防止覆盖冲突、保留 YAML 注释与未知字段，并在原子替换后调用现有 content sync。UI 继承 Inkbloom 字体和明暗主题；详细契约见 [`studio-site-settings.md`](./studio-site-settings.md)。

## AI 架构

工作区 AI 完整移植 **LibreChat v0.8.9**（MIT，上游提交 `4700c44`），位于 `tools/librechat/`。没有重画聊天界面：会话、项目、搜索、模型选择、附件、Artifacts、MCP、Agent、提示词、设置、停止/重试/编辑、Markdown 渲染、浅色/深色和移动端布局全部来自 LibreChat。Inkbloom 只增加嵌入适配、中文语言包、主题桥接和当前文稿上下文；默认模型规格直接装备“Inkbloom 工作区”MCP，不需要用户自己创建 Agent。

`pnpm studio:ai` 启动：

- LibreChat：`http://127.0.0.1:3080`
- MongoDB：`127.0.0.1:27017`，数据隔离在 `tools/librechat/.data/`
- Workspace MCP：由 LibreChat 以受限 stdio 子进程启动，不开放新端口

本地配置：

- `tools/librechat/librechat.yaml`：DeepSeek 自定义端点、默认“Inkbloom 写作助理”模型规格、MCP 与界面限制。
- `tools/librechat/.env`：模型密钥、Mongo、JWT、CSP 等本地秘密，已由 LibreChat `.gitignore` 排除。
- `.studio-ai/librechat-account.json`：本地账号凭据，已被根目录 `.gitignore` 的 `.studio-ai/` 规则排除。

首次切换供应商时，在 `tools/librechat/` 内运行 `npm install`。修改 LibreChat 的
`@librechat/chat` 后先运行 `npm run build:chat`，再运行 `npm run build:client`；回到仓库根目录
重新运行 `pnpm dev` 即可。启动脚本会检测 3080 是否还是旧入口并自动重启内部服务。
LibreChat 仍由上游自己构建，不在根 `pnpm` workspace 中混装。

嵌入协议位于 `src/components/organisms/affine-studio/librechat-theme.ts` 与 `tools/librechat/client/src/inkbloomEmbed.ts`：

- 明暗模式、M3 语义色、Inkbloom 字体和中文语言实时传入 iframe。
- iframe 主机名跟随宿主：`localhost` 对 `localhost:3080`，`127.0.0.1` 对 `127.0.0.1:3080`，避免 SameSite Strict 导致登录丢失。
- 中文翻译覆盖 LibreChat 当前全部 4122 个 UI key，保留占位符和 HTML 结构。

### 工作区 MCP 工具

LibreChat 使用自身原生 MCP 客户端连接 Inkbloom Workspace。工具来自现有 `createWorkspaceTools`：

`list_files`、`read_file`、`search_files`、`create_file`、`write_file`、`apply_file_patch`、`rename_file`、`delete_file`、`restore_file`。

路径限定在项目内，排除 Git 内部数据、依赖、构建产物、研究副本和符号链接；文字读取/修改上限 1 MB。写入要求最新文件散列；模糊或多处匹配的补丁被拒绝。删除将单个文件移入忽略的 `.studio-trash/`，返回可恢复 ID。没有 shell 执行、永久删除或 Git 提交/推送工具。

### 写作侧边聊天

写作页工具栏的 AI 按钮打开同一 LibreChat。打开时把当前编辑器文档放到会话的隐藏 `promptPrefix`，有选区时同时带上 `current-selection.md`；正文不会重复出现在聊天气泡里。上下文使用明确分隔标记，更新时替换旧快照而不是无限追加，并限制为 60,000 字符。主题、字体、Logo 和暗色模式跟随写作台；侧栏自带模型、MCP、附件、Artifacts、会话和设置能力。

编辑器内的“AI”检查器仍独立保留：选区/整篇上下文、改写、续写、摘要、翻译、精简、扩写、大纲、Inkbloom 语法修复和自定义指令；生成结果支持停止、重试、复制、插入、替换和放弃，内容变化后拒绝应用旧结果。`mode: editor` 不携带文件工具。

## 文件和历史

文件页与历史页采用 **Payload CMS 3（MIT）** 的后台结构，而不是 GitHub 克隆或自绘后台。文件页移植 `ListHeader + Table + FileManager`：仓库树、文件类型筛选、列表/网格切换、右侧文件检查器、源码/预览切换、Raw/复制/下载和元数据。历史页移植 `Versions + Version compare + Field diff`：版本表、作者筛选、提交前后对比、变更文件列表和逐文件统一 diff。界面只消费 Inkbloom 语义色、字体、圆角和明暗主题，不使用第二套配色。

Git 数据来自 `studio-git.ts`：真实 HEAD、分支、tracked 与未跟踪文件、最近 40 条提交、父提交和 patch；不是示例数据。文件页通过 `studio-content-ops.ts` 新建文本文件、重命名/移动、移入回收站和恢复；历史页可从单个提交恢复一个文件，但不会 reset 分支或改动其他文件。Markdown/MDX 文件直接进入 Inkbloom 原生预览，四类内容文件可一键回到写作台；作者按稳定码点排序，避免 SSR/浏览器 hydration 顺序漂移。

文件写入、回收站恢复和历史单文件恢复均为显式操作并带 hash 冲突保护；写作台工具栏的“发布到 Git”提供独立的保存、选择性提交和显式推送面板。发布不会使用 force push，不保存凭据，且每次提交/推送都校验当前 HEAD。历史 diff 会在文件内容超出适配器上限时明确标记截断。

Payload 源码映射：

- `packages/ui/src/views/List/index.tsx`、`elements/ListHeader/index.tsx`、`elements/Table/index.tsx` — 文件表头、搜索、筛选和列表/网格。
- `packages/ui/src/elements/FileManager/*` — 文件检查器、预览/源码、元数据和操作区。
- `packages/ui/src/views/Versions/index.tsx`、`views/Version/Default/index.tsx`、`views/Version/SelectComparison/index.tsx`、`elements/FieldDiffContainer/index.tsx` — 版本列表、前后版本对比和逐文件 diff。

上游：<https://github.com/payloadcms/payload>。许可证全文见 `src/components/organisms/affine-studio/LICENSE.payload`。

## 来源与许可

- AFFiNE 前端固定于 `92fa91066c50a46dda955417de9ab2e27569ed9b`，用于工作区壳、写作页、按钮/输入/菜单/侧栏和设置几何；MIT 许可在 `src/components/molecules/affine/LICENSE.affine`。
- Payload CMS 3 的后台结构与交互用于文件/版本页面；MIT 许可全文保留在 `src/components/organisms/affine-studio/LICENSE.payload`，代码注释标明上游文件路径。
- LibreChat 固定于 `4700c44`（v0.8.9）；MIT `LICENSE` 保留在 `tools/librechat/`。

## 原生预览与语法

Markdown 预览使用 `createSiteMarkdownProcessor()`、同一份 Expressive Code 配置和插件，以及 Inkbloom 原生 CSS、字体和 `initMarkdownRuntime()`。图片占位符通过 Astro `getImage` 解析；嵌套文档的路径来自仓库清单。预览 iframe 跟随主窗口的原生主题变量。

MDX 通过内存模块交给已注册的 Astro/MDX/Svelte 编译链，保留 imports、expressions、JSX 与客户端组件指令；没有另写解析器模拟 JSX。斜杠菜单包含全部 183 个语法示例，支持中文分组、中文名称/说明检索、鼠标悬停、方向键/Enter/Tab、原生渲染预览和插入。侧边手册与全屏库共用同一目录和同一原生预览端点；中文环境下示例正文也通过 `syntaxSourceForLang()` 本地化，技术指令、路径和组件名保持原样。语法图库的事实范围与验证见 [`affine-syntax-audit.md`](./affine-syntax-audit.md)，中文化与功能边界见 [`studio-syntax-zh-audit.md`](./studio-syntax-zh-audit.md) 与 [`studio-feature-audit.md`](./studio-feature-audit.md)。

## 验证与边界

- `tests/site/affine-librechat.spec.ts`：全屏高度、宿主中文与主题继承、深色同步、移动端无横向溢出、写作侧栏挂载。
- `tests/site/affine-editor.spec.ts`、`affine-syntax.spec.ts`：编辑器、斜杠菜单键盘插入、183 语法、原生 MDX 预览。
- `tests/site/affine-data.spec.ts`：7 个结构化数据模块、嵌套编辑、响应式、主题与只读 GET 契约。
- `tests/site/affine-lifecycle.spec.ts`：四类内容新建、内容/文件回收站、文件重命名、历史单文件恢复、390px 和恶意 Origin。
- `tests/site/affine-cms.spec.ts`：Payload 文件/历史、真实 Git 数据、原生预览、版本对比、移动端、浅深色与 WCAG 2 AA。
- `node --test tests/studio-workspace.test.mjs tests/studio-ai-http.test.mjs tests/studio-data.test.mjs`：真实文件工具、工具调用循环、编辑器 AI 无工具边界和结构化数据 AST 写回。

真实 DeepSeek 流式回复、工作区 MCP 读文件、写作侧栏当前文稿问答、编辑器 AI 12 个动作均已在本机实测；验收记录见 [`studio-ai-live-qa.md`](./studio-ai-live-qa.md)。Git 推送沿用本机 Git 凭据，项目不会保存 Token。写作台只面向本地开发，尚未配置生产部署，也不应把 `4321/3080/27017` 暴露到公网。
