/**
 * zod 校验：快照、备份、设备本地元数据与不变量检查（清单 5.3）。
 */
import { z } from 'zod';
import {
  APP_ID,
  BOARD_POLL_MAX,
  BOARD_POLL_MIN,
  COLUMN_POLICY_KINDS,
  IMAGE_LABEL_VALUES,
  LEVEL_COUNT,
  RULE_MODEL_VERSION,
  RULE_POINTS_MAX,
  RULE_POINTS_MIN,
  SCHEMA_VERSION,
} from './constants';
import { normalizeCellText, normalizeHeader } from './policies';
import { upgradeSnapshotRuleModel } from './rule-model';
import type { Snapshot } from './types';

// ---------------------------------------------------------------------------
// 基础 schema
// ---------------------------------------------------------------------------

export const idSchema = z.string().min(1);
export const isoDateTimeSchema = z.string().min(1);
export const localDateSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, '日期格式应为 YYYY-MM-DD');

export const deviceRefSchema = z.object({
  deviceId: z.string(),
  deviceName: z.string(),
});

export const termInfoSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  startedAt: localDateSchema,
});

export const classRoomSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  sortOrder: z.number().int(),
  createdAt: isoDateTimeSchema,
  archived: z.boolean().optional(),
});

export const studentSchema = z.object({
  id: idSchema,
  classId: idSchema,
  englishName: z.string().min(1),
  chineseName: z.string().optional(),
  studentNo: z.string().optional(),
  petId: z.string(),
  growth: z.number().int().min(0),
  sortOrder: z.number().int(),
  active: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const ruleManualSchema = z.object({
  enabled: z.boolean(),
  direction: z.enum(['add', 'deduct']),
  points: z.number().int().min(RULE_POINTS_MIN).max(RULE_POINTS_MAX),
});

export const ruleSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    aliases: z.array(z.string()),
    category: z.string().min(1),
    scope: z.string().min(1),
    manual: ruleManualSchema.nullable(),
    autoImport: z.boolean(),
    sourceRuleId: idSchema.optional(),
    sortOrder: z.number().int(),
  })
  .refine((rule) => !(rule.autoImport && rule.manual === null), {
    message: '自动导入规则必须配置 manual 分值',
    path: ['manual'],
  });

export const columnPolicyKindSchema = z.enum(COLUMN_POLICY_KINDS as [string, ...string[]]);

export const templateColumnSchema = z.object({
  normalized: z.string().min(1),
  name: z.string().min(1),
  policy: columnPolicyKindSchema,
});

export const feedbackTemplateSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  classId: idSchema.nullable(),
  columns: z.array(templateColumnSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  lastUsedAt: isoDateTimeSchema,
});

export const imageLabelSchema = z.object({
  hash: z.string().min(1),
  label: z.enum(IMAGE_LABEL_VALUES as [string, ...string[]]),
  firstSeenAt: isoDateTimeSchema,
  note: z.string().optional(),
});

export const importSourceSchema = z.object({
  fileName: z.string(),
  sheetName: z.string(),
  title: z.string(),
  templateId: idSchema.nullable(),
  lessonNo: z.number().int().min(1).max(999),
  lessonDate: localDateSchema.nullable(),
  parsedAt: isoDateTimeSchema,
  sourceHash: z.string().min(1),
  hiddenSkipped: z.array(z.string()),
  hiddenIncluded: z.boolean(),
  totalRows: z.number().int().min(0),
  unmatchedIgnored: z.array(z.string()),
});

export const batchEffectSchema = z.object({
  ruleId: idSchema,
  ruleName: z.string(),
  points: z.number().int(),
  columnName: z.string(),
  rawText: z.string(),
});

export const batchRuleTotalSchema = z.object({
  ruleId: idSchema,
  ruleName: z.string(),
  points: z.number().int(),
});

export const batchStudentSchema = z.object({
  studentId: idSchema,
  rawName: z.string(),
  effects: z.array(batchEffectSchema),
  ruleTotals: z.array(batchRuleTotalSchema),
  requestedDelta: z.number().int(),
  appliedDelta: z.number().int(),
});

export const scoringBatchSchema = z.object({
  id: idSchema,
  kind: z.enum(['manual', 'import', 'correction']),
  classId: idSchema,
  termId: idSchema,
  title: z.string(),
  createdAt: isoDateTimeSchema,
  createdBy: deviceRefSchema,
  status: z.enum(['active', 'undone', 'superseded']),
  undoneAt: isoDateTimeSchema.optional(),
  supersededBy: idSchema.optional(),
  correctionOf: idSchema.optional(),
  source: importSourceSchema.optional(),
  ruleRefs: z.array(z.object({ ruleId: idSchema, ruleName: z.string() })),
  students: z.array(batchStudentSchema),
});

export const levelThresholdsSchema = z
  .array(z.number().int())
  .length(LEVEL_COUNT, `成长曲线必须包含 ${LEVEL_COUNT} 个阈值`)
  .refine((list) => list[0] === 0, { message: '成长曲线首项必须为 0' })
  .refine((list) => list.every((value, index) => index === 0 || value > (list[index - 1] as number)), {
    message: '成长曲线必须严格递增',
  });

export const settingsSchema = z.object({
  displayNameMode: z.enum(['english', 'chinese', 'both']),
  levelThresholds: levelThresholdsSchema,
  board: z.object({
    pollSeconds: z.number().int().min(BOARD_POLL_MIN).max(BOARD_POLL_MAX),
    pinHash: z.string().nullable(),
    pinSalt: z.string().nullable(),
  }),
  importScoring: z.object({
    dictationNotQualifiedBelow: z.number().int().min(0).max(100),
    latenessOncePerLesson: z.boolean(),
    notDoneStacksPerItem: z.boolean(),
  }),
});

export const termArchiveSnapshotSchema = z.object({
  classes: z.array(classRoomSchema),
  students: z.array(studentSchema),
  rules: z.array(ruleSchema),
  ruleModelVersion: z.literal(RULE_MODEL_VERSION).optional(),
  templates: z.array(feedbackTemplateSchema),
  imageLibrary: z.array(imageLabelSchema),
  batches: z.array(scoringBatchSchema),
  levelThresholds: levelThresholdsSchema,
});

export const termArchiveSchema = z.object({
  id: idSchema,
  name: z.string(),
  startedAt: localDateSchema,
  endedAt: localDateSchema,
  archivedAt: isoDateTimeSchema,
  summary: z.object({
    classCount: z.number().int().min(0),
    studentCount: z.number().int().min(0),
    batchCount: z.number().int().min(0),
    totalGrowth: z.number().int().min(0),
    activeBatchCount: z.number().int().min(0),
  }),
  snapshot: termArchiveSnapshotSchema,
});

export const snapshotSchema = z.preprocess(
  (input) => upgradeSnapshotRuleModel(input).value,
  z.object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    app: z.literal(APP_ID),
    revision: z.number().int().min(0),
    clientUpdatedAt: isoDateTimeSchema,
    serverUpdatedAt: isoDateTimeSchema.nullable(),
    lastModifiedBy: deviceRefSchema.nullable(),
    term: termInfoSchema,
    archives: z.array(termArchiveSchema),
    classes: z.array(classRoomSchema),
    students: z.array(studentSchema),
    rules: z.array(ruleSchema),
    ruleModelVersion: z.literal(RULE_MODEL_VERSION).optional(),
    templates: z.array(feedbackTemplateSchema),
    imageLibrary: z.array(imageLabelSchema),
    batches: z.array(scoringBatchSchema),
    settings: settingsSchema,
  }),
);

// ---------------------------------------------------------------------------
// 宠物素材包 schema（每只 8 阶段，level 1..8；与 public/pets/pets.json 对齐）
// ---------------------------------------------------------------------------

export const petStageSchema = z.object({
  level: z.number().int().min(1).max(8),
  label: z.string(),
  image: z.string().min(1),
});

export const petDefinitionSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  emoji: z.string().optional(),
  color: z.string().optional(),
  stages: z
    .array(petStageSchema)
    .length(8, '每只宠物必须有 8 个阶段（Lv.1–Lv.8）')
    .refine((stages) => stages.every((stage, index) => stage.level === index + 1), {
      message: '宠物阶段必须按 level 1..8 依次排列',
    }),
});

export const petPackSchema = z.object({
  version: z.number().int().min(1),
  pets: z.array(petDefinitionSchema),
});

// ---------------------------------------------------------------------------
// 设备本地元数据 schema
// ---------------------------------------------------------------------------

export const deviceConfigSchema = z.object({
  deviceId: z.string(),
  deviceName: z.string(),
  workerUrl: z.string(),
  syncToken: z.string(),
  autoSync: z.boolean(),
});

export const syncMetaSchema = z.object({
  etag: z.string().nullable(),
  cloudRevision: z.number().int().nullable(),
  lastSyncedHash: z.string().nullable(),
  lastSyncedAt: isoDateTimeSchema.nullable(),
  dirty: z.boolean(),
  pendingConflict: z
    .object({ cloud: snapshotSchema, etag: z.string(), detectedAt: isoDateTimeSchema })
    .nullable(),
  lastError: z
    .object({ code: z.string(), message: z.string(), at: isoDateTimeSchema })
    .nullable(),
});

export const devicePrefsSchema = z.object({
  currentClassId: z.string().nullable(),
  boardClassId: z.string().nullable(),
  lastRoute: z.string(),
  lastLessonDate: localDateSchema.optional(),
});

export const backupRecordSchema = z.object({
  id: z.number().int().optional(),
  createdAt: isoDateTimeSchema,
  reason: z.string(),
  label: z.string(),
  snapshot: snapshotSchema,
});

// ---------------------------------------------------------------------------
// 不变量检查（清单 5.3）
// ---------------------------------------------------------------------------

function findDuplicateIds(items: readonly { id: string }[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  return [...duplicates];
}

/** 校验快照不变量 I2–I7 中可静态判定的部分；返回问题列表（空 = 通过） */
export function checkSnapshotInvariants(snapshot: Snapshot): string[] {
  const problems: string[] = [];
  const push = (message: string) => problems.push(message);

  // I2：各集合 id 唯一
  const collections: [string, readonly { id: string }[]][] = [
    ['classes', snapshot.classes],
    ['students', snapshot.students],
    ['rules', snapshot.rules],
    ['templates', snapshot.templates],
    ['batches', snapshot.batches],
    ['archives', snapshot.archives],
  ];
  for (const [name, items] of collections) {
    for (const id of findDuplicateIds(items)) push(`${name} 中存在重复 id「${id}」`);
  }

  // I2：学生必须属于存在的班级
  const classIds = new Set(snapshot.classes.map((item) => item.id));
  for (const student of snapshot.students) {
    if (!classIds.has(student.classId)) {
      push(`学生「${student.englishName}」(${student.id}) 指向不存在的班级 ${student.classId}`);
    }
  }

  // 规则模型：班级规则 scope 必须指向存在的班级；通用/同班规则名称唯一（忽略大小写与全半角）
  const libraryRuleIds = new Set(
    snapshot.rules.filter((rule) => rule.scope === 'all').map((rule) => rule.id),
  );
  const ruleNameKeys = new Map<string, string>();
  for (const rule of snapshot.rules) {
    if (rule.scope !== 'all' && !classIds.has(rule.scope)) {
      push(`规则「${rule.name}」(${rule.id}) 指向不存在的班级 ${rule.scope}`);
    }
    if (rule.scope === 'all' && rule.sourceRuleId !== undefined) {
      push(`通用规则「${rule.name}」(${rule.id}) 不应设置 sourceRuleId`);
    }
    if (
      rule.scope !== 'all' &&
      rule.sourceRuleId !== undefined &&
      !libraryRuleIds.has(rule.sourceRuleId)
    ) {
      push(`班级规则「${rule.name}」(${rule.id}) 的来源通用规则不存在 ${rule.sourceRuleId}`);
    }
    const key = `${rule.scope}::${rule.name
      .normalize('NFKC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase()}`;
    const existing = ruleNameKeys.get(key);
    if (existing !== undefined) {
      push(`规则「${rule.name}」在同一规则库中重复（${existing} / ${rule.id}）`);
    } else {
      ruleNameKeys.set(key, rule.id);
    }
  }

  // I4：同班 active 学生英文名规范化后唯一
  const nameKeys = new Map<string, string>();
  for (const student of snapshot.students) {
    if (!student.active) continue;
    const key = `${student.classId}::${normalizeCellText(student.englishName).toLowerCase()}`;
    const existing = nameKeys.get(key);
    if (existing !== undefined) {
      push(`班级 ${student.classId} 中存在重名在读学生「${student.englishName}」(${existing} / ${student.id})`);
    } else {
      nameKeys.set(key, student.id);
    }
  }

  // 模板列 normalized 唯一
  for (const template of snapshot.templates) {
    const keys = new Set<string>();
    for (const column of template.columns) {
      const key = normalizeHeader(column.normalized);
      if (keys.has(key)) push(`模板「${template.name}」中列「${column.name}」重复`);
      keys.add(key);
    }
  }

  // I6：同一 (classId, termId, lessonNo) 最多一个 active 的 import/correction 批次
  const activeLessonKeys = new Set<string>();
  for (const batch of snapshot.batches) {
    if (batch.status !== 'active') continue;
    if (batch.kind !== 'import' && batch.kind !== 'correction') continue;
    if (batch.source === undefined) continue;
    const key = `${batch.classId}::${batch.termId}::${batch.source.lessonNo}`;
    if (activeLessonKeys.has(key)) push(`同班同课存在多个 active 导入批次：${key}`);
    activeLessonKeys.add(key);
  }

  // I7：ruleTotals 与 effects 按 ruleId 汇总一致；requestedDelta = Σ ruleTotals.points
  for (const batch of snapshot.batches) {
    for (const row of batch.students) {
      const totals = new Map<string, number>();
      for (const effect of row.effects) totals.set(effect.ruleId, (totals.get(effect.ruleId) ?? 0) + effect.points);
      const declared = new Map<string, number>();
      for (const total of row.ruleTotals) declared.set(total.ruleId, (declared.get(total.ruleId) ?? 0) + total.points);
      const ruleIds = new Set([...totals.keys(), ...declared.keys()]);
      for (const ruleId of ruleIds) {
        if ((totals.get(ruleId) ?? 0) !== (declared.get(ruleId) ?? 0)) {
          push(`批次 ${batch.id} 学生 ${row.studentId} 的 ruleTotals 与 effects 不一致（规则 ${ruleId}）`);
        }
      }
      const sum = row.ruleTotals.reduce((acc, item) => acc + item.points, 0);
      if (sum !== row.requestedDelta) {
        push(`批次 ${batch.id} 学生 ${row.studentId} 的 requestedDelta(${row.requestedDelta}) ≠ Σ ruleTotals(${sum})`);
      }
      if (row.requestedDelta > 0 && (row.appliedDelta < 0 || row.appliedDelta > row.requestedDelta)) {
        push(`批次 ${batch.id} 学生 ${row.studentId} 的 appliedDelta(${row.appliedDelta}) 超出 [0, requestedDelta]`);
      }
      if (row.requestedDelta < 0 && (row.appliedDelta > 0 || row.appliedDelta < row.requestedDelta)) {
        push(`批次 ${batch.id} 学生 ${row.studentId} 的 appliedDelta(${row.appliedDelta}) 超出 [requestedDelta, 0]`);
      }
      if (row.requestedDelta === 0 && row.appliedDelta !== 0) {
        push(`批次 ${batch.id} 学生 ${row.studentId} 的 requestedDelta 为 0 但 appliedDelta 非 0`);
      }
    }
  }

  return problems;
}

// ---------------------------------------------------------------------------
// 解析 / 校验入口
// ---------------------------------------------------------------------------

export type SnapshotParseResult =
  | { ok: true; snapshot: Snapshot }
  | { ok: false; errors: string[] };

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    return `${path}: ${issue.message}`;
  });
}

/** 校验任意输入是否为合法 Snapshot（schema + 不变量） */
export function validateSnapshot(input: unknown): SnapshotParseResult {
  const parsed = snapshotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatZodIssues(parsed.error) };
  const snapshot = parsed.data as Snapshot;
  const invariantErrors = checkSnapshotInvariants(snapshot);
  if (invariantErrors.length > 0) return { ok: false, errors: invariantErrors };
  return { ok: true, snapshot };
}

/** 同 validateSnapshot，但校验失败时抛出带明细的 Error */
export function parseSnapshot(input: unknown): Snapshot {
  const result = validateSnapshot(input);
  if (!result.ok) throw new Error(`快照校验失败：${result.errors.slice(0, 5).join('；')}`);
  return result.snapshot;
}

export function isSnapshot(input: unknown): input is Snapshot {
  return validateSnapshot(input).ok;
}
