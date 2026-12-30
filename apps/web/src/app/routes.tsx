/**
 * 路由表（HashRouter；清单 10.1）
 *
 * | 路由        | 页面            | 当前实现（本阶段脚手架）                         | 后续接入 |
 * | ----------- | --------------- | ------------------------------------------------ | -------- |
 * | /           | 总览            | features/overview/OverviewPage（实时数据+演示）  | D        |
 * | /classes    | 班级与学生      | features/classes/ClassesPage（占位）             | D        |
 * | /score      | 加减分操作台    | features/scoring/ScoringPage（占位）             | D        |
 * | /board      | 课堂大屏（只读）| features/board/BoardPage（占位）                 | D        |
 * | /import     | 反馈表导入      | 占位（PlaceholderPage）                          | C        |
 * | /history    | 评价历史        | features/history/HistoryPage（占位）             | D        |
 * | /archives   | 学期归档        | features/term/ArchivesPage（占位）               | D        |
 * | /pets       | 宠物图鉴        | 占位（PlaceholderPage）                          | D        |
 * | /settings   | 设置            | features/settings/SettingsPage（占位）           | D        |
 *
 * 新增/替换页面：修改本文件对应项的 element 即可（导航与顶栏标题自动跟随）。
 */
import type { ComponentType, ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  Archive,
  BookOpen,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  MonitorPlay,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { PlaceholderPage } from '../components/PlaceholderPage';
import ArchivesPage from '../features/term/ArchivesPage';
import BoardPage from '../features/board/BoardPage';
import ClassesPage from '../features/classes/ClassesPage';
import HistoryPage from '../features/history/HistoryPage';
import OverviewPage from '../features/overview/OverviewPage';
import ScoringPage from '../features/scoring/ScoringPage';
import SettingsPage from '../features/settings/SettingsPage';

export type AppRouteGroup = 'main' | 'system';

export interface AppRouteMeta {
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
  group: AppRouteGroup;
  element: ReactElement;
}

/** 反馈表导入占位（C 的 features/import 接入后，把这里替换为真实页面组件） */
function ImportPlaceholder(): ReactElement {
  return (
    <PlaceholderPage
      title="反馈表导入"
      description="上传从真实工作簿复制出来的单课 .xlsx（含条件格式口语列、隐藏行、右侧统计列），在 5 步向导中确认后一次完成全班加减分；同课再次导入自动按差值更正。"
      routePath="#/import"
      owner="apps/web/src/features/import/（Agent C） + core/src/policies.ts 计分引擎"
      next={{ to: '/history', label: '查看评价历史' }}
      planned={[
        '选择班级与 .xlsx（≤10MB）；多候选 sheet 时单选，模板 sheet 默认排除',
        '自动定位标题 / 表头区 / 名称列 / 数据区；跳过隐藏行并可勾选“包含隐藏行”',
        '列策略自动识别（出勤 / 课堂表现 / 默写 / 背诵 / 抄写 / 练习 / 口语 / 忽略），可覆盖并保存列策略记忆',
        '口语打卡颜色优先（静态填充 + 条件格式），无色按天数兜底并在冲突时告警',
        '名单外名字逐个选择：新增（选宠物）/ 匹配已有 / 忽略；名单内未出现的学生不变',
        '预览矩阵（effects / ruleTotals / 请求变化 / 截断后的实际变化）；同内容重复导入跳过；不同内容生成更正批次',
        '确认后一次 import.apply 原子落账（可附带新增学生、模板与图片标签）',
      ]}
    />
  );
}

/** 宠物图鉴占位（D 的 features/pets 与 public/pets 接入后替换） */
function PetsPlaceholder(): ReactElement {
  return (
    <PlaceholderPage
      title="宠物图鉴"
      description="展示授权素材包中的全部宠物：每只 8 个阶段（Lv.1–Lv.8 每级一张图），缺失图片时用 emoji 占位。"
      routePath="#/pets"
      owner="apps/web/src/features/pets/（Agent D） + public/pets/pets.json（Agent C）"
      next={{ to: '/board', label: '前往课堂大屏' }}
      planned={[
        '读取 public/pets/pets.json（version 1：pets[].stages[] 含 level 1..8 / label / image）',
        '展示 47 只宠物 × 8 阶段图片与 emoji / 主题色',
        '与 core 的 levelProgress(growth, thresholds).petIndex（= level − 1）一一对应',
        '图片缺失或加载失败时降级为 emoji 圆形占位，不崩溃',
        '展示素材来源与授权说明（public/pets/LICENSE.md）',
      ]}
    />
  );
}

export const APP_ROUTES: AppRouteMeta[] = [
  {
    path: '/',
    label: '总览',
    description: '当前学期概览、演示数据入口与快捷入口',
    icon: LayoutDashboard,
    group: 'main',
    element: <OverviewPage />,
  },
  {
    path: '/classes',
    label: '班级与学生',
    description: '班级名单、宠物分配、排序与软删恢复',
    icon: Users,
    group: 'main',
    element: <ClassesPage />,
  },
  {
    path: '/score',
    label: '加减分',
    description: '选学生 → 点规则 / 自定义分值，生成可撤销的手动批次',
    icon: Sparkles,
    group: 'main',
    element: <ScoringPage />,
  },
  {
    path: '/board',
    label: '课堂大屏',
    description: '只读宠物卡片墙：8 阶段素材 + 本级进度',
    icon: MonitorPlay,
    group: 'main',
    element: <BoardPage />,
  },
  {
    path: '/import',
    label: '反馈表导入',
    description: '单课 .xlsx 解析、列策略识别与整班计分 / 更正',
    icon: FileSpreadsheet,
    group: 'main',
    element: <ImportPlaceholder />,
  },
  {
    path: '/history',
    label: '评价历史',
    description: '批次明细、来源追溯与整批撤回',
    icon: History,
    group: 'main',
    element: <HistoryPage />,
  },
  {
    path: '/archives',
    label: '学期归档',
    description: '旧学期快照、导出与「开启新学期」',
    icon: Archive,
    group: 'main',
    element: <ArchivesPage />,
  },
  {
    path: '/pets',
    label: '宠物图鉴',
    description: '授权宠物素材：每只 8 阶段（Lv.1–Lv.8）',
    icon: BookOpen,
    group: 'system',
    element: <PetsPlaceholder />,
  },
  {
    path: '/settings',
    label: '设置',
    description: '规则库、成长曲线、导入计分、备份与同步',
    icon: Settings,
    group: 'system',
    element: <SettingsPage />,
  },
];

/** 路由元素表：业务模块接入时按 path 替换 element 即可 */
export const ROUTE_ELEMENTS: Record<string, ReactElement> = Object.fromEntries(
  APP_ROUTES.map((route) => [route.path, route.element]),
);

export function AppRoutes(): ReactElement {
  return (
    <Routes>
      {APP_ROUTES.map((route) => (
        <Route key={route.path} path={route.path} element={route.element} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export type PageComponent = ComponentType;
