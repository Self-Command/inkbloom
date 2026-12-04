<div align="center">

<img src="./public/logo/icon.webp" width="96" height="96" alt="Inkbloom" />

# Inkbloom

**写作、整理，以及让想法慢慢长成自己的样子。**

Hua Luo Shen 的个人博客与写作台。

[线上站点](https://blog.spacedo.org/) · [写作台文档](./docs/affine-studio.md) · [报告问题](https://github.com/Self-Command/inkbloom/issues)

![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)
![Svelte](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)
![Material 3 Expressive](https://img.shields.io/badge/Material_3-Expressive-6750A4)
[![License: MIT](https://img.shields.io/badge/License-MIT-3DA639.svg)](./LICENSE)

</div>

## 项目简介

Inkbloom 不是一套对外分发的博客主题，而是这个个人网站本身。公开站点使用 Astro
构建为静态页面；写作、内容管理、实时预览和 Git 发布由独立认证的 Studio 容器提供。

整个工作流围绕一个原则：**写作台看到的 Markdown，就是站点最终发布的 Markdown**。
实时预览、阅读模式和正式页面共用同一套 Markdown 渲染管线，不维护第二套语法实现。

## 核心能力

| 模块 | 能力 |
| --- | --- |
| 写作台 | 全屏写作、文章元数据、实时预览、源码模式、阅读模式、自动保存与草稿恢复 |
| Git CMS | 文件管理、内容检索、修改历史、差异查看、站点配置、发布前检查与 Git 提交 |
| Markdown | 支持全部站点扩展语法，包括提示块、折叠面板、标签页、文件树、时间线、GitHub 卡片、视频、音乐、Mermaid、KaTeX、MDX 等 |
| 语法手册 | 中文分类、搜索、侧栏预览、全屏浏览；全部语法可通过 `/` 斜杠命令插入 |
| AI 协作 | 写作页侧栏与独立工作区共用同一会话能力，可读取当前文稿并检索、修改、创建和整理工作区文件 |
| 媒体管理 | 图片、视频、音频插入与参数编辑，媒体库选择，安全上传和引用 |
| 站点配置 | 结构化编辑站点、个人资料、导航、侧栏、公告、评论、媒体等 YAML 配置 |
| 阅读体验 | Material 3 Expressive、HCT 动态配色、明暗主题、字体继承、响应式布局和移动端适配 |
| 内容页面 | 文章、归档、分类、标签、系列、动态、相册、番剧、友链、项目、技能、设备、游戏、时间线和关于页 |

## 技术栈

- **框架**：Astro 7、Svelte 5、TypeScript
- **样式**：Tailwind CSS 4、Stylus、Material 3 Expressive 设计令牌
- **内容**：Markdown、MDX、Unified、Remark、Rehype
- **写作台**：Svelte 编辑器工作区、结构化配置平台、Git 发布流程
- **AI**：LibreChat 界面、MCP 工作区工具、DeepSeek OpenAI-compatible 接口
- **构建与部署**：pnpm、GitHub Actions、静态托管

## 本地运行

### 环境要求

- Node.js `26.13.0` 或更新版本
- pnpm `11.x`

### 启动

```bash
git clone https://github.com/Self-Command/inkbloom.git
cd inkbloom
corepack enable
pnpm install
pnpm dev
```

- 公开站点：`http://127.0.0.1:4321/`
- 写作台：`http://127.0.0.1:4321/studio/write/`
- AI 工作区：`http://127.0.0.1:4321/studio/ai/`

本机开发时写作台和 AI 工作区通过同一个 `4321` 入口访问。公网写作台位于
`https://blog.spacedo.org/studio/write/`，必须先登录；内部 Studio、认证服务与 API
端口都只绑定服务器回环地址。

## 写作工作流

1. 打开 `http://127.0.0.1:4321/studio/write/`。
2. 从「文件」选择现有文章，或创建新文章。
3. 使用工具栏、`/` 斜杠命令或侧边语法手册插入语法。
4. 在实时、源码和阅读模式之间切换，确认最终渲染结果。
5. 在「设置」中处理站点与内容配置，在「历史」中检查变更。
6. 完成检查后通过 Git 发布流程提交并推送。

AI 默认只接收当前文稿的必要上下文和按需检索的语法说明，不会把整个仓库一次性塞进
提示词。工作区写操作经过审批，批准前不会修改磁盘。

## 内容与配置

```text
content/config/            站点、资料、导航、侧栏和功能配置
src/content/posts/         文章与页面内容
src/assets/                参与构建优化的本地资源
public/                    原样发布的静态资源
src/user/user-config.ts    由 content/config 同步生成的配置快照
```

主要入口：

- `content/config/site.yaml`：站点地址、标题、语言、主题色、横幅与显示设置
- `content/config/profile.yaml`：作者资料与社交链接
- `content/config/nav-bar.yaml`：顶部导航
- `content/config/announcement.yaml`：站点公告

修改 `content/config/` 后运行：

```bash
pnpm content:sync
```

不要直接长期维护 `src/user/user-config.ts`；它是 YAML 配置同步后的生成文件。

## 构建与部署

公开站点是纯静态产物，部署到 GitHub Pages、Cloudflare Pages、Vercel、Netlify 或任意
静态主机即可。构建与质量检查以 GitHub Actions 为准：

- `.github/workflows/ci.yml`：类型诊断、结构与内容测试
- `.github/workflows/docker.yml`：构建并推送 `ghcr.io/self-command/inkbloom`
- `deploy/docker-compose.yml`：服务器宿主机 Nginx 反向代理的持久化容器
- `dist/`：生产构建输出，不提交到仓库

生产环境的静态站点、Studio、认证服务和 Nginx 使用同一台宿主机部署。Studio 运行在
独立容器中，只允许经过签名的 HttpOnly 会话访问；工作区是服务器上的持久化 Git
checkout，发布使用专用 Deploy Key。AI 服务需要另行配置 LibreChat 运行环境，不属于
基础静态镜像。

## 文档

- [写作台架构](./docs/affine-studio.md)
- [编辑器模式](./docs/studio-editor-modes.md)
- [Markdown 扩展语法](./docs/markdown-extensions.md)
- [Markdown 语法清单](./docs/markdown-syntax-manifest.md)
- [AI 集成](./docs/librechat-integration.md)
- [AI 工具审批](./docs/studio-ai-tool-approval.md)
- [Git 发布](./docs/studio-git-publish.md)
- [媒体库](./docs/studio-media-library.md)
- [站点设置](./docs/studio-site-settings.md)
- [内容分离与双仓模式](./docs/content-separation/README.md)
- [配置参考](./src/config/README.md)

## 许可证

项目基于 MIT License 发布。第三方代码与设计资源的版权和许可声明保留在各自的
`NOTICE`、`LICENSE` 或源文件目录中。
