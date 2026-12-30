/**
 * 规则库展示元数据（与 core 的固定规则 id 对齐）。
 */
import { RULE_IDS } from '@class-pets/core';

/** 9 条可被自动导入触发的固定规则 id → 触发口径说明（只读提示） */
export const AUTO_TRIGGER_BY_RULE_ID: Record<string, string> = {
  [RULE_IDS.practiceFull]: '默写 / 练习列 = 100（每个满分项目各 +1，任意练习册通用）',
  [RULE_IDS.dictWordFail]: '单词默写 < 阈值（默认 60）/ 未完成 / 加油 / 迟到未完成',
  [RULE_IDS.dictIrregularFail]: '不规则默写 < 阈值（默认 60）/ 未完成 / 加油 / 迟到未完成',
  [RULE_IDS.homeworkMissing]: '课文背诵、词汇抄写、任意练习列 = 未完成 / 未按时完成（默认每列各 −1）',
  [RULE_IDS.oralPass]: '每日口语打卡：无色（合格，4–6 天）',
  [RULE_IDS.oralFull]: '每日口语打卡：绿色（达标，7 天及以上）',
  [RULE_IDS.oralMiss]: '每日口语打卡：红色（不合格，<4 天）',
  [RULE_IDS.reciteDone]: '课文背诵 = ✅ / √',
  [RULE_IDS.late]: '出勤 = 迟到；或默写 / 练习列含「迟到」（默认每生每课至多 −1）',
};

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
