# Inkbloom 结构化数据工作台

`/studio/data/` 是独立的全宽工作台，不是写作页抽屉。它维护 Inkbloom 真实的结构化数据：

| 模块 | 数据源 |
| --- | --- |
| 友链 | `src/data/friends.ts` |
| 项目 | `src/data/projects.ts` |
| 技能 | `src/data/skills.ts` |
| 设备 | `src/data/devices.ts` |
| 游戏 | `src/data/games.ts` |
| 时间线 | `src/data/timeline.ts` |
| 站点罗盘 | `src/data/compass.ts` |

界面由模块导航、记录列表和字段检查器组成。每个模块使用
`data-schemas.ts` 的固定字段定义，支持新增、删除、排序、搜索、嵌套数组编辑、
脏状态、保存、冲突提示和重新载入。未知字段会原样保留，方便后续 schema 扩展。

## 写入安全

- 后端只接受上述 7 个固定模块和固定 `sourcePath`，请求不能选择任意文件。
- TypeScript AST 只替换 `export const <module>Data = [...]` 的数组初始化器，
  不重写 imports、类型、函数或注释。
- 写入前执行必填、类型、URL/路径、枚举/数值范围和重复键校验。
- 客户端必须提交当前 SHA-256；源文件在打开后被修改会返回 `409`，不会覆盖冲突内容。
- 临时文件写完并二次确认 hash 后才原子替换目标文件。
- 禁用 `__proto__`、`constructor`、`prototype` 等危险键。
- 接口只接受 loopback Host、同源 JSON 请求；生产构建不会生成该路由。

## 验证

```powershell
node --test tests/studio-data.test.mjs
pnpm.cmd exec playwright test tests/site/affine-data.spec.ts
```

Node 测试在临时仓库副本中覆盖 AST 写回、未知字段保留、重复/非法数据拒绝、
hash 冲突和原型污染拒绝。Playwright 覆盖 7 个真实模块、嵌套编辑器、移动端、
主题跟随、无横向溢出和只读 GET 契约；浏览器测试不会修改真实数据文件。
