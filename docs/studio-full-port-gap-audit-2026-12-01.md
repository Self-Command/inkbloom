# Inkbloom AI 完整移植缺口审计

日期：2026-12-01

基线：`tools/librechat`，上游 LibreChat `4700c44`（v0.8.9）

范围：写作台与 AI 工作区的工具流、审批、会话历史、刷新/路由、模型与思考强度、编辑器 AI，以及支撑这些功能的宿主桥接和测试。

## 结论

**当前不能标记为“AI 功能已完整移植”。**

已经恢复为上游源码的部分是真实的：

- `ToolCallGroup.tsx` 与上游无 diff。
- `ActivityPhaseGroup.tsx` 与上游无 diff。
- `ContentParts.tsx` 与上游无 diff。
- `packages/chat/src/components/EmptyText.tsx` 与上游无 diff。
- 自写的 `InkbloomToolActivity.tsx` 及其测试已删除。

但仍存在阻断级缺口：

1. **写回内容会触发 Astro 的 full-reload。** 真实 HMR 复现得到 `fullReload: 1`、3 次主页面导航、页面内存 token 丢失，编辑器没有在刷新后继续显示新内容。当前运行中的 4321 dev server 启动时间早于新加的 reload guard 文件，因此 guard 还没有被这个运行实例验证。
2. **聊天历史没有按 LibreChat 原生会话路由恢复。** 上游有 `/c/:conversationId`，但宿主 iframe 的 `src` 固定为 AI 根地址；主页面刷新后 iframe 重新从根地址加载，原来打开的 conversation 被丢掉。Mongo 消息本身不是结论中的“丢失源”，宿主路由恢复缺失才是直接原因。
3. **工具流原生核心已恢复，但用户可读层仍不完整。** 上游 live header 会读取 `THINK` 内容并显示 reasoning 句子；实测出现 “Per instructions…” 一类内部推理。MCP server 也会显示原始英文 `inkbloom-workspace`，而不是中文动作。
4. **审批 UI 不是完整上游移植。** `ToolApproval.tsx` 相对上游新增约 461 行，并在嵌入模式中过滤审批决策；它保留了部分上游提交状态机，但视觉和决策层已经是 Inkbloom 自写实现。
5. **编辑器 AI 仍是自写 OpenAI-compatible tool loop。** 如果“所有 AI 功能必须完整移植”包含编辑器 AI，那么 `src/integration/studio-ai.ts` 不满足要求；它没有复用 LibreChat/Agents 的运行时。
6. **测试存在掩盖问题的路径。** 外部写回测试主动断开 Vite WebSocket，因此不会触发真实 HMR；旧审批测试仍在查找已经删除的 `inkbloom-tool-stream` test id。

## 分级矩阵

| 功能 | 当前状态 | 证据 |
| --- | --- | --- |
| 原生工具调用行、折叠、并行、失败、审批状态 | A 完整上游 | `ToolCallGroup.tsx`、`ActivityPhaseGroup.tsx`、`ContentParts.tsx` 与 `4700c44` 无 diff |
| SSE/run-step 核心事件与工具生命周期 | A 完整上游 | 上述组件未改动；真实请求中原生 `activity-phase-card` 首现约 2.2 秒，不是回答结束后批量出现 |
| 工具中文标签与动作摘要 | C 部分移植 | `packages/chat/src/core/parts/toolLabels.ts:103-111` 对 MCP 直接返回 `mcpServer`，当前会显示 `inkbloom-workspace` |
| live header 隐私 | D 自写缺口 | `live.ts:319-343` 仍把 `THINK` 的完整句子作为 live header 文本 |
| 最终答复隐私清洗 | D 自写宿主策略 | `Part.tsx:632` 调用 `sanitizeInkbloomAnswer`；不是上游行为 |
| 工具审批 UI | C/D 部分移植+自写 | `ToolApproval.tsx:457-592`；`packages/chat/src/core/parts/approval.ts` 新增 Inkbloom preview/kind |
| 模型选择与思考强度 | B 上游+最小适配 | 上游控件保留；能力目录解析和 `Reasoning.tsx` 为宿主扩展 |
| 原生 `/c/:conversationId` 路由 | A 上游存在 | `client/src/routes/ChatRoute.tsx:57` 读取路由 |
| 宿主 iframe 会话恢复 | E 缺失 | `LibreChatPanel.tsx:320-323`、`LibreChatView.tsx:185-188` 固定 AI 根地址；“无路由保存/恢复” |
| 刷新后聊天记录可见 | E 缺失集成 | 主页面或 iframe 重载后回到 AI 根地址，不回到原 conversation |
| 审批写回不刷新 | E 当前仍失败 | `astro/dist/content/vite-plugin-content-virtual-mod.js:66-70` 发送 full-reload；真实测试见下方 |
| HMR reload guard | C 未验证 | `src/integration/vite/studio-authoring-reload-guard.ts:17-40` 与 `WriteView.tsx:260-273` 已存在，但当前 dev server 未加载该新文件 |
| 编辑器 AI 流式对话 | D 自写运行时 | `src/integration/studio-ai.ts:36-59, 164-231` 自建 SSE + tool loop |
| 宿主主题、字体、登录无感桥接 | B 上游+最小适配 | `client/src/inkbloomEmbed.ts`、`useInkbloomContext.ts`、`ChatForm.tsx` |
| 自动化验收 | C/D 部分失真 | `tests/site/affine-editor-external-reload.spec.ts:31-32` 主动断 HMR；`tests/site/affine-approval-ui.spec.ts:41` 仍引用已删除 test id |

## 阻断问题详情

### P0-1 写回后 full-reload 与编辑器状态丢失

真实浏览器探针保留 Vite WebSocket 后写入 `src/content/posts/audit-reload-*.md`，结果：

```json
{
  "navigations": 3,
  "fullReload": 1,
  "token": null,
  "editorChanged": false
}
```

根因路径：

- `node_modules/astro/dist/content/vite-plugin-content-virtual-mod.js:66-70` 在内容 data store 变化时调用 `client.hot.send({ type: "full-reload", path: "*" })`。
- `src/integration/vite/studio-authoring-reload-guard.ts` 已经有过滤 full-reload 的源码和 `WriteView.tsx:260-273` 的 `inkbloom:studio-authoring` 广播。
- 但当前 `4321` dev server 启动于 16:47，guard 文件写入时间为 17:03:44；运行实例并未证明已加载 guard。因此源码存在不等于线上行为已修复。
- `tests/site/affine-editor-external-reload.spec.ts:31-32` 主动关闭 WebSocket，绕开了这个失败场景，不能作为“无刷新”验收。

必须完成的验收：

- 不关闭 WebSocket。
- 监听 `Network.webSocketFrameReceived`，断言没有 `"full-reload"`。
- 记录 main-frame navigation 数不变、页面内存 token 存活、iframe document 未重建。
- 审批前后的编辑器内容、sourceHash、聊天 conversation 和 iframe URL 保持。

### P0-2 会话历史不能刷新恢复

上游原生路由已经存在：

- `tools/librechat/client/src/routes/ChatRoute.tsx:57` 从 `/c/:conversationId` 取会话。
- 原生 conversation query 和 Mongo 持久化没有被本次审计发现删除。

宿主没有把该路由接回去：

- `src/components/organisms/affine-studio/LibreChatPanel.tsx:320-323`：`src={target.url}?studioReload=...&embedded=sidebar`。
- `src/components/organisms/affine-studio/LibreChatView.tsx:185-188`：全屏同样只有 AI 根地址。
- `tools/librechat/client/src/inkbloomEmbed.ts` 没有把 `window.location.pathname`/conversationId 回传给宿主，也没有在重新加载时恢复。

所以“消息丢失”至少有一个明确原因是 UI 路由丢失，而不是所有消息都被删除。应用原生会话列表仍然存在于上游逻辑中。完整移植应保存并在 iframe 重建时恢复原生 `/c/:conversationId`，不要新增一套消息缓存。

### P0-3 工具流隐私与中文

原生核心没有重写，但用户看到的 live 文本仍不是产品要求的“真实工具执行”：

- `live.ts:319-343`：`ContentTypes.THINK` 会用 `lastReasoningSentence` 生成 header。
- `toolLabels.ts:103-111`：MCP 工具直接返回 server 名称，因此 `inkbloom-workspace` 不会变成中文动作。
- `live.ts:354-363`：`TEXT` commentary 也会进入 header。

审计实测截图：`C:\Users\BY9700\AppData\Local\Temp\inkbloom-native-tool-probe-final.png`。该轮原生卡片在约 2.2 秒出现，说明实时 SSE 链路基本成立；但 header 暴露了 reasoning 句子，工具也显示英文 server 名。

正确方向不是恢复自写工具行，而是在原生组件的 `liveParts`/label 边界做最小隐私和本地化适配：只给工具事件进入 live header，给 `inkbloom-workspace` 及其动作加中央映射。

### P1-1 审批 UI 与上游分叉

`ToolApproval.tsx` 新增约 461 行，`packages/chat/src/core/parts/approval.ts` 增加 `overwrite`/`change` 等 Inkbloom 类型。当前实现仍然复用上游提交状态的一部分，但不是纯上游 UI：

- `ToolApproval.tsx:457-592`：自建 change summary、DiffView、按钮容器和审批决策排序。
- `ToolApproval.tsx` 内 `embedded` 分支会过滤 `allowed_decisions`，只保留 approve/reject；这会改变上游审批能力。
- `packages/chat/src/components/approval/Review.tsx` 增加 `renderRequestOwnsPreview`/`continueLabel`，属于对核心 review 的修改。

如果产品要求“完整移植审批”，应恢复上游 `ToolApproval` 和 `approval/Review`，把 Inkbloom 预览作为宿主通过扩展点提供的 renderer；不要把上游组件复制一份再改样式和决策。

### P1-2 编辑器 AI 不是 LibreChat 核心

`src/integration/studio-ai.ts:36-59` 明确写着自建 OpenAI-compatible streaming tool loop；`studio-ai.ts:164-231` 自己解析 `data:`、拼接 tool calls、执行 workspace 并回传 `tool-start/tool-result`。

这不是 LibreChat 上游的 Agents 运行时。它可以作为受控的宿主编译器存在，但如果用户要求“AI 相关全部完整移植”，就必须明确排除编辑器 AI，或者把它改走同一套 LibreChat/Agents 执行核心，否则不能称为完整移植。

### P1-3 现有测试不能证明要求

- `tests/site/affine-editor-external-reload.spec.ts:31-32` 关闭 HMR WebSocket，掩盖了 full-reload。
- `tests/site/affine-approval-ui.spec.ts:41` 仍查找 `inkbloom-tool-stream`；该自写组件已经删除，测试与当前原生实现脱节。
- `tests/site/affine-librechat.spec.ts` 验证了 iframe 可见、主题和会话恢复入口，但没有验证主页面刷新后仍在同一 `/c/:conversationId`。

## 已确认正确的部分

- `ToolCallGroup.tsx`：与 `4700c44` 无 diff。
- `ActivityPhaseGroup.tsx`：与 `4700c44` 无 diff。
- `ContentParts.tsx`：与 `4700c44` 无 diff。
- `EmptyText.tsx`：与 `4700c44` 无 diff。
- 原生工具活动的折叠、并行、失败、审批、重试状态机仍在客户端包中，没有恢复为自写行组件。
- 模型控件和思考控件仍由上游控件承载；自定义部分主要是能力目录和默认值解析。

## 建议的直接移植顺序

1. **先修宿主生命周期，不碰工具流组件。** 恢复 `/c/:conversationId` 的 iframe 路由保存/恢复；验证刷新后消息来自原生 conversation，而不是新建聊天。
2. **验证并完成 reload guard。** 重启 dev server 后保留真实 WebSocket 重新跑探针；若 guard 仍不能阻断内容 data store 的 full-reload，修正 integration 层，而不是在客户端断开 WebSocket。
3. **保持上游工具组件不动，补一个最小 label/privacy adapter。** `ToolCallGroup`、`ActivityPhaseGroup`、`ContentParts`、`EmptyText` 继续零 diff；只过滤 live header 的 reasoning 输入并做中央中文名称映射。
4. **恢复上游审批组件。** 把审批预览作为扩展 props 或宿主 renderer，不在 `ToolApproval.tsx` 复制并改写上游决策 UI。
5. **更新验收测试。** 删除 `inkbloom-tool-stream` 期望；新增 full-reload、iframe reload、conversation route、原生 `tool-call`/`activity-phase-card` 首现时序测试。
6. **明确编辑器 AI 的边界。** 要么列为宿主扩展，不走 LibreChat 核心；要么迁移到 LibreChat/Agents 同一执行核心。

## 完整移植完成标准

只有以下证据同时成立，才能把状态从“未完成”改为“完成”：

- 工具核心文件的 diff 只有允许的宿主桥接，不出现新状态机或自写工具行。
- 工具事件到达与 DOM 首现时间差可复现，且不是回答结束后批量插入。
- 用户可见界面不出现 reasoning 原文、MCP 原始名、JSON、hash。
- 审批写回后 main-frame navigation 数为 0，WebSocket 无 `full-reload`，iframe 不重建。
- 主页面和 iframe 分别 reload 后仍恢复同一 `/c/:conversationId` 与完整历史。
- 测试不再通过关闭 HMR/SSE 通道来制造通过。

## 修复状态（同日复审）

上述审计先于修复完成。当前复验结果：

- **P0-1 已修复**：`src/integration/vite/studio-authoring-reload-guard.ts` 通过 Vite 官方 HMR 自定义事件在写作台打开期间只拦截内容刷新触发的 `full-reload`；`tests/site/affine-editor-external-reload.spec.ts` 保留真实 WebSocket，断言无新增 full-reload 帧、无 main-frame navigation、内存 token 存活、编辑器增量更新，已通过。
- **P0-2 已修复**：`librechat-theme.ts` 增加原生 `/c/:conversationId` 路由的保存与 iframe 入口构造；`inkbloomEmbed.ts` 将 LibreChat 原生路由回传宿主。`tests/site/affine-ai-session-restore.spec.ts` 验证主页面重载后仍恢复同一原生会话和标题/历史，已通过。
- **P0-3 已修复**：核心 `ActivityPhaseGroup`、`ToolCallGroup`、`ToolCall` 状态机保持上游；只在 live header 输入边界遮蔽 reasoning 原文，并在 `toolLabels.ts` 中央映射 Inkbloom 工作区工具中文动作。工具 schema 使用上游 `intent` 协议实时显示本次操作。真实请求已观察到“思考中”→“列出 docs 目录第一层的文件名”→“浏览文件”，无 reasoning 原文。
- **审批写回无刷新已验收**：真实 DeepSeek 请求修改临时文章并点击“批准并继续”，主页面 navigation 数不变、主页面与 iframe 内存 token 均存活、编辑器内容立即更新、原会话历史仍在；临时文件已清理。对应自动化位于 `tests/site/affine-approval-ui.spec.ts`。
- **测试失真已修复**：外部写回测试不再断开 WebSocket；审批测试不再引用已删除的 `inkbloom-tool-stream`，改用原生 `activity-phase-card` 与宿主审批摘要。

仍保留的产品级宿主扩展，不应误判为工具流自写替代：

- 审批卡片使用上游决策/提交状态机，宿主只提供中文动作、路径、diff 摘要与嵌入态决策过滤。
- 编辑器内 AI（`src/integration/studio-ai.ts`）是写作台专用宿主能力，不走 LibreChat 会话路由；其文件工具边界与语法审计独立。若要求它也必须使用 LibreChat Agents 运行时，需要单独立项，不应混同于 AI 工作区工具流的完整移植。
