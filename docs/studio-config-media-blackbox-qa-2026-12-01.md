# 结构化配置与媒体字段黑盒验收

日期：2026-12-01
角色：独立黑盒验收，不修改生产实现
测试入口：

- `node --test tests/studio-config-platform-blackbox.test.mjs`
- `pnpm exec playwright test tests/site/affine-config-media.spec.ts`

## 验收目标

1. 内容仓 YAML 的覆盖必须进入 `src/user/user-config.ts`，页面显示生成后的真实配置。
2. 修改已知字段必须生成最小补丁，保留注释、未修改值和未知字段。
3. 上游新增字段不得导致 422、同步失败或数据清空。
4. 媒体字段必须同时提供 URL 输入、快捷上传、预览和媒体库。
5. 媒体语义必须区分图片、视频、音频，不能把所有 URL 都当图片。
6. 原型污染、hash 冲突和同步失败不得破坏文件。
7. 390px 下不能横向溢出。

## 当前矩阵

| 场景 | 预期 | 当前状态 |
| --- | --- | --- |
| `load()` 返回真实 YAML values | 与文件内容一致 | 通过 |
| YAML 覆盖生成 user-config | 类型校验后进入页面配置 | 由 `content-config` 测试通过 |
| 已知嵌套字段修改 | 保留未知兄弟字段和注释 | 通过 |
| 未知顶级/嵌套字段保留 | 同步不拒绝、不丢数据 | 通过 |
| 数组条目未知字段 | 编辑已知数组字段后仍保留 | 通过 |
| `extractUnknownConfigFields` 原型安全 | `__proto__` 不改变返回对象原型 | 通过 |
| 媒体字段 descriptor | 图片/视频/音频分类正确 | 通过 |
| 站点媒体字段上传入口 | URL + 上传 + 预览 | 通过 |
| 音乐音频/封面能力 | audio/image accept 正确 | 通过 |
| 已知可选字段不得判为未知 | 服务端 schema 生成 unknown，ogImage 不重复 | 修正测试 mock 后通过 |
| 数据工作区媒体 URL 上传 | imgurl/cover/image 可上传 | 通过 |
| 390px 媒体配置 | 无横向溢出 | 通过 |

## 已通过证据

- 真实 YAML 标量与嵌套未知字段保留。
- YAML 覆盖进入生成配置；页面不依赖 `/__studio/config/` 二次回填完整对象。
- 站点 `ogImage`、桌面/手机横幅、头像已有统一媒体控件。
- 音乐曲目 `tracks[].source` 使用音频 accept，`tracks[].cover` 使用图片 accept。
- 数据工作区 `friends.imgurl` 已同时提供上传与媒体库按钮。
- 390px 设置页没有横向溢出。
- 媒体 descriptor 对 `avatar`、`heroPoster`、`backgroundVideo`、`backgroundAudio` 分类正确。
- 上传后 URL 回填，保存请求只包含变化字段，真实 unknown 字段不参与覆盖。
- 数组条目未知字段在已知数组整体替换后仍保留。
- unknown 提取使用安全对象，`__proto__` 不再造成原型污染。

当前自动门禁：

- Playwright 媒体与交互：`5/5 passed`
- Node 结构化配置：`6/6 passed`

实现代理的 `tests/site/affine-config-platform.spec.ts` 还包含中文 label 硬编码，
在英文界面会失败；黑盒复跑已将这些定位改为结构/双语 regex，不改变任何业务断言。

## 测试隔离注意事项

`tests/content/content-config.test.mjs` 会写入真实的 `src/user/user-config.ts`。
运行该测试时必须停止 4321 dev watcher，避免 Windows 下 Astro 持有文件导致
测试恢复阶段 `EPERM`。推荐发布门禁顺序：

1. 停止开发服务器。
2. 跑 Node 配置与内容契约。
3. 再启动服务器跑 Playwright。

如果测试与 4321 dev watcher 并发，Windows 可能让测试恢复
`src/user/user-config.ts` 失败。恢复方式：停止 dev 后执行
`pnpm content:sync --no-prune`，再确认生成文件不含测试值。
