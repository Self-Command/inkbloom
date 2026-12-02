# AI 工作区写工具审批

## 结论

工作区 AI 现在默认使用 LibreChat 原生 Agent，而不是 custom endpoint。写工具会在
`PreToolUse` 阶段暂停，浏览器显示原生审批卡；批准前、拒绝后磁盘均不发生变化。

## 接线

- Agent：`Inkbloom 写作助理（审批）`
- Agent ID：`agent_e0TAGhUEJ7r5SJqZ9-mam`
- 模型：DeepSeek `deepseek-flash`
- 工具：`list_files`、`read_file`、`search_files`、`create_file`、`write_file`、
  `apply_file_patch`、`rename_file`、`delete_file`、`restore_file`
- 默认 model spec：`tools/librechat/librechat.yaml` 的
  `inkbloom-writer-approved`
- 审批策略：`endpoints.agents.toolApproval`
- 持久暂停：`endpoints.agents.checkpointer`，MongoDB，TTL 86400 秒

读取工具有显式 allow 规则；六个写工具使用 ask 规则。没有放开
`allowAlways`，所以批准只对当前请求有效。

## 真实浏览器验收

复跑：

```powershell
node scripts/studio/verify-ai-approval.mjs
```

2026-11-30 实测：

- 拒绝：审批前文件不存在；点击拒绝并继续后仍不存在。
- 批准：审批前文件不存在；点击批准并继续后文件存在。
- 模型回复确认只执行一次写入。
- 审批 UI、路径和参数 JSON 均可见，无 pageerror/console error。

## 边界

- Agent 记录保存在 LibreChat 的 MongoDB 中，而 `librechat.yaml` 保存其 ID。
  如果删除 `tools/librechat/.data/mongodb`，需要重新创建同名 Agent 并更新
  `modelSpecs.list[].preset.agent_id`。
- 审批只约束 Agent run。不要为工作区助手改回旧的 custom endpoint，否则会绕过
  `toolApproval`。
- Git commit/push 不在 MCP 工具集中，仍需人工在发布面板确认。
