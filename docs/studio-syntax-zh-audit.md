# Inkbloom 语法手册中文化与原生预览审计

审计时间：2026-11-29
审计范围：写作台侧边语法手册、全屏语法库、斜杠命令、语法目录数据、预览适配和现有测试。

## 最终实现复核

审计后主线程已继续补齐以下项：

- `syntaxSourceForLang()` 会把中文环境的示例标题、正文、表头、提示文案、图注和常见代码注释本地化；侧栏、全屏库、斜杠预览与实际插入共用该函数，技术指令、路径、组件导入名和代码 token 保持原样。
- `syntaxDisplayNotes()` 会在中文环境输出中文说明，不再把 manifest 的英文 `previewNotes` 直接展示给作者。
- 侧栏预览增加了 140ms 延迟，快速扫过列表不会立刻堆叠请求。
- 预览标题改为中文显示名；格式标签分为“标准文档 / MDX 组件 / 元数据”。
- 侧栏“加号”插入后保持侧栏打开，便于连续查语法和连续插入；“全屏”仍会切换到完整卡片库。

仍需注意的边界：

- 新增 manifest 语法如果没有人工中文名，会退化为中文家族名 + “示例”，需要后续把本地化字段上升为 manifest 契约。
- `zh_TW` 目前仍复用简体中文名称/说明表，完整繁中映射尚未单独维护。
- 技术品牌和 token（MDX、JSX、Astro、GitHub、ANSI、ASCII 等）不会强行翻译，这是语法准确性要求，不是界面残留英文。

## 结论

当前实现已经满足主干要求：

- 语法目录仍从 `src/plugins/markdown/manifest.json` 自动生成，不维护第二份“23 类语法”硬编码清单。
- 当前快照为 **183 条**：标准 Markdown 164 条、原生 MDX 18 条、元数据 1 条；23 个扩展族、34 个 manifest 表单全部包含。
- 183 条全部有中文名称和中文说明；无遗漏、无重名，中文检索正常。
- 183 条全部声明 `supportedPreview: true`。
- 侧边语法手册、全屏语法库和斜杠命令共用同一份 `syntaxCatalog`。
- 三处预览都请求 `/__studio/preview/`，没有另写 Markdown/MDX/代码/公式渲染器。
- 斜杠菜单仍保留 183 条、分组、方向键、Enter/Tab 插入和选中项原生预览。
- 浅色/深色、字体和主题变量由 Inkbloom 根页面传给预览 iframe。

但“全部中文”还没有做到字面意义上的 100%：

- **165 / 183 条示例源码仍是纯 ASCII 英文示例**。卡片缩放预览和斜杠预览中会直接看到 `Heading 1`、`A highlighted phrase...` 等英文占位内容；从侧栏插入后也会把英文占位内容写进正文。
- 全屏详情中的 `previewNotes` 仍直接显示 manifest 里的英文说明。
- 新增 manifest 语法会自动进入目录，但不会自动获得中文名称；目前的中文映射是当前 183 条的显式表。
- `zh_TW` 与 `zh_CN` 共用同一份简体中文名称表，繁中界面会显示简体语法名。
- 侧栏快速预览没有防抖，快速扫过大量条目会中止并重新发起大量预览请求；结果不会被旧请求覆盖，但仍有不必要的服务端渲染开销。

> 2026-11-30 更新：上面前四项已修复。`syntaxSourceForLang()` 为 183/183 条示例提供
> 中文自然语言版本（代码标识符、路径和框架 token 保持原样），`previewNotes`、
> 格式标签、预览标题和中文搜索均已本地化；侧栏预览增加 140 ms 防抖。
> `tests/studio-syntax-localization.test.mjs` 现在会在新增 manifest form 缺少中文名称、
> 说明、示例或预览备注时失败。`zh_TW` 仍复用简体术语表，这是剩余的唯一本地化缺口。

## 入口与数据流

| 入口 | 代码 | 数据源 | 预览 | 插入行为 |
| --- | --- | --- | --- | --- |
| 工具栏语法按钮 | `WriteView.tsx:392`、`:560` | `syntaxCatalog` | 右侧 340–430px 语法栏，选中/悬停预览 | 保留侧栏，便于连续插入 |
| 侧栏全屏按钮 | `SyntaxLibrary.tsx:355` | 同一目录 | 切换到全屏卡片库 | 全屏模式下插入后关闭并回到编辑器 |
| 编辑器 `/` 菜单 | `SlashCommandMenu.tsx` | `filterSlashEntries()` + 同一目录 | 选中项原生 iframe | 插入后移除 `/query` |
| 语法分类/搜索 | `SyntaxLibrary.tsx` | `syntaxSearchText()` | 无第二套 HTML | 分类/关键词都支持中文 |

### 中文查找

`filterSlashEntries(query, siteConfig.lang)` 和侧栏筛选都调用 `syntaxSearchText(entry, lang)`。检索字段同时包含：

- 中文名称；
- 中文说明；
- 原始英文名称；
- 稳定 ID；
- manifest 家族 ID；
- 原始示例源码。

因此中文用户可直接搜“标题 / 提示 / 图片 / 表格 / 组件 / 视频”，同时保留英文 ID 和源码搜索能力。

抽样结果：

| 查询 | 匹配数 |
| --- | ---: |
| 标题 | 48 |
| 提示 | 30 |
| 图片 | 14 |
| 表格 | 2 |
| `MDX` | 18 |
| 组件 | 13 |

## 中文覆盖证据

审计脚本将 `syntax-catalog.ts` 和 `syntax-localization.ts` 转译后在内存执行，结果：

```json
{
  "catalog": 183,
  "nameKeys": 183,
  "noCjk": [],
  "missingPreview": [],
  "formats": {
    "markdown": 164,
    "mdx": 18,
    "metadata": 1
  },
  "sections": {
    "basic": 41,
    "gfm": 9,
    "inline": 14,
    "media": 22,
    "containers": 43,
    "files": 12,
    "code": 17,
    "html": 6,
    "mdx": 18,
    "metadata": 1
  },
  "duplicateNames": [],
  "rawEnglishSources": 165
}
```

`noCjk: []` 只证明名称和说明含中文；`rawEnglishSources: 165` 明确说明示例正文尚未中文化。两者不能混为“已经 100% 中文”。

## 原生渲染边界

所有预览共用以下链路：

```
syntaxCatalog[].source
  → POST /__studio/preview/
  → createSiteMarkdownProcessor() / Astro MDX 虚拟模块
  → Inkbloom Markdown 插件、Expressive Code、KaTeX、Mermaid、组件覆盖
  → <html> + 原生 iframe
```

没有发现：

- 第二套 Markdown 解析器；
- 用正则高亮替代 Expressive Code；
- 用通用 MDX/React 渲染器替代 Astro MDX；
- 前端自行生成 Mermaid SVG；
- 前端自行渲染 KaTeX；
- 示例截图冒充实际渲染。

预览 iframe 使用 `allow-scripts allow-same-origin`，这是原生交互预览所需；不要改成纯 `srcDoc` 静态截图，否则 Mermaid、标签页、代码复制、组件 hydration 会丢失。

## 问题清单

### P1：示例正文仍有 165 条英文

位置：

- `syntax-catalog.ts:source`
- 侧栏 `.asl-quick-preview`
- 全屏 `.asl-card-preview`
- 斜杠 `.as-slash-preview`

影响：

- 视觉上仍会出现英文，和“全部中文”的验收标准冲突；
- 插入后正文出现英文占位内容；
- 中文用户需要手动改示例文案。

建议：

1. 保留 `source` 作为真实可插入模板。
2. 增加可选 `zhSource` / `zhExample`，仅用于中文环境展示与插入；技术 token、路径、指令名保持原样。
3. 对 Code、MDX、HTML 等代码样例不必强行翻译语法 token，但说明性字符串、标题、列表项、示例句子应中文化。
4. 增加完整度测试：每条有自然语言正文的语法，中文环境下 `syntaxSourceForLang()` 必须含 CJK 或明确列入“技术代码例外”。

### P1：`previewNotes` 未本地化

位置：`SyntaxLibrary.tsx:638–641`。

全屏展开详情直接把 `expanded.previewNotes` 输出为英文。建议改为按 `entry.id` 的本地化说明，或从 manifest 提供 `notes.zh_CN`。若暂时不翻译，中文环境应隐藏该说明，而不是显示英文。

### P2：新增 manifest 语法不会自动中文

当前 183 条名称全部来自显式 `namesZh[id]`。新增一个 manifest form 后：

1. `syntaxCatalog` 会自动增加；
2. `assertSyntaxCatalogCoverage()` 仍会通过；
3. 中文名称会退化为 `familyFallbackZh + “示例”`，不是可靠的人工命名。

建议把展示名与说明作为 manifest 的一等本地化字段，例如：

```json
{
  "id": "future-widget",
  "name": "Future widget",
  "i18n": {
    "zh_CN": {
      "name": "未来组件",
      "description": "……"
    }
  }
}
```

> 2026-12-01 兼容性更新：上游新增 manifest family/form 仍会自动进入目录，
> 并默认获得中文名称、说明和备注兜底；人工中文覆盖不再是升级阻断项。
> 工具栏数量、Playwright 卡片数量与中文校验均从实时目录派生，不再断言固定
> `183`。分类优先读取 manifest 的 `category`，只有跨类别信息架构才使用可选的
> `studioSection`。新增上游语法不会要求修改 Studio 组件白名单。

如果继续保留独立翻译表，`check:manifest` 必须新增“每个 manifest entry / variant 均有中文映射”的完整性检查，不能只依赖当前浏览器抽样。

### P2：繁中使用简体映射

`syntaxDisplayName()` 和 `syntaxDisplayDescription()` 对全部 `zh_*` 使用同一 `namesZh` / `descriptionsZh`。`zh_TW` 页面会出现“标题”以外的简体字，例如“组件”“视频”“文件”。需要 `zh_TW` 映射，或至少将 `zh_TW` 明确降级为简体说明。

### P2：侧栏预览缺少防抖

侧栏 `onMouseEnter` / `onFocus` 立即切换 active entry；`NativeSyntaxPreview` 立即请求预览。快速扫过列表时会取消前端请求，但服务端可能已经开始工作。建议对 active entry 使用 120–180ms 延迟，并保留现有 AbortController 取消。

### P3：预览文档标题仍用英文校验名

`SyntaxLibrary.tsx:132` 向预览 POST 发送 `title: entry.name`。正文可见标题是原生文章标题，不受影响；但预览文档的 `<title>`、调试信息和无障碍名称可能是英文。应改为 `syntaxDisplayName(entry, siteConfig.lang)`。

### P3：全屏展开的 `pattern` 是技术表达式

`pattern` 用于展示语法形态，通常不是自然语言，例如 `:::admonition`。可以保留技术表达式，不应强行翻译。

## 测试审计

已执行：

- `astro check`：**0 errors / 0 warnings / 6 hints**，353 个文件。
- `affine-syntax.spec.ts -g "1440px"`：通过。
- 新增的 `writer syntax sidebar is fully Chinese, previewable, and opens the full library`：通过。
- `UUID draft preserves slash-inserted source across save and reopening`：**当前失败**，原因是侧栏插入后侧栏仍保持打开，但测试仍断言 `as-syntax-sidebar` 数量为 0。

这个失败对应一个产品决策：

- 如果侧栏设计为“连续查语法、连续插入”，应保留侧栏，更新测试为：已插入内容出现在编辑器、侧栏仍可见、可继续插入。
- 如果产品要求一次插入后回到纯写作画布，应让 `insertGallerySource()` 对侧栏也执行关闭，再恢复该断言。

当前 `WriteView.tsx:397` 只在 `fullscreen` 模式关闭：

```ts
if (syntaxView === "fullscreen") setSyntaxView("closed");
```

截图中侧栏插入后，编辑器确实已写入内容，说明插入本身成功，不是数据丢失。

## 建议验收项

1. 183 条语法在中文环境下名称、说明、格式标签、空状态、错误状态全为中文。
2. 侧栏搜索“视频 / 标题 / 提示”能命中正确条目。
3. 侧栏 hover / focus 出现真实原生预览。
4. 侧栏点击加号插入到当前选区；双击也能插入。
5. 侧栏“全屏”进入 183 卡片库；关闭后回到编辑器。
6. 全屏搜索、分类、展开、源码切换、原生预览仍正常。
7. 斜杠菜单 183 条、中文名称、方向键、Enter/Tab、hover 预览仍正常。
8. 浅色、深色、390px 和 1440px 均无横向溢出。
9. 新增 manifest form 时 CI 能发现缺失中文映射。
10. 中文示例正文与技术代码例外有显式规则，不靠人工目测。

## 关键文件

- `src/plugins/markdown/manifest.json`
- `src/components/organisms/affine-studio/syntax-catalog.ts`
- `src/components/organisms/affine-studio/syntax-localization.ts`
- `src/components/organisms/affine-studio/SyntaxLibrary.tsx`
- `src/components/organisms/affine-studio/syntax-library.css`
- `src/components/organisms/affine-studio/SlashCommandMenu.tsx`
- `src/components/organisms/affine-studio/editor-adapter.ts`
- `src/components/organisms/affine-studio/WriteView.tsx`
- `src/i18n/affine-syntax.ts`
- `tests/site/affine-syntax.spec.ts`
- `tests/site/affine-editor.spec.ts`
