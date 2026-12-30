/**
 * 反馈表 xlsx 解析层类型（T2.4a/b/c）。
 *
 * 解析层只负责「输入 ArrayBuffer → 结构化 ParsedSheet」：
 *  - Grid 值来自 SheetJS（值/公式/合并），隐藏行/样式/条件格式/图片来自 JSZip 原始 XML；
 *  - 计分规则不在这里实现（由 features/import/plan.ts 调 @class-pets/core 的 computeRowEffects）；
 *  - 颜色标签（oralColor）与规范化内容哈希（sourceHash）在这里产出，直接供 plan 层使用。
 */
import type JSZip from 'jszip';
import type { WorkSheet as SheetJsWorkSheet, WorkBook as SheetJsWorkBook } from 'xlsx';
import type { ColumnPolicyKind, OralColor } from '@class-pets/core';

// ---------------------------------------------------------------------------
// 基础几何 / 原始 XML 索引
// ---------------------------------------------------------------------------
export interface CellRange {
  c1: number;
  r1: number;
  c2: number;
  r2: number;
}

export interface RawCellMeta {
  ref: string;
  row: number;
  col: number;
  /** cellXfs 索引（<c s="...">），缺省 0 */
  styleIndex: number;
  /** <c t="...">，缺省 null（数值） */
  type: string | null;
  /** 公式文本（不含前导 =；共享公式从属为空字符串） */
  formula: string | null;
  /** <v> 原始文本（已解码） */
  value: string | null;
  /** 公式或缓存值是否含 DISPIMG（表头图标或数据行图片） */
  hasDispimg: boolean;
  dispimgId: string | null;
}

export interface ParsedFill {
  patternType: string | null;
  /** 6 位大写 RGB（仅 rgb 颜色；theme/indexed 为 null） */
  fg: string | null;
  bg: string | null;
}

export interface WorkbookStyles {
  fills: ParsedFill[];
  /** cellXfs[s] = fillId */
  cellXfs: number[];
  /** dxfs[dxfId] = 6 位大写 RGB 填充色；font-only / 非实心为 null */
  dxfs: (string | null)[];
}

export interface ParsedCfRule {
  sqref: string;
  type: string;
  operator: string | null;
  formulas: string[];
  dxfId: number | null;
  priority: number;
  order: number;
  ranges: CellRange[];
}

export interface SheetHandle {
  name: string;
  index: number;
  part: string;
  state: string;
  rawCells: Map<string, RawCellMeta>;
  hiddenRows: Set<number>;
  mergeRanges: string[];
  rawSheet: Document;
  cfRules: ParsedCfRule[];
  grid: SheetJsWorkSheet;
}

export interface WorkbookHandle {
  zip: JSZip;
  sheetJs: SheetJsWorkBook;
  sheetOrder: string[];
  sheets: Map<string, SheetHandle>;
  styles: WorkbookStyles;
  /** DISPIMG ID → 图片哈希/dataURL */
  images: Map<string, ParsedImageRef>;
  zipPartNames: Set<string>;
}

// ---------------------------------------------------------------------------
// 图片（数据行 DISPIMG 能力；表头图标忽略但仍解析映射）
// ---------------------------------------------------------------------------
export interface ParsedImageRef {
  id: string;
  /** 图片字节 SHA-256 前 16 位 hex；无法解析时为 null */
  hash: string | null;
  /** data:image/png;base64,...（供向导展示） */
  dataURL: string | null;
  mime: string | null;
  resolved: boolean;
}

// ---------------------------------------------------------------------------
// 解析结果
// ---------------------------------------------------------------------------
export type LessonNoSource = 'title' | 'sheetName';

export interface ParsedOralColor {
  color: OralColor;
  source: 'static' | 'conditional' | 'none';
  /** 命中的颜色 6 位 hex */
  hex: string | null;
  ruleDxfId: number | null;
  rulePriority: number | null;
}

export interface ParsedCell {
  /** 列字母（项目列） */
  column: string;
  /** 列序号（1 起始） */
  columnIndex: number;
  /** 原始项目名（显示用） */
  columnName: string;
  /** 规范化项目名（策略/模板记忆键） */
  columnNormalized: string;
  /** 自动识别的策略（列本身；plan 层可再覆盖） */
  policy: ColumnPolicyKind;
  /** 单元格值：number / string / null（来自 SheetJS 缓存值；日期等已转文本） */
  raw: string | number | null;
  /** 规范化展示文本（core.normalizeCellText） */
  valueText: string;
  /** 若为公式单元格，SheetJS 的公式文本 */
  formula?: string;
  /** 仅 oral_days 列：颜色判定 */
  oral?: ParsedOralColor;
  /** 数据行内嵌图片（DISPIMG）；表头行图片不进入 ParsedCell */
  image?: ParsedImageRef;
}

export interface ParsedStudentRow {
  /** Excel 行号（1 起始） */
  row: number;
  /** 主英文名列原始值（已去首尾空白、压缩空白；用于展示与匹配） */
  student: string;
  /** 中文名（若存在） */
  chineseName: string | null;
  /** 右侧重复英文名列的值（仅校验/展示，不参与计分） */
  rightName: string | null;
  hidden: boolean;
  cells: ParsedCell[];
}

export interface ParsedColumn {
  /** 列序号（1 起始） */
  index: number;
  letter: string;
  /** 原始项目名（保留换行；显示时可自行替换） */
  name: string;
  /** normalizeHeader 后的键 */
  normalized: string;
  /** 自动识别策略 */
  policy: ColumnPolicyKind;
  /** 分组表头（分组行；无则 undefined） */
  group?: string;
  /** 提示行（如「满分100 错1扣5分」「天数」） */
  hint?: string;
  /** 样例值：按首次出现顺序去重，最多 5 个，附出现次数（仅学生行） */
  samples: { value: string; count: number }[];
}

export interface ParsedIgnoredColumn {
  index: number;
  letter: string;
  header: string;
  reason:
    | 'name'
    | 'chinese_name'
    | 'seq'
    | 'duplicate_name'
    | 'stats'
    | 'empty'
    | 'manual'
    | 'before_table';
}

export interface ParsedSheetLayout {
  headerRow: number | null;
  projectRow: number | null;
  dataStartRow: number | null;
  dataEndRow: number | null;
  mainNameCol: number | null;
  mainNameLetter: string | null;
  rightNameCols: number[];
  rightNameLetters: string[];
  chineseNameCol: number | null;
  seqCol: number | null;
  projectColStart: number | null;
  projectColEnd: number | null;
  /** 是否使用了手动覆盖项 */
  manualApplied: boolean;
}

export interface ParsedSheet {
  fileName: string;
  sheetName: string;
  sheetIndex: number;
  sheetState: string;
  title: string;
  headerPreview: string;
  lessonNo: number | null;
  titleLessonNo: number | null;
  sheetNameLessonNo: number | null;
  lessonNoSource: LessonNoSource | null;
  lessonNoConflict: boolean;
  warnings: string[];
  headerRow: number | null;
  projectRow: number | null;
  dataStartRow: number | null;
  dataEndRow: number | null;
  nameColumn: string | null;
  rightNameColumns: string[];
  chineseNameColumn: string | null;
  projectColStart: string | null;
  projectColEnd: string | null;
  /** 有效项目列（不含被忽略列；policy 为自动识别结果） */
  columns: ParsedColumn[];
  ignoredColumns: ParsedIgnoredColumn[];
  /** 全部学生行（可见 + 隐藏；隐藏行带 hidden=true） */
  rows: ParsedStudentRow[];
  /** 可见学生行 */
  visibleRows: ParsedStudentRow[];
  /** 隐藏学生行（学生行中被隐藏者） */
  hiddenRows: ParsedStudentRow[];
  /** 默认跳过时被跳过的隐藏学生姓名（includeHidden=true 时为空） */
  hiddenSkipped: string[];
  /** 隐藏行的 Excel 行号（始终给出，供 UI 展示） */
  hiddenRowNumbers: number[];
  visibleCount: number;
  hiddenCount: number;
  totalRows: number;
  includeHidden: boolean;
  merges: string[];
  /** 表头行中引用的 DISPIMG ID 数（图标，仅统计） */
  headerIconCount: number;
  /** 规范化内容 sourceHash（SHA-256 hex）；参与哈希的内容见 sourceHashPayload */
  sourceHash: string;
  sourceHashPayload: SourceHashPayload;
  manualApplied: boolean;
}

/** sourceHash 的规范化载荷（canonicalStringify → sha256）：可见学生行 + 列名 + 规范化值 + 口语颜色标签 */
export interface SourceHashPayload {
  version: 1;
  columns: { name: string }[];
  rows: {
    student: string;
    cells: { column: string; value: string; oral?: OralColor; image?: string }[];
  }[];
}

// ---------------------------------------------------------------------------
// 工作簿候选列表
// ---------------------------------------------------------------------------
export interface SheetSummary {
  sheetName: string;
  index: number;
  state: string;
  title: string;
  headerPreview: string;
  lessonNo: number | null;
  titleLessonNo: number | null;
  sheetNameLessonNo: number | null;
  lessonNoSource: LessonNoSource | null;
  lessonNoConflict: boolean;
  isTemplateLike: boolean;
  /** 有项目名行 + 至少 1 个学生数据行，且不是模板/说明页 */
  isCandidate: boolean;
  hasItemRow: boolean;
  /** 可见学生行数（主英文名非空且未隐藏） */
  rowCount: number;
  hiddenCount: number;
  totalRows: number;
  hiddenRowNumbers: number[];
  hiddenNames: string[];
  warning?: string;
}

export interface ParsedWorkbook {
  fileName: string;
  fileSize: number;
  sheetNames: string[];
  sheets: SheetSummary[];
  candidates: SheetSummary[];
  /** cellimages 中已解析的图片条目数（无 cellimages 为 0） */
  imageCount: number;
  readonly handle: WorkbookHandle;
}

// ---------------------------------------------------------------------------
// parseSheet 选项
// ---------------------------------------------------------------------------
export interface ParseSheetOptions {
  /** 默认 false：隐藏学生行跳过并进入 hiddenSkipped；true：参与计分且 hiddenSkipped=[] */
  includeHidden?: boolean;
  /** 手动覆盖（向导「手动调整表头区域」） */
  headerRow?: number;
  itemRow?: number;
  dataStartRow?: number;
  dataEndRow?: number;
  /** 主名称列：列字母或 1 起始序号 */
  nameColumn?: string | number;
  /** 额外忽略的项目列：列字母或序号数组 */
  ignoredColumns?: (string | number)[];
}

export interface ParseWorkbookOptions {
  /** 保留字段：目前无额外选项 */
  maxRowsPerSheet?: number;
}
