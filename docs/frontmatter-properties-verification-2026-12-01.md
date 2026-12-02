# Frontmatter 属性面板独立验收

日期：2026-12-01
范围：`/studio/write/` 实时预览、阅读模式、属性源码切换与敏感字段边界

## 结论

**PASS（属性渲染与安全边界）**
**PARTIAL（Obsidian 级内联字段编辑）**

当前顶部 `--- ... ---` 不再作为 YAML 源码展示。实时预览和阅读模式都使用同一
`FrontmatterProperties` 组件渲染字段；敏感字段、嵌套敏感值、损坏 YAML、相对封面
路径和移动端均已做真实浏览器验证。

与 Obsidian 仍有明确差异：属性面板本身是只读展示，点击“编辑属性”会打开现有
结构化检查器，而不是在属性行内直接编辑。该差异不影响用户要求的“实时/阅读模式
都渲染属性”，但不能称为完整的 Obsidian 属性编辑器。

## 来源

- 字段模型与 Object Form 交互来源：SilverBullet `90f93c4ae74d47176beae0d3e9d6efa01326816f`（MIT）。
- Inkbloom 侧为兼容适配组件，复用现有 `StudioDocument`、公开 frontmatter 逻辑和
  结构化属性检查器；没有启动第二套 YAML 编辑器或第二套 Markdown 渲染器。

## 已验证

| 项目 | 结果 |
| --- | --- |
| 实时预览替换 YAML | PASS |
| 阅读模式正文顶部属性面板 | PASS |
| 文本、数字、布尔、日期、标签、链接、对象、未知字段 | PASS |
| 标签 chips、日期本地化、布尔是/否 | PASS |
| 绝对图片与 `./cover.jpg` 相对图片缩略图 | PASS；失败时 file chip |
| 查看/收起属性源码 | PASS；默认不展开 |
| 编辑属性入口 | PASS；打开现有属性检查器 |
| 顶层 passwordHash/token 脱敏 | PASS |
| 嵌套对象 token 脱敏 | PASS |
| 源码模式敏感值脱敏 | PASS |
| 损坏 YAML | PASS；显示“属性格式有误”，提示切到源代码模式修复，不吞掉区块 |
| 390px 移动端 | PASS；无水平溢出 |
| 明暗主题继承 | PASS；使用 Inkbloom token/字体 |

## 实测命令

```powershell
pnpm.cmd exec playwright test `
  tests/site/affine-editor.spec.ts `
  tests/site/affine-frontmatter-properties.spec.ts `
  -g "frontmatter" `
  --reporter=line

node --experimental-strip-types --test `
  tests/studio-frontmatter-properties.test.mjs `
  tests/studio-live-preview.test.mjs
```

结果：

- Playwright frontmatter 专项：`6/6 PASS`
- Frontmatter + live-preview 单测：`13/13 PASS`
- 复验代理完整编辑器与语法侧栏回归：`38/38 PASS`
- `pnpm check`：`0 errors / 0 warnings / 2 hints`
- `pnpm build`：成功，47 个页面

## 证据

- 明色实时预览：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-live-fixed-light.png`
- 暗色实时预览：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-live-fixed-dark.png`
- 阅读模式：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-reading-fixed-light.png`
- 相对封面缩略图：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-verify-cover.png`
- 移动端：`C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-verify-mobile.png`

## 未声称完成

- 属性行内直接编辑、字段类型选择器、属性重命名/删除和拖拽排序没有完整复制
  Obsidian 交互；“编辑属性”会进入现有结构化检查器。
- 如果产品要求属性面板本身就是完整 Obsidian 级编辑器，应在后续单独移植该
  编辑交互；本次验收不能把它标为已完成。
