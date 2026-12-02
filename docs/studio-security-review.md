# Inkbloom 写作台安全与边界审计

审计快照：2026-11-30。范围包括本地写作台、原生预览、Git 文件/历史浏览器、显式发布面板、结构化数据工作台、Workspace MCP、Chat UI 与生产裁剪。

## 威胁模型

这些接口只应在开发者本机、且 `pnpm dev` / `pnpm studio:chat` 运行时存在。需要防御的对象包括：

- 被 AI 或导入内容写入的不可信 Markdown/MDX；
- 浏览器中打开的恶意网页；
- DNS rebinding 与跨站请求；
- 不想暴露给模型的工作区密钥、会话数据库和构建内部数据；
- 仅需只读的 Git 仓库被 UI 暗示为可写。

本地操作系统账户本身仍是信任边界；任何能直接读磁盘的本地程序不在浏览器沙箱的防御范围内。

## 已修复问题

### 1. 原生预览存储型 XSS（Critical）

**修复前：** Markdown 中的 `<script>` 和 `onerror` 等事件属性会进入预览 HTML。若宿主 iframe 同时使用 `allow-scripts allow-same-origin`，预览脚本与写作台同源，可以读取父页面 DOM、`sessionStorage` 中的编辑器模型密钥，并调用本地作者接口。

**修复：**

- 每个预览响应生成一次性随机 nonce；
- 可信 Astro 壳层脚本加 nonce，Astro 指令运行时脚本以精确 SHA-256 hash 放行；
- 用户提供的 `<script>` 不获得 nonce/hash，并从最终预览文档中移除；
- CSP 禁止内联事件处理、`javascript:`、`object`、嵌套 `frame`、`base` 改写和表单提交；
- 保留 Mermaid、代码高亮和 MDX/Svelte 原生 hydration。

验证：恶意 `<script>`、`onerror` 均未执行；Mermaid SVG 与五个 MDX client directive 仍正常。

### 2. MCP / Git 浏览器读取密钥与本地会话（High）

**修复前：** 工作区工具会读取 `.studio-ai/chatui.json`（模型 API Key）、`.env.local`、`.npmrc`、Chat UI 的本地 DB 等敏感文件。Chat UI 可经 MCP 读取自身供应商密钥；Git 文件接口也可读取同一路径。

**修复：**

- 统一排除 `.studio-ai/`、`.studio-trash/`、`.env` 与 `.env.*`（仅保留模板文件）、`.npmrc`、凭据文件、私钥扩展名；
- 排除 Chat UI `db/`、`eval-output/`、`.probe-results/`、构建缓存目录；
- 列表、读取、搜索和 Git raw/download 共用同一路径守卫；
- 在 Windows 上拒绝 NTFS alternate data stream 路径。

验证：密钥文件、env、npmrc、私钥和 Chat UI DB 不出现在 `list_files`，直接读取被拒绝；`.env.example` 仍可编辑。

### 3. Raw SVG 同源脚本执行（High）

**修复前：** `.svg` 通过 `image/svg+xml` 内联打开时可以在作者源执行脚本。

**修复：** raw SVG 响应增加 `X-Content-Type-Options: nosniff` 和 CSP `sandbox; default-src 'none'; ...`。`<img>` 预览不受影响，直接打开也无法执行脚本。

### 4. Chat UI 点击劫持 / 任意站点嵌入（High）

**修复前：** 启动参数 `ALLOW_IFRAME=true` 会让 Chat UI 省略 `frame-ancestors`。

**修复：** 嵌入模式下固定允许写作台 origin：

```text
frame-ancestors http://127.0.0.1:4321 http://localhost:4321
```

验证：响应头不包含 `*`，写作台 iframe 正常，外部站点无法嵌入。

### 5. Chat UI API 跨站读取/调用（High）

**修复前：** Chat UI 开发模式 API 返回宽松 CORS，任意网页可能读取本地会话或触发操作。

**修复：**

- 嵌入模式 `/api/*` 仅接受同源 Origin；
- 其他 Origin 直接 `403`；
- CORS 只回显 Chat UI 自身的 origin。

### 6. 本地桥接 CSRF（Medium）

**修复：**

- `/__studio/preview/`、`/__studio/ai/`、`/__studio/chatui/v1/*`、`/__studio/chatui/config/` 必须为 `application/json`；
- 校验 Origin 与请求 Host 完全匹配；
- 拒绝 `text/plain` 等无需预检的简单请求。

### 7. DNS rebinding / 非 loopback Host（High）

新增统一 Host 守卫：作者接口只接受 `127.0.0.1`、`localhost`、`::1`。即使攻击者把域名解析到本机，只要请求 Host 不是 loopback，`/__studio/*` 直接 `403`。

验证：`Host: attacker.example` 返回 403；本地 Host 返回 200。

### 8. Chat UI donor 的 `.env` 例外（High）

**修复前：** `tools/chat-ui/.gitignore` 中的 `!.env` 会重新允许真实 `.env` 进入 Git。

**修复：** 删除该例外；根 `.gitignore` 改为 `.env.*` 并只保留 `.env.example` / `.env.ci` 模板。

本地 QA 截图和临时产物也改为 `artifacts/*` 忽略，仅保留 `artifacts/lighthouse/.gitkeep`，避免把浏览器截图或本地路径误提交。

### 9. 预览自请求的 IPv6 绑定缺陷（Functional）

预览适配器原先固定请求 `127.0.0.1`。当 Astro 只绑定 `::1` 时会 500。现在从实际 `httpServer.address()` 派生 host，并正确处理 `[::1]`。

### 10. 结构化数据任意源码写入（High）

`/studio/data/` 的写接口不允许客户端提交文件路径或自由 TypeScript。服务端只接受
`friends`、`projects`、`skills`、`devices`、`games`、`timeline`、`compass`
七个固定模块，每个模块绑定唯一的 `src/data/<id>.ts`。

- 通过 TypeScript AST 只替换固定的数据数组初始化器，保留 imports、类型、函数和注释；
- 校验必填、类型、URL/本地路径、数值范围、重复键和长度；
- 拒绝 `__proto__`、`constructor`、`prototype` 等危险键；
- 客户端必须提交 SHA-256；源文件在打开后变化会返回 `409`，不覆盖冲突内容；
- 临时文件写入并二次核对 hash 后才原子替换目标文件；
- 请求必须是 loopback Host 上的同源 JSON。

验证：Node 测试覆盖 AST 往返、未知字段保留、非法/重复数据、hash 冲突和原型污染拒绝；Playwright 只执行 GET 与本地草稿交互，不修改真实数据文件。

### 11. 站点配置任意 YAML / 任意路径写入（High）

`/studio/settings/` 的写接口同样不允许客户端提交文件路径或自由源码。服务端只接受
`site`、`profile`、`navigation`、`sidebar`、`announcement`、`comments`、`music`
七个固定域，每个域映射到内容仓中的唯一 YAML 文件。

- 请求必须是 loopback Host 上的同源 `application/json`，最大 2 MB；
- 客户端只提交与上次保存值比较后的差异补丁，未知补丁字段直接拒绝；
- 已有 YAML 中的注释和未来字段保留，嵌套修改使用 YAML Document API；
- 字段执行类型、枚举、URL/本地路径、长度、范围和危险键校验；
- 文件必须匹配客户端 SHA-256，否则返回 `409`，不覆盖外部修改；
- 原子替换后调用现有 content sync；同步失败会恢复原 YAML；
- 固定映射之外的路径、配置域或任意代码均无入口。

验证：`tests/studio-site-config.test.mjs` 覆盖最小补丁、注释/未知字段保留、缺失文件创建、
hash 冲突、未知域/字段、原型污染和同步失败回滚；Playwright 还验证跨域写入 `403` 和过期 hash `409`。

### 12. 内容/文件生命周期路径与历史覆盖（High）

`/__studio/content/*` 只允许 `src/content/`、`src/config/`、`src/data/`、
`public/`。所有写操作要求 loopback Host、同源 JSON 和文本大小限制，并复用
Workspace 路径守卫拒绝 `.env*`、凭据、私钥、Git 内部数据、依赖、构建产物、
符号链接与 Windows alternate data stream。

- 新建/写入/重命名/删除先读取当前文件 SHA-256；删除和重命名必须携带该 hash；
- 删除只移动单文件到 `.studio-trash/<uuid>/`，恢复拒绝覆盖原路径已有文件；
- 历史预览使用固定 SHA 正则和 `git show <sha>:<path>`，不拼接 shell；
- 历史恢复再次比对当前 hash，只写一个文件；没有 `git reset`、分支切换、force
  push 或永久删除；
- 所有写入完成后失效 Git 文件缓存，未跟踪文件会出现在文件页。

验证：`studio-content-ops.test.mjs` 覆盖四类新建、路径穿越/越界拒绝、hash
冲突、可恢复删除与历史单文件恢复；`affine-lifecycle.spec.ts` 覆盖恶意 Origin
拒绝、文件页/内容页弹窗、移动端和历史 diff 确认。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| `node --test tests/studio-request.test.mjs tests/studio-workspace.test.mjs tests/studio-ai-http.test.mjs` | 9 passed |
| `tests/site/affine-security.spec.ts` | 5 passed |
| `tests/site/affine-syntax.spec.ts` | 4 passed |
| `tests/site/affine-cms.spec.ts` | 9 passed |
| `tests/site/affine-chatui.spec.ts`（5 个非语言环境用例） | 5 passed |
| Chat UI fixture provider 九个 MCP 工具 | 单独运行 passed |
| `astro check` | 0 errors / 0 warnings / 1 existing hint |
| `pnpm type-check` | 通过；仅 4 个文档化 `content.config.ts` exception |
| `git diff --check` | 通过（仅 Windows CRLF 提示） |

## 仍存在的边界

| 风险 | 说明与约束 |
| --- | --- |
| MDX 在开发服务器执行 | MDX 预览必须执行真实 Astro/MDX 模块，不能安全地接受不可信远程作者的任意代码。只允许本机可信作者；不要将 4321/3011/3012 暴露到公网或共享主机。 |
| 本地供应商密钥落盘 | `.studio-ai/chatui.json` 是本地配置，已被 Git/workspace/MCP 排除；POSIX 写入 `0600`，Windows 继承账户 ACL。能读本地磁盘的同账户程序仍可读取。 |
| 编辑草稿中的加密密码 | 加密文章密码必须存在于 frontmatter 才能构建；本地草稿存在浏览器 `localStorage`。预览、编辑器 AI 与 Chat UI 附件会移除密码，但本地浏览器配置仍是敏感存储。 |
| MCP 可修改源码 | AI 被允许修改仓库内非排除文件。所有修改仍应通过 Git diff 和测试复核；没有提交/推送工具。 |
| 符号链接竞态 | 每次操作检查 lstat/realpath；若本地第三方程序在检查与写入之间交换实体路径，仍可能形成 TOCTOU。当前是单用户本地开发模型，不面向多租户。 |
| 生产裁剪 | `/studio` 仍为 DEV ONLY；生产构建由 `scripts/studio/prune-production.mjs` 清理无引用的写作台资源。发布前仍需检查 `dist`。 |

## 主要文件

- `src/integration/studio-request.ts`
- `src/integration/studio-workspace.ts`
- `src/integration/studio-preview.ts`
- `src/integration/studio-mdx.ts`
- `src/integration/studio-ai.ts`
- `src/integration/studio-chatui.ts`
- `src/integration/studio-git.ts`
- `src/integration/studio-content-ops.ts`
- `src/integration/studio-data.ts`
- `src/components/organisms/affine-studio/data-schemas.ts`
- `tools/chat-ui/src/lib/server/hooks/handle.ts`
- `tools/chat-ui/scripts/inkbloom-mcp-server.mjs`
- `tests/studio-request.test.mjs`
- `tests/studio-workspace.test.mjs`
- `tests/studio-ai-http.test.mjs`
- `tests/studio-data.test.mjs`
- `tests/studio-site-config.test.mjs`
- `tests/studio-content-ops.test.mjs`
- `tests/site/affine-data.spec.ts`
- `tests/site/affine-lifecycle.spec.ts`
- `tests/site/affine-settings.spec.ts`
- `tests/site/affine-security.spec.ts`
