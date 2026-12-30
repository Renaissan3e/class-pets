import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /archives 学期归档 —— 占位页（后续由 Agent D 实现 features/term） */
export default function ArchivesPage() {
  return (
    <PlaceholderPage
      title="学期归档"
      description="查看旧学期快照与「开启新学期」向导：成长值清零，班级、名单、宠物选择、规则库、列策略记忆与成长曲线全部保留。"
      routePath="#/archives"
      owner="apps/web/src/features/term/（Agent D）"
      next={{ to: '/settings', label: '前往设置' }}
      planned={[
        '归档列表 / 详情：按班级查看学生最终成长值与等级、批次明细',
        '「开启新学期」向导：保留 / 清零 / 归档清单、名称与开始日期、二次确认、先自动备份',
        'term.startNew：归档当前学期 batches/students/rules/templates/settings.levelThresholds 并清零 growth',
        'archive.delete：二次确认 + 先备份；归档导出 XLSX / JSON',
      ]}
    />
  );
}
