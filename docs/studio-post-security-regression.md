# 写作台安全修复后回归报告

验证快照：2026-11-30。验证目标是确认预览 CSP/nonce、路径守卫、Origin/Host 校验和
Chat UI 边界修复没有破坏真实 Markdown/MDX 预览、Payload 文件/历史、写作台属性面板、
语法手册、模块设置或生产构建。

## 结论

安全修复后的功能回归通过。工作室专项、主站 a11y、Node 桥接、Astro 检查、类型检查、
包清单和生产构建均通过；生产 `dist` 不含 `/studio`、作者源码或模型配置。

## 浏览器回归

| 测试 | 结果 | 覆盖 |
| --- | ---: | --- |
| `affine-security.spec.ts` | 5 passed | 预览脚本/CSP、SVG、非 loopback Host、桥接 Origin、Chat UI framing |
| `affine-cms.spec.ts` | 9 passed | Payload 文件树/筛选/网格、原生 Markdown 预览、回写作台、历史对比/diff、390px、浅深色、Axe |
| `affine-editor.spec.ts` | 16 passed | 草稿、原生预览、编辑器 AI、斜杠、语法侧栏、完整 frontmatter 往返与校验 |
| `affine-syntax.spec.ts` | 4 passed | 183 语法、中文侧栏/全屏、原生预览、MDX hydration |
| `affine-modules.spec.ts` | 3 passed | 内容模型注册表、1440/390px、深色可读性 |
| `a11y.spec.ts` | 44 passed | 主站 22 个页面 × 浅色/深色 WCAG 扫描 |

说明：并行开发期间 Astro dev 被外部重启，出现过 `ERR_CONNECTION_REFUSED` 和
Playwright trace 文件 `ENOENT`。相关用例在稳定服务下逐项重跑通过，不是产品断言回归。

## Node 与静态检查

| 命令 | 结果 |
| --- | --- |
| `node --test tests/studio-request.test.mjs tests/studio-workspace.test.mjs tests/studio-ai-http.test.mjs` | 9 passed |
| `pnpm astro check` | 0 errors / 0 warnings / 1 existing hint |
| `pnpm type-check` | 通过；仅 4 个文档化 `content.config.ts` exception |
| `pnpm check:package-manifest` | 通过；510 个源码文件的裸导入均可解析 |
| `pnpm check:manifest` | 通过；65 atoms、23 Markdown 语法、13 skills |
| `git diff --check` | 通过，仅 Windows CRLF 提示 |

## 功能证据

- 恶意预览脚本和事件处理器被 CSP 阻断，可信 Astro 脚本、Mermaid 和 MDX/Svelte
  hydration 仍能运行。
- Payload 文件页的原生 Markdown 预览来自 `/studio/preview/`，能看到实际文章内容；
  `src/content/posts` 文件可回到写作台。
- 历史页显示真实 Git 提交、前后版本、变更文件与逐文件 patch。
- 写作台的完整 frontmatter 面板可往返未知字段，预览载荷不包含加密密码。
- 语法手册 183 条仍可搜索、预览和插入，MDX client directive 仍能水合。
- 模块注册表不伪造写入/推送能力。

## 生产构建

`pnpm build` 通过：

- 47 个公开页面完成静态构建；
- Pagefind 与字体预算检查通过；
- `scripts/studio/prune-production.mjs` 清理 2 个仅开发使用的写作台资源；
- `dist` 中不存在 `/studio/` 页面、`StudioApp`、Chat UI、Workspace MCP、
  `current-document.md`、`.studio-ai` 或 `__studio/` 作者接口引用；
- 最终产物约 595 个文件、76.4 MB。

`.gitignore` 已验证覆盖：

```text
.studio-ai/
.studio-trash/
.env.*（保留 .env.example）
tools/chat-ui/db/
artifacts/*
```

## 仍需注意

- MDX 预览在开发服务器中执行真实模块，边界仍是可信本地作者；不要暴露开发端口。
- Git 仍只读，没有提交/推送。
- 本地 `.studio-ai/chatui.json` 中的模型密钥已从 Git、MCP 和文件浏览中排除，但同账户
  本地进程仍可读取磁盘。
