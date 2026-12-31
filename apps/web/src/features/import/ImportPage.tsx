/**
 * 批量导入页（/import，清单 10.1）：粘贴「英文名 + 分数」快速给全班加分。
 *
 * · 路由集成：routes.tsx 的 /import 使用默认导出 <ImportPage />；
 * · 面板：PasteImportPanel（粘贴解析 → 名单匹配 → 预览 0 截断/等级变化 → 确认写入可撤回的「批量加分」批次）；
 * · 写入：useAppStore.dispatch({ type: 'score.batch', ... })（core 纯函数原子命令）。
 */
import { ListChecks } from 'lucide-react';
import PasteImportPanel from './PasteImportPanel';

export default function ImportPage() {
  return (
    <div className="imp-page qi-page">
      <div className="cp-page-header imp-header">
        <div>
          <div className="cp-eyebrow">
            <ListChecks size={14} aria-hidden="true" /> 批量导入 · QUICK IMPORT
          </div>
          <h2>批量导入</h2>
          <p>
            在 Excel 中用函数算好每次课后每个孩子的得分，复制「英文名 + 分数」两列粘贴进来，预览后一次给全班记上这次课的分数；手动加分照旧可用。
          </p>
        </div>
      </div>
      <PasteImportPanel />
    </div>
  );
}
