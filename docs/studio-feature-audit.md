# Inkbloom 写作台功能边界审计

审计快照：2026-11-29。本文只回答“哪些能力应进入写作台、哪些应作为配置、哪些应排除”，不把尚未实现的 Git 提交/推送或浏览器内数据编辑写成已完成能力。

> 2026-11-30 更新：后续已实现独立的本地 Git 发布闭环（保存到工作区、选择性提交、显式推送、HEAD/hash 冲突保护和临时 bare remote 测试），见 [`studio-git-publish.md`](./studio-git-publish.md)。本文中“Git 提交/推送尚未实现”的结论仅代表原始审计快照。

## 1. 一句话结论

Inkbloom 不是一个只有文章的博客。它同时存在四种完全不同的数据面：

1. **内容集合**：文章、动态、系列、关于页等 Markdown/MDX 与 frontmatter，适合进入写作台。
2. **结构化数据文件**：友链、项目、技能、设备、游戏、时间线、罗盘，适合做 schema 表单或数据工作台，不适合塞进 Markdown 编辑器。
3. **行为配置**：站点、导航、侧栏、音乐、评论、番剧数据源、相册开关等，适合进入设置页，不能当文章编辑。
4. **自动派生能力**：分类、标签、系列索引、搜索、RSS/Atom、提交历史，由内容或构建产生，不应再做一个“编辑它们”的重复入口。

当前写作台只接入了 `content/posts/**/*.{md,mdx}` 和 4 个配置文件，未接入动态、系列、关于页及任何 `src/data/*.ts` 结构化数据。

## 2. 审计证据

### 2.1 当前写作台实际接入范围

- `src/components/organisms/affine-studio/repository.ts`
  - `import.meta.glob("../../../content/posts/**/*.{md,mdx}")`
  - 额外只读取 `siteConfig.ts`、`profileConfig.ts`、`navBarConfig.ts`、`fontConfig.ts`
  - 没有读取 `src/content/moments`、`src/content/series`、`src/content/spec`、`src/data`、`public/images/albums`。
- `src/components/organisms/affine-studio/types.ts`
  - `StudioDocument` 只有扁平字段：`id/title/slug/markdown/category/tags/updatedAt/status/cover/format/frontmatter`。
  - 没有 `kind`、`collection`、`sourcePath`、`schema`、`series/seriesOrder`、动态图片、加密字段、发布字段或能力声明。
- `src/components/organisms/affine-studio/WriteView.tsx`
  - 编辑器假定“第一行 H1 标题 + 正文”的默认文章形态；属性面板只暴露 slug、分类、标签、状态、大纲。
  - 草稿只写 `localStorage`，还不是服务器/Git 写入。
- `src/integration/studio-git.ts`
  - 文件/历史页面读取真实 Git tracked 文件、提交和 patch。
  - Git 仍是只读；没有提交、分支切换或推送。

### 2.2 站点真实内容与数据来源

| 能力 | 真实来源 | 当前站点入口 | 说明 |
| --- | --- | --- | --- |
| 文章 | `src/content/posts/**/*.{md,mdx}` | `/posts/...`、`/archive/` | frontmatter schema 在 `src/content.config.ts` |
| 动态 | `src/content/moments/*.md` | `/moments/` | 已有 6 个真实动态文件；不是 `src/data` 数组 |
| 系列 | `src/content/series/*.md` | `/series/`、`/series/<slug>/` | 已有 2 个系列实体；文章用 `series/seriesOrder` 关联 |
| 关于 | `src/content/spec/about.md` | `/about/` | 单例 Markdown 页面 |
| 分类 | 文章 frontmatter `category` | `/categories/`、`/archive/?category=` | 派生索引，没有独立分类文件 |
| 标签 | 文章 frontmatter `tags` | `/tags/`、`/archive/?tag=` | 派生索引，没有独立标签文件 |
| 友链 | `src/data/friends.ts` + `friendsConfig` | `/friends/` | 结构化数组，不是 Markdown |
| 番剧 | `src/data/anime.ts` 或快照 + `animeConfig` | `/anime/` | 可选 Bangumi/Bilibili 同步，凭据走环境变量 |
| 相册 | `public/images/albums/<id>/info.json` + 图片 | `/albums/`、`/albums/<id>/` | 扫描目录；支持本地/外链、隐藏和密码 |
| 罗盘 | `src/data/compass.ts` + `compassConfig` | `/compass/` | 两级结构：Shelf 分组 + 站点条目 |
| 项目 | `src/data/projects.ts` + `projectsConfig` | `/projects/` | 分类、禁用 key、项目条目 |
| 技能 | `src/data/skills.ts` + `skillsConfig` | `/skills/` | 分类、熟练度、禁用名称 |
| 设备 | `src/data/devices.ts` + `devicesConfig` | `/devices/` | 分类、状态、规格、禁用 id |
| 游戏 | `src/data/games.ts` + `gamesConfig` | `/games/` | 分类、状态、评分、平台、禁用 id |
| 时间线 | `src/data/timeline.ts` + `timelineConfig` | `/timeline/` | 事件、分类、排序、禁用标题 |
| 音乐 | `src/config/musicConfig.ts` + `src/data/music.ts` | 侧栏播放器 | 本地/Meting/混合数据源 |
| 公告 | `src/config/announcementConfig.ts` | 侧栏公告 | 纯展示配置 |
| 评论 | `src/config/commentConfig.ts` + 文章 `comment` | 文章页 | Twikoo/Giscus/Waline；默认关闭 |
| 搜索 | Pagefind 构建索引 | 顶栏搜索 | 从已发布内容派生，不是独立数据文件 |
| RSS/Atom | `src/pages/rss.xml.ts`、`src/pages/atom.xml.ts` | `/rss.xml`、`/atom.xml` | 从 feed posts 派生 |

## 3. 推荐分类

### A. 直接做成写作台内置功能

| 功能 | 推荐理由 | 推荐落点 | 需要的专用表单/能力 |
| --- | --- | --- | --- |
| 文章 | 已是写作台核心 | 写作台“文章”类型 | 现有标题/正文/预览 + 补全 post frontmatter |
| 动态 | 是真实内容集合，且独立于文章发布流 | 写作台“动态”类型 | `published/pinned/location/mood/tags/images/encrypted/password/passwordHint/draft`；正文无 H1，需独立标题策略 |
| 系列总览 | 系列实体本身是 Markdown + 3 个字段 | 写作台“系列”类型 | `title/status/defaultCategory` + 可选正文；不能套用文章 H1 规则 |
| 关于页 | 单例 Markdown 页面 | 写作台“页面”类型 | 固定 `src/content/spec/about.md` 路径，禁止任意文件路径输入 |
| 文章封面/媒体选择 | 写作需要选图，相册是天然媒体源 | 写作台媒体选择器 | 读取相册索引只读资源；选择已有图片，不直接管理相册 |
| 内容类型切换 | 未来新增集合的唯一扩展入口 | 写作台顶部类型选择/内容中心 | 使用注册表而不是增加 if/else |

“动态”必须做成内置功能，而不是放在设置里。它已经有独立 schema、独立路由和独立发布流；把它塞进通用“页脚/社交链接”表单会破坏内容模型。

“系列”应该允许编辑系列总览，但文章与系列的关联仍应放在文章的 frontmatter 属性面板中。系列索引本身由构建派生，不能给用户做“排序持久化”假象。

### B. 应走 frontmatter 或编辑器属性

| 能力 | 位置 | 建议 |
| --- | --- | --- |
| 分类、标签 | 文章属性面板 | 直接写 `category`、`tags`；分类/标签索引由站点派生 |
| 系列归属、系列内顺序 | 文章属性面板 | 写 `series`、`seriesOrder`；提供已有系列下拉 |
| 发布状态、置顶、草稿 | 属性面板 | `draft`、`pinned`、发布日期/更新时间 |
| SEO 描述、社交图 | 属性面板 | `description`、`image` |
| 评论区开关 | 属性面板 | 文章级 `comment`，不能改全局 provider |
| 永久链接、别名 | 属性面板高级区 | `permalink`、`alias`，需冲突校验 |
| 加密文章 | 属性面板高级区 | `encrypted/password/passwordHint`；密码不得进入日志/预览/聊天附件 |
| 语言、版权 | 属性面板高级区 | `lang`、`license`，需要结构与字符串两种形态校验 |
| 首页隐藏正文 | 属性面板 | `hideHomeContent` |

这些字段已经在 `src/content.config.ts` 的 posts schema 中存在，不是需要新建的数据源。写作台当前只暴露其中很少一部分，是明显的产品缺口。

### C. 应做“结构化数据工作台”或设置表单

这里的共同点是：内容不是 Markdown，而是数组/对象。把它们塞进代码编辑器可以写，但没有字段校验、类型提示、删除确认、分类引用校验，属于不合格的 CMS。

| 模块 | 推荐形态 | 不建议的形态 | 原因 |
| --- | --- | --- | --- |
| 友链 | 表格/卡片列表 + 新增/编辑表单 | Markdown 编辑器 | 字段固定，需 URL/图片校验和标签去重 |
| 项目 | 项目表格 + 分类管理 + 禁用开关 | 自由文本 | 需要 `category` 引用校验、phase、链接 |
| 技能 | 分组表格 + 等级枚举 | Markdown 列表 | 需要枚举和排序控制 |
| 设备 | 规格卡片/表 + 分类 + 状态 | 文章编辑器 | 有规格键值对、图片、状态 |
| 游戏 | 横版封面卡片 + 分类 + 状态 | 文章编辑器 | 有评分/时长/平台/发行年 |
| 时间线 | 按年份分组的节点列表 | 文章编辑器 | 有日期范围、分类、链接、重点标记 |
| 罗盘 | 分组 + 组内站点条目两级编辑 | 文章编辑器 | 嵌套数组；需要分组排序、图标/图片回退 |
| 音乐 | 设置页：provider、歌单、音量、播放模式 | 写作台 | 与写作内容无关；外链/元数据安全需单独处理 |
| 公告 | 设置页：标题、正文、链接、关闭期限 | 写作台 | 属于站点运营配置 |
| 评论 | 设置页：provider、仓库/环境 ID、主题、语言 | 写作台 | 有密钥/外部服务配置；默认关闭且零负担 |
| 站点/资料/导航 | 设置页：site、profile、nav、footer、FAB | 写作台 | 全局行为配置，改动影响全站 |
| 侧栏编排 | 设置页：enable、arrangement、side、widget 顺序、pages 过滤 | 内容编辑器 | `src/config/sidebarConfig.ts` 是行为编排，并非文章 |

建议给这些模块统一做一层 `data module` 注册表和字段 schema，但不要一次性全部开发完。优先级应为：友链 → 项目 → 技能 → 设备/游戏 → 时间线 → 罗盘。

### D. 必须排除在写作台外的能力

| 能力 | 排除原因 |
| --- | --- |
| 番剧同步 | 需要外部 API、SESSDATA/环境变量、限流、快照回滚；应在设置页展示状态并提示命令，不能在浏览器里静默发网络请求或写凭据 |
| 相册照片上传/删除 | 涉及二进制文件、磁盘配额、格式/尺寸验证、密码保护、封面与目录事务；需要独立媒体管理器 |
| 评论审核 | 数据在 Twikoo/Giscus/Waline 外部服务；写作台不接管第三方后台 |
| Git 提交/推送 | 当前 Git 适配器只读；推送需要明确的授权、分支策略、冲突处理和操作审计，不能在只读 UI 上伪造按钮 |
| 任意代码/配置源码编辑 | `src/data/*.ts` 是 TypeScript 代码；用裸文本框编辑容易引入语法错误。设置页只应提交结构化表单并做 schema 校验 |
| 分类/标签/系列索引“编辑” | 它们由文章数据派生；应通过修改文章和系列实体更新，不维护第二份真相 |
| 搜索索引编辑 | Pagefind 是构建产物；应通过重新构建更新 |
| RSS/Atom 正文编辑 | 它们是 feed 输出；只有标题/站点级配置属于设置 |
| 动态加密密码明文展示 | 只能在写入时接受，不能回显；不得发送给预览、AI、MCP 或日志 |
| 自由页面构建器 | Inkbloom 页面是 Astro 模板 + 固定内容集合；强行做拖拽页面会绕开主题和 Markdown 管线 |

## 4. 当前缺口清单

按“用户已经能看到、但写作台没有接入”计算：

### 内容缺口

- 动态：6 个真实 `.md` 文件，写作台文档列表中没有。
- 系列：2 个真实系列实体，写作台没有系列编辑页，也没有文章系列字段。
- 关于：真实 `spec/about.md`，写作台没有固定页面入口。
- posts frontmatter：已存在 20+ 个字段，写作台只暴露少量属性；`comment/pinned/published/description/image/permalink/alias/encrypted/license/lang/hideHomeContent` 等未进入属性面板。
- 内容中心：只展示 posts；没有按 `文章 / 动态 / 系列 / 页面` 分组。

### 数据缺口

- 友链、番剧、罗盘、项目、技能、设备、游戏、时间线均已有真实数据文件和页面，但写作台无法搜索、查看字段或编辑。
- 相册 `public/images/albums` 已有 4 个真实示例目录，写作台没有媒体库/相册浏览入口。
- 音乐和公告是实际可见的侧栏能力，但设置页未管理。
- 评论配置真实存在于 `commentConfig.ts`，设置页未管理；文章级 `comment` 也未暴露。
- 侧栏 widget 的真实编排在 `sidebarConfig.ts`，设置页未管理。

### 现有可复用能力

- 原生 Markdown/MDX 预览：`/__studio/preview/` 与 `createSiteMarkdownProcessor()`。
- 真实 Git 文件/历史只读适配器：`src/integration/studio-git.ts`。
- workspace MCP 工具：`src/integration/studio-workspace.ts` 已提供文件列表、读取、搜索、创建、写入、补丁、重命名、可恢复删除。
- 编辑器内 AI：支持选区/全文、改写、续写、摘要、翻译、精简、扩写、大纲、语法修复、自定义指令。
- 工作区 AI：LibreChat + MCP，与编辑器 AI 分工不同，不应互相替代。

## 5. 推荐的扩展架构

写作台应把“一个编辑器”升级为“一个内容注册表 + 多个内容适配器”，避免继续在 `WriteView` 中堆条件。

```text
StudioModuleRegistry
├── content adapters
│   ├── post      content/posts/**/*.{md,mdx}
│   ├── moment    content/moments/*.md
│   ├── series    content/series/*.md
│   └── page      content/spec/*.md
├── data adapters        src/data/{friends,projects,skills,...}.ts
├── config adapters      src/config/*.ts
├── asset adapters       public/images/albums/**
└── history adapters     studio-git.ts (read-only)
```

核心记录建议：

```ts
type StudioContentKind = "post" | "moment" | "series" | "page";

interface StudioRecord {
  id: string;
  kind: StudioContentKind;
  sourcePath: string;
  collection: "posts" | "moments" | "series" | "spec";
  format: "markdown" | "mdx";
  title: string;
  body: string;
  frontmatter: Record<string, unknown>;
  capabilities: {
    markdown: boolean;
    mdx: boolean;
    media: boolean;
    encryption: boolean;
    publish: boolean;
    history: boolean;
  };
}
```

适配器接口应把读、校验、写入、预览和历史分开：

```ts
interface StudioContentAdapter {
  list(): Promise<StudioRecord[]>;
  read(id: string): Promise<StudioRecord>;
  create(input: NewRecord): Promise<StudioRecord>;
  update(record: StudioRecord, expectedHash: string): Promise<StudioRecord>;
  validate(candidate: StudioRecord): ValidationResult;
  rename?(id: string, nextId: string): Promise<void>;
  delete?(id: string): Promise<{ recoverable: boolean; trashId?: string }>;
}
```

写入必须继续沿用 workspace MCP 的乐观并发契约（读取返回 hash，写入带 expected hash），不能直接信任编辑器里的缓存内容。

## 6. 技术风险与产品约束

| 风险 | 具体要求 |
| --- | --- |
| 两种内容模型混用 | 动态无 H1，系列是单例，文章假设 H1。不能用同一个标题/正文解析函数硬套所有类型 |
| schema 漂移 | 写入前用内容 schema/字段定义校验；不能把未知字段静默写入 |
| 密码/密钥 | 只进设置表单或一次性写入，不在聊天、预览、日志、Git diff 快照、DOM 属性中回显 |
| 外部请求 | 番剧、音乐、评论、AI 的外部网络请求必须显式、可关闭、可失败；继续遵守零额外负担 |
| 媒体安全 | 上传/删除图片前检查 MIME、大小、路径、文件名、覆盖目标、事务与恢复；不能直接 `writeFile` |
| Git 并发 | 所有写入带 expected hash；保存失败必须保留草稿；不能把本地草稿误报为已提交 |
| 生产泄漏 | 整个 `/studio/` 仍是 DEV ONLY；不得将作者源码、草稿、模型配置打进生产构建 |
| 扩展体积 | 结构化数据表单按需加载；禁用模块不应增加首屏 bundle 或外部请求 |
| 主题 | 所有写作台新增 UI 继续使用 Inkbloom 语义 token、字体、明暗主题；不要引入第二套调色板 |

## 7. 实施顺序

### P0：把现有内容集合接全

1. 建立 `StudioModuleRegistry`，先注册 post、moment、series、page。
2. 内容中心按类型分组，写作台支持 `?kind=post|moment|series|page`。
3. 补齐 post 属性面板的 schema 字段；动态、系列、关于使用各自字段集。
4. 预览请求携带 `kind/collection/sourcePath`，避免把系列/动态错误按文章模板渲染。
5. 保存 API 先实现校验和草稿，再接 workspace 写入；明确“保存草稿”和“写入仓库”的不同状态。

### P1：结构化数据工作台

先做能复用同一套表格/表单引擎的模块：

1. 友链：条目表 + tags + URL/图片预览。
2. 项目、技能、设备、游戏：共用“带分类的数组编辑器”。
3. 时间线：日期/分类/链接分组编辑器。
4. 罗盘：两级嵌套编辑器。

每一类先只提供“写文件预览 + 校验 + 下载/提交”，避免一次性做全 CRUD。

### P2：媒体与运营

1. 相册索引只读、封面/照片浏览、选择插入文章。
2. 相册上传/删除/密码保护需要独立的媒体管理器和事务保护。
3. 评论、音乐、公告、侧栏编排进入设置页。
4. 番剧只做数据源状态、快照时间和同步命令说明；不要把外部 API 密钥搬进浏览器。

### P3：Git 发布

1. 当前只读历史先保留。
2. 设计显式授权、分支、提交信息、冲突和回滚流程。
3. 在未实现前，所有 UI 必须标“只读”，不能出现无法完成的“推送成功”文案。

## 8. 不应扩展的方向

- 不要做“所有 `src/**/*.ts` 都能在浏览器里改”的通用代码编辑器。
- 不要让 AI 在写作台编辑器中拥有工作区文件工具；编辑器 AI 和工作区 AI 继续隔离。
- 不要把分类、标签、系列索引、搜索、RSS 做成可编辑的实体。
- 不要在没有二进制处理和回滚之前做相册上传。
- 不要在没有 Git 授权、冲突处理、审计和恢复之前做推送按钮。
- 不要为某个单独模块引入与 Inkbloom 无关的第二套视觉系统或第二套 Markdown 渲染器。

## 9. 最终判断

应该直接进写作台的：**文章、动态、系列总览、关于页、文章级 frontmatter、媒体选择器**。

应该走设置/结构化数据工作台的：**友链、项目、技能、设备、游戏、时间线、罗盘、音乐、公告、评论、侧栏编排**。

应该独立媒体管理或命令行处理的：**相册、番剧同步、Git 提交/推送**。

应该保持自动派生的：**分类/标签/系列索引、搜索、RSS/Atom、Git 历史**。
