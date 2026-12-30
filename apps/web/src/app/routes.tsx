/**
 * 路由表（HashRouter；清单 10.1）
 *
 * | 路由        | 页面            | 组件（默认导出）                                  |
 * | ----------- | --------------- | ------------------------------------------------- |
 * | /           | 总览            | features/overview/OverviewPage                    |
 * | /classes    | 班级与学生      | features/classes/ClassesPage                      |
 * | /score      | 加减分操作台    | features/scoring/ScoringPage                      |
 * | /board      | 课堂大屏（只读）| features/board/BoardPage（内部全屏覆盖）          |
 * | /import     | 反馈表导入      | features/import/ImportPage                        |
 * | /history    | 评价历史        | features/history/HistoryPage                      |
 * | /archives   | 学期归档        | features/term/ArchivesPage                        |
 * | /pets       | 宠物图鉴        | features/pets/PetsPage                            |
 * | /settings   | 设置            | features/settings/SettingsPage                    |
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
import ArchivesPage from '../features/term/ArchivesPage';
import BoardPage from '../features/board/BoardPage';
import ClassesPage from '../features/classes/ClassesPage';
import HistoryPage from '../features/history/HistoryPage';
import ImportPage from '../features/import/ImportPage';
import OverviewPage from '../features/overview/OverviewPage';
import PetsPage from '../features/pets/PetsPage';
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
    element: <ImportPage />,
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
    element: <PetsPage />,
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

/** 路由元素表：按 path 取页面元素（测试 / 集成检查用） */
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
