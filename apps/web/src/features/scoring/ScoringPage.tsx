import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /score 加减分操作台 —— 占位页（后续由 Agent D 实现 features/scoring） */
export default function ScoringPage() {
  return (
    <PlaceholderPage
      title="加减分操作台"
      description="选择学生 → 点规则或自定义分值 → 生成手动批次；单人立即生效并可撤销，多人 / 全班需确认。"
      routePath="#/score"
      owner="apps/web/src/features/scoring/（Agent D）"
      next={{ to: '/history', label: '查看评价历史' }}
      planned={[
        '左侧学生卡片网格（宠物、Lv、进度条、成长值、多选），右侧规则面板（学习 / 行为 / 健康分组）',
        'score.manual：单学生点击即生效；多人 / 全班二次确认，Toast「撤销」保留 10 秒',
        'score.custom：−50..+50 整数 + 原因（可选）',
        '扣分截断（「X 已为 0，实际扣减 0」）与降级提示（「Y 降到 Lv.2」）',
        '入口「管理规则」跳转设置页规则库',
      ]}
    />
  );
}
