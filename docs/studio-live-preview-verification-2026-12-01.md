# 写作台实时预览独立验收

日期：2026-12-01
基线 donor：

- `tools/references/atomic-editor` @ `b6ed65f01bde4510031bc7a495520bc1a7688c66`
- `tools/references/silverbullet` @ `90f93c4ae74d47176beae0d3e9d6efa01326816f`

## 结论

**尚未达到“所有 Inkbloom Markdown/GFM 语法在实时预览中完整可用”。**

当前实现已经修复了主要 Atomic 集成缺口：GFM 表格、任务、删除线、`==highlight==`、图片、smart list、代码语言、GitHub alert、块级数学、HTML 块与 Inkbloom 原生块预览均已生效。但以下 GFM 基础能力仍会保留原始源码，不能标记为完整移植。

## 通过项

- Atomic `markdownLanguage`、`highlightMarkdown`、tables、tasks、highlight、strikethrough、图片和 editing helpers 已接入。
- 真实 live 模式中 `.cm-atomic-table`、`.cm-atomic-task-checkbox`、`.cm-atomic-highlight` 均可见。
- `> [!NOTE]` 已进入 Inkbloom 原生 alert iframe。
- `$...$` 块级数学已进入原生 KaTeX iframe。
- `<details>` 已进入原生 HTML iframe。
- 183 条语法目录中，advanced 条目扫描通过的单元测试为 `8/8 PASS`。
- 真实 `Obsidian live preview`、`Atomic donor feature set`、移动端宽表、smart list 的 Playwright 子集为 `4/4 PASS`。

## 失败项

### 1. GFM 引用式链接

输入：

```md
Read the [documentation][docs].

[docs]: /about/ "Documentation"
```

真实 live DOM 仍显示：

```text
Read the documentation[docs].
[docs] /about/
```

没有渲染成指向 `/about/` 的原生链接，也没有在非活动行隐藏引用定义。

### 2. GFM 引用式图片

输入：

```md
![Local photograph][photo]

[photo]: /images/albums/AcgExample/08.webp
```

真实 live DOM 仍显示引用源码，`.cm-atomic-image` 为 0，未渲染 `<img>`。

### 3. GFM footnote 上下文不完整

输入：

```md
A statement with a footnote[^note].

[^note]: Supporting information for the statement.
```

扫描器把引用行作为 inline 块发送到原生 renderer，但没有把定义一起发送。iframe 内仍显示原始 `A statement with a footnote[^note].`，`footnotes` 节点为 0。定义行被隐藏/替换，却没有形成可用的脚注预览。

### 4. smart punctuation

输入：

```md
"A quoted phrase" -- a pause --- and an ellipsis...
```

live DOM 仍原样显示 `--`、`---`、`...`，未经过 Inkbloom 的 GFM smart punctuation。

## 根因

- `advanced-blocks.ts` 对 footnote/引用定义只识别局部行，不能把定义上下文传给 `/__studio/preview/`。
- Atomic 的 `inlinePreview` 未覆盖 reference link/image、footnote 和 smart punctuation；当前代码没有为这些条目提供原生 fallback。
- `tests/studio-live-preview.test.mjs` 的 183 条目断言排除了 `basic`/`gfm`，只验证高级语法扫描；`affine-editor.spec.ts` 新测试只覆盖 inline link、普通图片，不覆盖 reference/footnote/smart punctuation。
- `inkbloom-block-preview.ts` 仍是 Inkbloom 自写的简化块 widget；虽然已借鉴 SilverBullet 的光标/选择行为，但没有完整移植 SilverBullet 的 reference/context resolution 与 widget lifecycle。

## 修复要求

1. 将 reference link/image/footnote 的定义与引用一起解析，或把完整上下文发送到原生 renderer；不能只发送引用所在行。
2. smart punctuation 在 live 模式应用与 Inkbloom 发布管线一致的变换。
3. 增加真实 live DOM 测试覆盖全部 50 个 `basic` + `gfm` 条目，断言非光标行不显示原始标记，且链接/图片/脚注节点存在。
4. 保留当前已通过的表格、任务、高亮、alert、math、HTML 和 183 条高级语法测试。

## 证据

- 实时矩阵截图：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-live-preview-matrix-after2.png`
- GFM 引用/脚注截图：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-live-gfm-checklist-after.png`
- 真实 live 子集：`pnpm.cmd exec playwright test tests/site/affine-editor.spec.ts -g "Atomic donor|Obsidian live preview|Wide table|smart lists"` → `4 passed`
- 单元测试：`node --experimental-strip-types --test tests/studio-live-preview.test.mjs` → `8 passed`
