/**
 * 规则库展示元数据（与 core 的固定规则 id 对齐）。
 */

export const DEFAULT_CATEGORY_ORDER: readonly string[] = ['学习类指标', '行为类指标', '健康类指标'];

export type CategoryTone = 'learning' | 'behavior' | 'health' | 'custom';

export function categoryTone(category: string): CategoryTone {
  if (category === '学习类指标') return 'learning';
  if (category === '行为类指标') return 'behavior';
  if (category === '健康类指标') return 'health';
  return 'custom';
}

/** 规则实际分值文本：+1 / −2（用 U+2212 减号） */
export function ruleSignedLabel(manual: { direction: 'add' | 'deduct'; points: number } | null): string {
  if (manual === null) return '—';
  return manual.direction === 'add' ? `+${manual.points}` : `−${manual.points}`;
}
