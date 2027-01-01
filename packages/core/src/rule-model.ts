/**
 * 规则模型（通用规则库 + 每班独立规则库）：
 *  - snapshot.rules 统一存放：
 *      scope === 'all'   → 通用规则库（可被各班选用的模板）
 *      scope === classId → 该班自己的规则副本（sourceRuleId 记录来源通用规则）
 *  - 提供只读选择器（供 UI / 命令复用）；
 *  - 提供旧快照（无 ruleModelVersion、含 archived/班级 scope 规则）的迁移升级。
 */
import { RULE_IDS, RULE_MODEL_VERSION } from './constants';
import type { ID, Rule, Snapshot } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

// ---------------------------------------------------------------------------
// 只读选择器
// ---------------------------------------------------------------------------

export function isLibraryRule(rule: Rule): boolean {
  return rule.scope === 'all';
}

export function isClassRule(rule: Rule): boolean {
  return rule.scope !== 'all';
}

function compareRuleOrder(a: Rule, b: Rule): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** 通用规则库（scope='all'），按 sortOrder 升序 */
export function libraryRules(snapshot: Snapshot): Rule[] {
  return snapshot.rules
    .filter((rule) => rule.scope === 'all' && rule.archived !== true)
    .sort(compareRuleOrder);
}

/** 某班的班级规则库（scope=classId，含旧快照迁移出的班级专属规则），按 sortOrder 升序 */
export function classRulesOf(snapshot: Snapshot, classId: ID): Rule[] {
  return snapshot.rules
    .filter((rule) => rule.scope === classId && rule.archived !== true)
    .sort(compareRuleOrder);
}

/** 某班可用于手动加减分的规则（manual?.enabled === true），按 sortOrder 升序 */
export function usableClassRulesOf(snapshot: Snapshot, classId: ID): Rule[] {
  return classRulesOf(snapshot, classId).filter((rule) => rule.manual !== null && rule.manual.enabled === true);
}

/**
 * 通用规则库中尚未加入该班、且可手动（manual?.enabled）的规则，按 sortOrder 升序。
 * 供班级规则面板“从通用规则库选用”列表使用。
 */
export function availableLibraryRulesForClass(snapshot: Snapshot, classId: ID): Rule[] {
  const linked = new Set<ID>();
  for (const rule of classRulesOf(snapshot, classId)) {
    if (typeof rule.sourceRuleId === 'string' && rule.sourceRuleId !== '') linked.add(rule.sourceRuleId);
  }
  return libraryRules(snapshot).filter(
    (rule) =>
      rule.manual !== null &&
      rule.manual.enabled === true &&
      !linked.has(rule.id),
  );
}

export function findLibraryRule(snapshot: Snapshot, ruleId: ID): Rule | undefined {
  return snapshot.rules.find((rule) => rule.id === ruleId && rule.scope === 'all');
}

export function findClassRule(snapshot: Snapshot, ruleId: ID): Rule | undefined {
  return snapshot.rules.find((rule) => rule.id === ruleId && rule.scope !== 'all');
}

// ---------------------------------------------------------------------------
// 旧快照规则模型迁移
// ---------------------------------------------------------------------------

function cloneWithoutArchived(rule: Record<string, unknown>): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(rule)) as Record<string, unknown>;
  delete copy.archived;
  return copy;
}

function idOf(value: unknown): ID | null {
  return isRecord(value) && typeof value.id === 'string' && value.id !== '' ? value.id : null;
}

/** v3 起默认规则库移除练习满分：其通用规则及班级副本（sourceRuleId 或 id 相同）一并清理 */
function isRetiredPracticeFullRule(rule: Record<string, unknown>): boolean {
  if (rule.id === RULE_IDS.practiceFull) return true;
  return rule.sourceRuleId === RULE_IDS.practiceFull;
}

function upgradeRuleContainer(container: Record<string, unknown>): {
  rules: Record<string, unknown>[];
  ruleModelVersion: typeof RULE_MODEL_VERSION;
} {
  const rawRules: Record<string, unknown>[] = Array.isArray(container.rules)
    ? container.rules.filter(isRecord)
    : [];

  if (!isLegacyRuleContainer(container)) {
    // v2 → v3：仅清理练习满分通用规则与班级副本，其他规则/班级排序与历史批次保持原样
    return {
      rules: rawRules.filter((rule) => !isRetiredPracticeFullRule(rule)),
      ruleModelVersion: RULE_MODEL_VERSION,
    };
  }

  const rawClasses: Record<string, unknown>[] = Array.isArray(container.classes)
    ? container.classes.filter(isRecord)
    : [];

  const allClassIds = new Set<ID>();
  const activeClassIds: ID[] = [];
  for (const item of rawClasses) {
    const id = idOf(item);
    if (id === null) continue;
    allClassIds.add(id);
    if (item.archived !== true) activeClassIds.push(id);
  }

  // 通用规则库：旧 scope='all' 且未 archived；archived=true 与已移除的 practice_full 清理出通用库（历史批次含快照不受影响）
  const libraryActive = rawRules.filter(
    (rule) => rule.scope === 'all' && rule.archived !== true && !isRetiredPracticeFullRule(rule),
  );
  const libraryClones = libraryActive.map(cloneWithoutArchived);
  const activeLibraryIds = new Set<ID>();
  for (const rule of libraryActive) {
    if (typeof rule.id === 'string' && rule.id !== '') activeLibraryIds.add(rule.id);
  }

  // 保留新结构班级规则，以及旧快照中的班级专属规则（scope=classId 且未 archived）
  // 若班级规则来源的通用规则已被清理/不存在，则同步移除（与通用库删除语义一致）
  const preservedClassRules: Record<string, unknown>[] = [];
  const seenRuleIds = new Set<string>();
  for (const rule of rawRules) {
    if (typeof rule.id === 'string' && rule.id !== '') seenRuleIds.add(rule.id);
  }
  for (const rule of rawRules) {
    if (rule.scope === 'all' || rule.archived === true) continue;
    if (isRetiredPracticeFullRule(rule)) continue;
    if (typeof rule.scope !== 'string' || !allClassIds.has(rule.scope)) continue;
    const sourceId = rule.sourceRuleId;
    if (
      typeof sourceId === 'string' &&
      sourceId !== '' &&
      !activeLibraryIds.has(sourceId)
    ) {
      continue;
    }
    preservedClassRules.push(cloneWithoutArchived(rule));
  }

  const classHasNewCopies = (classId: ID): boolean => {
    return rawRules.some(
      (rule) =>
        rule.scope === classId &&
        rule.archived !== true &&
        typeof rule.sourceRuleId === 'string' &&
        rule.sourceRuleId !== '' &&
        activeLibraryIds.has(rule.sourceRuleId),
    );
  };

  const generatedClassRules: Record<string, unknown>[] = [];
  for (const classId of activeClassIds) {
    if (classHasNewCopies(classId)) continue;
    for (const libraryRule of libraryActive) {
      const libraryId = typeof libraryRule.id === 'string' ? libraryRule.id : '';
      if (libraryId === '') continue;
      const copy = cloneWithoutArchived(libraryRule);
      const baseId = `cr_${classId}_${libraryId}`;
      let nextId = baseId;
      let suffix = 2;
      while (seenRuleIds.has(nextId)) {
        nextId = `${baseId}_${suffix}`;
        suffix += 1;
      }
      seenRuleIds.add(nextId);
      copy.id = nextId;
      copy.scope = classId;
      copy.sourceRuleId = libraryId;
      generatedClassRules.push(copy);
    }
  }

  return {
    rules: [...libraryClones, ...preservedClassRules, ...generatedClassRules],
    ruleModelVersion: RULE_MODEL_VERSION,
  };
}

function isLegacyRuleContainer(container: Record<string, unknown>): boolean {
  if (!Array.isArray(container.rules)) return false;
  const hasArchived = container.rules.some((rule) => isRecord(rule) && hasOwn(rule, 'archived'));
  if (hasArchived) return true;
  const version = container.ruleModelVersion;
  return typeof version !== 'number' || version < 2;
}

function needsRuleModelUpgrade(container: Record<string, unknown>): boolean {
  if (!Array.isArray(container.rules)) return false;
  if (isLegacyRuleContainer(container)) return true;
  if (container.ruleModelVersion !== RULE_MODEL_VERSION) return true;
  return container.rules.some((rule) => isRecord(rule) && isRetiredPracticeFullRule(rule));
}

export interface RuleModelUpgradeResult {
  value: unknown;
  migrated: boolean;
}

/**
 * 将旧快照（以及归档快照）升级到规则模型 v3：
 *  - 旧版（无 ruleModelVersion 或含 archived 字段）：archived=true 的规则清理出通用库/班级库，
 *    每个在用班级初始化规则副本（旧 scope=classId 规则直接保留在该班），批次历史不动；
 *  - v2 → v3：仅移除练习满分（rule.practice_full）通用规则及其班级副本，其他规则与班级规则不变；
 *  - 清理后 ruleModelVersion=3；已是最新结构且无练习满分残留的快照原样返回（迁移幂等）。
 */
export function upgradeSnapshotRuleModel(raw: unknown): RuleModelUpgradeResult {
  if (!isRecord(raw)) return { value: raw, migrated: false };
  let migrated = false;
  let top: Record<string, unknown> = raw;

  if (needsRuleModelUpgrade(raw)) {
    const upgraded = upgradeRuleContainer(raw);
    top = { ...raw, ...upgraded };
    migrated = true;
  }

  if (Array.isArray(top.archives)) {
    let archivesChanged = false;
    const nextArchives = top.archives.map((archive) => {
      if (!isRecord(archive) || !isRecord(archive.snapshot)) return archive;
      const archivedSnapshot = archive.snapshot;
      if (!needsRuleModelUpgrade(archivedSnapshot)) return archive;
      const upgraded = upgradeRuleContainer(archivedSnapshot);
      archivesChanged = true;
      return { ...archive, snapshot: { ...archivedSnapshot, ...upgraded } };
    });
    if (archivesChanged) {
      top = { ...top, archives: nextArchives };
      migrated = true;
    }
  }

  return { value: top, migrated };
}
