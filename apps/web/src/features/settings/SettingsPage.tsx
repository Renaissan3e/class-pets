import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /settings 设置 —— 占位页（后续由 Agent D 实现 features/settings） */
export default function SettingsPage() {
  return (
    <PlaceholderPage
      title="设置"
      description="规则库、成长曲线、导入计分参数、大屏 PIN、显示名、数据与本机备份（最近 10 份）都在这里管理；核心命令已全部就绪。"
      routePath="#/settings"
      owner="apps/web/src/features/settings/（Agent D）"
      next={{ to: '/', label: '返回总览' }}
      planned={[
        '加减分规则：15 条默认规则（固定 id）可改分值 / 名称 / 分类 / 排序 / 停用，支持新增与恢复默认',
        '成长曲线：8 级阈值（默认 [0,3,8,14,21,29,37,46]）校验与恢复默认',
        '导入计分：默写不合格阈值（默认 60）、迟到每课一次、未完成按项累计',
        '大屏：PIN 设置 / 修改 / 重置、轮询间隔 15–300 秒',
        '数据与备份：导出 / 导入 JSON、本机备份列表、立即备份（保留最近 10 份）',
        '云同步配置与测试连接（待同步模块接入）',
      ]}
    />
  );
}
