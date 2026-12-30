import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /history 评价历史 —— 占位页（后续由 Agent D 实现 features/history） */
export default function HistoryPage() {
  return (
    <PlaceholderPage
      title="评价历史"
      description="按批次查看手动加减分、反馈导入与更正记录；支持整批撤回（受 superseded / undone 守卫保护）。"
      routePath="#/history"
      owner="apps/web/src/features/history/（Agent D）"
      next={{ to: '/archives', label: '查看学期归档' }}
      planned={[
        '筛选：班级、时间范围、类型（手动 / 导入 / 更正）、状态（有效 / 已撤回 / 已更正）、学生搜索',
        '批次卡片展开：学生效果明细（来源列与原始值）、规则汇总、请求变化 vs 实际变化',
        '导入批次显示来源信息（文件、sheet、标题、课次、日期、隐藏跳过名单）',
        '撤回整批 batch.undo：显示恢复学生与数值；superseded 禁用并提示先撤回更正批次',
        '导出当前筛选 XLSX（后续任务加入 xlsx 导出）',
      ]}
    />
  );
}
