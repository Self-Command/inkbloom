# 后台与前端功能缺口审计

日期：2026-12-02  
仓库：`C:\Users\BY9700\Desktop\SpaceDo\Shirone`

## 审计范围

- Studio 视图：内容、写作、数据、AI、文件、历史、设置。
- 后端作者 API：内容 CRUD/回收站、媒体库、配置写回、结构化数据、Git 状态/发布、预览、AI。
- 公开站点：首页、归档、友链、动态、番剧、罗盘、相册、时间线、项目、设备、游戏、技能、分类、标签、系列、关于、RSS/Atom、LLMS、搜索。
- 内容集合：文章、动态、系列、独立页面。
- 配置域：站点、资料、导航、侧栏、评论、音乐、文章、列表、版权、固定链接、页脚、各类栏目、FAB、图片辉光、右键菜单、代码块、LLMS、字体、Umami。
- 本地结构化数据：`src/data/*.ts`。

## 结论

公开站点没有发现缺失的路由页面。缺口主要在后台对“全部可编辑对象”的覆盖，以及少数仍停留在 CLI 或外部服务侧的工作流。

### P0：已修复

1. **清空数据集后无法保存**
   - 前端 `draftIsValid()` 把空数组判为非法。
   - 后端 `validateItems()` 要求至少 1 条记录。
   - 已允许 `0..MAX_ITEMS`，同时保留字段、重复值、Hash 和原型污染校验。
   - 文件：`src/components/organisms/affine-studio/DataWorkspace.tsx`、`src/integration/studio-data.ts`。

2. **图片宽高参数导致实时预览/阅读视图重复显示**
   - Atomic 自带 `imageBlocks()` 与 ShiRone 块预览同时接管同一张 Markdown 图片。
   - 已移除冲突的 Atomic 图片块扩展；所有 Markdown 图片统一走 ShiRone 渲染，表格内图片继续由 Atomic 表格组件处理。
   - 文件：`src/components/organisms/affine-studio/live-preview/editor-mode.ts`、`advanced-blocks.ts`。

3. **结构化数据只覆盖 7 个模块**
   - 原覆盖：友链、项目、技能、设备、游戏、时间线、罗盘。
   - 缺失：`src/data/anime.ts`、`src/data/music.ts` 没有编辑入口。
   - 已扩展到 9 个模块；番剧与音乐支持新增、删除、排序、媒体选择、Hash 校验和 AST 写回。
   - 文件：`src/components/organisms/affine-studio/data-schemas.ts`、`DataWorkspace.tsx`。

4. **番剧页面配置未进入结构化设置**
   - `anime.yaml` 存在于配置覆盖层，但设置页没有对应 domain。
   - 已新增“番剧页面”配置域，可编辑启用状态、标题和说明。
   - 文件：`site-config-model.ts`、`SettingsView.tsx`、`SiteConfigSections.tsx`、`src/integration/studio-site-config.ts`。

5. **作者能力登记表状态过期**
   - 相册仍标记为只读 external；番剧仍标记为不可写。
   - 已将相册标记为媒体库可写能力，将番剧标记为数据/配置可写能力。
   - 文件：`src/components/organisms/affine-studio/studio-modules.ts`。

## P1：仍存在，但不阻塞当前发布

1. **自定义页脚 HTML 仍为只读预览**
   - 设置页可以切换页脚注入并预览 `src/config/FooterConfig.html`，但不能直接编辑 HTML。
   - 需要新增受控 HTML 文件写回端点，不能复用任意文件写入。

2. **i18n 覆盖配置没有设置页编辑器**
   - `content/config/i18n.yaml` 与 `i18nConfig` 已存在，但 `siteConfigDomainDefinitions` 尚未注册 i18n domain。
   - 该配置是任意语言 × 任意词条的稀疏字典，不能简单套用页面配置表单，需要专用键值编辑器。

3. **番剧外部同步仍是 CLI 工作流**
   - Bangumi/Bilibili 拉取、封面下载和快照更新依赖 `scripts/anime/sync.mjs`。
   - 当前已可编辑本地 `animeData`，但设置页没有同步按钮、账号状态或快照健康度面板。
   - 该流程涉及外部凭证和网络，不能在没有明确配置时自动执行。

4. **搜索索引重建仍属于构建流程**
   - Pagefind 在 `pnpm build` 中生成；Studio 没有“重建搜索索引”动作。
   - 开发服务器搜索和发布后搜索属于不同链路，不能把构建索引伪装成实时索引。

5. **内容仓同步/导出/迁移仍是 CLI**
   - `content:sync`、`content:export`、`content:eject` 没有 Studio 页面。
   - 日常编辑与 Git 发布已覆盖，仓库级迁移仍应保留为显式 CLI 操作。

## P2：外部依赖或产品取舍

1. **评论与 Umami 统计需要真实外部服务**
   - 配置编辑器已存在；未配置 Twikoo/Giscus/Waline 或 Umami 凭证时保持关闭是正确行为，不应伪造可用状态。

2. **番剧嵌套字段未完全结构化**
   - 通用数据编辑器可编辑标题、封面、链接、状态、评分、年份、制作公司和题材。
   - `progress`、`period`、`identity` 目前作为未知字段原样保留，但没有专用表单控件。

3. **媒体库是写作台内的管理面板**
   - 相册和媒体上传/删除/恢复已完整可用，但不是独立顶级路由。
   - 这是当前 Studio 的信息架构选择，不是功能缺失。

4. **Git 历史页只读**
   - 支持提交历史、差异和单文件历史恢复；不支持分支切换、重写历史或强制回滚。
   - 这些操作风险高，应继续留在 Git CLI 或独立的显式危险操作界面。

## 本轮验证

- 结构化数据单元测试：空数组保存、番剧/音乐写回。
- 配置域单元测试：番剧页面元数据写回。
- 全站页面与 Studio 路由逐页 HTTP 200。
- `pnpm check`：0 errors。
- 生产构建：通过。

