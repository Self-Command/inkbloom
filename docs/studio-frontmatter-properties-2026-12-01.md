# Frontmatter 属性面板移植记录

日期：2026-12-02

## Donor

- AFFiNE 属性表/属性行/属性编辑菜单：`tools/references/affine`
- MIT；保留 Inkbloom 的 YAML 数据层，不引入 AFFiNE/BlockSuite 数据模型
- 原有 SilverBullet Object Form 的字段推断继续作为 YAML 类型适配基础

## 行为

- 实时预览把文档顶部 `--- ... ---` 渲染为 AFFiNE 风格属性表，不再显示 YAML
  源码；首次进入实时视图即可看到面板。
- 用户可在实时视图直接编辑：文本、数字、布尔、日期、标签、链接、图片、对象
  和未知字段。编辑通过 CodeMirror transaction 精确替换当前 YAML 块，不整页刷新。
- 支持添加属性、重命名、删除、上移/下移与拖拽排序。未知字段和 YAML 顺序保留。
- 修改 `title` 属性会同步更新文章 H1，保证源码、`StudioDocument.title` 和
  frontmatter 标题一致。
- 标签为 chips；日期本地化；布尔为开关/是-否；图片支持相对当前文稿目录的
  缩略图与上传/媒体库；对象使用受控 JSON 编辑。
- 敏感键（password、token、private key 等）及嵌套敏感值只显示“已隐藏”，不会
  进入 DOM 明文；“查看源码”同样脱敏。
- 属性 widget 不把 frontmatter 发送到 Markdown/MDX 预览服务。
- 阅读模式在 Inkbloom 原生正文 iframe 上方复用同一属性面板，保持只读展示。
- 主题、字体、颜色、圆角、滚动条全部继承 Inkbloom 语义 token。

## 文件

- `src/components/organisms/affine-studio/FrontmatterProperties.tsx`
- `src/components/organisms/affine-studio/frontmatter-properties.css`
- `src/components/organisms/affine-studio/frontmatter-properties-model.ts`
- `src/components/organisms/affine-studio/live-preview/advanced-blocks.ts`
- `src/components/organisms/affine-studio/live-preview/inkbloom-block-preview.ts`
- `src/components/organisms/affine-studio/WriteView.tsx`
- `src/components/organisms/affine-studio/sveltemark/SvelteMarkEditor.tsx`

## 验证

```powershell
node --experimental-strip-types --test tests/studio-live-preview.test.mjs tests/studio-frontmatter-properties.test.mjs
pnpm.cmd exec playwright test tests/site/affine-frontmatter-editor.spec.ts tests/site/affine-frontmatter-properties.spec.ts
pnpm.cmd exec playwright test tests/site/affine-editor.spec.ts tests/site/affine-live-scroll.spec.ts
pnpm.cmd check
pnpm.cmd build
```

结果：

- frontmatter/live-preview 单测：`15/15 PASS`
- Frontmatter Playwright：`6/6 PASS`
- 编辑器与滚动/选区回归：`36/36 PASS`
- `astro check`：`0 errors / 0 warnings / 2 hints`
- 生产构建：通过（47 页面、Pagefind、字体检查）
- 视觉证据：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-affine-frontmatter-final.png`

## 明确边界

- AFFiNE 的属性“在空值时隐藏/始终显示”属于 workspace 属性元数据，不是
  Markdown frontmatter 语义；Inkbloom 仍以 YAML 字段本身为唯一持久化来源。
- 属性类型在编辑菜单中展示；修改已有键的类型不作为 AFFiNE 上游编辑菜单动作，
  因此未额外发明一套 YAML 类型迁移规则。
