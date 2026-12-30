/**
 * 解析层入口：
 *   parseWorkbook(buffer, fileName) → ParsedWorkbook（候选 sheet 摘要列表）
 *   parseSheet(workbook, sheetName, options) → ParsedSheet（含列策略自动识别、口语颜色、数据行、sourceHash）
 *
 * 计分（effects/ruleTotals）不在此处，由 features/import/plan.ts 调 core.computeRowEffects 完成。
 */
import { hashPayload, nameKey, normalizeCellText, type OralColor } from '@class-pets/core';
import { resolveOralColor } from './condfmt';
import { detectSheet } from './layout';
import { gridCellValue, loadWorkbookHandle } from './read-grid';
import { cellRef, columnIndexToLetter } from './refs';
import type {
  ParsedCell,
  ParsedImageRef,
  ParsedSheet,
  ParsedStudentRow,
  ParsedWorkbook,
  ParseSheetOptions,
  ParseWorkbookOptions,
  SheetSummary,
  SheetHandle,
  SourceHashPayload,
  WorkbookHandle,
} from './types';

function hiddenNamesOf(handle: WorkbookHandle, sheet: SheetHandle, mainCol: number | null, rows: number[]): string[] {
  if (mainCol === null) return [];
  const out: string[] = [];
  for (const r of rows) {
    const v = gridCellValue(handle, sheet.name, r, mainCol).value;
    const s = v === null ? '' : normalizeCellText(v);
    if (s !== '') out.push(s);
  }
  return out;
}

export function summarizeSheet(handle: WorkbookHandle, sheetName: string): SheetSummary {
  const sheet = handle.sheets.get(sheetName);
  if (!sheet) throw new Error(`工作表不存在：${sheetName}`);
  const det = detectSheet(handle, sheetName);
  const hiddenRowNumbers = det.hiddenRowNumbers;
  const hiddenSet = new Set(hiddenRowNumbers);
  const rowCount = det.studentRows.filter((r) => !hiddenSet.has(r)).length;
  return {
    sheetName,
    index: sheet.index,
    state: sheet.state,
    title: det.title,
    headerPreview: det.headerPreview,
    lessonNo: det.lesson.lessonNo,
    titleLessonNo: det.lesson.titleLessonNo,
    sheetNameLessonNo: det.lesson.sheetNameLessonNo,
    lessonNoSource: det.lesson.lessonNoSource,
    lessonNoConflict: det.lesson.lessonNoConflict,
    isTemplateLike: det.isTemplateLike,
    isCandidate: det.isCandidate,
    hasItemRow: det.hasItemRow,
    rowCount,
    hiddenCount: hiddenRowNumbers.length,
    totalRows: det.studentRows.length,
    hiddenRowNumbers,
    hiddenNames: hiddenNamesOf(handle, sheet, det.mainNameCol, hiddenRowNumbers),
    ...(det.warning !== undefined ? { warning: det.warning } : {}),
  };
}

/** 读取工作簿并列出所有 sheet 摘要 / 候选 */
export async function parseWorkbook(
  buffer: ArrayBuffer,
  fileName: string,
  _options: ParseWorkbookOptions = {},
): Promise<ParsedWorkbook> {
  const handle = await loadWorkbookHandle(buffer);
  const sheets: SheetSummary[] = handle.sheetOrder.map((name) => summarizeSheet(handle, name));
  return {
    fileName,
    fileSize: buffer.byteLength,
    sheetNames: handle.sheetOrder.slice(),
    sheets,
    candidates: sheets.filter((s) => s.isCandidate),
    imageCount: handle.images.size,
    handle,
  };
}

function findHeaderIconCount(sheet: SheetHandle, dataStartRow: number | null): number {
  let count = 0;
  for (const meta of sheet.rawCells.values()) {
    if (meta.hasDispimg && (dataStartRow === null || meta.row < dataStartRow)) count += 1;
  }
  return count;
}

function imageRefFor(handle: WorkbookHandle, id: string): ParsedImageRef {
  const found = handle.images.get(id);
  if (found) return { ...found };
  return { id, hash: null, dataURL: null, mime: null, resolved: false };
}

/** 解析指定 sheet（options 变化时重新调用即可；不带内部缓存，结果只依赖 handle + options） */
export async function parseSheet(
  workbook: ParsedWorkbook,
  sheetName: string,
  options: ParseSheetOptions = {},
): Promise<ParsedSheet> {
  const handle = workbook.handle;
  const sheet = handle.sheets.get(sheetName);
  if (!sheet) throw new Error(`工作表不存在：${sheetName}`);
  const det = detectSheet(handle, sheetName, options);
  const includeHidden = options.includeHidden === true;
  const warnings: string[] = [];
  if (det.lesson.conflictWarning) warnings.push(det.lesson.conflictWarning);
  if (det.lesson.lessonNo === null) warnings.push('标题未含课次号，需手动填写课次');
  if (det.manualApplied) warnings.push('已应用手动表头区域调整');

  const studentRows: ParsedStudentRow[] = [];
  if (det.mainNameCol !== null) {
    const mainCol = det.mainNameCol;
    const cnCol = det.chineseNameCol;
    const rightCol = det.rightNameCols.length > 0 ? (det.rightNameCols[0] as number) : null;
    for (const r of det.studentRows) {
      const nameVal = gridCellValue(handle, sheetName, r, mainCol).value;
      const student = normalizeCellText(nameVal);
      if (student === '') continue;
      const cnVal = cnCol !== null ? gridCellValue(handle, sheetName, r, cnCol).value : null;
      const cnText = cnVal === null ? '' : normalizeCellText(cnVal);
      const rightVal = rightCol !== null ? gridCellValue(handle, sheetName, r, rightCol).value : null;
      const rightText = rightVal === null ? '' : normalizeCellText(rightVal);
      const hidden = sheet.hiddenRows.has(r);
      const cells: ParsedCell[] = [];
      for (const col of det.columns) {
        const gv = gridCellValue(handle, sheetName, r, col.index);
        const rawMeta = sheet.rawCells.get(cellRef(r, col.index));
        const styleIndex = rawMeta?.styleIndex ?? 0;
        let image: ParsedImageRef | undefined;
        if (rawMeta?.hasDispimg && rawMeta.dispimgId) {
          image = imageRefFor(handle, rawMeta.dispimgId);
        }
        const valueText = image ? `[image:${image.hash ?? image.id}]` : normalizeCellText(gv.value);
        const cell: ParsedCell = {
          column: col.letter,
          columnIndex: col.index,
          columnName: col.name,
          columnNormalized: col.normalized,
          policy: col.policy,
          raw: gv.value,
          valueText,
          ...(gv.formula !== null ? { formula: gv.formula } : {}),
        };
        if (image) cell.image = image;
        if (col.policy === 'oral_days') {
          cell.oral = resolveOralColor(r, col.index, gv.value, styleIndex, handle.styles, sheet.cfRules);
        }
        cells.push(cell);
      }
      studentRows.push({
        row: r,
        student,
        chineseName: cnText === '' ? null : cnText,
        rightName: rightText === '' ? null : rightText,
        hidden,
        cells,
      });
    }
  }

  const visibleRows = studentRows.filter((row) => !row.hidden);
  const hiddenRows = studentRows.filter((row) => row.hidden);
  const hiddenRowNumbers = hiddenRows.map((row) => row.row);
  const hiddenSkipped = includeHidden ? [] : hiddenRows.map((row) => row.student);

  // ---- sourceHash：可见（或包含隐藏）学生行 + 列名 + 规范化值 + 口语颜色标签 ----
  const hashRows = includeHidden ? studentRows : visibleRows;
  const payload: SourceHashPayload = {
    version: 1,
    columns: det.columns.map((c) => ({ name: c.normalized })),
    rows: hashRows.map((row) => ({
      student: nameKey(row.student),
      cells: row.cells.map((cell) => {
        const item: { column: string; value: string; oral?: OralColor; image?: string } = {
          column: cell.columnNormalized,
          value: cell.valueText,
        };
        if (cell.oral) item.oral = cell.oral.color;
        if (cell.image) item.image = cell.image.hash ?? cell.image.id;
        return item;
      }),
    })),
  };
  const sourceHash = await hashPayload(payload);

  return {
    fileName: workbook.fileName,
    sheetName,
    sheetIndex: sheet.index,
    sheetState: sheet.state,
    title: det.title,
    headerPreview: det.headerPreview,
    lessonNo: det.lesson.lessonNo,
    titleLessonNo: det.lesson.titleLessonNo,
    sheetNameLessonNo: det.lesson.sheetNameLessonNo,
    lessonNoSource: det.lesson.lessonNoSource,
    lessonNoConflict: det.lesson.lessonNoConflict,
    warnings,
    headerRow: det.headerRow,
    projectRow: det.projectRow,
    dataStartRow: det.dataStartRow,
    dataEndRow: det.dataEndRow,
    nameColumn: det.mainNameCol !== null ? columnIndexToLetter(det.mainNameCol) : null,
    rightNameColumns: det.rightNameCols.map((c) => columnIndexToLetter(c)),
    chineseNameColumn: det.chineseNameCol !== null ? columnIndexToLetter(det.chineseNameCol) : null,
    projectColStart: det.projectColStart !== null ? columnIndexToLetter(det.projectColStart) : null,
    projectColEnd: det.projectColEnd !== null ? columnIndexToLetter(det.projectColEnd) : null,
    columns: det.columns,
    ignoredColumns: det.ignoredColumns,
    rows: studentRows,
    visibleRows,
    hiddenRows,
    hiddenSkipped,
    hiddenRowNumbers,
    visibleCount: visibleRows.length,
    hiddenCount: hiddenRows.length,
    totalRows: studentRows.length,
    includeHidden,
    merges: sheet.mergeRanges.slice(),
    headerIconCount: findHeaderIconCount(sheet, det.dataStartRow),
    sourceHash,
    sourceHashPayload: payload,
    manualApplied: det.manualApplied,
  };
}
