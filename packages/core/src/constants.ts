/**
 * 班级宠物 —— 默认常量（冻结）
 * 默认 15 条规则库（全部可手动）、默认成长曲线、默认导入计分参数、空快照工厂。
 */
import type {
  ColumnPolicyKind,
  ISODateTime,
  ImageLabelValue,
  Rule,
  Settings,
  Snapshot,
} from './types';

export const APP_ID = 'class-pets' as const;
export const SCHEMA_VERSION = 1 as const;
/**
 * 规则模型版本：
 * 2 = 通用规则库（scope='all'）+ 班级独立规则副本（scope=classId）；
 * 3 = 曾移除默认练习满分（rule.practice_full）；
 * 4 = 恢复默认练习满分（可手动加分 +1），旧快照迁移修正/补回其通用规则与班级副本。
 */
export const RULE_MODEL_VERSION = 4 as const;

/** 每只宠物 8 阶段，对应 Lv.1–Lv.8（每级一张图） */
export const PET_STAGE_COUNT = 8;
/** 等级数（与阈值长度一致） */
export const LEVEL_COUNT = 8;

/** 默认 8 级阈值（满级 46） */
export const DEFAULT_LEVEL_THRESHOLDS: readonly number[] = Object.freeze([0, 3, 8, 14, 21, 29, 37, 46]);

/**
 * 固定规则 id（自动导入始终按固定 id 找规则，改名不影响）。
 * practiceFull 为默认规则之一（可手动加分 +1）。
 */
export const RULE_IDS = {
  practiceFull: 'rule.practice_full',
  dictWordFail: 'rule.dict_word_fail',
  dictIrregularFail: 'rule.dict_irregular_fail',
  homeworkMissing: 'rule.homework_missing',
  oralPass: 'rule.oral_pass',
  oralFull: 'rule.oral_full',
  oralMiss: 'rule.oral_miss',
  reciteDone: 'rule.recite_done',
  late: 'rule.late',
  interactWin: 'rule.interact_win',
  praise: 'rule.praise',
  restroom: 'rule.restroom',
  criticize: 'rule.criticize',
  noMaterial: 'rule.no_material',
  litter: 'rule.litter',
} as const;

export type DefaultRuleKey = keyof typeof RULE_IDS;
export type DefaultRuleId = (typeof RULE_IDS)[DefaultRuleKey];

/** 自定义分值批次使用的固定 ruleId（不进入规则库） */
export const CUSTOM_RULE_ID = 'custom';
export const CUSTOM_RULE_NAME = '自定义分值';

export const RULE_CATEGORIES = ['学习类指标', '行为类指标', '健康类指标'] as const;

export const RULE_POINTS_MIN = 1;
export const RULE_POINTS_MAX = 100;
export const CUSTOM_SCORE_MIN = -50;
export const CUSTOM_SCORE_MAX = 50;
/** 自定义分值原因 / 批量加分课次备注的最大长度 */
export const CUSTOM_REASON_MAX_LENGTH = 100;
/** score.batch 的默认课次/备注（粘贴导入页默认值）；等于该值时批次标题不重复成「批量加分 · 批量加分…」 */
export const DEFAULT_BATCH_ADD_LABEL = '批量加分';

export const DEFAULT_TERM_NAME = '当前学期';
export const MAX_BACKUPS = 10;
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export const BOARD_POLL_MIN = 15;
export const BOARD_POLL_MAX = 300;
export const BOARD_POLL_DEFAULT = 45;

export const DEFAULT_DICTATION_NOT_QUALIFIED_BELOW = 60;
export const ORAL_MISS_MAX_DAYS = 3; // < 4 天 → 未达标
export const ORAL_PASS_MIN_DAYS = 4; // 4–6 天 → 达标
export const ORAL_FULL_MIN_DAYS = 7; // ≥ 7 天 → 全勤

export const LESSON_NO_MIN = 1;
export const LESSON_NO_MAX = 999;

export const COLUMN_POLICY_KINDS: readonly ColumnPolicyKind[] = Object.freeze([
  'attendance',
  'classroom_record',
  'dictation',
  'recitation',
  'copy',
  'practice',
  'oral_days',
  'ignore',
]);

export const COLUMN_POLICY_LABELS: Record<ColumnPolicyKind, string> = {
  attendance: '出勤',
  classroom_record: '课堂表现（仅记录）',
  dictation: '默写',
  recitation: '课文背诵',
  copy: '词汇抄写',
  practice: '练习/默写（练习满分）',
  oral_days: '口语打卡',
  ignore: '忽略',
};

export const IMAGE_LABEL_VALUES: readonly ImageLabelValue[] = Object.freeze([
  'done',
  'not_done',
  'absent',
  'na',
  'ignore',
]);

export const IMAGE_LABEL_TEXT: Record<ImageLabelValue, string> = {
  done: '完成',
  not_done: '未完成',
  absent: '缺勤',
  na: '不适用',
  ignore: '忽略',
};

function defineRule(
  id: string,
  name: string,
  category: Rule['category'],
  direction: 'add' | 'deduct',
  points: number,
  manualEnabled: boolean,
  autoImport: boolean,
  sortOrder: number,
  aliases: string[] = [],
): Rule {
  return {
    id,
    name,
    aliases,
    category,
    scope: 'all',
    manual: { enabled: manualEnabled, direction, points },
    autoImport,
    sortOrder,
  };
}

/**
 * 默认 15 条规则库（全部 manual.enabled=true，含可手动加分的练习满分）。
 * manual.points 恒为正整数，方向由 manual.direction 表示；实际分值 = add ? +points : -points。
 */
export function createDefaultRules(): Rule[] {
  return [
    defineRule(RULE_IDS.practiceFull, '练习满分', '学习类指标', 'add', 1, true, true, 1),
    defineRule(RULE_IDS.dictWordFail, '单词默写不合格', '学习类指标', 'deduct', 1, true, true, 2),
    defineRule(RULE_IDS.dictIrregularFail, '不规则默写不合格', '学习类指标', 'deduct', 1, true, true, 3),
    defineRule(RULE_IDS.homeworkMissing, '未完成作业', '学习类指标', 'deduct', 1, true, true, 4),
    defineRule(RULE_IDS.oralPass, '打卡达标', '学习类指标', 'add', 1, true, true, 5),
    defineRule(RULE_IDS.oralFull, '打卡全勤', '学习类指标', 'add', 2, true, true, 6),
    defineRule(RULE_IDS.oralMiss, '打卡未达标', '学习类指标', 'deduct', 1, true, true, 7),
    defineRule(RULE_IDS.reciteDone, '按时完成背诵', '行为类指标', 'add', 1, true, true, 8),
    defineRule(RULE_IDS.late, '上课迟到', '行为类指标', 'deduct', 1, true, true, 9),
    defineRule(RULE_IDS.interactWin, '课堂互动获胜小组', '行为类指标', 'add', 1, true, false, 10),
    defineRule(RULE_IDS.praise, '老师点名表扬', '行为类指标', 'add', 1, true, false, 11),
    defineRule(RULE_IDS.restroom, '上课去上卫生间', '行为类指标', 'deduct', 1, true, false, 12),
    defineRule(RULE_IDS.criticize, '老师点名批评', '行为类指标', 'deduct', 1, true, false, 13),
    defineRule(RULE_IDS.noMaterial, '忘带学具/教材', '行为类指标', 'deduct', 1, true, false, 14),
    defineRule(RULE_IDS.litter, '课后留下垃圾', '健康类指标', 'deduct', 1, true, false, 15),
  ];
}

/** 默认规则 id 集合（15 条默认规则；用于界面标记固定 id 与恢复默认） */
export const DEFAULT_RULE_ID_SET: ReadonlySet<string> = new Set(
  createDefaultRules().map((rule) => rule.id),
);

export function createDefaultSettings(): Settings {
  return {
    displayNameMode: 'english',
    levelThresholds: [...DEFAULT_LEVEL_THRESHOLDS],
    board: { pollSeconds: BOARD_POLL_DEFAULT, pinHash: null, pinSalt: null },
    importScoring: {
      dictationNotQualifiedBelow: DEFAULT_DICTATION_NOT_QUALIFIED_BELOW,
      latenessOncePerLesson: true,
      notDoneStacksPerItem: true,
    },
  };
}

/** 默认 ID 工厂（非确定性；测试/Store 应注入自己的 ctx.newId） */
export function defaultIdFactory(now: ISODateTime = new Date().toISOString()): (prefix: string) => string {
  const stamp = now.replace(/[^0-9]/g, '').slice(0, 14);
  let seq = 0;
  return (prefix: string) => {
    seq += 1;
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}_${stamp}_${seq.toString(36)}${rand}`;
  };
}

/** ISO 时间戳的 UTC 日期部分（YYYY-MM-DD）。需要本地日期时由调用方显式传入 LocalDate。 */
export function utcDateOf(iso: ISODateTime): string {
  return iso.slice(0, 10);
}

export interface CreateSnapshotOptions {
  now: ISODateTime;
  termId?: string;
  termName?: string;
  termStartedAt?: string;
  newId?: (prefix: string) => string;
}

/** 生成空快照：默认 15 条规则、默认曲线、空批次、term.name = '当前学期' */
export function createEmptySnapshot(options: CreateSnapshotOptions): Snapshot {
  const now = options.now;
  const newId = options.newId ?? defaultIdFactory(now);
  return {
    schemaVersion: SCHEMA_VERSION,
    app: APP_ID,
    revision: 0,
    clientUpdatedAt: now,
    serverUpdatedAt: null,
    lastModifiedBy: null,
    term: {
      id: options.termId ?? newId('term'),
      name: options.termName ?? DEFAULT_TERM_NAME,
      startedAt: options.termStartedAt ?? utcDateOf(now),
    },
    archives: [],
    classes: [],
    students: [],
    rules: createDefaultRules(),
    ruleModelVersion: RULE_MODEL_VERSION,
    templates: [],
    imageLibrary: [],
    batches: [],
    settings: createDefaultSettings(),
  };
}
