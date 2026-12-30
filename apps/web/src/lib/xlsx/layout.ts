/**
 * 表头 / 数据区 / 列策略布局识别（T2.4a，清单 9.2）。
 *
 * 关键口径（来自真实工作簿结论 docs/spikes/real-workbooks.md）：
 *  - 主名称列 = 最左侧「下方有数据」的英文名/姓名/学生/name 表头候选列；其右侧同名候选列 = 重复英文名列
 *    （好学 sheet 6 的 Q23 多一条隐藏姓名，若按“数据最多”会误选 Q）；
 *  - 项目名行 = 表头行之后首个含 出勤 / 课堂表现列 / 口语打卡 的行（真实为第 4 行）；提示行 = 项目名行 + 1；
 *  - 数据起始行 = 项目名行 + 2；数据结束 = 主英文名连续 2 行空 / 行首 `【` / 合计|统计|平均|备注；
 *  - 项目列 = 出勤列 …（右侧重复英文名列 − 1）；无重复英文名列时到项目名行最后一个非空项目名；
 *  - 重复英文名列、其右侧统计/辅助列（COUNTIF 等）、中文名/序号/左侧英文名/空列全部忽略；
 *  - 跟补行 / 备注行（主英文名为空）不是学生行。
 */
import { detectPolicyKind, normalizeHeader, type ColumnPolicyKind } from '@class-pets/core';
import { gridBounds, gridCellValue } from './read-grid';
import { columnIndexToLetter, columnLetterToIndex, parseSqref } from './refs';
import type {
  CellRange,
  ParsedColumn,
  ParsedIgnoredColumn,
  ParseSheetOptions,
  SheetHandle,
  WorkbookHandle,
} from './types';

export const NAME_HEADERS: ReadonlySet<string> = new Set(['英文名', '姓名', '学生', 'name', 'englishname']);
export const STOP_ROW_WORDS: ReadonlySet<string> = new Set(['合计', '统计', '平均', '备注']);
export const TEMPLATE_SHEET_NAMES: ReadonlySet<string> = new Set(['模板', '说明', '说明页', 'template', 'template页']);
const ATTENDANCE_PREFIX = '出勤';
const CLASSROOM_POLICY_PREFIXES: readonly string[] = ['专注力', '互动', '坐姿', '纪律', '卫生'];

export interface MergedResolver {
  ranges: CellRange[];
  value(row: number, col: number): string | number | null;
}

/** 合并单元格取值：命中合并区时取左上角值，否则取本单元格值 */
export function makeMergedResolver(handle: WorkbookHandle, sheet: SheetHandle): MergedResolver {
  const ranges: CellRange[] = [];
  for (const ref of sheet.mergeRanges) {
    const parsed = parseSqref(ref);
    if (parsed[0]) ranges.push(parsed[0]);
  }
  return {
    ranges,
    value(row: number, col: number): string | number | null {
      for (const r of ranges) {
        if (r.r1 <= row && row <= r.r2 && r.c1 <= col && col <= r.c2) {
          return gridCellValue(handle, sheet.name, r.r1, r.c1).value;
        }
      }
      return gridCellValue(handle, sheet.name, row, col).value;
    },
  };
}

export function parseTitleLessonNo(title: string): number | null {
  const m = /lesson\s*(\d+)/i.exec(title);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

export function parseSheetNameLessonNo(sheetName: string): number | null {
  const s = sheetName.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LessonInfo {
  titleLessonNo: number | null;
  sheetNameLessonNo: number | null;
  lessonNo: number | null;
  lessonNoSource: 'title' | 'sheetName' | null;
  lessonNoConflict: boolean;
  conflictWarning: string | null;
}

export function resolveLessonInfo(title: string, sheetName: string): LessonInfo {
  const titleLessonNo = parseTitleLessonNo(title);
  const sheetNameLessonNo = parseSheetNameLessonNo(sheetName);
  const lessonNo = titleLessonNo ?? sheetNameLessonNo;
  const lessonNoSource: 'title' | 'sheetName' | null =
    titleLessonNo !== null ? 'title' : sheetNameLessonNo !== null ? 'sheetName' : null;
  const lessonNoConflict = titleLessonNo !== null && sheetNameLessonNo !== null && titleLessonNo !== sheetNameLessonNo;
  const conflictWarning = lessonNoConflict
    ? `标题解析为 Lesson${titleLessonNo}，与 sheet 名 ${sheetNameLessonNo} 不一致，以标题为准`
    : null;
  return { titleLessonNo, sheetNameLessonNo, lessonNo, lessonNoSource, lessonNoConflict, conflictWarning };
}

function asTrimmedString(v: string | number | null): string {
  if (v === null) return '';
  return String(v).trim();
}

/** 从原始值提取标题（第 1–2 行首个含 学情反馈/Lesson/反馈表 的字符串；否则首个非空字符串） */
export function extractTitle(handle: WorkbookHandle, sheetName: string, maxCol: number): string {
  let fallback = '';
  for (let r = 1; r <= 2; r += 1) {
    for (let c = 1; c <= maxCol; c += 1) {
      const v = gridCellValue(handle, sheetName, r, c).value;
      if (typeof v !== 'string') continue;
      const s = v.trim();
      if (s === '') continue;
      if (fallback === '') fallback = s;
      if (s.includes('学情反馈') || /lesson/i.test(s) || s.includes('反馈表')) return s;
    }
  }
  return fallback;
}

export interface DetectedSheet {
  title: string;
  headerPreview: string;
  lesson: LessonInfo;
  headerRow: number | null;
  projectRow: number | null;
  dataStartRow: number | null;
  dataEndRow: number | null;
  mainNameCol: number | null;
  rightNameCols: number[];
  chineseNameCol: number | null;
  seqCol: number | null;
  projectColStart: number | null;
  projectColEnd: number | null;
  columns: ParsedColumn[];
  ignoredColumns: ParsedIgnoredColumn[];
  /** 学生行（主英文名非空，数据起止范围内；含隐藏行） */
  studentRows: number[];
  hiddenRowNumbers: number[];
  hasItemRow: boolean;
  isTemplateLike: boolean;
  isCandidate: boolean;
  manualApplied: boolean;
  warning?: string;
}

function normalizeColInput(input: string | number | undefined | null): number | null {
  if (input === undefined || input === null) return null;
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 1 ? Math.floor(input) : null;
  }
  const s = input.trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n >= 1 ? n : null;
  }
  const idx = columnLetterToIndex(s);
  return Number.isFinite(idx) && idx >= 1 ? idx : null;
}

function buildGroupLabel(value: string | number | null): string | undefined {
  if (value === null) return undefined;
  const s = String(value).trim();
  if (s === '') return undefined;
  const nh = normalizeHeader(s);
  if (NAME_HEADERS.has(nh) || nh.startsWith('中文名') || nh === '序号' || nh === '学号') return undefined;
  if (s.includes('（发送时可隐藏）') || s.includes('(发送时可隐藏)')) return undefined;
  return s;
}

/** 位置检测主函数（options 支持手动覆盖） */
export function detectSheet(handle: WorkbookHandle, sheetName: string, options: ParseSheetOptions = {}): DetectedSheet {
  const sheet = handle.sheets.get(sheetName);
  if (!sheet) throw new Error(`工作表不存在：${sheetName}`);
  const bounds = gridBounds(handle, sheetName);
  const maxRow = Math.max(bounds.maxRow, 1);
  const maxCol = Math.max(bounds.maxCol, 1);
  const merged = makeMergedResolver(handle, sheet);
  const title = extractTitle(handle, sheetName, maxCol);
  const lesson = resolveLessonInfo(title, sheetName);
  const headerPreview = title.split('\n')[0] ?? title;
  const isTemplateLike = TEMPLATE_SHEET_NAMES.has(normalizeHeader(sheetName));

  const manualApplied = Boolean(
    options.headerRow ||
      options.itemRow ||
      options.dataStartRow ||
      options.dataEndRow !== undefined ||
      options.nameColumn !== undefined ||
      (options.ignoredColumns && options.ignoredColumns.length > 0),
  );

  // ---- 名称表头行 ----
  let autoHeaderRow: number | null = null;
  for (let r = 1; r <= Math.min(10, maxRow); r += 1) {
    let hit = false;
    for (let c = 1; c <= maxCol; c += 1) {
      if (NAME_HEADERS.has(normalizeHeader(asTrimmedString(merged.value(r, c))))) {
        hit = true;
        break;
      }
    }
    if (hit) {
      autoHeaderRow = r;
      break;
    }
  }
  const manualHeaderRow = options.headerRow !== undefined && Number.isFinite(options.headerRow) && options.headerRow >= 1 ? Math.floor(options.headerRow) : null;
  const headerRow = manualHeaderRow ?? autoHeaderRow;

  const emptyResult = (hasItemRowFlag = false): DetectedSheet => ({
    title,
    headerPreview,
    lesson,
    headerRow,
    projectRow: null,
    dataStartRow: null,
    dataEndRow: null,
    mainNameCol: null,
    rightNameCols: [],
    chineseNameCol: null,
    seqCol: null,
    projectColStart: null,
    projectColEnd: null,
    columns: [],
    ignoredColumns: [],
    studentRows: [],
    hiddenRowNumbers: [],
    hasItemRow: hasItemRowFlag,
    isTemplateLike,
    isCandidate: false,
    manualApplied,
    ...(lesson.conflictWarning ? { warning: lesson.conflictWarning } : {}),
  });

  if (headerRow === null) return emptyResult(false);

  let nameCols: number[] = [];
  for (let c = 1; c <= maxCol; c += 1) {
    if (NAME_HEADERS.has(normalizeHeader(asTrimmedString(merged.value(headerRow, c))))) nameCols.push(c);
  }
  if (nameCols.length === 0) {
    // 手动指定 headerRow 但该行没有名称候选时，尝试沿用自动行候选（若不同）
    if (autoHeaderRow !== null) {
      for (let c = 1; c <= maxCol; c += 1) {
        if (NAME_HEADERS.has(normalizeHeader(asTrimmedString(merged.value(autoHeaderRow, c))))) nameCols.push(c);
      }
    }
    if (nameCols.length === 0) return emptyResult(false);
  }

  // 主名称列：最左侧有数据的候选（避免右侧重复列多出个别名字反超）；手动 nameColumn 优先
  const dataCount = (col: number): number => {
    let n = 0;
    for (let r = headerRow + 1; r <= maxRow; r += 1) {
      const v = gridCellValue(handle, sheetName, r, col).value;
      if (v !== null && String(v).trim() !== '') n += 1;
    }
    return n;
  };
  const manualNameCol = normalizeColInput(options.nameColumn ?? null);
  let mainNameCol: number;
  if (manualNameCol !== null) {
    mainNameCol = manualNameCol;
  } else {
    const withData = nameCols.filter((c) => dataCount(c) > 0);
    mainNameCol = withData.length > 0 ? (withData[0] as number) : (nameCols[0] as number);
  }
  const rightNameCols = nameCols.filter((c) => c > mainNameCol);

  // 中文名列 / 序号列（表头行内）
  let chineseNameCol: number | null = null;
  let seqCol: number | null = null;
  for (let c = 1; c <= maxCol; c += 1) {
    const nh = normalizeHeader(asTrimmedString(merged.value(headerRow, c)));
    if (chineseNameCol === null && nh.startsWith('中文名')) chineseNameCol = c;
    if (seqCol === null && nh === '序号') seqCol = c;
  }

  // ---- 项目名行 ----
  let autoProjectRow: number | null = null;
  for (let r = headerRow + 1; r <= Math.min(12, maxRow); r += 1) {
    for (let c = 1; c <= maxCol; c += 1) {
      const nh = normalizeHeader(asTrimmedString(merged.value(r, c)));
      if (nh === '') continue;
      if (nh.startsWith(ATTENDANCE_PREFIX) || nh.includes('口语打卡') || CLASSROOM_POLICY_PREFIXES.some((p) => nh.startsWith(p))) {
        autoProjectRow = r;
        break;
      }
    }
    if (autoProjectRow !== null) break;
  }
  const manualProjectRow = options.itemRow !== undefined && Number.isFinite(options.itemRow) && options.itemRow >= 1 ? Math.floor(options.itemRow) : null;
  const projectRow = manualProjectRow ?? autoProjectRow ?? headerRow + 2;
  const hasItemRow = autoProjectRow !== null || manualProjectRow !== null;

  // ---- 数据起止 ----
  const dataStartRow = options.dataStartRow !== undefined && Number.isFinite(options.dataStartRow) && options.dataStartRow >= 1
    ? Math.floor(options.dataStartRow)
    : projectRow + 2;
  const manualDataEnd = options.dataEndRow !== undefined && Number.isFinite(options.dataEndRow) && options.dataEndRow >= 1
    ? Math.floor(options.dataEndRow)
    : null;

  const studentRows: number[] = [];
  let dataEndRow: number | null;
  if (manualDataEnd !== null) {
    const end = Math.min(manualDataEnd, maxRow);
    for (let r = dataStartRow; r <= end; r += 1) {
      const s = asTrimmedString(gridCellValue(handle, sheetName, r, mainNameCol).value);
      if (s === '' || s.startsWith('【') || STOP_ROW_WORDS.has(s)) continue;
      studentRows.push(r);
    }
    dataEndRow = end;
  } else {
    let lastStudent: number | null = null;
    let blankStreak = 0;
    for (let r = dataStartRow; r <= maxRow; r += 1) {
      const s = asTrimmedString(gridCellValue(handle, sheetName, r, mainNameCol).value);
      if (s.startsWith('【') || STOP_ROW_WORDS.has(s)) break;
      if (s !== '') {
        studentRows.push(r);
        lastStudent = r;
        blankStreak = 0;
      } else {
        blankStreak += 1;
        if (blankStreak >= 2 && lastStudent !== null) break;
      }
    }
    dataEndRow = lastStudent;
  }
  const hiddenRowNumbers = studentRows.filter((r) => sheet.hiddenRows.has(r));

  // ---- 项目列范围 ----
  const rightMin = rightNameCols.length > 0 ? Math.min(...rightNameCols) : null;
  let projectColStart: number | null = null;
  const searchMax = rightMin ?? maxCol;
  for (let c = 1; c <= searchMax; c += 1) {
    if (normalizeHeader(asTrimmedString(merged.value(projectRow, c))).startsWith(ATTENDANCE_PREFIX)) {
      projectColStart = c;
      break;
    }
  }
  if (projectColStart === null) {
    const occupied = [mainNameCol, chineseNameCol, seqCol, ...rightNameCols].filter((x): x is number => x !== null);
    projectColStart = (occupied.length > 0 ? Math.max(...occupied) : 0) + 1;
  }
  let projectColEnd: number;
  if (rightMin !== null) {
    projectColEnd = rightMin - 1;
  } else {
    projectColEnd = projectColStart - 1;
    for (let c = projectColStart; c <= maxCol; c += 1) {
      if (normalizeHeader(asTrimmedString(merged.value(projectRow, c))) !== '') projectColEnd = c;
    }
  }

  const manualIgnored = new Set<number>();
  for (const item of options.ignoredColumns ?? []) {
    const idx = normalizeColInput(item);
    if (idx !== null) manualIgnored.add(idx);
  }

  const columns: ParsedColumn[] = [];
  const ignoredColumns: ParsedIgnoredColumn[] = [];
  const headerName = (col: number): string => asTrimmedString(merged.value(projectRow, col)) || asTrimmedString(merged.value(headerRow, col));

  for (let c = projectColStart; c <= projectColEnd; c += 1) {
    const headerRaw = merged.value(projectRow, c);
    const header = headerRaw === null ? '' : String(headerRaw).trim();
    if (header === '') {
      if (manualIgnored.has(c)) {
        ignoredColumns.push({ index: c, letter: columnIndexToLetter(c), header: headerName(c), reason: 'manual' });
      } else {
        // 空列忽略：记录以便向导提示（真实目标表项目区间内没有空列）
        ignoredColumns.push({ index: c, letter: columnIndexToLetter(c), header: '', reason: 'empty' });
      }
      continue;
    }
    if (manualIgnored.has(c)) {
      ignoredColumns.push({ index: c, letter: columnIndexToLetter(c), header, reason: 'manual' });
      continue;
    }
    const normalized = normalizeHeader(header);
    const policy: ColumnPolicyKind = detectPolicyKind(header);
    const group = buildGroupLabel(merged.value(headerRow, c));
    const hintRaw = merged.value(projectRow + 1, c);
    const hint = hintRaw === null ? undefined : String(hintRaw).trim() || undefined;
    columns.push({
      index: c,
      letter: columnIndexToLetter(c),
      name: header,
      normalized,
      policy,
      ...(group !== undefined ? { group } : {}),
      ...(hint !== undefined ? { hint } : {}),
      samples: [],
    });
  }

  // 样例值（按首次出现顺序，最多 5 个）
  for (const col of columns) {
    const counts = new Map<string, number>();
    for (const r of studentRows) {
      let v: string | number | null = gridCellValue(handle, sheetName, r, col.index).value;
      if (v === null) continue;
      if (typeof v === 'string') v = v.trim();
      if (v === '') continue;
      const text = String(v);
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    col.samples = [...counts.entries()].slice(0, 5).map(([value, count]) => ({ value, count }));
  }

  // 忽略列清单（用于向导提示）
  const ignored: ParsedIgnoredColumn[] = [];
  if (chineseNameCol !== null) {
    ignored.push({ index: chineseNameCol, letter: columnIndexToLetter(chineseNameCol), header: asTrimmedString(merged.value(headerRow, chineseNameCol)), reason: 'chinese_name' });
  }
  if (seqCol !== null) {
    ignored.push({ index: seqCol, letter: columnIndexToLetter(seqCol), header: asTrimmedString(merged.value(headerRow, seqCol)), reason: 'seq' });
  }
  ignored.push({ index: mainNameCol, letter: columnIndexToLetter(mainNameCol), header: asTrimmedString(merged.value(headerRow, mainNameCol)), reason: 'name' });
  for (const rc of rightNameCols) {
    ignored.push({ index: rc, letter: columnIndexToLetter(rc), header: asTrimmedString(merged.value(headerRow, rc)), reason: 'duplicate_name' });
  }
  for (const item of ignoredColumns) ignored.push(item);

  // 右侧统计/辅助列：右重复列右侧（或项目列右侧）有内容的列
  const scanFrom = rightMin !== null ? rightMin + 1 : projectColEnd + 1;
  const scanRows = [projectRow, projectRow + 1, ...studentRows, ...(dataEndRow !== null ? [Math.min(maxRow, dataEndRow + 1)] : [])];
  for (let c = scanFrom; c <= maxCol; c += 1) {
    let hasContent = false;
    for (const r of scanRows) {
      const v = gridCellValue(handle, sheetName, r, c).value;
      if (v !== null && String(v).trim() !== '') {
        hasContent = true;
        break;
      }
    }
    if (hasContent) {
      const itemHeader = asTrimmedString(merged.value(projectRow, c));
      const hdr = asTrimmedString(merged.value(headerRow, c));
      const header = itemHeader !== '' ? itemHeader : hdr !== '' ? hdr : columnIndexToLetter(c);
      ignored.push({ index: c, letter: columnIndexToLetter(c), header, reason: 'stats' });
    }
  }
  // 表格左侧非名称列（如学号等）
  for (let c = 1; c < projectColStart; c += 1) {
    if (c === chineseNameCol || c === seqCol || c === mainNameCol) continue;
    const hdrRowVal = asTrimmedString(merged.value(headerRow, c));
    const itemVal = asTrimmedString(merged.value(projectRow, c));
    if (hdrRowVal !== '' || itemVal !== '') {
      ignored.push({ index: c, letter: columnIndexToLetter(c), header: hdrRowVal || itemVal, reason: 'before_table' });
    }
  }
  ignored.sort((a, b) => a.index - b.index);
  // 去重（同 index 只保留首条）
  const seenIgnored = new Set<number>();
  const ignoredUnique: ParsedIgnoredColumn[] = [];
  for (const item of ignored) {
    if (seenIgnored.has(item.index)) continue;
    seenIgnored.add(item.index);
    ignoredUnique.push(item);
  }

  const isCandidate = hasItemRow && columns.length > 0 && studentRows.length > 0 && !isTemplateLike;
  const warningParts: string[] = [];
  if (lesson.conflictWarning) warningParts.push(lesson.conflictWarning);
  if (isTemplateLike) warningParts.push('模板/说明页默认不作为导入候选（可手动选择并填写课次）');

  return {
    title,
    headerPreview,
    lesson,
    headerRow,
    projectRow,
    dataStartRow,
    dataEndRow,
    mainNameCol,
    rightNameCols,
    chineseNameCol,
    seqCol,
    projectColStart,
    projectColEnd,
    columns,
    ignoredColumns: ignoredUnique,
    studentRows,
    hiddenRowNumbers,
    hasItemRow,
    isTemplateLike,
    isCandidate,
    manualApplied,
    ...(warningParts.length > 0 ? { warning: warningParts.join('；') } : {}),
  };
}
