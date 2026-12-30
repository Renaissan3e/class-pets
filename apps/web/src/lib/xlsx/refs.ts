/** A1 引用 / 列字母 / 区域解析工具（纯函数） */
import type { CellRange } from './types';

export function columnIndexToLetter(col: number): string {
  let n = Math.max(1, Math.floor(col));
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function columnLetterToIndex(letter: string): number {
  const s = letter.trim().toUpperCase().replace(/\$/g, '');
  let n = 0;
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) return NaN;
    n = n * 26 + (code - 64);
  }
  return n;
}

export function cellRef(row: number, col: number): string {
  return `${columnIndexToLetter(col)}${row}`;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = columnLetterToIndex(m[1] ?? '');
  const row = Number(m[2]);
  if (!Number.isFinite(col) || col < 1 || !Number.isFinite(row) || row < 1) return null;
  return { row, col };
}

/** 解析 sqref（空格分隔多区域，支持 $ 与单格），返回区域数组；非法片段忽略 */
export function parseSqref(sqref: string): CellRange[] {
  const out: CellRange[] = [];
  for (const part of sqref.split(/\s+/)) {
    if (part === '') continue;
    const pieces = part.split(':');
    const a = parseCellRef(pieces[0] ?? '');
    if (!a) continue;
    const b = pieces.length > 1 ? parseCellRef(pieces[1] ?? '') : a;
    if (!b) continue;
    out.push({
      c1: Math.min(a.col, b.col),
      r1: Math.min(a.row, b.row),
      c2: Math.max(a.col, b.col),
      r2: Math.max(a.row, b.row),
    });
  }
  return out;
}

export function rangeToA1(range: CellRange): string {
  return `${cellRef(range.r1, range.c1)}:${cellRef(range.r2, range.c2)}`;
}

export function rangeContains(range: CellRange, row: number, col: number): boolean {
  return range.c1 <= col && col <= range.c2 && range.r1 <= row && row <= range.r2;
}
