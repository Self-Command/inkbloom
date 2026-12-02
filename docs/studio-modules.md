# Inkbloom 写作台内容模型注册表

审计依据见 [`studio-feature-audit.md`](./studio-feature-audit.md)。实现位于
`src/components/organisms/affine-studio/studio-modules.ts`，设置页入口为
`/studio/settings/` → **内容模型**。

## 目标

写作台不再把“文章 / 动态 / 系列 / 友链 / 相册 / 配置”混成一组 `if/else`。注册表统一描述：

- 数据属于写作内容、结构化数据、站点配置、独立资产还是自动派生能力；
- 真实源码路径和站点路由；
- 当前读写能力声明；
- 后续接入应采用的界面形态。

注册表只声明边界，不伪造能力。Git 文件/历史读取仍为只读接口；写作台通过独立“发布到 Git”面板执行带 HEAD 校验的选择性提交与显式推送。`/studio/data/` 的结构化数据工作台通过固定模块、schema 校验和 expected-hash 写入 `src/data/*.ts`，不开放任意源码编辑。

## 分组

| Surface | 数量 | 模块 |
| --- | ---: | --- |
| `writer` | 4 | `posts`、`moments`、`series`、`pages` |
| `data` | 8 | `friends`、`projects`、`skills`、`devices`、`games`、`timeline`、`compass`、`git-history` |
| `config` | 7 | `site-config`、`profile`、`navigation`、`sidebar`、`music`、`announcement`、`comments` |
| `asset` | 2 | `albums`、`anime` |
| `derived` | 6 | `categories`、`tags`、`series-index`、`search`、`rss`、`atom` |

## 状态语义

| Status | 含义 |
| --- | --- |
| `ready` | 来源已有对应的写作、数据或设置工作台 |
| `planned` | 数据真实存在，但对应专用编辑器/工作台尚未接入 |
| `external` | 需要独立媒体管理或外部同步流程，不能塞进 Markdown/frontmatter |
| `derived` | 由内容或构建自动生成，不应该出现第二份可编辑真相 |

## 扩展契约

新增模块时：

1. 在 `studioModules` 增加唯一 `id`，不得用展示名作为主键。
2. 选择正确的 `surface`。结构化数组不得放入 `writer`；派生索引不得放入 `data`。
3. 列出真实 `sourcePaths`，不写不存在的文件。
4. 能力声明只描述真实可用能力；任何仓库写入必须同时具备 expected-hash、
   校验、失败恢复和明确授权。
5. 复用 `I18nKey`；新增可见文案必须补齐全部 10 个 locale。
6. 运行：

```powershell
node --test tests/studio-modules.test.mjs
pnpm.cmd exec playwright test tests/site/affine-modules.spec.ts
pnpm.cmd astro check
```

Node 测试保证注册表唯一性、source path、surface/status 合法性和读写能力契约；浏览器测试覆盖
1440px、390px、浅色、深色、Axe、横向溢出和独立设置页导航。

## 当前 UI

设置页的“内容模型”是独立分区，不是抽屉。每个模块卡片展示：

- 中文/本地化名称、状态和说明；
- 实际源码路径；
- 只读、预览、历史等能力标签；
- 打开真实站点页面的入口。

该分区没有保存按钮，因为浏览注册表不是修改站点配置。

实际写入口分别在各独立页面：

- `/studio/write/`：文章、动态、系列、页面与 Git 发布；
- `/studio/data/`：友链、项目、技能、设备、游戏、时间线、罗盘的 schema 表单与安全写回。
- `/studio/settings/`：站点、资料、导航、侧栏、公告、评论和音乐的差异补丁写回，见
  [`studio-site-settings.md`](./studio-site-settings.md)。
