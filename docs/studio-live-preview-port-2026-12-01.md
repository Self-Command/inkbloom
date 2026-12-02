# 写作台实时预览完整移植记录

日期：2026-12-01
范围：`/studio/write/` 的实时预览、源代码、阅读三模式

## 结论

实时预览不再只接四个零散扩展。当前以两个固定提交的完整源码为模板，补齐 Atomic Editor 的默认编辑能力，并将所有 Inkbloom 高级语法统一送到原生 `/__studio/preview/` 渲染。

## Donor 源码

源码完整克隆到本地参考目录，目录已由 `.gitignore` 排除：

```text
tools/references/atomic-editor
tools/references/silverbullet
```

| Donor | 固定提交 | 用途 |
| --- | --- | --- |
| `kenforthewin/atomic-editor` | `b6ed65f01bde4510031bc7a495520bc1a7688c66`（v0.6.2） | GFM 实时装饰、marker 隐藏、光标揭示、图片、WYSIWYG 表格、任务、代码语言、smart list、强调配对、阅读只读 |
| `silverbulletmd/silverbullet` | `90f93c4ae74d47176beae0d3e9d6efa01326816f` | 自定义块 Widget、光标进入恢复源码、原子块选择、对象预览式块生命周期 |

许可证随源码保留：

- `LICENSE.atomic-editor`
- `LICENSE.silverbullet`

## 已接入能力

| 能力 | 当前实现 |
| --- | --- |
| GFM | `markdown({ base: markdownLanguage })`，表格、删除线、任务列表、自动链接 |
| 行内实时预览 | `inlinePreview()`；marker 在光标离开后隐藏，进入时恢复 |
| 标题、强调、链接、行内代码 | 使用 Atomic 原始装饰与 CSS |
| `==高亮==` | Atomic `highlightMarkdown` parser extension |
| 图片 | Atomic `imageBlocks()`；表格单元格图片由表格 widget 渲染 |
| 表格 | Atomic `tables()`；单元格直接编辑，宽表横向滚动，不回推页面宽度 |
| 任务列表 | Atomic checkbox；点击直接写回 Markdown 源码 |
| Smart list | `markdownKeymap` + `startAsteriskList` |
| 强调自动配对 | `extendEmphasisPair` |
| 代码围栏自动闭合 | `autoCloseCodeFence` |
| 围栏语言高亮 | `@atomic-editor/editor/code-languages`，按需加载 20 种语言 |
| 多选区 | `EditorState.allowMultipleSelections` + `rectangularSelection()` |
| 搜索/替换 | 保留 Inkbloom 现有完整搜索替换面板，不重复挂载 donor 的精简查找面板 |
| 中英文字体 | 所有 `--atomic-editor-*` token 映射到 Inkbloom 字体、颜色、圆角、明暗主题 |
| 阅读模式 | 继续使用 Inkbloom 原生阅读 iframe；Atomic `readOnlyExtension` 仍由模式模块导出 |

## Inkbloom 原生渲染

`advanced-blocks.ts` 扫描所有高级语法块，`inkbloom-block-preview.ts` 只通过 `/__studio/preview/` 渲染：

- `:::` / `::::` 容器、`::directive`、`@[leaf]`；
- `@include`、导入、导出；
- HTML 块、小写语义 HTML、MDX 组件、Fragment、表达式、注释；
- `> [!NOTE]` 等提醒块；
- `$...$`、`$$...$$`、`\[...\]` 数学；
- `[+annotation]`、带属性 marker、footnote、spoiler、audio-reader；
- Mermaid、file-tree、code-tree、expressive-code 围栏；
- 183 条语法目录中不属于基础/GFM 的条目。

frontmatter 继续只在源码层显示，不发送到预览端点，避免密码等字段泄漏。

当前 183 条目录审计中，除 Atomic 已原生处理的普通 marker、仅图注图片和不产生可见输出的 HTML 注释外，其余高级条目均被原生块扫描覆盖。

## 明确不复制的 donor 功能

| 功能 | 原因 |
| --- | --- |
| Atomic 的精简查找面板 | Inkbloom 已有更完整的查找与替换面板，避免两个搜索入口冲突 |
| Atomic 独立 Read-only 编辑器 | 阅读模式必须使用 Inkbloom 原生页面渲染；不能引入第二套阅读 DOM |
| Atomic wiki links | Inkbloom 原生 Markdown 管线没有该语法；接入会造成“编辑器显示但发布后不渲染”的语义漂移 |
| SilverBullet 的 Lua/命令运行时 | 只移植块预览生命周期与光标揭示模式；Inkbloom 不使用 SilverBullet 运行时 |

## 验证

```powershell
node --experimental-strip-types --test tests/studio-live-preview.test.mjs
pnpm.cmd exec playwright test tests/site/affine-editor.spec.ts
pnpm.cmd check
```

覆盖：

- GFM 表格、任务、删除线、高亮、链接、图片；
- Atomic 表格 cell 编辑与 390px 宽表横向滚动；
- 任务 checkbox 写回源码；
- smart list、强调配对、围栏自动闭合；
- Inkbloom 原生 alert、code-tree、MDX、HTML、数学和所有高级目录条目；
- 三模式切换、主题继承、移动端不产生页面横向溢出。
