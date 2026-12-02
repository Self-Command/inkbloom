---
{}
---

# 关于 Shirone

欢迎来到 **Shirone**（白音）的演示站点——一款基于 **Material 3 Expressive（M3E）** 设计体系构建的、富有表现力的动漫风博客主题。

::github{repo="LyraVoid/Shirone"}

*[M3E]: Material 3 Expressive，Material 3 中强调表现力与动势的设计分支
*[HCT]: Hue / Chroma / Tone，Material 3 动态配色所用的色彩空间
*[Swup]: 基于 PJAX 的页面过渡库，用于维持常驻外壳

:::tip[阅读方式]
下文用 ==折叠面板== 归纳设计理念，用 ==选项卡== 拆分技术选型。面板已默认展开，需要对比时再切换分组即可。
:::

## ✦ 设计与理念

Shirone 希望把动漫美学中富有表达力的温度，与现代 Web 工程的严谨结合起来：

::: collapse expand
- 动态色彩魔法

  完整的 HCT 动态调色板生成，随明暗模式与用户偏好无缝切换，且 ==不产生任何布局偏移==。
- 无缝外壳导航

  由 Swup 驱动的常驻应用外壳，带来连续的音乐播放、平滑的页面过渡与状态保留。
- 丰富叙事魔典

  支持 Markdown 与 MDX 创作，内置 KaTeX 数学公式、Mermaid 图表、交互式提示框、富有表现力的代码块与自适应图片画廊。
- 零额外负担

  可选集成（评论、统计、音乐组件）按需动态加载——关闭时不占用任何 DOM，也 ==不增加打包体积==。
:::

## ✦ 技术栈

::: tabs#stack

@tab 运行与框架#core

- **框架**：[Astro 7](https://astro.build/) 与 [Svelte 5](https://svelte.dev/)（Runes 驱动的岛屿组件 [+islands]）
- **设计规范**：[Material 3 Expressive](https://m3.material.io/)

@tab 样式与字体#style

- **样式**：[Tailwind CSS 4](https://tailwindcss.com/) 与 [Stylus](https://stylus-lang.com/)
- **字体**：Outfit 与 悠哉圆体（Yozai），构建期自动子集化

@tab 站内能力#ability

- **搜索引擎**：[Pagefind](https://pagefind.app/) 离线全文搜索

:::

[+islands]:
  服务端渲染的静态 HTML 中按需激活的交互组件，各岛屿独立水合。

:::note[致谢]
- **字体**：[悠哉字体（Yozai Font）](https://github.com/lxgw/yozai-font)，作者 [lxgw](https://github.com/lxgw)
:::
