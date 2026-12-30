/**
 * styles.xml 解析：fills / cellXfs / dxfs + 颜色归类（清单 9.3 已知色表 + RGB 启发式）。
 *  - 单元格静态填充：cellXfs[s].fillId → fills[fillId]；仅 patternType="solid" 才算；
 *  - dxf 填充色：dxf > fill > patternFill；颜色多在 bgColor（兼容 fgColor）；仅字体色 → null；
 *  - 红/绿判断不依赖 dxfId 顺序（不同工作簿 dxf0/dxf1 含义可能相反）。
 */
import { childElements, getAttr, parseXml } from './xml';
import type { ParsedFill, WorkbookStyles } from './types';

export type ColorClass = 'red' | 'green' | 'other' | 'none';

export const KNOWN_RED: ReadonlySet<string> = new Set(['FFC7CE', 'FF0000', 'C00000']);
export const KNOWN_GREEN: ReadonlySet<string> = new Set(['C6EFCE', '00B050', '92D050']);

/** 把 ARGB/RGB/#RRGGBB 规范为 6 位大写 hex；非法返回 null */
export function normalizeRgb(rgb: string | null | undefined): string | null {
  if (rgb === null || rgb === undefined) return null;
  let h = String(rgb).trim().toUpperCase();
  if (h.startsWith('#')) h = h.slice(1);
  if (h.length === 8) h = h.slice(2);
  if (h.length !== 6 || !/^[0-9A-F]{6}$/.test(h)) return null;
  return h;
}

/** 颜色语义归类（清单 9.3）：已知红/绿 → RGB 启发式 → other/none */
export function classifyColor(rgb: string | null | undefined): ColorClass {
  const h = normalizeRgb(rgb);
  if (h === null) return 'none';
  if (KNOWN_RED.has(h)) return 'red';
  if (KNOWN_GREEN.has(h)) return 'green';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if (r >= 150 && r >= 1.25 * g && r >= 1.25 * b) return 'red';
  if (g >= 130 && g >= 1.15 * r && g >= 1.15 * b) return 'green';
  return 'other';
}

function colorAttrRgb(el: Element | null): string | null {
  if (!el) return null;
  const rgb = getAttr(el, 'rgb');
  if (rgb === null || rgb === '') return null;
  return normalizeRgb(rgb);
}

function parseColorableFill(fillEl: Element | null): { patternType: string | null; fg: string | null; bg: string | null } | null {
  if (!fillEl) return null;
  const pattern = childElements(fillEl, 'patternFill')[0] ?? null;
  if (!pattern) return null;
  const fgEl = childElements(pattern, 'fgColor')[0] ?? null;
  const bgEl = childElements(pattern, 'bgColor')[0] ?? null;
  return {
    patternType: getAttr(pattern, 'patternType'),
    fg: colorAttrRgb(fgEl),
    bg: colorAttrRgb(bgEl),
  };
}

/** 解析 styles.xml */
export function parseStyles(xml: string): WorkbookStyles {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const fills: ParsedFill[] = [];
  const fillsEl = childElements(root, 'fills')[0] ?? null;
  if (fillsEl) {
    for (const fillEl of childElements(fillsEl, 'fill')) {
      const parsed = parseColorableFill(fillEl);
      fills.push(parsed ?? { patternType: null, fg: null, bg: null });
    }
  }

  const cellXfs: number[] = [];
  const cellXfsEl = childElements(root, 'cellXfs')[0] ?? null;
  if (cellXfsEl) {
    for (const xf of childElements(cellXfsEl, 'xf')) {
      const raw = getAttr(xf, 'fillId');
      const n = raw === null ? 0 : Number(raw);
      cellXfs.push(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
    }
  }

  const dxfs: (string | null)[] = [];
  const dxfsEl = childElements(root, 'dxfs')[0] ?? null;
  if (dxfsEl) {
    for (const dxf of childElements(dxfsEl, 'dxf')) {
      let color: string | null = null;
      const fillEl = childElements(dxf, 'fill')[0] ?? null;
      const parsed = parseColorableFill(fillEl);
      if (parsed) {
        const pt = parsed.patternType;
        const solidLike = pt === 'solid' || (pt === null && (parsed.bg !== null || parsed.fg !== null));
        if (solidLike) color = parsed.bg ?? parsed.fg;
      }
      dxfs.push(color);
    }
  }

  return { fills, cellXfs, dxfs };
}

/** 静态实心填充色（6 位 hex）；非 solid 或不存在返回 null */
export function staticFillHex(styles: WorkbookStyles, styleIndex: number): string | null {
  const fillId = styles.cellXfs[styleIndex] ?? 0;
  const fill = styles.fills[fillId];
  if (!fill || fill.patternType !== 'solid') return null;
  return fill.fg ?? fill.bg ?? null;
}
