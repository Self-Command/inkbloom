# Inkbloom Studio 全站 UI/UX 审计

审计日期：2026-11-30
仓库快照：`main` / `971ddd4` + 当前未提交工作区
审计范围：`/studio/` 的内容、数据、写作、AI、文件、历史、设置，以及顶栏入口、全局导航、搜索、媒体、发布、生命周期弹窗和语法/AI 侧栏
审计方式：只读代码与样式审查、现有视觉 QA 截图对照、现有自动化用例审查。没有启动服务、运行测试或修改业务代码。

> 当前工作区有多个代理并行更新，行号以本报告生成时为准。
> 旧截图可能落后于当前代码，因此本报告以当前源码为主证据，截图只用于理解视觉层级。

## 一、结论

当前 Studio 已经具备企业级写作台的主体能力：独立路由、AFFiNE 语义主题、Payload 文件/历史结构、完整的 Chat UI donor、真实 Inkbloom Markdown/MDX 渲染和内嵌侧栏。

但还不能称为“企业级完成态”。本轮确认了 3 个应优先阻断发布的体验问题：

1. **斜杠命令菜单会遮住正在输入的 `/` 与当前行。** 根因不是样式尺寸，而是定位算法在下方空间不足时把菜单向上钳制，却没有把编辑光标当作不可覆盖区域。
2. **全屏 `/studio/ai/` 在当前源码中会永久透明。** iframe 默认 `opacity: 0`，只有 `.is-ready` 类能显示，但 `ChatUiView` 从未设置该类。
3. **相册编辑没有未保存保护。** 切换相册、新建相册、关闭媒体库都会静默丢弃相册元数据、封面选择、照片信息和排序。

此外，移动端全局导航存在“当前页面在可视区外”、搜索入口消失；AI 有两个独立配置体系；工具栏把“插入语法”和“编辑对象属性”混在一起；多个表单的错误只在页面底部出现。这些都是下一轮设计必须统一解决的系统性问题。

## 二、严重级别

| 级别 | 定义 |
| --- | --- |
| P0 | 阻断核心任务、导致页面不可用、静默数据丢失，或直接违反当前用户验收要求 |
| P1 | 显著增加操作成本、误导用户、移动端/无障碍明显不合格，发布前应修复 |
| P2 | 一致性、可发现性、文案、反馈和细节质量问题 |
| P3 | 可选优化，不阻断发布 |

## 三、P0：发布阻断

### UX-001 斜杠命令菜单会覆盖编辑光标与 `/query`

证据：

- `src/components/organisms/affine-studio/SlashCommandMenu.tsx:247-270` 只根据光标矩形计算 `left/top`。
- 下方只按 `below >= 240` 判断“放得下”，随后用 `Math.min(rect.bottom + 6, viewportBottom - height - 12)` 向上钳制。被钳制后的菜单可以越过光标行，直接覆盖 `/query`。
- 移动端 `SlashCommandMenu.tsx:263-265` 永远贴近底部放置，最大高度为 `72%` 视觉视口；当前行位于下方 72% 时必然被覆盖。
- `src/components/organisms/affine-studio/editor-adapter.ts:916-929` 只传 `coordsAtPos(selection.head)` 的单点矩形，没有当前行、`/query` 范围或光标保护区域。
- 菜单固定宽 664px，列表 300px，预览占剩余空间；移动端又保留 148px 预览，见 `slash-command.css:3`、`slash-command.css:8`。

影响：

- 用户看不到自己正在输入的命令和当前正文，产生“输入被吞掉”的错觉。
- 菜单选择、预览、插入的反馈与光标位置脱节，长文档尤其明显。
- 现有测试只断言菜单不越出视口，没有断言菜单与光标不相交，见 `tests/site/affine-editor.spec.ts:639-666`。

建议方案：

- 使用 `Floating UI` 的 `offset + flip + shift + size + autoUpdate` 模式，或移植 BlockNote `SuggestionMenuController`、TipTap `Suggestion`、AFFiNE slash menu 的定位组合。
- 锚点应是“当前行 + `/query` 范围”的联合矩形，而不是仅光标点。
- 下方空间不足时只允许翻转或压缩菜单高度，**禁止向锚点方向钳制后覆盖锚点**。
- 桌面预览可保留在右侧；空间不足时把预览折叠到列表下方或详情侧栏。
- 移动端不要同时展示完整列表和大预览。推荐以下二选一：
  - 命令面板拥有自己的搜索输入框，`/` 只负责打开命令面版；
  - 或保留编辑器输入，但把当前行滚动到命令面版上方的安全区，并让预览折叠为可展开块。
- 使用 `visualViewport` 处理软键盘、缩放和 `dvh`，不要只监听 `window.resize`。
- 回归验收必须同时验证：
  - 菜单矩形与当前行/光标矩形不相交；
  - `/query` 始终完整可见；
  - 上下方向键切换时菜单不跳动，预览不闪烁；
  - 1440、1024、390 和短视口（例如 390×520）均通过。

### UX-002 全屏 AI 页面在当前源码中不可见

证据：

- `src/components/organisms/affine-studio/chatui-view.css:4` 把 iframe 初始设为 `opacity: 0`。
- `chatui-view.css:5` 只有 `.as-chatui-frame.is-ready > iframe` 才设为 `opacity: 1`。
- `src/components/organisms/affine-studio/ChatUiView.tsx:51-57` 始终渲染 `<div className="as-chatui-frame">`，没有根据 `ready` 写入 `is-ready`。
- `ready` 只控制 `<p>Inkbloom AI</p>` 是否卸载，无法改变 iframe 透明度。
- 对照实现 `ChatUiPanel.tsx:91` 正确使用了 `${ready ? "is-ready" : "is-loading"}`。
- 现有测试 `tests/site/affine-chatui.spec.ts:6-18` 只检查 iframe 的 `body` 可见和尺寸，Playwright 不会把 `opacity: 0` 判为不可见，因此未捕获此问题。

影响：

- 首次加载完成后，加载文案消失了，但聊天窗口仍然透明，页面呈现为空白。
- 用户无法继续使用工作区 AI，属于核心入口不可用。

建议方案：

- 复用 `ChatUiPanel` 的 ready/theme-applied 状态机：只有主题应用回执后才加 `is-ready`。
- 验收必须读取 computed style，确认 iframe 最终 `opacity === 1`，而不是只检查 DOM 可见。
- 加载页至少包含中文状态、8 秒慢加载提示和真正可用的重连按钮。
- 当前 `ChatUiPanel.tsx:104-109` 的“重新连接”通过跨域 `contentWindow.location.reload()` 实现；Chat UI 在 `127.0.0.1:3011`，宿主在另一端口，跨域访问会抛 `SecurityError`。应改为 iframe `src` cache-bust 或受控 `postMessage` 重连协议。

### UX-003 相册编辑未保存内容会静默丢失

证据：

- `src/components/organisms/affine-studio/MediaLibrary.tsx:243-266` 没有 `albumDirty`、`uploadDirty` 或关闭守卫状态。
- `MediaLibrary.tsx:592-603` 的 `openAlbum`、`beginAlbum` 会直接用另一个相册或空草稿覆盖当前 `albumDraft`，没有确认。
- `MediaLibrary.tsx:869-904` 的 Esc 与关闭按钮直接调用 `onClose()`，不会提示未保存修改。
- 相册元数据保存与照片元数据/排序保存是两个独立动作：`saveAlbum()` 从 `MediaLibrary.tsx:622` 开始，`savePhotoMetadata()` 从 `MediaLibrary.tsx:809` 开始。
- 保存相册后只显示“相册元数据已更新”，不会提示照片信息仍有未保存修改。

影响：

- 用户在长表单中修改标题、说明、封面、密码、照片 alt/title/tags、排序后，仅切换相册或关闭弹窗就会丢失全部修改。
- 用户可能以为点击“保存相册”已经保存整页，但照片字段是另一份草稿。

建议方案：

- 引入统一 dirty 模型：`albumMetaDirty`、`photoMetaDirty`、`uploadQueueDirty`。
- 切换相册、新建相册、关闭弹窗、按 Esc、关闭浏览器均走同一个 `useUnsavedGuard`。
- 使用 Inkbloom/AFFiNE 风格的三选一对话框：“保存并继续 / 放弃修改 / 取消”。
- 把相册元数据和照片信息明确分成两个保存作用域，并显示“本区域有未保存修改”。
- 移动端提供 sticky 保存栏，避免长表单必须滚回顶部。

## 四、P1：高优先级体验缺口

### UX-004 移动端全局导航会丢失当前位置，并隐藏搜索/新建/站点入口

证据：

- `src/components/organisms/affine-studio/studio.css:9` 在 700px 以下隐藏 `.as-sidebar-tools`、`.as-sidebar-section`、`.as-sidebar-bottom`。
- 因此 `StudioApp.tsx:142-160` 的搜索与新建、`StudioApp.tsx:207-242` 的仓库、返回站点和帮助入口在移动端都消失。
- 导航条本身变为横向滚动 `overflow:auto`，但 `StudioApp.tsx:164-173` 没有把 active MenuItem 自动滚入可视区，也没有边缘渐隐或滚动按钮。
- 390px 截图显示 `/studio/settings/` 的 active 项在可视区之外；用户看不到自己当前所在页面。

影响：

- 手机用户无法直接搜索内容，也无法快速新建。
- 从 Studio 返回公开站点或查看帮助只能猜浏览器手势。
- 设置、历史等排在右侧的目的地没有可发现性。

建议方案：

- 移动端保留一个显式搜索图标，打开现有命令面板，不要依赖 Ctrl+K。
- active tab 加载后进行 `scrollIntoView({ inline: "center" })`，并保留左右边缘渐隐/滚动按钮。
- 将“新建”提升为各页面主操作；写作页提供新建文档菜单，不再要求先回内容页。
- 保留一个可见的“返回站点”入口，例如 workspace 菜单或顶栏返回按钮。
- 不要把“页面导航”做成抽屉；可以改为固定底部标签栏、可滚动顶部标签或自适应二级导航，但当前页面和全局主入口必须始终可见。

### UX-005 AI 入口、配置与上下文没有形成清晰的信息架构

证据：

- AI 同时存在于全局导航 `StudioApp.tsx:44-45`、全局头部 `StudioApp.tsx:260-265`、写作页文档栏 `WriteView.tsx:935-942`、Markdown 工具栏 `MarkdownToolbar.tsx:812-880`、检查器 AI tab `WriteView.tsx:1122-1128`、选区浮层 `WriteView.tsx:2001-2011` 和全屏 `/studio/ai/`。
- 编辑器 AI 的配置写入 `sessionStorage`，见 `src/utils/studio-ai.ts:22-50`。
- Chat UI 的模型配置写入本机 `.studio-ai/chatui.json`，见 `src/integration/studio-chatui.ts:18`，并有“刷新模型”能力。
- 两套 AI 使用不同存储位置、不同模型来源和不同生命周期，但界面没有解释它们的边界。
- 写作侧 Chat UI 只在挂载时发送一次附件，`ChatUiPanel.tsx:35-55` 用 `contextSent.current` 阻止后续更新。用户继续改稿后，AI 仍持有打开侧栏时的旧快照。
- 侧栏没有显示“已附带当前文档/选区”的状态，也没有“同步最新内容”按钮。

影响：

- 用户不知道哪个 AI 可以操作整个工作区，哪个只改当前选区。
- 用户可能已经配置 Chat UI，但编辑器 AI 仍提示未连接。
- 用户会误以为侧栏 AI 正在读取最新正文，实际回答基于旧上下文。

建议方案：

- 把 AI 明确分成三个作用域：
  - “工作区助手”：跨文件检索、增删查改、长会话，使用 Chat UI；
  - “文档助手”：当前文档的问答、续写、摘要、审阅；
  - “选区指令”：润色、改写、翻译、语法修复。
- 全局只保留一个工作区助手入口；写作页只保留一个文档助手入口和一个选区浮层，检查器不要再复制入口。
- 统一凭据与模型配置，或至少在同一设置页展示两组配置状态和“测试连接”。
- 侧栏顶部显示上下文 chip：`当前文档 · 已同步`、`选区 128 字`、最后同步时间；提供“同步最新”操作。
- 每次发送消息前允许用户选择是否携带最新文档或选区，并明确是否包含密码/加密内容。

### UX-006 工具栏把“插入语法”和“编辑当前对象”混为一体

证据：

- `src/components/organisms/affine-studio/MarkdownToolbar.tsx:474-622` 的“插入”菜单本应只插入语法，却包含“图片属性”入口。
- `MarkdownToolbar.tsx:625-792` 在同一个插入菜单内放入表格增删行/列、对齐、表头切换等上下文编辑操作。
- `MarkdownToolbar.tsx:1007-1100` 又用模态框编辑图片 URL、alt、title、宽度。
- 同一个图片工作流同时存在媒体库按钮、插入菜单中的媒体、图片属性表单和正文内 Markdown；用户无法判断从哪里开始。

影响：

- “插入”动作和“修改已选对象”动作的心智模型冲突。
- 菜单位置和上下文不稳定；表格操作只有在光标位于表格内时才有意义，却仍出现在全局插入菜单。
- 工具栏层级过深，移动端需要多层弹层。

建议方案：

- “插入”菜单只保留会写入新语法的命令：链接、图片、表格、代码块、脚注、分隔线、Inkbloom 语法库。
- 光标位于表格内时，显示上下文表格工具条；离开表格即消失。
- 选中图片时，显示图片浮动工具条或独立“图片设置”popover；不要从插入菜单进入编辑表单。
- 参考 TipTap BubbleMenu/FloatingMenu、BlockNote contextual toolbar、Vditor 的格式栏分组，但最终控件仍使用 AFFiNE/Inkbloom 结构。
- 菜单必须支持 APG 的 roving focus、方向键、Home/End、Esc 关闭并将焦点还给触发按钮；当前只有 `role="menu"`，没有完整键盘行为，见 `MarkdownToolbar.tsx:197-210`、`348-364`、`488-623`。

### UX-007 内容中心的筛选重置和批量选择行为不真实

证据：

- `ContentView.tsx:196-200` 的 `clearFilters()` 只清空 query、status 和 page，没有清空 `category` 与 `kind`。因此空状态的“清除筛选”可能仍然没有结果。
- 选择状态可以跨页码、跨筛选保留，`ContentView.tsx:177-195` 没有在筛选条件变化时清理隐藏选择。
- `ContentView.tsx:216-222` 只取第一个被选文档；`ContentView.tsx:365-406` 虽然显示“已选择 N 项”，但打开、重命名、删除都只作用于单项。

影响：

- 用户点击“清除筛选”后仍看不到文档，误以为功能坏了。
- 多选看起来支持批量，实际没有批量发布、导出、移动或删除，且可能操作到当前不可见的项目。

建议方案：

- 提供明确的筛选 chip 列表和“全部清除”；所有筛选进入一个 reducer 或筛选对象，避免漏字段。
- 多选后只展示真正支持批量的动作；若暂时不做批量操作，改为单一选择模式。
- 选择栏显示当前筛选下的数量，并列出因筛选隐藏的选择项，不允许隐式操作不可见项目。
- 参考 Payload List 的 selection 与 bulk actions；批量删除必须是可恢复操作并显示影响清单。

### UX-008 表单错误只在全局/底部出现，缺少字段定位

证据：

- 数据页 `DataWorkspace.tsx:243-262` 的 `draftIsValid()` 只返回 boolean；保存失败时 `DataWorkspace.tsx:558-561` 只显示一条通用错误。
- 数据字段本身没有 `aria-invalid`、字段错误文本或错误定位，见 `DataWorkspace.tsx:282-370`。
- 设置页 `SettingsView.tsx:880-887` 只保存第一条验证信息，错误最终渲染在页面底部 `SettingsView.tsx:1547-1560`。
- 写作页元数据错误仅在打开“属性”检查器时显示，`WriteView.tsx:1169-1178`；保存失败时主工具栏只显示“无法保存草稿”，不指出字段。
- 相册只给一条“相册 ID 和标题不能为空”，`MediaLibrary.tsx:622-626`。

影响：

- 长表单中用户不知道哪个字段错误，尤其在 30 个设置域、对象数组和长元数据表单中。
- 键盘和读屏用户无法从错误摘要跳到具体控件。

建议方案：

- 建立统一校验结果：字段级 `errors[field]`、section 级摘要、页面级错误摘要。
- 输入控件设置 `aria-invalid`、`aria-describedby`；保存失败后滚动并聚焦第一个错误字段。
- 错误摘要提供可点击锚点，显示错误数量，并在修正后即时消失。
- 参考 Payload 字段验证、React Hook Form 错误关联、Material 3 error text 模式。

### UX-009 破坏性操作仍使用原生 `confirm`，成功后全页刷新

证据：

- 原生确认：
  - `ContentView.tsx:224-237`
  - `FilesView.tsx:479-493`
  - `DataWorkspace.tsx:628`、`:690`、`:729`、`:773`
  - `MediaLibrary.tsx:532-566`、`:686-717`
  - `SettingsView.tsx:948-980`
- 成功后整页刷新：
  - `ContentView.tsx:230`、`:616`、`:624`
  - `FilesView.tsx:485`、`:1004`
  - `HistoryView.tsx:434`
  - `SettingsView.tsx:980`

影响：

- 原生对话框不继承 Inkbloom 主题、字体与可访问性，视觉上像另一个应用。
- 刷新会丢失筛选、滚动、分页、选中状态和焦点。
- 用户看不到稳定的成功/失败状态，只能依赖短暂的底部文案。

建议方案：

- 统一使用 AFFiNE/Material 3 风格的确认对话框：对象名、影响范围、是否可恢复、明确动词按钮。
- 删除后提供可恢复 toast 和“撤销”；不要立即刷新页面。
- 用本地状态或路由 revalidation 更新列表，保留筛选与滚动位置。
- 失败状态贴近操作位置，并通过 `role="alert"` 公告。

### UX-010 文件页状态文案互相矛盾，且空态/错误态不完整

证据：

- 页头徽标使用“本地可写” `FilesView.tsx:506`，底部却固定显示“只读本地 Git 仓库” `FilesView.tsx:788`。
- 文件读取失败只显示错误，没有重试按钮，`FilesView.tsx:908-912`。
- 列表视图为空时有空态 `FilesView.tsx:739-745`；网格视图为空时没有对应空态，`FilesView.tsx:747-785` 会直接留下空网格。
- 检查器一行堆叠预览/源码切换、打开写作台、复制、Raw、重命名、删除、下载和移动端返回，`FilesView.tsx:820-898`，动作层级不清晰。

影响：

- 用户无法判断文件到底能不能编辑、删除或提交。
- 网络/读取失败后只能重新选择文件，缺少明确的恢复路径。
- 网格视图空结果没有解释，用户不知道是筛选无结果还是加载失败。

建议方案：

- 明确三层状态：
  - “可在写作台编辑”；
  - “文件操作会写入工作区”；
  - “提交/推送必须进入发布面板”。
- 页头与页脚使用同一状态来源，禁止相反文案。
- 错误态提供“重试读取”和“以源码下载”两个动作。
- 列表/网格共用 empty/error/loading 组件。
- 检查器动作分组：主操作、只读操作、危险操作；下载/复制/Raw 放进“更多”菜单，删除与重命名不紧邻。

### UX-011 设置页导航过载，移动端和深链接上下文弱

证据：

- `SettingsView.tsx:1028-1124` 平铺 19 个主分区；每项没有分组、搜索、最近使用或状态标记。
- 当前分区只存在 React state，`SettingsView.tsx:664`，没有 URL/hash 持久化；刷新后回到“外观”。
- 移动端 CSS `settings.css:895-935` 把 19 项压成单行横向滚动，active 项不会自动滚入视口。
- 页面同时存在全局 Studio 导航与设置内部导航；桌面最窄有效内容前出现两层侧栏。
- 设置中的“发布”展示静态“未连接”和源码预览，`SettingsView.tsx:1414-1484`，与真实发布面板状态没有同步。

影响：

- 用户很难找到某个配置域，也无法分享或返回具体设置页。
- 在 390px 下，19 个横向 tab 超出屏幕且没有可发现性。
- “发布设置”和文档内的发布面板像两个不同系统。

建议方案：

- 将 19 项分组为 4-5 个一级组：站点、内容、互动、资产、高级/发布。
- 桌面保留单层内部导航；移动端改为可搜索的选择器或二级导航，不要 19 个 tab 平铺。
- active section 写入 URL（例如 `?section=navigation` 或 hash），支持深链接、前进/后退和刷新恢复。
- 每个 section 提供 dirty 标记和摘要。
- 发布设置改为真实 Git 远端、upstream、凭据与最近发布状态，或明确链接到发布面板，不展示静态占位。

### UX-012 写作侧 Chat UI 没有移动端返回路径，并缺少断线/慢加载闭环

证据：

- 移动端打开侧聊后，正文被隐藏，`write.css:110`。
- Chat UI 侧栏本身没有宿主级“返回文档”按钮，`WriteView.tsx:1065-1077` 只渲染 donor。
- 全屏 AI 断线时没有最终错误态；`ChatUiView.tsx:54` 只有一段纯文本。
- 侧栏慢加载后的重连按钮跨域访问 iframe `location`，`ChatUiPanel.tsx:104-109`。

影响：

- 用户进入聊天后不知道如何回到编辑器，只能猜测工具栏图标。
- Chat UI 服务未启动、端口变化或加载超时时，页面可能长期空白或无限加载。

建议方案：

- 移动端侧栏顶部增加宿主级返回按钮和当前文档标题。
- 提供明确的“连接中 / 正在应用主题 / 已连接 / 连接失败”状态。
- 断线时展示端口、启动命令、配置位置和“重新加载 iframe”动作，不暴露密钥。
- 使用 iframe `src` 变更重载，避免跨域 `contentWindow.location`。

### UX-013 历史页只读取 40 条提交，缺少继续加载与定位

证据：

- `src/integration/studio-git.ts:60-64` 固定 `log -40`。
- `HistoryView.tsx:245-259` 只对当前 40 条做前端过滤，没有“加载更多”、日期范围或提交校验。
- URL 中传入不存在的 `commit` 时，页面退回列表但不说明该提交不可用。

影响：

- 需要追踪较早变更时无法进入历史。
- 用户无法判断“没有结果”是因为确实没有，还是因为只扫描了最近 40 条。

建议方案：

- 历史页使用服务端分页或“加载更多”，显示已加载范围和总数（如可获得）。
- 提供日期范围、作者、路径和“仅当前文件”筛选。
- 无效 commit 显示可恢复错误，并保留返回最近提交的入口。

## 五、P2：一致性与体验细节

| ID | 问题 | 证据 | 影响与建议 |
| --- | --- | --- | --- |
| UX-014 | 设置中仍有可见英文选项 | `SiteConfigSections.tsx:218-228`、`:522-527`、`:865-874`、`:944-945`、`:2130-2133` 的 palette、texture、animation、progress style、music type 等仍为 `Vibrant`、`Ken Burns`、`Playlist` 等 | 非技术品牌名应提供中文显示；内部值保持英文。建议建立 enum label 映射与完整度测试。 |
| UX-015 | 文件检查器把原始 kind 直接显示成英文 | `FilesView.tsx:816` 显示 `markdown/config/image/code` | 改为“Markdown/配置/图片/代码”，原始值留给 `title` 或开发信息。 |
| UX-016 | “收藏”并不是收藏 | `StudioApp.tsx:175-188` 直接取文档前 3 条 | 改名“最近文档”，或实现真正的 pin/favorite 持久化。 |
| UX-017 | 全局搜索实际只搜文档标题和标签 | `StudioApp.tsx:114-120` 只检索 `title/tags`，最多 8 条 | 要么把界面称为“搜索内容”，要么升级为命令面板，覆盖文件、页面、设置和动作。 |
| UX-018 | 全屏语法库入口需要两次点击 | 先打开侧栏，再点 `as-syntax-expand`，`WriteView.tsx:889-903`、`SyntaxLibrary.tsx:365-373` | 已满足能力要求，但可增加直接“全屏语法库”入口；二入口需使用同一数据与预览。 |
| UX-019 | 数据页筛选后编辑区可能仍显示被筛掉的项目 | `DataWorkspace.tsx:651-660` 生成 `filtered`，但 `:662` 仍从完整 `items` 取 `selected` | 让编辑区跟随筛选选中项，或在顶部显示“当前编辑项不在筛选结果中”。 |
| UX-020 | 历史页恢复按钮忙碌文案错误 | `LifecycleDialogs.tsx:657` 在恢复过程中使用 `lifecycleRenaming` | 改为“正在恢复…”，并增加该状态测试。 |
| UX-021 | 历史对比显示内部词 `root` | `HistoryView.tsx:323` | 面向用户改为“初始提交 / 无父提交”。 |
| UX-022 | 发布面板缺少显式步骤和未提交提醒 | `PublishPanel.tsx:295-418` 同时展示保存、提交、推送三块；推送按钮不解释只推送已提交内容 | 改为“保存到工作区 → 选择文件并提交 → 推送”的 stepper/状态条；当前有未提交文件时，在推送区显示明确提示。 |
| UX-023 | 媒体缩略图单击即插入并关闭 | `MediaLibrary.tsx:1594-1601` 单击预览调用 `choose(asset, "insert")`，`:393-396` 立即 `onClose()` | 浏览与管理场景应单击选中/预览，底部明确“插入”；如果作为选择器，请把管理模式拆出去。 |
| UX-024 | 媒体错误使用 `role="status"` | `MediaLibrary.tsx:990-1001` 成功与错误都使用 status | 错误应 `role="alert"`，成功可用 status；上传进度需单独状态区域。 |
| UX-025 | 多处 aria-live 范围过大 | `MediaLibrary.tsx:1125` 包裹整块媒体滚动区；`SyntaxLibrary.tsx:422-425` 包裹整个预览区块 | 只对简短状态消息使用 live region，避免读屏重复朗读大块内容。 |
| UX-026 | 移动端字号偏小 | `data-workspace.css` 多处 9-10px，`cms-file-history.css` 多处 9-10px | 触屏次要信息建议不低于 11-12px，并保证 44px 可点区域；大屏保持紧凑可以接受。 |
| UX-027 | 移动端多条顶部栏叠加 | `studio.css:9` 的工作区行、导航行、全局页头，再叠加各页面标题/工具栏 | 写作页 390px 在进入编辑区前消耗约 200-250px。建议把全局 breadcrumb 与页面标题合并，减少重复 chrome。 |
| UX-028 | 顶栏入口只有图标，无可见名称 | `src/components/organisms/TopAppBar.astro:90` | 作为写作台入口可发现性不足；建议提供“写作台”文字或首个访问提示，至少 DEV 环境明确显示。 |

## 六、逐页审计摘要

| 页面 | 做得好的部分 | 主要问题 | 关联 |
| --- | --- | --- | --- |
| 全局 Studio 外壳 | 独立路由清晰，未把页面做成抽屉；skip link、语义 token、reduced-motion 已具备 | 移动端 active 导航不可见；搜索/新建/站点入口消失；页面 chrome 过厚；AI 入口过多 | UX-004、UX-005、UX-017、UX-027 |
| 内容中心 | AFFiNE explorer 结构清晰，列表/网格、分页、状态和新建入口完整 | “清除筛选”漏字段；多选与单项操作不一致；删除确认和刷新破坏上下文 | UX-007、UX-008、UX-009 |
| 写作台 | 编辑器占满剩余空间，标题在文档内；原生预览、语法侧栏、保存草稿和发布分离真实 | 斜杠菜单遮挡；工具栏语义混杂；AI 配置分裂；错误不定位；移动端侧聊无返回 | UX-001、UX-005、UX-006、UX-008、UX-012 |
| 语法手册 | 183 条语法同源，中文搜索、原生预览、侧栏/全屏共享目录 | 分类条在窄屏横向隐藏；列表 listbox 键盘语义不完整；全屏入口两步 | UX-006、UX-018、UX-025 |
| 数据工作台 | 7 个真实模块、三栏结构、hash 冲突与未保存离开保护 | 校验没有字段定位；搜索后编辑对象可能不在结果中；对象数组长表单缺少折叠 | UX-008、UX-019 |
| 文件页 | Payload 三栏结构、目录树、类型筛选、原生 Markdown 预览和受控写入 | 可写/只读文案矛盾；读取错误无重试；网格空态缺失；动作密度高 | UX-009、UX-010 |
| 历史页 | Payload versions/diff 信息完整，单文件恢复有预检和 hash 保护 | 只读 40 条；无分页；无效 commit 无解释；恢复文案错误 | UX-009、UX-013、UX-020、UX-021 |
| 设置页 | 30 个域、最小补丁、hash 冲突保护、源码路径可见 | 19 项平铺、无深链接、移动端横向过载；错误只在底部；发布设置为静态占位；可见英文选项 | UX-008、UX-011、UX-014 |
| 媒体库 | 批量上传、相册元数据、封面、照片元数据/排序、回收站完整 | 未保存数据可丢失；管理和选择模式混杂；两个保存作用域不明确；错误语义不当 | UX-003、UX-009、UX-023、UX-024 |
| 发布面板 | 保存、选择路径、提交、显式 upstream、无 force push，安全边界清楚 | 三步流程没有视觉分段；未提交/未保存状态提醒不足；缺少 diff 预审 | UX-022 |
| Chat UI | 完整 donor 功能、真实 provider、工作区工具、主题桥接、桌面侧栏 | 全屏页面透明；侧聊上下文只发送一次；移动端无返回；两套 AI 配置 | UX-002、UX-005、UX-012 |
| 顶栏与预览层 | 只读预览走原生 Inkbloom 渲染；主题变量回传完整 | 顶栏入口只有图标；预览失败时部分场景没有重试 | UX-028 |

## 七、跨切面设计问题

### 1. 状态设计不是一套

同一个产品里同时存在：

- 页面级 spinner、骨架屏和纯文本加载；
- 顶部 status、底部 status、toast、固定 footer；
- `role="status"` 兼顾成功与错误；
- 原生 confirm 和自定义 dialog；
- 局部更新与整页刷新。

建议建立统一状态组件库：

- `LoadingState`：骨架 + 中文说明 + 慢加载提示；
- `EmptyState`：为什么为空 + 恢复动作；
- `ErrorState`：原因 + 重试 + 回退；
- `InlineError`：字段级；
- `Toast`：短暂成功/撤销；
- `ConfirmDialog`：危险操作；
- `SaveBar`：dirty/saving/saved/conflict 状态。

### 2. 桌面与移动不是同一套导航模型

桌面是全局侧栏 + 页面内部侧栏；移动端变成两三条横向 tab。建议：

- 统一“全局目的地”和“页面内分区”两层概念；
- 移动端 active 项自动可见；
- 页面内部导航可使用 segmented control 或 select，避免 19 项横滑；
- 所有全局入口（搜索、新建、返回站点）在手机上有对等入口。

### 3. 反馈必须贴近操作

复制、删除、恢复、保存、冲突的反馈不应统一落在页脚。应出现在：

- 触发按钮附近；
- 页面级 live region；
- 操作过的对象附近；
- 可撤销 toast。

### 4. 主题继承基本正确

Studio CSS 未发现硬编码十六进制/RGB 主题色，整体使用 `--surface`、`--on-surface`、`--outline-variant`、`--primary` 和 `--m3e-*`。剩余风险集中在：

- Chat UI donor 内部的 Tailwind 中性色阶；
- 外部 Artifacts iframe；
- 全屏 AI 加载遮罩和 iframe 的可见性状态；
- 少量硬编码字号造成触屏可读性偏低。

### 5. 无障碍不是只做 aria 标签

当前有 skip link、focus-visible、focus trap（原生 dialog）和部分 live region，但仍需：

- menu/listbox 键盘模型；
- tablist 的 Arrow/Home/End 与 `aria-controls`；
- 错误与字段关联；
- 焦点恢复；
- active 导航滚入可视区；
- 触屏至少 44px 点击区域；
- 通过软键盘打开状态下的布局测试。

## 八、可工作的基线

以下能力在本轮审计中没有发现需要推翻的结构性问题：

- 独立页面路由，内容/数据/写作/文件/历史/设置不是抽屉；
- 写作标题在 CodeMirror 文档内，没有外置标题压住正文；
- 所有 Inkbloom 语法通过同一 catalog，侧栏、全屏和斜杠菜单共享；
- 预览统一走 `/__studio/preview/` 和原生 Markdown/MDX 管线；
- 编辑器 AI 具备流式、停止、重试、diff、hunk 应用与旧快照保护；
- 文件/历史基于 Payload 结构，历史恢复有 hash 保护；
- 设置写回使用最小 patch 和 hash 冲突保护；
- 媒体上传、格式/尺寸校验、相册和回收站均为真实实现；
- Studio 主样式使用 Inkbloom/AFFiNE 语义 token，没有第二套主题；
- 移动端写作、语法、文件、历史、设置、数据和媒体都有 390px 基础布局与无横向溢出测试。

## 九、给调研代理的成熟方案参考

不要在下一阶段重新发明布局，优先研究以下开源实现中的具体组件：

### 斜杠菜单与定位

- **BlockNote**：`SuggestionMenuController`、默认 slash menu、Floating UI 定位和键盘选择；
- **TipTap**：`Suggestion` 扩展与官方 slash command 示例，重点是 range 替换与 popover 生命周期；
- **AFFiNE BlockSuite**：现有 donor 的 slash menu popover、分组、hover 预览和键盘行为；
- **Floating UI**：`offset`、`flip`、`shift`、`size`、`autoUpdate`，用于解决锚点碰撞；
- **Material 3 / WAI-ARIA APG**：menu、listbox、combobox 的键盘与焦点规范。

需要输出的设计不是“换一个菜单皮肤”，而是完整的 placement/overflow/safe-area 规则。

### 工具栏

- **TipTap BubbleMenu/FloatingMenu**：选中文本/图片/表格时的上下文工具；
- **BlockNote FormattingToolbar**：分组、紧凑图标、链接/颜色/对齐的二级 popover；
- **Vditor**：Markdown 原生工具的完整覆盖；
- **MDXEditor**：raw Markdown 与格式化控制并存的组织方式。

必须保留 Inkbloom 的原始 Markdown 语义，不引入第二套富文本真相。

### 文件、历史、批量操作

- **Payload CMS**：列表选择、bulk edit、字段验证、版本比较、文档编辑与发布状态；
- **GitHub Primer / GitHub 文件历史**：路径面包屑、提交上下文、行级 diff、responsive table；
- **Directus**：字段级验证和集合编辑的可访问性组织。

文件页的状态文案、批量动作和移动端空态/错误态应作为一次完整重构，不要零散补按钮。

### 设置与导航

- **AFFiNE Settings**：单层侧边导航、setting group、section header；
- **Linear Settings**：搜索设置、分组与深链接；
- **Notion Settings**：移动端列表式入口与返回路径。

19 个域必须分组，不能靠横向滚动承载。

### AI

- 继续保留 **HuggingFace Chat UI** 的会话、附件、Artifacts、MCP、模型设置；
- 研究 **LibreChat** 的模型/凭据设置分区和连接测试；
- 研究 **Open WebUI** 的模型发现、服务状态和错误恢复；
- 研究 **Notion AI / AFFiNE AI** 的“当前文档/选区/工作区”作用域提示；
- 研究 AI 侧栏的上下文 chip 与“同步最新内容”交互。

不允许再出现第二套聊天 UI 或第二套 AI 配置真相。

### 表单与反馈

- **Payload**：字段级错误和保存状态；
- **Material 3**：error text、snackbar、dialog、menu 的可访问性；
- **GitHub Primer**：危险操作、撤销和状态反馈；
- **AFFiNE**：setting row、dirty/saved 状态与紧凑表单。

## 十、建议的设计规则

下一阶段设计方案应至少明确以下规则：

### 布局

- 页面分为全局导航、页面标题、页面工具、内容四个稳定层级；移动端合并重复标题。
- 写作页编辑器保持全宽/全高；任何侧栏都是真实布局列，不是覆盖正文的抽屉。
- 移动端打开侧栏后必须有宿主级返回按钮，不能只依赖工具栏图标。

### 菜单

- 所有浮层必须有 anchor、placement、flip、shift、size、collision padding、focus return。
- 命令菜单与上下文工具栏分开。
- 菜单键盘行为遵循 APG；点击外部和 Esc 关闭。

### 状态

- 每个异步动作必须有 loading、success、empty、error、retry 五态中的必要部分。
- 破坏性动作必须使用统一确认对话框和可恢复反馈。
- 不准用整页刷新代替局部更新，除非是明确的页面切换。

### 表单

- 字段级错误、页面摘要和焦点定位三件套。
- dirty 必须可查询、可阻止离开、可保存/放弃。
- 同一个实体不能拆成多个互不知情的保存按钮。

### 响应式

- 390px 下无横向页面溢出只是底线，还要验证：
  - active 导航可见；
  - 主操作可见；
  - 软键盘打开后输入框和光标可见；
  - 触控目标不少于 44px；
  - 菜单不覆盖正在输入的行。

### 本地化

- 自然语言全部中文；
- API、Markdown、MDX、Git、MCP、组件名和文件路径可以保留英文；
- 枚举显示名必须走映射，不能直接渲染内部值；
- zh_TW 需独立术语表，不能长期复用简体。

## 十一、回归测试缺口

现有测试覆盖“元素存在、数量正确、不超出视口”，但没有覆盖以下真实用户体验：

1. 斜杠菜单与 `.cm-cursor`/当前行是否相交；
2. 菜单定位在编辑器底部、滚动中间、短视口和软键盘场景；
3. 全屏 Chat UI iframe 最终 `opacity` 是否为 1；
4. AI 服务断开后是否出现错误与可用的重连；
5. 侧聊上下文是否在文档变化后提示、同步或明确冻结；
6. 相册 dirty 状态在切换、新建、Esc、关闭和浏览器离开时是否拦截；
7. 内容“清除筛选”是否清除 category 与 kind；
8. 多选是否只展示真实可用动作，并避免隐藏选择；
9. 文件读取失败是否有重试，网格空态是否存在；
10. 设置 19 项的 active 项在 390px 下是否进入视口；
11. 设置深链接、前进/后退和刷新是否恢复 section；
12. 数据/设置/媒体保存失败是否聚焦首个错误字段；
13. 菜单键盘方向键、Home/End、Esc 后的焦点归属；
14. 删除/恢复后筛选、滚动和焦点是否保留；
15. 移动端所有顶栏组合是否仍给编辑区足够高度。

建议新增 Playwright 断言方式：

- 用 bounding box 做矩形相交检测；
- 读取 `getComputedStyle(iframe).opacity`；
- 用 `document.activeElement` 检查焦点归还；
- 用 `aria-invalid` 和 `aria-describedby` 检查字段错误；
- 记录 `scrollTop`、筛选值和 URL，确认操作后上下文不丢失；
- 在 390×520 和 390×844 两种高度下都跑一遍。

## 十二、建议修复顺序

### 第一批：P0

1. 修复斜杠菜单 collision engine，并补充光标不遮挡测试；
2. 修复全屏 Chat UI ready 类、加载失败与跨域重连；
3. 给媒体相册、照片元数据和上传队列加统一 dirty guard；
4. 修复内容筛选清除与批量选择真实性。

### 第二批：移动导航与信息架构

5. active 全局导航自动可见，恢复移动端搜索/新建/返回站点；
6. 统一 AI 作用域与配置，增加侧聊上下文状态和移动端返回；
7. 重构工具栏：插入、上下文编辑、图片属性分开；
8. 设置导航分组并支持深链接；
9. 文件页统一可写状态、空态、错误恢复和动作分组。

### 第三批：表单、反馈与细节

10. 字段级验证与焦点定位；
11. 统一确认对话框、撤销 toast 和局部更新；
12. 历史分页和无效提交恢复；
13. 发布步骤条和未提交提醒；
14. 中文化枚举、原始 kind 和重置残留英文；
15. 触屏字号、点击区域和 aria-live 精修。

## 十三、最终判断

Inkbloom Studio 不应再重做页面结构。现有 AFFiNE/Payload/Chat UI 的布局基础可以保留，下一步应做的是：

1. 修复 3 个 P0；
2. 建立一套浮动层、菜单、表单、状态和破坏性操作的共享交互规范；
3. 按“工作区助手 / 文档助手 / 选区指令”重整 AI；
4. 按“全局目的地 / 页面内分区”重整移动导航；
5. 用真实交互测试替代“元素存在”测试。

完成这些后，才符合当前用户要求的“企业级、高保真、原生感、移动端完整、完全跟随 Inkbloom 主题”的标准。
