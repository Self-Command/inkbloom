# AI 工作区 CRUD 矩阵

- 执行时间：2026-12-01T07:31:16.252Z
- 探针：docs/ai-workspace-matrix-mx4dm762.md → docs/ai-workspace-matrix-mx4dm762-renamed.md
- 工具：list_files / create_file / read_file / apply_file_patch / write_file / rename_file / delete_file / restore_file / search_files
- 最终内容校验：PASS

| 场景 | 审批次数 | 耗时 |
| --- | ---: | ---: |
| 1. 使用 inkbloom-workspace 的 list_files 工具列出 docs 目录第一层最多 10 个文件，只执行一次工具，不要修改任何文件。 | 0 | 16146 ms |
| 2. 使用 inkbloom-workspace 的 create_file 工具创建 docs/ai-workspace-matrix-mx4dm762.md，内容必须严格为以下 Mar | 1 | 8751 ms |
| 3. 使用 inkbloom-workspace 的 read_file 工具读取 docs/ai-workspace-matrix-mx4dm762.md，只执行一次，并在回答中确认看到 | 0 | 6267 ms |
| 4. 先读取 docs/ai-workspace-matrix-mx4dm762.md 获取最新 sha256，然后使用 apply_file_patch 把正文中的 AI_WORKSP | 1 | 14630 ms |
| 5. 先读取 docs/ai-workspace-matrix-mx4dm762.md 获取最新 sha256，然后使用 write_file 将整个文件替换成以下 Markdown，不 | 1 | 24198 ms |
| 6. 使用 inkbloom-workspace 的 rename_file 把 docs/ai-workspace-matrix-mx4dm762.md 重命名为 docs/ai-wor | 1 | 7775 ms |
| 7. 使用 inkbloom-workspace 的 delete_file 删除 docs/ai-workspace-matrix-mx4dm762-renamed.md，并在回答中保留 | 1 | 6561 ms |
| 8. 使用 inkbloom-workspace 的 restore_file 恢复上一步删除的文件，必须使用上一步返回的 trashId。 | 1 | 6835 ms |
| 9. 使用 inkbloom-workspace 的 search_files 在 docs 目录搜索 AI_WORKSPACE_MATRIX_FINAL，只执行一次，不要修改文件。 | 0 | 7054 ms |
| 10. 使用 inkbloom-workspace 的 read_file 读取恢复后的 docs/ai-workspace-matrix-mx4dm762-renamed.md，确认正文包 | 0 | 5885 ms |
