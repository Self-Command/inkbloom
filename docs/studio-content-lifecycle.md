# Inkbloom 内容与仓库生命周期

实现快照：2026-11-30。写作台现在不仅编辑已有内容，也可以创建四类真实内容、
重命名/移动文件、移入可恢复回收站，并从历史提交恢复单个文件。

## 允许范围

本地服务只操作以下根目录：

- `src/content/`
- `src/config/`
- `src/data/`
- `public/`

其余路径、`.env*`、凭据文件、私钥、Git 内部数据、依赖、构建产物、符号链接和
NTFS alternate data stream 继续由 Workspace 路径守卫拒绝。

## 新建内容

内容中心“新建内容”会先选择文章、动态、系列或页面，再提交标题和 slug。文件立即
写入对应集合，随后打开写作台：

| 类型 | 路径 | 初始模板 |
| --- | --- | --- |
| 文章 | `src/content/posts/<slug>.md` | frontmatter + 编辑器内 H1 |
| 动态 | `src/content/moments/<slug>.md` | frontmatter + 纯正文，不注入文章 H1 |
| 系列 | `src/content/series/<slug>.md` | title/status/defaultCategory |
| 页面 | `src/content/spec/<slug>.md` | title/description frontmatter |

slug 只允许文字、数字、短横线和下划线，限制 100 字符；同路径冲突返回 `409`。

## 重命名、移动与删除

- 内容中心与文件页共用 `/__studio/content/rename`，必须提供当前 SHA-256；
- 内容中心修改 basename，文件页可修改允许根目录内的完整路径；
- 删除只移动单个文件到 `.studio-trash/<uuid>/`，不执行永久删除；
- `GET /__studio/content/trash` 返回可恢复记录；
- `POST /__studio/content/restore` 恢复到原路径，原路径已有文件时拒绝覆盖；
- 重命名或删除不会自动改写正文中的手工链接；系列、封面或正文可能引用该文件时，UI 会明确提示引用不会自动更新。

## 文件页

文件页新增：

- 新建 UTF-8 文本文件；
- 重命名为允许根目录内的完整路径；
- 移到回收站；
- 查看并恢复回收站；
- 新文件/未跟踪文件进入仓库文件列表，插入或恢复后立即失效 Git 数据缓存。

相册二进制仍由独立媒体管理器处理；文件页只写文本。

## 历史单文件恢复

历史 diff 中的“恢复此版本”只作用于当前文件：

1. 打开确认弹窗并显示该提交的真实 patch；
2. 服务端读取 `git show <sha>:<path>` 和当前文件 SHA-256；
3. 用户确认后再次核对当前 hash，防止预览后出现新改动；
4. 只写这一个文件；不执行 `git reset`、不切分支、不改动其他文件；
5. 旧内容仍可从 Git 历史再次恢复。

## API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/__studio/content/file?path=` | 当前文本与 SHA-256 |
| `GET` | `/__studio/content/trash` | 可恢复文件记录 |
| `GET` | `/__studio/content/history-preview?sha=&path=` | 历史内容、当前内容与 hash |
| `POST` | `/__studio/content/create-content` | 四类内容新建 |
| `POST` | `/__studio/content/write` | 新建或 hash 保护写入 |
| `POST` | `/__studio/content/rename` | 重命名/移动 |
| `POST` | `/__studio/content/delete` | 移入回收站 |
| `POST` | `/__studio/content/restore` | 恢复回收站文件 |
| `POST` | `/__studio/content/restore-history` | 单文件历史恢复 |

所有接口要求 loopback Host；写接口要求同源 JSON。请求体最大 1 MB + 协议余量，
文本文件上限 1 MB。

## 验证

```powershell
node --test tests/studio-content-ops.test.mjs
pnpm.cmd exec playwright test tests/site/affine-lifecycle.spec.ts --trace off
pnpm.cmd exec playwright test tests/site/affine-content-models.spec.ts tests/site/affine-cms.spec.ts
```

Node 测试覆盖四类模板、路径拒绝、hash 冲突、重命名、回收站、历史预览/恢复。
Playwright 覆盖真实弹窗、文件页新建、内容重命名、回收站、历史恢复、390px 和
恶意 Origin 拒绝。
