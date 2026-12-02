# Inkbloom 写作台最终集成 QA

验证日期：2026-11-30。

## 结论

本轮集成验收通过。文件/历史页采用 Payload CMS 结构；写作台已支持文章、动态、系列、页面四类内容，`/studio/data/` 已接入 7 个真实结构化数据模块，设置页已接入 12 个结构化配置域，媒体库具备受限上传、相册元数据/封面和可恢复删除。编辑器工具栏、选区 AI、183 条语法、LibreChat 工作区、Git 发布和生产裁剪共同通过静态检查、专项 Node 测试、Playwright 与生产构建。

## 自动化结果

| 检查 | 结果 |
| --- | --- |
| `astro check` | 0 errors / 0 warnings / 1 既有 hint |
| Node：Workspace + 编辑器 AI + stdio MCP | 10 passed |
| Playwright：LibreChat + 安全专项 | 9 passed |
| `type-check` | 通过；仅保留项目文档声明的 4 条 `content.config.ts` TS9013 |
| `pnpm build` | 通过；47 页、595 个 dist 文件，移除 2 个开发态 Studio 资源 |
| `check:manifest` | 通过 |
| `check:package-manifest` | 通过 |
| `design:lint` | 0 errors / 0 warnings / 1 info |
| Biome（本轮 Studio 相关文件） | 通过 |
| `git diff --check` | 通过 |

Playwright 覆盖：

- Payload 文件页：目录树、搜索、类型筛选、列表/网格、文件检查器、源码、Raw/复制/下载、Inkbloom 原生 Markdown 预览、回到写作台。
- Payload 历史页：真实 Git 近期提交、作者/关键词筛选、提交详情、父提交比较、逐文件统一 diff、补丁下载。
- 浅色/深色、1440px、1024px、390px、无横向溢出、Axe `wcag2a` + `wcag2aa` 零违规。
- CodeMirror 全宽编辑器、原生预览、编辑器 AI 无工具边界、斜杠命令 183 条、中文检索、侧栏连续插入和全屏语法库。
- 文章 frontmatter 完整往返、未知字段保留、密码从预览载荷移除、非法系列顺序和链接被阻止。
- 动态、系列、页面专用属性面板；非文章内容不注入文章 H1。
- 结构化数据工作台：7 个真实模块、schema 表单、嵌套数组、增删/排序/搜索、hash 冲突和移动端。
- 设置 CMS：站点、资料、导航、侧栏、公告、评论、音乐、文章、列表、版权、Permalink、页脚 12 个域；固定路径、最小补丁、hash 冲突和 YAML 注释保留。
- 媒体：安全上传、相册新建/元数据/封面、可恢复的图片与相册删除/恢复。
- 内容生命周期：四类内容新建、内容/文件重命名与完整路径移动、可恢复删除/恢复、历史单文件还原、未跟踪文件可见。
- 编辑器：20 项 Markdown 工具栏操作、选中文字 AI 浮层、润色/改写/语法/语气/自定义指令、流式停止/重试、diff 与旧选区保护。
- 完整 LibreChat：真实 DeepSeek 流、9 个 Workspace MCP 工具的真实文件闭环、中文界面、嵌入主题、深色与移动端。
- Git 发布：状态读取、当前文件保存、选择性提交、显式 upstream 和无 force push 的临时 bare remote 测试。

## 预览桥接注意事项

原生预览中间件会从服务端请求 `http://127.0.0.1:<port>/studio/preview/`。本次验收使用 `astro dev --port 4321 --host 127.0.0.1`，Playwright 复用同一服务。不要把 `4321/3080/27017` 暴露到公网。

复现命令：

```powershell
pnpm.cmd exec playwright test tests/site/affine-cms.spec.ts
pnpm.cmd exec playwright test tests/site/affine-data.spec.ts tests/site/affine-editor.spec.ts tests/site/affine-syntax.spec.ts
node --test tests/studio-*.test.mjs
```

## 已知边界

- Git 状态/文件/历史读取仍为只读；提交和推送只在用户打开发布面板、填写提交信息并明确点击后执行。本仓库没有替用户向真实 `origin` 执行推送，也没有伪造成功状态。
- 结构化数据写回只覆盖 7 个固定 `src/data/*.ts` 模块；相册二进制、番剧外部同步和评论第三方后台仍不在写作台内。
- LibreChat 的真实 DeepSeek 流、工具调用和当前文稿问答已验收；本地 Key 只存在 git-ignored `.env`。
- `zh_TW` 语法术语目前复用简体映射；界面没有英文回退，但繁中专用措辞仍需后续补齐。
