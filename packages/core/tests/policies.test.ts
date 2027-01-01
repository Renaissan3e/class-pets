import { describe, expect, it } from 'vitest';
import {
  AUTO_RULE_IDS,
  RULE_IDS,
  buildAutoRuleTable,
  computeColumnEffects,
  computeRowEffects,
  createDefaultRules,
  detectPolicyKind,
  dictationKindOf,
  normalizeHeader,
  parseNumeric,
  type RowCellInput,
  type Rule,
} from '../src/index';

const ORAL_COL = '每日口语打卡（4天达标，7天全勤）';

function cell(columnName: string, raw: string | number | null | undefined, oralColor?: 'red' | 'none' | 'green'): RowCellInput {
  return { columnName, raw, ...(oralColor !== undefined ? { oralColor } : {}) };
}

function rulesWith(patch: (rules: Rule[]) => void): Rule[] {
  const rules = createDefaultRules();
  patch(rules);
  return rules;
}

/** 旧规则库定义（含已移除的 practice_full），用于验证显式提供该规则时的兼容路径 */
const LEGACY_PRACTICE_FULL_RULE: Rule = {
  id: RULE_IDS.practiceFull,
  name: '练习满分',
  aliases: [],
  category: '学习类指标',
  scope: 'all',
  manual: { enabled: true, direction: 'add', points: 1 },
  autoImport: true,
  sortOrder: 99,
};

function rulesWithPracticeFull(): Rule[] {
  return [...createDefaultRules(), LEGACY_PRACTICE_FULL_RULE];
}

describe('normalizeHeader / detectPolicyKind', () => {
  it('表头规范化：NFKC、去空白换行、小写', () => {
    expect(normalizeHeader('  每日 口语打卡（4天达标，7天全勤）\n')).toBe('每日口语打卡(4天达标,7天全勤)');
    expect(normalizeHeader('English Name')).toBe('englishname');
    expect(normalizeHeader('⼝语打卡')).toBe('口语打卡'); // 康熙部首兼容字符 NFKC
    expect(normalizeHeader('')).toBe('');
    expect(normalizeHeader(null)).toBe('');
  });

  it('按优先级识别 8 种列策略', () => {
    expect(detectPolicyKind('出勤')).toBe('attendance');
    expect(detectPolicyKind('出勤（迟到打×）')).toBe('attendance');
    for (const name of ['专注力', '互动', '坐姿', '纪律', '卫生', '互动次数']) {
      expect(detectPolicyKind(name)).toBe('classroom_record');
    }
    expect(detectPolicyKind('单词默写')).toBe('dictation');
    expect(detectPolicyKind('单词默写（复活）')).toBe('dictation');
    expect(detectPolicyKind('不规则默写')).toBe('dictation');
    expect(detectPolicyKind('不规则默写 10个')).toBe('dictation');
    expect(detectPolicyKind('课文背诵（录像发群）')).toBe('recitation');
    expect(detectPolicyKind('词汇抄写 4英1中')).toBe('copy');
    expect(detectPolicyKind(ORAL_COL)).toBe('oral_days');
    expect(detectPolicyKind('打卡天数')).toBe('oral_days');
    for (const name of ['IP', 'LIU 综合练习册', 'GB 听力', 'Grammar', 'Reading', 'Writing Booster', 'Listening', '随堂小测']) {
      expect(detectPolicyKind(name)).toBe('practice');
    }
    for (const name of ['', '   ', '中文名（发送时可隐藏）', '序号', '英文名', 'English Name', 'Name', '学号', '备注', '合计', '课堂表现']) {
      expect(detectPolicyKind(name)).toBe('ignore');
    }
  });

  it('dictationKindOf：含「不规则」为 irregular，否则 word', () => {
    expect(dictationKindOf('单词默写')).toBe('word');
    expect(dictationKindOf('不规则默写')).toBe('irregular');
  });

  it('parseNumeric：支持 number、数字字符串、97.5、100分；非数字返回 null', () => {
    expect(parseNumeric(100)).toBe(100);
    expect(parseNumeric('97.5')).toBe(97.5);
    expect(parseNumeric('100分')).toBe(100);
    expect(parseNumeric('１００')).toBe(100); // 全角数字 NFKC
    expect(parseNumeric(' 60 ')).toBe(60);
    expect(parseNumeric('/')).toBeNull();
    expect(parseNumeric('未完成')).toBeNull();
    expect(parseNumeric('')).toBeNull();
    expect(parseNumeric(null)).toBeNull();
    expect(parseNumeric(Number.NaN)).toBeNull();
  });
});

describe('computeColumnEffects —— dictation', () => {
  const evalWord = (raw: string | number | null | undefined, dictationKind: 'word' | 'irregular' = 'word', below?: number) =>
    computeColumnEffects('dictation', raw, { dictationKind, ...(below !== undefined ? { dictationNotQualifiedBelow: below } : {}) });

  it('100 / ≥100 → 练习满分 +1；60–99 → 0；<60 → 对应不合格 −1', () => {
    expect(evalWord(100).effects).toEqual([{ ruleId: RULE_IDS.practiceFull, kind: 'practice_full', points: 1 }]);
    expect(evalWord('100分').effects.map((e) => e.kind)).toEqual(['practice_full']);
    expect(evalWord(100.5).effects.map((e) => e.kind)).toEqual(['practice_full']);
    expect(evalWord(99.5).status).toBe('neutral');
    expect(evalWord(60).status).toBe('neutral');
    expect(evalWord(97.5).effects).toEqual([]);
    expect(evalWord(59.5).effects).toEqual([{ ruleId: RULE_IDS.dictWordFail, kind: 'dict_word_fail', points: -1 }]);
    expect(evalWord(0).effects.map((e) => e.kind)).toEqual(['dict_word_fail']);
  });

  it('不规则默写使用独立规则 rule.dict_irregular_fail', () => {
    expect(evalWord(45, 'irregular').effects).toEqual([
      { ruleId: RULE_IDS.dictIrregularFail, kind: 'dict_irregular_fail', points: -1 },
    ]);
    expect(evalWord(45, 'word').effects[0]?.ruleId).toBe(RULE_IDS.dictWordFail);
  });

  it('未完成 / 未按时完成 / 加油 → 不合格 −1；迟到未完成 → 不合格 −1 且 迟到 −1；迟到 → 迟到 −1', () => {
    for (const raw of ['未完成', '未按时完成', '加油']) {
      expect(evalWord(raw).effects.map((e) => e.kind)).toEqual(['dict_word_fail']);
    }
    expect(evalWord('迟到未完成').effects.map((e) => e.kind)).toEqual(['dict_word_fail', 'late']);
    expect(evalWord('迟到未完成', 'irregular').effects.map((e) => e.kind)).toEqual(['dict_irregular_fail', 'late']);
    expect(evalWord('迟到').effects.map((e) => e.kind)).toEqual(['late']);
    expect(evalWord(' 迟到 未完成 ').effects.map((e) => e.kind)).toEqual(['dict_word_fail', 'late']);
  });

  it('订正 / 补 / / / 空白 → 0', () => {
    for (const raw of ['订正', '补', '需订正', '/', '—', '', null]) {
      expect(evalWord(raw).status).toBe('neutral');
      expect(evalWord(raw).effects).toEqual([]);
    }
  });

  it('阈值可配置：dictationNotQualifiedBelow=70 时 65 → 不合格，70 → 0', () => {
    expect(evalWord(65, 'word', 70).effects.map((e) => e.kind)).toEqual(['dict_word_fail']);
    expect(evalWord(70, 'word', 70).status).toBe('neutral');
  });

  it('未知文本 → invalid + warning，effects 为空（不擅自计分）', () => {
    const result = evalWord('优秀');
    expect(result.status).toBe('invalid');
    expect(result.effects).toEqual([]);
    expect(result.warnings.length).toBe(1);
    expect(result.invalidReason).toContain('优秀');
  });
});

describe('computeColumnEffects —— recitation / copy / practice / attendance / classroom_record', () => {
  it('recitation：✅/√ → 按时完成背诵 +1；未完成/未按时完成 → 未完成作业 −1；其他已知 → 0；未知 → invalid', () => {
    for (const raw of ['✅', '√', '✓', '☑']) {
      expect(computeColumnEffects('recitation', raw).effects).toEqual([
        { ruleId: RULE_IDS.reciteDone, kind: 'recite_done', points: 1 },
      ]);
    }
    for (const raw of ['未完成', '未按时完成']) {
      expect(computeColumnEffects('recitation', raw).effects).toEqual([
        { ruleId: RULE_IDS.homeworkMissing, kind: 'homework_missing', points: -1 },
      ]);
    }
    for (const raw of ['已完成', '订正', '/', '', null]) {
      expect(computeColumnEffects('recitation', raw).status).toBe('neutral');
    }
    expect(computeColumnEffects('recitation', '不会').status).toBe('invalid');
  });

  it('copy：仅 未完成/未按时完成 → 未完成作业 −1；100/免抄/需要订正/未写中文/书写潦草等 → 0', () => {
    for (const raw of ['未完成', '未按时完成']) {
      expect(computeColumnEffects('copy', raw).effects).toEqual([
        { ruleId: RULE_IDS.homeworkMissing, kind: 'homework_missing', points: -1 },
      ]);
    }
    for (const raw of ['100', 100, '免抄', '需要订正', '订正', '未写中文', '书写潦草', '加油', '已完成', '/', '', null]) {
      const result = computeColumnEffects('copy', raw);
      expect(result.status).toBe('neutral');
      expect(result.effects).toEqual([]);
    }
    expect(computeColumnEffects('copy', '随便写的').status).toBe('invalid');
  });

  it('practice：≥100 → +1；未完成/未按时完成 → −1；迟到 → 迟到 −1；迟到未完成 → 迟到 + 未完成；其余已知 → 0', () => {
    expect(computeColumnEffects('practice', 100).effects.map((e) => e.kind)).toEqual(['practice_full']);
    expect(computeColumnEffects('practice', '100分').effects.map((e) => e.kind)).toEqual(['practice_full']);
    for (const raw of [95, 85, 60, 0, 99.5, '95', '90']) {
      expect(computeColumnEffects('practice', raw).status).toBe('neutral');
    }
    for (const raw of ['未完成', '未按时完成']) {
      expect(computeColumnEffects('practice', raw).effects.map((e) => e.kind)).toEqual(['homework_missing']);
    }
    expect(computeColumnEffects('practice', '迟到').effects.map((e) => e.kind)).toEqual(['late']);
    expect(computeColumnEffects('practice', '迟到未完成').effects.map((e) => e.kind)).toEqual(['late', 'homework_missing']);
    for (const raw of ['没带', '未带', '未带教材', '忘带', '免抄', '订正', '需订正', '已订正', '写错了', '补', '已完成', '加油', '/', '', null]) {
      const result = computeColumnEffects('practice', raw);
      expect(result.status).toBe('neutral');
      expect(result.effects).toEqual([]);
    }
    expect(computeColumnEffects('practice', '优秀').status).toBe('invalid');
  });

  it('attendance：仅 迟到 → 上课迟到 −1，其余已知出勤值 → 0，未知 → invalid', () => {
    expect(computeColumnEffects('attendance', '迟到').effects).toEqual([
      { ruleId: RULE_IDS.late, kind: 'late', points: -1 },
    ]);
    for (const raw of ['✅', '√', '跟补', '调课', '请假', '缺勤', '网课', '/', '', null]) {
      const result = computeColumnEffects('attendance', raw);
      expect(result.status).toBe('neutral');
      expect(result.effects).toEqual([]);
    }
    expect(computeColumnEffects('attendance', '早退').status).toBe('invalid');
    expect(computeColumnEffects('attendance', 100).status).toBe('invalid');
  });

  it('classroom_record：任何值均为 0（仅记录），不产生 invalid', () => {
    for (const raw of [100, 95, 90, 0, 'abc', '', null]) {
      const result = computeColumnEffects('classroom_record', raw);
      expect(result.status).toBe('neutral');
      expect(result.effects).toEqual([]);
      expect(result.warnings).toEqual([]);
    }
  });

  it('ignore：恒为 0', () => {
    expect(computeColumnEffects('ignore', '任意内容').status).toBe('neutral');
  });
});

describe('computeColumnEffects —— oral_days（颜色优先，数值兜底）', () => {
  const oral = (raw: string | number | null | undefined, oralColor?: 'red' | 'none' | 'green') =>
    computeColumnEffects('oral_days', raw, oralColor === undefined ? {} : { oralColor });

  it('红色 → 打卡未达标 −1（即使填 5 天，颜色优先并告警）', () => {
    const red3 = oral(3, 'red');
    expect(red3.effects).toEqual([{ ruleId: RULE_IDS.oralMiss, kind: 'oral_miss', points: -1 }]);
    expect(red3.warnings).toEqual([]);
    const red5 = oral(5, 'red');
    expect(red5.effects.map((e) => e.kind)).toEqual(['oral_miss']);
    expect(red5.warnings.length).toBe(1);
    expect(red5.warnings[0]).toContain('颜色与天数不一致');
    expect(oral(8, 'red').effects.map((e) => e.kind)).toEqual(['oral_miss']);
    expect(oral(0, 'red').warnings).toEqual([]);
  });

  it('无色：数值兜底 <4 → −1；4–6 → +1；≥7 → +2（8 天按全勤）', () => {
    for (const days of [0, 1, 2, 3]) {
      expect(oral(days).effects).toEqual([{ ruleId: RULE_IDS.oralMiss, kind: 'oral_miss', points: -1 }]);
      expect(oral(days, 'none').effects.map((e) => e.kind)).toEqual(['oral_miss']);
    }
    for (const days of [4, 5, 6]) {
      expect(oral(days).effects).toEqual([{ ruleId: RULE_IDS.oralPass, kind: 'oral_pass', points: 1 }]);
      expect(oral(days, 'none').effects.map((e) => e.kind)).toEqual(['oral_pass']);
    }
    for (const days of [7, 8]) {
      expect(oral(days).effects).toEqual([{ ruleId: RULE_IDS.oralFull, kind: 'oral_full', points: 2 }]);
      expect(oral(days, 'none').effects.map((e) => e.kind)).toEqual(['oral_full']);
    }
  });

  it('绿色 → 打卡全勤 +2（3 天被标绿也按颜色 +2 并告警）', () => {
    const green3 = oral(3, 'green');
    expect(green3.effects).toEqual([{ ruleId: RULE_IDS.oralFull, kind: 'oral_full', points: 2 }]);
    expect(green3.warnings.length).toBe(1);
    const green8 = oral(8, 'green');
    expect(green8.effects.map((e) => e.kind)).toEqual(['oral_full']);
    expect(green8.warnings).toEqual([]);
  });

  it('/、空白、占位符 → 0（即使带颜色）', () => {
    for (const raw of ['/', '', null, '—']) {
      for (const color of ['red', 'none', 'green', undefined] as const) {
        expect(oral(raw, color).status).toBe('neutral');
        expect(oral(raw, color).effects).toEqual([]);
      }
    }
  });

  it('文本「合格」：无色 +1、绿 +2、红 −1；未知文本 invalid', () => {
    expect(oral('合格').effects.map((e) => e.kind)).toEqual(['oral_pass']);
    expect(oral('合格', 'green').effects.map((e) => e.kind)).toEqual(['oral_full']);
    expect(oral('合格', 'red').effects.map((e) => e.kind)).toEqual(['oral_miss']);
    expect(oral('优秀', 'green').status).toBe('invalid');
  });

  it('数字字符串（含全角）按数值解析', () => {
    expect(oral('5').effects.map((e) => e.kind)).toEqual(['oral_pass']);
    expect(oral('８').effects.map((e) => e.kind)).toEqual(['oral_full']);
  });
});

describe('computeRowEffects —— 真实样例与去重聚合', () => {
  it('好学 L16 Ada：+2（4 个满分列因默认库无练习满分降级跳过 + 背诵 + 口语 5 天）', () => {
    const row = computeRowEffects([
      cell('出勤', '✅'),
      cell('专注力', 100),
      cell('互动', 100),
      cell('坐姿', 100),
      cell('纪律', 100),
      cell('卫生', 100),
      cell('单词默写', 100),
      cell('不规则默写', 100),
      cell('课文背诵（录像发群）', '✅'),
      cell('词汇抄写 4英1中', 100),
      cell('IP', 100),
      cell('Listening', 95),
      cell('Grammar', 100),
      cell(ORAL_COL, 5),
    ]);
    expect(row.invalid).toEqual([]);
    expect(row.requestedDelta).toBe(2);
    expect(row.ruleTotals).toEqual([
      { ruleId: RULE_IDS.reciteDone, ruleName: '按时完成背诵', points: 1 },
      { ruleId: RULE_IDS.oralPass, ruleName: '打卡达标', points: 1 },
    ]);
    expect(row.effects.some((e) => e.kind === 'practice_full')).toBe(false);
    expect(row.warnings.filter((w) => w.includes('练习满分'))).toHaveLength(4);
  });

  it('好学 L16 Alice：−4（1 满分降级跳过 + 不规则不合格 −1 + 2 未完成 −2 + 口语 −1）', () => {
    const row = computeRowEffects([
      cell('出勤', '✅'),
      cell('单词默写', 100),
      cell('不规则默写', 45),
      cell('课文背诵（录像发群）', '未完成'),
      cell('Reading', '未完成'),
      cell(ORAL_COL, 3),
    ]);
    expect(row.requestedDelta).toBe(-4);
    expect(row.ruleTotals).toEqual([
      { ruleId: RULE_IDS.dictIrregularFail, ruleName: '不规则默写不合格', points: -1 },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -2 },
      { ruleId: RULE_IDS.oralMiss, ruleName: '打卡未达标', points: -1 },
    ]);
  });

  it('好学 L16 Cindy：−2（合成样例：课文未完成 −1 + 口语 2 天 −1；逐人真实组成以黄金 fixture 为准）', () => {
    const row = computeRowEffects([
      cell('出勤', '✅'),
      cell('专注力', 100),
      cell('课文背诵（录像发群）', '未完成'),
      cell(ORAL_COL, 2),
    ]);
    expect(row.requestedDelta).toBe(-2);
    expect(row.ruleTotals.map((t) => [t.ruleId, t.points])).toEqual([
      [RULE_IDS.homeworkMissing, -1],
      [RULE_IDS.oralMiss, -1],
    ]);
  });

  it('精学 L16 Elsa：−6（2 不合格 −2 + 3 未完成 −3 + 1 满分降级跳过 + 口语 0 天 −1）', () => {
    const row = computeRowEffects([
      cell('出勤', '✅'),
      cell('单词默写', 45),
      cell('不规则默写', 50),
      cell('课文背诵（录像发群）', '未完成'),
      cell('词汇抄写 4英1中', '未完成'),
      cell('LIU 综合练习册', '未完成'),
      cell('IP', 100),
      cell('Reading', 90),
      cell(ORAL_COL, 0),
    ]);
    expect(row.requestedDelta).toBe(-6);
    expect(row.ruleTotals).toEqual([
      { ruleId: RULE_IDS.dictWordFail, ruleName: '单词默写不合格', points: -1 },
      { ruleId: RULE_IDS.dictIrregularFail, ruleName: '不规则默写不合格', points: -1 },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -3 },
      { ruleId: RULE_IDS.oralMiss, ruleName: '打卡未达标', points: -1 },
    ]);
  });

  it('睿学 L16 Alex：0（2 满分降级跳过 + 背诵 +1 − 口语 3 天红 −1；已订正/90 为 0）', () => {
    const row = computeRowEffects([
      cell('出勤', '✅'),
      cell('不规则默写', 100),
      cell('Writing Booster 写作练习册', 100),
      cell('课文背诵（录像发群）', '✅'),
      cell('Grammar', '已订正'),
      cell('Reading', 90),
      cell(ORAL_COL, 3, 'red'),
    ]);
    expect(row.requestedDelta).toBe(0);
    expect(row.effects.map((e) => `${e.columnName}:${e.kind}:${e.points}`)).toEqual([
      '课文背诵（录像发群）:recite_done:1',
      `${ORAL_COL}:oral_miss:-1`,
    ]);
  });

  it('上课迟到每生每课最多一次（出勤 + 默写 + 练习多处迟到只扣一次）', () => {
    const row = computeRowEffects([
      cell('出勤', '迟到'),
      cell('单词默写', '迟到未完成'),
      cell('不规则默写', '迟到未完成'),
      cell('IP', '迟到'),
    ]);
    expect(row.requestedDelta).toBe(-3); // 迟到 −1 + 单词不合格 −1 + 不规则不合格 −1
    expect(row.effects.filter((e) => e.kind === 'late')).toHaveLength(1);
    expect(row.effects.find((e) => e.kind === 'late')?.columnName).toBe('出勤');
    expect(row.ruleTotals).toEqual([
      { ruleId: RULE_IDS.late, ruleName: '上课迟到', points: -1 },
      { ruleId: RULE_IDS.dictWordFail, ruleName: '单词默写不合格', points: -1 },
      { ruleId: RULE_IDS.dictIrregularFail, ruleName: '不规则默写不合格', points: -1 },
    ]);
  });

  it('迟到未完成 = 迟到 + 不合格；默写两列各触发一次迟到时合计仍只扣一次', () => {
    const row = computeRowEffects([cell('单词默写', '迟到未完成'), cell('不规则默写', '迟到未完成')]);
    expect(row.effects.map((e) => `${e.kind}:${e.points}`)).toEqual([
      'dict_word_fail:-1',
      'late:-1',
      'dict_irregular_fail:-1',
    ]);
    expect(row.requestedDelta).toBe(-3);

    const practiceRow = computeRowEffects([cell('IP', '迟到未完成')]);
    expect(practiceRow.effects.map((e) => e.kind)).toEqual(['late', 'homework_missing']);
    expect(practiceRow.requestedDelta).toBe(-2);
  });

  it('未完成作业按列累计（3 项未完成 = −3）', () => {
    const row = computeRowEffects([
      cell('课文背诵（录像发群）', '未完成'),
      cell('词汇抄写 4英1中', '未完成'),
      cell('Reading', '未完成'),
      cell('IP', '未按时完成'),
    ]);
    expect(row.requestedDelta).toBe(-4);
    expect(row.ruleTotals).toEqual([{ ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -4 }]);
  });

  it('默认规则库无练习满分：满分列降级跳过并告警；显式提供含 practice_full 规则时仍按列累计 +1', () => {
    const cells = [cell('IP', 100), cell('Grammar', '100分'), cell('Reading', 100), cell('Listening', 95)];
    const row = computeRowEffects(cells);
    expect(row.requestedDelta).toBe(0);
    expect(row.ruleTotals).toEqual([]);
    expect(row.effects).toEqual([]);
    expect(row.warnings.filter((w) => w.includes('练习满分'))).toHaveLength(3);

    const explicit = computeRowEffects(cells, { rules: rulesWithPracticeFull() });
    expect(explicit.requestedDelta).toBe(3);
    expect(explicit.ruleTotals).toEqual([{ ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 3 }]);
  });

  it('口语颜色优先：红 3 天 −1、5 天被标红 −1、无色 5 天 +1、绿 3 天 +2、无色 8 天 +2、无色 0 天 −1', () => {
    const cases: [string | number, 'red' | 'green' | 'none' | undefined, number][] = [
      [3, 'red', -1],
      [5, 'red', -1],
      [5, 'none', 1],
      [5, undefined, 1],
      [3, 'green', 2],
      [8, undefined, 2],
      [8, 'none', 2],
      [0, undefined, -1],
      [0, 'none', -1],
      [3, undefined, -1],
      [7, 'green', 2],
    ];
    for (const [days, color, expected] of cases) {
      const row = computeRowEffects([cell(ORAL_COL, days, color)]);
      expect(row.requestedDelta, `days=${String(days)} color=${String(color)}`).toBe(expected);
      expect(row.invalid).toEqual([]);
    }
  });

  it('未知文本进入 invalid 且不产生效果；其余单元格照常计分', () => {
    const row = computeRowEffects([
      cell('IP', 100),
      cell('Grammar', '优秀'),
      cell('出勤', '早退'),
      cell('Reading', '未完成'),
    ]);
    expect(row.invalid.map((item) => item.columnName)).toEqual(['Grammar', '出勤']);
    expect(row.effects.map((e) => e.kind)).toEqual(['homework_missing']);
    expect(row.requestedDelta).toBe(-1);
  });

  it('显式 policy 覆盖自动识别；ignore 列不计分', () => {
    const row = computeRowEffects(
      [
        { columnName: '自定义列', policy: 'practice', raw: 100 },
        { columnName: 'IP', policy: 'ignore', raw: 100 },
      ],
      { rules: rulesWithPracticeFull() },
    );
    expect(row.requestedDelta).toBe(1);
    expect(row.effects[0]?.columnName).toBe('自定义列');
  });

  it('设置开关：notDoneStacksPerItem=false → 未完成每生每课最多一次；latenessOncePerLesson=false → 每处迟到都计', () => {
    const cells = [cell('课文背诵（录像发群）', '未完成'), cell('词汇抄写 4英1中', '未完成'), cell('Reading', '未完成')];
    expect(computeRowEffects(cells, { notDoneStacksPerItem: false }).requestedDelta).toBe(-1);
    expect(computeRowEffects(cells, { notDoneStacksPerItem: true }).requestedDelta).toBe(-3);

    const lateCells = [cell('出勤', '迟到'), cell('IP', '迟到'), cell('单词默写', '迟到')];
    const once = computeRowEffects(lateCells, { latenessOncePerLesson: true });
    expect(once.effects.filter((e) => e.kind === 'late')).toHaveLength(1);
    const multi = computeRowEffects(lateCells, { latenessOncePerLesson: false });
    expect(multi.effects.filter((e) => e.kind === 'late')).toHaveLength(3);
    expect(multi.requestedDelta).toBe(-3);
  });

  it('读取自定义规则库：改分值/改名生效；已删除（缺失）的规则被跳过并给出 warning', () => {
    const rules = rulesWith((list) => {
      const late = list.find((r) => r.id === RULE_IDS.late)!;
      late.name = '迟到扣分';
      late.manual = { enabled: true, direction: 'deduct', points: 2 };
      const reciteIndex = list.findIndex((r) => r.id === RULE_IDS.reciteDone);
      list.splice(reciteIndex, 1);
      list.find((r) => r.id === RULE_IDS.oralFull)!.autoImport = false;
    });
    const table = buildAutoRuleTable(rules);
    expect(table.late).toEqual({ ruleId: RULE_IDS.late, ruleName: '迟到扣分', points: -2, enabled: true });
    expect(table.recite_done.enabled).toBe(false);
    expect(table.oral_full.enabled).toBe(false);
    // practice_full 已不在默认规则库：按旧规则名/分值降级，enabled=false（不崩溃）
    expect(table.practice_full).toEqual({
      ruleId: RULE_IDS.practiceFull,
      ruleName: '练习满分',
      points: 1,
      enabled: false,
    });
    expect(buildAutoRuleTable()['practice_full']).toEqual({
      ruleId: RULE_IDS.practiceFull,
      ruleName: '练习满分',
      points: 1,
      enabled: false,
    });
    // 显式提供 practice_full 规则时仍可按配置启用（旧数据/自定义兼容）
    expect(buildAutoRuleTable(rulesWithPracticeFull()).practice_full).toEqual({
      ruleId: RULE_IDS.practiceFull,
      ruleName: '练习满分',
      points: 1,
      enabled: true,
    });

    const row = computeRowEffects(
      [cell('出勤', '迟到'), cell('课文背诵（录像发群）', '✅'), cell(ORAL_COL, 8)],
      { rules },
    );
    expect(row.effects).toHaveLength(1);
    expect(row.effects[0]).toMatchObject({ ruleId: RULE_IDS.late, ruleName: '迟到扣分', points: -2 });
    expect(row.requestedDelta).toBe(-2);
    expect(row.warnings.some((w) => w.includes('按时完成背诵'))).toBe(true);
    expect(row.warnings.some((w) => w.includes('打卡全勤'))).toBe(true);
    expect(row.invalid).toEqual([]);
  });

  it('AUTO_RULE_IDS 与固定规则 id 对应', () => {
    expect(AUTO_RULE_IDS.practice_full).toBe('rule.practice_full');
    expect(AUTO_RULE_IDS.dict_word_fail).toBe('rule.dict_word_fail');
    expect(AUTO_RULE_IDS.dict_irregular_fail).toBe('rule.dict_irregular_fail');
    expect(AUTO_RULE_IDS.homework_missing).toBe('rule.homework_missing');
    expect(AUTO_RULE_IDS.oral_pass).toBe('rule.oral_pass');
    expect(AUTO_RULE_IDS.oral_full).toBe('rule.oral_full');
    expect(AUTO_RULE_IDS.oral_miss).toBe('rule.oral_miss');
    expect(AUTO_RULE_IDS.recite_done).toBe('rule.recite_done');
    expect(AUTO_RULE_IDS.late).toBe('rule.late');
  });
});
