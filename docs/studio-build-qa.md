# Inkbloom 写作台生产构建验收

验收日期：2026-11-30

## 结论

生产静态构建通过，公开站点共生成 47 个页面。作者侧 `/studio/`、写作台组件、
LibreChat、Workspace MCP 和 `.studio-ai` 数据均未进入 `dist` 的公开页面引用。

Astro 构建会把开发专属组件作为无引用的孤立 chunk 输出。`pnpm build` 现在会在
`astro build` 之后执行 `scripts/studio/prune-production.mjs`：

- 先识别 `StudioApp.*.js` 和仅含写作台样式的隔离 CSS；
- 确认公开 HTML/JS/CSS 没有引用；
- 没有引用时删除这些开发专属资源；
- 如果公开页面意外引用它们，构建直接失败，而不是静默保留。

本次清理结果：

```text
[studio-prune] removed 2 development-only asset(s):
StudioApp.*.js, _..*.css
```

清理后：

```text
dist/studio/                       不存在
dist/_astro/StudioApp*             不存在
MCP_SERVERS / __studio / current-document.md
workspaceToolDefinitions / Payload CMS admin adaptation
                                   未在 dist 中发现
dist 文件数                         595
```

## 命令结果

| 命令 | 结果 |
| --- | --- |
| `pnpm build` | 通过；47 pages，Pagefind 与字体预算检查通过 |
| `pnpm check:package-manifest` | 通过；521 个 src 文件的裸导入全部可解析 |
| `pnpm check:manifest` | 通过；65 atoms、23 Markdown 语法、13 skills、字体 schema |
| `pnpm design:lint` | 通过；0 errors、0 warnings、1 token-summary info |
| `pnpm type-check` | 通过；仅保留 4 个已文档化的 `content.config.ts` AST 例外 |
| `git check-ignore` | 通过；本地 AI、回收站、LibreChat 数据库和 env 均被忽略 |
| `git diff --check` | 通过 |

构建本身只有两类非阻断警告：Vite 同时收到 esbuild/oxc 选项，以及有一个超过
1000 kB 的公开 bundle chunk。两者都不是本次写作台代码引入的构建阻断。

## 类型检查说明

`scripts/type-check.mjs` 只允许 `src/content.config.ts` 中 4 条已知的
`TS9013 isolatedDeclarations` 例外；这些声明由 Astro 在构建时派生 schema。
写作台、AFFiNE/Payload 适配层、数据工作台、LibreChat 桥接和 i18n 对象均通过类型检查。

`astro check` 结果为 0 errors、0 warnings，仅保留项目原有的
`document.execCommand` 弃用提示。

## 忽略规则

本次补齐了根目录 `.env.local` 和 `.env.*.local`。验证结果：

```text
.studio-ai/                 .gitignore
.studio-trash/              .gitignore
.env.local                  .gitignore
tools/librechat/.data/      .gitignore
tools/librechat/uploads/    .gitignore
tools/librechat/.env        tools/librechat/.gitignore
```

`tools/librechat/.env` 与 `librechat.yaml` 是本地运行配置，不包含在提交中；
真实模型 Key 只存在于被忽略的 `.env`。
