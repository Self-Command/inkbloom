# Inkbloom CMS 非编辑器上线门禁

验证日期：2026-11-30。

## 结论

非编辑器服务层与首轮浏览器门禁基本通过：

- Node 服务层 **36 / 36 passed**。
- Playwright 首轮 **40 / 42 passed**。
- 两个失败均为旧测试契约，不是页面功能故障；已修复测试。
- `type-check` 通过，仅保留项目既有的 4 条
  `content.config.ts` TS9013。

最终“42/42 单进程重跑”被环境阻断：并行任务使当前 Astro `4321`
进程保留 TCP 监听，但 HTTP 请求持续 20 秒无响应。重跑中后续用例全部是
`ERR_CONNECTION_REFUSED` 或请求挂起，不是产品断言失败。按本任务约束未重启
`4321/3080/27017`；父线程需重启一次 Astro 后重跑第 6 节命令。

## 修复

### 1. 移动端媒体库入口

`tests/site/affine-media.spec.ts`

桌面专属的 `as-open-media-library` 在 390px 按设计隐藏，旧测试仍直接点击。
已改为从 `更多 -> 媒体库` 进入；聚焦单测通过。

### 2. 移动端发布面板等待 hydration

`tests/site/affine-publish.spec.ts`

390px 用例在 `domcontentloaded` 后立即点击发布按钮，可能早于 React 交互 ready。
已增加编辑器可见等待后再点击；聚焦单测通过。

### 3. 历史作者筛选异步竞态

`tests/site/affine-cms.spec.ts`

选择作者后第一行旧结果仍可能可见，立即读取作者列会与 React 重渲染竞争。
改为 `expect.poll` 等待所有可见作者匹配。未掩盖产品断言。

## Node 回归

命令：

```powershell
node --test tests/studio-content-ops.test.mjs tests/studio-data.test.mjs `
  tests/studio-media.test.mjs tests/studio-publish.test.mjs `
  tests/studio-site-config.test.mjs tests/studio-workspace.test.mjs `
  tests/studio-request.test.mjs
```

结果：**36 passed / 0 failed**。

覆盖：

- 四类内容创建、重命名、回收站删除/恢复；
- 单文件历史预览与恢复；
- 7 个结构化数据模块的 AST 最小写回、schema 校验与 hash 冲突；
- 媒体图片/视频/音频上传、MIME 魔法字节、UUID 路径、相册/封面/元数据/排序；
- Git 选择性提交、显式持久化远端测试、敏感文件与 stale HEAD 拒绝；
- 30 个配置域的最小补丁、YAML 注释保留、原子写与 sync 回滚；
- workspace 九工具、路径越界/内部目录/ Provider 密钥隔离；
- loopback Host/Origin 和 JSON 请求边界。

## Playwright 首轮结果

命令：

```powershell
pnpm.cmd exec playwright test `
  tests/site/affine-cms.spec.ts `
  tests/site/affine-data.spec.ts `
  tests/site/affine-media.spec.ts `
  tests/site/affine-content-models.spec.ts `
  tests/site/affine-lifecycle.spec.ts `
  tests/site/affine-publish.spec.ts `
  tests/site/affine-settings.spec.ts `
  tests/site/affine-security.spec.ts `
  --reporter=list --trace=off
```

首轮：**40 passed / 2 failed**。

两个失败：

1. 390px 媒体库仍点击桌面隐藏按钮；
2. 390px 发布面板未等待 hydration。

修复后分别聚焦复测：

- 390px 媒体库：**1 passed**
- 390px 发布面板：**1 passed**

## 已验证通过面

- Payload 文件树、筛选、列表/网格、检查器、原生 Markdown 预览；
- 历史提交与逐文件 diff、390px 层级、明暗主题、Axe WCAG AA；
- 文章/动态/系列/页面四类内容模型与专用 frontmatter；
- 动态图片、系列字段、页面字段保存且不注入文章 H1；
- 结构化数据 7 模块、嵌套数组、移动端、dark token；
- 内容/文件生命周期、回收站、历史单文件恢复；
- Git 发布面板只读状态、390px 布局；
- CSP、SVG sandbox、DNS rebinding、LibreChat frame-ancestors；
- 30 个配置域读取/编辑、hash 保护、同源写入；
- 媒体上传/恢复、相册 CRUD、封面、照片元数据与排序、批量上传。

## 环境阻断

故障快照：

```text
4321 PID 27588
Get-NetTCPConnection: LISTEN
GET /studio/: >20s timeout
Playwright 后续用例: ERR_CONNECTION_REFUSED / hung
```

发生时间：第二轮 42 项全量重跑第 16 项附近。此前后续套件在同一运行中
连续报连接拒绝，说明 dev server 已失活，不能把这些计入产品失败。

## 重启后的最终门禁

父线程重启 Astro 后必须重跑：

```powershell
pnpm.cmd exec playwright test `
  tests/site/affine-cms.spec.ts `
  tests/site/affine-data.spec.ts `
  tests/site/affine-media.spec.ts `
  tests/site/affine-content-models.spec.ts `
  tests/site/affine-lifecycle.spec.ts `
  tests/site/affine-publish.spec.ts `
  tests/site/affine-settings.spec.ts `
  tests/site/affine-security.spec.ts `
  --reporter=list --trace=off
```

验收门槛：

- 42 / 42 passed；
- 0 console/page errors；
- 无 `ERR_CONNECTION_REFUSED`；
- 然后执行生产构建和 `dist` 密钥/私有配置扫描。

## 剩余边界（非阻断）

- 当前没有“保存全部”三步 hash 链 UI；相册、封面、照片元数据仍是显式分步保存。
- 永久清除媒体、番剧外部同步、评论第三方后台审核仍按产品边界不进入本写作台。
- 上述均未被本轮测试声明为 PASS。
