# Studio 上游兼容性与扩展性审计

日期：2026-12-01
范围：Studio 路由、导航、内容模型、站点配置、数据模块、Markdown 语法、AI 上下文、媒体字段与测试契约。
目标：避免写死当前 Inkbloom 版本；上游新增字段、集合、模块或语法时，系统应自动发现、保留未知数据，并给出可操作的升级提示。

## 结论

当前项目已经具备三项可靠基础：

1. `src/plugins/markdown/manifest.json` 是 Markdown 扩展语法的单一真源，`scripts/check-markdown-manifest.mjs` 会检查路径、运行时、样式和非法 ID。
2. `src/integration/collections.manifest.json` 与 `content.config.ts` 有双向契约测试，内容集合不是只靠口约维护。
3. 数据工作区写入会保留未知字段，相关回归位于 `tests/studio-data.test.mjs`。

但 Studio 外壳、站点配置表单和媒体字段仍存在明显的版本耦合。上游新增内容时，最可能出问题的不是 Markdown，而是“外壳注册表、配置 allowlist、表单字段和三处重复的页面清单”。

## P0：会影响本轮验收或上游升级

### P0-1 AI 侧栏没有持续同步当前编辑文稿

证据：`src/components/organisms/affine-studio/LibreChatPanel.tsx`

- `latest.current` 会随 React props 更新。
- 但 `sendContext()` 只在 iframe 发出 `inkbloom:librechat-ready` 时调用一次。
- 文档内容、文档 id 或选区后续变化，没有再次发送 `inkbloom:librechat-context`。

影响：AI 可能拿到打开侧栏时的旧快照，而不是“正在编辑文件”的当前内容。文档切换后尤其明显。

根因修法：对 `document.id`、正文和选区建立防抖同步；ready 后再次发送最新快照；避免按每个按键发送全文。

### P0-2 站点配置服务使用手写 allowlist，上游新增字段会被拒绝

证据：

- `src/integration/studio-site-config.ts` 的 `assertAllowedKeys`、`objectValue` 和各 `validateXxx()`。
- 每个配置域都手写允许键、类型、枚举和嵌套结构。
- `src/components/organisms/affine-studio/site-config-model.ts` 手写 32 个配置域定义。

影响：Inkbloom 上游新增 `site.yaml`、`comment.yaml` 等字段时，Studio 会把它判为“不受支持”，不是原样保留。表单与后端校验也会发生双层漂移。

根因修法：从配置类型/schema 生成字段目录；未知字段单独保留；仅对已被表单接管的字段执行强校验，未知字段使用通用 JSON/YAML 值校验和 AST 写回。

### P0-3 媒体 URL 字段没有统一快捷上传

证据：

- `SiteConfigSections.tsx` 中头像、横幅、音乐封面等仍主要是 `type="url"` 文本输入。
- `DataWorkspace.tsx` 对 `url` 字段仅渲染 URL 输入，没有媒体类型和上传能力。
- 只有编辑器媒体插入和媒体库具备完整安全上传。

影响：结构化配置无法复用已有的安全上传、预览和媒体库，用户必须手填路径；上游把字段语义从普通 URL 改为图片/视频/音频后，表单无法自动升级。

根因修法：字段 schema 增加媒体能力（`mediaKind`、`accept`、`preview`），统一渲染 URL + 上传 + 媒体库按钮，并复用 `studio-media-assets` 的 MIME/大小/magic bytes 校验。

## P1：扩展时容易漏改

### P1-1 Studio 页面身份重复在四处

证据：

- `src/components/organisms/affine-studio/types.ts` 的 `StudioView` union。
- `src/pages/studio/[...view].astro` 的静态路径列表。
- `StudioApp.tsx` 的 `navigation` 数组。
- `StudioApp.tsx` 的 `navigationCopy` 十种语言对象。

影响：新增一个 Studio 页面至少改四处，且容易漏掉翻译、静态路径或渲染分支。

建议：建立 `StudioViewDefinition` registry，统一描述 id、path、icon、label key、renderer；路由、导航和页面标题都从该 registry 派生。

### P1-2 固定数量测试会阻碍上游扩展

证据：

- `tests/studio-modules.test.mjs` 固定断言模块数 `27`。
- `tests/site/affine-modules.spec.ts` 固定卡片数 `27`。
- 语法 UI 的 183 条和 34 个 manifest forms 也作为当前数量展示。

影响：这些测试在正确新增上游模块时会失败。数量适合做“本次快照”，不适合作为长期兼容契约。

建议：断言 registry 与各自 manifest 派生数量一致；固定数量只保留在快照/发布验收中。

### P1-3 模块 registry 的源路径混合了必需文件、可选内容文件和回退文件

证据：`studio-modules.ts` 中多个 `content/config/*.yaml` 在当前内容仓并不存在，实际回退到 `src/config/*.ts`。

影响：无法区分“源文件丢失”和“合法的回退路径”，也难以为上游同步给出准确提示。

建议：将 `sourcePaths` 拆成 `requiredPaths`、`optionalPaths`、`fallbackPaths`，或在 registry 中记录解析顺序和当前解析结果。

### P1-4 标准 Markdown/GFM 与扩展 variants 仍由人工维护

证据：`syntax-catalog.ts` 的 `extensionVariants` 和维护型手工条目。

影响：manifest 内新增的 Inkbloom 扩展有执行式覆盖保护；但 Astro/GFM 标准语法升级不会自动进入目录。

建议：把标准语法也登记到独立的 standard grammar manifest；至少将当前手工 variants 的 id 与渲染测试挂钩。

## P2：可维护性优化

- `SiteConfigSections.tsx` 已接近 100 KB，应该拆成通用字段渲染器 + 域级 adapter，而不是继续增长。
- `studioContentKinds` 目前四种类型固定；建议从 collections manifest + 能力声明生成。
- `data-schemas.ts` 已有结构化字段定义，但字段类型只有 `text/url/icon` 等；应补 `media`、`markdown`、`select`、`reference` 等通用类型。
- `StudioView` 的渲染使用 if/else 链，新增页面必须改 JSX；应改为 registry renderer。

## 已有可靠机制

- Markdown manifest 校验：ID、状态、类别、路径、运行时、样式包和 deprecated replacement。
- `authoring-index.json` 由 manifest 与语法目录生成，并校验数量和 digest。
- `collections.manifest.json` 与 `content.config.ts` 双向对齐。
- 数据模块写入保留未知字段，避免上游新增属性被表单清掉。
- Studio module registry 有唯一性、surface/status、source path 的基本断言。

## 本次新增契约测试

新增 `tests/studio-upstream-contract.test.mjs`，覆盖：

1. `StudioView`、静态路由和导航 id 三方一致。
2. 每个 Studio 模块至少有一个可解析的真实源路径。
3. 每个内容集合都有对应的 Studio content kind。
4. 每个数据模块的 `sourcePath` 确实导出声明的 `exportName`。

验证：

```text
node --test tests/studio-upstream-contract.test.mjs
4 passed
```

这组测试不会替代真正的 schema-driven 重构，但能阻止后续上游新增内容在无提示情况下漏关注册表。

## 2026-12-01 语法注册表收口

P1-2 中与 Markdown 语法相关的固定数量已移除：

- 工具栏“全部语法（183）”改为实时 `syntaxCatalog.length`。
- Playwright 侧栏、全屏库、命令面板的卡片数量从测试内动态加载的 catalog 派生。
- 中文校验不再绑定 183 条人工映射；当前条目继续要求中文覆盖，未来上游条目
  先使用中文兜底，不会阻断升级。
- 语法分组不再维护 family ID 白名单。现有 23 个 family 使用 manifest
  `category` 自动归类；只有跨类别的 6 个 family 使用可校验的可选
  `studioSection`：
  - `code-tree`、`file-tree`、`include` → `files`
  - `audio-reader`、`image-grid`、`image-presentation` → `media`

新增 `tests/studio-upstream-compatibility.test.mjs`，用一份合成 manifest
模拟上游新增 family、增加 form 和声明 `studioSection`，验证目录、分组、
中文兜底和计数全部无需修改 Studio 源码。当前结果为 3/3 passed。

仍需由结构化配置重构收口的 P0/P1：

- 站点配置手写 allowlist（P0-2）；
- 媒体 URL 快捷上传（P0-3）；
- Studio 模块 source path 的 required/optional/fallback 分层（P1-3）；
- 标准 CommonMark/GFM 语法清单仍为人工维护（P1-4，低于 Inkbloom 扩展的
  升级频率，不应和 manifest family 升级混为一谈）。

## Studio 外壳注册表落地

`P1-1` 已按单一 descriptor 收敛，当前事实源为：

- `src/components/organisms/affine-studio/studio-views.ts`
  - `studioViews`：id、route segment、path、icon、shell、导航顺序、面包屑能力和十语言短标签；
  - `StudioView`：从 descriptor 的 id 自动派生，不再在 `types.ts` 维护第二份联合类型；
  - `studioNavigationViews`：导航按 descriptor 顺序派生；
  - `studioStaticRouteEntries()`：Astro 路由按 descriptor 生成；
  - `studioViewForSegment()` / `isStudioView()`：未知路由拒绝，不静默落到内容页。
- `src/components/organisms/affine-studio/studio-view-renderers.tsx`
  - `Record<StudioView, ComponentType<...>>`，新增 view 漏 renderer 会由 TypeScript 报错。
- `src/pages/studio/[...view].astro`
  - 静态路径从注册表派生，并校验请求的 view。
- `StudioApp.tsx`
  - 导航、标签、图标、面包屑、全屏 shell 和路由渲染均从注册表读取，不再维护独立数组或 if/else 链。

验证：

- `node --test tests/studio-upstream-contract.test.mjs tests/studio-view-registry.test.mjs`
- `pnpm.cmd exec playwright test tests/site/affine-navigation-labels.spec.ts`

新增页面时需要在同一注册表文件补充 `StudioView` 联合类型与 descriptor，并在 renderer registry 增加实现；静态路由、导航顺序、图标、标题、面包屑和未知路由校验会自动跟随，不再分别修改 Astro 路径、`StudioApp` 数组和十语言对象。上游若新增语言而尚未提供短标签，会回退英文，不会出现空导航。
