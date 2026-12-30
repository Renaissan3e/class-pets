import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /classes 班级与学生 —— 占位页（后续由 Agent D 实现 features/classes） */
export default function ClassesPage() {
  return (
    <PlaceholderPage
      title="班级与学生"
      description="管理班级名单、宠物分配与排序；英文名班内唯一，删除默认软删可恢复。"
      routePath="#/classes"
      owner="apps/web/src/features/classes/（Agent D）"
      next={{ to: '/score', label: '前往加减分操作台' }}
      planned={[
        '新建 / 重命名 / 删除班级（有学生的班级归档并软删学生）',
        '单个添加与批量粘贴（制表符 / 逗号 / 多空格，预览错误行）',
        '英文名必填且班内不区分大小写唯一；中文名、学号选填',
        '拖动排序、跨班移动（保留成长值 / 宠物 / 历史）、软删与恢复',
        '单个更换宠物与批量随机分配（素材来自 public/pets/pets.json）',
      ]}
    />
  );
}
