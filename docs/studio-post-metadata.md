# 写作台文章元数据

写作台属性面板直接编辑 Inkbloom posts 内容集合的 frontmatter，不再只暴露分类和标签。

## 覆盖字段

- 内容：slug（界面状态，不写入 frontmatter）、分类、标签。
- 发布：草稿/发布状态、置顶、发布日期、排序发布日期、更新日期、评论开关、首页隐藏正文。
- 搜索与社交：摘要、封面图片。
- 系列：系列 slug、系列内顺序。
- 加密：加密开关、密码、密码提示。密码输入框最多只显示新输入；已存密码不会回显。
- 高级：永久链接、别名、语言、版权许可名称、许可链接、作者、作者链接和来源链接。

## 数据约束

- `src/components/organisms/affine-studio/post-metadata.ts` 是 frontmatter 与界面状态之间的唯一转换层。
- 序列化从原始 YAML 对象开始，保留未知字段；不会用一组已知字段覆盖整份元数据。
- 编辑器中的 YAML 修改会回填属性面板；属性面板修改会同步回编辑器的 frontmatter 区。
- 预览和 Chat UI 使用移除 `password` 的公开 frontmatter；本地草稿和作者主动导出保留完整加密字段。
- 日期、系列顺序、许可链接和永久链接在本地保存前校验。
- 写作台的“保存草稿”只写入浏览器本地草稿；“发布到 Git”才会把当前完整文档写入工作区，并允许选择性提交和显式推送。
- 动态、系列和页面分别由 `content-metadata.ts` 处理各自的 frontmatter；不会套用文章专属字段，也不会给非文章内容注入 H1。

## 验证

`tests/site/affine-editor.spec.ts` 覆盖：

- 完整字段写入 frontmatter；
- 未知字段 `customField` 保留；
- 预览请求不包含密码；
- 关闭加密后移除 `password` 与 `encrypted`；
- 标题仍来自编辑器内的 H1。
