/**
 * 只读选择器（纯函数，供各业务页面复用；不依赖 React / store 实例）。
 */
import {
  levelOf,
  type ClassRoom,
  type DevicePrefs,
  type ID,
  type ScoringBatch,
  type Snapshot,
  type Student,
} from '@class-pets/core';

/** 未归档班级，按 sortOrder 升序 */
export function activeClasses(snapshot: Snapshot): ClassRoom[] {
  return snapshot.classes
    .filter((item) => item.archived !== true)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'));
}

/** 班级在读学生，按 sortOrder 升序 */
export function activeStudents(snapshot: Snapshot, classId: ID): Student[] {
  return snapshot.students
    .filter((student) => student.classId === classId && student.active)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.englishName.localeCompare(b.englishName));
}

/** 当前学期批次（最新在前） */
export function sortedBatches(snapshot: Snapshot): ScoringBatch[] {
  return [...snapshot.batches].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** 生效中的批次（最新在前） */
export function activeBatches(snapshot: Snapshot): ScoringBatch[] {
  return sortedBatches(snapshot).filter((batch) => batch.status === 'active');
}

/** 当前班级 id：偏好里的班级仍可用则用之，否则取第一个未归档班级 */
export function resolveCurrentClassId(snapshot: Snapshot, prefs: DevicePrefs): ID | null {
  const classes = activeClasses(snapshot);
  if (prefs.currentClassId !== null && classes.some((item) => item.id === prefs.currentClassId)) {
    return prefs.currentClassId;
  }
  return classes[0]?.id ?? null;
}

export interface ClassSummary {
  studentCount: number;
  totalGrowth: number;
  averageGrowth: number;
  maxLevelCount: number;
}

/** 班级卡片统计：人数 / 成长值总和与平均 / 满级人数 */
export function classSummary(snapshot: Snapshot, classId: ID): ClassSummary {
  const students = activeStudents(snapshot, classId);
  const thresholds = snapshot.settings.levelThresholds;
  const maxLevel = thresholds.length;
  const totalGrowth = students.reduce((sum, student) => sum + student.growth, 0);
  return {
    studentCount: students.length,
    totalGrowth,
    averageGrowth: students.length === 0 ? 0 : Math.round((totalGrowth / students.length) * 10) / 10,
    maxLevelCount: students.filter((student) => levelOf(student.growth, thresholds) === maxLevel).length,
  };
}

/** 规则是否适用于指定班级（scope='all' 或等于该班 id；旧版兼容用） */
export function ruleAppliesToClass(rule: { scope: 'all' | ID }, classId: ID | null): boolean {
  if (rule.scope === 'all') return true;
  return classId !== null && rule.scope === classId;
}

// ---------------------------------------------------------------------------
// 规则库选择器（通用规则库 + 班级独立规则库）
// ---------------------------------------------------------------------------

/** 通用规则库（scope='all'），按 sortOrder 升序 */
export { libraryRules } from '@class-pets/core';
/** 某班班级规则库（scope=classId），按 sortOrder 升序 */
export { classRulesOf } from '@class-pets/core';
/** 某班可用于手动加减分的规则（manual.enabled），按 sortOrder 升序 */
export { usableClassRulesOf } from '@class-pets/core';
/** 通用规则库中尚未加入该班、可手动且可被选用的规则，按 sortOrder 升序 */
export { availableLibraryRulesForClass } from '@class-pets/core';
/** 按 id 查找班级规则 / 通用规则 */
export { findClassRule, findLibraryRule } from '@class-pets/core';
