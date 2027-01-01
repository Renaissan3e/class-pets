/**
 * 命令实现共用的纯工具函数。
 */
import { RULE_POINTS_MAX, RULE_POINTS_MIN } from '../constants';
import { ruleSignedPoints } from '../policies';
import type { ClassRoom, ID, Rule, RuleManual, Snapshot, Student } from '../types';
import type { CommandErrorCode, CommandFailure, CommandSuccess } from './types';

export function ok<D>(data: D): CommandSuccess<D> {
  return { ok: true, data };
}

export function okNochange<D>(data: D): CommandSuccess<D> {
  return { ok: true, data, nochange: true };
}

export function fail(code: CommandErrorCode, message: string): CommandFailure {
  return { ok: false, code, message };
}

/** 深拷贝纯 JSON 数据（快照只含 JSON 可序列化内容） */
export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 名称展示规范化：去首尾空白、压缩连续空白（保留原始全角/半角字符） */
export function normalizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
}

/** 名称比较键：NFKC + 去首尾空白 + 压缩空白 + 小写（用于唯一性/匹配，忽略大小写与全半角差异） */
export function nameKey(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** 英文名规范化：去首尾空白、压缩连续空格（保留大小写与原始字符用于展示） */
export function normalizeEnglishName(raw: unknown): string {
  return normalizeName(raw);
}

/** 英文名须含英文字母（A–Z/a–z） */
export function isValidEnglishName(name: string): boolean {
  return /[A-Za-z]/.test(name);
}

/** 清理可选文本：空串 → undefined */
export function cleanOptionalText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.normalize('NFKC').trim();
  return text === '' ? undefined : text;
}

export function findClass(snapshot: Snapshot, classId: ID): ClassRoom | undefined {
  return snapshot.classes.find((item) => item.id === classId);
}

export function findActiveClass(snapshot: Snapshot, classId: ID): ClassRoom | undefined {
  return snapshot.classes.find((item) => item.id === classId && item.archived !== true);
}

export function findStudent(snapshot: Snapshot, studentId: ID): Student | undefined {
  return snapshot.students.find((item) => item.id === studentId);
}

export function nextSortOrder(items: readonly { sortOrder: number }[]): number {
  let max = 0;
  for (const item of items) if (item.sortOrder > max) max = item.sortOrder;
  return max + 1;
}

/** 学生排序：sortOrder 升序 → createdAt 升序 → id 升序 */
export function compareStudentOrder(a: Student, b: Student): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** 班级内全部在读学生按当前顺序返回 */
export function activeStudentsOf(snapshot: Snapshot, classId: ID): Student[] {
  return snapshot.students
    .filter((student) => student.classId === classId && student.active)
    .sort(compareStudentOrder);
}

/** 把某班在读学生的 sortOrder 重排为连续的 1..n（不修改 updatedAt） */
export function renumberClassStudents(snapshot: Snapshot, classId: ID): void {
  activeStudentsOf(snapshot, classId).forEach((student, index) => {
    student.sortOrder = index + 1;
  });
}

/** 同班在读学生英文名是否已被占用（忽略大小写与多余空格） */
export function isNameTaken(
  snapshot: Snapshot,
  classId: ID,
  englishName: string,
  excludeStudentId?: ID,
): boolean {
  const key = nameKey(englishName);
  return snapshot.students.some(
    (student) =>
      student.active &&
      student.classId === classId &&
      student.id !== excludeStudentId &&
      nameKey(student.englishName) === key,
  );
}

/** 校验并规范化规则 manual 配置 */
export function validateManual(
  manual: unknown,
): { ok: true; value: RuleManual | null } | { ok: false; message: string } {
  if (manual === null) return { ok: true, value: null };
  if (!isRecord(manual)) return { ok: false, message: 'manual 配置格式不正确' };
  const { enabled, direction, points } = manual;
  if (typeof enabled !== 'boolean') return { ok: false, message: 'manual.enabled 必须为布尔值' };
  if (direction !== 'add' && direction !== 'deduct') {
    return { ok: false, message: 'manual.direction 只能为 add 或 deduct' };
  }
  if (
    typeof points !== 'number' ||
    !Number.isInteger(points) ||
    points < RULE_POINTS_MIN ||
    points > RULE_POINTS_MAX
  ) {
    return { ok: false, message: `规则分值须为 ${RULE_POINTS_MIN}–${RULE_POINTS_MAX} 的整数` };
  }
  return { ok: true, value: { enabled, direction, points } };
}

/** 规则带符号分值（add → 正，deduct → 负；manual 为 null → 0） */
export function signedRulePoints(rule: Pick<Rule, 'manual'>): number {
  return ruleSignedPoints(rule);
}

/** 从通用规则库规则创建某班规则副本（复制当前名称/分类/方向分值等，不随通用库后续编辑变化） */
export function createClassRuleCopy(
  source: Rule,
  classId: ID,
  id: ID,
  sortOrder?: number,
): Rule {
  const copy: Rule = {
    id,
    name: source.name,
    aliases: [...source.aliases],
    category: source.category,
    scope: classId,
    manual:
      source.manual === null
        ? null
        : { enabled: source.manual.enabled, direction: source.manual.direction, points: source.manual.points },
    autoImport: source.autoImport,
    sourceRuleId: source.id,
    sortOrder: sortOrder ?? source.sortOrder,
  };
  return copy;
}

/** 当前快照中所有批次引用到的规则 id（所选批次状态不限） */
export function collectReferencedRuleIds(snapshot: Snapshot): Set<ID> {
  const referenced = new Set<ID>();
  for (const batch of snapshot.batches) {
    for (const ref of batch.ruleRefs) referenced.add(ref.ruleId);
    for (const row of batch.students) {
      for (const effect of row.effects) referenced.add(effect.ruleId);
      for (const total of row.ruleTotals) referenced.add(total.ruleId);
    }
  }
  return referenced;
}

/** 规则名称解析：优先快照规则库当前名称，其次回退 */
export function resolveRuleName(snapshot: Snapshot, ruleId: ID, fallback?: string): string {
  const rule = snapshot.rules.find((item) => item.id === ruleId);
  return rule?.name ?? fallback ?? ruleId;
}

/** 从学生 id 列表解析本班在读学生（同一批次只能来自同一个班，去重保序） */
export function resolveScoringStudents(
  snapshot: Snapshot,
  studentIds: readonly ID[],
): { ok: true; students: Student[]; classId: ID } | { ok: false; code: CommandErrorCode; message: string } {
  const uniqueIds: ID[] = [];
  const seen = new Set<ID>();
  for (const id of studentIds) {
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }
  if (uniqueIds.length === 0) return { ok: false, code: 'INVALID', message: '请至少选择一名学生' };
  const students: Student[] = [];
  for (const id of uniqueIds) {
    const student = findStudent(snapshot, id);
    if (!student) return { ok: false, code: 'NOT_FOUND', message: `学生不存在（${id}）` };
    if (!student.active) {
      return { ok: false, code: 'INVALID', message: `学生「${student.englishName}」已删除，请先恢复后再计分` };
    }
    students.push(student);
  }
  const classId = (students[0] as Student).classId;
  if (students.some((student) => student.classId !== classId)) {
    return { ok: false, code: 'INVALID', message: '一次只能给同一个班级的学生计分' };
  }
  return { ok: true, students, classId };
}
