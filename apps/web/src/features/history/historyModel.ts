/**
 * 评价历史（/history）纯函数模型：筛选、汇总、撤回预览、XLSX 导出。
 * 不访问 DOM / store，便于复用与单测；所有筛选只在内存中进行，不写库。
 */
import type {
  BatchEffect,
  BatchKind,
  BatchRuleTotal,
  BatchStatus,
  BatchStudent,
  ClassRoom,
  ScoringBatch,
  Student,
} from '@class-pets/core';
import { signedText } from '../../lib/format';

export const KIND_LABEL: Record<BatchKind, string> = {
  manual: '手动',
  import: '导入',
  correction: '更正',
};

/** 粘贴导入（英文名 + 分数）生成的批量加分批次：复用 kind='manual'，标题以「批量加分」开头 */
export const BATCH_ADD_TITLE_PREFIX = '批量加分';
export const PASTE_IMPORT_COLUMN = '粘贴导入';

export function isBatchAddBatch(batch: Pick<ScoringBatch, 'kind' | 'title'> & { students?: readonly BatchStudent[] }): boolean {
  if (batch.kind !== 'manual') return false;
  const rows: readonly BatchStudent[] = Array.isArray(batch.students) ? batch.students : [];
  // 首选效果来源列判定：粘贴导入批次的每条效果来源列均为「粘贴导入」；
  // 避免把自定义原因恰好以「批量加分」开头的手动自定义批次误判为批量加分。
  if (rows.length > 0) {
    return rows.every((row) => {
      const effects: readonly BatchEffect[] = Array.isArray(row.effects) ? row.effects : [];
      return effects.length > 0 && effects.every((effect) => effect.columnName === PASTE_IMPORT_COLUMN);
    });
  }
  // 没有学生明细的历史/异常批次退回到标题前缀判断
  return (batch.title ?? '').trim().startsWith(BATCH_ADD_TITLE_PREFIX);
}

export const STATUS_LABEL: Record<BatchStatus, string> = {
  active: '有效',
  undone: '已撤回',
  superseded: '已更正',
};

export interface HistoryFilters {
  /** 'all' 或 classId */
  classId: string;
  kind: 'all' | BatchKind;
  status: 'all' | BatchStatus;
  search: string;
  /** YYYY-MM-DD（本地日期，含当日）；'' = 不限 */
  startDate: string;
  endDate: string;
}

export const DEFAULT_FILTERS: HistoryFilters = {
  classId: 'all',
  kind: 'all',
  status: 'all',
  search: '',
  startDate: '',
  endDate: '',
};

export function hasActiveFilters(filters: HistoryFilters): boolean {
  return (
    filters.classId !== 'all' ||
    filters.kind !== 'all' ||
    filters.status !== 'all' ||
    filters.search.trim() !== '' ||
    filters.startDate !== '' ||
    filters.endDate !== ''
  );
}

export function sortClassesForFilter(classes: readonly ClassRoom[]): ClassRoom[] {
  return [...classes].sort((a, b) => {
    const archivedDiff = Number(a.archived === true) - Number(b.archived === true);
    if (archivedDiff !== 0) return archivedDiff;
    return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN');
  });
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO 时间戳 → 本地日期 YYYY-MM-DD；无效返回 '' */
export function localDateKey(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function dateKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** ISO 时间戳 → 本地时间 YYYY-MM-DD HH:mm:ss */
export function formatLocalDateTime(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(
    date.getMinutes(),
  )}:${pad2(date.getSeconds())}`;
}

function batchTime(batch: ScoringBatch): number {
  const value = Date.parse(batch.createdAt);
  return Number.isNaN(value) ? 0 : value;
}

export function batchStudents(batch: ScoringBatch): BatchStudent[] {
  return Array.isArray(batch.students) ? batch.students : [];
}

export interface BatchTotals {
  studentCount: number;
  requestedTotal: number;
  appliedTotal: number;
  /** 实际变化与请求变化不一致（被 0 下限截断）的学生人数 */
  trimmedCount: number;
  /** 实际没有变化（appliedDelta === 0）的学生人数 */
  zeroAppliedCount: number;
}

export function batchTotals(batch: ScoringBatch): BatchTotals {
  let studentCount = 0;
  let requestedTotal = 0;
  let appliedTotal = 0;
  let trimmedCount = 0;
  let zeroAppliedCount = 0;
  for (const row of batchStudents(batch)) {
    studentCount += 1;
    requestedTotal += row.requestedDelta ?? 0;
    appliedTotal += row.appliedDelta ?? 0;
    if (row.appliedDelta !== row.requestedDelta) trimmedCount += 1;
    if (row.appliedDelta === 0) zeroAppliedCount += 1;
  }
  return { studentCount, requestedTotal, appliedTotal, trimmedCount, zeroAppliedCount };
}

/** 按当前筛选条件过滤并按 createdAt 倒序排列 */
export function filterBatches(
  batches: readonly ScoringBatch[],
  studentsById: ReadonlyMap<string, Student>,
  filters: HistoryFilters,
): ScoringBatch[] {
  const query = filters.search.trim().toLowerCase();
  const sorted = [...batches].sort((a, b) => batchTime(b) - batchTime(a));
  return sorted.filter((batch) => {
    if (filters.classId !== 'all' && batch.classId !== filters.classId) return false;
    if (filters.kind !== 'all' && batch.kind !== filters.kind) return false;
    if (filters.status !== 'all' && batch.status !== filters.status) return false;

    if (filters.startDate !== '' || filters.endDate !== '') {
      const day = localDateKey(batch.createdAt);
      if (day === '') return false;
      if (filters.startDate !== '' && day < filters.startDate) return false;
      if (filters.endDate !== '' && day > filters.endDate) return false;
    }

    if (query !== '') {
      // 批次标题（如「批量加分 · 第 3 课（2026-12-31） · 11 人」）也参与搜索，便于按课次/备注查找
      if ((batch.title ?? '').toLowerCase().includes(query)) return true;
      const rows = batchStudents(batch);
      const matched = rows.some((row) => {
        const student = studentsById.get(row.studentId);
        const fields = [row.rawName ?? '', student?.englishName ?? '', student?.chineseName ?? ''];
        return fields.some((text) => text.toLowerCase().includes(query));
      });
      if (!matched) return false;
    }
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* 规则汇总 / 效果展示                                                 */
/* ------------------------------------------------------------------ */

export interface RuleSummaryItem {
  ruleId: string;
  ruleName: string;
  points: number;
  /** 该规则在本学生 effects 中出现的次数（无 effects 时为 1） */
  count: number;
}

function deriveTotalsFromEffects(effects: readonly BatchEffect[]): BatchRuleTotal[] {
  const order: string[] = [];
  const byRule = new Map<string, BatchRuleTotal>();
  for (const effect of effects) {
    const existing = byRule.get(effect.ruleId);
    if (existing === undefined) {
      order.push(effect.ruleId);
      byRule.set(effect.ruleId, { ruleId: effect.ruleId, ruleName: effect.ruleName, points: effect.points });
    } else {
      existing.points += effect.points;
    }
  }
  return order.map((ruleId) => byRule.get(ruleId) as BatchRuleTotal);
}

/** 生效规则汇总：优先 ruleTotals，缺失时由 effects 按 ruleId 派生 */
export function ruleSummaryItems(row: BatchStudent): RuleSummaryItem[] {
  const effects = Array.isArray(row.effects) ? row.effects : [];
  const counts = new Map<string, number>();
  for (const effect of effects) counts.set(effect.ruleId, (counts.get(effect.ruleId) ?? 0) + 1);

  const totals =
    Array.isArray(row.ruleTotals) && row.ruleTotals.length > 0 ? row.ruleTotals : deriveTotalsFromEffects(effects);

  return totals.map((total) => ({
    ruleId: total.ruleId,
    ruleName: total.ruleName,
    points: total.points,
    count: counts.get(total.ruleId) ?? 1,
  }));
}

/** 单条效果的纯文本描述（导出 / 提示用） */
export function describeEffect(effect: BatchEffect, kind: BatchKind): string {
  if (kind === 'manual') {
    const reason = (effect.rawText ?? '').trim();
    const column = (effect.columnName ?? '').trim();
    const source = column !== '' && column !== '手动' ? column : '';
    if (source !== '') {
      // 粘贴导入等带来源列的 manual 效果：如「自定义分值 +3（粘贴导入 · 第 3 课）」
      return `${effect.ruleName} ${signedText(effect.points)}（${source}${reason !== '' && reason !== '手动' ? ` · ${reason}` : ''}）`;
    }
    const suffix = reason !== '' && reason !== '手动' ? `（${reason}）` : '';
    return `${effect.ruleName} ${signedText(effect.points)}${suffix}`;
  }
  const column = (effect.columnName ?? '').trim() !== '' ? effect.columnName : '来源列';
  const raw = (effect.rawText ?? '').trim() !== '' ? effect.rawText : '—';
  return `${column}：${raw} → ${effect.ruleName} ${signedText(effect.points)}`;
}

export function ruleSummaryText(row: BatchStudent): string {
  const items = ruleSummaryItems(row);
  if (items.length === 0) return '无规则变化';
  return items
    .map((item) => `${item.ruleName}${item.count > 1 ? `×${item.count}` : ''} ${signedText(item.points)}`)
    .join('；');
}

export function effectsText(row: BatchStudent, kind: BatchKind): string {
  const effects = Array.isArray(row.effects) ? row.effects : [];
  if (effects.length === 0) return '';
  if (kind === 'manual') {
    const parts: string[] = [];
    for (const effect of effects) {
      const reason = (effect.rawText ?? '').trim();
      const column = (effect.columnName ?? '').trim();
      const segments: string[] = [];
      if (column !== '' && column !== '手动') segments.push(`来源：${column}`);
      if (reason !== '' && reason !== '手动') segments.push(`原因：${reason}`);
      if (segments.length > 0) parts.push(segments.join('，'));
    }
    return parts.join('；');
  }
  return effects.map((effect) => describeEffect(effect, kind)).join('；');
}

/* ------------------------------------------------------------------ */
/* 撤回预览（与 core batch.undo 语义一致）                              */
/* ------------------------------------------------------------------ */

export interface UndoPreviewRow {
  studentId: string;
  exists: boolean;
  englishName: string;
  chineseName: string;
  rawName: string;
  currentGrowth: number;
  nextGrowth: number;
  appliedDelta: number;
  /** 撤回后的成长值变化 = nextGrowth − currentGrowth（通常 = −appliedDelta） */
  change: number;
  trimmed: boolean;
}

export interface UndoPreview {
  rows: UndoPreviewRow[];
  /** 所有存在学生的预计变化合计（core 的 restored） */
  netChange: number;
  /** 有实际变化、将被恢复成长值的学生数 */
  affectedCount: number;
  /** 档案已不存在（core 跳过、不恢复）的学生数 */
  missingCount: number;
  /** 实际变化与请求变化不一致的学生数 */
  trimmedCount: number;
}

export function buildUndoPreview(batch: ScoringBatch, studentsById: ReadonlyMap<string, Student>): UndoPreview {
  const rows: UndoPreviewRow[] = [];
  let netChange = 0;
  let affectedCount = 0;
  let missingCount = 0;
  let trimmedCount = 0;

  for (const row of batchStudents(batch)) {
    const trimmed = row.appliedDelta !== row.requestedDelta;
    if (trimmed) trimmedCount += 1;
    const student = studentsById.get(row.studentId);
    if (student === undefined) {
      missingCount += 1;
      rows.push({
        studentId: row.studentId,
        exists: false,
        englishName: '',
        chineseName: '',
        rawName: row.rawName ?? '',
        currentGrowth: 0,
        nextGrowth: 0,
        appliedDelta: row.appliedDelta,
        change: 0,
        trimmed,
      });
      continue;
    }
    const currentGrowth = student.growth;
    const nextGrowth = Math.max(0, currentGrowth - row.appliedDelta);
    const change = nextGrowth - currentGrowth;
    netChange += -row.appliedDelta;
    if (row.appliedDelta !== 0) affectedCount += 1;
    rows.push({
      studentId: student.id,
      exists: true,
      englishName: student.englishName,
      chineseName: student.chineseName ?? '',
      rawName: row.rawName ?? '',
      currentGrowth,
      nextGrowth,
      appliedDelta: row.appliedDelta,
      change,
      trimmed,
    });
  }

  return { rows, netChange, affectedCount, missingCount, trimmedCount };
}

/* ------------------------------------------------------------------ */
/* XLSX 导出                                                           */
/* ------------------------------------------------------------------ */

const SUMMARY_HEADERS = [
  '批次ID',
  '类型',
  '状态',
  '标题',
  '班级',
  '创建时间',
  '创建设备',
  '学生数',
  '请求变化合计',
  '实际变化合计',
  '按0截断人数',
  '撤回时间',
  '更正自（批次ID）',
  '被更正为（批次ID）',
  '来源文件',
  '工作表',
  '来源标题',
  '课次',
  '上课日期',
  '隐藏跳过名单',
  '隐藏跳过人数',
  '包含隐藏行',
  '忽略名单',
  '忽略人数',
  '模板ID',
] as const;

const DETAIL_HEADERS = [
  '批次ID',
  '批次标题',
  '类型',
  '状态',
  '创建时间',
  '班级',
  '学生ID',
  '英文名',
  '中文名',
  '原始姓名',
  '生效规则汇总',
  '来源列/原始值与效果',
  '请求变化',
  '实际变化',
  '是否按0截断',
  '备注',
] as const;

export function sanitizeFileNamePart(input: string): string {
  const cleaned = input
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
  return cleaned === '' ? '未命名' : cleaned;
}

export function buildExportFileName(classPart: string, date: Date = new Date()): string {
  return `评价历史_${classPart}_${dateKeyOf(date)}.xlsx`;
}

export interface ExportBatchesParams {
  batches: readonly ScoringBatch[];
  classes: readonly ClassRoom[];
  students: readonly Student[];
  /** 'all' 或 classId（决定文件名中的班级部分） */
  classFilter: string;
}

export interface ExportResult {
  batchCount: number;
  studentRowCount: number;
  fileName: string;
}

type ExportCell = string | number;

export async function exportBatchesToXlsx(params: ExportBatchesParams): Promise<ExportResult> {
  const { batches, classes, students, classFilter } = params;
  if (batches.length === 0) throw new Error('没有可导出的记录');

  const classMap = new Map<string, ClassRoom>();
  for (const item of classes) classMap.set(item.id, item);
  const studentMap = new Map<string, Student>();
  for (const student of students) studentMap.set(student.id, student);

  const summaryRows: Record<string, ExportCell>[] = [];
  const detailRows: Record<string, ExportCell>[] = [];

  for (const batch of batches) {
    const className = classMap.get(batch.classId)?.name ?? '未知班级';
    const totals = batchTotals(batch);
    const src = batch.source;
    const createdText = formatLocalDateTime(batch.createdAt);

    summaryRows.push({
      批次ID: batch.id,
      类型: KIND_LABEL[batch.kind] ?? batch.kind,
      状态: STATUS_LABEL[batch.status] ?? batch.status,
      标题: batch.title ?? '',
      班级: className,
      创建时间: createdText,
      创建设备: batch.createdBy?.deviceName ?? '',
      学生数: totals.studentCount,
      请求变化合计: totals.requestedTotal,
      实际变化合计: totals.appliedTotal,
      '按0截断人数': totals.trimmedCount,
      撤回时间: batch.undoneAt ? formatLocalDateTime(batch.undoneAt) : '',
      '更正自（批次ID）': batch.correctionOf ?? '',
      '被更正为（批次ID）': batch.supersededBy ?? '',
      来源文件: src?.fileName ?? '',
      工作表: src?.sheetName ?? '',
      来源标题: src?.title ?? '',
      课次: src && typeof src.lessonNo === 'number' ? src.lessonNo : '',
      上课日期: src?.lessonDate ?? '',
      隐藏跳过名单: (src?.hiddenSkipped ?? []).join('、'),
      隐藏跳过人数: (src?.hiddenSkipped ?? []).length,
      包含隐藏行: src ? (src.hiddenIncluded ? '是' : '否') : '',
      忽略名单: (src?.unmatchedIgnored ?? []).join('、'),
      忽略人数: (src?.unmatchedIgnored ?? []).length,
      模板ID: src?.templateId ?? '',
    });

    for (const row of batchStudents(batch)) {
      const student = studentMap.get(row.studentId);
      const notes: string[] = [];
      if (batch.status === 'undone') {
        notes.push(`已撤回${batch.undoneAt ? `（${formatLocalDateTime(batch.undoneAt)}）` : ''}`);
      } else if (batch.status === 'superseded') {
        notes.push('已更正（被更正批次替代）');
      }
      if (student === undefined) notes.push('学生档案不存在');
      detailRows.push({
        批次ID: batch.id,
        批次标题: batch.title ?? '',
        类型: KIND_LABEL[batch.kind] ?? batch.kind,
        状态: STATUS_LABEL[batch.status] ?? batch.status,
        创建时间: createdText,
        班级: className,
        学生ID: row.studentId,
        英文名: student?.englishName ?? '',
        中文名: student?.chineseName ?? '',
        原始姓名: row.rawName ?? '',
        生效规则汇总: ruleSummaryText(row),
        '来源列/原始值与效果': effectsText(row, batch.kind),
        请求变化: row.requestedDelta ?? 0,
        实际变化: row.appliedDelta ?? 0,
        是否按0截断: row.appliedDelta !== row.requestedDelta ? '是' : '否',
        备注: notes.join('；'),
      });
    }
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows, { header: [...SUMMARY_HEADERS] });
  summarySheet['!cols'] = SUMMARY_HEADERS.map((header) => ({
    wch: Math.min(48, Math.max(10, header.length * 2 + 2)),
  }));
  XLSX.utils.book_append_sheet(workbook, summarySheet, '批次汇总');

  const detailSheet = XLSX.utils.json_to_sheet(detailRows, { header: [...DETAIL_HEADERS] });
  detailSheet['!cols'] = DETAIL_HEADERS.map((header) => ({
    wch: Math.min(56, Math.max(10, header.length * 2 + 2)),
  }));
  XLSX.utils.book_append_sheet(workbook, detailSheet, '学生明细');

  const classPart = classFilter === 'all' ? '全部' : sanitizeFileNamePart(classMap.get(classFilter)?.name ?? '未知班级');
  const fileName = buildExportFileName(classPart);
  XLSX.writeFile(workbook, fileName);

  return { batchCount: batches.length, studentRowCount: detailRows.length, fileName };
}
