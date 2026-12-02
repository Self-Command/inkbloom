# 博客重初始化审计

日期：2026-12-02  
状态：审计完成，第一版个人化已实施（2026-12-02）

## 实施结果

- 站点身份已切换为 `Inkbloom` / `Hua Luo Shen` / `blog.spacedo.org`。
- 演示文章、动态、系列和演示片段已移出 `src/content`，作为 E2E 测试夹具
  保存在 `tests/fixtures/content`。
- 首页、归档、分类、标签、关于保留；音乐、公告、友链、动态、番剧、相册、
  罗盘、技能、项目、设备、游戏、时间轴、系列已通过 YAML 关闭。
- 首页新增零文章空态，零文章时不渲染分页。
- Studio 的旧 `guide` 兜底、置顶特判、permalink 占位和演示语法来源引用已清理。
- 测试通过临时内容根、临时公共资源根和空用户覆盖运行；结束后自动恢复生产内容。
- 生产构建、页面索引和资源清理已通过。

## 目标

清空当前 Inkbloom 演示内容，把站点改造成用户自己的博客。保留主题能力、CMS
写作台、Markdown/MDX 渲染、AI、历史和发布链路，但不保留演示文章、动态、系列、
示例数据和示例品牌素材。

## 内容盘点

| 内容 | 当前数量 | 说明 |
| --- | ---: | --- |
| `src/content/posts` | 22 篇 Markdown/MDX + 33 个媒体文件 | 约 10.77 MB |
| `src/content/moments` | 6 篇 | 演示动态 |
| `src/content/series` | 2 篇 | `markdown-syntax-guide`、`media-embeds` |
| `src/content/snippets` | 1 篇 | `include-example.md`，只服务演示文章 |
| `src/content/spec` | 1 篇 | `about.md`，当前是主题介绍 |
| `public` 演示素材 | 122 个文件 / 约 36.18 MB | 相册、动态、音乐、番剧、项目、audio、logo 等 |
| `src/data` 演示数据 | 9 个文件 | anime、compass、devices、friends、games、music、projects、skills、timeline |

### 当前文章标题

`guide`、`image-grid-demo`、`admonitions`、`audio-reader`、`collapse-panels`、
`content-annotations`、`draft`、`encrypted-demo`、`expressive-code`、
`markdown-abbreviations`、`markdown-enhancements`、`markdown-extended`、
`markdown-fields`、`markdown-includes`、`markdown-mermaid`、`markdown`、
`marker-highlights`、`mdx-showcase`、`option-groups`、`spoilers`、`steps`、`video`。

其中 `image-grid-demo` 和 `guide` 带有大量本地图片；删除文章时必须同步删除其
同级媒体目录，避免留下无引用的 10 MB 级资源。

## 配置真源

当前有两层配置，不能只改一层：

1. **用户覆盖层**：`content/config/site.yaml`、`content/config/profile.yaml`
   由 `pnpm content:sync` 生成 `src/user/user-config.ts`。
2. **主题默认值**：`src/config/*Config.ts`、`src/config/*.ts` 保留主题的默认
   行为和注释，不应为了个人博客直接删掉。

因此正确的改法是：

```text
content/config/site.yaml + profile.yaml
  + 需要新增的 content/config/nav-bar.yaml
  + 需要新增的 content/config/sidebar.yaml
  + 需要新增的 content/config/announcement.yaml
  -> pnpm content:sync
  -> src/user/user-config.ts
```

不要只手改 `src/user/user-config.ts`；它会在同步时被覆盖。

注意：当前根目录 `content/posts` 为空，实际演示文章在 `src/content/posts`。
删除和新建文章时应以 `src/content/posts` 为准，除非后续切换到外部内容仓。

## P0：必须删除的演示内容

- `src/content/posts/**`：全部 22 篇文章及其 33 个媒体文件。
- `src/content/moments/**`：全部 6 条演示动态。
- `src/content/series/**`：全部 2 个演示系列。
- `src/content/snippets/include-example.md`：删除演示文章后不再需要。
- `public/images/moments/**`、`public/assets/moments/thumbnails/**`：
  动态删除后同步删除。
- `public/images/albums/**`、`public/assets/albums/**`：演示相册资源。
- `public/assets/audio/**`：演示 audio-reader 音频。
- `public/assets/anime/**`：演示番剧封面。
- `public/assets/music/**`：演示音乐和远程播放列表相关封面。
- `public/assets/projects/**`：演示项目封面。
- `src/assets/images/demo-avatar.webp`：替换为个人头像，不能继续使用主题演示头像。

`src/content/spec/about.md` 不能直接删除到缺失状态；`src/pages/about.astro`
会在找不到 `spec/about` 时抛错。应重写为个人介绍后再保留。

## P0：必须替换的品牌和站点配置

### 站点身份

- `content/config/site.yaml`
  - `title`、`subtitle`、`site`、语言、时区。
  - `banner.src`：当前默认仍使用主题横幅。
  - `banner.homeText`：当前默认包含 `Inkbloom` 和日文动漫文案，必须替换或关闭。
  - `favicon`：当前指向 `/logo/icon.webp` 主题图标。
- `content/config/profile.yaml`
  - `avatar`：当前是 `assets/images/demo-avatar.webp`。
  - `name`、`bio`、GitHub/RSS 链接。
- `src/config/siteConfig.ts`：保留主题默认值；通过 `content/config/site.yaml`
  覆盖，不能只改主题默认文件。

### 导航和侧栏

- `src/config/navBarConfig.ts` 默认仍包含 Friends、Moments、Anime、Compass、
  Albums、Timeline、Projects、Devices、Games、Skills 以及指向
  `Self-Command/inkbloom` 的 GitHub 入口。
- 当前没有 `content/config/nav-bar.yaml`；需要新增最小导航，例如：
  Home、Archive、Categories、Tags、About，以及确认要保留的栏目。
- `src/config/sidebarConfig.ts` 默认启用 Profile、Music、Announcement、
  Categories、Series、Tags、Stats、Calendar、TOC。
- 当前没有 `content/config/sidebar.yaml`；需要新增覆盖，至少处理 Music 和
  Announcement，避免演示内容继续出现在首页。

### 其他演示文案

- `src/config/announcementConfig.ts`：默认引用励志句和通用 GitHub 链接。
- `src/config/musicConfig.ts`：默认使用外部网易云歌单 `14164869977`；
  个人博客应替换、切换为本地音乐，或关闭音乐。
- `src/config/profileConfig.ts` / `src/config/navBarConfig.ts`：
  GitHub 链接仍是主题作者仓库。
- `src/config/licenseConfig.ts`：默认 CC BY-NC-SA 4.0，需要确认个人版权策略。
- `src/config/llmsConfig.ts`：静态页面说明仍带主题博客语气，需改成个人站点。
- `src/config/siteConfig.ts` 的 banner 文案和 `public/logo/icon.webp` 需要品牌替换。

## P1：删除文章后必须修代码

### 首页空态

`src/pages/[...page].astro` 使用 `paginate(getSortedPosts())`。Astro 即使在空数组
时也会生成一页，但 `PostPage.astro` 当前没有空态文案或“创建第一篇文章”入口。
删除全部文章后，首页会出现空白文章列表。需要补：

- 首页空态；
- 仅在本地 Studio 模式下显示“打开写作台/新建第一篇文章”的入口；
- `ArchivePanel.svelte` 已有空态，无需重复实现；分类、标签、系列索引也已有
  空态，发布前补一次真实零文章验收即可。

### 零文章构建核查

- 首页：Astro 的 `paginate()` 对空数组仍返回第 1 页，因此路由会存在，但当前
  `PostPage.astro` 只渲染空列表。
- 归档、分类、标签、系列索引：已有 `noData` 空态，构建期读取空集合不会报错。
- RSS、Atom、LLMS：允许空条目；发布前需要检查输出格式和空内容文案。
- 站点统计与日历：零文章时返回 0 / 空映射，已做无文章保护。
- About：`src/pages/about.astro` 在找不到 `spec/about` 时会主动抛错，因此只能
  重写 `about.md`，不能删除后留空。
- `src/data/*.ts` 目前被对应 `src/config/*Config.ts` 直接导入。即使关闭栏目，也
  不能先删除数据文件，否则构建会失败；应先用配置关闭入口，等替换真实数据后再
  决定是否删除。

### Studio 和预览

- `src/utils/studio-preview.ts:67` 以
  `../content/posts/guide/index.md` 作为兜底文件上下文；删除 `guide` 后必须
  改为中性的虚拟草稿路径，不能指向不存在的演示文章。
- `src/components/organisms/affine-studio/repository.ts:214` 特判 `guide`
  排在最前；必须删除该特判。
- `src/components/organisms/affine-studio/site-config-model.ts:388`
  的 permalink 预览占位是 `inkbloom-guide`；改为个人博客示例。
- `src/components/organisms/affine-studio/syntax-catalog.ts` 的
  `mdx-showcase.mdx` 实现链接指向演示文章；需要替换为通用说明或删除展示链接。
- `src/utils/project-images.ts` 的注释仍引用 `content/posts/guide`，只是文档
  注释，但应同步清理。

### 测试和验收脚本

当前有 **43 个测试/脚本文件** 引用演示 slug，**30 个测试**直接使用
`/posts/guide/` 或 `?doc=guide`。删除文章后这些测试会批量失败。需要先设计
测试夹具，再删除：

- `tests/site/affine-*.spec.ts`：写作台、Cms、发布、媒体、AI、LibreChat。
- `tests/site/post.spec.ts`、`banner.spec.ts`、`article-share.spec.ts`、
  `comments.spec.ts`、`waline.spec.ts`、`umami.spec.ts`、`a11y.spec.ts`、
  `visual.spec.ts`。
- `scripts/studio/verify-ai-*.mjs`、`_verify-rewrite-status.mjs`。
- `docs/lighthouse.md` 的 Lighthouse 页面列表。

推荐方案（不要继续保留演示文章）：

1. 在 `tests/fixtures/content` 建立一份确定性的测试文章/系列/动态夹具。
2. 测试启动前把夹具挂载或复制到临时内容目录，测试结束清理。
3. 把所有 `guide`/`mdx-showcase` 路径换为夹具 slug。
4. 生产内容目录不再包含任何演示文章。

不要把测试文章伪装成正式文章提交到 `src/content/posts`，否则“清空演示内容”
会变成一次表面清理。

### 文档和静态清单

- `docs/lighthouse.md`、`docs/affine-syntax-audit.md`、AI QA 文档中的
  `guide` 引用需要改为夹具或通用示例。
- `src/plugins/markdown/authoring-index.json` 是语法库示例，不是博客文章，
  **不要删除**；它由 `generate-authoring-index.mjs` 生成。

## P1：栏目取舍

以下页面目前都启用，但内容是演示数据。不能只删文章而不处理这些入口：

| 栏目 | 数据/配置 | 建议 |
| --- | --- | --- |
| Friends | `src/data/friends.ts` + `friendsConfig` | 关闭或替换为真实友链 |
| Moments | `src/content/moments` + `momentsConfig` | 清空并关闭，或个人动态继续使用 |
| Anime | `src/data/anime.ts` + `animeConfig` | 没有个人追番数据时关闭 |
| Compass | `src/data/compass.ts` | 可保留为个人导航，但需替换链接 |
| Skills | `src/data/skills.ts` | 替换真实技能或关闭 |
| Projects | `src/data/projects.ts` | 替换真实项目或关闭 |
| Devices | `src/data/devices.ts` | 替换真实设备或关闭 |
| Games | `src/data/games.ts` | 替换真实游戏或关闭 |
| Timeline | `src/data/timeline.ts` | 替换真实经历或关闭 |
| Albums | `public/images/albums` + `albumsConfig` | 清空示例相册或替换 |

推荐第一版只保留：Home、Archive、Categories、Tags、About、Search、写作台。
其余栏目先在 `content/config/nav-bar.yaml` 和对应 `*.yaml` 关闭，等内容准备好
再逐个开启；不要直接删除主题代码能力。

## P2：SEO、索引和部署

- 删除后重新生成 Pagefind、RSS、Atom、sitemap 和 LLMS 文本。
- 清理旧构建的 `/posts/*` 输出；否则静态部署可能残留旧文章页面。
- 如果使用 CDN/反向代理，发布后需要清缓存。
- 个人域名、`site`、OpenGraph、favicon 和作者资料必须一起更新。
- `content.lock.json` 和 `.content-src/` 是本机内容同步状态，不应作为博客文章
  提交；删除文章后重新同步/校验。
- Git 历史仍保留旧文章。普通删除只影响当前 HEAD 和新构建；如果要求从仓库历史
  彻底清除，需要单独的重写历史方案、备份和 force push，风险很高，不应顺手做。
- `.studio-trash/` 可能保存写作台删除的可恢复副本；如果要求彻底清空，需要单独
  清理。当前它已被 `.gitignore` 忽略。

## 不应删除

- `src/content.config.ts` 四个 collection schema。
- `src/plugins/markdown/manifest.json` 和 `authoring-index.json` 语法库。
- `src/components/organisms/affine-studio/**`、`src/integration/studio-*`。
- `src/config/*Config.ts` 的主题默认实现。
- `src/pages/studio/**`。
- 主题的 Markdown/MDX、Mermaid、KaTeX、媒体、AI 和 Git 发布能力。

## 推荐执行顺序

1. 先确定并保存：站点域名、标题、副标题、作者名、头像、GitHub、社交链接、
   要保留的栏目、评论/音乐/版权策略。
2. 重写 `content/config/site.yaml`、`profile.yaml`、`nav-bar.yaml`、
   `sidebar.yaml`、`announcement.yaml`、`music.yaml`，运行 `pnpm content:sync`。
3. 建立测试夹具，迁移 30 个 `guide` 依赖测试。
4. 重写 `src/content/spec/about.md`。
5. 删除演示 posts、moments、series、snippets 及其媒体。
6. 清空或关闭 `src/data` 中没有个人数据的栏目，补首页空态。
7. 修 `studio-preview` fallback、repository 排序、permalink 占位和文档引用。
8. 清理旧构建和索引，执行完整构建、Playwright、内容搜索和安全检查。
9. 重新发布并打新的博客初始化标签；旧版本保留在 Git 历史/旧标签。

## 需要确认的产品决策

1. 你的正式站点标题、域名、作者名、头像和社交链接是什么？
2. 第一版保留哪些栏目？建议先只保留 Home、Archive、Categories、Tags、About。
3. 是否继续启用音乐、公告、相册、动态和友链？
4. 是否需要从 Git 历史彻底清除演示文章，还是只从当前版本删除？
5. 测试夹具采用独立 `tests/fixtures/content`，还是接受一个最小的隐藏测试文章？

在以上决策确认前，不建议直接执行删除。
