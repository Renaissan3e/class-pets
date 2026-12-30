/**
 * 导入计划层（T2.4c）：ParsedSheet + Snapshot + 本次选项 → ImportPlan + 预览数据。
 *
 * 职责：
 *  - 列策略覆盖：共享模板（classId=null）→ 本班模板（classId=当前班）依次叠加，再叠加工向导里本次的手工覆盖；
 *    模板只对“规范化表头相同”的列生效（列增删/移动不影响其他列）。多份同类模板取最近使用/更新的一份。
 *  - 名单匹配：规范化英文名（core.nameKey）匹配当前班在读学生；名单外名字按 key 聚合，
 *    决策 ignore（默认）/ add（新增，需 petId）/ match（映射到已有学生）；同一名字本次只建一次。
 *  - 逐生计分：调用 core.computeRowEffects（读取 snapshot.rules / settings.importScoring 的当前配置）。
 *  - 同课判定：同班同 term 存在 active import/correction 且 source.lessonNo 相同：
 *      sourceHash 相同 → outcome='unchanged'（不生成批次）；不同 → outcome='correction'（每生每规则差值预览）。
 *    当前生效的旧规则累计沿 correctionOf 链回溯，与 core/commands/import.ts 完全一致；
 *    ImportPlan.rows[].effects 始终放“本次全表全量 effects”，差值由 core 在 import.apply 中计算并落账。
 *  - 阻断项：课次非法、未知值、自动规则停用、重复学生、新增缺宠物、未标注图片、无可计分行等。
 */
import {
  COLUMN_POLICY_KINDS,
  LESSON_NO_MAX,
  LESSON_NO_MIN,
  computeRowEffects,
  levelOf,
  nameKey,
  normalizeCellText,
  normalizeEnglishName,
  policyLabel,
  type BatchEffect,
  type BatchRuleTotal,
  type ColumnPolicyKind,
  type FeedbackTemplate,
  type ID,
  type ImageLabel,
  type ImageLabelValue,
  type ImportPlan,
  type ImportPlanNewStudent,
  type ImportPlanRow,
  type ImportPlanTemplate,
  type ImportSource,
  type RowCellInput,
  type RowEvaluation,
  type RowInvalidCell,
  type ScoringBatch,
  type Snapshot,
  type Student,
  type TemplateColumn,
} from '@class-pets/core';
import type {
  ParsedImageRef,
  ParsedOralColor,
  ParsedSheet,
  ParsedStudentRow,
  ParsedColumn,
} from '../../lib/xlsx';

export type { ParsedColumn };

// ---------------------------------------------------------------------------
// 选项与结果类型
// ---------------------------------------------------------------------------
export type UnmatchedDecision =
  | { action: 'ignore' }
  | { action: 'add'; petId: string; chineseName?: string; studentNo?: string; note?: string }
  | { action: 'match'; studentId: ID };

export interface UnmatchedName {
  /** nameKey（忽略大小写/全半角/多余空格） */
  key: string;
  /** 首次出现的显示名（normalizeEnglishName） */
  name: string;
  chineseName: string | null;
  /** 出现的 Excel 行号 */
  rows: number[];
  hiddenRows: number[];
  count: number;
  /** 默认决策（UI 可一键全部忽略） */
  defaultDecision: UnmatchedDecision;
}

export interface MatchedStudentInfo {
  studentId: ID;
  englishName: string;
  chineseName: string | null;
  rows: number[];
  hiddenRows: number[];
}

export interface AppliedTemplateInfo {
  id: ID;
  name: string;
  scope: 'class' | 'shared';
  updatedAt: string;
  matchedColumns: number;
}

export interface PlanIssue {
  code:
    | 'LESSON_NO_REQUIRED'
    | 'NO_ROWS'
    | 'UNKNOWN_VALUE'
    | 'RULE_DISABLED'
    | 'DUPLICATE_STUDENT'
    | 'UNMATCHED_DUPLICATE'
    | 'ADD_MISSING_PET'
    | 'MATCH_TARGET_NOT_FOUND'
    | 'MATCH_TARGET_INACTIVE'
    | 'IMAGE_UNLABELED'
    | 'IMAGE_UNRESOLVED';
  message: string;
  row?: number;
  student?: string;
  column?: string;
}

export interface UnknownValueIssue {
  row: number;
  student: string;
  column: string;
  columnName: string;
  rawText: string;
  policy: ColumnPolicyKind;
  reason: string;
}

export interface ColorWarningIssue {
  row: number;
  student: string;
  column: string;
  columnName: string;
  message: string;
}

export interface PreviewCell {
  column: string;
  columnName: string;
  policy: ColumnPolicyKind;
  /** 原始值（SheetJS 缓存值） */
  raw: string | number | null;
  /** 实际送入 core 计分的值（图片单元格会按 imageLibrary 标签替换） */
  scoringValue: string | number | null;
  valueText: string;
  oral?: ParsedOralColor;
  image?: ParsedImageRef;
  imageLabel?: ImageLabelValue;
}

export interface PreviewRuleTotal {
  ruleId: ID;
  ruleName: string;
  points: number;
}

export interface PreviewFullTotals {
  effects: BatchEffect[];
  ruleTotals: BatchRuleTotal[];
  requestedDelta: number;
  appliedDelta: number;
}

export interface PreviewCorrectionTotals {
  deltaEffects: BatchEffect[];
  deltaRuleTotals: BatchRuleTotal[];
  requestedDelta: number;
  appliedDelta: number;
  previousRuleTotals: BatchRuleTotal[];
  growthBefore: number;
  growthAfter: number;
}

export interface PreviewStudentRow {
  row: number;
  rawName: string;
  chineseName: string | null;
  /** 目标学生 id（已有学生或 match 决策） */
  studentId?: ID;
  /** 新增学生临时 key（= nameKey） */
  newStudentKey?: string;
  isNew: boolean;
  /** 展示：目标学生/新增说明 */
  targetLabel: string;
  hidden: boolean;
  growthBefore: number;
  full: PreviewFullTotals;
  correction?: PreviewCorrectionTotals;
  invalid: RowInvalidCell[];
  warnings: string[];
  cells: PreviewCell[];
  evalResult: RowEvaluation;
  planRow?: ImportPlanRow;
  excluded?: 'ignored_unmatched';
  excludedReason?: string;
}

export interface ImportPlanOptions {
  classId: ID;
  /** 页面课次输入值（可为 null → 阻断并提示必填） */
  lessonNo: number | null;
  lessonDate: string | null;
  includeHidden: boolean;
  /** 名单外名字决策：key = nameKey；缺省 = ignore */
  decisions?: Record<string, UnmatchedDecision>;
  /** 向导本次手工覆盖的列策略：key = 规范化表头（column.normalized） */
  columnPolicies?: Record<string, ColumnPolicyKind>;
  /** 随 import.apply 保存的列策略记忆（向导勾选“保存到本班模板”时传入） */
  saveTemplate?: ImportPlanTemplate | null;
  /** 向导为数据行图片选择的语义标签：hash → label（随 import.apply 写入 imageLibrary） */
  imageLabelDecisions?: Record<string, ImageLabelValue>;
  /** 解析时间戳（测试可注入；默认当前时间） */
  parsedAt?: string;
}

export interface ClassTotals {
  studentCount: number;
  requestedDelta: number;
  appliedDelta: number;
  levelUp: number;
  levelDown: number;
  trimmedCount: number;
  newStudentCount: number;
}

export interface ImportPlanResult {
  outcome: 'import' | 'correction' | 'unchanged';
  /** 待 dispatch 的 ImportPlan（存在阻断/课次非法/无可计分行时为 null；unchanged 时仍给出但 UI 不应提交） */
  plan: ImportPlan | null;
  blocking: PlanIssue[];
  warnings: string[];
  colorWarnings: ColorWarningIssue[];
  unknownValues: UnknownValueIssue[];
  unmatched: UnmatchedName[];
  unmatchedIgnored: string[];
  ignoredUnmatchedRowNumbers: number[];
  missingRoster: { studentId: ID; englishName: string; chineseName: string | null }[];
  matched: MatchedStudentInfo[];
  /** 本次参与计分的预览行（已排除 ignored 名单外行；含隐藏行取决于 includeHidden） */
  rows: PreviewStudentRow[];
  classTotals: ClassTotals;
  prevBatch: { id: ID; kind: 'import' | 'correction'; title: string; sourceHash: string; requestedDelta: number } | null;
  newStudents: ImportPlanNewStudent[];
  /** 生效的列策略（规范化表头 → 策略），已合并模板 + 本次手工覆盖 */
  columnPolicies: Record<string, ColumnPolicyKind>;
  /** 生效策略相对解析自动策略的手工覆盖（用于判断是否值得保存模板） */
  manualOverrides: Record<string, ColumnPolicyKind>;
  appliedTemplates: AppliedTemplateInfo[];
  templateOverridesApplied: number;
  templateToSave: ImportPlanTemplate | null;
  sourceHash: string;
  hiddenSkipped: string[];
  hiddenIncluded: boolean;
  lessonNo: number | null;
}

// ---------------------------------------------------------------------------
// 模板选择与列策略合并
// ---------------------------------------------------------------------------
function recencyOf(tpl: FeedbackTemplate): string {
  return tpl.lastUsedAt || tpl.updatedAt || tpl.createdAt || '';
}

function latestTemplate(list: FeedbackTemplate[]): FeedbackTemplate | null {
  if (list.length === 0) return null;
  return list
    .slice()
    .sort((a, b) => {
      const ra = recencyOf(a);
      const rb = recencyOf(b);
      if (ra !== rb) return ra < rb ? 1 : -1;
      if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })[0] as FeedbackTemplate;
}

/**
 * 模板叠加顺序：先共享模板（classId=null），再本班模板（classId=当前班）；同类多份取最近使用/更新的一份。
 * 返回值为最终生效策略与来源信息。
 */
export function resolveColumnPolicies(
  parsed: Pick<ParsedSheet, 'columns'>,
  snapshot: Pick<Snapshot, 'templates'>,
  classId: ID,
  manualOverrides?: Record<string, ColumnPolicyKind>,
): {
  columnPolicies: Record<string, ColumnPolicyKind>;
  manualOverrides: Record<string, ColumnPolicyKind>;
  appliedTemplates: AppliedTemplateInfo[];
  templateOverridesApplied: number;
  appliedTemplateId: ID | null;
} {
  const policies: Record<string, ColumnPolicyKind> = {};
  for (const col of parsed.columns) policies[col.normalized] = col.policy;

  const shared = latestTemplate(snapshot.templates.filter((t) => t.classId === null));
  const cls = latestTemplate(snapshot.templates.filter((t) => t.classId === classId));
  const applied: AppliedTemplateInfo[] = [];
  let appliedCount = 0;
  let appliedTemplateId: ID | null = null;

  for (const entry of [
    shared ? ({ tpl: shared, scope: 'shared' as const }) : null,
    cls ? ({ tpl: cls, scope: 'class' as const }) : null,
  ]) {
    if (!entry) continue;
    let matched = 0;
    for (const tc of entry.tpl.columns) {
      if (!(tc.normalized in policies)) continue;
      if (COLUMN_POLICY_KINDS.includes(tc.policy)) {
        if (policies[tc.normalized] !== tc.policy) matched += 1;
        policies[tc.normalized] = tc.policy;
      }
    }
    if (matched > 0) {
      applied.push({
        id: entry.tpl.id,
        name: entry.tpl.name,
        scope: entry.scope,
        updatedAt: entry.tpl.updatedAt,
        matchedColumns: matched,
      });
      appliedCount += matched;
      appliedTemplateId = entry.tpl.id;
    }
  }

  const effectiveManual: Record<string, ColumnPolicyKind> = {};
  if (manualOverrides) {
    for (const [normalized, policy] of Object.entries(manualOverrides)) {
      if (!(normalized in policies)) continue;
      if (!COLUMN_POLICY_KINDS.includes(policy)) continue;
      policies[normalized] = policy;
      effectiveManual[normalized] = policy;
    }
  }

  return {
    columnPolicies: policies,
    manualOverrides: effectiveManual,
    appliedTemplates: applied,
    templateOverridesApplied: appliedCount,
    appliedTemplateId,
  };
}

// ---------------------------------------------------------------------------
// 图片标签 → 送入 core 的等价文本
// ---------------------------------------------------------------------------
export function imageScoringValue(policy: ColumnPolicyKind, label: ImageLabelValue): string {
  switch (label) {
    case 'done':
      return policy === 'attendance' ? '✅' : '已完成';
    case 'not_done':
      return policy === 'attendance' ? '缺勤' : '未完成';
    case 'absent':
      return policy === 'attendance' ? '请假' : '';
    case 'na':
    case 'ignore':
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// 辅助：按 correctionOf 链累计当前生效的每规则总分（与 core import.ts 一致）
// ---------------------------------------------------------------------------
export function buildEffectiveTotals(
  prev: ScoringBatch,
  allBatches: readonly ScoringBatch[],
): Map<ID, Map<ID, BatchRuleTotal>> {
  const chain: ScoringBatch[] = [];
  const guard = new Set<ID>();
  let cursor: ScoringBatch | undefined = prev;
  while (cursor !== undefined && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    chain.push(cursor);
    const previousId: ID | undefined = cursor.correctionOf;
    cursor = previousId === undefined ? undefined : allBatches.find((b) => b.id === previousId);
  }
  const totalsByStudent = new Map<ID, Map<ID, BatchRuleTotal>>();
  for (const batch of chain) {
    for (const row of batch.students) {
      let byRule = totalsByStudent.get(row.studentId);
      if (!byRule) {
        byRule = new Map<ID, BatchRuleTotal>();
        totalsByStudent.set(row.studentId, byRule);
      }
      for (const total of row.ruleTotals) {
        const existing = byRule.get(total.ruleId);
        if (existing) existing.points += total.points;
        else byRule.set(total.ruleId, { ruleId: total.ruleId, ruleName: total.ruleName, points: total.points });
      }
    }
  }
  return totalsByStudent;
}

export function findPreviousActiveImport(
  snapshot: Pick<Snapshot, 'batches' | 'term'>,
  classId: ID,
  lessonNo: number,
): ScoringBatch | undefined {
  return snapshot.batches.find(
    (batch) =>
      batch.classId === classId &&
      batch.termId === snapshot.term.id &&
      batch.status === 'active' &&
      (batch.kind === 'import' || batch.kind === 'correction') &&
      batch.source !== undefined &&
      batch.source.lessonNo === lessonNo,
  );
}

function ruleNameOf(snapshot: Snapshot, ruleId: ID, fallback?: string): string {
  return snapshot.rules.find((r) => r.id === ruleId)?.name ?? fallback ?? ruleId;
}

function compareStudents(a: Student, b: Student): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 主入口：buildImportPlan
// ---------------------------------------------------------------------------
export function buildImportPlan(parsed: ParsedSheet, snapshot: Snapshot, options: ImportPlanOptions): ImportPlanResult {
  const classId = options.classId;
  const includeHidden = options.includeHidden === true;
  const parsedAt = options.parsedAt ?? new Date().toISOString();
  const decisions = options.decisions ?? {};
  const imageDecisionMap = options.imageLabelDecisions ?? {};

  const blocking: PlanIssue[] = [];
  const warnings: string[] = [...parsed.warnings];
  const colorWarnings: ColorWarningIssue[] = [];
  const unknownValues: UnknownValueIssue[] = [];
  const newStudents: ImportPlanNewStudent[] = [];
  const previewRows: PreviewStudentRow[] = [];
  const ignoredUnmatchedRowNumbers: number[] = [];

  // ---- 课次 ----
  const lessonNo = options.lessonNo;
  const lessonNoValid =
    typeof lessonNo === 'number' && Number.isInteger(lessonNo) && lessonNo >= LESSON_NO_MIN && lessonNo <= LESSON_NO_MAX;
  if (!lessonNoValid) {
    blocking.push({ code: 'LESSON_NO_REQUIRED', message: `课次号必填，须为 ${LESSON_NO_MIN}–${LESSON_NO_MAX} 的整数` });
  }
  const lessonDate = options.lessonDate === null || options.lessonDate.trim() === '' ? null : options.lessonDate.trim();

  // ---- 列策略（模板 + 手工覆盖） ----
  const policyInfo = resolveColumnPolicies(parsed, snapshot, classId, options.columnPolicies);
  const columnPolicies = policyInfo.columnPolicies;

  // ---- 班级学生与匹配 ----
  const activeStudents = snapshot.students.filter((s) => s.classId === classId && s.active).sort(compareStudents);
  const byKey = new Map<string, Student>();
  for (const s of activeStudents) {
    const k = nameKey(s.englishName);
    if (!byKey.has(k)) byKey.set(k, s);
  }

  // 名单内未出现：按整张表的学生行（含隐藏跳过的行）判断“是否出现”
  const appearedKeys = new Set<string>();
  for (const row of parsed.rows) appearedKeys.add(nameKey(row.student));
  const missingRoster = activeStudents
    .filter((s) => !appearedKeys.has(nameKey(s.englishName)))
    .map((s) => ({ studentId: s.id, englishName: s.englishName, chineseName: s.chineseName ?? null }));

  // 参与本次导入的行（includeHidden 由 parsed 决定；这里以 parsed.rows/visibleRows 为准）
  if (includeHidden !== parsed.includeHidden) {
    // 防御：调用方应保证 parsed 以同一 includeHidden 重新解析；不一致时以 parsed 为准
    warnings.push('解析结果与 includeHidden 选项不一致，已以解析结果为准');
  }
  const scopeRows: ParsedStudentRow[] = parsed.includeHidden ? parsed.rows : parsed.visibleRows;

  // ---- 名单外名字聚合（按首次出现顺序） ----
  const unmatchedMap = new Map<string, UnmatchedName>();
  for (const row of scopeRows) {
    const key = nameKey(row.student);
    if (byKey.has(key)) continue;
    let group = unmatchedMap.get(key);
    if (!group) {
      group = {
        key,
        name: normalizeEnglishName(row.student),
        chineseName: row.chineseName ?? null,
        rows: [],
        hiddenRows: [],
        count: 0,
        defaultDecision: { action: 'ignore' },
      };
      unmatchedMap.set(key, group);
    } else if (group.chineseName === null && row.chineseName !== null) {
      group.chineseName = row.chineseName;
    }
    group.rows.push(row.row);
    if (row.hidden) group.hiddenRows.push(row.row);
    group.count += 1;
  }
  const unmatched = [...unmatchedMap.values()];

  // ---- 图片标签查询（snapshot.imageLibrary 为底，本次标注覆盖） ----
  const libraryLabel = new Map<string, ImageLabelValue>();
  for (const item of snapshot.imageLibrary) libraryLabel.set(item.hash, item.label);
  const labelForHash = (hash: string | null): ImageLabelValue | undefined => {
    if (hash === null) return undefined;
    return imageDecisionMap[hash] ?? libraryLabel.get(hash);
  };

  const newImageLabels: ImageLabel[] = [];
  for (const [hash, label] of Object.entries(imageDecisionMap)) {
    if (!libraryLabel.has(hash) || libraryLabel.get(hash) !== label) {
      newImageLabels.push({ hash, label, firstSeenAt: parsedAt });
    }
  }

  // ---- 目标唯一性（同一学生本次只能出现一次） ----
  const targetRowByKey = new Map<string, number>();
  const duplicateRowReason = new Map<number, string>();
  const addDuplicateIssueRows = new Set<number>();

  // ---- prev 批次（用于 unchanged / correction 预览） ----
  const prevBatch = lessonNoValid ? findPreviousActiveImport(snapshot, classId, lessonNo as number) : undefined;
  const outcome: ImportPlanResult['outcome'] = !prevBatch
    ? 'import'
    : prevBatch.source?.sourceHash === parsed.sourceHash
      ? 'unchanged'
      : 'correction';
  const effectiveTotals = prevBatch ? buildEffectiveTotals(prevBatch, snapshot.batches) : null;

  const setting = snapshot.settings.importScoring;

  // ---- 逐行处理 ----
  for (const row of scopeRows) {
    const key = nameKey(row.student);
    const existing = byKey.get(key);
    let decision: UnmatchedDecision = { action: 'ignore' };
    if (!existing) decision = decisions[key] ?? { action: 'ignore' };

    if (!existing && decision.action === 'ignore') {
      ignoredUnmatchedRowNumbers.push(row.row);
      continue;
    }

    // 解析目标
    let targetStudentId: ID | undefined;
    let newStudentKey: string | undefined;
    let isNew = false;
    let targetLabel = '';
    let matchedStudent: Student | undefined;

    if (existing) {
      targetStudentId = existing.id;
      matchedStudent = existing;
      targetLabel = existing.englishName;
    } else if (decision.action === 'match') {
      const target = activeStudents.find((s) => s.id === decision.studentId);
      if (!target) {
        const anyStudent = snapshot.students.find((s) => s.id === decision.studentId);
        blocking.push({
          code: anyStudent ? 'MATCH_TARGET_INACTIVE' : 'MATCH_TARGET_NOT_FOUND',
          message: `第 ${row.row} 行「${row.student}」选择匹配的学生不存在或已删除/不在本班，请重新选择`,
          row: row.row,
          student: row.student,
        });
        continue;
      }
      targetStudentId = target.id;
      matchedStudent = target;
      targetLabel = target.englishName;
    } else if (decision.action === 'add') {
      const group = unmatchedMap.get(key);
      if (group && group.count > 1) {
        if (!addDuplicateIssueRows.has(row.row)) {
          addDuplicateIssueRows.add(row.row);
          blocking.push({
            code: 'UNMATCHED_DUPLICATE',
            message: `名单外名字「${row.student}」在表中出现 ${group.count} 次（第 ${group.rows.join('、')} 行），无法作为新增学生重复创建，请合并或改为忽略`,
            row: row.row,
            student: row.student,
          });
        }
        continue;
      }
      const petId = typeof decision.petId === 'string' ? decision.petId.trim() : '';
      if (petId === '') {
        blocking.push({
          code: 'ADD_MISSING_PET',
          message: `第 ${row.row} 行「${row.student}」选择新增为本班学生，但尚未选择宠物`,
          row: row.row,
          student: row.student,
        });
        continue;
      }
      isNew = true;
      newStudentKey = key;
      targetLabel = `新增：${normalizeEnglishName(row.student)}`;
    }

    // 目标去重
    if (targetStudentId !== undefined) {
      const tkey = `existing:${targetStudentId}`;
      const firstRow = targetRowByKey.get(tkey);
      if (firstRow !== undefined) {
        const msg = `第 ${firstRow} 行与第 ${row.row} 行指向同一名学生「${matchedStudent?.englishName ?? row.student}」，同一学生本次只能出现一次`;
        blocking.push({ code: 'DUPLICATE_STUDENT', message: msg, row: row.row, student: row.student });
        duplicateRowReason.set(row.row, msg);
        continue;
      }
      targetRowByKey.set(tkey, row.row);
    } else if (newStudentKey !== undefined) {
      const tkey = `new:${newStudentKey}`;
      const firstRow = targetRowByKey.get(tkey);
      if (firstRow !== undefined) {
        const msg = `新增学生「${row.student}」在表中出现多次（第 ${firstRow}、${row.row} 行）`;
        blocking.push({ code: 'DUPLICATE_STUDENT', message: msg, row: row.row, student: row.student });
        duplicateRowReason.set(row.row, msg);
        continue;
      }
      targetRowByKey.set(tkey, row.row);
    }

    // 图片标签（先于计分，决定送入 core 的值）
    const previewCells: PreviewCell[] = [];
    const inputs: RowCellInput[] = [];
    for (const cell of row.cells) {
      const policy = columnPolicies[cell.columnNormalized] ?? cell.policy;
      let scoringValue: string | number | null = cell.raw;
      let imageLabel: ImageLabelValue | undefined;
      if (cell.image) {
        const image = cell.image;
        if (image.hash === null) {
          blocking.push({
            code: 'IMAGE_UNRESOLVED',
            message: `第 ${row.row} 行「${row.student}」${cell.columnName}列的图片无法解析（${image.id}）`,
            row: row.row,
            student: row.student,
            column: cell.column,
          });
        } else {
          imageLabel = labelForHash(image.hash);
          if (imageLabel === undefined) {
            blocking.push({
              code: 'IMAGE_UNLABELED',
              message: `第 ${row.row} 行「${row.student}」${cell.columnName}列含未标注图片（hash ${image.hash}），请先标注语义`,
              row: row.row,
              student: row.student,
              column: cell.column,
            });
          }
        }
        scoringValue = imageLabel !== undefined ? imageScoringValue(policy, imageLabel) : '';
      }
      previewCells.push({
        column: cell.column,
        columnName: cell.columnName,
        policy,
        raw: cell.raw,
        scoringValue,
        valueText: cell.valueText,
        ...(cell.oral ? { oral: cell.oral } : {}),
        ...(cell.image ? { image: cell.image } : {}),
        ...(imageLabel !== undefined ? { imageLabel } : {}),
      });
      inputs.push({
        columnName: cell.columnName,
        policy,
        raw: scoringValue,
        oralColor: cell.oral ? cell.oral.color : null,
      });
    }

    // core 计分
    const evalResult: RowEvaluation = computeRowEffects(inputs, {
      dictationNotQualifiedBelow: setting.dictationNotQualifiedBelow,
      latenessOncePerLesson: setting.latenessOncePerLesson,
      notDoneStacksPerItem: setting.notDoneStacksPerItem,
      rules: snapshot.rules,
    });

    const effects: BatchEffect[] = evalResult.effects.map((e) => ({
      ruleId: e.ruleId,
      ruleName: e.ruleName,
      points: e.points,
      columnName: e.columnName,
      rawText: e.rawText,
    }));
    const ruleTotals: BatchRuleTotal[] = evalResult.ruleTotals.map((t) => ({ ...t }));
    const requestedDelta = evalResult.requestedDelta;

    // 无效值与警告
    for (const inv of evalResult.invalid) {
      unknownValues.push({
        row: row.row,
        student: row.student,
        column: '',
        columnName: inv.columnName,
        rawText: inv.rawText,
        policy: inv.policy,
        reason: inv.reason,
      });
      blocking.push({
        code: 'UNKNOWN_VALUE',
        message: `第 ${row.row} 行「${row.student}」${inv.columnName}列出现未识别的值「${inv.rawText}」，请在列策略或原始表格中处理`,
        row: row.row,
        student: row.student,
      });
    }
    for (const w of evalResult.warnings) {
      if (w.includes('颜色与天数不一致')) {
        const colName = w.split('：')[0] ?? '';
        colorWarnings.push({ row: row.row, student: row.student, column: '', columnName: colName, message: w });
      }
      if (w.includes('已停用或缺失')) {
        blocking.push({
          code: 'RULE_DISABLED',
          message: `第 ${row.row} 行「${row.student}」触发了已停用/缺失的自动规则：${w}`,
          row: row.row,
          student: row.student,
        });
      }
    }

    // 成长值
    const growthBefore = matchedStudent ? matchedStudent.growth : 0;
    const fullApplied = Math.max(0, growthBefore + requestedDelta) - growthBefore;
    const full: PreviewFullTotals = { effects, ruleTotals, requestedDelta, appliedDelta: fullApplied };

    // 更正差值预览
    let correction: PreviewCorrectionTotals | undefined;
    if (prevBatch && effectiveTotals) {
      const prevMap = (targetStudentId !== undefined ? effectiveTotals.get(targetStudentId) : undefined) ?? new Map<ID, BatchRuleTotal>();
      const newMap = new Map<ID, BatchRuleTotal>();
      for (const t of ruleTotals) newMap.set(t.ruleId, { ...t });
      const ruleIds = new Set<ID>([...prevMap.keys(), ...newMap.keys()]);
      const deltaRuleTotals: BatchRuleTotal[] = [];
      const deltaEffects: BatchEffect[] = [];
      for (const ruleId of ruleIds) {
        const oldPoints = prevMap.get(ruleId)?.points ?? 0;
        const newPoints = newMap.get(ruleId)?.points ?? 0;
        const delta = newPoints - oldPoints;
        if (delta === 0) continue;
        const ruleName = newMap.get(ruleId)?.ruleName ?? prevMap.get(ruleId)?.ruleName ?? ruleNameOf(snapshot, ruleId);
        deltaRuleTotals.push({ ruleId, ruleName, points: delta });
        deltaEffects.push({ ruleId, ruleName, points: delta, columnName: '更正', rawText: '' });
      }
      const deltaRequested = deltaRuleTotals.reduce((s, t) => s + t.points, 0);
      const deltaApplied = Math.max(0, growthBefore + deltaRequested) - growthBefore;
      correction = {
        deltaEffects,
        deltaRuleTotals,
        requestedDelta: deltaRequested,
        appliedDelta: deltaApplied,
        previousRuleTotals: [...prevMap.values()].map((t) => ({ ...t })),
        growthBefore,
        growthAfter: growthBefore + deltaApplied,
      };
    }

    let planRow: ImportPlanRow;
    if (isNew) {
      const def: ImportPlanNewStudent = {
        key: newStudentKey as string,
        englishName: normalizeEnglishName(row.student),
        petId: (decision as { petId: string }).petId.trim(),
        ...(row.chineseName !== null ? { chineseName: row.chineseName } : {}),
      };
      newStudents.push(def);
      planRow = { newStudentKey: newStudentKey as string, rawName: row.student, effects };
    } else {
      planRow = { studentId: targetStudentId as ID, rawName: row.student, effects };
    }

    previewRows.push({
      row: row.row,
      rawName: row.student,
      chineseName: row.chineseName,
      ...(targetStudentId !== undefined ? { studentId: targetStudentId } : {}),
      ...(newStudentKey !== undefined ? { newStudentKey } : {}),
      isNew,
      targetLabel,
      hidden: row.hidden,
      growthBefore,
      full,
      ...(correction ? { correction } : {}),
      invalid: evalResult.invalid,
      warnings: evalResult.warnings,
      cells: previewCells,
      evalResult,
      planRow,
    });
  }

  if (previewRows.length === 0 && blocking.length === 0) {
    blocking.push({ code: 'NO_ROWS', message: '没有可计分的学生行：请检查名单匹配/名单外名字决策，或确认表格数据区' });
  }

  // ---- 班级合计 ----
  const thresholds = snapshot.settings.levelThresholds;
  const useCorrectionTotals = prevBatch !== undefined;
  let requestedSum = 0;
  let appliedSum = 0;
  let levelUp = 0;
  let levelDown = 0;
  let trimmedCount = 0;
  for (const row of previewRows) {
    const before = row.growthBefore;
    const req = useCorrectionTotals && row.correction ? row.correction.requestedDelta : row.full.requestedDelta;
    const applied = useCorrectionTotals && row.correction ? row.correction.appliedDelta : row.full.appliedDelta;
    const after = before + applied;
    requestedSum += req;
    appliedSum += applied;
    if (levelOf(after, thresholds) > levelOf(before, thresholds)) levelUp += 1;
    if (levelOf(after, thresholds) < levelOf(before, thresholds)) levelDown += 1;
    if (applied !== req) trimmedCount += 1;
  }
  const classTotals: ClassTotals = {
    studentCount: previewRows.length,
    requestedDelta: requestedSum,
    appliedDelta: appliedSum,
    levelUp,
    levelDown,
    trimmedCount,
    newStudentCount: previewRows.filter((r) => r.isNew).length,
  };

  const unmatchedIgnored = unmatched.filter((u) => (decisions[u.key] ?? u.defaultDecision).action === 'ignore').map((u) => u.name);

  // matched 列表（按学生聚合行号；含隐藏行信息）
  const matchedMap = new Map<ID, MatchedStudentInfo>();
  for (const row of scopeRows) {
    const s = byKey.get(nameKey(row.student));
    if (!s) continue;
    let info = matchedMap.get(s.id);
    if (!info) {
      info = { studentId: s.id, englishName: s.englishName, chineseName: s.chineseName ?? null, rows: [], hiddenRows: [] };
      matchedMap.set(s.id, info);
    }
    info.rows.push(row.row);
    if (row.hidden) info.hiddenRows.push(row.row);
  }
  const matched = [...matchedMap.values()];

  // ---- 模板保存 / source / plan ----
  const saveTemplate =
    options.saveTemplate && options.saveTemplate.columns.length > 0
      ? {
          ...(options.saveTemplate.id !== undefined ? { id: options.saveTemplate.id } : {}),
          name: options.saveTemplate.name,
          classId: options.saveTemplate.classId,
          columns: options.saveTemplate.columns.map((c) => ({ ...c })),
        }
      : null;

  const templateIdForSource: ID | null = saveTemplate?.id ?? policyInfo.appliedTemplateId ?? null;
  const hiddenSkipped = parsed.includeHidden ? [] : parsed.hiddenRows.map((r) => r.student);
  const source: ImportSource = {
    fileName: parsed.fileName,
    sheetName: parsed.sheetName,
    title: parsed.title,
    templateId: templateIdForSource,
    lessonNo: lessonNoValid ? (lessonNo as number) : 0,
    lessonDate,
    parsedAt,
    sourceHash: parsed.sourceHash,
    hiddenSkipped,
    hiddenIncluded: parsed.includeHidden,
    totalRows: parsed.totalRows,
    unmatchedIgnored,
  };

  let plan: ImportPlan | null = null;
  if (lessonNoValid && previewRows.length > 0 && blocking.length === 0) {
    // 存在任何阻断（课次非法 / 未知值 / 规则停用 / 重复学生 / 未标注图片等）→ plan=null，UI 禁用确认
    plan = {
      classId,
      source,
      rows: previewRows.map((r) => r.planRow as ImportPlanRow),
      ...(newStudents.length > 0 ? { newStudents } : {}),
      ...(saveTemplate ? { template: saveTemplate } : {}),
      ...(newImageLabels.length > 0 ? { imageLabels: newImageLabels } : {}),
    };
  }

  // 提交前由 UI 判定：outcome === 'unchanged' 或 blocking.length>0 或 plan===null 时禁用确认
  const prevInfo = prevBatch
    ? {
        id: prevBatch.id,
        kind: prevBatch.kind === 'correction' ? ('correction' as const) : ('import' as const),
        title: prevBatch.title,
        sourceHash: prevBatch.source?.sourceHash ?? '',
        requestedDelta: prevBatch.students.reduce((s, st) => s + st.requestedDelta, 0),
      }
    : null;

  return {
    outcome,
    plan,
    blocking,
    warnings,
    colorWarnings,
    unknownValues,
    unmatched,
    unmatchedIgnored,
    ignoredUnmatchedRowNumbers,
    missingRoster,
    matched,
    rows: previewRows,
    classTotals,
    prevBatch: prevInfo,
    newStudents,
    columnPolicies,
    manualOverrides: policyInfo.manualOverrides,
    appliedTemplates: policyInfo.appliedTemplates,
    templateOverridesApplied: policyInfo.templateOverridesApplied,
    templateToSave: saveTemplate,
    sourceHash: parsed.sourceHash,
    hiddenSkipped,
    hiddenIncluded: parsed.includeHidden,
    lessonNo: lessonNoValid ? (lessonNo as number) : null,
  };
}

// ---------------------------------------------------------------------------
// 模板保存辅助：从 parsed 列 + 生效策略构造 TemplateColumn[]
// ---------------------------------------------------------------------------
export function buildTemplateColumns(parsed: Pick<ParsedSheet, 'columns'>, effective: Record<string, ColumnPolicyKind>): TemplateColumn[] {
  const out: TemplateColumn[] = [];
  for (const col of parsed.columns) {
    const policy = effective[col.normalized] ?? col.policy;
    out.push({ normalized: col.normalized, name: col.name, policy });
  }
  return out;
}

/** 下拉选项（8 种策略）：供向导列策略覆盖使用 */
export function policyOptions(): { value: ColumnPolicyKind; label: string }[] {
  return COLUMN_POLICY_KINDS.map((kind) => ({ value: kind, label: policyLabel(kind) }));
}

/** 规范化展示文本（避免 UI 重复引入 core） */
export function displayCellText(value: string | number | null): string {
  return value === null ? '（空白）' : normalizeCellText(value) || '（空白）';
}
