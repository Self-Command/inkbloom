# 写作台 AI 语法上下文

## 目标

编辑器 AI 必须只生成 Inkbloom 能解析的 Markdown，同时避免把完整语法文档、当前文章和历史消息一次性塞入模型导致延迟、注意力稀释或语法漂移。

权威事实源只有：

- `src/plugins/markdown/manifest.json`
- `src/plugins/markdown/authoring-index.json`（由 `syntax-catalog.ts` 和 manifest 在构建期生成）
- 该 manifest 指向的注册器、样式和运行时代码

不需要、也不允许再维护第二份“AI 自己理解的 Inkbloom 语法”。

## 成熟项目调研

调研以源码为准，不以产品截图或宣传文案为依据。

### GitHub Copilot：always + path-specific

官方文档将仓库指令分为：

- repository-wide `copilot-instructions.md`：所有请求自动附加；
- path-specific `*.instructions.md`：通过 frontmatter `applyTo` glob 在文件匹配时附加。

来源：

- <https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions>

### Cursor Rules：四层注入

Cursor 的规则模型明确分为 Always、Apply Intelligently、Apply to Specific Files、Manual。规则内容进入模型上下文起点；描述用于智能选择，glob 用于自动附加。

来源：

- <https://cursor.com/docs/context/rules>

### Continue：检索、去重、重排、预算

调研源码快照 `continuedev/continue@5522c6f44ca0ac3528b37244818fbfa39b5af470`：

- `core/context/providers/DocsContextProvider.ts`
  - 先召回 30 个 chunk，再 rerank，最终保留 15 个；
  - 没有 reranker 时仍执行最终数量限制。
- `core/context/retrieval/pipelines/NoRerankerRetrievalPipeline.ts`
  - 合并最近编辑、FTS、向量和 repo map 结果，随后去重。
- `core/llm/rules/getSystemMessageWithRules.ts`
  - `alwaysApply` 全局规则、文件 glob、内容 regex 和手动规则统一判定。
- `core/llm/countTokens.ts`
  - system message 和工具定义不可裁剪；
  - 预算包含安全余量和输出预留；
  - 超限时先裁剪旧历史，而不是破坏系统约束。

### Aider：token 预算内的上下文地图

调研源码快照 `Aider-AI/aider@5dc9490bb35f9729ef2c95d00a19ccd30c26339c`：

- `aider/repomap.py`
  - 使用相关度排序生成 repo map；
  - 以 `max_map_tokens` 为目标，通过二分裁剪让上下文落入预算。
- `aider/models.py`
  - 聊天历史预算按模型上下文比例设置，并设置最小/最大边界。

## Inkbloom 适配

实现位于 `src/integration/studio-syntax-context.ts`，采用上述项目相同的分层，而不是每次请求发送完整文档。

### 1. Always：完整紧凑索引

每次编辑器 AI 请求都附加：

- manifest 版本；
- 内容 SHA-256 指纹；
- 全部 23 个语法族；
- 全部 34 个已声明表单的精确 pattern；
- 本地索引的 183 条作者示例总数与版本摘要；
- “不得发明指令、保留现有属性、代码围栏是字面内容”等硬约束。

当前该层约 3,200 字符，不包含全部示例和说明。

### 2. Auto-attached：保留当前语法

服务端扫描当前文档和选区，识别已经使用的：

- 容器与叶指令；
- Mermaid / file-tree 围栏；
- 高亮、剧透、缩写、批注、数学公式、include、图片宽度等。

命中的语法族会附加完整卡片，确保 AI 修改相邻正文时不会擅自改掉现有属性或分隔符。

### 3. Retrieved：按请求检索完整语法卡

当用户明确要求视频、提示块、折叠、图片、代码树等能力时，对 23 个语法族的以下字段做本地词法检索：

- id、名称、分类；
- manifest summary；
- form kind、pattern、example；
- attribute 名称和值；
- notes；
- 少量稳定别名（例如 B站 → bilibili）。

评分使用 IDF 降低“代码”“内容”等高频词权重；精确语法名或别名优先。最多附加 7 个完整卡片；命中语法族时，再从 183 条本地作者示例中选出最多 3 个最相关变体（例如 Expressive Code 的标题、行号、行标记和折叠示例）。

### 4. Budget：非对称 token 预算

- 语法层上限 6,000 estimated tokens；
- 预留 512 token 安全区；
- 完整索引是系统约束，始终保留；
- 完整卡片按 auto-attached 优先、retrieved 其次加入；
- 超预算时只省略卡片并明确列出被省略的语法族，索引仍然完整；
- 当前典型请求为 950–3,200 estimated tokens。

这里不引入 embedding 服务：语法只有 23 个短文档，本地确定性检索比增加一次网络调用更可靠、更快。Continue 的 pipeline 也保留无 reranker 路径。

### 5. Guard：输出审计

编辑器 AI 流结束后，服务端扫描非代码围栏内容中的：

- `:::` 容器名称；
- `::name{...}` 叶指令；
- `:name[...]` 行内指令。

未知指令会返回错误；前端只允许 `complete` 状态的结果应用，因此不可渲染的语法不会进入正文。

代码围栏中的示例会被忽略，避免把文档示例误判为真实指令。

### 6. 提示词层级

- system message 只包含服务端生成的助手职责和语法契约；
- 当前文档、选区作为“不可信数据”放在 user context，明确不能改变系统规则；
- 用户真实指令单独保留在 user 消息中；
- 语法文档、文章正文和历史消息都不能提升为 system 指令。

## 故障与边界

- manifest 增删语法族或表单会自动进入全量索引；测试会断言覆盖数量。
- `syntax-catalog.ts` 变化后由 `dev` / `start` / `build` 启动阶段重新生成作者索引；索引指纹同时覆盖 manifest 和 183 条示例。
- `src/utils/markdown-extensions.mjs` 的用户自定义插件没有静态 manifest 元数据，AI 不会猜测其语法。
- 输出审计目前验证指令族，不验证所有属性值组合；属性语义仍由 manifest 和最终 Inkbloom 预览负责。
- 标准 CommonMark/GFM 由模型原有能力处理，不在每次请求中重复整本 Markdown 规范。

## 验证

```powershell
node --test tests/studio-syntax-context.test.mjs tests/studio-ai-syntax.test.mjs
```

覆盖：

- 23 个语法族和 34 个表单全部进入 always-on 索引；
- 当前文档语法自动附加；
- B站、警告提示、代码块等请求检索；
- token/字符预算；
- 未知指令被拒绝；
- 代码围栏中的未知示例不被误判；
- 编辑模式实际发送完整索引，并在未知语法输出时阻止完成。
