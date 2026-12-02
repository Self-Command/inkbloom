# Inkbloom AI 长文写作运行时修复

验证日期：2026-12-01

## 结论

截图中的“发送后长时间空白、最后只显示秒数”已定位并修复。问题不是 DeepSeek 请求失效，也不是
SSE 断流，而是三个集成问题叠加：

1. Workspace Agent 只有紧凑语法索引，没有 34 个 manifest form 的完整 canonical examples，模型会
   为了找语法示例读取内容仓。
2. 宿主虽然注入了当前文稿，但没有同时提供磁盘 `sourceHash`，模型仍会先调用 `read_file` 获取写回
   所需的版本哈希。
3. 嵌入模式隐藏了 LibreChat 原生工具活动，等待模型或审批期间只剩计时器；旧客户端构建后复用了
   3080 的旧 index 缓存，还会出现 `ERR_CONTENT_DECODING_FAILED`。

## 修复

- `src/integration/studio-syntax-context.ts` 从 manifest 与 authoring index 自动生成全部 34 个 form
  的 canonical examples，随 MCP 指令常驻注入；不维护手写语法副本。
- `src/components/organisms/affine-studio/LibreChatPanel.tsx` 在 `current-document.md` 元数据中提供
  `sourcePath` 与实时 `sourceHash`。正常改写直接使用该哈希写回；仅哈希缺失或冲突时读取一次。
- Agent 指令与工具描述明确禁止为查语法、示例或普通改写扫描内容仓。
- 等待阶段显示中文阶段状态；审批继续使用 LibreChat 原生 HITL，显示路径、动作与 diff，不显示
  MCP 名、原始 JSON、函数名或参数。
- AI 写盘完成后，写作页在编辑器未聚焦时载入最新文件；用户正在输入时不覆盖焦点内容。
- AI 前端或 `@librechat/chat` 改动后按 `build:chat` → `build:client` 构建。`start-librechat.mjs`
  会比对 3080 在线入口与磁盘 `dist/index.html`；只在确认是本项目旧 LibreChat 时自动重启，绝不
  复用缓存旧 index，也不会误杀占用 3080 的其他服务。

## 证据

真实浏览器、真实 LibreChat 会话和真实 DeepSeek Flash：

| 指标 | 结果 |
| --- | --- |
| 首个可见状态 | 259 ms |
| 写审批出现 | 15.846 s |
| 批准后文件落盘 | 679 ms |
| 完整链路 | 21.557 s |
| 最终文章 | 简体中文，提示块、步骤流、折叠面板、Tabs、重点标记等语法可渲染 |
| Inkbloom 原生预览 | PASS |
| 审批摘要 | 文件路径 + 91 行新增 diff，无工具名/JSON/MCP |
| 回复隐私 | 未出现工具名、参数或执行日志 |
| 临时探针 | 自动删除 |

另有一条 60.1 秒的真实改写记录，证明链路在模型规划较长时仍能完成；此前的 2–4 分钟空白已消除。

## 验收命令

```powershell
node --experimental-strip-types scripts/studio/verify-ai-rewrite-runtime.mjs
pnpm.cmd exec playwright test tests/site/affine-ai-single-server.spec.ts tests/site/affine-approval-ui.spec.ts
node --test tests/studio-*.test.mjs
```

## 剩余边界

- `deepseek-flash` 的实际规划耗时仍受供应商影响；UI 现在会持续显示可读阶段，不会再沉默。
- 运行脚本需要本地 `tools/librechat/.env`、`librechat.yaml`、本地账号和 MongoDB agent 数据；
  这些含私密状态的文件不进入 Git。
- 生产构建仍不发布 `/studio/` 和 AI 页面。
