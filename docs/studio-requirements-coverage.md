# Inkbloom 写作台需求覆盖审计

审计快照：2026-11-30。状态含义：**PASS** = 已实现并有运行/测试证据；**PARTIAL** = 有可用实现但存在明确边界；**MISSING** = 尚未实现。

| 用户要求 | 状态 | 证据与边界 |
| --- | --- | --- |
| Git CMS 写作台 | PASS | 已接入真实本地 Git 文件/提交/差异读取；写作台发布面板支持保存到工作区、选择性提交和显式推送，带 HEAD/hash 冲突保护。 |
| 顶部菜单进入写作台 | PASS | `src/components/organisms/TopAppBar.astro` 在 DEV 环境提供写作台按钮。 |
| 内容、数据、文件、历史、设置独立页面 | PASS | `/studio/`、`/studio/data/`、`/studio/write/`、`/studio/files/`、`/studio/history/`、`/studio/settings/` 均为真实路由，不使用抽屉。 |
| 编辑器全宽全高、标题在编辑器内 | PASS | 由 CodeMirror 单一文档承载首行 H1；`affine-editor.spec.ts` 覆盖无外部重复标题。 |
| 所有 Inkbloom Markdown/MDX 语法 | PASS | 语法目录从 `src/plugins/markdown/manifest.json` 派生；当前审计 183 条、23 家族、34 manifest form，全部声明原生预览。 |
| 语法中文名称、说明和示例 | PASS | `syntax-localization.ts` 覆盖 183 个稳定 ID；`tests/studio-syntax-localization.test.mjs` 校验每条均有中文名称、说明、示例和预览备注。 |
| 侧边语法手册 + 快捷插入 | PASS | 写作页右侧语法栏支持分类、中文搜索、hover/focus 原生预览、加号/双击插入；插入后保留侧栏便于连续写作。 |
| 全屏语法库入口 | PASS | 侧栏“全屏”切换到完整 183 卡片语法库，共享同一 catalog 和 `/__studio/preview/`。 |
| 斜杠命令展示全部语法并预览 | PASS | `/` 菜单读取同一目录，支持中文检索、方向键、Enter/Tab、原生 iframe 预览。 |
| 原生预览走 Inkbloom 渲染层 | PASS | Markdown、MDX、frontmatter 均通过站点实际 Markdown/Astro MDX 管线；没有第二套 Markdown/MDX 渲染器。 |
| 写作页内嵌完整 AI 聊天侧栏 | PASS | 写作页挂载完整 LibreChat；侧栏把当前文稿写入隐藏 `promptPrefix` 并可选携带选区。桌面独立右栏，移动端替换画布。 |
| LibreChat 完整功能 | PASS | 保留 LibreChat 原生会话、项目、附件、Artifacts、模型、MCP、Agent、提示词、设置、流式和移动端布局。 |
| LibreChat 中文界面 | PASS | 完整补齐 zh-Hans 当前 4122 个 UI key；技术标识保留。 |
| AI 对工作区文件的增删查改 | PASS | 真实 stdio MCP 九工具：list/read/search/create/write/patch/rename/delete/restore；`tests/studio-mcp-stdio.test.mjs` 逐个执行并通过，真实 LibreChat 对话另行验证模型可调用 `list_files`。 |
| 编辑器内部独立 AI | PASS | 选区/全文、改写、续写、摘要、翻译、精简、扩写、大纲、语法修复、自定义指令、停止/重试/插入/替换；编辑器模式不携带工作区文件工具。 |
| 编辑器完整工具栏与润色/改写 | PASS | 20 项 Markdown 格式操作、H1-H6、三种列表、链接/表格/图片/代码块、撤销重做；选区 AI 浮层、润色/改写/扩写/精简/语法/语气/自定义指令、diff 与旧选区保护。 |
| 主题、字体跟随 Inkbloom | PASS | 写作台、文件/历史、语法预览和 LibreChat 消费 Inkbloom 语义色/字体；LibreChat 根主题由宿主 postMessage 同步。 |
| 移动端自适应 | PASS | 390px 下内容/写作/数据/LibreChat/文件/历史/设置均有测试和无横向溢出检查；移动端独立页面不使用抽屉导航正文。 |
| 文件页从成熟项目完整移植 | PASS | 基于 Payload CMS 3 admin（MIT）的 List/FileManager 结构：仓库树、筛选、列表/网格、文件检查器、原生 Markdown 预览、源码/Raw/下载、回写作台；支持新建文本文件、完整路径重命名/移动、可恢复删除和回收站恢复。 |
| 历史页从成熟项目完整移植 | PASS | 基于 Payload CMS 3 的 Versions/Version Compare/Field Diff：40 条近期提交、作者/关键词筛选、父提交对比、逐文件 diff；允许在 diff 预览后恢复单文件历史版本，绝不 reset 分支。 |
| 文件与历史全宽页面 | PASS | 两页在独立 Studio 路由内占满内容区，桌面和移动端均验证。 |
| 本地媒体选择与 Markdown 插入 | PASS | `/__studio/media/` 扫描真实公开图片；媒体库支持相册/搜索/缩略图、插入正文、设置封面和复制路径。受限批量上传只接受真实图片、固定相册和 16 MB/5000 万像素上限；支持逐文件进度、alt/title/tags、`photoOrder` 排序；图片与整个相册都可移入回收站并恢复。 |
| 多内容集合读取与内容中心 | PASS | 内容中心按文章、动态、系列、页面切换，读取真实 22/6/2 个文件及 about 页面；写作链接携带 `kind`，非文章内容不再伪造文章 H1。 |
| 四类内容新建与生命周期 | PASS | 内容中心可按固定集合模板新建文章/动态/系列/页面；支持 hash 保护的 basename 重命名、可恢复删除与回收站恢复。真实文件冒烟已确认新页面可在写作台打开。 |
| 写作台扩展架构 | PASS | `studio-modules.ts` 注册 27 个真实模块，区分 writer/data/config/asset/derived，声明 source path、route 和真实读写能力。 |
| Inkbloom 功能审计 | PASS | `docs/studio-feature-audit.md` 覆盖动态、番剧、友链、相册、罗盘等，区分内置、配置、独立模块和不应进入写作台的能力。 |
| 文章 frontmatter/CMS 属性 | PASS | `post-metadata.ts` 与写作台属性面板支持置顶、日期、摘要、封面、系列、评论、加密、永久链接、别名、语言、许可证、首页隐藏正文等；未知字段保留。 |
| 站点与运营配置 CMS | PASS | `/studio/settings/` 提供 19 个主分区、30 个固定配置域，含 11 个页面模块域与 5 个交互/字体域；支持 LLMs、Umami、文章/列表/版权/Permalink/页脚、导航/社交/FAB/分类数组编排。最小差异补丁、SHA-256 冲突保护、YAML 注释/未知字段保留、Permalink 安全校验、原子写入、content sync 失败回滚，全部全中文并跟随 Inkbloom 主题。 |
| 安全边界 | PASS | 预览 nonce/CSP、loopback Host/Origin 校验、工作区密钥路径排除、SVG/点击劫持/CORS 防护已审计并测试。 |
| 生产部署边界 | PASS | 生产构建不生成 `/studio/` 和作者源码；DEV-only 路由、LibreChat、MCP 与模型配置不进入静态产物。 |
| Git 提交与推送 | PASS | 已实现本地发布闭环：selected-path commit、无 force push、upstream 显式确认、本机凭据、临时 bare remote 测试；UI 不伪造成功状态。 |
| 动态/系列/关于页专用字段编辑器 | PASS | 动态支持状态、置顶、发布时间、地点、mood、标签、图片列表和加密；系列支持 title/defaultCategory/status/description；页面支持可选 title/description。四类内容均保留未知字段、按 kind 序列化并进入 Git 发布，不把文章字段或 H1 套到其他集合。 |
| 结构化数据表单（友链/项目/技能等） | PASS | `/studio/data/` 覆盖 7 个真实模块：模块导航、记录列表、schema 表单、嵌套数组、新增/删除/排序/搜索、hash 冲突和移动端；后端通过固定 source path、AST 数组替换、类型校验与原子写入安全回写。 |

## 最终边界

- Git 数据读取、文件浏览、Markdown 预览和历史差距是真实的；写作台已支持本地 Git 保存/选择性提交/显式推送，但不会替用户自动推送远端。
- 图片/相册管理已进入独立媒体界面，包含批量上传、照片元数据与顺序；永久清除、番剧外部同步和评论审核仍不应塞进 Markdown 编辑器。
- 分类、标签、系列索引、搜索和 RSS/Atom 是派生输出，不建立第二份可编辑真相。
- `/studio/` 只用于本地开发；不要把 `4321/3080/27017` 暴露到公网。
