# 写作台最终视觉与响应式 QA

审计快照：2026-11-30。范围是本地开发中的 `/studio/` 作者工作台，不包含公开站点页面。

## 结论

- 1440×900、1024×768、390×844 三种视口下，内容、写作、语法侧栏、写作 AI 侧栏、文件、文件预览、历史、历史详情、设置/内容模型均无页面级横向溢出。
- 浅色和深色主题均跟随 Inkbloom 根主题；编辑器、Payload 文件/历史、设置卡片和 Chat UI 外壳没有第二套手动配色。
- 1440px 下对写作、文件、历史、设置四个页面执行 Axe `wcag2a`/`wcag2aa`（排除内嵌原生预览 iframe），浅色与深色均为 **0 violations**。
- 390px 写作页工具栏改为两行换行，保存、复制、下载、工作区 AI、检查器和语法手册入口不再藏到横向滚动区。
- 1024px 历史页在宽度不足时隐藏“更新时间/变更”列，把更新时间移入提交标题下方，避免右侧日期被硬裁切。

## 截图矩阵

所有截图位于 `artifacts/final-qa/`。

| 视口 | 主题 | 页面 |
| --- | --- | --- |
| 1440×900 | 浅色/深色 | 内容、写作、写作+语法、写作+Chat UI、文件、文件预览、历史、历史详情、设置/内容模型 |
| 1024×768 | 浅色/深色 | 同上 |
| 390×844 | 浅色/深色 | 同上 |

关键最终截图：

- `artifacts/final-qa/desktop-light-write.png`
- `artifacts/final-qa/desktop-light-write-syntax.png`
- `artifacts/final-qa/desktop-light-write-chat.png`
- `artifacts/final-qa/desktop-light-files.png`
- `artifacts/final-qa/desktop-light-files-preview.png`
- `artifacts/final-qa/desktop-light-history.png`
- `artifacts/final-qa/desktop-dark-history-detail.png`
- `artifacts/final-qa/desktop-dark-settings-modules.png`
- `artifacts/final-qa/mobile-light-write-fixed.png`
- `artifacts/final-qa/mobile-light-write-syntax.png`
- `artifacts/final-qa/mobile-light-files.png`
- `artifacts/final-qa/mobile-light-history.png`
- `artifacts/final-qa/mobile-dark-write-chat.png`
- `artifacts/final-qa/tablet-light-history-fixed.png`

## 视觉检查

### 写作页

- 编辑器占据主画布全宽和全高，标题是 CodeMirror 文档首行，不在编辑器外叠加标题或遮挡正文。
- 语法手册位于真实右侧列，桌面/平板保留编辑画布，移动端替换画布；全屏入口在侧栏标题栏。
- Chat UI 位于真实右侧列，使用完整 Chat UI 应用；移动端替换画布。
- 移动端工具栏采用两行布局，不再依赖横向滚动寻找 AI、检查器或保存按钮。

### 文件页

- Payload 图谱式列表结构：仓库树、文件类型筛选、列表/网格、文件检查器。
- Markdown 文件使用 Inkbloom 原生 iframe 预览；“在写作台打开”链接可见。
- 390px 选择文件后隐藏文件列、显示检查器与“浏览文件”返回入口。
- 1024px 隐藏仓库树列，文件表和检查器仍可用。

### 历史页

- Payload Versions 表格结构：提交、作者、更新时间、变更。
- 1024px 容器下隐藏日期/变更列，更新时间显示在提交标题下方，不再裁切。
- 390px 只保留提交主列，提交详情仍可进入版本比较和逐文件 diff。

### 设置/内容模型

- 独立页面分区，不是抽屉；模块卡片展示真实源码路径、接入状态与只读能力。
- 390px 为单列卡片，浅色/深色均可读。

## 自动化证据

```text
Viewport checks: overflow = 0 for all captured routes
Axe WCAG2AA (desktop light/dark):
  write     [] []
  files     [] []
  history   [] []
  settings  [] []
```

截图过程中文件页出现过一次 dev server HMR 瞬态 404；单独复测 6 秒后没有 4xx/5xx 响应和页面异常，因此未按产品缺陷处理。

## 修复项

1. `cms-file-history.css`
   - 在 `@container (max-width: 980px)` 下隐藏历史表第 3/4 列并显示提交下方的移动时间，修复 1024px 日期被裁切。
2. `write.css`
   - 700px 以下工具栏允许换行，用零高全宽间隔切成两行；保存、AI、检查器、语法入口在移动端可见。

## 已知边界

- Astro 开发工具栏在截图底部中央可见，这是开发环境浮层，不属于作者工作台产品 UI。
- Chat UI 欢迎页保留上游深色渐变首屏；文字卡片与明暗主题均可读，不改成第二套聊天布局。
- 繁中语法名称目前仍沿用简体术语表，属于文案层后续项，不影响布局。
- Git 仍是只读，不提供提交/推送。
