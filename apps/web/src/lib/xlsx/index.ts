/** 反馈表 xlsx 解析库公共入口（T2.4a/b/c） */
export * from './types';
export { parseWorkbook, parseSheet, summarizeSheet } from './parser';
export {
  KNOWN_GREEN,
  KNOWN_RED,
  classifyColor,
  normalizeRgb,
  parseStyles,
  staticFillHex,
  type ColorClass,
} from './styles';
export { parseCfRules, resolveOralColor, ruleMatchesCell } from './condfmt';
export { extractDispimgId, parseCellImages, bytesToBase64, resolveZipPath } from './cellimages';
export {
  NAME_HEADERS,
  STOP_ROW_WORDS,
  TEMPLATE_SHEET_NAMES,
  detectSheet,
  extractTitle,
  makeMergedResolver,
  parseSheetNameLessonNo,
  parseTitleLessonNo,
  resolveLessonInfo,
  type DetectedSheet,
  type LessonInfo,
} from './layout';
export { gridBounds, gridCellValue, loadWorkbookHandle } from './read-grid';
export {
  cellRef,
  columnIndexToLetter,
  columnLetterToIndex,
  parseCellRef,
  parseSqref,
  rangeContains,
  rangeToA1,
} from './refs';
