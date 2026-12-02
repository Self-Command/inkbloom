# Inkbloom 站点设置与配置写回

`/studio/settings/` 同时管理浏览器外观偏好和内容仓中的真实配置。当前共有 **19 个主分区**，映射到 **30 个固定配置域**；设置以结构化中文表单为主，不再要求作者直接编辑 YAML。

## 可编辑配置

### 基础运营

| 分区 | 内容仓文件 | 覆盖范围 |
| --- | --- | --- |
| 站点信息 | `config/site.yaml` | 站点地址、标题、副标题、语言、时区、顶栏对齐、动态主题色、访客显示开关、背景、纹理、首页横幅文字、轮播、目录、进度条和 favicon 列表 |
| 个人资料 | `config/profile.yaml` | 头像、名称、简介和社交链接列表 |
| 顶部导航 | `config/nav-bar.yaml` | 导航项、子菜单、图标、链接、外链与新窗口行为 |
| 侧边栏 | `config/sidebar.yaml` | 单/双栏、左右位置，以及组件顺序、显示页面、停靠方式、副栏和折叠阈值 |
| 公告 | `config/announcement.yaml` | 标题、正文、图标、类型、关闭策略与行动链接 |
| 评论 | `config/comment.yaml` | Twikoo、Giscus、Waline 的启用状态和主要连接字段 |
| 音乐 | `config/music.yaml` | 本地 / Meting / 自定义 / 混合模式、歌单、音量、播放模式和自定义曲目 |
| 文章详情 | `config/article.yaml` | 最后更新提示、相关/随机文章和分享海报选项 |
| 文章列表 | `config/post-list.yaml` | 每页文章数、列表/网格、封面方向与网格卡片宽度 |
| 全站版权 | `config/license.yaml` | 版权开关、许可证名称与 HTTP(S) 链接 |
| 固定链接 | `config/permalink.yaml` | URL 模板、占位符白名单、安全片段和实时预览 |
| 自定义页脚 | `config/footer.yaml` | 控制页脚 HTML 注入；HTML 来自 `content/footer.html`，此处只读预览 |

### 页面模块（11 个域）

| 配置域 | 内容仓文件 | 覆盖范围 |
| --- | --- | --- |
| 关于 | `config/about.yaml` | 启用状态、标题、说明 |
| 友链 | `config/friends.yaml` | 启用状态、标题、说明、每页数量 |
| 动态 | `config/moments.yaml` | 启用状态、标题、说明 |
| 相册 | `config/albums.yaml` | 启用状态、标题、说明 |
| 罗盘 | `config/compass.yaml` | 启用状态、标题、说明 |
| 系列 | `config/series.yaml` | 启用状态、标题、说明、文章内系列卡位置 |
| 技能 | `config/skills.yaml` | 页面信息、筛选分类、隐藏名称/键 |
| 项目 | `config/projects.yaml` | 页面信息、筛选分类、隐藏键 |
| 时间线 | `config/timeline.yaml` | 页面信息、分类、升/降序、隐藏标题/键 |
| 设备 | `config/devices.yaml` | 页面信息、分类、隐藏 ID/键 |
| 游戏 | `config/games.yaml` | 页面信息、分类、隐藏 ID/键 |

分类数组支持新增、删除、上下移动和稳定行 key；条目内容本身仍在 `/studio/data/` 管理，避免出现第二份可编辑真相。

### 交互与外观（5 个域）

| 配置域 | 内容仓文件 | 覆盖范围 |
| --- | --- | --- |
| 悬浮操作按钮 | `config/fab.yaml` | 启用、按钮顺序、动作类型、设备与页面范围 |
| 图片辉光 | `config/image-bloom.yaml` | 色调占位、模糊、过渡和性能选项 |
| 右键菜单 | `config/context-menu.yaml` | 复制选区、返回顶部、分享页面及动作编排 |
| 代码主题 | `config/expressive-code.yaml` | 明暗代码主题与关联显示选项 |
| 字体 | `config/font.yaml` | 字体族、角色映射、字重/变体、资源预算与子集化选项 |

### AI、分析与发布

| 分区 | 内容仓文件 | 覆盖范围 |
| --- | --- | --- |
| LLMs 索引 | `config/llms.yaml` | `llms.txt` 开关、全量正文、摘要、排除标签/分类、核心页面和嵌套自定义章节 |
| 访问统计 | `config/umami.yaml` | 启用、分享页地址、站点 ID、采集脚本；表单明确提示访客数据传输与隐私风险 |
| 发布 | Git 状态 | 本地工作区变更、选择性提交、显式推送，不伪造远端成功 |
| 内容模型 | 模块目录 | 27 个真实写作台模块及其读写能力和来源文件 |

未在表单中展开的复杂字段会继续保留。写作台只提交本次实际修改的键，并保留 YAML 中已有的未知字段和未修改部分。

## 写回链路

1. 页面打开时从 `/__studio/config/` 读取固定配置域的文件状态和 SHA-256。
2. 表单纯改浏览器内草稿；未保存离开会提示。
3. 保存时前端递归比较草稿与最近一次已保存值，只发送最小差异补丁。
4. 服务端重新校验域、字段、类型、枚举、URL/路径、长度、数值范围和危险键。
5. 服务端读取当前 YAML，对比客户端提交的 hash；不一致返回 `409`，不覆盖外部修改。
6. 使用 YAML 文档 API 嵌套修改字段，保留注释和其它数据，再原子替换目标文件。
7. 调用现有 `scripts/content/sync.mjs --no-prune --quiet` 重新生成 `src/user/user-config.ts`；同步失败会回滚 YAML。
8. 只有同步成功才返回“已保存并同步”。

接口只接受 loopback Host、同源 JSON 和固定文件映射，不能提交任意路径或自由 TypeScript。

## 前端行为

- 19 个主分区、11 个页面子域和 5 个交互子域均使用 Inkbloom 语义色、字体、圆角和现有 AFFiNE 设置布局。
- 导航、社交链接和侧栏组件支持新增、删除、上移和下移；编辑器行使用独立稳定 key，避免输入时失焦。
- 页面配置的分类、隐藏条目和 FAB 动作同样支持数组增删与排序。
- 缺失的配置文件显示“使用主题默认值 / 保存时创建”，不会伪造为已有文件。
- 冲突时保留本地草稿，显示重新载入入口。
- 固定链接禁止首尾斜杠、`..`、`//` 和未知占位符，并要求包含文章标识占位符；表单实时展示生成示例。
- 页脚 HTML 不在浏览器中自由编辑，只提供只读预览；作者仍需在内容仓审查后修改。
- 同一套媒体 URL 输入也用于 `/studio/data/` 的媒体字段和写作属性中的文章封面/动态图片；普通 URL 字段不会误显示上传按钮。
- 设置根节点在 React 水合完成后输出 `data-settings-ready="true"`；自动化测试必须等待该标记，避免在事件处理器挂载前点击。
- 390px 下设置导航横向滚动，表单单列，正文无横向溢出。

## 验证

```powershell
node --test tests/studio-site-config.test.mjs tests/studio-modules.test.mjs
pnpm.cmd exec playwright test tests/site/affine-settings.spec.ts
pnpm.cmd exec tsc --noEmit
pnpm.cmd check
```

Node 测试覆盖 30 个固定域、最小补丁、注释/未知字段保留、缺失文件创建、hash 冲突、未知域、未知字段、Permalink 拒绝、页面/交互/LLM/分析域写回、原型污染和同步失败回滚。Playwright 覆盖全部主分区、页面与交互子域、最小补丁请求、深色主题和 390px 布局。

## 边界

- 表单提供主要运营字段，不把整个配置文件暴露成任意代码编辑器；高级 YAML 仍可在“发布”分区查看和下载。
- 番剧同步、评论第三方后台、相册二进制和 `i18n` 全量覆盖仍不属于设置表单。
- 设置保存不会自动提交或推送 Git；提交与推送仍由写作发布面板显式执行。

## 上游扩展与媒体入口

- 当前版本不认识的 YAML 字段会保留在文件中，并在设置页末尾以「上游新增字段」出现；标量可直接编辑，对象/数组使用严格 JSON。
- 已知字段仍做类型、枚举、范围和 URL 校验；未知字段只做安全结构与危险键校验，不再用版本白名单将其拒绝。
- 站点分享图、桌面/移动横幅、头像、音乐封面和自定义音源使用统一 URL + 快捷上传 + 预览控件。
- 完整架构、媒体类型矩阵和上游扩展步骤见
  [`studio-structured-config-platform-2026-12-01.md`](./studio-structured-config-platform-2026-12-01.md)。
