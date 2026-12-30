/**
 * 成长值、等级与进度（清单 6.1，按 8 阶段/每级一张图调整）
 *
 *  - 单一净成长值 growth（整数，最低 0，可降级；满级后继续累计但等级保持 8）；
 *  - 等级 = growth 所在阈值区间（1..8），不落库，实时派生；
 *  - 宠物阶段索引 = level - 1（0..7 ↔ Lv.1..Lv.8，每级一张图，不再做 4 阶段合并）。
 */
import { DEFAULT_LEVEL_THRESHOLDS, LEVEL_COUNT } from './constants';

export interface LevelProgress {
  /** 当前等级 1..8 */
  level: number;
  /** 宠物素材阶段索引 0..7（= level - 1，每级一张图） */
  petIndex: number;
  /** 本级已累计的成长值（非满级：growth − 本级下限；满级：growth − 倒数第二级下限） */
  current: number;
  /** 本级区间宽度（升到下一级所需增量；满级为最后一级区间宽度） */
  required: number;
  /** 距下一级还差的成长值（满级为 0） */
  remaining: number;
  /** 本级进度百分比 0..100 整数（满级恒为 100） */
  percent: number;
  /** 是否已满级（Lv.8） */
  isMax: boolean;
}

/** 成长值归一化：非有限数 → 0；向下取整；下限 0 */
export function normalizeGrowth(growth: number): number {
  if (typeof growth !== 'number' || !Number.isFinite(growth)) return 0;
  return Math.max(0, Math.floor(growth));
}

/** 校验成长曲线：长度 8、首项 0、严格递增的非负整数 */
export function isValidThresholds(thresholds: readonly number[] | null | undefined): boolean {
  if (!Array.isArray(thresholds) || thresholds.length !== LEVEL_COUNT) return false;
  if (thresholds[0] !== 0) return false;
  for (let i = 0; i < thresholds.length; i += 1) {
    const value = thresholds[i] as number;
    if (!Number.isInteger(value) || value < 0) return false;
    if (i > 0 && value <= (thresholds[i - 1] as number)) return false;
  }
  return true;
}

/** 非法/缺失时回退到默认曲线，始终返回可用的 8 项副本 */
export function resolveThresholds(thresholds?: readonly number[] | null): number[] {
  return isValidThresholds(thresholds)
    ? [...(thresholds as readonly number[])]
    : [...DEFAULT_LEVEL_THRESHOLDS];
}

/** 等级 1..8：growth 低于 0 按 0 处理；超过满级阈值仍为 8 */
export function levelOf(growth: number, thresholds: readonly number[] = DEFAULT_LEVEL_THRESHOLDS): number {
  const table = resolveThresholds(thresholds);
  const value = normalizeGrowth(growth);
  let level = 1;
  for (let i = 1; i < table.length; i += 1) {
    if (value >= (table[i] as number)) level = i + 1;
    else break;
  }
  return level;
}

/** 宠物 8 阶段索引（0..7）：Lv.1 → 0，…，Lv.8 → 7 */
export function petStageIndex(level: number): number {
  const lv = Math.min(LEVEL_COUNT, Math.max(1, Math.round(Number.isFinite(level) ? level : 1)));
  return lv - 1;
}

/** 当前等级区间进度 */
export function levelProgress(
  growth: number,
  thresholds: readonly number[] = DEFAULT_LEVEL_THRESHOLDS,
): LevelProgress {
  const table = resolveThresholds(thresholds);
  const value = normalizeGrowth(growth);
  const level = levelOf(value, table);
  const isMax = level === table.length;
  const petIndex = petStageIndex(level);

  if (isMax) {
    const spanStart = table[table.length - 2] as number;
    const spanEnd = table[table.length - 1] as number;
    const required = spanEnd - spanStart;
    return {
      level,
      petIndex,
      current: value - spanStart,
      required,
      remaining: 0,
      percent: 100,
      isMax: true,
    };
  }

  const floor = table[level - 1] as number;
  const next = table[level] as number;
  const required = next - floor;
  const current = value - floor;
  const remaining = next - value;
  const percent = required > 0 ? Math.max(0, Math.min(100, Math.round((current / required) * 100))) : 0;
  return { level, petIndex, current, required, remaining, percent, isMax: false };
}
