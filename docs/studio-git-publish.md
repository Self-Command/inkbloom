# Inkbloom Git 发布闭环

实现快照：2026-11-30。此功能只在本地开发服务器注册，生产构建不包含发布路由。

## 边界

发布流程严格分成四步：

1. **浏览器草稿**：作者在写作台编辑，尚未写入文件。
2. **工作区写入**：显式保存 Markdown/frontmatter 或公共资源，使用 expected hash 防止覆盖并发修改。
3. **提交**：只提交用户在待提交列表里勾选的文件，不使用 `git add -A`。
4. **推送**：提交后再次由用户显式触发，不使用 force push。

本地草稿、已写入、已提交、已推送是不同状态，UI 不得混淆。

## 服务端

实现：`src/integration/studio-publish.ts`。

路由以 `${base}/__studio/publish/` 为前缀：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `status` | 分支、HEAD、origin、upstream、ahead/behind、过滤后的变更文件 |
| `GET` | `file?path=...` | 读取允许目录中的文本和当前 sha256 |
| `POST` | `write` | 写入内容/公共资源，已有文件必须提供 expected hash |
| `POST` | `commit` | 提交勾选路径，必须提供预期 HEAD 和提交信息 |
| `POST` | `push` | 推送当前分支；没有 upstream 时必须显式确认设置 |

写入目录限定为：

- `src/content/`
- `content/`
- `public/`

`.env*`、`.studio-ai`、`.npmrc`、私钥、LibreChat 数据库/上传和内部构建目录由 workspace 安全层拒绝，也不会出现在状态列表中。

## Git 安全约束

- 调用 `git` 使用 `execFile` 参数数组，不经过 shell。
- 提交前重新读取 HEAD；HEAD 变化返回 `head-conflict`。
- 文件写入要求最新 sha256；冲突返回 `hash-conflict`。
- 只提交勾选文件；提交失败时仅回滚本次新暂存的路径，避免把用户原有暂存状态一起清掉。
- 推送不使用 `force`；upstream 不存在时默认拒绝，只有请求明确包含 `setUpstream: true` 才执行 `--set-upstream`。
- 凭据完全由本机 Git credential helper 提供，不写入项目、浏览器存储或日志。
- 远端拒绝、non-fast-forward、权限错误和 hook 错误原样返回，不伪造成功。

## 前端组件

`src/components/organisms/affine-studio/PublishPanel.tsx` 是独立发布面板，接收可选的当前文件路径和内容：

```tsx
<PublishPanel
  path="src/content/posts/example.md"
  content={serializedDocument}
  onSaved={handleSaved}
  onCommitted={handleCommitted}
  onPushed={handlePushed}
/>
```

面板支持：

- 刷新真实 Git 状态；
- 保存当前内容到工作区；
- 勾选文件、提交信息、选择性提交；
- upstream 缺失时显式确认设置；
- 提交/推送结果和错误提示。

样式实现：`publish-panel.css`，只消费 Inkbloom AFFiNE 语义 token。

## 验证

`tests/studio-publish.test.mjs` 使用临时 Git 仓库和一次性 bare remote，覆盖：

- 初始状态；
- 完整内容写入和 stale hash 拒绝；
- 两个变更文件中只提交一个，`git show --name-only` 证明未提交另一个；
- 无 upstream 时拒绝，显式设置 upstream 后推送；
- 远端被另一个提交推进后，本地推送收到 non-fast-forward 拒绝；
- `.env.local` 写入被拒绝；
- 过期 HEAD 提交被拒绝。

命令：

```powershell
node --test tests/studio-publish.test.mjs
pnpm.cmd type-check
pnpm.cmd astro check
```

测试不会访问或推送用户真实 `origin`。

## 真实远端实测

2026-11-30 已在用户明确要求下完成一次真实临时分支验证：

1. 从 `main` 的 `971ddd4` 创建 `test/studio-publish-smoke-20261130`；
2. 创建空提交 `17817ac`，不包含工作区未提交改动；
3. 推送到 `https://github.com/Self-Command/inkbloom.git`；
4. 用 `git ls-remote` 确认远端 SHA 与本地完全一致；
5. 删除远端临时分支，切回 `main` 并删除本地临时分支；
6. 确认 `main` 仍为 `971ddd4`，工作区改动仍在。

该验证证明本机 Git 凭据、远端写权限和回滚流程可用，不代表已提交本轮写作台源码。

## 真实远端授权边界

发布面板已由集成层接入写作台工具栏：`as-publish-toggle` 打开真实 Git 状态、当前文件保存、选择性提交和显式推送。真实 `origin` 推送仍需用户填写提交信息并点击推送；测试不会访问真实远端。
