# Inkbloom 内容模型接入

审计快照：2026-11-30。

## 实现范围

内容中心现在从四个真实 Astro 内容集合读取，而不是只读取文章：

| Kind | Collection | 真实来源 | 结构 |
| --- | --- | --- | --- |
| `post` | `posts` | `src/content/posts/**/*.{md,mdx}` | 标题 + 正文 + 完整文章 frontmatter |
| `moment` | `moments` | `src/content/moments/*.md` | 无文章 H1；`published/pinned/location/mood/tags/images`，正文是动态内容 |
| `series` | `series` | `src/content/series/*.md` | `title/status/defaultCategory` + 可选系列总览正文 |
| `page` | `spec` | `src/content/spec/*.{md,mdx}` | 单例页面 Markdown/MDX，例如关于页 |

`StudioDocument` 增加：

- `kind`
- `collection`
- `sourcePath`
- `capabilities`

能力声明来自 `content-models.ts`，用于表达 Markdown/MDX、媒体、加密、草稿与发布能力。能力声明不是承诺仓库写入。

## 内容中心

`/studio/` 提供“全部 / 文章 / 动态 / 系列 / 页面”切换：

- 数量来自实际文件读取。
- 搜索和状态筛选在当前 kind 内执行。
- 列表与网格共用同一数据。
- 打开链接携带 `kind`：`/studio/write/?doc=...&kind=...`。
- 不在 ContentView 中把动态或系列伪装成文章。

动态标题由正文摘要生成；页面标题优先使用 frontmatter title，其次正文首个 H1，最后退回文件名。

## 写作台专用字段

写作台通过 `content-metadata.ts` 按 `kind` 选择独立的 frontmatter 读写路径，不把文章字段套到其他集合：

| Kind | 属性面板 | 保存行为 |
| --- | --- | --- |
| `post` | 完整文章 frontmatter 表单 | 标题仍是代码编辑器首行 H1，使用 `post-metadata.ts` 序列化 |
| `moment` | 发布状态、置顶、发布时间、地点、Iconify mood、标签、图片列表、加密 | 写入 `draft/pinned/published/location/mood/tags/images/password*`；图片可增删、填写 URL/alt、从本地媒体库选择 |
| `series` | 标题、默认分类、连载状态、说明 | 只写入 `title/status/defaultCategory/description` 等系列字段，不出现文章 slug/category/license |
| `page` | 可选 frontmatter title、说明 | 保留正文 H1；不出现文章专属字段，不注入标题 |

所有表单都只修改 `frontmatterData` 与 frontmatter，正文由代码编辑器维护。未知 YAML 字段在属性修改、保存和发布预览中继续保留。属性修改会立即同步到编辑器顶部 frontmatter；保存草稿、复制、导出和 Git 发布面板都使用同一套按 kind 序列化结果。

## 边界

- 浏览器草稿保存在本地；真正写入仓库、commit 和显式 push 由 Git 发布面板完成。
- 动态图片当前引用本地已有媒体，不提供上传或删除文件；这些仍是独立媒体管理操作。
- 分类、标签、系列索引仍是派生数据，不维护第二份可编辑真相。
- `/studio` 仍只在开发环境注册。
- 媒体、加密密码和发布授权不会因本轮内容模型接入而自动启用。

## 验证

`tests/site/affine-content-models.spec.ts`：

- 从真实 `src/content` 文件计数，不在测试里写死数量。
- 校验四类 tab 的真实数量。
- 校验动态/系列/页面过滤后的 data-kind 和写作链接。
- 校验动态专用字段与图片、系列字段、页面字段保存后的 frontmatter，以及未知字段保留。
- 校验动态/系列/页面不会注入文章 H1，页面不会出现文章专属字段。
- 390px 移动端切换与横向溢出。

运行：

```powershell
pnpm.cmd exec playwright test tests/site/affine-content-models.spec.ts
pnpm.cmd astro check
```
