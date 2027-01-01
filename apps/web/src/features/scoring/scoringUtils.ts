/**
 * 加减分操作台的纯计算工具：
 *  - buildScorePreview：按 core 的 0 下限截断规则预览每名学生的成长值/等级变化；
 *  - describeScoreResult：生成 Toast 文案（含截断 / 升级 / 降级摘要）；
 *  - buildPreviewNotices：确认弹窗中的逐人提示；
 *  - parsePointsInput：自定义分值输入校验（−50..+50 非 0 整数）；
 *  - groupRulesByCategory：按分类分组并保持 sortOrder。
 */
import {
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
  RULE_CATEGORIES,
  levelOf,
  levelProgress,
  type Rule,
  type Student,
} from '@class-pets/core';
import { signedText } from '../../lib/format';

export interface ScorePreviewItem {
  student: Student;
  /** 请求变化（带符号） */
  requested: number;
  /** 实际变化（考虑 0 下限） */
  applied: number;
  /** 是否被 0 下限截断 */
  trimmed: boolean;
  growthBefore: number;
  growthAfter: number;
  levelBefore: number;
  levelAfter: number;
  percentBefore: number;
  percentAfter: number;
}

export interface ScorePreviewSummary {
  items: ScorePreviewItem[];
  count: number;
  requestedTotal: number;
  appliedTotal: number;
  trimmedCount: number;
  trimmedItems: ScorePreviewItem[];
  levelUpItems: ScorePreviewItem[];
  levelDownItems: ScorePreviewItem[];
}

/** 与 core score.manual / score.custom 的 appliedDelta 计算保持一致 */
export function buildScorePreview(
  students: readonly Student[],
  points: number,
  thresholds: readonly number[],
): ScorePreviewSummary {
  const items: ScorePreviewItem[] = students.map((student) => {
    const growthBefore = Math.max(0, Math.floor(Number.isFinite(student.growth) ? student.growth : 0));
    const applied = Math.max(0, growthBefore + points) - growthBefore;
    const growthAfter = growthBefore + applied;
    return {
      student,
      requested: points,
      applied,
      trimmed: applied !== points,
      growthBefore,
      growthAfter,
      levelBefore: levelOf(growthBefore, thresholds),
      levelAfter: levelOf(growthAfter, thresholds),
      percentBefore: levelProgress(growthBefore, thresholds).percent,
      percentAfter: levelProgress(growthAfter, thresholds).percent,
    };
  });
  const requestedTotal = items.reduce((sum, item) => sum + item.requested, 0);
  const appliedTotal = items.reduce((sum, item) => sum + item.applied, 0);
  const trimmedItems = items.filter((item) => item.trimmed);
  const levelUpItems = items.filter((item) => item.levelAfter > item.levelBefore);
  const levelDownItems = items.filter((item) => item.levelAfter < item.levelBefore);
  return {
    items,
    count: items.length,
    requestedTotal,
    appliedTotal,
    trimmedCount: trimmedItems.length,
    trimmedItems,
    levelUpItems,
    levelDownItems,
  };
}

export interface ScorePreviewNotices {
  trimmed: string[];
  levelUp: string[];
  levelDown: string[];
}

/** 确认弹窗里的逐人提示（X 已为 0；Y 降到 Lv.2；Z 升到 Lv.2…） */
export function buildPreviewNotices(
  preview: ScorePreviewSummary,
  nameOf: (student: Student) => string,
): ScorePreviewNotices {
  return {
    trimmed: preview.trimmedItems.map(
      (item) =>
        `${nameOf(item.student)} 成长值已为 0，实际扣减 ${signedText(item.applied)}（请求 ${signedText(item.requested)}）`,
    ),
    levelUp: preview.levelUpItems.map(
      (item) =>
        `${nameOf(item.student)} 将升到 Lv.${item.levelAfter}（成长值 ${item.growthBefore} → ${item.growthAfter}）`,
    ),
    levelDown: preview.levelDownItems.map(
      (item) =>
        `${nameOf(item.student)} 将降到 Lv.${item.levelAfter}（成长值 ${item.growthBefore} → ${item.growthAfter}）`,
    ),
  };
}

export interface ScoreResultMeta {
  /** 来自命令返回的 requestedDelta / appliedDelta / trimmedCount（缺省用本地预览） */
  requestedDelta?: number;
  appliedDelta?: number;
  trimmedCount?: number;
}

function formatNameList(items: readonly ScorePreviewItem[], nameOf: (student: Student) => string, max = 3): string {
  const names = items.slice(0, max).map((item) => nameOf(item.student));
  const suffix = items.length > max ? ` 等 ${items.length} 人` : '';
  return `${names.join('、')}${suffix}`;
}

/**
 * Toast 文案：
 *  - 单人：「已给 Ada +1（老师点名表扬）· Lv.1 → Lv.2」
 *  - 多人：「已给 3 人 +1（老师点名表扬）· 实际 +2（1 人成长值已为 0，无法再扣）· 降级 1 人（Cindy）」
 */
export function describeScoreResult(input: {
  preview: ScorePreviewSummary;
  points: number;
  label: string;
  targetText: string;
  multi: boolean;
  nameOf: (student: Student) => string;
  meta?: ScoreResultMeta;
}): string {
  const { preview, points, label, targetText, multi, nameOf, meta } = input;
  const requestedTotal = meta?.requestedDelta ?? preview.requestedTotal;
  const appliedTotal = meta?.appliedDelta ?? preview.appliedTotal;
  const trimmedCount = meta?.trimmedCount ?? preview.trimmedCount;

  if (!multi) {
    const item = preview.items[0];
    let message = `已给 ${targetText} ${signedText(points)}（${label}）`;
    if (item) {
      if (trimmedCount > 0 || item.trimmed) {
        message += ` · 成长值已为 0，实际扣减 ${signedText(item.applied)}`;
      }
      if (item.levelAfter !== item.levelBefore) {
        message += ` · Lv.${item.levelBefore} → Lv.${item.levelAfter}`;
      }
    }
    return message;
  }

  let message = `已给 ${preview.count} 人 ${signedText(points)}（${label}）`;
  if (appliedTotal !== requestedTotal || trimmedCount > 0) {
    message += ` · 实际 ${signedText(appliedTotal)}（${trimmedCount} 人成长值已为 0，无法再扣）`;
  }
  const extra: string[] = [];
  if (preview.levelUpItems.length > 0) {
    extra.push(`升级 ${preview.levelUpItems.length} 人（${formatNameList(preview.levelUpItems, nameOf)}）`);
  }
  if (preview.levelDownItems.length > 0) {
    extra.push(`降级 ${preview.levelDownItems.length} 人（${formatNameList(preview.levelDownItems, nameOf)}）`);
  }
  if (extra.length > 0) message += ` · ${extra.join('；')}`;
  return message;
}

// ---------------------------------------------------------------------------
// 自定义分值输入
// ---------------------------------------------------------------------------

export interface PointsParseResult {
  value: number | null;
  error: string | null;
}

/** 解析自定义分值输入：支持 +3 / -3 / −3（U+2212）/ 全角数字；返回规范化整数或中文错误 */
export function parsePointsInput(raw: string): PointsParseResult {
  const normalized = raw
    .normalize('NFKC')
    .replace(/[\u2212\u2012\u2013\u2014]/g, '-')
    .replace(/\s+/g, '')
    .trim();
  if (normalized === '') return { value: null, error: '请输入分值' };
  if (!/^[+-]?\d+$/.test(normalized)) return { value: null, error: '分值必须是非 0 整数（例如 +3 或 −2）' };
  const value = Number(normalized);
  if (!Number.isSafeInteger(value)) return { value: null, error: '分值必须是非 0 整数' };
  if (value === 0) return { value: null, error: '自定义分值不能为 0' };
  if (value < CUSTOM_SCORE_MIN || value > CUSTOM_SCORE_MAX) {
    return { value: null, error: `分值须在 ${signedText(CUSTOM_SCORE_MIN)} 到 ${signedText(CUSTOM_SCORE_MAX)} 之间` };
  }
  return { value, error: null };
}

export const CUSTOM_POINTS_MIN = CUSTOM_SCORE_MIN;
export const CUSTOM_POINTS_MAX = CUSTOM_SCORE_MAX;

// ---------------------------------------------------------------------------
// 规则分组
// ---------------------------------------------------------------------------

export interface RuleGroup {
  category: string;
  rules: Rule[];
}

/** 按分类分组：学习类 / 行为类 / 健康类在前（固定顺序），其它自定义分类按出现顺序排在后面 */
export function groupRulesByCategory(rules: readonly Rule[]): RuleGroup[] {
  const sorted = [...rules].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'));
  const map = new Map<string, Rule[]>();
  for (const rule of sorted) {
    const list = map.get(rule.category);
    if (list) list.push(rule);
    else map.set(rule.category, [rule]);
  }
  const groups: RuleGroup[] = [];
  for (const category of RULE_CATEGORIES) {
    const list = map.get(category);
    if (list && list.length > 0) {
      groups.push({ category, rules: list });
      map.delete(category);
    }
  }
  for (const [category, list] of map) {
    if (list.length > 0) groups.push({ category, rules: list });
  }
  return groups;
}

/** 分类 → 色调 class（学习蓝 / 行为琥珀 / 健康绿 / 自定义灰） */
export function categoryToneClass(category: string): string {
  switch (category) {
    case '学习类指标':
      return 'is-learning';
    case '行为类指标':
      return 'is-behavior';
    case '健康类指标':
      return 'is-health';
    default:
      return 'is-custom';
  }
}
