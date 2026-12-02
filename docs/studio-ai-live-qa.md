# Inkbloom AI 真实供应商验收

验收日期：2026-11-30

## 供应商

- OpenAI-compatible endpoint: `https://api.deepseek.com/v1`
- 自动发现模型：`deepseek-flash`
- LibreChat 模型能力：MCP 工具可用；Artifacts 不开启。
- Key 只写入 git-ignored 的 `tools/librechat/.env`；旧 Chat UI 已删除。
- 编辑器 AI 的浏览器验收使用 `sessionStorage` 临时连接，不写入草稿或仓库。

## LibreChat v0.8.9

以下项目通过真实模型请求：

- 普通流式回复：模型真实回复“连接成功”。
- Workspace MCP 读取：模型真实调用 `list_files` 并返回 `.agents` 等真实路径。
- 写作页侧栏：只依据当前文稿正确回答标题
  `Inkbloom Authoring & Usage Guide`、`category: Guides`，并生成中文摘要。
- 中文标题：真实生成“Inkbloom博客维护介绍”，不再出现英文或“生成中文标题请求”。
- 嵌入主题：正文使用 Inkbloom 字体与 M3 色板；深色模式在 iframe 内生效。
- 移动端：390×844 下欢迎标题换行、不横向溢出，输入框仍在视口内。
- MCP 九工具：使用真实 stdio MCP 客户端逐个执行并通过（`tests/studio-mcp-stdio.test.mjs`）：
  `list_files`、`read_file`、`search_files`、`create_file`、`write_file`、
  `apply_file_patch`、`rename_file`、`delete_file`、`restore_file`。
  测试文件从 `alpha` 经补丁变为 `beta`，再写入 `beta gamma`，重命名、搜索、
  可恢复删除和恢复后内容仍为 `beta gamma`，临时文件已清理。
- 模型列表：DeepSeek 自动发现 `deepseek-flash` / `deepseek-v4-pro`，默认使用
  Flash；默认模型规格与工作区 MCP 一次加载完成。

## 编辑器 AI

真实模型完成以下请求并返回内容，未使用 fixture 或伪造文本：

- Plate 风格 AI command menu；
- 选区/整篇上下文切换；
- 选区入口“润色”；
- 改写、续写、总结、翻译、精简、扩写、大纲；
- Inkbloom 语法修复；
- 润色、语法拼写、语气调整；
- 自定义指令；
- Inkbloom 原生预览、diff 和源文视图；
- 全部 23 个自定义语法族 / 34 个表单的 always-on 索引注入；
- 当前文档已有语法的 auto-attach；
- B站视频、折叠、警告提示等请求的完整语法卡检索；
- 未知 Inkbloom 指令的输出审计。

选区只选了一个短词时，部分操作会返回对应短词的精简结果，这是模型输出而不是协议截断。取消选区后，完整文档操作可返回更长内容。

真实语法生成验收中，DeepSeek 使用 `deepseek-flash` 返回了：

- `:::tip[...]` 提示块；
- `==高亮==`；
- `:spoiler[...]`；
- ` ```mermaid ` 流程图。

四个结构均由 `/__studio/preview/` 返回的 Inkbloom 原生结果渲染，未出现未知语法错误。
语法上下文设计见 [`studio-ai-syntax-context.md`](./studio-ai-syntax-context.md)。

第二次真实变体验收要求生成带标题、行号和折叠范围的 JavaScript 代码块。模型返回：

````markdown
:::tip[实现说明]
以下代码块配置了标题、行号，并折叠第 4 到 8 行。
:::

```js title="app.js" showLineNumbers collapse={4-8}
export function createApp(options = {}) {
  // ...
}
```
````

`title`、`showLineNumbers` 和 `collapse={4-8}` 均来自本地 183 条作者示例索引，
不是模型自行发明的元数据。

## 兼容修复

真实 DeepSeek 验收发现并修复：

1. 工具回合没有 reasoning 文本时，思考模式仍要求回传空的
   `reasoning_content`；编辑器 AI 对允许回传 reasoning 的模型始终回传该字段。
2. 模型会把工作区根写为 `/`、`.`、空值或绝对根路径；
   `list_files` 现在只接受上述值中确实指向工作区根的形式，其他绝对路径继续拒绝。
3. 工具描述明确“省略 path 或使用 `.` 表示工作区根”。

## 边界

- `deepseek-flash` 当前不支持 Artifacts，所以不能把 Artifacts 页面当成模型能力验收通过。
- LibreChat 的工作区修改仍需用户在 Git diff 中复核；本次九工具验收使用隔离临时目录。
- 真实 Key 不应提交到 Git；LibreChat `.env`、`librechat.yaml` 与本地账号文件均由 `.gitignore` 排除。
