# LibreChat 写作工作区集成

## 来源

- 上游：`https://github.com/LibreChat-AI/LibreChat`
- 本地目录：`tools/librechat/`
- 版本：v0.8.9
- 提交：`4700c44`
- 许可：MIT

LibreChat 负责完整聊天界面和工作流，Inkbloom 不另外实现聊天控件。宿主只提供：

1. 全屏 `/studio/ai/` iframe。
2. 写作页右侧同源 iframe。
3. M3 主题、字体、明暗和中文语言桥接。
4. 当前编辑文稿的隐藏上下文。
5. Dev-only 本机会话桥，让写作台直接进入 AI，无需用户输入账号密码。

## 运行

```powershell
# 仅首次或升级 LibreChat 前端时
cd tools/librechat
npm install
npm run build:chat
npm run build:client

# 仓库根目录
pnpm dev
```

`pnpm dev` 会同时启动 Inkbloom、MongoDB 和 LibreChat。用户只访问
`http://127.0.0.1:4321/studio/`；AI 页面统一走同源
`http://127.0.0.1:4321/studio/ai-app/`。内部 LibreChat `3080` 不是用户入口，
只由 Inkbloom 网关代理页面、静态资源、API 和 SSE。`pnpm studio:ai` 保留为
单独诊断/维护命令。

`start-librechat.mjs` 会比较 `client/dist/index.html` 与 3080 实际返回的入口资源。
若旧进程仍缓存上一次构建，启动器会安全重启内部 LibreChat；无法识别的 3080 服务不会被误杀。
修改 `@librechat/chat` 时必须先运行 `npm run build:chat`，再运行 `npm run build:client`，
否则前端会继续打包旧的审批组件。

Workspace MCP 是 LibreChat 管理的 stdio 子进程，不监听 `3012`。

本地账号和秘密：

- `tools/librechat/.env`：供应商、Mongo、JWT、CSP。被上游 `.gitignore` 排除。
- `tools/librechat/librechat.yaml`：DeepSeek 端点、默认模型规格、MCP。被上游 `.gitignore` 排除。
- `.studio-ai/librechat-account.json`：本机账号。被根 `.gitignore` 排除。

不要把上述文件提交、打包或输出到日志。不要把 `4321` 暴露到公网；内部
`3080/27017` 也不应直接暴露。

## 模型规格

`librechat.yaml` 的默认规格为「Inkbloom 写作助理（审批）」：

- 端点：LibreChat 原生 Agent（底层 DeepSeek OpenAI-compatible）
- 模型：通过 `/models` 自动发现，当前本机使用 `deepseek-flash`
- MCP：`inkbloom-workspace`
- 输出语言：简体中文
- 标题：使用单独的中文标题提示词，不会覆盖正文指令
- 写操作：六个写工具通过原生 `toolApproval` 在磁盘修改前暂停
- 检查点：MongoDB 持久化审批暂停状态，TTL 24 小时

### 模型驱动的思考强度

DeepSeek 端点在 `customParams` 中只声明协议连接：

```yaml
reasoningFormat: reasoning_effort
reasoningKey: reasoning_content
reasoningCatalog: true
```

不应在 `paramDefinitions` 中写死 `reasoning_effort` 的选项或默认值。运行时会读取供应商
`/models`：

- DeepSeek：`effort.supported_levels` 与 `effort.default_level`
- OpenRouter：`reasoning.supported_efforts` 与 `reasoning.mandatory`

所选模型的选项、默认选中值和提交校验共用同一份目录数据。切换模型时会替换选项并清除
不再兼容的旧值；目录请求失败时隐藏控件，不伪造供应商未声明的等级。目录随模型能力变化，
按 `reasoningCatalogTtlMs` 自动重新获取，供应商升级后无需改代码或 YAML。

LibreChat 关闭开放注册。用户无需登录：宿主在 `/__studio/ai-session/`
服务端使用 git-ignored 的本机账号登录内部 3080，只回传 `refreshToken`、
`token_provider`、`session_hint` 三个上游 Cookie。Cookie 仍由浏览器按
127.0.0.1/localhost 的 host-only 规则保存，不会暴露给页面脚本，也不会发送到
外部域。会话桥先验证已有 `refreshToken`；过期时自动重建本机会话，并用
single-flight 合并并发刷新。只有 loopback Host、same-origin 且带
`X-Inkbloom-AI-Session: 1` 的 POST 才能调用会话桥。

## 嵌入协议

宿主与 iframe 只接受 Inkbloom 自身 origin。LibreChat 使用子目录 base href，
iframe 不再跨端口访问 `3080`，因此不存在 `localhost` 与 `127.0.0.1` 的
SameSite Cookie 分裂。

| 消息 | 方向 | 作用 |
| --- | --- | --- |
| `inkbloom:librechat-ready` | iframe → 宿主 | 应用壳已加载 |
| `inkbloom:librechat-host-ping` | 宿主 → iframe | 建立可信 origin 并请求 ready |
| `inkbloom:librechat-theme` | 宿主 → iframe | M3 色板、字体、明暗、语言 |
| `inkbloom:librechat-theme-applied` | iframe → 宿主 | 主题已写入，连接完成 |
| `inkbloom:librechat-theme-request` | iframe → 宿主 | 保留上游主题切换动作 |
| `inkbloom:librechat-context` | 宿主 → iframe | 当前文稿与选区 |

主题通过带 `!important` 的根级样式覆盖，不依赖某个内置主题名；字体文件由
Inkbloom 的现有字体声明直接传入。移动端对欢迎标题的分词 span 解除
`nowrap`，避免长中文标题横向裁切。

## 当前文稿

写作侧栏收到的文档保存在会话隐藏字段 `promptPrefix` 中，而不是作为可见用户
消息。标记块可替换、默认只保留最新快照，并限制为 60,000 字符。对话气泡保持
原生；用户仍可继续从工作区 MCP 读取、检索、创建、补丁、重命名、删除和恢复文件。

## 安全

- 仅监听 loopback。
- `ALLOW_REGISTRATION=false`，`ALLOW_SOCIAL_LOGIN=false`。
- CSP `frame-ancestors` 只允许 `127.0.0.1:4321` 和 `localhost:4321`。
- `X_FRAME_OPTIONS=off` 仅用于本地 iframe，跨域边界由 CSP 收口。
- Workspace MCP 不提供 shell、永久删除、Git 提交或推送。
- MCP 文件工具排除 `.env*`、`.studio-ai/`、`tools/librechat/.data/`、
  `tools/librechat/uploads/`、`tools/librechat/librechat.yaml`。
- 默认助手使用原生 Agent 与 `endpoints.agents.toolApproval`；六个写工具在执行前
  暂停并显示审批卡。批准前/拒绝后无磁盘副作用，详见
  [`studio-ai-tool-approval.md`](./studio-ai-tool-approval.md)。
- 嵌入模式不渲染底层工具卡、活动标签或思考过程；审批只提供批准/拒绝，最终回复
  不暴露工具名、MCP、参数或执行日志。人格由 `scripts/studio/librechat-agent-spec.json`
  版本化并在启动时同步，详见 [`studio-ai-privacy.md`](./studio-ai-privacy.md)。

## 验收

- `tests/site/affine-librechat.spec.ts`：布局、主题、移动端、侧栏、
  无登录直达与审批入口回归。
- 真实流式回复与 `list_files`：已通过。
- 当前文稿标题与 category：已由侧栏真实回答。
- 编辑器 AI 12 动作：已有真实请求记录。
- `node scripts/studio/verify-ai-approval.mjs`：真实批准/拒绝副作用与用户可见
  隐私断言通过。

完整记录见 [`studio-ai-live-qa.md`](./studio-ai-live-qa.md)。
