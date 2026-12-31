/**
 * 批量导入页（/import，清单 10.1）：粘贴「英文名 + 分数」快速给全班加分。
 *
 * · 路由集成：routes.tsx 的 /import 使用默认导出 <ImportPage />；
 * · 面板：PasteImportPanel（粘贴解析 → 名单匹配 → 预览 0 截断/等级变化 → 确认写入可撤回的「批量加分」批次）；
 * · 样式：import.css 由 PasteImportPanel 引入（页面样式随面板加载）；
 * · 写入：useAppStore.dispatch({ type: 'score.batch', ... })（core 纯函数原子命令）。
 */
import PasteImportPanel from './PasteImportPanel';

export default function ImportPage() {
  return (
    <div className="imp-page qi-page">
      <div className="cp-page-header imp-header">
        <div>
          <h2>批量导入</h2>
          <p>把 Excel 里「英文名 + 分数」两列粘贴进来，预览后一次记入当前班。</p>
        </div>
      </div>
      <PasteImportPanel />
    </div>
  );
}
