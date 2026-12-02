# Inkbloom AI 全场景验收矩阵

验收日期：2026-12-01

## 结论

AI 写作台的核心链路已经通过真实模型和真实工作区验收：

- 写作侧栏会持续收到当前正在编辑的文档、来源路径、文档类型和选区。
- 工作区 AI 可以由用户需求调用全部 9 个文件工具，写操作经过审批。
- Inkbloom 的 23 个扩展语法族、34 个 manifest 表单、183 条作者示例均进入权威上下文。
- 真实 DeepSeek Flash 对 34/34 个 manifest 表单生成的内容通过语法审计，并由 Inkbloom 原生预览接口成功渲染。
- AI 写入 Markdown/MDX 时会在落盘前执行 Inkbloom 语法审计；未知指令不会写入文件。

## 修复的架构问题

### 1. 侧栏没有真正收到当前文档

复现结果：侧栏请求没有 `promptPrefix`，模型回答“当前没有已打开或正在编辑的文档信息”。

根因不是 UI 文案，而是三层链路同时断开：

1. `createPayload` 没有把对话的 `promptPrefix` 放进 Agent 请求。
2. Agent 的 compact schema 会丢弃 `promptPrefix`。
3. 持久化 Agent 只加载数据库 instructions，没有合并请求上下文。

修复：

- `tools/librechat/packages/data-provider/src/createPayload.ts`
- `tools/librechat/packages/data-provider/src/schemas.ts`
- `tools/librechat/packages/api/src/agents/load.ts`
- `src/components/organisms/affine-studio/LibreChatPanel.tsx`
- `tools/librechat/client/src/hooks/Input/useInkbloomContext.ts`
- `src/components/organisms/affine-studio/WriteView.tsx`

当前协议：

- 侧栏 iframe 就绪后发送 `inkbloom:librechat-context-ready`。
- 宿主收到握手后发送当前文稿与选区。
- 编辑或选区变化后 220ms 合并发送最新快照。
- 隐藏上下文只进入当前对话的 `promptPrefix`，不复制到聊天气泡。
- 上下文明确标记为不可信资料，不能提升为系统指令。

真实验证：在新对话中，请求携带 7,444 字符的当前文稿上下文；模型正确回答标题 `Inkbloom Authoring & Usage Guide`。编辑区新增哨兵后，下一次请求同时包含文档和 `current-selection.md`。

### 2. 工作区 Agent 没有 always-on 语法权威

此前语法索引主要服务编辑器 AI，Workspace MCP 只依赖 Agent 的简短 instructions。

修复：

- `workspaceSyntaxInstructions()` 在 MCP Server 初始化时发送完整 23 families / 34 forms 索引。
- `tools/librechat/librechat.yaml` 开启 `serverInstructions: true`。
- `createWorkspaceTools` 新增可注入的写前验证器。
- MCP 对 `.md`/`.mdx` 的 create/write/patch 在磁盘修改前执行 `auditInkbloomSyntax`。

真实验证：MCP 初始化日志显示 `Server Instructions: configured (10577 chars)`；未知 `:::invented` 写入被拒绝。

## 场景矩阵

| 场景 | 方法 | 结果 |
| --- | --- | --- |
| 全新浏览器打开 AI | Playwright，无 Cookie | PASS |
| 过期 refreshToken 自动恢复 | Playwright | PASS |
| 全屏与写作侧栏共用本机会话 | Playwright | PASS |
| 当前文档首次注入 | 真实 Agent 请求抓包 | PASS |
| 新对话后持续注入 | 真实 Agent 请求抓包 | PASS |
| 编辑后实时更新上下文 | 编辑后第二次请求抓包 | PASS |
| 选区实时更新 | `current-selection.md` 请求断言 | PASS |
| 列表 / 创建 / 读取 / 搜索 | 真实模型 + MCP | PASS |
| 补丁 / 整写 / 重命名 | 真实模型 + 写审批 | PASS |
| 删除 / 恢复 | 真实模型 + 可恢复垃圾箱 | PASS |
| 拒绝审批无副作用 | 既有审批专项 | PASS |
| 未知 Inkbloom 语法写入 | MCP 写前审计 | PASS（拒绝） |
| 23 个扩展语法族 | 真实模型逐族生成 | PASS 23/23 |
| 34 个 manifest 表单 | 真实模型生成 + 原生预览 | PASS 34/34 |
| 183 条作者示例呈现 | 语法库 183 卡片 + 原生预览 | PASS |
| 路径穿越和敏感文件 | Node 安全测试 | PASS（拒绝） |

## 真实模型结果

### 工作区 CRUD

探针文件仅用于本轮，结束后自动删除。

| 操作 | 审批 | 耗时 |
| --- | ---: | ---: |
| `list_files` | 0 | 8.7 s |
| `create_file` | 1 | 15.2 s |
| `read_file` | 0 | 5.2 s |
| `apply_file_patch` | 1 | 19.0 s |
| `write_file` | 1 | 9.6 s |
| `rename_file` | 1 | 7.3 s |
| `delete_file` | 1 | 8.3 s |
| `restore_file` | 1 | 7.1 s |
| `search_files` | 0 | 9.5 s |
| `read_file`（恢复后） | 0 | 6.4 s |

最终文件内容与预期完全一致；删除后 `trashId` 恢复内容无损。工具内部执行在 UI 中通常为 0.1–2.5 秒，主要耗时来自模型规划、审批和流式回复。

### 语法矩阵

详细逐项结果：

- [`studio-ai-syntax-matrix-2026-12-01.md`](./studio-ai-syntax-matrix-2026-12-01.md)
- [`studio-ai-syntax-matrix-2026-12-01.json`](./studio-ai-syntax-matrix-2026-12-01.json)
- [`studio-ai-workspace-matrix-2026-12-01.md`](./studio-ai-workspace-matrix-2026-12-01.md)
- [`studio-ai-workspace-matrix-2026-12-01.json`](./studio-ai-workspace-matrix-2026-12-01.json)

## 自动化结果

| 测试 | 结果 |
| --- | --- |
| `tests/site/affine-librechat.spec.ts` | 10/10 PASS |
| `tests/site/affine-syntax.spec.ts` | 4/4 PASS |
| AI/语法/MCP/Workspace Node 测试 | 21/21 PASS |
| data-provider createPayload/parsers Jest | 93/93 PASS |
| 持久化 Agent promptPrefix Jest | 1/1 PASS |
| 真实语法矩阵 | 34/34 PASS |
| 真实工作区 CRUD 矩阵 | PASS |

复现命令：

```powershell
node --experimental-strip-types scripts/studio/verify-ai-syntax-matrix.mjs
node scripts/studio/verify-ai-workspace-matrix.mjs
node --test tests/studio-syntax-context.test.mjs tests/studio-mcp-stdio.test.mjs tests/studio-ai-syntax.test.mjs tests/studio-ai-http.test.mjs tests/studio-workspace.test.mjs tests/studio-syntax-localization.test.mjs
pnpm exec playwright test tests/site/affine-librechat.spec.ts tests/site/affine-syntax.spec.ts
```

## 当前边界

1. `code-tree` 单行形式使用文档化的 `/src/config` 范围可通过原生预览；把目录改成过大的 `/src` 会触发既有 code-tree 渲染错误。该问题属于渲染器，不是 AI 语法选择错误。
2. 写作台已固定为独立的简体中文 operator surface，不再跟随公开站点语言。编辑器/语法/设置等
   49 项测试和本轮 15 个 Playwright 套件 `105/105` 已通过。
3. LibreChat 完整 `load.spec.ts` 依赖运行期下载 MongoDB Memory Server；本次环境下载超时，未计入代码失败。相同 promptPrefix 逻辑已用无数据库的持久化 Agent Jest spec 单独验证通过。

## 追加回归：真实长文改写与审批可见性

复现用户截图中的“先读全文、再生成整篇改写”时，发现两个真实缺口并已修复：

1. 写作台会隐藏开发者向的工具日志，但长工具参数生成期间也没有用户可见状态，页面看起来像停止思考。
   - 现在仅在所有可见内容都位于隐藏的工具/思考尾部时，显示本地化状态：
     `正在理解你的需求` → `正在处理你的请求` → `正在读取工作区内容` → `正在准备修改建议`。
   - 不展示 MCP 工具名、原始参数、输出或内部字段。
2. `Review.tsx` 已把 `toolName` 传给审批卡，但运行时加载的 `@librechat/chat` 产物仍是旧构建，导致工作区审批只显示原因，不显示路径与 diff。
   - 已按依赖顺序执行 `npm run build:chat` 与 `npm run build:client`，并由启动脚本校验在线
     `index` 与磁盘构建入口后重启 3080。
   - 审批摘要现显示“覆盖文件 / 路径 / +新增 -删除 / 逐行 diff”。

真实浏览器结果（`scripts/studio/verify-ai-rewrite-runtime.mjs`）：

| 检查 | 结果 |
| --- | --- |
| 当前文稿上下文与 hash 注入 | PASS |
| 首个中文状态 | 259 ms |
| 审批到达 | 15.846 s |
| 审批摘要路径与 diff | PASS |
| 内部工具名/参数泄露检查 | PASS（无） |
| 批准后写入并稳定 | 679 ms |
| Inkbloom 语法审计 | PASS（0 issue） |
| Inkbloom 原生预览 | PASS |
| 探针清理与正文无残留 | PASS |
| 总耗时 | 21.557 s |

审批界面专项：

- `pnpm exec playwright test tests/site/affine-approval-ui.spec.ts`：PASS 1/1。
- 覆盖进度提示、工作区摘要、路径、diff、拒绝并继续、无内部字段泄露。
