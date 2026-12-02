# 通用结构化配置与媒体字段

日期：2026-12-01

## 目标

Inkbloom Studio 的结构化编辑必须满足四点：

1. 运营字段用中文表单编辑，不让作者直接改 TypeScript。
2. 上游新增 YAML 字段不能被当前 Studio 拒绝、清空或阻断同步。
3. 字段类型、媒体能力、上传入口集中声明，避免在巨型组件里复制逻辑。
4. 写回必须是最小补丁，保留注释、未知字段和未修改内容，并继续使用 hash 并发保护。

## 成熟项目调研

| 项目 | 采用的机制 | 本项目取舍 |
| --- | --- | --- |
| Directus | Collection/Field schema、系统字段、关系字段和权限都由元数据驱动 | 采用“字段 descriptor + 能力”思路；不引入关系数据库 |
| Strapi | Content-Type schema 描述字段和组件，后台表单由 schema 生成 | 采用字段类型与校验分层；继续以 Inkbloom TS 类型为已知字段真源 |
| Decap CMS | 每个 collection 用 `fields` 和 `widget` 声明编辑控件 | 采用媒体能力作为 widget 元数据，不让页面组件自行拼上传逻辑 |
| Sanity | Schema type 组合、可扩展对象与预览配置 | 采用未知字段保留和独立媒体预览；不引入云端 Studio |

参考：

- <https://docs.directus.io/reference/system/fields/>
- <https://docs.strapi.io/dev-docs/backend-customization/models>
- <https://decapcms.org/docs/widgets/>
- <https://www.sanity.io/docs/schema-types>

共同做法不是“所有配置永远只读代码”，而是：

- 已知字段有强类型和专用控件；
- 未知数据原样保留；
- 内容升级不依赖 CMS 先发版；
- 高风险源文件仍留在源码层，不伪造任意代码编辑。

## 当前实现

### 1. 字段安全与未知字段保留

- Studio 表单只提交实际变化的键，使用 `createSiteConfigPatch()` 生成最小补丁。
- 服务端通过 YAML Document API 写入，未知字段和注释不被重建。
- YAML patch 现在接受未来字段，但递归拒绝 `__proto__`、`constructor`、`prototype`、控制字符、非有限数字和过深嵌套。
- 当前 Studio 已知字段仍使用原来的类型、枚举和范围校验；未知字段作为兼容数据保留。
- 设置页加载时优先用 `.vscode/schemas/<file>.schema.json`（由 `pnpm schemas` 从 TS 类型生成）判断已知字段；缺少 schema 时才退回默认值形状比较。未来字段进入“上游新增字段”区域。
- 标量未来字段直接编辑；对象/数组使用严格 JSON 编辑。所有修改仍走同一最小补丁和 hash 保护链路。

### 2. 内容配置同步

`scripts/content/config-overlay.mjs` 生成的 `src/user/user-config.ts` 仍然强校验已知字段：

- 枚举仍会在 `tsc` 阶段报错；
- 已知字段的错误类型仍会报错；
- 已知数组元素的声明属性仍会报错；
- 上游新增的顶级、嵌套和数组元素字段会被允许并保留。

这解决了“内容仓先升级、Studio 后升级”时同步失败的问题。

### 3. 媒体字段统一入口

共享组件：

- `ConfigMediaField.tsx`：单值媒体 URL、预览、快捷上传、媒体库选择。
- `ConfigMediaListField.tsx`：多值媒体列表，每行一个 URL，可上传追加。
- `config-media-schema.ts`：媒体语义与 `accept` 能力。
- `config-media-upload.ts`：文件大小、MIME、data URL、上传响应和媒体库读取。

当前已接入：

| 位置 | 字段 | 媒体类型 |
| --- | --- | --- |
| 站点信息 | `ogImage` | 图片 |
| 站点信息 | `banner.src.desktop` / `mobile` | 图片列表 |
| 站点信息 | `favicon[]` | 图标列表，支持主题与尺寸 |
| 站点信息 | 明暗横幅的 `light` / `dark` 列表 | 图片列表 |
| 个人资料 | `avatar` | 图片 |
| 音乐自定义曲目 | `tracks[].cover` | 图片 |
| 音乐自定义曲目 | `tracks[].source` | 音频 |
| 数据工作区 · 友链 | `imgurl` | 图片 |
| 数据工作区 · 项目 | `cover` | 图片 |
| 数据工作区 · 设备 | `image` | 图片 |
| 数据工作区 · 游戏 | `cover` | 图片 |
| 数据工作区 · 罗盘子项 | `entries[].image` | 图片 |
| 写作属性 · 文章封面 | `image` | 图片 |
| 写作属性 · 动态图片 | `images[].src` | 图片 |

上传复用 `/__studio/media/assets/upload`：

- 图片 16 MB、视频 100 MB、音频 32 MB；
- 服务端 magic bytes / Sharp 解码校验；
- UUID 文件名，不覆盖已有文件；
- 浏览器侧只负责体验校验，不能替代服务端安全校验。

`announcement.icon`、社交链接 `url`、站点 URL、评论服务地址不是媒体字段，不添加上传按钮。

写作属性里的文章封面 `image`、动态图片 `images[].src`，以及数据工作区的友链头像、项目/游戏封面、设备/罗盘图片，也使用同一套 `MediaUrlField` 安全上传与媒体库入口。

数据工作区与写作属性调用同一 `MediaUrlField`。数据字段通过 schema 的
`type: "media"` 与 `mediaKind` 声明媒体语义；普通 `url` 字段保持普通链接输入。
写作封面和动态图片仍可打开原有完整媒体库，直接上传只复用安全媒体资产 API，
不会另建一套存储或校验。

## 结构化编辑边界

### 表单编辑

- `config/*.yaml`：当前 30 个固定配置域；
- 文章、动态、系列、页面 frontmatter：按内容类型独立表单；
- `src/data/*.ts`：友链、项目、技能、设备、游戏、时间线、罗盘；
- 相册：元数据、封面、照片顺序和媒体库；
- 未知未来字段：设置页的“上游新增字段”。

### 结构化但不自由编辑

- 页脚 HTML：只读预览，修改仍需源码审查；
- i18n 全量覆盖：差异/源码编辑更安全；
- 番剧外部同步：状态、命令、快照回滚，不做任意 API 表单；
- Twikoo/Giscus/Waline 审核后台：属于第三方服务；
- 任意 TypeScript、构建配置和脚本：不提供浏览器任意源码执行。

## 扩展流程

### 上游新增普通字段

1. 新 YAML 字段自动保留，并在“上游新增字段”中出现；
2. 若是标量，可直接编辑；
3. 若需要一等中文 UI，在对应 section 增加显式控件和校验；
4. 只提交变化字段，不重建整个 YAML。

### 上游新增媒体字段

1. 若字段名能表达媒体语义（`image`、`cover`、`avatar`、`banner`、`video`、`audio`），共享组件自动推断；
2. 语义不明确时，在 `config-media-schema.ts` 增加 descriptor；
3. 页面使用 `ConfigMediaField` / `ConfigMediaListField`，不在业务组件里重复实现上传；
4. 新类型必须先有服务端 magic bytes 和大小限制，才能开放上传。

### 上游新增配置域

1. `scripts/content/config-domains.mjs` 增加类型与 YAML 映射；
2. 运行 `pnpm schemas` 更新 `.vscode/schemas/`；
3. `site-config-model.ts` 增加域名、文件、标签与说明；
4. 若需要一等表单，增加 section 和最小补丁校验；
5. 即使用户先写 YAML，未知域也会被同步层报告为文件名/领域未知，不会静默写错文件。

## 验收

```powershell
node --test tests/studio-site-config.test.mjs tests/content/content-config.test.mjs
pnpm.cmd exec playwright test tests/site/affine-config-platform.spec.ts tests/site/affine-settings.spec.ts
pnpm.cmd type-check
```

覆盖：

- 未知顶级/嵌套字段接受并保留；
- 原型污染仍拒绝；
- 已知枚举/类型校验不回退；
- 数组未来字段不阻断同步；
- 媒体上传回填 URL、预览、媒体库选择；
- 上游字段编辑只发送变化键；
- 保存失败回滚和 hash 冲突保护保持。
