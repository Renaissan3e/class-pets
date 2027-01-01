/**
 * 列策略与计分引擎（清单 6.3 / 9.3 / 9.7）
 *
 * 纯函数：
 *   normalizeHeader / detectPolicyKind  —— 表头规范化与列策略识别
 *   computeColumnEffects                —— 单元格 → 效果列表（未知文本返回 invalid，不擅自计分）
 *   computeRowEffects                   —— 一行学生（一课）→ 去重聚合后的 effects / ruleTotals / requestedDelta
 *
 * 规则默认分值与固定 id 来自 constants.DEFAULT_RULES；调用方可传入 snapshot.rules 以读取
 * 老师调整后的分值、规则名与启停状态。
 */
import {
  COLUMN_POLICY_LABELS,
  DEFAULT_DICTATION_NOT_QUALIFIED_BELOW,
  ORAL_FULL_MIN_DAYS,
  ORAL_PASS_MIN_DAYS,
  RULE_IDS,
  createDefaultRules,
} from './constants';
import type { BatchRuleTotal, ColumnPolicyKind, ID, Rule } from './types';

/** 默认规则库副本（只读使用；仅用于列策略引擎的默认分值与固定 id；已不含 rule.practice_full） */
const DEFAULT_RULES: readonly Rule[] = createDefaultRules();

// ---------------------------------------------------------------------------
// 表头 / 文本 / 数值 规范化
// ---------------------------------------------------------------------------

/** 表头规范化：NFKC → 去所有空白与换行（含零宽字符）→ 小写；保留括号内容用于展示 */
export function normalizeHeader(name: string | null | undefined): string {
  if (name === null || name === undefined) return '';
  return String(name)
    .normalize('NFKC')
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
    .toLowerCase();
}

/** 单元格文本归一化：NFKC、去首尾空白、压缩连续空白（保留大小写与原意，供展示/匹配） */
export function normalizeCellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** 词表匹配用的紧凑小写形式：去所有空白 + 小写 */
function token(value: string | number | null | undefined): string {
  return normalizeCellText(value).toLowerCase().replace(/\s+/g, '');
}

/** 数值解析：支持 number、数字字符串、`100分`（去 `分` 后缀）；非数字返回 null */
export function parseNumeric(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = normalizeCellText(value)
    .replace(/分$/, '')
    .trim();
  if (text === '') return null;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

// ---------------------------------------------------------------------------
// 词表（全部为 token() 之后的小写紧凑形式）
// ---------------------------------------------------------------------------

export const DONE_TOKENS: ReadonlySet<string> = new Set(['✅', '√', '✓', '☑', '✔']);
/** 「只扣明确未完成」 */
export const NOT_DONE_TOKENS: ReadonlySet<string> = new Set(['未完成', '未按时完成', '未交', '缺交']);
/** 空白 / 占位符：任何策略下均为 0，且不告警 */
export const NEUTRAL_TOKENS: ReadonlySet<string> = new Set([
  '',
  '/',
  '—',
  '–',
  '-',
  '--',
  'n/a',
  'na',
  '无',
  '#n/a',
]);

const LATE_FULL = '迟到';
const LATE_NOT_DONE = '迟到未完成';

/** 各策略下已知的「中性/0 分」文本（≠ 空白占位符；未知文本仍会进入 invalid） */
const ATTENDANCE_NEUTRAL = ['✅', '√', '✓', '☑', '✔', '跟补', '调课', '请假', '缺勤', '网课'];

const DICTATION_NEUTRAL = [
  '订正',
  '补',
  '需订正',
  '需要订正',
  '已订正',
  '写错了',
  '免抄',
  '已完成',
  '没带',
  '未带',
  '未带教材',
  '忘带',
];

const RECITATION_NEUTRAL = [
  '订正',
  '补',
  '需订正',
  '需要订正',
  '已订正',
  '已完成',
  '免背',
  '没带',
  '未带',
  '未带教材',
  '忘带',
];

const COPY_NEUTRAL = [
  '免抄',
  '订正',
  '需订正',
  '需要订正',
  '已订正',
  '未写中文',
  '书写潦草',
  '写错了',
  '已完成',
  '补',
  '加油',
  '没带',
  '未带',
  '未带教材',
  '忘带',
];

const PRACTICE_NEUTRAL = [
  '没带',
  '未带',
  '未带教材',
  '忘带',
  '免抄',
  '免做',
  '订正',
  '需订正',
  '需要订正',
  '已订正',
  '写错了',
  '补',
  '已完成',
  '已交',
  '加油',
];

// ---------------------------------------------------------------------------
// 列策略识别
// ---------------------------------------------------------------------------

/** 名称列 / 分组表头 / 统计列：由解析层处理或忽略 */
const IGNORE_HEADER_PREFIXES = ['中文名', '序号', '英文名', '学号', '姓名'];

const IGNORE_HEADER_EXACT: ReadonlySet<string> = new Set([
  'name',
  'englishname',
  'student',
  'studentname',
  '学生',
  'id',
  'no',
  'number',
  '课堂表现',
  '课前检测',
  '课堂检测',
  '习题练习',
  '家庭作业',
  '作业',
  '备注',
  '合计',
  '统计',
  '总计',
  '平均',
  '说明',
]);

const CLASSROOM_RECORD_PREFIXES = ['专注力', '互动', '坐姿', '纪律', '卫生'];

/**
 * 按规范化表头自动识别列策略（清单 6.3，优先级从上到下）：
 * ignore（名称/序号/分组/统计列）→ attendance → classroom_record → dictation →
 * recitation → copy → oral_days → practice。
 */
export function detectPolicyKind(name: string): ColumnPolicyKind {
  const header = normalizeHeader(name);
  if (header === '') return 'ignore';
  if (IGNORE_HEADER_EXACT.has(header)) return 'ignore';
  if (IGNORE_HEADER_PREFIXES.some((prefix) => header.startsWith(prefix))) return 'ignore';
  if (header.startsWith('出勤')) return 'attendance';
  if (CLASSROOM_RECORD_PREFIXES.some((prefix) => header.startsWith(prefix))) return 'classroom_record';
  if (header.startsWith('单词默写') || header.startsWith('不规则默写')) return 'dictation';
  if (header.startsWith('课文背诵')) return 'recitation';
  if (header.startsWith('词汇抄写')) return 'copy';
  if (header.includes('口语打卡') || (header.includes('打卡') && header.includes('天数'))) return 'oral_days';
  return 'practice';
}

/** 根据列名判断默写类型：含「不规则」→ irregular，否则 word */
export function dictationKindOf(columnName: string): 'word' | 'irregular' {
  return normalizeHeader(columnName).includes('不规则') ? 'irregular' : 'word';
}

export function policyLabel(kind: ColumnPolicyKind): string {
  return COLUMN_POLICY_LABELS[kind];
}

// ---------------------------------------------------------------------------
// 效果草稿与单元格结果
// ---------------------------------------------------------------------------

/** 自动导入可触发的 9 类规则（语义 kind → 固定 ruleId） */
export type AutoRuleKind =
  | 'practice_full'
  | 'dict_word_fail'
  | 'dict_irregular_fail'
  | 'homework_missing'
  | 'oral_pass'
  | 'oral_full'
  | 'oral_miss'
  | 'recite_done'
  | 'late';

export const AUTO_RULE_IDS: Record<AutoRuleKind, ID> = {
  practice_full: RULE_IDS.practiceFull,
  dict_word_fail: RULE_IDS.dictWordFail,
  dict_irregular_fail: RULE_IDS.dictIrregularFail,
  homework_missing: RULE_IDS.homeworkMissing,
  oral_pass: RULE_IDS.oralPass,
  oral_full: RULE_IDS.oralFull,
  oral_miss: RULE_IDS.oralMiss,
  recite_done: RULE_IDS.reciteDone,
  late: RULE_IDS.late,
};

export const AUTO_RULE_KINDS: readonly AutoRuleKind[] = Object.freeze([
  'practice_full',
  'dict_word_fail',
  'dict_irregular_fail',
  'homework_missing',
  'oral_pass',
  'oral_full',
  'oral_miss',
  'recite_done',
  'late',
]);

/** 口语打卡颜色：红 = 不合格，绿 = 达标（全勤），none/未提供 = 无色（按数值兜底） */
export type OralColor = 'red' | 'none' | 'green';

export type CellValue = string | number | null | undefined;

export type CellStatus = 'effect' | 'neutral' | 'invalid';

export interface EffectDraft {
  ruleId: ID;
  kind: AutoRuleKind;
  /** 默认规则库下的分值（实际入账时以 snapshot.rules 中配置的分值为准，见 computeRowEffects） */
  points: number;
}

export interface ColumnEval {
  policy: ColumnPolicyKind;
  status: CellStatus;
  /** 规范化后的展示文本（去首尾空白、压缩空白、NFKC） */
  rawText: string;
  effects: EffectDraft[];
  warnings: string[];
  /** 仅 status === 'invalid' 时存在：未知值/不可解析的原因 */
  invalidReason?: string;
}

export interface CellOptions {
  /** 默写类型（来自列名）；缺省 'word' */
  dictationKind?: 'word' | 'irregular';
  /** 默写不合格阈值（数字 < 阈值 → 不合格），默认 60 */
  dictationNotQualifiedBelow?: number;
  /** 口语打卡颜色；缺省/undefined/none 均按数值（或「合格」文本）兜底 */
  oralColor?: OralColor | null;
}

const DEFAULT_POINTS: Record<AutoRuleKind, number> = {
  practice_full: 1,
  dict_word_fail: -1,
  dict_irregular_fail: -1,
  homework_missing: -1,
  oral_pass: 1,
  oral_full: 2,
  oral_miss: -1,
  recite_done: 1,
  late: -1,
};

function draft(kind: AutoRuleKind, points = DEFAULT_POINTS[kind]): EffectDraft {
  return { ruleId: AUTO_RULE_IDS[kind], kind, points };
}

function neutralEval(policy: ColumnPolicyKind, rawText: string): ColumnEval {
  return { policy, status: 'neutral', rawText, effects: [], warnings: [] };
}

function invalidEval(policy: ColumnPolicyKind, rawText: string, reason: string): ColumnEval {
  return { policy, status: 'invalid', rawText, effects: [], warnings: [reason], invalidReason: reason };
}

function effectEval(
  policy: ColumnPolicyKind,
  rawText: string,
  effects: EffectDraft[],
  warnings: string[] = [],
): ColumnEval {
  return { policy, status: 'effect', rawText, effects, warnings };
}

function isNeutralToken(tok: string): boolean {
  return NEUTRAL_TOKENS.has(tok);
}

function inList(list: readonly string[], tok: string): boolean {
  return list.includes(tok);
}

function unknownReason(columnLabel: string, rawText: string): string {
  return `${columnLabel}列出现未识别的值「${rawText}」，未计分，请在导入向导中处理`;
}

/**
 * 计算单个单元格触发的效果列表（清单 6.3）。
 * 未知文本返回 status='invalid' 且 effects=[]，绝不擅自计分。
 */
export function computeColumnEffects(
  policy: ColumnPolicyKind,
  raw: CellValue,
  opts: CellOptions = {},
): ColumnEval {
  const rawText = normalizeCellText(raw);
  const tok = token(raw);

  switch (policy) {
    case 'ignore':
      return neutralEval(policy, rawText);

    case 'classroom_record':
      // 课堂表现五列仅记录，任何值 → 0
      return neutralEval(policy, rawText);

    case 'attendance': {
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      if (tok === LATE_FULL) return effectEval(policy, rawText, [draft('late')]);
      if (inList(ATTENDANCE_NEUTRAL, tok)) return neutralEval(policy, rawText);
      return invalidEval(policy, rawText, unknownReason('出勤', rawText));
    }

    case 'dictation': {
      const failKind: AutoRuleKind = opts.dictationKind === 'irregular' ? 'dict_irregular_fail' : 'dict_word_fail';
      const threshold = opts.dictationNotQualifiedBelow ?? DEFAULT_DICTATION_NOT_QUALIFIED_BELOW;
      const num = parseNumeric(raw);
      if (num !== null) {
        if (num >= 100) return effectEval(policy, rawText, [draft('practice_full')]);
        if (num < threshold) return effectEval(policy, rawText, [draft(failKind)]);
        return neutralEval(policy, rawText); // threshold..<100
      }
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      if (tok === LATE_NOT_DONE) {
        return effectEval(policy, rawText, [draft(failKind), draft('late')]);
      }
      if (tok === LATE_FULL) return effectEval(policy, rawText, [draft('late')]);
      if (tok === '加油') return effectEval(policy, rawText, [draft(failKind)]);
      if (NOT_DONE_TOKENS.has(tok)) return effectEval(policy, rawText, [draft(failKind)]);
      if (inList(DICTATION_NEUTRAL, tok)) return neutralEval(policy, rawText);
      return invalidEval(policy, rawText, unknownReason('默写', rawText));
    }

    case 'recitation': {
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      if (DONE_TOKENS.has(tok)) return effectEval(policy, rawText, [draft('recite_done')]);
      if (NOT_DONE_TOKENS.has(tok)) return effectEval(policy, rawText, [draft('homework_missing')]);
      if (inList(RECITATION_NEUTRAL, tok)) return neutralEval(policy, rawText);
      return invalidEval(policy, rawText, unknownReason('课文背诵', rawText));
    }

    case 'copy': {
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      if (NOT_DONE_TOKENS.has(tok)) return effectEval(policy, rawText, [draft('homework_missing')]);
      if (parseNumeric(raw) !== null) return neutralEval(policy, rawText);
      if (inList(COPY_NEUTRAL, tok) || DONE_TOKENS.has(tok)) return neutralEval(policy, rawText);
      return invalidEval(policy, rawText, unknownReason('词汇抄写', rawText));
    }

    case 'practice': {
      const num = parseNumeric(raw);
      if (num !== null) {
        if (num >= 100) return effectEval(policy, rawText, [draft('practice_full')]);
        return neutralEval(policy, rawText); // 非 100 的数字 → 0
      }
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      if (tok === LATE_NOT_DONE) {
        return effectEval(policy, rawText, [draft('late'), draft('homework_missing')]);
      }
      if (tok === LATE_FULL) return effectEval(policy, rawText, [draft('late')]);
      if (NOT_DONE_TOKENS.has(tok)) return effectEval(policy, rawText, [draft('homework_missing')]);
      if (inList(PRACTICE_NEUTRAL, tok)) return neutralEval(policy, rawText);
      return invalidEval(policy, rawText, unknownReason('练习', rawText));
    }

    case 'oral_days': {
      // `/`、空白、占位符 → 0（即使带了斑马纹颜色）
      if (isNeutralToken(tok)) return neutralEval(policy, rawText);
      const num = parseNumeric(raw);
      const isQualifiedText = tok === '合格';
      if (num === null && !isQualifiedText) {
        return invalidEval(policy, rawText, unknownReason('口语打卡', rawText));
      }
      const numericClass: 'miss' | 'pass' | 'full' = isQualifiedText
        ? 'pass'
        : (num as number) < ORAL_PASS_MIN_DAYS
          ? 'miss'
          : (num as number) >= ORAL_FULL_MIN_DAYS
            ? 'full'
            : 'pass';
      const color = opts.oralColor ?? 'none';
      if (color === 'red') {
        const warnings = numericClass !== 'miss' ? ['颜色与天数不一致，按颜色判定为未达标（−1）'] : [];
        return effectEval(policy, rawText, [draft('oral_miss')], warnings);
      }
      if (color === 'green') {
        const warnings = numericClass !== 'full' ? ['颜色与天数不一致，按颜色判定为全勤（+2）'] : [];
        return effectEval(policy, rawText, [draft('oral_full')], warnings);
      }
      // 无色：数值 / 「合格」兜底
      if (numericClass === 'miss') return effectEval(policy, rawText, [draft('oral_miss')]);
      if (numericClass === 'full') return effectEval(policy, rawText, [draft('oral_full')]);
      return effectEval(policy, rawText, [draft('oral_pass')]);
    }

    default:
      return invalidEval(policy, rawText, `未知的列策略「${String(policy)}」`);
  }
}

// ---------------------------------------------------------------------------
// 规则表（自动导入 9 类规则的分值 / 名称 / 启停）
// ---------------------------------------------------------------------------

export interface AutoRuleInfo {
  ruleId: ID;
  ruleName: string;
  /** 带符号的实际分值（add 为正、deduct 为负） */
  points: number;
  /** autoImport=true 且配置了 manual 才可用（规则被删除后缺失 → enabled=false） */
  enabled: boolean;
}

/** 规则的实际带符号分值：direction === 'add' ? +points : -points；manual 为 null → 0 */
export function ruleSignedPoints(rule: Pick<Rule, 'manual'> | null | undefined): number {
  if (!rule || !rule.manual) return 0;
  const mag = rule.manual.points;
  if (!Number.isFinite(mag)) return 0;
  return rule.manual.direction === 'add' ? mag : -mag;
}

const DEFAULT_RULE_BY_ID: ReadonlyMap<ID, Rule> = new Map(
  DEFAULT_RULES.map((rule) => [rule.id, rule] as const),
);

/** 旧反馈表自动导入兼容的降级元数据（仅用于缺失规则时的展示名称/默认分值与 warning） */
const LEGACY_AUTO_RULE_FALLBACKS: Partial<Record<AutoRuleKind, { ruleName: string; points: number }>> = {
  practice_full: { ruleName: '练习满分', points: 1 },
};

/**
 * 构建自动规则表。rules 省略时使用默认 14 条规则（不含 practice_full）；传入 snapshot.rules 时：
 *  - 读取老师修改后的名称与分值；
 *  - 缺失（被删除，或已从默认库移除的 practice_full）或关闭 autoImport / 无 manual 的规则 enabled=false。
 */
export function buildAutoRuleTable(rules?: readonly Rule[]): Record<AutoRuleKind, AutoRuleInfo> {
  const byId = new Map<ID, Rule>();
  for (const rule of rules ?? DEFAULT_RULES) byId.set(rule.id, rule);
  const table = {} as Record<AutoRuleKind, AutoRuleInfo>;
  for (const kind of AUTO_RULE_KINDS) {
    const ruleId = AUTO_RULE_IDS[kind];
    const def = DEFAULT_RULE_BY_ID.get(ruleId);
    const fallback = LEGACY_AUTO_RULE_FALLBACKS[kind];
    const fallbackName = def?.name ?? fallback?.ruleName ?? ruleId;
    const fallbackPoints = def ? ruleSignedPoints(def) : (fallback?.points ?? DEFAULT_POINTS[kind]);
    const actual = byId.get(ruleId);
    if (!actual) {
      table[kind] = { ruleId, ruleName: fallbackName, points: fallbackPoints, enabled: false };
    } else {
      table[kind] = {
        ruleId,
        ruleName: actual.name || fallbackName,
        points: ruleSignedPoints(actual),
        enabled: actual.archived !== true && actual.autoImport && actual.manual !== null,
      };
    }
  }
  return table;
}

// ---------------------------------------------------------------------------
// 行级聚合（导入：一个学生一课）
// ---------------------------------------------------------------------------

export interface RowCellInput {
  columnName: string;
  /** 缺省时按 columnName 自动识别 */
  policy?: ColumnPolicyKind;
  raw: CellValue;
  oralColor?: OralColor | null;
}

export interface RowEffect extends EffectDraft {
  ruleName: string;
  columnName: string;
  rawText: string;
  warnings: string[];
}

export interface RowInvalidCell {
  columnName: string;
  rawText: string;
  policy: ColumnPolicyKind;
  reason: string;
}

export interface RowEvaluation {
  effects: RowEffect[];
  /** 按 ruleId 汇总（保持首次出现顺序） */
  ruleTotals: BatchRuleTotal[];
  /** Σ ruleTotals.points */
  requestedDelta: number;
  /** 未知文本 / 不可解析单元格（不产生效果；向导据此阻断） */
  invalid: RowInvalidCell[];
  warnings: string[];
}

export interface RowOptions {
  dictationNotQualifiedBelow?: number;
  /** 默认 true：上课迟到每生每课最多一次 */
  latenessOncePerLesson?: boolean;
  /** 默认 true：未完成作业每列各 −1；false 时每生每课最多一次 */
  notDoneStacksPerItem?: boolean;
  /** 规则库（读取自动规则的分值/名称/启停）；省略用默认规则库 */
  rules?: readonly Rule[];
}

/**
 * 一行学生的效果聚合：
 *  - 满分列（旧 practice_full）：规则存在于所传规则表时每个满分列各计分（可累计）；默认库已移除该规则，缺失时按降级跳过并告警；
 *  - 未完成作业：每列各 −1（notDoneStacksPerItem 默认 true）；
 *  - 上课迟到：全课最多 1 次（latenessOncePerLesson 默认 true）；
 *  - 默写不合格、按时完成背诵、口语三类：每列至多 1 次（由 computeColumnEffects 保证）。
 */
export function computeRowEffects(cells: readonly RowCellInput[], opts: RowOptions = {}): RowEvaluation {
  const latenessOnce = opts.latenessOncePerLesson ?? true;
  const stacks = opts.notDoneStacksPerItem ?? true;
  const ruleTable = buildAutoRuleTable(opts.rules);

  const effects: RowEffect[] = [];
  const invalid: RowInvalidCell[] = [];
  const warnings: string[] = [];
  let lateSeen = false;
  let notDoneSeen = false;

  for (const cell of cells) {
    const policy = cell.policy ?? detectPolicyKind(cell.columnName);
    const evalResult = computeColumnEffects(policy, cell.raw, {
      dictationKind: dictationKindOf(cell.columnName),
      dictationNotQualifiedBelow: opts.dictationNotQualifiedBelow,
      oralColor: cell.oralColor,
    });

    for (const warning of evalResult.warnings) {
      warnings.push(`${cell.columnName}：${warning}`);
    }

    if (evalResult.status === 'invalid') {
      invalid.push({
        columnName: cell.columnName,
        rawText: evalResult.rawText,
        policy,
        reason: evalResult.invalidReason ?? '未识别的值',
      });
      continue;
    }
    if (evalResult.status === 'neutral') continue;

    for (const item of evalResult.effects) {
      const info = ruleTable[item.kind];
      if (!info.enabled) {
        warnings.push(`规则「${info.ruleName}」已停用或缺失，已跳过（来源列：${cell.columnName}）`);
        continue;
      }
      if (item.kind === 'late' && latenessOnce) {
        if (lateSeen) continue;
        lateSeen = true;
      }
      if (item.kind === 'homework_missing' && !stacks) {
        if (notDoneSeen) continue;
        notDoneSeen = true;
      }
      effects.push({
        ruleId: info.ruleId,
        kind: item.kind,
        points: info.points,
        ruleName: info.ruleName,
        columnName: cell.columnName,
        rawText: evalResult.rawText,
        warnings: [...evalResult.warnings],
      });
    }
  }

  const totals = new Map<ID, BatchRuleTotal>();
  for (const effect of effects) {
    const existing = totals.get(effect.ruleId);
    if (existing) existing.points += effect.points;
    else totals.set(effect.ruleId, { ruleId: effect.ruleId, ruleName: effect.ruleName, points: effect.points });
  }
  const ruleTotals = [...totals.values()];
  const requestedDelta = ruleTotals.reduce((sum, item) => sum + item.points, 0);

  return { effects, ruleTotals, requestedDelta, invalid, warnings };
}
