# 写作台 Obsidian 三模式

## 模式

| 模式 | 行为 |
| --- | --- |
| 实时预览 | 同一个 CodeMirror 6 编辑器；普通 Markdown 隐藏 marker，光标进入节点时恢复源码；Inkbloom 块级语法通过 `/__studio/preview/` 原生渲染 widget，点击 widget 回到源码 |
| 源代码 | 原始 Markdown/MDX 源码，不启用 live decorations，保留完整语法与撤销历史 |
| 阅读 | 只读；复用现有 Inkbloom `/__studio/preview/` iframe，保证 183 条语法与站点渲染逐像素一致 |

分屏模式已从状态、按钮、CSS 和移动端逻辑中彻底移除。

## 成熟实现来源

### 实时预览

- `@atomic-editor/editor@0.6.2`
- Commit `b6ed65f01bde4510031bc7a495520bc1a7688c66`
- MIT
- 使用其 GFM 基语法、`inlinePreview`、`highlightMarkdown`、`imageBlocks`、
  `tables`、任务 checkbox、smart list、强调/围栏输入辅助、代码语言注册表和
  只读扩展
- 只复用 CodeMirror 6 扩展，不引入第二套编辑器

### Inkbloom 块级 widget

- 参考 `silverbulletmd/silverbullet`
- Commit `90f93c4ae74d47176beae0d3e9d6efa01326816f`
- MIT
- 参考 `client/codemirror/widgets/custom_syntax_widget.ts`、`object_preview.ts` 的 ObjectPreview / cursor-reveal 模式

## 实现

- `src/components/organisms/affine-studio/live-preview/editor-mode.ts`
  - `live | source | reading`
  - 使用单个 CodeMirror `Compartment` 切换扩展，不重建编辑器，不丢 undo history
- `src/components/organisms/affine-studio/live-preview/advanced-blocks.ts`
- 识别 Inkbloom 容器、叶指令、Mermaid、file-tree、include、MDX、批注、公式等块
- `src/components/organisms/affine-studio/live-preview/inkbloom-block-preview.ts`
  - 将单块 POST 到 `/__studio/preview/`
  - 行内语法使用 `presentation: "inline"`，容器/fence 使用 `"gallery"`
  - 使用内容 hash + documentId + presentation 缓存
  - iframe 以确定性的 24px/72px 初始高度出现，加载后按 Inkbloom 内容高度测量
  - 光标进入块时恢复源码
- 覆盖容器、叶指令、HTML、MDX、数学、提醒块、注释、media、include、代码围栏
  与 183 条语法目录中的高级条目
- `src/pages/studio/preview/[...document].astro`
  - 注入全部 `src/styles/markdown/*.css`
  - 注入 `src/styles/mermaid.css` 和 KaTeX 样式，避免高级语法缺 CSS
- `live-preview/live-preview.css`
  - 将 Atomic 的 `--atomic-editor-*` token 映射到 Inkbloom/AFFiNE 语义 token

## Frontmatter 属性面板

文章顶部 `--- ... ---` 不再直接显示 YAML。`FrontmatterProperties` 使用
SilverBullet Object Form 的字段类型模型渲染为 Obsidian Properties 风格：
文本、数字、布尔、日期、标签/数组、媒体、链接、对象和未知字段分别显示。
实时预览中可显式查看/收起源码，阅读模式在正文 iframe 上方复用同一面板。
密码、token、private key 等敏感键只显示“已隐藏”，属性值不会写入 DOM；
属性 widget 不会把 frontmatter 发送到 Markdown/MDX 预览服务；阅读模式继续使用
现有 `publicDocument` 请求以保留原生页面标题解析。

## 安全边界

- frontmatter 由本地属性面板渲染，属性 widget 不进入实时预览请求；敏感字段只显示已隐藏。
- Reading 模式使用 `publicDocument()` 已脱敏的 preview 请求。
- 实时预览请求只发送当前块，不发送整篇文档和无权限内容。

## 验证

`tests/site/affine-editor.spec.ts`

- 三模式按钮存在，`as-mode-split` 为 0
- Live Preview：H1/Strong 装饰生效；Inkbloom tip、Mermaid、公式和剧透 iframe 可见
- 行内预览不超过 40px；Mermaid 为 `ready` 且 fallback 隐藏；KaTeX MathML 回退为 1px 隐藏
- Source：widget 消失，原始 `:::tip` 可见
- Reading：编辑器隐藏，Inkbloom iframe 中提示块、Mermaid 与公式原生渲染
- 390×844 无横向溢出，编辑器保持全宽全高

`tests/studio-live-preview.test.mjs`

- 普通 Markdown 不误判为高级块
- frontmatter 保持源码，不发送预览
- Inkbloom 容器、fence、MDX 和行内扩展正确识别
- 图片宽度、spoiler、audio-reader、缩写与数学公式保持行内预览，不误判为块
- GFM 表格、任务、删除线、高亮、链接、图片与代码围栏使用 Atomic 原始扩展
- 任务 checkbox 点击写回源码；390px 宽表在自身容器内横向滚动
- 每个高级语法目录条目均被原生块扫描覆盖，或由 Atomic 原生行内装饰/源码层处理
