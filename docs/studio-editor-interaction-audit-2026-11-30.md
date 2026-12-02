# Inkbloom 写作台编辑器交互审计

审计日期：2026-11-30。范围：写作页 CodeMirror 编辑器、Cherry 工具栏、斜杠命令、语法手册插入、媒体插入浮层。方式：源码审计 + 真实 Chrome 点测（4321）。本次不修改业务源码。

## 结论

当前工具栏的 H1、粗体、链接、表格已经具备“空语法插入”的正确基础，但斜杠命令、语法手册和部分快捷菜单仍会把目录中的**示例正文**直接写进文档。媒体浮层已经接入 Inkbloom token 和统一媒体图标，但参数输入缺少可见标签，且浮层没有焦点进入/取消后回到编辑器的闭环。

建议先修 P0，再补 P1。P0 不修会让用户误以为示例文字是自己插入的内容，并会污染文章正文。

## P0

### P0-01 斜杠命令/语法手册仍插入示例正文

**复现**

1. 新建空白草稿，在源码模式输入 `/一级标题`。
2. 选择“一级标题”。
3. 源码结果为 `# 一级标题`，而不是空标题骨架 `# `。
4. 在右侧语法库点击第一条“一级标题”加号，结果同样是 `# 一级标题`。
5. 工具栏 -> 插入 -> 提示块，结果为：

```markdown
:::tip[提示]
正文
:::
```

6. 工具栏 -> 插入 -> 图片画廊，结果为带仓库示例图路径的两张图片；插入 -> 行内公式，结果为 `$ E = mc^2 $`。

**代码依据**

- `src/components/organisms/affine-studio/WriteView.tsx:412` 的 `chooseSlash` 使用 `syntaxSourceForLang(entry, siteConfig.lang)`，该函数返回语法目录的示例源码。
- `src/components/organisms/affine-studio/SyntaxLibrary.tsx:331` 的 `insert` 同样直接插入 `syntaxSourceForLang(...)`。
- `src/components/organisms/affine-studio/CherryMarkdownToolbar.tsx:403` 的 `insertManifest` 使用同一示例源。
- `src/components/organisms/affine-studio/WriteView.tsx` 的 `insertGallerySource` 也是示例源入口。

**影响**

用户要求“语法只插入语法，内容由用户输入”，当前行为与这个契约相反。提示块、图片画廊、Media、Mermaid、Include 等复杂条目尤其明显。

**建议**

为语法目录增加两个明确字段：

```ts
previewSource: string; // 语法库/斜杠预览使用，可含示例
insertionSource: string; // 写入文档，只含最小合法骨架
```

规则：

- Heading/列表/引用/分隔线/代码块：空骨架，光标在可输入位置。
- 容器：最小空容器，例如 `:::tip[]\n\n:::`，没有“正文/提示”假文本。
- 需要文件、媒体或 ID 的语法：打开对应参数浮层，或插入带明确空参数的骨架，不得塞仓库示例路径。
- 行内公式：插入空定界符并把光标放在中间，不能写 `E = mc^2`。
- 保留语法预览的示例，只能出现在预览 iframe 中，不能进入编辑文档。

### P0-02 媒体浮层参数没有可见标签

**复现**

1. 工具栏 -> 插入 -> 图片。
2. 浮层显示三个空白输入框，截图中看不到“图片地址”“替代文本”“图片说明”等文字；只有 Select 的 `100%` 可见。
3. 输入框只有 `aria-label`，没有可见 `label`/description。

**代码依据**

- `MediaInsertDialog.tsx` 的图片字段使用 `<Input label="图片地址" ... />`、`<Input label="替代文本 alt" ... />`、`<Input label="图片说明 / 图注" ... />`。
- 项目的 `Input` 组件（`src/components/molecules/affine/ui.tsx`）把 `label` 只作为 `aria-label`，不渲染可见文本。

**影响**

新用户无法知道每个输入框该填什么，浮层虽然“有参数”但不可用；这是当前媒体交互的主要视觉/可用性缺陷。

**建议**

在浮层内增加可见字段标题（`label`/`span`）和一条简短帮助文字；保留 `aria-label`，并补 `aria-describedby`。不要改 `Input` 全局行为，避免影响已有表单。

### P0-03 浮层焦点不在浮层内，取消后不回到编辑器

**实测**

- 从工具栏打开图片浮层后，Chrome 中 `document.activeElement` 为 `BODY`。
- 用键盘打开视频/图片浮层后，Tab 会先落到页面工具栏之外的控件；浮层没有自动聚焦。
- 按 Escape 关闭浮层后，焦点仍在 `BODY`，不在 CodeMirror。

**代码依据**

- `MediaInsertDialog` 的 `useEffect` 只注册了 Escape 监听，没有初始 focus、focus trap 或恢复焦点。
- `WriteView` 的 `onClose` 只关闭状态并清空 range。

**影响**

键盘用户和习惯键盘写作的用户需要重新寻找编辑器焦点；不符合企业级对话框/浮层交互规范。

**建议**

- 打开后聚焦第一个可操作字段或浮层标题。
- 关闭/取消/Escape 后调用编辑器 `focus()`。
- 如果是非模态浮层，至少实现 `focusin` 边界和 Tab 循环，保证不会跳过整个浮层。

## P1

### P1-01 媒体库读取失败没有可见错误和重试

`MediaInsertDialog` 用 `Promise.allSettled` 读取 `/__studio/media/assets` 和 `/__studio/media/`，非 2xx 会被静默跳过；如果两个请求都失败，界面只有空区域，没有说明“媒体库读取失败/重试”。用户可以手动填 URL，但无法知道媒体库加载状态。建议保留 `assetsError`，展示错误和重试按钮，且不影响手动 URL 输入。

本次点测时开发服务器尚未重启，新的 `/__studio/media/assets` 路由返回 405；重启后应重新验证，不要把这一瞬态状态误判为最终 API 失效。

### P1-02 拖放/粘贴图片绕过浮层参数

`editor-adapter.ts` 的 `uploadEditorImage` 在粘贴/拖放后直接上传并写入 `![文件名](url)`，没有打开 MediaInsertDialog，也没有 alt/title/width 的确认步骤。用户要求所有媒体插入都有参数卡片；建议把文件暂存到同一浮层，上传完成后再由用户确认参数，或插入后显示媒体参数气泡。

### P1-03 工具栏下拉没有 roving focus 与方向键导航

**实测**

键盘先聚焦“插入”按钮并按 Enter 后，焦点仍停在触发按钮；按 Tab 可逐个进入菜单项，但按 ArrowDown/ArrowUp 不会改变菜单选择。菜单容器没有 `aria-controls`，菜单项统一使用 `menuitemradio`，普通命令也获得了 radio 语义。

建议参考 Docmost/BlockNote：

- 触发按钮 `aria-haspopup="menu"` + `aria-controls`。
- 打开时聚焦第一个菜单项。
- ArrowUp/ArrowDown/Home/End 移动 roving focus，Enter/Space 执行，Escape 关闭并恢复触发按钮。
- 普通命令使用 `menuitem`，只有可切换命令使用 `menuitemradio`。

### P1-04 媒体浮层没有字段级校验提示绑定

错误文本目前集中在浮层底部，输入框本身没有 `aria-invalid`、`aria-describedby`，用户不知道是哪一项错误。YouTube/Bilibili/AcFun 的 ID 校验和本地 URL 校验应把错误挂到对应字段。

### P1-05 工具栏“行内公式”仍插入示例公式

插入菜单的“行内公式”固定调用 `closeAndInsert("$ E = mc^2 $")`。这会制造文章内容，且用户还要手动删除示例变量。应插入空定界符并把光标放到中间；如果编辑器无法稳定表示空公式，至少用不可见占位实现，不应写入具体公式。

### P1-06 媒体类型与工具栏图标已有统一基础，但部分语义图标仍复用

当前插入菜单的图片、视频、音频已统一到 `MediaTypeIcon`（Image/Camera/Microphone，同 24 viewBox、同 15px 渲染尺寸），比旧 MP4/MP3 文件类型图标更一致。仍建议给“行内公式”“高亮”“全部语法”分配不同语义图标；目前多个命令共用 `TextTypeIcon`，降低可识别性。

## P2

1. `MediaInsertDialog` 的 tabs 缺少 `aria-controls`/`tabpanel`，方向键不能切换 tab。
2. 浮层文案为硬编码中文，站点切到其他语言时不会跟随 i18n；若写作台保持中文可接受，但应在设计规格中明确。
3. 媒体库的缩略图卡片只有文件名，缺少尺寸、格式、来源路径；企业媒体选择器应展示可辨识元信息。
4. 图片上传使用新的 `assets/uploads` 路径，旧粘贴上传仍走相册 `/__studio/media/upload`，两条上传链路的相册归属和失败恢复不一致，建议统一。
5. 浮层打开后会遮住工具栏，移动端无法先关闭再打开另一个媒体类型；应确认这是设计预期，并补“点击遮罩/Escape/取消”一致行为。

## 已核对通过项

- H1 空插入：源码 `# `，输入文本后成为 `# 标题`。
- 空粗体：源码 `****`，光标居中；继续输入得到 `**粗体**`。
- 空链接：源码 `[]()`，光标在标签区；继续输入得到 `[链接]()`。
- 表格插入：表头和数据单元格均为空，没有 A/B/1/2 假值。
- 斜杠菜单 Escape 关闭、查询词被替换，菜单不会残留。
- 移动端 390×844：插入菜单在视口内，页面无横向溢出。
- 当前代码 `pnpm type-check` 通过；本次审计发现的 P0 不依赖类型错误。
- 现有 4 项聚焦回归（斜杠目录、语法侧栏、Markdown 工具栏、移动端工具栏）全部通过，但它们只断言菜单/预览/工具栏可达，没有断言斜杠或语法库写入的源码是否是空骨架，因此没有捕获 P0-01。

## 建议修复顺序

1. 抽出 `insertionSource`，修复斜杠/语法手册/全部语法/复杂工具栏命令的示例正文污染。
2. 给 MediaInsertDialog 补可见字段标签、错误绑定和焦点生命周期。
3. 把拖放/粘贴图片接到浮层参数确认流程。
4. 给工具栏下拉补 roving focus 与 ARIA 语义。
5. 统一媒体库两条上传链路，并补重试/错误状态。
