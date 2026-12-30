/**
 * 规则库命令（清单 6.3 / 6.6）
 * - 默认 15 条规则固定 id；自动导入始终按固定 id 找规则，改名/改分值不影响；
 * - 被批次引用过的规则、以及 15 条固定自动规则：delete 仅转为 archived=true（停用），不物理删除；
 * - rule.resetDefaults：恢复默认 15 条（含分值/名称/分类/排序/启用），未被引用的自定义规则删除，
 *   被引用的自定义规则保留并停用、排在默认规则之后。
 */
import { DEFAULT_RULE_ID_SET, createDefaultRules } from '../constants';
import type { Rule, Snapshot } from '../types';
import {
  collectReferencedRuleIds,
  fail,
  findClass,
  isRecord,
  nameKey,
  nextSortOrder,
  normalizeName,
  ok,
  validateManual,
} from './helpers';
import type {
  CommandContext,
  CommandOutcome,
  RuleAddCommand,
  RuleData,
  RuleDeleteCommand,
  RuleDeleteData,
  RuleReorderCommand,
  RuleResetDefaultsCommand,
  RuleResetData,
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

function validateScope(draft: Snapshot, scope: unknown): { ok: true; value: 'all' | string } | { ok: false; message: string } {
  if (scope === 'all') return { ok: true, value: 'all' };
  if (typeof scope === 'string' && scope.trim() !== '') {
    if (!findClass(draft, scope)) return { ok: false, message: `规则范围指向的班级不存在（${scope}）` };
    return { ok: true, value: scope };
  }
  return { ok: false, message: '规则范围只能为 all 或存在的班级 id' };
}

/** 校验规则对象整体（新增与更新共用）；返回规范化后的副本 */
function validateRule(
  draft: Snapshot,
  rule: Rule,
  selfId: string | null,
): { ok: true; value: Rule } | { ok: false; code: 'INVALID' | 'DUPLICATE'; message: string } {
  const name = normalizeName(rule.name);
  if (name === '') return { ok: false, code: 'INVALID', message: '规则名称不能为空' };
  const category = normalizeName(rule.category);
  if (category === '') return { ok: false, code: 'INVALID', message: '规则分类不能为空' };
  const duplicate = draft.rules.some(
    (item) => item.id !== selfId && item.archived !== true && nameKey(item.name) === nameKey(name),
  );
  if (duplicate) return { ok: false, code: 'DUPLICATE', message: `规则「${name}」已存在` };

  const scope = validateScope(draft, rule.scope);
  if (!scope.ok) return { ok: false, code: 'INVALID', message: scope.message };

  const manual = validateManual(rule.manual);
  if (!manual.ok) return { ok: false, code: 'INVALID', message: manual.message };

  const aliases = cleanAliases(rule.aliases);
  if (!aliases.ok) return { ok: false, code: 'INVALID', message: aliases.message };

  if (typeof rule.autoImport !== 'boolean') return { ok: false, code: 'INVALID', message: 'autoImport 必须为布尔值' };
  if (rule.autoImport && manual.value === null) {
    return { ok: false, code: 'INVALID', message: '自动导入规则必须配置 manual 分值（方向 + 1–100 整数）' };
  }
  if (typeof rule.archived !== 'boolean') return { ok: false, code: 'INVALID', message: 'archived 必须为布尔值' };
  if (!Number.isFinite(rule.sortOrder)) return { ok: false, code: 'INVALID', message: '排序值必须为数字' };

  return {
    ok: true,
    value: {
      id: rule.id,
      name,
      aliases: aliases.value,
      category,
      scope: scope.value,
      manual: manual.value,
      autoImport: rule.autoImport,
      archived: rule.archived,
      sortOrder: Math.trunc(rule.sortOrder),
    },
  };
}

export function ruleAdd(draft: Snapshot, cmd: RuleAddCommand, ctx: CommandContext): CommandOutcome<RuleData> {
  if (!isRecord(cmd.rule)) return fail('INVALID', '规则内容格式不正确');
  const input = cmd.rule;
  const id = typeof input.id === 'string' && input.id.trim() !== '' ? input.id.trim() : ctx.newId('rule');
  if (draft.rules.some((item) => item.id === id)) return fail('DUPLICATE', `规则 id「${id}」已存在`);

  const candidate: Rule = {
    id,
    name: typeof input.name === 'string' ? input.name : '',
    aliases: Array.isArray(input.aliases) ? input.aliases : [],
    category: typeof input.category === 'string' ? input.category : '',
    scope: input.scope ?? 'all',
    manual: input.manual ?? null,
    autoImport: input.autoImport ?? false,
    archived: false,
    sortOrder: input.sortOrder ?? nextSortOrder(draft.rules),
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
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId);
  if (index < 0) return fail('NOT_FOUND', '规则不存在');
  const current = draft.rules[index]!;
  const patch: RuleUpdateCommand['patch'] = cmd.patch ?? {};

  const merged: Rule = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.scope !== undefined ? { scope: patch.scope } : {}),
    ...(patch.manual !== undefined ? { manual: patch.manual } : {}),
    ...(patch.autoImport !== undefined ? { autoImport: patch.autoImport } : {}),
    ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
    ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
  };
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
  const index = draft.rules.findIndex((item) => item.id === cmd.ruleId);
  if (index < 0) return fail('NOT_FOUND', '规则不存在');
  const rule = draft.rules[index]!;

  const referenced = collectReferencedRuleIds(draft).has(rule.id) || DEFAULT_RULE_ID_SET.has(rule.id);
  if (referenced) {
    rule.archived = true;
    return ok({ ruleId: rule.id, archived: true });
  }
  draft.rules.splice(index, 1);
  void ctx;
  return ok({ ruleId: cmd.ruleId, archived: false });
}

export function ruleReorder(
  draft: Snapshot,
  cmd: RuleReorderCommand,
  ctx: CommandContext,
): CommandOutcome<{ ruleIds: string[] }> {
  const orderedIds = Array.isArray(cmd.orderedIds) ? cmd.orderedIds : [];
  if (new Set(orderedIds).size !== orderedIds.length) return fail('INVALID', '排序名单中存在重复规则');
  const existing = new Map(draft.rules.map((rule) => [rule.id, rule] as const));
  for (const id of orderedIds) {
    if (!existing.has(id)) return fail('NOT_FOUND', `规则不存在（${id}）`);
  }
  const listed = new Set(orderedIds);
  const rest = draft.rules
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
  const referenced = collectReferencedRuleIds(draft);

  const keptCustom: Rule[] = [];
  let removedCustom = 0;
  let archivedCustom = 0;
  for (const rule of draft.rules) {
    if (defaultIds.has(rule.id)) continue;
    if (referenced.has(rule.id)) {
      keptCustom.push({ ...rule, archived: true, sortOrder: defaults.length + keptCustom.length + 1 });
      archivedCustom += 1;
    } else {
      removedCustom += 1;
    }
  }

  draft.rules = [...defaults, ...keptCustom];
  void cmd;
  void ctx;
  return ok({ removedCustom, archivedCustom, total: draft.rules.length });
}
