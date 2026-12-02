# Inkbloom Studio 上线验收（2026-11-30）

## 结论

**当前不建议宣布上线完成。**

页面结构、主题、响应式、键盘基础交互、Axe 检查和公开站点生产边界基本通过；
但当前运行中的 Astro dev 进程早于两组新中间件源码，导致：

- `/studio/ai/` 真实预检请求 `GET /__studio/ai-status/` 返回 404，AI 被状态卡挡住；
- 媒体卡读取新上传目录时 `GET /__studio/media/assets?kind=image` 返回 405。

这两项在源码中已有注册，属于**运行态未重载 / 发布门禁未闭环**，不是“代码未写”。
在重启并做无 mock 的真实 e2e 前，AI 与新媒体库不能视为上线通过。

## 环境快照

- 日期：2026-11-30
- Astro：`http://127.0.0.1:4321`，PID `14268`，启动时间 `20:39:42`
- LibreChat：`http://127.0.0.1:3080`，PID `25952`
- MongoDB：`127.0.0.1:27017`，PID `22500`
- 新中间件源码写入时间：
  - `src/integration/studio-ai-status.ts`：`21:01:17`
  - `src/integration/index.ts`：`21:01:17`
  - `src/integration/studio-media-assets.ts`：`21:04:08`
- 结论：4321 进程未能提供 21:01/21:04 新增的中间件路由。

## 浏览器矩阵

覆盖 7 个 Studio 页面 × 2 视口 × 明暗主题，共 28 组：

- `/studio/`
- `/studio/data/`
- `/studio/write/?doc=guide`
- `/studio/ai/`
- `/studio/files/`
- `/studio/history/`
- `/studio/settings/`

视口：

- 桌面 `1440×900`
- 手机 `390×844`

截图：

`artifacts/release-acceptance-2026-11-30/`

真实 Chrome 采样结果：

- 28/28 页面主文档返回 HTTP 200；
- 除 AI 状态预检 404 外，内容、写作、数据、文件、历史、设置页面无 console error、pageerror、4xx/5xx；
- 所有视口 `scrollWidth <= innerWidth + 1`，无页面级横向溢出；
- 明暗主题跟随 Inkbloom token，字体继承正常；
- 内容、数据、文件、历史、设置的关键入口可点击并加载真实数据。

## 通过项

### 页面与真实内容

- 内容中心：32 条文档、文章/动态/系列/页面筛选、草稿/发布状态、真实更新时间与搜索。
- 结构化数据：7 个模块；点击“项目”后切到 `src/data/projects.ts`，表单和记录真实加载。
- 文件：1174 个已跟踪文件，目录树可展开；点击 `src` 后显示 18 个直接条目。
- 历史：40 条近期提交，提交详情、逐文件 diff 和“恢复此版本”入口存在。
- 设置：19 个主分区可见；点击“站点信息”加载 `config/site.yaml` 与受支持字段表单。

### 编辑器插入语义

真实 Chromium 点测：

- H1：插入结果仅为 `# `；
- 空选区粗体：插入结果仅为 `****`，光标居中；
- 链接：插入结果仅为 `[]()`；
- 表格：单元格为空，无 `A/B/1/2` 假值；
- 代码块：插入空 fenced code，无伪代码正文。

### 媒体参数卡

- 工具栏“图片/视频/音频”三个入口使用同一图标族的同尺寸 SVG；
- 文案已从“从媒体库插入图片”改为“图片”；
- 图片参数卡可填写源、alt、图注、宽度；
- 实际插入：

```markdown
![测试图片 w-50%](/images/albums/AcgExample/01.webp "参数卡验收")
```

- 视频/音频入口正确打开对应 tab；
- 390px 下媒体卡在视口内，无横向溢出；
- Escape 可关闭媒体卡。

### 可访问性

使用 `@axe-core/playwright` 对内容、写作、文件、历史、设置执行
`wcag2a + wcag2aa`，浅色/深色共 10 组：

```text
10 / 10：0 violations
```

### 静态与自动化

- `pnpm type-check`：通过；仅保留项目文档化的 4 条 `content.config.ts` TS9013。
- `pnpm check`：0 errors / 0 warnings / 2 既有 hints（`keyCode`、`execCommand`）。
- `tests/site/affine-librechat.spec.ts`：7 passed（注意：状态端点在测试中被 `page.route` mock）。
- `tests/studio-media.test.mjs`：9 passed。
- 公开页面回归：首页、Mermaid、Markdown、Audio Reader、相册、Guide 均 HTTP 200。
- `dist` 当前 596 文件；无 `dist/studio`、无 `sk-*` Key、无 `.studio-ai/chatui.json`/私有语法上下文引用。

## 上线阻断

### P0-1：AI 页真实预检 404

证据：

```text
GET /studio/ai/ -> 200
GET /__studio/ai-status/ -> 404
页面显示：AI 状态检测失败
```

源码状态：

- `src/integration/index.ts` 已调用 `registerStudioAiStatus(server)`；
- `src/integration/studio-ai-status.ts` 已注册 `/__studio/ai-status/`；
- 当前 4321 进程启动早于源码写入，故运行态没有该中间件。

测试缺口：

- `affine-librechat.spec.ts` 的 `beforeEach` 对 `/__studio/ai-status/` 做了 mock，
  因此“7 passed”不能证明真实中间件已加载。

上线前必须：

1. 重启 Astro dev；
2. 无 mock 请求 `/__studio/ai-status/` 并断言 200；
3. 真实加载 iframe、真实 DeepSeek 流和写作侧栏；
4. 将无 mock 的真实路径加入 e2e，不再由全局 mock 掩盖。

### P0-2：媒体列表路由运行态 405

证据：

```text
GET /__studio/media/assets?kind=image -> 405
```

与 P0-1 同一原因：当前 dev 进程早于 `studio-media-assets.ts`，虽然源码已注册。

上线前必须重启并复测：

- `GET /__studio/media/assets?kind=image|video|audio` -> 200；
- 空列表返回 `{assets:[]}`；
- 上传后立刻出现在对应 kind 列表中。

### P1-1：上传图片自动把文件名写入图注

`tests/site/affine-media-insert.spec.ts` 当前 2 passed / 1 failed：

```text
Expected: ![upload](/assets/uploads/image/upload-1.png)
Received: ![upload](/assets/uploads/image/upload-1.png "upload")
```

原因：文件上传成功后 UI 自动把文件名写入 `title`，最终把 `"upload"` 写入正文。

建议：上传只把文件名用于 UI 显示/alt 推断，不自动写图注；用户明确填写 title 时才写
`"..."`。或产品明确接受自动图注并同步修改验收规格，但不应留成测试与实现冲突。

### P1-2：媒体浮层焦点管理不完整

实测：

- 打开媒体卡后 `document.activeElement` 是 `BODY`；
- Escape 关闭后焦点回到 `BODY`，没有返回触发按钮；
- 浮层是 `role="dialog"`，但没有初始焦点、焦点约束和关闭后恢复策略。

建议按 Docmost 的浮动工具条模式：打开后聚焦首个字段或关闭按钮，Escape 后恢复触发按钮；
如作为非模态浮层，应设置合理 `aria-controls`/描述，避免屏幕阅读器误判为模态。

### P1-3：未跟踪演示草稿进入工作区

当前 `src/content/posts/demo.md` 未被 Git 跟踪：

```yaml
title: demo
published: 2026-11-30T12:51:33.242Z
draft: true
```

上线前确认是否为测试/验收残留；如无产品用途，应从工作区清理，避免被误发布或污染内容索引。

## P2 风险

- 当前 `dist` 构建早于本轮媒体/AI 源码；必须在最终收口后重新 `pnpm build` 并再次扫描。
- 结构化数据/设置页包含英文内容标题（如 Mizuki、About Inkbloom），属于用户数据，不是 UI 英文回退，不按缺陷处理。
- 媒体卡目前无明显上传中可取消操作；大视频上传时应补充取消/重试和失败清单。
- 当前 dev 工具栏在移动端底部可见；这是开发态 UI，不应进入生产。

## 上线门禁建议

1. 重启 Astro dev，确认 `/__studio/ai-status/` 与 `/__studio/media/assets` 真实 200。
2. 修复上传自动 title 与测试规格冲突。
3. 跑完整编辑器、媒体、LibreChat、设置、数据、生命周期回归。
4. 重新生产构建；确认 `dist/studio` 为 0、密钥/私有配置为 0。
5. 用真实浏览器复核 `/studio/ai/` iframe、真实模型流与媒体上传闭环。
6. 确认 `demo.md` 等未跟踪验收残留处理完毕。

## 最终复核（2026-12-01）

本节只更新最终状态，不修改上面的历史证据。

### 单一服务器与免登录

- 用户唯一访问入口：`http://127.0.0.1:4321/studio/`。
- AI 页面统一走同源 `http://127.0.0.1:4321/studio/ai-app/`；页面、静态资源、
  API 和 SSE 均由 Inkbloom 网关代理，浏览器不再直连 `:3080`。
- `pnpm dev` 同时启动 Inkbloom、LibreChat 和 MongoDB；LibreChat 只作为内部服务。
- 全新 BrowserContext 打开 `/studio/ai/` 和写作页侧栏，均直接出现中文消息输入，
  `form#login-form` 数量为 0。
- 预置过期 `refreshToken` 后仍可自动恢复，不停留在登录页。

### 浏览器回归

```text
tests/site/affine-librechat.spec.ts                          9 passed
tests/site/affine-editor.spec.ts
tests/site/affine-slash-layout.spec.ts
tests/site/affine-media-insert.spec.ts
tests/site/affine-syntax-insertion.spec.ts
tests/site/affine-navigation-labels.spec.ts                 49 passed
合计                                                        58 passed
```

移动端 390×844 实测：

- 欢迎标题高度 `34px`，不再被 `28px` 行高裁切；
- `scrollWidth === innerWidth`，无横向溢出；
- 输入框底部 `844px`，仍在可视区内；
- `lang=zh-Hans`、`data-inkbloom-embedded=true`，登录表单为 0。

### 静态门禁

- `pnpm type-check`：通过；仅保留项目文档化的 4 条 `content.config.ts` TS9013。
- `pnpm check`：0 errors / 0 warnings / 2 既有 hints。
- Astro 生产构建：47 pages；随后完成 studio prune、Pagefind 和字体预算检查。
- `dist`：596 files，`dist/studio` 不存在。
- 私有配置扫描：`INKBLOOM SYNTAX AUTHORITY`、`.studio-ai`、`chatui.json` 命中 0。
- 密钥格式扫描命中 1 处，位于加密演示文章的密文字符串内部，是随机 ciphertext
  偶然包含 `sk-` 片段，不是供应商凭据；仓库真实 API Key 未进入 `dist`。
