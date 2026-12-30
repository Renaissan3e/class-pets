# features/history（评价历史 `/history`）

- `HistoryPage.tsx`：默认导出 `HistoryPage`；筛选（班级 / 类型 / 状态 / 学生搜索 / 开始-结束日期）只在内存中进行。
- `historyModel.ts`：纯函数模型（筛选、批次/学生汇总、规则汇总、撤回预览、XLSX 导出），不依赖 React/DOM。
  - `filterBatches(batches, studentsById, filters)`：按 `createdAt` 倒序 + 全部筛选条件；搜索同时匹配英文名、中文名与 `rawName`（忽略大小写）。
  - `buildUndoPreview(batch, studentsById)`：与 core `batch.undo` 一致，按 `appliedDelta` 反向恢复，档案不存在的学生跳过。
  - `exportBatchesToXlsx({ batches, classes, students, classFilter })`：动态 `import('xlsx')`，生成两个 sheet「批次汇总」「学生明细」，文件名 `评价历史_{班级|全部}_{YYYY-MM-DD}.xlsx`。
- `history.css`：只作用于 `.cph-*`，沿用 `tokens.css` / `global.css` 的 token 与 `cp-*` 基础类。

撤回整批调用 core 命令 `dispatch({ type: 'batch.undo', batchId })`；撤回更正批次且原批次仍指向它时，core 会自动把原批次恢复为 `active`，页面在确认框与成功提示中同步说明。
