/**
 * 工作簿读取（T2.4a）：
 *  - JSZip 解包读取原始 XML（sharedStrings 不直接使用；值/公式/合并由 SheetJS 网格提供）；
 *  - SheetJS 读取网格、公式与合并（cellFormula: true，缓存值保留）；
 *  - 原始 sheet XML 解析每个单元格的样式索引 s、隐藏行、DISPIMG 公式、条件格式；
 *  - styles.xml 解析 fills / cellXfs / dxfs；cellimages → media 哈希。
 */
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { ensureXmlParser, parseXml, childElements, descendantElements, getAttr, textOf } from './xml';
import { parseStyles } from './styles';
import { parseCfRules } from './condfmt';
import { parseCellImages, resolveZipPath, extractDispimgId } from './cellimages';
import { cellRef, parseCellRef, rangeToA1 } from './refs';
import type { CellRange, ParsedCfRule, ParsedImageRef, RawCellMeta, SheetHandle, WorkbookHandle, WorkbookStyles } from './types';

const EMPTY_STYLES: WorkbookStyles = { fills: [], cellXfs: [], dxfs: [] };

function parseSharedRels(xml: string): Map<string, { type: string; target: string }> {
  const out = new Map<string, { type: string; target: string }>();
  const doc = parseXml(xml);
  for (const rel of descendantElements(doc, 'Relationship')) {
    const id = getAttr(rel, 'Id');
    if (!id) continue;
    out.set(id, { type: getAttr(rel, 'Type') ?? '', target: getAttr(rel, 'Target') ?? '' });
  }
  return out;
}

function sheetMergeStrings(handleSheetJs: XLSX.WorkSheet, rawMerges: string[]): string[] {
  const merges = (handleSheetJs['!merges'] ?? []) as XLSX.Range[];
  if (merges.length === 0) return rawMerges;
  const out: string[] = [];
  for (const m of merges) {
    const range: CellRange = { r1: m.s.r + 1, c1: m.s.c + 1, r2: m.e.r + 1, c2: m.e.c + 1 };
    out.push(rangeToA1(range));
  }
  return out;
}

function parseRawSheetCells(
  root: Element,
): { rawCells: Map<string, RawCellMeta>; hiddenRows: Set<number>; rawMerges: string[] } {
  const rawCells = new Map<string, RawCellMeta>();
  const hiddenRows = new Set<number>();
  const sheetData = childElements(root, 'sheetData')[0] ?? null;
  if (sheetData) {
    for (const rowEl of childElements(sheetData, 'row')) {
      const rowNum = Number(getAttr(rowEl, 'r') ?? '0');
      if (!Number.isFinite(rowNum) || rowNum < 1) continue;
      const hiddenAttr = (getAttr(rowEl, 'hidden') ?? '').toLowerCase();
      if (hiddenAttr === '1' || hiddenAttr === 'true') hiddenRows.add(rowNum);
      for (const cEl of childElements(rowEl, 'c')) {
        const ref = getAttr(cEl, 'r') ?? '';
        const pos = parseCellRef(ref);
        if (!pos) continue;
        const sRaw = Number(getAttr(cEl, 's') ?? '0');
        const type = getAttr(cEl, 't');
        const fEl = childElements(cEl, 'f')[0] ?? null;
        const vEl = childElements(cEl, 'v')[0] ?? null;
        const formula = fEl ? textOf(fEl) : null;
        const value = vEl ? textOf(vEl) : null;
        const formulaText = formula ?? '';
        const valueText = value ?? '';
        const hasDispimg = /DISPIMG/i.test(formulaText) || /DISPIMG/i.test(valueText);
        let dispimgId: string | null = null;
        if (hasDispimg) {
          dispimgId = extractDispimgId(formulaText) ?? extractDispimgId(valueText);
          if (dispimgId === null) {
            // 缓存值可能形如 "=DISPIMG(&quot;ID_...&quot;,1)" 已被 XML 解码；再兜底匹配 ID 串
            const m = /ID_[A-Za-z0-9]+/.exec(formulaText) ?? /ID_[A-Za-z0-9]+/.exec(valueText);
            dispimgId = m ? m[0] : null;
          }
        }
        rawCells.set(ref, {
          ref,
          row: pos.row,
          col: pos.col,
          styleIndex: Number.isFinite(sRaw) && sRaw >= 0 ? Math.floor(sRaw) : 0,
          type,
          formula,
          value,
          hasDispimg,
          dispimgId,
        });
      }
    }
  }
  const rawMerges: string[] = [];
  const mergeCells = childElements(root, 'mergeCells')[0] ?? null;
  if (mergeCells) {
    for (const m of childElements(mergeCells, 'mergeCell')) {
      const ref = getAttr(m, 'ref');
      if (ref) rawMerges.push(ref.replace(/\$/g, ''));
    }
  }
  return { rawCells, hiddenRows, rawMerges };
}

/** 读取 ArrayBuffer 得到内部句柄（解析候选列表/单元格时的共享缓存） */
export async function loadWorkbookHandle(buffer: ArrayBuffer): Promise<WorkbookHandle> {
  await ensureXmlParser();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('无法解压工作簿：文件不是有效的 .xlsx（或已损坏）');
  }
  const zipPartNames = new Set<string>();
  for (const [name, file] of Object.entries(zip.files)) {
    if (!file.dir) zipPartNames.add(name);
  }
  const wbFile = zip.file('xl/workbook.xml');
  const relsFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!wbFile || !relsFile) throw new Error('不是有效的 .xlsx 工作簿（缺少 xl/workbook.xml）');
  const wbXml = await wbFile.async('string');
  const workbookRelsXml = await relsFile.async('string');
  const rels = parseSharedRels(workbookRelsXml);

  const wbDoc = parseXml(wbXml);
  const wbRoot = wbDoc.documentElement;
  const sheetListEl = childElements(wbRoot, 'sheets')[0] ?? null;
  const rawSheets: { name: string; rid: string; state: string }[] = [];
  if (sheetListEl) {
    for (const s of childElements(sheetListEl, 'sheet')) {
      const name = getAttr(s, 'name') ?? '';
      const rid = getAttr(s, 'r:id') ?? getAttr(s, 'id') ?? '';
      const state = getAttr(s, 'state') ?? 'visible';
      if (name !== '') rawSheets.push({ name, rid, state });
    }
  }
  if (rawSheets.length === 0) throw new Error('工作簿中没有工作表');

  // SheetJS 读取网格/公式/合并
  let sheetJs: XLSX.WorkBook;
  try {
    sheetJs = XLSX.read(new Uint8Array(buffer), {
      type: 'array',
      cellFormula: true,
      cellDates: false,
      cellHTML: false,
      cellStyles: false,
      cellNF: false,
      dense: false,
    });
  } catch {
    throw new Error('SheetJS 无法读取该 .xlsx 文件（可能已损坏或被加密）');
  }

  // styles
  let styles: WorkbookStyles = EMPTY_STYLES;
  let stylesPart = 'xl/styles.xml';
  for (const rel of rels.values()) {
    if (rel.type.endsWith('/styles') && rel.target !== '') {
      stylesPart = resolveZipPath('xl', rel.target);
      break;
    }
  }
  const stylesFile = zip.file(stylesPart);
  if (stylesFile) {
    try {
      styles = parseStyles(await stylesFile.async('string'));
    } catch {
      styles = EMPTY_STYLES;
    }
  }

  // cellimages / DISPIMG（无 cellimages 的工作簿返回空 Map）
  let images: Map<string, ParsedImageRef> = new Map();
  try {
    images = await parseCellImages(zip, zipPartNames, workbookRelsXml);
  } catch {
    images = new Map();
  }

  const sheets = new Map<string, SheetHandle>();
  const sheetOrder: string[] = [];
  for (let index = 0; index < rawSheets.length; index += 1) {
    const rawSheet = rawSheets[index] as { name: string; rid: string; state: string };
    const rel = rels.get(rawSheet.rid);
    const target = rel?.target ?? `worksheets/sheet${index + 1}.xml`;
    const part = resolveZipPath('xl', target);
    const xmlFile = zip.file(part);
    if (!xmlFile) continue;
    let xmlText: string;
    try {
      xmlText = await xmlFile.async('string');
    } catch {
      continue;
    }
    let doc: Document;
    try {
      doc = parseXml(xmlText);
    } catch {
      continue;
    }
    const root = doc.documentElement;
    const { rawCells, hiddenRows, rawMerges } = parseRawSheetCells(root);
    const cfRules: ParsedCfRule[] = parseCfRules(root);
    const grid = (sheetJs.Sheets?.[rawSheet.name] ?? {}) as XLSX.WorkSheet;
    const mergeRanges = sheetMergeStrings(grid, rawMerges);
    sheets.set(rawSheet.name, {
      name: rawSheet.name,
      index,
      part,
      state: rawSheet.state,
      rawCells,
      hiddenRows,
      mergeRanges,
      rawSheet: doc,
      cfRules,
      grid,
    });
    sheetOrder.push(rawSheet.name);
  }

  return {
    zip,
    sheetJs,
    sheetOrder,
    sheets,
    styles,
    images,
    zipPartNames,
  };
}

/** SheetJS 网格：取单元格值（缓存值）与公式 */
export function gridCellValue(
  handle: WorkbookHandle,
  sheetName: string,
  row: number,
  col: number,
): { value: string | number | null; formula: string | null; type: string | null } {
  const sheet = handle.sheets.get(sheetName);
  if (!sheet) return { value: null, formula: null, type: null };
  const cell = sheet.grid[cellRef(row, col)] as XLSX.CellObject | undefined;
  if (!cell) return { value: null, formula: null, type: null };
  const t = typeof cell.t === 'string' ? cell.t : null;
  let value: string | number | null;
  if (cell.v === null || cell.v === undefined) {
    value = null;
  } else if (typeof cell.v === 'number') {
    value = Number.isFinite(cell.v) ? cell.v : null;
  } else if (typeof cell.v === 'string') {
    value = cell.v;
  } else if (typeof cell.v === 'boolean') {
    value = cell.v ? 'TRUE' : 'FALSE';
  } else if (cell.v instanceof Date) {
    value = cell.v.toISOString();
  } else if (t === 'e') {
    // 公式错误缓存值：视为无效文本（如 #NAME?）
    value = typeof cell.w === 'string' ? cell.w : String(cell.v);
  } else {
    value = String(cell.v);
  }
  const formula = typeof cell.f === 'string' && cell.f !== '' ? cell.f : null;
  return { value, formula, type: t };
}

export function gridBounds(handle: WorkbookHandle, sheetName: string): { maxRow: number; maxCol: number } {
  const sheet = handle.sheets.get(sheetName);
  const ws = sheet?.grid as (XLSX.WorkSheet & { '!ref'?: string }) | undefined;
  if (ws && typeof ws['!ref'] === 'string') {
    try {
      const range = XLSX.utils.decode_range(ws['!ref']);
      return { maxRow: range.e.r + 1, maxCol: range.e.c + 1 };
    } catch {
      // fallthrough
    }
  }
  let maxRow = 0;
  let maxCol = 0;
  if (sheet) {
    for (const meta of sheet.rawCells.values()) {
      if (meta.row > maxRow) maxRow = meta.row;
      if (meta.col > maxCol) maxCol = meta.col;
    }
  }
  return { maxRow, maxCol };
}
