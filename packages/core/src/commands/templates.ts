/**
 * 列策略记忆（FeedbackTemplate）与图片哈希语义标签（ImageLabel）。
 */
import { COLUMN_POLICY_KINDS, IMAGE_LABEL_VALUES } from '../constants';
import { normalizeCellText, normalizeHeader } from '../policies';
import type { ColumnPolicyKind, FeedbackTemplate, ID, ImageLabelValue, Snapshot, TemplateColumn } from '../types';
import { fail, findClass, isRecord, ok } from './helpers';
import type {
  CommandContext,
  CommandOutcome,
  ImageLabelCommand,
  ImageLabelData,
  TemplateData,
  TemplateDeleteCommand,
  TemplateSaveCommand,
  TemplateSaveInput,
} from './types';

const POLICY_KIND_SET: ReadonlySet<string> = new Set(COLUMN_POLICY_KINDS);
const IMAGE_LABEL_SET: ReadonlySet<string> = new Set(IMAGE_LABEL_VALUES);

/** 校验并规范化模板列（按 normalized 去重，后者覆盖前者） */
export function normalizeTemplateColumns(
  columns: unknown,
): { ok: true; value: TemplateColumn[] } | { ok: false; message: string } {
  if (!Array.isArray(columns)) return { ok: false, message: '模板列必须为数组' };
  const byNormalized = new Map<string, TemplateColumn>();
  for (const raw of columns) {
    if (!isRecord(raw)) return { ok: false, message: '模板列格式不正确' };
    const name = typeof raw.name === 'string' ? normalizeCellText(raw.name) : '';
    const policy = raw.policy;
    if (typeof policy !== 'string' || !POLICY_KIND_SET.has(policy)) {
      return { ok: false, message: `列「${name || '?'}」的列策略不合法` };
    }
    const normalizedSource = typeof raw.normalized === 'string' && raw.normalized !== '' ? raw.normalized : name;
    const normalized = normalizeHeader(normalizedSource);
    if (normalized === '') return { ok: false, message: '模板列缺少列名' };
    byNormalized.set(normalized, {
      normalized,
      name: name === '' ? normalized : name,
      policy: policy as ColumnPolicyKind,
    });
  }
  return { ok: true, value: [...byNormalized.values()] };
}

function validateTemplateInput(
  draft: Snapshot,
  input: TemplateSaveInput,
): { ok: true; name: string; classId: ID | null; columns: TemplateColumn[] } | { ok: false; code: 'INVALID' | 'NOT_FOUND'; message: string } {
  if (!isRecord(input)) return { ok: false, code: 'INVALID', message: '模板内容格式不正确' };
  const name = typeof input.name === 'string' ? normalizeCellText(input.name) : '';
  if (name === '') return { ok: false, code: 'INVALID', message: '模板名称不能为空' };
  const classId = input.classId ?? null;
  if (classId !== null) {
    if (typeof classId !== 'string' || !findClass(draft, classId)) {
      return { ok: false, code: 'NOT_FOUND', message: '模板指向的班级不存在' };
    }
  }
  const columns = normalizeTemplateColumns(input.columns);
  if (!columns.ok) return { ok: false, code: 'INVALID', message: columns.message };
  return { ok: true, name, classId, columns: columns.value };
}

/** 保存（新建或更新）列策略记忆；import.apply 也复用此函数 */
export function applyTemplateUpsert(
  draft: Snapshot,
  input: TemplateSaveInput,
  ctx: CommandContext,
): CommandOutcome<TemplateData> {
  const validated = validateTemplateInput(draft, input);
  if (!validated.ok) return fail(validated.code, validated.message);

  const providedId = typeof input.id === 'string' ? input.id.trim() : '';
  if (providedId !== '') {
    const existing = draft.templates.find((item) => item.id === providedId);
    if (existing) {
      existing.name = validated.name;
      existing.classId = validated.classId;
      existing.columns = validated.columns;
      existing.updatedAt = ctx.now;
      existing.lastUsedAt = ctx.now;
      return ok({ templateId: existing.id });
    }
  }

  const templateId = providedId !== '' ? providedId : ctx.newId('tpl');
  const template: FeedbackTemplate = {
    id: templateId,
    name: validated.name,
    classId: validated.classId,
    columns: validated.columns,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    lastUsedAt: ctx.now,
  };
  draft.templates.push(template);
  return ok({ templateId });
}

export function templateSave(
  draft: Snapshot,
  cmd: TemplateSaveCommand,
  ctx: CommandContext,
): CommandOutcome<TemplateData> {
  return applyTemplateUpsert(draft, cmd.template, ctx);
}

export function templateDelete(
  draft: Snapshot,
  cmd: TemplateDeleteCommand,
  ctx: CommandContext,
): CommandOutcome<TemplateData> {
  const index = draft.templates.findIndex((item) => item.id === cmd.templateId);
  if (index < 0) return fail('NOT_FOUND', '模板不存在');
  draft.templates.splice(index, 1);
  void ctx;
  return ok({ templateId: cmd.templateId });
}

/** 写入/更新图片哈希语义标签；import.apply 也复用此函数 */
export function applyImageLabel(
  draft: Snapshot,
  hash: unknown,
  label: unknown,
  note: unknown,
  ctx: CommandContext,
): CommandOutcome<ImageLabelData> {
  if (typeof hash !== 'string' || hash.trim() === '') return fail('INVALID', '图片哈希不能为空');
  if (typeof label !== 'string' || !IMAGE_LABEL_SET.has(label)) {
    return fail('INVALID', '图片标签只能为 done / not_done / absent / na / ignore');
  }
  if (note !== undefined && typeof note !== 'string') return fail('INVALID', '备注必须为文本');
  const cleanHash = hash.trim();
  const cleanNote = typeof note === 'string' ? normalizeCellText(note) : undefined;
  const existing = draft.imageLibrary.find((item) => item.hash === cleanHash);
  if (existing) {
    existing.label = label as ImageLabelValue;
    if (cleanNote !== undefined) {
      if (cleanNote === '') delete existing.note;
      else existing.note = cleanNote;
    }
    return ok({ hash: cleanHash });
  }
  draft.imageLibrary.push({
    hash: cleanHash,
    label: label as ImageLabelValue,
    firstSeenAt: ctx.now,
    ...(cleanNote !== undefined && cleanNote !== '' ? { note: cleanNote } : {}),
  });
  return ok({ hash: cleanHash });
}

export function imageLabel(
  draft: Snapshot,
  cmd: ImageLabelCommand,
  ctx: CommandContext,
): CommandOutcome<ImageLabelData> {
  return applyImageLabel(draft, cmd.hash, cmd.label, cmd.note, ctx);
}
