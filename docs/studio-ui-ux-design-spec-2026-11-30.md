# Inkbloom Studio UI/UX 设计规格

日期：2026-11-30（规格 v3，已吸收两轮独立审查）
状态：待最终复审，通过后作为实施基线
输入：`docs/studio-ui-ux-audit-2026-11-30.md`（UX-001 至 UX-028）
范围：`/studio/` 的全局外壳、内容、数据、写作、语法、AI、文件、历史、设置、媒体、发布与生命周期界面
非范围：公开站点内容设计、Markdown/MDX 渲染语义、Git 写操作协议、AI provider 选型

> 本文是实现规格，不是视觉稿，也不是对 donor 项目的二次分发。
> 实现前必须重新核对当前源码；写作台正在并行演进，审计报告中的行号和部分已完成项可能已经变化。
> 任何实现都不得复制 donor 的品牌、布局组合、组件层级或第二套配色、字体系统。
> Inkbloom 的主题变量、字体、圆角、阴影、动效和 Markdown 渲染层是唯一视觉与语义真相。

---

## 0. 结论先行

保留现有企业级信息架构和已经成立的基线：

- 内容、写作、文件、历史、设置是独立页面，不改成抽屉；
- 标题在编辑器文档内，编辑区全宽、全高；
- CodeMirror 继续作为 Markdown/MDX 的单一编辑真相，不切换为 TipTap；
- 所有 Inkbloom 语法继续来自同一 catalog，侧栏、全屏语法库和斜杠命令共享数据与原生渲染；
- AFFiNE/Payload/Chat UI 的成熟页面骨架继续保留；
- 所有新控件只消费 Inkbloom 语义 token 和现有字体，不创建第二套视觉系统。

本轮必须推翻或修正的行为：

1. 浮层不得以“钳制进视口”为理由覆盖触发它的当前行、`/query` 或文本选区；
2. AI 必须有明确的工作区、当前文档、选区三种作用域，不能有多个互不知情的上下文快照；
3. 未保存状态必须可查询、可阻断离开、可保存或放弃，不能静默丢失；
4. 页面不能以整页刷新代替局部更新；
5. 移动端必须始终能看见当前目的地、搜索、新建和当前任务的返回路径；
6. 字段错误必须定位到字段并把焦点送到第一个错误，而不是只在页面底部报错。

### 0.1 独立审查修订

第一轮独立审查为 `CHANGES_REQUESTED`（8 个阻断项）。本 v2 已逐项闭合：

| 审查项 | 修订位置 |
| --- | --- |
| B-01 斜杠菜单最终安全降级 | §2 INV-01、§4.1、§5.1 |
| B-02 AI context revision 回执 | §8.2 |
| B-03 工作区 AI 写操作审批与撤销 | §8.4 |
| B-04 设置真实 domain ID 与完整导航模型 | §7.9、§13 |
| B-05 命令面板搜索数据源 | §7.1、§8.5 |
| B-06 全屏 AI 宿主返回与失败恢复 | §5.2、§8.3 |
| B-07 媒体全部 dirty scope 与保存编排 | §5.3 |
| B-08 主题对比度、iframe token 与缩放验收 | §2 INV-02、§9、§10、§14 |

第二轮复审剩余 3 个阻断，v3 修订如下：

| 复审项 | 修订 |
| --- | --- |
| 斜杠菜单最小高度数值不一致 | `absoluteMinHeight` 固定为桌面 174px / 移动 166px；全篇移除 170px，并增加 -1/equal/+1 边界测试 |
| AI 写工具可能先执行后审批 | §8.4 增加执行前 `tool-approval-required` 暂停协议、hash 绑定、拒绝/超时/重连语义和磁盘不变断言 |
| 媒体保存全部 hash 链缺失 | §5.3 增加 create → metadata → cover → photo 的 `workingHash` 串行链、失败停止和部分成功重试 |

---

## 1. 调研来源与取舍

本规格只借鉴交互机制、状态模型和验收方法，不移植 donor 的视觉外观。

| 问题域 | 参考实现 | 采用的机制 | 明确不采用 |
| --- | --- | --- | --- |
| 浮层定位 | Floating UI `computePosition` / `autoUpdate` | `offset → 自定义放置 → shift → size`，滚动和尺寸变化持续重算 | 不复制其示例视觉，不用单次 `getBoundingClientRect` 定位 |
| 斜杠菜单 | BlockNote `SuggestionMenuController` | 命令范围锚点、上下侧稳定、可用高度压缩、键盘分页、同组标题、异步结果不抖动 | 不引入 BlockNote 编辑器，不复制其菜单 DOM/布局 |
| 编辑器浮层生命周期 | TipTap Suggestion / BubbleMenu / FloatingMenu | range 替换、选区上下文、浮层生命周期、打开时保留编辑焦点 | 不把 Markdown 真相迁移到 ProseMirror/TipTap |
| 菜单与焦点 | WAI-ARIA APG menu/listbox/dialog | roving focus、方向键、Home/End、Esc、焦点归还、危险操作语义 | 不把 `role` 当成完整键盘实现的替代品 |
| 表单校验 | Payload validation | 字段级 `path + message`、页面摘要、首个错误聚焦 | 不只返回一个 boolean 或一条全局错误 |
| 列表与批量操作 | Payload List、GitHub Primer | 真实选择状态、可见批量动作、撤销、路径和权限上下文 | 不做“看起来支持多选、实际只操作第一项”的假批量 |
| 文件与历史 | Payload、GitHub 文件历史 | 可写状态单一真相、列表/网格共享空态、分页、路径/作者/日期筛选、行级 diff | 不重造第三套文件浏览器 |
| 设置导航 | LibreChat Settings、AFFiNE Settings | 一级分组、设置搜索、桌面侧栏、移动 master/detail、深链接 | 不复制其品牌和设置字段，不保留 30 项横向平铺 |
| AI 外壳 | HuggingFace Chat UI | 保留完整会话、附件、Artifacts、工具、模型设置 | 不在宿主里重写聊天消息或第二套 AI 配置 |
| AI 作用域 | Notion AI、AFFiNE AI | 工作区 / 当前文档 / 选区三种明确作用域，上下文 chip | 不把“当前文档快照”伪装成实时工作区记忆 |
| 反馈与危险操作 | GitHub Primer、Material 3 | 对象名、影响、可恢复性、明确动词、撤销 toast | 不使用原生 `confirm`，不以刷新页面作为成功反馈 |
| 视觉 | AFFiNE 结构、Inkbloom / Material 3 token | 继承主题、字体、空间、圆角、阴影、动效 | 不新增调色板、不硬编码颜色、不引入第二套字体 |

主要参考入口：

- Floating UI: <https://floating-ui.com/docs/computePosition>、<https://floating-ui.com/docs/autoUpdate>
- BlockNote: <https://github.com/TypeCellOS/BlockNote>
- TipTap Suggestion: <https://tiptap.dev/docs/editor/extensions/functionality/suggestion>
- WAI-ARIA APG: <https://www.w3.org/WAI/ARIA/apg/patterns/menu/>、<https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>
- Payload: <https://payloadcms.com/docs/fields/overview>
- HuggingFace Chat UI: <https://github.com/huggingface/chat-ui>
- LibreChat: <https://github.com/danny-avila/LibreChat>
- GitHub Primer: <https://primer.style/>

---

## 2. 不变量

以下规则具有最高优先级，任何组件、页面或响应式分支不得例外。

### INV-01 浮层不得覆盖锚点

任何由当前编辑动作触发的 popover、menu、listbox、toolbar 或气泡，都必须与“被保护的编辑区域”保持安全间距。

被保护区域至少包括：

- 当前行的完整行盒；
- `/query` 的完整文本范围；
- 插入光标；
- 打开浮层时的文本选区；
- 触发按钮本身。

几何口径必须唯一：

1. `unionRect` 是当前行、`/query`、光标和选区 client rect 的 union；
2. `protectedRect = inflate(unionRect, 4px)`；
3. 浮层锚定和间距从 `protectedRect` 计算；
4. 斜杠菜单 `gap = 10px`，viewport `padding = 12px`（移动端 8px）；
5. 因此浮层与真实文本/行盒的最小可见间距为 14px，并继续满足至少 8px 的不变量；
6. 所有几何断言比较 `floatingRect` 与 `protectedRect`，而不是只比较原文本矩形。

禁止通过 `top = min(desiredTop, viewportBottom - height)` 这类单向钳制把浮层推回锚点上方或下方并与其相交。空间不足时只能：

1. 翻到另一侧；
2. 压缩内部可滚动区域；
3. 折叠大预览；
4. 必要时先将当前行滚入安全区，再重新定位；
5. 仍不够时压缩到“2 行命令 + header + footer”的绝对最小值；
6. 连绝对最小值也放不下时，关闭浮层但保留 `/query`，在编辑器状态栏说明“窗口太小，请展开窗口后继续输入 `/`”；
7. 任何情况下都不得覆盖输入；宁可暂不展示菜单。

### INV-02 主题只有一个真相

- 颜色只允许使用现有 `var(--surface*)`、`var(--on-surface*)`、`var(--outline*)`、`var(--primary*)`、`var(--error*)` 和 `--affine-*` 桥接变量。
- 字体只允许 `var(--font-sans)`、`var(--m3e-font-mono-family)` 及 `--m3e-type-*`。
- 圆角、阴影、动效使用现有 `--m3e-*`。
- 明暗切换、色相、字体和密度变化必须同步作用于 host、iframe、popover、dialog、toast、菜单和空态。
- Chat UI iframe 只有在主题回执后进入 ready；其最终 computed opacity 必须为 `1`。
- Chat UI 中承载正文、次文字、边框、hover、错误和按钮的表面必须映射到宿主语义 token；仅允许数学上等价的派生态，不允许 donor 自带中性色成为第二套主题。
- 普通正文对比度 ≥ 4.5:1，大字 ≥ 3:1；明暗主题、200% 文本缩放均需通过自动检查。

### INV-03 页面不是抽屉

内容、写作、文件、历史、设置是一级页面。移动端可以折叠辅助面板，但不得把一级目的地藏进侧滑抽屉。

### INV-04 保存作用域必须唯一

同一实体不能出现两个互不知情的保存按钮或两个未保存状态。只要用户能修改某字段，该字段就必须属于一个可查询、可阻止离开并能统一保存的 dirty scope。

### INV-05 反馈贴近操作

- 字段错误在字段旁；
- 页面错误在页面摘要和受影响区域；
- 成功反馈可短暂 toast；
- 删除、恢复等可逆操作提供撤销；
- 错误使用 `role="alert"`，短暂状态消息使用 `role="status"`；
- 禁止以 `window.location.reload()` 代替局部状态更新。

### INV-06 中文界面

- 所有用户可见自然语言为中文；
- Markdown、MDX、Git、MCP、API、文件路径和技术标识可保留英文；
- 内部 enum 必须经过 label 映射，不得直接显示 `markdown/config/image/code` 等原始值；
- zh_TW 使用独立术语表，不能直接复用简体文案冒充繁体。

---

## 3. 视觉与布局基线

### 3.1 Token 使用

| 用途 | 唯一来源 |
| --- | --- |
| Studio 背景 | `--surface` / `--surface-container-low` |
| 浮层背景 | `--surface-container-high` 或 AFFiNE 桥接的 `--affine-background-primary-color` |
| 主文字 | `--on-surface` / `--affine-text-primary-color` |
| 次文字 | `--on-surface-variant` / `--affine-text-secondary-color` |
| 边框 | `--outline-variant` / `--affine-border-color` |
| 焦点 | `--primary` |
| 错误 | `--error` / `--error-container` |
| 字体 | `--font-sans`，代码为 `--m3e-font-mono-family` |
| 动效 | `--m3e-duration-*`、`--m3e-easing-*` |
| 阴影 | `--m3e-elevation-1..5` |

禁止新增十六进制、RGB、HSL 固定主题色。允许使用 `color-mix(...)` 派生现有语义色，但必须保持对比度。

### 3.2 页面层级

桌面：

1. 全局侧栏；
2. 页面标题/面包屑；
3. 页面工具条；
4. 内容区。

移动：

1. 48px 应用栏：工作区、搜索、新建、账号/站点菜单；
2. 44px 目的地标签栏：当前项自动居中，可横向滚动；
3. 页面自身的单一标题/主操作行；
4. 内容区。

移动端不再同时保留全局面包屑、页面大标题和页面工具标题三层重复 chrome。页面标题与面包屑合并为一行；写作页只保留编辑器工具栏和必要的文档状态。

### 3.3 浮层层级

实现时在 Studio 根容器集中维护层级，禁止各组件随意写 `z-index: 9999`：

- 1：页面内容；
- 20：粘性页面工具条；
- 40：上下文工具条；
- 60：popover/menu/listbox；
- 80：modal dialog；
- 90：toast；
- 100：skip link。

Chat iframe 仍是页面内容层，不通过更高 `z-index` 覆盖宿主导航或宿主返回按钮。

---

## 4. 共享组件契约

### 4.1 `AnchoredOverlay`

所有斜杠菜单、工具栏下拉、设置选择器、图片属性和上下文工具都使用同一底座。

建议接口：

```ts
type OverlaySide = "top" | "bottom" | "left" | "right";

interface AnchoredOverlayProps {
  anchor: () => DOMRect | null;
  protectedRects: () => DOMRect[];
  open: boolean;
  preferredSide: OverlaySide;
  align: "start" | "center" | "end";
  gap: number;
  padding: number;
  minWidth: number;
  preferredWidth: number;
  preferredHeight: number;
  minHeight: number;
  stableSide?: boolean;
  children: (layout: {
    side: OverlaySide;
    width: number;
    maxHeight: number;
    compact: boolean;
    stackedPreview: boolean;
  }) => ReactNode;
}
```

契约：

- 使用 portal 和 `position: fixed`；
- anchor 必须在编辑器 measure 阶段取得，不在 React render 中同步读取布局；
- viewport 安全矩形使用 `visualViewport.width/height/offsetLeft/offsetTop`，不能假设视口原点为 `0,0`；
- 监听编辑器滚动、窗口 resize、`visualViewport.resize/scroll`、字体加载、iframe 加载、容器尺寸变化和主题切换；
- 使用 `requestAnimationFrame` 合并连续重算，关闭后解除监听；
- `stableSide` 为真时，过滤列表、异步预览和高度变化不得导致左右/上下侧反复跳动；
- 水平方向允许 shift，垂直方向不允许越过 anchor 向反方向钳制；
- 浮层与每个 `protectedRect` 均不得相交；
- 关闭后焦点返回触发按钮或编辑器，除非操作本身把焦点移动到新页面/新对话框；
- 打开时如用户仍应继续输入，则保持编辑焦点，使用 `aria-activedescendant` 表达活动项。

定位算法：

尺寸定义：

- `idealHeight`：桌面 436px，移动 420px；不得超过所选侧的可用高度；
- `listRowHeight`：桌面 48px，移动 44px；
- `chromeHeight`：header 40px + footer 30px；
- `absoluteMinHeight = chromeHeight + 2 × listRowHeight + 8px`，结果为唯一常量：桌面 **174px**、移动 **166px**；
- 预览折叠不是独立高度变量，而是先从 112–132px 高降到 0，再压缩列表；
- `visualViewportRect = { left: offsetLeft + padding, top: offsetTop + padding, right: offsetLeft + width - padding, bottom: offsetTop + height - padding }`；
- 所有 client rect、visualViewport 和 fixed 定位必须转换到同一坐标系；不能混用 layout viewport 与 visual viewport。

定位阶梯：

1. 读取 `protectedRect` / `unionRect` 和 visual viewport 安全边界；
2. 计算上、下侧可用高度 = 各自到 viewport 边界减去 `gap + padding`；
3. 若当前侧仍 ≥ `absoluteMinHeight`，保持当前侧；过滤、预览加载和列表高度变化不得改变 side；
4. 当前侧不可用时，优先选可容纳 `idealHeight` 的一侧；
5. 两侧都容纳不了 `idealHeight`，选择可用高度更大的一侧；
6. 所选侧可容纳 `absoluteMinHeight` 时进入 compact：先折叠预览，再压缩列表，`maxHeight` 等于该侧可用高度；
7. 两侧都 < `absoluteMinHeight` 时，只允许执行一次安全滚动：
   - 设置 `scrollAttempted=true` 和 `positioningBusy=true`；
   - 使用 CodeMirror `scrollIntoView` 或等价 API 将当前行定位到 viewport top + 64px；
   - 等待 CodeMirror measure 和两个 animation frame；
   - `positioningBusy=false` 后重新计算；
   - 滚动监听在 busy 期间只更新 anchor 缓存，不重入定位；
8. 滚动后仍 < `absoluteMinHeight`：不渲染浮层，保留 `/query`，焦点留在编辑器，通过状态栏输出一次中文提示；用户继续输入或调整窗口后可再次打开；
9. 永不产生负 height、负坐标反向钳制或与 `protectedRect` 相交的结果；
10. 浮层内部负责滚动，外层 shell 不滚动；
11. 每次定位完成后断言 `intersection(floatingRect, protectedRect) === empty` 且 `floatingRect` 在 visual viewport 内；开发模式记录诊断，生产环境执行安全关闭而不是强制钳制。

### 4.2 `AsyncState`

所有异步页面、面板、预览和 AI host 使用同一状态词汇：

```ts
type AsyncState =
  | { status: "idle" }
  | { status: "loading"; slow?: boolean }
  | { status: "ready" }
  | { status: "empty"; reason: "none" | "filtered" }
  | { status: "error"; message: string; retry?: () => void }
  | { status: "blocked"; message: string };
```

视觉和语义：

- loading：骨架或轻量 spinner + 中文说明；8 秒后补充慢加载说明；
- empty：解释“为什么为空”，提供清除筛选或新建入口；
- error：原因、重试、回退动作；
- blocked：权限/冲突/上游未配置，不显示无意义重试；
- 同一时刻只公告一个短状态，不对整个内容区设置 live region。

### 4.3 `DirtyGuard`

```ts
interface DirtyGuard {
  dirty: boolean;
  reason: string;
  save: () => Promise<void>;
  discard: () => void;
}
```

触发场景：

- 页面内切换对象；
- 关闭面板/对话框；
- 导航到另一个 Studio 页面；
- 刷新或关闭浏览器。

页面内一律使用统一三选一对话框：

1. 保存并继续（primary）；
2. 放弃修改（danger）；
3. 取消（secondary/关闭）。

保存失败时对话框保持打开，显示错误，不执行导航。浏览器关闭只能使用 `beforeunload` 的原生浏览器提示，这是浏览器限制，不属于产品自造 `confirm`。

### 4.4 `ValidationModel`

```ts
interface ValidationIssue {
  path: string;
  label: string;
  message: string;
  section?: string;
  controlId?: string;
}

interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}
```

保存流程：

1. 运行 schema/domain 校验；
2. 顶部显示错误摘要：错误数 + 可点击路径；
3. 每个字段显示 `aria-invalid="true"` 和 `aria-describedby`；
4. 滚动并聚焦第一个错误字段；
5. 用户修正后即时移除该字段错误；
6. 保存成功后清空错误和 dirty，不刷新页面。

### 4.5 `ConfirmDialog`

必须包含：

- 明确对象名；
- 影响范围；
- 是否可恢复；
- 动词按钮，如“删除文件”“恢复版本”，禁止只写“确定”；
- 默认焦点在取消/安全动作；
- Esc 取消；
- 焦点 trap 和关闭后焦点归还。

可恢复删除优先提供撤销 toast：

`“已删除「文章标题」” · 撤销 · 8 秒后归档`

### 4.6 `SaveBar`

用于设置、相册和长表单：

- 固定于所属面板底部；
- 始终显示当前 scope：例如“相册信息”“照片信息”“待上传队列”；
- 状态：未修改 / 有未保存修改 / 保存中 / 已保存 / 冲突；
- 有 dirty 时主按钮为“保存”；
- 冲突时展示“重新加载 / 保留本地并另存”；
- 移动端不遮挡最后一项控件，内容底部留出 save bar 高度。

---

## 5. P0 详细规格

### 5.1 UX-001 斜杠命令遮挡 `/query`

#### 决定

修改。保留 AFFiNE 风格的斜杠菜单、分组、44px 行和右侧原生预览，但彻底替换定位模型。

#### 锚点模型

在 `editor-adapter` 的 slash state 中新增或派生：

```ts
interface SlashAnchor {
  rangeFrom: number;
  rangeTo: number;
  queryRect: DOMRect;
  lineRect: DOMRect;
  caretRect: DOMRect;
  protectedRect: DOMRect;
}
```

`protectedRect` 是以下矩形的 union，并向上下左右扩展 4px：

- `/query` 范围的 client rect；
- 当前 CodeMirror 行的 client rect；
- 光标位置的单点矩形；
- 当前行可见文本的末行矩形。

禁止继续使用 `state.rect` 作为唯一的 `coordsAtPos(selection.head)` 单点矩形。

#### 桌面定位

- `preferredSide`：下方；
- `gap`：10px；
- viewport padding：12px；
- 斜杠菜单稳定宽度：`min(680px, calc(100vw - 24px))`；
- 列表固定约 300px，预览占剩余宽度；
- 只在菜单宽度 ≥ 640px 时并排显示预览；
- 宽度不足时改为上下堆叠：列表在上、预览在下；
- 高度：`min(436px, availableHeight - 10px - 12px)`；
- 过滤结果从 183 条变为 1 条时，菜单侧和顶部锚点不变，只收缩底部空白/内部高度；
- 预览异步加载完成不得改变菜单 side；需要预览最小高度时压缩列表，不移动锚点。

#### 移动定位

断点：`visualViewport.width <= 700px`。

- 菜单左右各留 8px，宽 `viewportWidth - 16px`；
- `gap = 10px`，所有间距从 `protectedRect` 计算；
- 命令行必须完整可见；
- 默认放在当前行下方；
- 下方不足时翻到上方；
- 两侧都 ≥ `absoluteMinHeight`（桌面 174px / 移动 166px）时只压缩高度；两侧都小于该值时按 §4.1 只执行一次安全滚动，失败则关闭浮层并保留 `/query`；
- 最大高度由 visual viewport 的实际可用空间决定，不使用 `window.innerHeight` 单独计算；
- 预览不能固定抢占 148px 后再把列表压到不可用；
- 可用高度充足时预览为菜单内部 112–132px 的可折叠区，列表默认至少 4 行可见；
- compact 时预览先折叠，列表降到绝对最少 2 行 + header + footer；绝不为了预览而覆盖锚点；
- 软键盘打开、收起、缩放、横竖屏切换后均重算；
- 菜单自身不能全屏覆盖当前命令行；在极端短视口下关闭浮层，而不是覆盖锚点。

#### 菜单视觉

- shell：`--affine-background-primary-color`，`1px` `--affine-border-color`，8px 圆角，`--m3e-elevation-3`；
- 行高：桌面 48px，移动端至少 44px；
- hover/active：`--affine-hover-color`；
- 选中时箭头/Enter 提示可见；
- 中文名称在上、中文说明在下，内部 ID 不显示；
- 分组标题只在同组第一项前出现；
- 搜索 header 只显示当前 `/query`、关闭按钮和 Esc 提示，不再创造第二个真实输入框；
- 预览 caption 显示语法名称、中文说明和“插入”提示；
- 预览 iframe 统一使用 Inkbloom 原生 renderer，`pointer-events: none`；
- 主题变量通过现有 `inkbloom:studio-theme` 桥接，iframe 不出现独立明暗主题。

#### 键盘和 IME

- ArrowUp / ArrowDown：移动选中项，循环或夹紧由现有行为决定，但不得丢焦点；
- PageUp / PageDown：移动 8 项或一屏；
- Home / End：第一项/最后一项；
- Enter：插入当前项；
- Tab：插入当前项，与 Enter 行为一致；Shift+Tab 关闭菜单并交还普通编辑器焦点流；
- Esc：关闭菜单，保留已输入的 `/query`，并阻止同一 query 立即重开，直到用户继续修改；
- Backspace 删除 `/`：关闭；
- 空格结束 query：关闭或从命令模式退出，按 catalog 既有规则；
- `event.isComposing` 或 `keyCode === 229` 时不得处理方向键/Enter；
- 每次活动项变化更新 `aria-activedescendant`；
- 活动项变化时只滚动列表，不滚动整个文档；
- 关闭时移除 `aria-expanded`、`aria-controls`、`aria-activedescendant`。

语义：编辑器仍是焦点所有者；浮层使用 listbox/popover 语义，不使用 `role="dialog"`、`aria-modal` 或抢占焦点的 dialog；移除 listbox 容器自身的 `tabIndex`。浮层内关闭按钮设置 `tabIndex={-1}` 并保持 `mousedown.preventDefault()`，避免把焦点从编辑输入中抢走。

#### 异步预览

- 选中项变化后 120–160ms 发起预览；
- 使用 AbortController 取消旧请求；
- key 至少包含 documentId、entryId 和最终 source；
- 同一个 key 使用 LRU 缓存，最多 30 条；
- 预览失败只影响预览区，不关闭菜单、不清空列表；
- 提供“重试预览”；
- iframe 加载期间保持上一次内容的视觉稳定，或使用相同高度占位，避免菜单跳动；
- 主题切换、字体加载完成后重新同步 iframe。

#### 硬性验收

在 1440×900、1024×768、390×844、390×520 四种尺寸，以及以下场景逐一执行：

- 文档顶部；
- 文档中部；
- 文档底部；
- 编辑器滚动后；
- 软键盘模拟后的 visual viewport；
- 软键盘后可用高度 < `absoluteMinHeight`（桌面 174px / 移动 166px）；
- 上下两侧同时不足；
- `scrollIntoView` 被 mock 为失败/无位移；
- menu chrome 高于可视高度；
- 183 项全列表；
- 仅 1 项过滤结果；
- 菜单打开期间切换明暗主题。

断言：

1. `slashMenuRect ∩ slashQueryRect = ∅`；
2. `slashMenuRect ∩ currentLineRect = ∅`；
3. `slashMenuRect ∩ protectedRect = ∅`，且两者最近距离 ≥ 10px；
4. `/query` 文本 bounding rect 完全在 visual viewport 内；
5. 菜单完全在 visual viewport 内；若空间不足则菜单不存在且 `/query` 仍在；
6. 方向键 20 次后菜单 side 不变且菜单顶边不跳动；
7. 预览请求乱序返回时只展示当前项；
8. 菜单打开时主题 token 与宿主一致；
9. 不出现横向页面滚动。

边界测试必须分别覆盖 `available = absoluteMinHeight - 1`、`= absoluteMinHeight`、`= absoluteMinHeight + 1`，桌面与移动各一遍。等于门槛时显示 compact 菜单；小于门槛时只允许一次安全滚动，之后仍不足则关闭浮层。

### 5.2 UX-002 / UX-012 Chat UI 可见性与恢复

#### 决定

修改宿主状态机；保留完整 Chat UI donor。

#### 状态机

```text
idle
  → loading
  → app-ready              // 收到 chatui-ready，开始发送主题/上下文
  → applying-theme
  → ready                  // 收到 theme-applied，宿主加 is-ready

loading/applying-theme + 8s → slow
slow + 12s                  → failed
iframe load error           → failed
用户重连                    → reconnecting（cache-bust src，重新走状态机）
```

宿主 shell 继续使用：

```html
<div class="as-chatui-frame is-ready|is-loading|is-slow|is-failed">
```

只有在 `theme-applied` 且 iframe 已 load 后，才允许同时满足：

- `.is-ready` 存在；
- loading overlay 卸载或不可见；
- iframe computed `opacity === "1"`；
- iframe `visibility !== "hidden"`；
- iframe 宽度和高度 > 0。

#### 重连

- 禁止跨域访问 `iframe.contentWindow.location.reload()`；
- 使用 React key + `src` 的 `studioReload` 参数 cache-bust；
- 重连前清空 ready、慢加载和上下文发送状态；
- `postMessage` 校验 `event.origin` 和 `event.source`；
- 重新连接后重新发送主题、字体和当前文档上下文。

#### 失败状态

失败时显示：

- 中文原因：“无法连接写作台 AI”；
- 服务地址/端口/启动命令，但不显示任何密钥；
- “重新连接”主按钮；
- “返回文档”次按钮（写作侧栏）；
- 可复制的诊断信息只包含 URL、状态和时间，不包含 token。

#### 写作侧栏移动端

宿主在 iframe 外增加 48px 栏：

- 返回文档按钮；
- 当前文档标题；
- 上下文状态 chip；
- 更多菜单。

该栏使用 Inkbloom token；不重做 iframe 内的聊天 UI。打开侧聊后正文按真实布局列隐藏，不使用覆盖正文的抽屉。

#### 全屏 `/studio/ai/` 宿主

全屏 AI 不是裸 iframe。宿主必须提供 48px（移动端 44px 命中区）轻量栏：

- 返回写作台；返回目标来自安全的 `returnTo` 参数，缺省 `/studio/write/`；
- 工作区名称/标识；
- 连接状态 chip：连接中 / 已连接 / 加载较慢 / 连接失败；
- 重新连接动作；
- 更多菜单只放“返回公开站点”和“复制诊断”，不复制 iframe 内聊天导航。

失败时 iframe 区域整体替换为 `ErrorState`：

- 主按钮“重新连接”；
- 次按钮“返回写作台”；
- 可展开诊断；
- 不允许只显示空白 iframe 或无限 loading。

移动端返回按钮、重试按钮均 ≥44×44px。全屏宿主栏仍需使用 Inkbloom token，不创建独立导航系统。

#### 验收

- 加载完成 30 秒内读取 `getComputedStyle(iframe).opacity`，必须为 `1`；
- `.as-chatui-frame` 必须含 `is-ready`；
- 加载遮罩不得永久覆盖 iframe；
- 主题切换后 iframe 收到新主题，且不回到 loading；
- Chat UI 服务关闭时，20 秒内进入 failed，而不是无限空白；
- 重连按钮能发起新 cache-bust URL；
- 全屏 AI 的“返回写作台”可回到上次 Studio 页面，且不产生外部开放重定向；
- 全屏失败时重试和返回均可见、可键盘操作；
- 390px 写作侧聊可一键回到文档；
- 截图必须在明暗两种主题下人工确认文字可读。

### 5.3 UX-003 媒体未保存数据

#### 决定

新增统一 dirty 模型和可恢复导航，不重构媒体库的数据协议。

#### 状态

```ts
albumMetaDirty   // 标题、日期、位置、布局、说明、密码、标签等
coverDirty       // albumCoverChoice 与已持久化 album.cover 不同
photoMetaDirty   // alt、title、tags、排序、归属
uploadQueueDirty // 排队中、失败待重试、未确认上传
```

统一：

```ts
const dirty =
  albumMetaDirty || coverDirty || photoMetaDirty || uploadQueueDirty;
```

#### 作用域

- 相册信息：一个保存作用域，调用相册元数据 write；
- 相册封面：独立 dirty 与保存函数，不能混在相册信息里静默丢弃；
- 照片信息与排序：一个保存作用域；
- 上传队列：独立状态，不进入元数据 SaveBar；
- 详情面板主按钮为“保存全部”，按严格串行顺序调用：相册信息 → 封面 → 照片信息/排序；
- 每一步有独立状态。部分失败时保留成功步骤，失败步骤仍 dirty，显示“相册信息和封面已保存，照片信息保存失败”，只重试失败项；
- 任一保存失败时，“保存并继续”不得导航；
- 上传队列有 pending/failed 项时主操作为“继续上传”，不是“保存全部”。

“保存全部”hash 链：

```ts
let workingHash = albumDraft?.hash ?? "";
let workingAlbum = albumDraft;

// 0. 新相册：create 会把标题、说明等初始元数据一起写入
if (workingAlbum.isNew) {
  const created = await createAlbum(initialMetadata, workingHash);
  workingAlbum = created.album;
  workingHash = created.album.hash;
}

// 1. 相册元数据（新相册已由 create 覆盖）
if (albumMetaDirty) {
  const saved = await saveAlbumMetadata(workingAlbum, workingHash);
  workingAlbum = saved.album;
  workingHash = saved.album.hash;       // 必须使用返回值
}

// 2. 封面
if (coverDirty) {
  const covered = await saveAlbumCover(
    workingAlbum.id,
    albumCoverChoice,
    workingHash,
  );
  workingAlbum = covered.album;
  workingHash = covered.album.hash;     // 必须使用返回值
}

// 3. 照片元数据/排序
if (photoMetaDirty) {
  const photos = await savePhotoMetadata(
    workingAlbum.id,
    workingHash,
    photoOrder,
    photoMetadata,
  );
  workingAlbum = photos.album;
  workingHash = photos.album.hash;
}
```

执行规则：

- 任一步失败立即停止后续步骤；已经成功的步骤标记 saved，失败和未执行步骤保持 dirty；
- 每一步失败后保存栏显示该步错误，重试只从失败步骤开始，始终使用最新的 `workingHash`；
- 新相册不得在本地伪造 hash；必须等待 create 返回；
- 每一步成功后用服务端返回的 album/hash 同步草稿，不能继续发送打开面板时的旧 hash；
- 如果服务端未来提供原子事务 endpoint，可替换串行流程，但 UI 的部分成功语义和测试保持；
- “保存并继续”等待整条链成功；任何一步失败都不导航；
- 不允许把 metadata、cover、photo 三个请求并发发送。

#### 导航守卫

以下动作统一调用 `useUnsavedGuard`：

- 切换相册；
- 新建相册；
- 在 library / albums / trash 三个视图间切换；
- 关闭上传面板且队列有未确认文件；
- 关闭媒体库；
- 按 Esc 关闭；
- 删除当前相册；
- 关闭浏览器；
- 从媒体库选择器返回页面；
- 切换选择模式/管理模式。

保存并继续时保存所有 dirty scope；任一失败则不继续。

上传中的关闭策略：

- 正在上传时“关闭”“切换视图”“切换相册”均禁用或进入解释对话框；
- 当前上传请求支持 AbortController 时，可提供明确的“中止上传”危险动作；
- 若无法中止，只允许“等待当前文件完成”，不得假装已经取消；
- 已排队但未开始的文件可在确认后清空，并进入 `uploadQueueDirty` 恢复语义；
- 失败项保留在上传面板，关闭前必须保存队列或明确放弃。

封面：

- 选择封面只更新 `albumCoverChoice`，网格缩略图和相册卡片显示“待保存封面”标记；
- 关闭/切换相册时 `coverDirty` 纳入 guard；
- 若相册元数据保存成功但封面失败，不能把整个相册显示为已保存。

#### 选择模式与管理模式

- 管理：单击缩略图 = 选中并预览；
- 选择：单击 = 选中，底部固定“插入所选图片”；
- 不允许“单击即插入并立刻关闭”；
- 双击可作为快捷插入，但必须有可见提示且不用于删除；
- 管理模式隐藏“插入”主按钮，选择模式隐藏批量删除等管理动作；
- 模式切换若存在未保存修改，先走 dirty guard。

#### 验收

- 修改相册标题、封面、照片 alt、排序、上传队列后分别切换/关闭/刷新，均出现预期 guard；
- library / albums / trash 视图间切换时所有四个 dirty scope 均被保护；
- 关闭有未确认文件的上传面板会 guard；上传进行中不能无提示丢弃；
- “保存全部”部分失败时成功项不再 dirty，失败项保留并可单独重试；
- 新相册创建后立即保存全部，自动使用 create 返回的新 hash；
- 仅封面变化、仅照片排序变化、三者同时变化均无 409/hash 冲突；
- 第二步失败时不会继续第三步；重试使用最新 hash；
- 选择“取消”后表单值完整保留；
- 选择“保存并继续”后服务端失败，页面不切换且错误可见；
- 选择“放弃修改”后草稿恢复到最后保存快照；
- 选择模式单击图片不关闭媒体库；
- 移动端 sticky SaveBar 不遮挡最后一项。

---

## 6. UX-004 至 UX-028 决策与契约

| ID | 决策 | 设计契约 | 验收 |
| --- | --- | --- | --- |
| UX-004 | 修改 | 移动端 48px 应用栏保留搜索/新建/工作区菜单；目的地标签横向滚动，当前项自动 `scrollIntoView({ inline: "center" })`；边缘渐隐提示可滚；返回站点放入工作区菜单并有文字 | 390px 下 settings/history active 项可见；搜索和新建可点；一级页面无抽屉 |
| UX-005 | 修改 | 明确“工作区助手 / 文档助手 / 选区指令”三作用域；全局仅工作区助手；写作页仅一个文档助手入口和一个选区浮层；设置页展示两套 AI 连接状态与边界；上下文 revision 可回执；工作区写操作需审批 | 写作页无重叠入口；上下文仅回执后显示已同步；写/改/删有 diff、审批、冲突和撤销 |
| UX-006 | 修改 | 主工具栏只插入/切换 Markdown 语法；表格/图片选中后才显示上下文工具；插入表格、图片、代码块先写占位源码，不在主插入菜单嵌字段表单 | “插入”菜单不含增删行列、表头、图片 URL 表单；表格外不显示表格动作；Esc/焦点归还通过 |
| UX-007 | 修改 | 筛选统一 reducer，含 query/status/category/kind/page；`清除全部` 重置全部字段；v1 改为单一选择；未来批量动作必须以真实服务端能力为门槛 | 清除后列表恢复全量；隐藏选择不可被操作；无假“已选 N 项” |
| UX-008 | 修改 | 使用 `ValidationModel`；字段级错误、摘要、首错聚焦；所有相关控件设置 aria-invalid/aria-describedby | 数据、设置、写作属性、相册四个表单均能定位字段；键盘可跳到摘要链接 |
| UX-009 | 修改 | 删除/恢复/切换使用统一 ConfirmDialog；成功后局部更新 + 撤销 toast；禁止业务操作后整页 reload | 取消操作不丢上下文；删除可撤销；筛选、滚动、焦点保持 |
| UX-010 | 修改 | 可写状态来自单一 `workspaceMode`；页头/页脚不矛盾；错误态有重试；列表/网格共享 Loading/Empty/Error；检查器动作分为主操作/只读/危险 | 读写状态一致；网格空态存在；读取失败可重试；危险动作不与常用动作相邻 |
| UX-011 | 修改 | 设置改 5 个一级分组 + 搜索 + canonical `?section=` 深链接 + 移动 master/detail；完整保留 appearance/pages/interactions/publishing/modules；发布设置链接真实状态 | 19 个顶层 + 16 个子分区可深链；390px 无 30 项横滑；无第二套发布真相 |
| UX-012 | 修改 | 采用 5.2 的 Chat 状态机、移动宿主栏、失败/重连；错误不泄露密钥 | 全屏与侧栏均可见；返回路径存在；20 秒失败态可复现 |
| UX-013 | 修改 | Git 历史改为增量分页（首次 40，继续加载 40）；日期/作者/路径/当前文件筛选；URL commit 无效时说明并返回最近提交 | 可加载 >40 条；无结果区分“没有”与“未加载”；无效 SHA 有恢复动作 |
| UX-014 | 修改 | 为 palette、texture、animation、progress、music type 等建立中文 label map；内部值不翻译 | 自动化扫描设置 UI 可见文本；仅技术标识允许英文 |
| UX-015 | 修改 | `kind` 走中文映射：Markdown、配置、图片、代码；原值只放 `title`/复制诊断 | 文件检查器无裸 enum |
| UX-016 | 修改 | 本轮直接改名为“最近文档”；后续若增加真实持久化 pin，再恢复“收藏”名称 | 标题与行为一致 |
| UX-017 | 修改 | 搜索升级为命令面板：内容、文件、路径、设置 section、导航动作；统一通过 `/__studio/search` 懒索引取数；默认分组并显示范围；正文全文检索未实现时结果中只显示“标题与标签”，不宣称全文搜索 | 从写作/设置页均可搜到允许的文件路径；结果有类别和范围；禁止路径不返回 |
| UX-018 | 修改 | 语法库保留侧栏入口，并在写作工具栏增加直接“全屏语法库”入口；两个入口共享 catalog、预览和插入函数 | 一步进入全屏；两处预览同源；插入后焦点回编辑器 |
| UX-019 | 修改 | 数据搜索后编辑区跟随可见选中；若保留隐藏选中，显示“当前编辑项不在筛选结果中”并提供清除搜索 | 筛选后不编辑不可见对象 |
| UX-020 | 修改 | 恢复忙碌状态使用独立 `restoring` label“正在恢复…”，不与重命名共享 | UI 测试断言按钮文本 |
| UX-021 | 修改 | `root` 在对比头部显示“初始提交”，原始 SHA 保留在技术字段中 | 无可见内部词 root |
| UX-022 | 修改 | 发布面板改为三段 stepper：保存到工作区 → 选择文件并提交 → 推送；推送区显著提示未提交文件；推送前展示 diff 摘要 | 三段状态独立；未提交时推送说明准确；无 force push |
| UX-023 | 修改 | 媒体管理模式单击选中，选择模式底部明确“插入”；双击只作辅助快捷 | 单击不立即插入/关闭 |
| UX-024 | 修改 | 错误 `role="alert"`；成功 `role="status"`；上传进度使用单独 live 状态 | 读屏语义正确 |
| UX-025 | 修改 | live region 只包短状态节点，不包滚动区/预览区 | DOM 审计通过 |
| UX-026 | 修改 | 移动端次要文字下限 11px，正文至少 14px；主要触控目标 ≥44×44px；大屏保持密度 | 390px 字号/触控检查 |
| UX-027 | 修改 | 移动端合并全局面包屑和页面标题；应用栏 + 唯一页面标题行；写作页进入正文前 chrome ≤ 132px | 390×844 编辑器首屏高度断言 |
| UX-028 | 修改 | 公开站点顶栏入口增加“写作台”可见文字；窄屏至少 44px 图标 + `aria-label/title`，首次访问提供一次非阻塞提示 | 入口可发现，不遮公开站点内容 |

---

## 7. 页面级设计

### 7.1 全局外壳与移动导航

桌面保持 AFFiNE 侧栏，仅做语义和状态修正：

- “收藏”改为“最近文档”；
- 搜索 launch 显示范围“搜索内容和设置”；
- 工作区状态点不应用纯颜色表达，需有 title/可读文本；
- 账号区“返回站点”和“帮助”保留文字 tooltip；
- 全局页头在写作页不重复显示工作区二级面包屑。

移动布局：

```text
┌ 48 应用栏：◐ 站点名          搜索  新建  ⋯ ┐
├ 44 目的地：内容 | 写作 | AI | 数据 | 文件 | 历史 | 设置 ┤
├ 页面标题/主操作（一行）                        ┤
└ 内容                                          ┘
```

- 目的地 active 项自动滚入中心；
- 左右边缘使用透明到 surface 的渐隐，不使用独立色；
- “新建”是上下文动作：内容页新建文章，写作页新建文档，文件页新建文件；
- 工作区 AI 是独立一级目的地，必须在移动目的地栏或应用栏有直接入口；
- 工作区菜单包含“返回公开站点”“帮助”“主题”；
- 不使用全屏抽屉承载一级目的地；
- 页面内部辅助栏（AI、语法、发布）在移动端是替换内容列的页面内视图，并通过宿主返回按钮恢复正文。

#### 命令面板搜索数据源

命令面板不依赖当前页面是否加载了 `files` prop。统一使用受保护的懒索引：

```ts
GET /__studio/search?q=<query>&limit=20

type StudioSearchResult = {
  id: string;
  group: "content" | "file" | "settings" | "action";
  title: string;
  subtitle: string;
  href: string;
  keywords?: string[];
};
```

- 首次打开时懒加载轻量索引；索引只含 `id/title/path/kind/label/scope`，不返回文件正文；
- 内容结果来自现有文档 title/tags；文件结果来自服务端允许路径；设置结果来自导航模型；动作结果来自本地命令表；
- 服务端必须过滤 `.git`、`.studio-ai`、密钥、环境文件、构建产物和无读取权限的路径；
- 结果分组、每组上限 5、全局上限 20；
- 显示匹配范围：“标题与标签” / “文件路径” / “设置名称” / “动作”；
- loading、empty、error、retry 使用 §4.2；
- 索引失败时可降级为内容/设置/动作，并明确显示“文件搜索当前不可用”；
- 从写作页和设置页都必须能搜索到允许文件，不要求先进入文件页。

### 7.2 内容中心

- 页头：标题、数量、主按钮“新建内容”；
- 筛选条：搜索、状态、分类、类型、排序；
- 筛选 chip 有单独删除，右侧“清除全部”；
- 视图：列表/网格；空态区分“没有内容”和“筛选无结果”；
- 选择：v1 为单选，点击行打开预览，更多菜单提供编辑/重命名/删除；
- 删除：统一 ConfirmDialog + 撤销；
- 更新：局部替换列表项，不整页刷新；
- 分页与滚动位置保留。

### 7.3 写作台

- 标题仍在 CodeMirror 文档内；
- 编辑区全宽、全高，左右 AI/语法/发布是布局列，不覆盖正文；
- 主工具栏永久可见，溢出使用“更多”而不是压缩到无法点击；
- 文档状态条只显示一个真相：未保存/保存中/已保存/保存失败；
- 斜杠菜单遵循 5.1；
- 语法侧栏与全屏语法库共用数据与预览；
- AI 文档助手使用 5.2 和 8.2 的作用域模型；
- 移动端侧栏有宿主返回标题栏；
- 所有面板切换保留编辑滚动位置、选区和撤销历史。

### 7.4 编辑器工具栏

工具栏按动作语义分组：

1. 历史：撤销、重做；
2. 块级：正文、标题、引用、列表、任务；
3. 行内：粗体、斜体、删除线、行内代码、高亮、链接；
4. 插入：表格、图片、脚注、分隔线、Inkbloom 语法、全屏语法库；
5. AI：文档助手、选区指令；
6. 文档：预览、保存、发布。

约束：

- “插入”只写新语法，不编辑已有对象的属性；
- 表格动作只在光标位于表格内时进入上下文工具条；
- 图片动作只在选中图片时进入浮动工具条/属性 popover；
- 代码块语言通过选中代码块后的上下文 popover 选择；
- 链接插入先插入示例占位源码并选中可编辑字段，不在主工具栏展示常驻 URL/文本表单；
- 图标按钮必须有中文 tooltip；
- 所有 popover 共享 `AnchoredOverlay`；
- 工具栏与右键菜单都调用同一个 editor command，保持 Markdown 语义一致。

### 7.5 语法库

- 侧栏：搜索、分类、语法列表、选中预览、插入按钮；
- 全屏：同数据、同预览、同插入；
- 分类导航在移动端使用可滚动 chip 或选择器，active 自动可见；
- 列表和分类使用正确的 listbox/tablist 键盘模型；
- 预览失败不阻塞插入；
- 预览只描述语法渲染后的结果，不展示 donor 品牌；
- 插入动作把焦点还给编辑器，并把光标放在占位内容中。

### 7.6 数据工作台

- 保留三栏，但移动端改为索引 → 编辑详情；
- 点击模块/对象要经过 dirty guard；
- 字段错误遵循 `ValidationModel`；
- object/array 字段支持折叠、摘要和添加/删除；
- 搜索后编辑器跟随可见项；
- 保存、删除、重新加载均使用统一反馈；
- 长列表虚拟化或分页不得改变当前选中对象。

### 7.7 文件页

- 语义：
  - “可在写作台编辑”：Markdown/MDX 文档；
  - “文件操作会写入工作区”：受控重命名/删除；
  - “提交和推送在发布面板完成”：Git 操作；
- 页头 badge 与页脚使用同一 `workspaceMode`，禁止一处“可写”一处“只读”；
- 目录树、搜索、类型筛选、列表/网格保留；
- loading/empty/error 在两种视图共享；
- 读取错误提供“重试”和“查看源码”；
- 检查器动作分组：
  - 主操作：打开写作台；
  - 只读：复制路径、下载、Raw、预览/源码切换；
  - 危险：重命名、删除；
- 删除通过 ConfirmDialog；成功后局部刷新树并显示撤销；
- 移动端文件选择进入详情视图，有宿主返回路径；
- 不把原始 kind 暴露给普通用户。

### 7.8 历史页

- 首次加载 40 条，底部“加载更多”，显示“已加载 1–40”；
- 筛选：搜索、作者、路径、日期范围、仅当前文件；
- 无结果区分：
  - 仓库没有提交；
  - 当前筛选无结果；
  - 还有未加载历史；
- 提交详情显示短 SHA、完整 SHA 可复制；
- 无父提交显示“初始提交”，不显示 root；
- 恢复前显示受影响文件、hash 预检、恢复按钮；
- 忙碌状态独立文案：重命名、恢复、删除不得共用；
- 恢复成功局部更新当前视图和提示，不整页刷新；
- 无效 commit URL 显示“该提交不可用或已被清理”，提供返回最近提交。

### 7.9 设置页

设置导航必须无损映射现有所有可操作 partition。`appearance`、`publishing`、`modules`、`pages`、`interactions` 不得因为重排而消失。完整模型见 §13；一级分组如下：

1. **工作区与外观**：`appearance`、`modules`；
2. **站点与身份**：`site`、`profile`、`navigation`、`sidebar`、`announcement`、`footer`；
3. **内容与阅读**：`article`、`postList`、`permalink`、`license`、`llms`；
4. **页面与互动**：
   - `pages`：`about`、`friends`、`moments`、`albums`、`compass`、`series`、`skills`、`projects`、`timeline`、`devices`、`games`；
   - `interactions`：`fab`、`imageBloom`、`contextMenu`、`expressiveCode`、`font`；
   - `comments`、`music`；
5. **发布与高级**：`publishing`、`umami`。

桌面布局：

- 一级分组标题 + 二级 section 列表；
- 顶部设置搜索；
- 当前 section 有 dirty 标记；
- 主内容只显示一个 domain 的字段；
- 右侧或底部显示该 domain 的源文件路径和保存状态。

移动布局：

- 默认显示分组化设置目录；
- 点击进入单个 section 的详情；
- 详情顶部返回目录 + section 标题；
- 保存栏 sticky；
- 不使用 30 项横向滚动。

URL：

- 顶层使用 `?section=<SettingsSection>`，值必须与源码 ID 完全一致，包括 `postList` 等 camelCase；
- `pages` 子分区使用 `?section=pages&page=<PageConfigDomain>`，缺省 `about`；
- `interactions` 子分区使用 `?section=interactions&interaction=<InteractionConfigDomain>`，缺省 `fab`；
- 初始无参数时选 `appearance`；
- 提供只读别名表用于容错：`post-list→postList`、`image-bloom→imageBloom`、`context-menu→contextMenu`、`expressive-code→expressiveCode`；
- URL 始终规范化回 canonical ID，不把别名写回地址栏；
- 解析未知 section 时回到 `appearance` 并显示一次性提示；
- 前进/后退恢复；
- 切换 section 前 dirty guard。

字段：

- 枚举显示中文 label，值是原始英文；
- 错误字段 `aria-invalid`；
- 有冲突时显示 hash 冲突而非通用失败；
- 设置搜索只过滤导航，不隐式修改表单；
- `appearance` 保存本地偏好，不写站点配置文件；
- `publishing` 不得静态假装已连接，必须复用发布面板数据或明确跳转到发布面板；
- `modules` 保留模块目录与能力总览；
- `pages` / `interactions` 是导航包装页，仍保留各自子分区；
- 每个 section 的进入、刷新、后退和未知回退都有自动化用例。

### 7.10 媒体库

- 顶部：标题、模式、相册选择、关闭；
- 左侧：相册/筛选；
- 中部：资产网格；单击选中，双击可选快捷插入；
- 右侧：选中资产详情和照片元数据；
- 底部：模式对应主操作；
- 管理模式：批量选择、删除、移动到相册、保存照片信息；
- 选择模式：选中、预览、插入；
- 相册元数据独立 SaveBar；
- 照片元数据与排序独立 SaveBar；
- 上传队列在顶部显示进度和失败重试；
- 错误区 `role="alert"`，其他进度 `role="status"`；
- 删除到回收站，可撤销；
- 390px 采用列表/详情替换，不堆叠三栏。

### 7.11 发布面板

```text
① 保存到工作区
   未保存更改 / 已保存
② 选择文件并提交
   变更文件列表、提交说明、提交按钮
③ 推送
   分支、upstream、未提交提醒、推送按钮
```

- 每步有完成/进行中/阻断状态；
- 推送前展示将推送的 commit 与文件摘要；
- 未提交变更时推送区明确“仅推送已提交内容”；
- 失败保留用户输入；
- 不显示 force push；
- 成功后更新状态并显示远端、分支、时间，不刷新页面。

---

## 8. AI 信息架构

### 8.1 三种作用域

| 作用域 | 入口 | 能力 | 上下文 |
| --- | --- | --- | --- |
| 工作区助手 | 全局导航 `/studio/ai/`；非写作页页头 | 跨文件检索/增删查改、长会话、附件、Artifacts | 工作区 + 显式附加文件 |
| 文档助手 | 写作页一个侧栏入口 | 当前文档问答、续写、摘要、审阅 | 当前文档 + 可选选区 |
| 选区指令 | 文本选区浮层 / 编辑器 AI 菜单 | 润色、改写、翻译、语法修复、diff 应用 | 仅选区 + 最小上下文 |

规则：

- 写作页不重复展示“全局工作区助手”页头按钮；
- 检查器 AI tab 移除，避免与侧栏重复；
- 全屏 AI 与侧栏共用同一连接状态和模型来源，或明确展示两者的分工与状态；
- 任何 AI 操作都显示它将修改哪个范围：工作区、整篇、选区；
- 写入文件的操作在会话内显示目标路径和 diff/变更摘要。

### 8.2 文档助手上下文

侧栏顶部 host 控件：

- 当前文档标题；
- `当前文档 · 已同步` / `当前文档 · 有更新`；
- 选区 chip：`选区 128 字`；
- “同步最新”按钮；
- “跟随最新内容”开关，默认开启，可关闭。

最小协议必须支持 revision 和回执，不能只单向发送文件：

```ts
type ChatContextMessage = {
  type: "inkbloom:chatui-context";
  contextId: string;
  revision: number;
  documentHash: string;
  selection?: string;
  followLatest: boolean;
  files: Array<{ name: string; type: string; text: string }>;
};

type ChatContextApplied = {
  type: "inkbloom:chatui-context-applied";
  contextId: string;
  revision: number;
  appliedAt: number;
};

type ChatContextFailed = {
  type: "inkbloom:chatui-context-failed";
  contextId: string;
  revision: number;
  message: string;
};
```

生命周期：

1. Chat UI ready 后发送 `revision=1` 的初始文档和选区；
2. 正文 hash 或选区变化时生成新 revision，并将界面标记为 stale；
3. 跟随开启时 800ms debounce 发送新 context；发送后显示“正在同步…”；
4. donor 必须真正替换下一轮上下文，而不是重复追加旧附件；完成后回传 `chatui-context-applied`；
5. host 只在 `contextId + revision` 与当前值一致时显示“已同步 · 刚刚”，旧回执直接丢弃；
6. donor 发送用户消息时必须使用最新已回执 revision；若尚未回执，队列等待或提示“上下文尚未同步”；
7. 回执超时或 `chatui-context-failed` 时显示“同步失败”，保留“重试同步”；
8. 跟随关闭时只标记 stale，不自动发送；用户显式同步后才更新 revision；
9. 上下文包含敏感内容时给出提示，不自动扩大范围；
10. 密码、加密内容、被排除的文件不发送，除非用户显式选择。

不允许使用 `contextSent.current` 永久只发送一次，也不允许在 donor 没有回执能力时显示“已同步”。不支持协议的 donor 只能显示“尚未同步”，并明确当前使用首次附件快照。

自动化必须通过 mock `postMessage` 和真实 provider 请求验证：旧稿 → 新 revision → applied 回执 → 下一次模型请求中包含新稿；乱序回执必须丢弃。

### 8.3 全屏 AI

- `/studio/ai/` 使用 §5.2 的全屏宿主栏；
- 从 `returnTo` 恢复合法的 Studio 内部地址；
- 连接状态、重连、失败诊断始终在宿主可见；
- 移动端至少 44px 返回按钮；
- 全屏 AI 仍是工作区助手，不出现第二套聊天 UI。

### 8.4 工作区 AI 文件工具安全

工作区助手可以读、写、重命名、删除和恢复文件，但必须遵守工具审批 UI：

```ts
type WorkspaceCapabilities = {
  read: boolean;
  writeFile: boolean;
  rename: boolean;
  delete: boolean;
  commit: boolean;
  push: boolean;
  reason?: string;
};

type ToolCallReview = {
  id: string;
  sessionId: string;
  requestId: string;
  callId: string;
  argsHash: string;
  action: "read" | "create" | "patch" | "overwrite" | "rename" | "delete" | "restore";
  paths: string[];
  risk: "low" | "medium" | "high";
  expectedHashes?: Record<string, string>;
  diff?: string;
};

type ToolApprovalRequired = {
  type: "tool-approval-required";
  requestId: string;
  callId: string;
  argsHash: string;
  action: ToolCallReview["action"];
  paths: string[];
  risk: ToolCallReview["risk"];
  expectedHashes?: Record<string, string>;
  diff?: string;
};

type ToolApprovalDecision = {
  type: "tool-approval-decision";
  sessionId: string;
  requestId: string;
  callId: string;
  argsHash: string;
  decision: "allow-once" | "allow-session-path" | "deny";
};
```

执行前暂停协议：

1. 模型产生写工具调用后，服务端只解析参数并构建 review；
2. 在调用 `workspace.execute` 之前，SSE/消息流发出 `tool-approval-required` 并挂起该 tool call 的 Promise；
3. `runAiSession` 不得先执行再发卡片；必须是 `approvalGate.await(decision)` 成功后才执行；
4. 审批决议通过受 loopback/origin 保护的 `POST /__studio/ai/approval` 返回，字段为 `sessionId/requestId/callId/argsHash/decision`；
5. `argsHash` 是规范化 JSON 参数的 SHA-256，包含 action、paths、expectedHashes、diff/source 摘要；
6. 批准只对 `callId + argsHash` 的一次执行有效；参数变化、重试重新生成 review；
7. 拒绝时发出 tool-result `{ error: "user_denied" }`，模型可继续解释或提出替代方案，但不得执行；
8. 审批超时（默认 120 秒）、页面关闭、SSE 断开、AbortSignal 触发一律视为拒绝；
9. 聊天重连不得自动重放未批准或结果未知的写工具；
10. `allow-session-path` 只写入服务端会话内集合，仅对非删除动作和默认可写域有效，会话结束即失效；
11. 高风险 delete 只能 `allow-once` 或 `deny`；
12. 若 Chat UI donor 自身负责执行工作区工具，必须在 donor 服务端实现同一 gate 和审批卡；宿主不能只做视觉层审批；
13. 审计卡状态必须区分 `proposed → approved|denied → executed|failed → reverted`。

规则：

- 读操作可自动执行，但显示目标范围；
- create / patch / overwrite / rename / delete 默认需要显式审批；
- 每个工具卡显示中文动作名、目标路径、影响文件数、风险、diff、是否可撤销；
- 提供“允许一次”“本会话允许此路径”“拒绝”；高风险删除不提供会话级自动允许；
- 删除进入回收站，成功后显示“撤销”；
- 写前校验 `expectedHash`；文件已变化时停止并显示冲突 diff，提供“重新读取并重新生成”；
- 批量操作先显示影响清单，超过 5 个文件必须二次确认；
- 部分成功时列出成功/失败/未执行，不能笼统报“操作失败”；
- 重试必须幂等，不重复应用已经成功的补丁；
- 禁止写入 `.git/**`、`.studio-ai/**`、`.env*`、`**/*.pem`、`**/id_rsa*`、`node_modules/**`、`.astro/**`、`dist/**`；
- 可写域默认限制为 `content/**`、`src/content/**`、`config/**`、`public/images/**`；超出需要设置中的显式授权；
- 设置页展示只读的允许根目录、禁止目录和“默认每次审批”策略；
- 移动端工具卡先显示摘要和路径，长 diff 可展开；
- 对话内保留工具审计记录，至少包含目标路径、时间、结果和撤销入口。

验收必须真实覆盖 create、apply patch、overwrite、rename、delete、restore、冲突、拒绝、撤销和部分成功。最关键断言：

- 点击“允许一次”前，目标文件内容与 mtime 不变；
- 点击“拒绝”后不变；
- 批准后只执行一次；
- 同一 argsHash 重试不重复写入；
- 聊天断开/重连不会自动执行；
- 超出允许路径和禁止目录在 review 阶段就被拒绝。

### 8.5 AI 设置

- 设置中显示“工作区 AI”和“编辑器 AI”两组状态；
- 每组包含：连接状态、模型、服务地址（脱敏）、最近检查、测试连接；
- 不显示密钥全文；
- 如果两者共享 provider，配置应合并为一个真相；
- 如果确需分设，说明原因和使用边界；
- 失败提示给可执行步骤，不给无限 spinner。

---

## 9. 响应式与无障碍

### 9.1 目标视口

必须测试：

- 1440×900；
- 1024×768；
- 768×1024；
- 390×844；
- 390×520（短视口）；
- 320×568（重排底线）；
- 200% 浏览器文字缩放：将根字号放大到 200%，并验证无裁切/横向滚动；
- 软键盘展开后的 visual viewport。

### 9.2 触控

- 主要触控目标至少 44×44px；
- 目标之间至少 4px；
- 移动端正文 ≥14px，次要信息 ≥11px；
- 不依赖 hover 才能完成核心操作；
- 斜杠菜单的预览可通过点击展开/收起，不只在 hover 可用。

### 9.3 键盘与焦点

- 所有 popover 打开后焦点可预测；
- Esc 关闭；
- 关闭后焦点返回触发元素；
- menu/listbox 使用 APG 键位；
- tablist 使用 Arrow/Home/End；
- Dialog 使用焦点 trap；
- 不用 `tabIndex={-1}` 隐藏键盘可达控件；
- skip link 在 Studio 内有效；
- 禁止仅通过颜色表达 dirty/error/selection。

### 9.4 Live region

- `role="status"`：保存中、已保存、复制成功、连接中；
- `role="alert"`：字段错误摘要、连接失败、删除失败；
- 上传和预览的大块区域不能整体作为 live region；
- 状态文本保持简短，避免整段说明被重复朗读。

### 9.5 动效

- 仅做 opacity/transform 的短动效；
- 遵循 `prefers-reduced-motion: reduce`；
- 菜单翻侧不得使用会导致 layout shift 的弹簧动画；
- iframe ready 淡入不超过 180ms；
- 主题切换不闪白。

### 9.6 对比度与 iframe token

- 普通正文文字 ≥4.5:1；大字（≥24px 或 ≥19px bold）≥3:1；
- 必须自动测试的组合：
  - 主文字 / surface；
  - 次文字 / surface；
  - 菜单项文字 / active 与 hover 背景；
  - 错误文字 / error container；
  - primary 按钮文字 / primary 背景；
  - Chat iframe 聊天正文 / 消息背景；
  - Chat iframe 侧栏文字 / 侧栏背景；
- 明暗主题、色相变化、200% 文本缩放都执行；
- Chat UI 内部的正文、次文字、边框、hover、错误和主按钮必须使用宿主 token 或数学等价派生；
- 不允许 donor 的固定黑/白/Tailwind 中性色成为忽略主题的第二套表面；
- 验证 `documentElement.dataset.inkbloomEmbedded === "true"`，以及 `color-scheme` 与宿主一致；
- 若某个 donor 组件无法映射 token，必须用宿主语义类覆盖，并以 computed style 断言最终颜色。

---

## 10. 自动化验收矩阵

| 场景 | 断言 |
| --- | --- |
| 斜杠菜单顶部/中部/底部 | menu rect 与 query rect、line rect 均不相交 |
| 斜杠菜单 390×520 | query 完整可见；菜单不遮行；无横向滚动 |
| 斜杠菜单过滤 183→1 | side 不变；顶边不跳；当前项仍可见 |
| 斜杠菜单键盘 | Arrow/Page/Home/End/Enter/Esc 正确；IME 不误触 |
| 斜杠预览异步 | 乱序响应只显示当前项；失败有重试 |
| Chat UI full page | `.is-ready` 存在且 iframe computed opacity=1 |
| Chat UI failure | 20 秒内 failed；重连发起新 src |
| 全屏 AI 宿主 | 返回写作台、重试和诊断可见；returnTo 只允许 Studio 内部路径 |
| 写作侧聊移动端 | 返回文档按钮可见且回到正文 |
| 移动导航 | active destination 在视口内；搜索/新建可操作 |
| 内容筛选 | 清除全部清 query/status/category/kind/page |
| 内容选择 | 不对不可见选择执行动作 |
| 表单校验 | 摘要链接存在；首错 focus；字段 aria-invalid |
| 删除/恢复 | 无原生 confirm；成功后筛选/滚动/焦点保持；可撤销 |
| 媒体 dirty | 相册/封面/照片/上传四 scope + 三视图切换 + 关闭/刷新均 guard；取消保留草稿 |
| 文件状态 | 页头页脚语义一致；错误可重试；网格有空态 |
| 历史分页 | 可加载 >40；无效 commit 有恢复路径 |
| 设置深链接 | 19 个顶层 section 和 16 个子分区进入/刷新/后退/未知回退均通过；移动进入详情可返回 |
| 设置本地化 | 可见 enum 无英文裸值；技术标识除外 |
| AI 上下文 | 改稿后 stale；仅一致 revision 回执后 ready；旧稿/乱序回执不覆盖新稿 |
| AI 文件工具 | 审批前磁盘不变；拒绝/断线/重连不执行；批准仅一次；hash 冲突、回收站撤销、禁止目录和部分成功 |
| 命令面板 | 从写作/设置页可搜索允许文件路径；禁止路径不返回 |
| 主题 | 明暗切换后 Studio、popover、iframe、toast 均继承 token；对比度达标 |
| A11y | 菜单/对话框键盘与焦点回归；live region 范围正确 |

视觉验收：

- 明暗主题各至少一组全页截图；
- 1440 桌面和 390 移动各覆盖内容、写作、文件、历史、设置；
- 斜杠菜单必须有“命令位于底部、菜单翻到上方”的截图证据；
- Chat UI 必须展示 ready，而不是只有加载页；
- 媒体相册必须有 dirty SaveBar 截图；
- 明暗主题和 200% 文本缩放必须有自动对比度结果、中文字体实测和无裁切截图。

---

## 11. 实施拆分

### 批次 A：阻断修复

1. `AnchoredOverlay` + slash anchor union + 键盘/IME + 定位测试；
2. Chat host 状态机 + computed opacity + cache-bust 重连；
3. 媒体 dirty guard + 统一 SaveBar + 导航保护。

### 批次 B：全局一致性

4. 移动导航、active 可见、搜索/新建/工作区菜单；
5. 内容筛选 reducer、单选或真批量、局部更新；
6. 统一 Loading/Empty/Error/InlineError/Toast/ConfirmDialog；
7. 字段级验证与首错聚焦。

### 批次 C：页面重构

8. 文件页状态语义、共享空态、动作分组；
9. 历史分页、筛选、无效 commit、恢复状态；
10. 设置分组、搜索、深链接、移动 master/detail；
11. 发布 stepper 与未提交状态；
12. AI 作用域收敛和上下文同步。

### 批次 D：细节完善

13. 中文 enum、kind 映射、最近文档、命令面板范围；
14. 触屏字号、44px 目标、live region 修正；
15. 公开站点入口可发现性。

并行边界：

- 编辑器工具栏与斜杠菜单共享定位/键盘工具时，只能有一个实现真相；
- 文件与历史可以并行，但共享 `PageHeader`、`AsyncState`、`ConfirmDialog`、`Toast`；
- 设置与媒体可以并行，但共享 `DirtyGuard`、`SaveBar`、`ValidationModel`；
- Chat UI host 与编辑器 AI 可以并行，但必须在同一设置模型下对账，不能各自新增配置；
- 每个批次完成即跑对应 Playwright/unit 断言，不把验收拖到全部结束。

---

## 12. 审查清单

实施设计和代码评审必须逐项回答：

- [ ] 是否仍存在任何菜单/浮层覆盖 `/query`、当前行或选区的路径？
- [ ] 是否使用 `visualViewport`，而不是只看 `window.innerHeight`？
- [ ] 方向键和异步预览是否会让菜单跳边或闪烁？
- [ ] Chat iframe 是否真的 `opacity: 1`，而不只是 DOM 存在？
- [ ] 是否仍有跨域 `contentWindow.location.reload()`？
- [ ] AI 是否有明确作用域和实时上下文状态？
- [ ] 相册元数据、照片元数据、上传队列是否统一 dirty？
- [ ] 破坏性动作是否还有原生 `confirm`？
- [ ] 成功操作是否还调用整页 reload？
- [ ] 表单是否返回字段 path 并聚焦首错？
- [ ] 移动端当前页、搜索、新建、返回是否有可发现入口？
- [ ] 30 个设置域是否仍靠横向滚动？
- [ ] 文件页是否还有“可写/只读”双重真相？
- [ ] 删除是否可撤销，或至少明确不可恢复？
- [ ] 枚举和 `kind` 是否仍直接显示英文内部值？
- [ ] 是否新增了硬编码颜色、字体或第二套主题？
- [ ] 是否把辅助面板做成了覆盖正文的抽屉？
- [ ] 390×520、200% 缩放和软键盘视口是否通过？
- [ ] 键盘、焦点、aria-invalid、aria-describedby、live region 是否正确？
- [ ] 视觉 QA 是否在明暗主题下人工确认可读？

审查通过条件：

1. 本文所有 P0/P1 决策都有明确实现契约；
2. 每条 UX ID 都有验收方式；
3. 不引入第二编辑器、第二聊天 UI、第二发布状态或第二视觉系统；
4. 修复代理能在不重新发明交互的前提下直接拆分任务；
5. P0 回归测试设计可在实施前先写成失败用例。

---

## 13. 设置导航 canonical 模型

顶层 ID 必须与当前 `SettingsView` 源码一致，共 19 个：

| 一级分组 | canonical ID | 类型 | URL | 说明 |
| --- | --- | --- | --- | --- |
| 工作区与外观 | `appearance` | 本地偏好 | `?section=appearance` | 主题、色相、本地保存，不写 YAML |
| 工作区与外观 | `modules` | 只读目录 | `?section=modules` | 模块能力、状态、入口与只读提示 |
| 站点与身份 | `site` | config domain | `?section=site` | `config/site.yaml` |
| 站点与身份 | `profile` | config domain | `?section=profile` | `config/profile.yaml` |
| 站点与身份 | `navigation` | config domain | `?section=navigation` | `config/nav-bar.yaml` |
| 站点与身份 | `sidebar` | config domain | `?section=sidebar` | `config/sidebar.yaml` |
| 站点与身份 | `announcement` | config domain | `?section=announcement` | `config/announcement.yaml` |
| 站点与身份 | `footer` | config domain | `?section=footer` | `config/footer.yaml` + HTML 预览 |
| 内容与阅读 | `article` | config domain | `?section=article` | `config/article.yaml` |
| 内容与阅读 | `postList` | config domain | `?section=postList` | `config/post-list.yaml`；不得写 `post-list` |
| 内容与阅读 | `permalink` | config domain | `?section=permalink` | `config/permalink.yaml` |
| 内容与阅读 | `license` | config domain | `?section=license` | `config/license.yaml` |
| 内容与阅读 | `llms` | config domain | `?section=llms` | `config/llms.yaml` |
| 页面与互动 | `pages` | 包装分区 | `?section=pages&page=about` | 11 个页面域 |
| 页面与互动 | `comments` | config domain | `?section=comments` | `config/comment.yaml` |
| 页面与互动 | `music` | config domain | `?section=music` | `config/music.yaml` |
| 页面与互动 | `interactions` | 包装分区 | `?section=interactions&interaction=fab` | 5 个互动域 |
| 发布与高级 | `publishing` | 连接/发布状态 | `?section=publishing` | 复用发布面板真实状态 |
| 发布与高级 | `umami` | config domain | `?section=umami` | `config/umami.yaml` |

`pages` 子域（11）：

| canonical `page` | 标签 | 文件 |
| --- | --- | --- |
| `about` | 关于页面 | `config/about.yaml` |
| `friends` | 友链页面 | `config/friends.yaml` |
| `moments` | 动态页面 | `config/moments.yaml` |
| `albums` | 相册页面 | `config/albums.yaml` |
| `compass` | 罗盘页面 | `config/compass.yaml` |
| `series` | 系列索引 | `config/series.yaml` |
| `skills` | 技能页面 | `config/skills.yaml` |
| `projects` | 项目页面 | `config/projects.yaml` |
| `timeline` | 时间线页面 | `config/timeline.yaml` |
| `devices` | 设备页面 | `config/devices.yaml` |
| `games` | 游戏页面 | `config/games.yaml` |

`interactions` 子域（5）：

| canonical `interaction` | 标签 | 文件 |
| --- | --- | --- |
| `fab` | 悬浮操作按钮 | `config/fab.yaml` |
| `imageBloom` | 图片色调辉光 | `config/image-bloom.yaml` |
| `contextMenu` | 右键菜单 | `config/context-menu.yaml` |
| `expressiveCode` | 代码块主题 | `config/expressive-code.yaml` |
| `font` | 字体系统 | `config/font.yaml` |

URL 规则：

1. 顶层只写 canonical ID；
2. `pages`/`interactions` 保留包装分区和各自 query 参数；
3. 读取时接受只读别名：`post-list→postList`、`image-bloom→imageBloom`、`context-menu→contextMenu`、`expressive-code→expressiveCode`；
4. 写入/分享时永远使用 canonical ID；
5. 未知 section 回退 `appearance`，显示一次性中文提示；
6. 所有 section 使用同一个 dirty guard；
7. 每个 canonical 值都必须有进入、刷新、后退、直接 URL、未知回退测试；
8. 设置搜索只过滤导航，不改变表单值；搜索结果点击后进入对应 canonical URL。

---

## 14. 主题可读性验收

### 14.1 自动对比度

在浏览器中读取最终 computed color/background，转换为同一色彩空间后计算 WCAG contrast：

- 普通文字 ≥4.5:1；
- 大字 ≥3:1；
- 输入 placeholder 不得低于 3:1；
- 禁用状态可以低于普通文字，但仍需可辨认，且不得作为唯一状态提示。

测试样本：

| 区域 | 前景 / 背景 |
| --- | --- |
| Studio 主文字 | `--on-surface` / `--surface` |
| Studio 次文字 | `--on-surface-variant` / `--surface-container-low` |
| 按钮 | primary 文字 / `--primary` |
| 菜单项 | 文字 / active、hover、普通背景 |
| 表单错误 | 错误文字 / `--error-container` |
| Chat 正文 | iframe 消息文字 / 消息背景 |
| Chat 侧栏 | 侧栏文字 / 侧栏背景 |
| Chat 输入框 | 输入文字 / 输入背景 |

执行组合：

- light + 当前色相；
- dark + 当前色相；
- 根字号 200%；
- 390px 与 1440px；
- 菜单、模态框、toast 打开状态。

### 14.2 iframe token 覆盖

- `initInkbloomHost()` 设置 `data-inkbloom-embedded=true` 后，Chat UI 必须切换到 Inkbloom token 映射；
- 承载正文、次文字、表面、边框、输入、hover、错误和主按钮的组件不得直接以固定黑/白或 Tailwind 中性色作为最终 computed 值；
- 主题变量变化后，iframe 内这些组件的 computed color 必须变化并与宿主语义一致；
- iframe 内文本使用 `--font-sans`，代码使用等宽字体；
- iframe 的 `color-scheme` 与宿主 `documentElement.classList.contains("dark")` 一致；
- 200% 文本缩放不产生水平页面滚动，不裁切按钮或菜单；
- 模糊/透明表面只用于背景，不降低正文对比度。

### 14.3 视觉回归

必须保存：

- 明暗主题的全屏 AI ready 截图；
- 明暗主题的写作侧聊截图；
- 斜杠菜单上下翻侧截图；
- 设置长字段、移动端详情和 sticky SaveBar 截图；
- 媒体 dirty 状态和回收站截图；
- 390×520 短视口截图。

自动对比度失败时阻断合并，不以“看起来还行”作为通过依据。
