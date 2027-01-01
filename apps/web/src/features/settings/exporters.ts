/**
 * 导出工具（设置页「数据与备份」与学期归档页共用）：
 *  - 浏览器 Blob + a[download] 下载 JSON（统一 revokeObjectURL）；
 *  - xlsx（SheetJS，按需动态 import）生成评价明细 / 学期成绩 / 归档成绩工作簿；
 *  - pets.json 名称映射（失败时返回空表，调用方回退显示 petId）。
 */
import {
  levelOf,
  type BackupRecord,
  type BatchKind,
  type BatchStatus,
  type ScoringBatch,
  type Snapshot,
  type TermArchive,
} from '@class-pets/core';
import { formatLocalDate } from '../../lib/context';
import { formatDateTime } from '../../lib/format';
import { activeClasses, activeStudents, libraryRules } from '../../store/selectors';

// ---------------------------------------------------------------------------
// 标签
// ---------------------------------------------------------------------------

const BATCH_KIND_LABELS: Record<BatchKind, string> = {
  manual: '手动',
  import: '导入',
  correction: '更正',
};

const BATCH_STATUS_LABELS: Record<BatchStatus, string> = {
  active: '有效',
  undone: '已撤回',
  superseded: '已更正',
};

export function batchKindLabel(kind: BatchKind): string {
  return BATCH_KIND_LABELS[kind] ?? kind;
}

export function batchStatusLabel(status: BatchStatus): string {
  return BATCH_STATUS_LABELS[status] ?? status;
}

// ---------------------------------------------------------------------------
// 文件名 / 下载
// ---------------------------------------------------------------------------

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 本地时间戳 YYYY-MM-DD_HHmm（用于文件名） */
export function fileStamp(date: Date = new Date()): string {
  return `${formatLocalDate(date)}_${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/** 清理文件名片段中的非法字符 */
export function sanitizeFileNamePart(value: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned === '' ? '未命名' : cleaned;
}

/** Blob 下载 + 延迟释放 ObjectURL */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadJson(data: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, fileName);
}

export function downloadSnapshotJson(snapshot: Snapshot): string {
  const fileName = `class-pets-snapshot-${fileStamp()}.json`;
  downloadJson(snapshot, fileName);
  return fileName;
}

export function downloadArchiveJson(archive: TermArchive): string {
  const fileName = `class-pets-归档-${sanitizeFileNamePart(archive.name)}-${archive.startedAt}.json`;
  downloadJson(archive, fileName);
  return fileName;
}

export function downloadBackupJson(backup: BackupRecord): string {
  const parsed = new Date(backup.createdAt);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const fileName = `class-pets-backup-${sanitizeFileNamePart(backup.reason)}-${fileStamp(date)}.json`;
  downloadJson(backup, fileName);
  return fileName;
}

// ---------------------------------------------------------------------------
// 宠物名称映射（public/pets/pets.json）
// ---------------------------------------------------------------------------

let petNamesPromise: Promise<Record<string, string>> | null = null;

export function loadPetNames(): Promise<Record<string, string>> {
  if (petNamesPromise !== null) return petNamesPromise;
  const url = `${import.meta.env.BASE_URL}pets/pets.json`;
  const request = fetch(url)
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { pets?: { id?: unknown; name?: unknown }[] };
      const map: Record<string, string> = {};
      if (Array.isArray(data.pets)) {
        for (const pet of data.pets) {
          if (typeof pet.id === 'string' && typeof pet.name === 'string') map[pet.id] = pet.name;
        }
      }
      return map;
    })
    .catch(() => {
      // 允许下次重试
      petNamesPromise = null;
      return {} as Record<string, string>;
    });
  petNamesPromise = request;
  return request;
}

// ---------------------------------------------------------------------------
// XLSX 公共
// ---------------------------------------------------------------------------

function compareBatchAsc(a: ScoringBatch, b: ScoringBatch): number {
  if (a.createdAt < b.createdAt) return -1;
  if (a.createdAt > b.createdAt) return 1;
  return a.id.localeCompare(b.id);
}

function makeSheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Sheet';
  let name = base;
  let index = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = `(${index})`;
    name = `${base.slice(0, 28 - suffix.length)}${suffix}`;
    index += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function setColumnWidths(sheet: { [key: string]: unknown }, widths: number[]): void {
  sheet['!cols'] = widths.map((wch) => ({ wch }));
}

// ---------------------------------------------------------------------------
// 导出：评价明细 XLSX（当前学期全部批次，按效果行扁平化）
// ---------------------------------------------------------------------------

export interface EvaluationExportResult {
  batchCount: number;
  rowCount: number;
  fileName: string;
}

export async function exportEvaluationXlsx(snapshot: Snapshot): Promise<EvaluationExportResult> {
  const fileName = `class-pets-评价明细-${fileStamp()}.xlsx`;
  const batches = [...snapshot.batches].sort(compareBatchAsc);
  if (batches.length === 0) return { batchCount: 0, rowCount: 0, fileName };

  const XLSX = await import('xlsx');
  const classNames = new Map(snapshot.classes.map((item) => [item.id, item.name] as const));
  const students = new Map(snapshot.students.map((item) => [item.id, item] as const));

  const header = [
    '学期',
    '批次',
    '类型',
    '状态',
    '时间',
    '班级',
    '学生',
    '规则',
    '来源列',
    '原始值',
    '分值',
    '请求变化',
    '实际变化',
    '批次ID',
  ];
  const rows: (string | number)[][] = [header];
  const summaryRows: (string | number)[][] = [
    ['批次ID', '批次标题', '类型', '状态', '时间', '班级', '涉及学生数', '请求变化合计', '实际变化合计', '来源文件'],
  ];

  for (const batch of batches) {
    const className = classNames.get(batch.classId) ?? batch.classId;
    const time = formatDateTime(batch.createdAt);
    let requestedTotal = 0;
    let appliedTotal = 0;

    for (const row of batch.students) {
      requestedTotal += row.requestedDelta;
      appliedTotal += row.appliedDelta;
      const student = students.get(row.studentId);
      const studentLabel = student
        ? `${student.englishName}${student.chineseName ? `（${student.chineseName}）` : ''}`
        : row.rawName;

      if (row.effects.length === 0) {
        rows.push([
          snapshot.term.name,
          batch.title,
          batchKindLabel(batch.kind),
          batchStatusLabel(batch.status),
          time,
          className,
          studentLabel,
          '（无生效规则）',
          '',
          '',
          '',
          row.requestedDelta,
          row.appliedDelta,
          batch.id,
        ]);
        continue;
      }

      for (const effect of row.effects) {
        rows.push([
          snapshot.term.name,
          batch.title,
          batchKindLabel(batch.kind),
          batchStatusLabel(batch.status),
          time,
          className,
          studentLabel,
          effect.ruleName,
          effect.columnName,
          effect.rawText,
          effect.points,
          row.requestedDelta,
          row.appliedDelta,
          batch.id,
        ]);
      }
    }

    summaryRows.push([
      batch.id,
      batch.title,
      batchKindLabel(batch.kind),
      batchStatusLabel(batch.status),
      time,
      className,
      batch.students.length,
      requestedTotal,
      appliedTotal,
      batch.source?.fileName ?? '',
    ]);
  }

  const workbook = XLSX.utils.book_new();
  const detailSheet = XLSX.utils.aoa_to_sheet(rows);
  setColumnWidths(detailSheet, [14, 26, 8, 8, 18, 16, 18, 16, 22, 14, 8, 10, 10, 22]);
  XLSX.utils.book_append_sheet(workbook, detailSheet, '评价明细');

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  setColumnWidths(summarySheet, [22, 28, 8, 8, 18, 16, 12, 14, 14, 28]);
  XLSX.utils.book_append_sheet(workbook, summarySheet, '批次汇总');

  XLSX.writeFile(workbook, fileName, { compression: true });
  return { batchCount: batches.length, rowCount: rows.length - 1, fileName };
}

// ---------------------------------------------------------------------------
// 导出：当前学期成绩 XLSX（按班 sheet，各规则累计分来自 active 批次 ruleTotals）
// ---------------------------------------------------------------------------

export interface TermScoreExportResult {
  classCount: number;
  studentCount: number;
  fileName: string;
}

export async function exportTermScoresXlsx(
  snapshot: Snapshot,
  petNames: Record<string, string> = {},
): Promise<TermScoreExportResult> {
  const fileName = `class-pets-学期成绩-${sanitizeFileNamePart(snapshot.term.name)}-${fileStamp()}.xlsx`;
  const classes = activeClasses(snapshot);
  if (classes.length === 0) return { classCount: 0, studentCount: 0, fileName };

  const XLSX = await import('xlsx');
  const thresholds = snapshot.settings.levelThresholds;
  const activeTermBatches = snapshot.batches.filter((batch) => batch.status === 'active');

  // 规则列：按规则名称合并（各班规则副本同名合并为一列，避免重复计数）；
  // 先按通用规则库 sortOrder，再按各班规则，最后追加批次里出现但规则库缺失的规则
  const ruleNames = new Set<string>();
  const studentRuleTotals = new Map<string, Map<string, number>>();
  for (const batch of activeTermBatches) {
    for (const row of batch.students) {
      let totals = studentRuleTotals.get(row.studentId);
      if (!totals) {
        totals = new Map<string, number>();
        studentRuleTotals.set(row.studentId, totals);
      }
      for (const item of row.ruleTotals) {
        totals.set(item.ruleName, (totals.get(item.ruleName) ?? 0) + item.points);
        ruleNames.add(item.ruleName);
      }
    }
  }
  const orderedRuleNames: string[] = [];
  const pushRuleName = (name: string): void => {
    if (ruleNames.has(name) && !orderedRuleNames.includes(name)) orderedRuleNames.push(name);
  };
  for (const rule of libraryRules(snapshot)) pushRuleName(rule.name);
  const sortedClassRules = snapshot.rules
    .filter((rule) => rule.scope !== 'all')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'));
  for (const rule of sortedClassRules) pushRuleName(rule.name);
  for (const name of ruleNames) pushRuleName(name);

  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  // 概况 sheet
  const totalStudents = classes.reduce((sum, item) => sum + activeStudents(snapshot, item.id).length, 0);
  const totalGrowth = classes.reduce(
    (sum, item) => sum + activeStudents(snapshot, item.id).reduce((acc, student) => acc + student.growth, 0),
    0,
  );
  const overviewRows: (string | number)[][] = [
    ['学期', snapshot.term.name],
    ['开始日期', snapshot.term.startedAt],
    ['导出时间', formatDateTime(new Date().toISOString())],
    ['班级数', classes.length],
    ['在读学生数', totalStudents],
    ['成长值合计', totalGrowth],
    ['等级阈值', thresholds.join(' / ')],
    ['统计口径', '成长值/等级为导出时快照；各规则累计分 = 本学期 active 批次 ruleTotals 之和（已撤回/已更正批次不计）'],
  ];
  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  setColumnWidths(overviewSheet, [16, 86]);
  XLSX.utils.book_append_sheet(workbook, overviewSheet, makeSheetName('学期概况', usedNames));

  for (const classroom of classes) {
    const students = activeStudents(snapshot, classroom.id);
    const header = [
      '学生英文名',
      '中文名',
      '学号',
      '成长值',
      '等级',
      '宠物',
      ...orderedRuleNames.map((ruleName) => `规则：${ruleName}`),
    ];
    const rows: (string | number)[][] = [header];
    for (const student of students) {
      const totals = studentRuleTotals.get(student.id);
      rows.push([
        student.englishName,
        student.chineseName ?? '',
        student.studentNo ?? '',
        student.growth,
        `Lv.${levelOf(student.growth, thresholds)}`,
        petNames[student.petId] ?? student.petId,
        ...orderedRuleNames.map((ruleName) => totals?.get(ruleName) ?? 0),
      ]);
    }
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    setColumnWidths(sheet, [16, 12, 12, 9, 8, 12, ...orderedRuleNames.map(() => 14)]);
    XLSX.utils.book_append_sheet(workbook, sheet, makeSheetName(classroom.name, usedNames));
  }

  XLSX.writeFile(workbook, fileName, { compression: true });
  return { classCount: classes.length, studentCount: totalStudents, fileName };
}

// ---------------------------------------------------------------------------
// 导出：归档成绩 XLSX（班级/学生/英文名/中文名/学号/最终成长值/等级/宠物）
// ---------------------------------------------------------------------------

export interface ArchiveScoreExportResult {
  studentCount: number;
  fileName: string;
}

export async function exportArchiveScoresXlsx(
  archive: TermArchive,
  petNames: Record<string, string> = {},
): Promise<ArchiveScoreExportResult> {
  const XLSX = await import('xlsx');
  const fileName = `class-pets-归档成绩-${sanitizeFileNamePart(archive.name)}-${archive.startedAt}.xlsx`;
  const archiveSnapshot = archive.snapshot;
  const thresholds = archiveSnapshot.levelThresholds;
  const classes = [...archiveSnapshot.classes].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'),
  );
  const classOrder = new Map(classes.map((item, index) => [item.id, index] as const));

  const activeStudentsOfArchive = archiveSnapshot.students
    .filter((student) => student.active)
    .sort((a, b) => {
      const classDiff = (classOrder.get(a.classId) ?? Number.MAX_SAFE_INTEGER) - (classOrder.get(b.classId) ?? Number.MAX_SAFE_INTEGER);
      if (classDiff !== 0) return classDiff;
      return a.sortOrder - b.sortOrder || a.englishName.localeCompare(b.englishName);
    });

  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const overviewRows: (string | number)[][] = [
    ['归档学期', archive.name],
    ['起止日期', `${archive.startedAt} ~ ${archive.endedAt}`],
    ['归档时间', formatDateTime(archive.archivedAt)],
    ['导出时间', formatDateTime(new Date().toISOString())],
    ['班级数', archive.summary.classCount],
    ['归档学生数（含已删除）', archive.summary.studentCount],
    ['导出在读学生数', activeStudentsOfArchive.length],
    ['批次总数', archive.summary.batchCount],
    ['有效批次数', archive.summary.activeBatchCount],
    ['总成长值', archive.summary.totalGrowth],
    ['等级阈值', thresholds.join(' / ')],
  ];
  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  setColumnWidths(overviewSheet, [24, 40]);
  XLSX.utils.book_append_sheet(workbook, overviewSheet, makeSheetName('归档概况', usedNames));

  const header = ['班级', '学生', '英文名', '中文名', '学号', '最终成长值', '等级', '宠物'];
  const rows: (string | number)[][] = [header];
  for (const student of activeStudentsOfArchive) {
    const classroom = classes.find((item) => item.id === student.classId);
    const className = classroom?.name ?? '未知班级';
    const chinese = student.chineseName?.trim() ?? '';
    const display = chinese !== '' ? `${chinese}（${student.englishName}）` : student.englishName;
    rows.push([
      className,
      display,
      student.englishName,
      chinese,
      student.studentNo ?? '',
      student.growth,
      `Lv.${levelOf(student.growth, thresholds)}`,
      petNames[student.petId] ?? student.petId,
    ]);
  }
  const scoreSheet = XLSX.utils.aoa_to_sheet(rows);
  setColumnWidths(scoreSheet, [20, 22, 16, 12, 12, 12, 8, 12]);
  XLSX.utils.book_append_sheet(workbook, scoreSheet, makeSheetName('归档成绩', usedNames));

  // 不在 classes 中的班级 id 已归入「未知班级」行
  XLSX.writeFile(workbook, fileName, { compression: true });
  return { studentCount: activeStudentsOfArchive.length, fileName };
}
