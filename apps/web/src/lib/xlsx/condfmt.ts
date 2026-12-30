/**
 * 条件格式（conditionalFormatting + dxfs）解析与口语列颜色判定。
 *
 * 规则（清单 9.3 / 真实文件结论）：
 *  静态红/绿  >  条件格式红/绿（cellIs 数值规则，按 priority 升序）  >  无色
 *  - 只取 dxf 填充色：dxf 仅字体色（如「=100」变绿字）不算口语颜色；
 *  - 忽略 expression 斑马纹（MOD(ROW(),2) 蓝 D9E1F4）、dataBar、x14 extLst 扩展；
 *  - 命中的 dxf 若分类为 other（蓝/黄等）继续看下一条红/绿规则；
 *  - dxf 红绿按实际颜色归类，不按 dxfId 顺序。
 */
import { normalizeCellText, parseNumeric } from '@class-pets/core';
import { childElements, getAttr, textOf } from './xml';
import { parseSqref, rangeContains } from './refs';
import { classifyColor, staticFillHex } from './styles';
import type { CellRange, ParsedCfRule, ParsedOralColor, WorkbookStyles } from './types';

/** 解析 sheet XML 的顶层 conditionalFormatting（不含 extLst 里的 x14 扩展） */
export function parseCfRules(sheetRoot: Element): ParsedCfRule[] {
  const rules: ParsedCfRule[] = [];
  let order = 0;
  for (const cfEl of childElements(sheetRoot, 'conditionalFormatting')) {
    const sqref = getAttr(cfEl, 'sqref') ?? '';
    const ranges = parseSqref(sqref);
    for (const ruleEl of childElements(cfEl, 'cfRule')) {
      const dxfRaw = getAttr(ruleEl, 'dxfId');
      const dxfId = dxfRaw === null || dxfRaw === '' ? null : Number(dxfRaw);
      const prioRaw = getAttr(ruleEl, 'priority');
      const priority = prioRaw === null ? 0 : Number(prioRaw);
      const formulas = childElements(ruleEl, 'formula').map((f) => textOf(f));
      rules.push({
        sqref,
        type: getAttr(ruleEl, 'type') ?? '',
        operator: getAttr(ruleEl, 'operator'),
        formulas,
        dxfId: dxfId !== null && Number.isFinite(dxfId) ? Math.floor(dxfId) : null,
        priority: Number.isFinite(priority) ? priority : 0,
        order,
        ranges,
      });
      order += 1;
    }
  }
  return rules;
}

function parseCfNumber(text: string): number | null {
  const cleaned = text.trim().replace(/^=/, '').replace(/^\$/, '').replace(/^"|"$/g, '');
  return parseNumeric(cleaned);
}

function evalNumericOperator(operator: string | null, v: number, f: number): boolean {
  switch (operator) {
    case 'lessThan':
      return v < f;
    case 'lessThanOrEqual':
      return v <= f;
    case 'greaterThan':
      return v > f;
    case 'greaterThanOrEqual':
      return v >= f;
    case 'equal':
      return v === f;
    case 'notEqual':
      return v !== f;
    case 'between':
      // 双公式区间的处理在 ruleMatches 中完成
      return v >= f;
    default:
      return false;
  }
}

/** 判断单条 CF 规则是否命中该单元格（只处理 cellIs；其余类型返回 false） */
export function ruleMatchesCell(rule: ParsedCfRule, row: number, col: number, raw: string | number | null): boolean {
  if (rule.type !== 'cellIs') return false;
  if (rule.formulas.length === 0) return false;
  if (!rule.ranges.some((r: CellRange) => rangeContains(r, row, col))) return false;
  const first = rule.formulas[0] ?? '';
  const isTextLiteral = /^".*"$/.test(first.trim());
  const rawText = normalizeCellText(raw);
  const token = rawText.toLowerCase().replace(/\s+/g, '');
  if (isTextLiteral) {
    const lit = normalizeCellText(first.trim().slice(1, -1)).toLowerCase().replace(/\s+/g, '');
    if (rule.operator === 'equal') return token === lit;
    if (rule.operator === 'notEqual') return token !== lit;
    return false;
  }
  const v = parseNumeric(raw);
  const f = parseCfNumber(first);
  if (v === null || f === null) return false;
  if (rule.operator === 'between' || rule.operator === 'notBetween') {
    const f2 = parseCfNumber(rule.formulas[1] ?? '');
    if (f2 === null) return false;
    const lo = Math.min(f, f2);
    const hi = Math.max(f, f2);
    const inside = v >= lo && v <= hi;
    return rule.operator === 'between' ? inside : !inside;
  }
  return evalNumericOperator(rule.operator, v, f);
}

/** 判定某口语单元格颜色（静态红/绿 → CF 红/绿 → 无色） */
export function resolveOralColor(
  row: number,
  col: number,
  raw: string | number | null,
  styleIndex: number,
  styles: WorkbookStyles,
  cfRules: readonly ParsedCfRule[],
): ParsedOralColor {
  const staticHex = staticFillHex(styles, styleIndex);
  const staticClass = classifyColor(staticHex);
  if (staticClass === 'red' || staticClass === 'green') {
    return { color: staticClass, source: 'static', hex: staticHex, ruleDxfId: null, rulePriority: null };
  }

  const candidates = cfRules
    .filter((rule) => rule.type === 'cellIs' && rule.dxfId !== null)
    .slice()
    .sort((a, b) => {
      const pa = a.priority > 0 ? a.priority : Number.MAX_SAFE_INTEGER;
      const pb = b.priority > 0 ? b.priority : Number.MAX_SAFE_INTEGER;
      return pa !== pb ? pa - pb : a.order - b.order;
    });

  for (const rule of candidates) {
    if (!ruleMatchesCell(rule, row, col, raw)) continue;
    const dxfId = rule.dxfId as number;
    const hex = dxfId >= 0 && dxfId < styles.dxfs.length ? styles.dxfs[dxfId] ?? null : null;
    const cls = classifyColor(hex);
    if (cls === 'red' || cls === 'green') {
      return { color: cls, source: 'conditional', hex, ruleDxfId: dxfId, rulePriority: rule.priority };
    }
    // other（蓝斑马纹等）/ 无色 dxf：不作为口语语义色，继续看下一条规则
  }
  return { color: 'none', source: 'none', hex: null, ruleDxfId: null, rulePriority: null };
}
