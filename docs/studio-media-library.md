# Inkbloom 写作台媒体库

实现快照：2026-11-30。媒体库不仅读取真实相册资源，还提供受限批量上传、相册归属、照片元数据、相册内排序、可恢复删除和恢复。

## 入口

- 写作工具栏的图片按钮打开媒体库。
- 文章属性 → 搜索与社交 → 封面图片旁的“媒体库”按钮打开同一选择器。
- 选择“插入”会在光标处写入 `![alt](/images/...)` Markdown。
- 选择“设为封面”会更新文章 frontmatter 的 `image` 字段。
- 工具栏“上传图片”打开上传面板，可选择目标相册并批量上传多张图片。
- 卡片上的删除按钮只把图片移入 `.studio-trash/media/`；“最近删除”可恢复。
- “相册管理”可新建相册、编辑 `info.json` 元数据、设置相册封面，并将整个相册移到可恢复回收站。

## 数据与安全

- `GET /__studio/media/` 返回真实媒体、可上传相册、回收站记录；生产构建不注册该接口。
- `POST /__studio/media/upload` 只接受 JPEG、PNG、WebP、AVIF、GIF；一次请求处理一个文件，前端可复用它组成批量队列。单张上限 16 MB，并最多解码 5000 万像素。
- 不接受 SVG、HTML、任意二进制或客户端指定路径；服务端用 Sharp 解码真实图片内容，不信任扩展名/MIME。
- 上传目标必须匹配 `public/images/albums/` 下已有、可见且非外链的相册 ID。
- 文件名会清理危险字符，目标存在时生成带序号的新文件，不覆盖任何原文件。
- `POST /__studio/media/delete` 只接受当前索引中真实存在的文件 URL；删除会移动到 `.studio-trash/media/<uuid>/`，不会永久删除。
- `POST /__studio/media/restore` 只接受 UUID 回收站记录，并拒绝覆盖原路径同名文件。相册封面不能直接删除。
- `POST /__studio/media/albums/create|update|delete|restore|cover` 管理固定相册目录：
  - 相册 ID 必须为安全 slug，`info.json` 写入前校验日期、布局、列数、标签、密码和隐藏状态；
  - 相册删除移动整个目录到 `.studio-trash/media-albums/`，记录原相册 ID 后可恢复；
  - 封面从真实相册图片生成 1600px 内 WebP，临时文件检查 hash 后原子替换 `cover.webp`；
  - 已有密码不在 GET 中回显，只返回 `passwordSet`；可设置新密码或显式清除；
  - `info.json` 的 `photoOrder` 保存相册内顺序，`photoMetadata` 保存每张图的 alt、title 和 tags；
  - 相册扫描器按 `photoOrder` 排序，并把 `photoMetadata` 传递给站点相册页。
- 所有写接口要求 loopback Host、同源 Origin、JSON Content-Type 与大小限制，返回 `Cache-Control: no-store`。

## UI

媒体库使用原生模态 `dialog`，沿用 Inkbloom 语义色、字体、圆角和动效 token：

- 搜索文件名、相册或格式。
- 按相册筛选。
- 真实缩略图、尺寸和文件大小。
- 插入正文、设为封面、复制站内路径。
- 上传面板：拖放/多选、目标相册、格式和大小即时校验、逐文件成功/失败状态、真实批量进度。
- 素材库/最近删除切换、可恢复删除、恢复原相册。
- 相册管理：相册列表、标题/说明/日期/地点/标签/布局/列数/隐藏/密码、新建/编辑/可恢复删除。
- 照片信息：alt、显示标题、标签，以及相册内上移/下移排序；保存后重新读取相册元数据验证结果。
- 封面选择只列可替换的真实照片，不允许把当前封面重复列为“新封面”。
- 桌面、390px 移动端、浅色/深色、键盘 Esc 与无横向溢出。

## 边界

当前只管理本地相册中的图片：

- 不重命名或压缩原图；
- 不提供相册永久清除；相册删除只移动目录；
- 不做远程媒体下载；
- 不提供永久清除按钮；
- 不提供任意文件上传、远程 URL 抓取或跨相册移动；
- 不提供拖拽排序；当前用可验证的上移/下移按钮调整顺序；
- 生产构建仍不包含 `/studio` 或媒体写接口。

## 验证

```powershell
pnpm.cmd exec playwright test tests/site/affine-media.spec.ts
node --test tests/studio-media.test.mjs
pnpm.cmd astro check
```

`studio-media.test.mjs` 在临时目录覆盖真实图片解码、路径约束、可恢复删除、相册元数据 hash 编辑、相册删除恢复、封面生成、照片元数据/排序往返与路径逃逸拒绝。`affine-media.spec.ts` 使用临时相册完成浏览器批量上传→元数据/排序→删除→恢复、相册新建/编辑/封面/删除恢复闭环，并检查 Markdown 插入、frontmatter 封面和移动端。
