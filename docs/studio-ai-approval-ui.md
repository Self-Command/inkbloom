# ShiRone AI 审批界面

## 来源

- 上游：LibreChat `v0.8.9` / `4700c44`
- 许可证：MIT，随 `tools/librechat/LICENSE` 保留
- 原始组件：
  - `client/src/components/Chat/Messages/Content/ToolApproval.tsx`
  - `packages/chat/src/components/approval/Review.tsx`
  - `packages/chat/src/core/parts/approval.ts`

审批卡不是另画一套。完整保留 LibreChat 原生状态机、批量和单次审批、
允许/拒绝/编辑/回复、唯一提交、过期与错误状态、键盘提交和焦点管理。
ShiRone 只改变“给用户看什么”，没有替换审批协议。

## 用户界面

- pending 审批不再显示 MCP server ID、内部函数名或原始 JSON。
- `create_file` 显示“创建 + 路径”和新内容。
- `write_file` 显示“覆盖 + 路径”和完整替换内容。
- `apply_file_patch` 显示“修改 + 路径”和 `- old / + new` 预览。
- `rename_file`、`delete_file`、`restore_file` 显示明确动作、目标路径或恢复标识。
- 大内容默认折叠在“查看变更内容”中，限制预览长度并保留原生危险操作提示。
- 使用 ShiRone `surface`、`text`、`border`、字体和明暗主题 token；没有独立色板。

## 实现边界

- pending 审批卡：`ToolApproval.tsx` 在原生卡片内增加用户友好摘要。
- 组合器审批面板：`approval.ts` 生成结构化预览，`Review.tsx` 只负责标题和标签。
- pending 的 ShiRone 工作区工具不再先渲染通用 raw tool card。
- 已执行工具日志和最终回复隐私由独立的 AI 工具隐私门禁处理。

## 验证

```powershell
cd tools/librechat/packages/chat
npx jest src/core/parts/__tests__/approval.spec.ts --runInBand
npx jest src/components/approval/__tests__/Review.spec.tsx --runInBand

cd ..\client
npx jest src/components/Chat/Messages/Content/__tests__/ToolApproval.test.tsx --runInBand

cd C:\Users\BY9700\Desktop\SpaceDo\Shirone
pnpm exec playwright test tests/site/affine-approval-ui.spec.ts --reporter=list --trace=off
```

- preview 单元矩阵：`11/11 passed`
- 原生组合器审批面板：`6/6 passed`
- 原生审批卡状态机/键盘/焦点：`21/21 passed`
- 真实侧栏 pending 审批：`1/1 passed`
- 页面断言：不出现 `create_file_mcp_shirone-workspace`、`"path"`、`"content"`；
  显示“创建 docs/approval-ui-review.md”、内容预览和“建议的内容”。
- 390×844 深色真实截图无横向溢出，审批动作仍可完成。
