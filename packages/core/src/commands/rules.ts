/**
 * 规则库命令：
 *  - 通用规则库（snapshot.rules 中 scope='all'）：设置中维护，作为各班可选模板；
 *    rule.add / rule.update / rule.delete / rule.reorder / rule.resetDefaults 均作用于通用规则库；
 *    取消停用（archived）：删除为物理删除，并同步移除各班中来源为该通用规则的班级规则；
 *  - 班级独立规则库（scope=classId）：
 *    classRule.add（从通用库选用当前内容副本）/ classRule.update / classRule.remove / classRule.reorder；
 *    班级内编辑只影响该班，不随通用库后续编辑变化；历史批次只保存 ruleId/ruleName 快照，不受删除影响。
 */
import { createDefaultRules } from '../constants';
import type { ID, Rule, Snapshot } from '../types';
import {
  createClassRuleCopy,
  fail,
  findActiveClass,
  findClass,
  isRecord,
  nameKey,
  nextSortOrder,
  normalizeName,
  ok,
  validateManual,
} from './helpers';
import type {
  ClassRuleAddCommand,
  ClassRuleData,
  ClassRuleRemoveCommand,
  ClassRuleRemoveData,
  ClassRuleReorderCommand,
  ClassRuleReorderData,
  ClassRuleUpdateCommand,
  CommandContext,
  CommandOutcome,
  RuleAddCommand,
  RuleData,
  RuleDeleteCommand,
  RuleDeleteData,
  RuleReorderCommand,
  RuleResetData,
  RuleResetDefaultsCommand,
  RuleUpdateCommand,
} from './types';

function cleanAliases(raw: unknown): { ok: true; value: string[] } | { ok: false; message: string } {
  if (raw === undefined) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, message: 'aliases 必须为字符串数组' };
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return { ok: false, message: 'aliases 必须为字符串数组' };
    const text = normalizeName(item);
    if (text !== '' && !result.includes(text)) result.push(text);
  }
  return { ok: true, value: result };
}

function validateScope(draft: Snapshot, scope: unknown): { ok: true; value: 'all' | ID } | { ok: false; message: string } {
  if (scope === 'all') return { ok: true, value: 'all' };
  if (typeof scope === 'string' && scope.trim() !== '') {
    if (!findClass(draft, scope)) return { ok: false, message: `规则范围指向的班级不存在（${scope}）` };
    return { ok: true, value: scope };
  }
  return { ok: false, message: '规则范围只能为 all 或存在的班级 id' };
}

/** 校验规则对象整体（通用库与班级规则共用）；返回规范化后的副本 */
function validateRule(
  draft: Snapshot,
  rule: Rule,
  selfId: ID | null,
): { ok: true; value: Rule } | { ok: false; code: 'INVALID' | 'DUPLICATE'; message: string } {
  const name = normalizeName(rule.name);
  if (name === '') return { ok: false, code: 'INVALID', message: '规则名称不能为空' };
  const category = normalizeName(rule.category);
  if (category === '') return { ok: false, code: 'INVALID', message: '规则分类不能为空' };

  const scope = validateScope(draft, rule.scope);
  if (!scope.ok) return { ok: false, code: 'INVALID', message: scope.message };

  // 同库重名：通用库内唯一 / 同一班级库内唯一；不同班级允许同名
  const duplicate = draft.rules.some(
    (item) =>
      item.id !== selfId &&
      item.scope === scope.value &&
      item.archived !== true &&
      nameKey(item.name) === nameKey(name),
  );
  if (duplicate) return { ok: false, code: 'DUPLICATE', message: `规则「${name}」已存在` };

  const manual = validateManual(rule.manual);
  if (!manual.ok) return { ok: false, code: 'INVALID', message: manual.message };

  const aliases = cleanAliases(rule.aliases);
  if (!aliases.ok) return { ok: false, code: 'INVALID', message: aliases.message };

  if (typeof rule.autoImport !== 'boolean') return { ok: false, code: 'INVALID', message: 'autoImport 必须为布尔值' };
  if (rule.autoImport && manual.value === null) {
    return { ok: false, code: 'INVALID', message: '自动导入规则必须配置 manual 分值（方向 + 1–100 整数）' };
  }
  if (!Number.isFinite(rule.sortOrder)) return { ok: false, code: 'INVALID', message: '排序值必须为数字' };

  const value: Rule = {
    id: rule.id,
    name,
    aliases: aliases.value,
    category,
    scope: scope.value,
    manual: manual.value,
    autoImport: rule.autoImport,
    ...(scope.value !== 'all' && typeof rule.sourceRuleId === 'string' && rule.sourceRuleId !== ''
      ? { sourceRuleId: rule.sourceRuleId }
      : {}),
    sortOrder: Math.trunc(rule.sortOrder),
  };
  return { ok: true, value };
}

function isLibraryRuleOf(rule: Rule): boolean {
  return rule.scope === 'all';
}

// ---------------------------------------------------------------------------
// 通用规则库命令
// ---------------------------------------------------------------------------

export function ruleAdd(draft: Snapshot, cmd: RuleAddCommand, ctx: CommandContext): CommandOutcome<RuleData> {
  if (!isRecord(cmd.rule)) return fail('INVALID', '规则内容格式不正确');
  const input = cmd.rule;
  if (input.scope !== undefined && input.scope !== 'all') {
    return fail('INVALID', '通用规则库规则 scope 只能为 all；请使用 classRule.add 加入班级');
  }
  const id = typeof input.id === 'string' && input.id.trim() !== '' ? input.id.trim() : ctx.newId('rule');
  if (draft.rules.some((item) => item.id === id)) return fail('DUPLICATE', `规则 id「${id}」已存在`);

  const libraryOnly = draft.rules.filter(isLibraryRuleOf);
  const candidate: Rule = {
    id,
    name: typeof input.name === 'string' ? input.name : '',
    aliases: Array.isArray(input.aliases) ? input.aliases : [],
    category: typeof input.category === 'string' ? input.category : '',
    scope: 'all',
    manual: input.manual ?? null,
    autoImport: input.autoImport ?? false,
    sortOrder: input.sortOrder ?? nextSortOrder(libraryOnly),
  };
  const validated = validateRule(draft, candidate, null);
  if (!validated.ok) return fail(validated.code, validated.message);

  draft.rules.push(validated.value);
  return ok({ ruleId: id });
}

export function ruleUpdate(
  draft: Snapshot,
  cmd: RuleUpdateCommand,
  ctx: CommandContext,
): CommandOutcome<RuleData> {
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId && item.scope === 'all');
  if (index < 0) return fail('NOT_FOUND', '通用规则不存在');
  const current = draft.rules[index]!;
  const patch = cmd.patch ?? {};
  if (patch.archived !== undefined) {
    return fail('INVALID', '停用功能已取消；如需从通用规则库移除请使用删除');
  }
  if (patch.scope !== undefined && patch.scope !== 'all') {
    return fail('INVALID', '通用规则库规则 scope 只能为 all');
  }

  const merged: Rule = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.manual !== undefined ? { manual: patch.manual } : {}),
    ...(patch.autoImport !== undefined ? { autoImport: patch.autoImport } : {}),
    ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
    scope: 'all',
  };
  delete merged.archived;
  delete merged.sourceRuleId;
  const validated = validateRule(draft, merged, current.id);
  if (!validated.ok) return fail(validated.code, validated.message);

  draft.rules[index] = validated.value;
  void ctx;
  return ok({ ruleId: current.id });
}

export function ruleDelete(
  draft: Snapshot,
  cmd: RuleDeleteCommand,
  ctx: CommandContext,
): CommandOutcome<RuleDeleteData> {
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId && item.scope === 'all');
  if (index < 0) return fail('NOT_FOUND', '通用规则不存在');
  const ruleId = draft.rules[index]!.id;
  draft.rules.splice(index, 1);

  // 同步移除各班中来源为该通用规则的班级规则；历史批次快照不受影响
  const removedClassRuleIds: ID[] = [];
  const affected = new Set<ID>();
  for (let i = draft.rules.length - 1; i >= 0; i -= 1) {
    const item = draft.rules[i]!;
    if (item.scope !== 'all' && item.sourceRuleId === ruleId) {
      removedClassRuleIds.push(item.id);
      affected.add(item.scope);
      draft.rules.splice(i, 1);
    }
  }
  removedClassRuleIds.reverse();
  void ctx;
  return ok({
    ruleId,
    archived: false,
    removedClassRuleIds,
    affectedClassIds: [...affected],
  });
}

export function ruleReorder(
  draft: Snapshot,
  cmd: RuleReorderCommand,
  ctx: CommandContext,
): CommandOutcome<{ ruleIds: string[] }> {
  const orderedIds = Array.isArray(cmd.orderedIds) ? cmd.orderedIds : [];
  if (new Set(orderedIds).size !== orderedIds.length) return fail('INVALID', '排序名单中存在重复规则');
  const library = draft.rules.filter(isLibraryRuleOf);
  const existing = new Map(library.map((rule) => [rule.id, rule] as const));
  for (const id of orderedIds) {
    if (!existing.has(id)) return fail('NOT_FOUND', `通用规则不存在（${id}）`);
  }
  const listed = new Set(orderedIds);
  const rest = library
    .filter((rule) => !listed.has(rule.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const finalIds = [...orderedIds, ...rest.map((rule) => rule.id)];
  finalIds.forEach((id, index) => {
    const rule = existing.get(id) as Rule;
    rule.sortOrder = index + 1;
  });
  void ctx;
  return ok({ ruleIds: finalIds });
}

export function ruleResetDefaults(
  draft: Snapshot,
  cmd: RuleResetDefaultsCommand,
  ctx: CommandContext,
): CommandOutcome<RuleResetData> {
  const defaults = createDefaultRules();
  const defaultIds = new Set(defaults.map((rule) => rule.id));
  const customLibrary = draft.rules.filter((rule) => rule.scope === 'all' && !defaultIds.has(rule.id));
  const removedSourceIds = new Set(customLibrary.map((rule) => rule.id));
  const removedCustom = customLibrary.length;

  const keptClassRules: Rule[] = [];
  let removedClassRules = 0;
  for (const rule of draft.rules) {
    if (rule.scope === 'all') continue;
    if (rule.sourceRuleId !== undefined && removedSourceIds.has(rule.sourceRuleId)) {
      removedClassRules += 1;
      continue;
    }
    keptClassRules.push(rule);
  }

  draft.rules = [...defaults, ...keptClassRules];
  void cmd;
  void ctx;
  return ok({
    removedCustom,
    archivedCustom: 0,
    removedClassRules,
    total: draft.rules.length,
  });
}

// ---------------------------------------------------------------------------
// 班级独立规则库命令
// ---------------------------------------------------------------------------

export function classRuleAdd(
  draft: Snapshot,
  cmd: ClassRuleAddCommand,
  ctx: CommandContext,
): CommandOutcome<ClassRuleData> {
  const classId = cmd.classId;
  if (typeof classId !== 'string' || !findActiveClass(draft, classId)) {
    return fail('NOT_FOUND', '班级不存在或已删除');
  }
  const source = draft.rules.find((item) => item.id === cmd.libraryRuleId && item.scope === 'all');
  if (!source) return fail('NOT_FOUND', '通用规则不存在');
  if (!source.manual || !source.manual.enabled) {
    return fail('INVALID', `通用规则「${source.name}」未开启手动加减分，不能加入班级规则库`);
  }

  const classRules = draft.rules.filter((item) => item.scope === classId);
  if (classRules.some((item) => item.sourceRuleId === source.id)) {
    return fail('DUPLICATE', `通用规则「${source.name}」已在本班规则库中`);
  }

  const requestedId = typeof cmd.id === 'string' ? cmd.id.trim() : '';
  const id = requestedId !== '' ? requestedId : ctx.newId('rule');
  if (draft.rules.some((item) => item.id === id)) {
    return fail('DUPLICATE', `规则 id「${id}」已存在`);
  }

  const candidate = createClassRuleCopy(source, classId, id, nextSortOrder(classRules));
  const validated = validateRule(draft, candidate, null);
  if (!validated.ok) return fail(validated.code, validated.message);

  draft.rules.push(validated.value);
  return ok({ ruleId: id, classId, sourceRuleId: source.id });
}

export function classRuleUpdate(
  draft: Snapshot,
  cmd: ClassRuleUpdateCommand,
  ctx: CommandContext,
): CommandOutcome<ClassRuleData> {
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId && item.scope !== 'all');
  if (index < 0) return fail('NOT_FOUND', '班级规则不存在');
  const current = draft.rules[index]!;
  const targetClass = findActiveClass(draft, current.scope);
  if (!targetClass) return fail('NOT_FOUND', '班级不存在或已删除');

  const patch: ClassRuleUpdateCommand['patch'] = cmd.patch ?? {};
  if ('scope' in patch || 'archived' in patch || 'sourceRuleId' in patch || 'id' in patch) {
    return fail('INVALID', '不能修改班级规则的 id / 范围 / 来源');
  }

  const merged: Rule = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.manual !== undefined ? { manual: patch.manual } : {}),
    ...(patch.autoImport !== undefined ? { autoImport: patch.autoImport } : {}),
    ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
  };
  delete merged.archived;
  const validated = validateRule(draft, merged, current.id);
  if (!validated.ok) return fail(validated.code, validated.message);

  draft.rules[index] = validated.value;
  void ctx;
  return ok({
    ruleId: current.id,
    classId: current.scope,
    sourceRuleId: typeof current.sourceRuleId === 'string' ? current.sourceRuleId : '',
  });
}

export function classRuleRemove(
  draft: Snapshot,
  cmd: ClassRuleRemoveCommand,
  ctx: CommandContext,
): CommandOutcome<ClassRuleRemoveData> {
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId && item.scope !== 'all');
  if (index < 0) return fail('NOT_FOUND', '班级规则不存在');
  const rule = draft.rules[index]!;
  const classId = rule.scope;
  draft.rules.splice(index, 1);
  void ctx;
  return ok({ ruleId: rule.id, classId });
}

export function classRuleReorder(
  draft: Snapshot,
  cmd: ClassRuleReorderCommand,
  ctx: CommandContext,
): CommandOutcome<ClassRuleReorderData> {
  if (typeof cmd.classId !== 'string' || !findActiveClass(draft, cmd.classId)) {
    return fail('NOT_FOUND', '班级不存在或已删除');
  }
  const orderedIds = Array.isArray(cmd.orderedIds) ? cmd.orderedIds : [];
  if (new Set(orderedIds).size !== orderedIds.length) return fail('INVALID', '排序名单中存在重复规则');
  const classRules = draft.rules.filter((item) => item.scope === cmd.classId);
  const existing = new Map(classRules.map((rule) => [rule.id, rule] as const));
  for (const id of orderedIds) {
    if (!existing.has(id)) return fail('NOT_FOUND', `班级规则不存在（${id}）`);
  }
  const listed = new Set(orderedIds);
  const rest = classRules
    .filter((rule) => !listed.has(rule.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const finalIds = [...orderedIds, ...rest.map((rule) => rule.id)];
  finalIds.forEach((id, index) => {
    const rule = existing.get(id) as Rule;
    rule.sortOrder = index + 1;
  });
  void ctx;
  return ok({ ruleIds: finalIds });
}
