# Inkbloom Studio UI/UX 设计规格独立审查（复审 v2，历史）

复审日期：2026-11-30
复审对象：`docs/studio-ui-ux-design-spec-2026-11-30.md`（规格 v2，1421 行）
输入基线：`docs/studio-ui-ux-audit-2026-11-30.md`、当前工作区源码与测试、v1 审查报告
审查方式：只读静态审查；未启动服务、未修改业务代码、未运行会写入工作区的构建或测试

## 结论

**CHANGES_REQUESTED**

剩余阻断项：**3**

v2 已实质闭合 v1 的八项问题中的五项，并部分闭合另外三项。UX-001 至 UX-028 仍全部有设计落点，架构方向正确：保留 CodeMirror、AFFiNE/Payload/Chat UI 骨架、Inkbloom token 与原生 Markdown 渲染。

当前不建议直接开始大规模修复。以下三个缺口会造成真实回归：

1. 斜杠菜单的最小高度公式与 170px 门槛不一致，边界判断仍可能错位。
2. 工作区 AI 的“审批”只有 UI 契约，没有执行前暂停协议；当前服务端会立即执行工具，审批可能变成事后告知。
3. 媒体“保存全部”未规定 album/cover/photo 三步的 expectedHash 链和失败停止规则，照当前接口直写会发生 hash 冲突。

---

## 已闭合项

| v1 阻断项 | v2 状态 | 说明 |
| --- | --- | --- |
| B-01 斜杠菜单最终降级 | 部分闭合 | 已有安全阶梯、170px 门槛、滚动失败关闭和组合矩形测试；高度计算公式仍矛盾 |
| B-02 AI context revision | 已闭合 | 有 contextId/revision/documentHash、applied/failed 回执、旧回执丢弃和真实 provider 验收 |
| B-03 工作区 AI 写操作安全 | 部分闭合 | 有路径、diff、hash、回收站、禁止目录和审计卡；缺执行前暂停/批准协议 |
| B-04 设置 canonical 映射 | 已闭合 | 19 个顶层、11 个 pages 子域、5 个 interactions 子域，保留 appearance/publishing/modules |
| B-05 命令面板数据源 | 已闭合 | `/__studio/search` 懒索引、权限过滤、分组、降级和写作/设置页验收明确 |
| B-06 全屏 AI 宿主 | 已闭合 | 宿主栏、returnTo 白名单、连接状态、失败重试和返回路径完整 |
| B-07 媒体 dirty scope | 部分闭合 | 四类 dirty、三视图、上传关闭与封面保护已覆盖；保存全部缺 hash 链 |
| B-08 主题可读性 | 已闭合 | WCAG 4.5:1/3:1、明暗、200%、iframe token 映射和 computed style 验收明确 |

---

## 阻断问题

### B-01 [P0] 斜杠菜单最小高度公式与门槛不一致

**规格位置**

- `§2 INV-01`
- `§4.1` 尺寸定义与定位阶梯
- `§5.1` 移动定位与硬性验收

**问题**

规格这样定义：

```text
chromeHeight = header 40 + footer 30 = 70
absoluteMinHeight = chromeHeight + 2 × listRowHeight + 8
listRowHeight = 桌面 48 / 移动 44
```

计算结果为：

- 桌面：`70 + 96 + 8 = 174px`
- 移动：`70 + 88 + 8 = 166px`

但规格紧接着写“移动端为 170px”，并在 `§5.1`、测试和实现阶梯中反复使用 **170px** 作为门槛。这个 4–8px 的差异会直接改变“显示 compact 菜单”还是“滚动/关闭”的分支，属于安全路径中的确定性问题，不是排版细节。

此外，桌面端只给出了公式，没有在移动门槛之外明确桌面 compact 下限；实现代理可能分别使用 136、166、170、174 四种值。

**必须修正**

选定唯一常量并全篇一致，二选一：

1. 保留实测布局，明确 `absoluteMinHeight = 174px` 桌面、`166px` 移动；或
2. 将布局改为真正的 `170px` 移动 / 176px 桌面，并把公式写成可计算的固定常量，不再依赖行高推导。

同时：

- `§4.1`、`§5.1`、测试用例、任何 `>= 170` 文案全部使用同一个值；
- 断言“可用高度 == minHeight”“minHeight - 1px”“minHeight + 1px”三个边界；
- 在 390×520、软键盘后、上下都不足时确认只出现“compact 菜单”或“关闭菜单”，不会出现负高/覆盖。

### B-03 [P0] 工作区 AI 审批缺少执行前暂停协议

**规格位置**

- `§8.4` 工作区 AI 文件工具安全

**证据**

- 规格要求 create / patch / overwrite / rename / delete 默认“显式审批”。
- 但只定义了 `ToolCallReview` 数据结构和工具卡视觉，没有定义宿主、Chat UI、`runAiSession` 与 workspace executor 之间的请求/批准/拒绝时序。
- 当前 `src/integration/studio-ai.ts` 在收到 tool call 后直接 `await workspace.execute(...)`，再发出 `tool-result`。如果按此实现 UI，工具卡只能在写入发生后出现，“允许一次”就成了事后确认，无法满足企业级安全。

**影响**

- 模型可以未经用户同意创建、覆盖、重命名或删除文件；
- `expectedHash` 只能保护并发，不能保护“未经批准”；
- “拒绝”无法阻止已经发生的副作用；
- 测试若只检查工具卡文本，会漏掉最核心的“未批准前磁盘无变化”。

**必须补齐**

定义可执行的暂停协议，例如：

```ts
type ToolApprovalRequired = {
  type: "tool-approval-required";
  requestId: string;
  callId: string;
  argsHash: string;
  action: ToolCallReview["action"];
  paths: string[];
  risk: ToolCallReview["risk"];
  expectedHashes?: Record<string, string>;
  diff?: string;
};

type ToolApprovalDecision = {
  type: "tool-approval-decision";
  requestId: string;
  callId: string;
  argsHash: string;
  decision: "allow-once" | "allow-session-path" | "deny";
};
```

规则：

- 服务端在调用 `workspace.execute` 之前必须暂停，不得先执行再等 UI；
- 批准必须绑定 `callId + argsHash`；参数变化使旧批准失效；
- 拒绝、超时、连接中断、页面关闭均视为未批准；
- `allow-session-path` 只适用于非删除动作，且路径必须在默认可写域；
- 高风险删除只能 `allow-once` 或拒绝；
- SSE/聊天重连后不得自动重放未批准的写操作；
- 读写审计记录区分 proposed / approved / denied / executed / reverted；
- 测试必须断言：在点击“允许一次”前 workspace 文件 mtime/content 不变；拒绝后仍不变；批准后只执行一次；重连不重复执行。

### B-07 [P1] 媒体“保存全部”没有定义 hash 链与失败停止点

**规格位置**

- `§5.3` 作用域与导航守卫

**证据**

- 规格要求“保存全部”串行调用相册信息 → 封面 → 照片信息/排序。
- 当前接口 `saveAlbum`、`applyAlbumCover`、`savePhotoMetadata` 都发送 `expectedHash: draft.hash`。
- `saveAlbum` 成功后，`applyAlbumPayload` 会返回新的 `album.hash`；若同一轮继续用旧 `draft.hash` 保存封面和照片，服务端会按预期冲突。
- 对新相册，必须先创建拿到新 hash，之后才能保存封面/照片；规格没有写出这一步的 hash 传递。

**必须修正**

定义唯一的保存编排：

1. 快照初始 hash；
2. 保存相册元数据；
3. 用返回的 `album.hash` 更新工作草稿；
4. 保存封面时使用最新 `album.hash`；
5. 用封面返回值中的最新 hash；
6. 保存照片信息和排序时使用最新 hash；
7. 任一步失败时停止后续步骤，已成功步骤保持 saved，失败/未执行步骤保持 dirty；
8. 重试只重试失败和未执行步骤，并始终使用最新 hash；
9. 若服务端无法原子串行，需提供明确“部分完成”摘要，不允许谎报全部保存；
10. 测试覆盖：仅相册字段变化、仅封面变化、仅照片排序变化、三者同时变化、创建相册后立即保存全部、第二步失败、重试。

---

## 非阻断建议

1. 给 AI context applied 回执定义明确超时（建议 4 秒）和重试策略，以免“正在同步”长期悬挂。
2. 将 `WorkspaceCapabilities` 同步到文件页禁用状态和 tooltip，避免 AI 与文件页对写权限有两套判断。
3. 历史分页补充 `cursor/offset/limit/hasMore` 契约，避免实现时再次固定 40 条。
4. 将设置搜索的“命中标签”与 canonical nav 模型共用一份数据，避免搜索到无法深链的别名。
5. 在视觉 QA 中增加 390×320 可用区的短高度截图，便于检查“关闭浮层”最终路径。
6. 工具审批卡在移动端默认折叠 diff，但路径和风险必须始终可见。

---

## UX-001..028 覆盖矩阵

| ID | 设计落点 | 复审备注 |
| --- | --- | --- |
| UX-001 | §2、§4.1、§5.1 | 仅剩 B-01 数值门槛 |
| UX-002 | §5.2 | 已闭合 |
| UX-003 | §5.3 | 仅剩 B-07 hash 链 |
| UX-004 | §7.1 | 覆盖 |
| UX-005 | §6、§8 | 仅剩 B-03 审批时序 |
| UX-006 | §7.4 | 覆盖，需与并行工具栏改动对账 |
| UX-007 | §6、§7.2 | 覆盖 |
| UX-008 | §4.4 | 覆盖 |
| UX-009 | §4.5 | 覆盖 |
| UX-010 | §6、§7.7 | 覆盖 |
| UX-011 | §7.9、§13 | 已闭合 |
| UX-012 | §5.2、§8.3 | 已闭合 |
| UX-013 | §7.8 | 覆盖 |
| UX-014 | §6 | 覆盖 |
| UX-015 | §6 | 覆盖 |
| UX-016 | §6 | 覆盖 |
| UX-017 | §7.1、§8.5 | 已闭合 |
| UX-018 | §7.5 | 覆盖 |
| UX-019 | §7.6 | 覆盖 |
| UX-020 | §7.8 | 覆盖 |
| UX-021 | §7.8 | 覆盖 |
| UX-022 | §7.11 | 覆盖 |
| UX-023 | §5.3 | 覆盖 |
| UX-024 | §9.4 | 覆盖 |
| UX-025 | §9.4 | 覆盖 |
| UX-026 | §9.2 | 覆盖 |
| UX-027 | §3.2、§7.3 | 覆盖 |
| UX-028 | §6 | 覆盖 |

## 通过条件

1. `absoluteMinHeight` 全篇只有一个确定值，并有 -1/equal/+1 边界测试；
2. AI 写工具在批准前绝不执行，拒绝/超时/重连均无副作用；
3. 媒体保存全部按最新 hash 串行，并能准确报告部分完成；
4. 以上三项修订后不需重新审阅所有页面，只需复审这三处与相关验收。
