import { describe, expect, it } from 'vitest';
import {
  CUSTOM_RULE_ID,
  RULE_IDS,
  applyCommand,
  createDefaultRules,
  levelOf,
  validateSnapshot,
  type BatchEffect,
  type ImportPlan,
  type ImportSource,
  type ScoringBatch,
  type TermArchive,
} from '../src/index';
import { T0, T1, T2, T3, TestEnv } from './helpers';

const ORAL_COL = '每日口语打卡（4天达标，7天全勤）';

/** 旧反馈表 effects 里 practice_full 仍按历史 ruleName 保留（默认规则库已移除该规则，import.apply 按 id/name 原样落账） */
const LEGACY_RULE_NAMES: Record<string, string> = {
  [RULE_IDS.practiceFull]: '练习满分',
};

function fx(ruleId: string, points: number, columnName = 'IP', rawText = String(points)): BatchEffect {
  const rule = createDefaultRules().find((item) => item.id === ruleId);
  return { ruleId, ruleName: rule?.name ?? LEGACY_RULE_NAMES[ruleId] ?? ruleId, points, columnName, rawText };
}

function makeSource(overrides: Partial<ImportSource> = {}): ImportSource {
  return {
    fileName: 'E4睿学WX7 2026秋 学情反馈表_Lesson16.xlsx',
    sheetName: 'Sheet1',
    title: 'Leon老师秋季 E4睿学WX7 学情反馈表 / Lesson16',
    templateId: null,
    lessonNo: 16,
    lessonDate: '2026-12-26',
    parsedAt: T0,
    sourceHash: 'hash-v1',
    hiddenSkipped: ['Jessica', 'Seven'],
    hiddenIncluded: false,
    totalRows: 13,
    unmatchedIgnored: [],
    ...overrides,
  };
}

function batchById(env: TestEnv, id: string): ScoringBatch {
  const found = env.snapshot.batches.find((batch) => batch.id === id);
  if (!found) throw new Error(`批次不存在：${id}`);
  return found;
}

describe('score.manual / score.custom', () => {
  it('score.manual：生成 manual 批次并按规则分值与方向入账', () => {
    const env = new TestEnv();
    const cls = env.addClass('好学');
    const ada = env.addStudent(cls, 'Ada', { petId: 'cat' });
    const praiseRuleId = env.classRuleId(cls, RULE_IDS.praise);
    const data = env.must<{ batchId: string; batchTitle: string; studentIds: string[]; requestedDelta: number; appliedDelta: number; trimmedCount: number }>(
      { type: 'score.manual', ruleId: praiseRuleId, studentIds: [ada] },
      T1,
    );
    expect(data).toMatchObject({
      batchTitle: '老师点名表扬 · 1 人',
      studentIds: [ada],
      requestedDelta: 1,
      appliedDelta: 1,
      trimmedCount: 0,
    });
    const batch = batchById(env, data.batchId);
    expect(batch).toMatchObject({
      id: data.batchId,
      kind: 'manual',
      classId: cls,
      termId: 'term_1',
      title: '老师点名表扬 · 1 人',
      createdAt: T1,
      createdBy: { deviceId: 'dev_test', deviceName: '测试设备' },
      status: 'active',
      ruleRefs: [{ ruleId: praiseRuleId, ruleName: '老师点名表扬' }],
    });
    expect(batch.students).toEqual([
      {
        studentId: ada,
        rawName: 'Ada',
        effects: [
          { ruleId: praiseRuleId, ruleName: '老师点名表扬', points: 1, columnName: '手动', rawText: '老师点名表扬' },
        ],
        ruleTotals: [{ ruleId: praiseRuleId, ruleName: '老师点名表扬', points: 1 }],
        requestedDelta: 1,
        appliedDelta: 1,
      },
    ]);
    expect(env.student(ada)).toMatchObject({ growth: 1, updatedAt: T1 });
    expect(batch.source).toBeUndefined();
    expect(batch.correctionOf).toBeUndefined();
  });

  it('score.manual 扣分规则：多学生各自截断（appliedDelta 可能为 0）', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const b = env.addStudent(cls, 'B');
    env.must({ type: 'score.custom', points: 2, reason: '前置', studentIds: [b] });
    const criticizeRuleId = env.classRuleId(cls, RULE_IDS.criticize);
    const data = env.must<{ batchId: string; requestedDelta: number; appliedDelta: number; trimmedCount: number }>(
      { type: 'score.manual', ruleId: criticizeRuleId, studentIds: [a, b, a] },
      T1,
    );
    // 同一学生重复传入自动去重：A 请求 −1 实际 0；B 请求 −1 实际 −1
    expect(data).toMatchObject({ requestedDelta: -2, appliedDelta: -1, trimmedCount: 1 });
    expect(env.student(a).growth).toBe(0);
    expect(env.student(b).growth).toBe(1); // 2 − 1
    const batch = batchById(env, data.batchId);
    expect(batch.title).toBe('老师点名批评 · 2 人');
    expect(batch.students.map((row) => [row.studentId, row.requestedDelta, row.appliedDelta])).toEqual([
      [a, -1, 0],
      [b, -1, -1],
    ]);
  });

  it('score.manual 校验：使用班级规则 id；不可手动 / 通用库 id / 不存在 / 跨班；学生为空 / 跨班 / 已删除', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const a = env.addStudent(c1, 'A');
    const b = env.addStudent(c2, 'B');
    const c = env.addStudent(c1, 'C');
    const praiseRule = env.classRuleId(c1, RULE_IDS.praise);
    const litterRule = env.classRuleId(c1, RULE_IDS.litter);
    const lateRule = env.classRuleId(c1, RULE_IDS.late);
    // 通用规则库 id 不能直接用于计分（需先加入班级）
    expect(env.run({ type: 'score.manual', ruleId: RULE_IDS.praise, studentIds: [a] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.run({ type: 'score.manual', ruleId: 'rule.none', studentIds: [a] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.run({ type: 'score.manual', ruleId: praiseRule, studentIds: [] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'score.manual', ruleId: praiseRule, studentIds: [a, b] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    // 班级规则不能跨班使用
    expect(env.run({ type: 'score.manual', ruleId: praiseRule, studentIds: [b] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'score.manual', ruleId: praiseRule, studentIds: ['nope'] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    env.must({ type: 'classRule.update', ruleId: litterRule, patch: { manual: { enabled: false, direction: 'deduct', points: 1 } } });
    expect(env.run({ type: 'score.manual', ruleId: litterRule, studentIds: [a] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    env.must({ type: 'classRule.remove', ruleId: praiseRule });
    expect(env.run({ type: 'score.manual', ruleId: praiseRule, studentIds: [a] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    env.must({ type: 'student.delete', studentId: c });
    expect(env.run({ type: 'score.manual', ruleId: lateRule, studentIds: ['fake'] }).result.ok).toBe(false);
    expect(env.snapshot.batches).toHaveLength(0);
  });

  it('score.custom：分值 −50..+50 整数（不含 0）、原因可选、生成 custom ruleId 的 manual 批次', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const b = env.addStudent(cls, 'B');
    const data = env.must<{ batchId: string; batchTitle: string }>(
      { type: 'score.custom', points: 5, reason: ' 积极发言 ', studentIds: [a, b] },
      T1,
    );
    expect(data.batchTitle).toBe('积极发言 · 2 人');
    const batch = batchById(env, data.batchId);
    expect(batch).toMatchObject({ kind: 'manual', title: '积极发言 · 2 人', ruleRefs: [{ ruleId: CUSTOM_RULE_ID, ruleName: '自定义分值' }] });
    expect(batch.students[0]).toMatchObject({
      studentId: a,
      effects: [{ ruleId: CUSTOM_RULE_ID, ruleName: '自定义分值', points: 5, columnName: '手动', rawText: '积极发言' }],
      ruleTotals: [{ ruleId: CUSTOM_RULE_ID, ruleName: '自定义分值', points: 5 }],
      requestedDelta: 5,
      appliedDelta: 5,
    });
    expect(env.student(a).growth).toBe(5);
    expect(env.student(b).growth).toBe(5);

    const noReason = env.must<{ batchId: string; batchTitle: string }>({ type: 'score.custom', points: -2, studentIds: [a] }, T2);
    expect(noReason.batchTitle).toBe('自定义分值 · 1 人');
    const batch2 = batchById(env, noReason.batchId);
    expect(batch2.students[0]).toMatchObject({
      effects: [{ ruleId: CUSTOM_RULE_ID, ruleName: '自定义分值', points: -2, columnName: '手动', rawText: '自定义分值' }],
      requestedDelta: -2,
      appliedDelta: -2,
    });
    expect(env.student(a).growth).toBe(3);

    // 边界值 ±50 合法
    env.must({ type: 'score.custom', points: 50, reason: '上限', studentIds: [a] });
    env.must({ type: 'score.custom', points: -50, reason: '下限', studentIds: [a] });
    expect(env.student(a).growth).toBe(3);

    const before = env.snapshot;
    for (const points of [0, 51, -51, 2.5, Number.NaN]) {
      expect(env.run({ type: 'score.custom', points, studentIds: [a] }).result, `points=${points}`).toMatchObject({ ok: false, code: 'INVALID' });
    }
    expect(env.run({ type: 'score.custom', points: 1, reason: 'x'.repeat(101), studentIds: [a] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'score.custom', points: 1, studentIds: [] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.snapshot).toBe(before);
  });
});

describe('batch.undo：截断恢复、降级与撤回守卫', () => {
  it('扣 5 当 growth=3 → appliedDelta=−3，撤回精确回到 3；重复撤回被拒绝', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    env.must({ type: 'score.custom', points: 3, reason: '前置', studentIds: [a] }, T0);
    const deduct = env.must<{ batchId: string; requestedDelta: number; appliedDelta: number; trimmedCount: number }>(
      { type: 'score.custom', points: -5, reason: '重扣', studentIds: [a] },
      T1,
    );
    expect(deduct).toMatchObject({ requestedDelta: -5, appliedDelta: -3, trimmedCount: 1 });
    expect(env.student(a).growth).toBe(0);
    expect(batchById(env, deduct.batchId).students[0]).toMatchObject({ requestedDelta: -5, appliedDelta: -3 });

    const undone = env.must<{ restored: number; restoredStudentIds: string[] }>({ type: 'batch.undo', batchId: deduct.batchId }, T2);
    expect(undone).toMatchObject({ batchId: deduct.batchId, restored: 3, restoredStudentIds: [a] });
    expect(env.student(a).growth).toBe(3);
    expect(env.student(a).updatedAt).toBe(T2);
    const batch = batchById(env, deduct.batchId);
    expect(batch.status).toBe('undone');
    expect(batch.undoneAt).toBe(T2);

    expect(env.run({ type: 'batch.undo', batchId: deduct.batchId }).result).toMatchObject({ ok: false, code: 'BATCH_UNDONE' });
    expect(env.run({ type: 'batch.undo', batchId: 'bat_missing' }).result).toMatchObject({ ok: false, code: 'BATCH_NOT_FOUND' });
    expect(env.student(a).growth).toBe(3);
  });

  it('growth=0 时扣分 appliedDelta=0，撤回不产生负值', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const deduct = env.must<{ batchId: string; appliedDelta: number; trimmedCount: number }>({ type: 'score.custom', points: -5, studentIds: [a] });
    expect(deduct).toMatchObject({ appliedDelta: 0, trimmedCount: 1 });
    const undone = env.must<{ restored: number }>({ type: 'batch.undo', batchId: deduct.batchId });
    expect(undone.restored).toBe(0);
    expect(env.student(a).growth).toBe(0);
  });

  it('growth=52 扣 10 跨过满级阈值 → 42（Lv.8→Lv.7），撤回恢复 52（Lv.8）', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    env.must({ type: 'score.custom', points: 50, reason: '前置', studentIds: [a] });
    env.must({ type: 'score.custom', points: 2, reason: '前置', studentIds: [a] });
    expect(env.student(a).growth).toBe(52);
    expect(levelOf(52)).toBe(8);

    const deduct = env.must<{ batchId: string }>({ type: 'score.custom', points: -10, reason: '扣分', studentIds: [a] }, T1);
    expect(env.student(a).growth).toBe(42);
    expect(levelOf(env.student(a).growth)).toBe(7);

    env.must({ type: 'batch.undo', batchId: deduct.batchId }, T2);
    expect(env.student(a).growth).toBe(52);
    expect(levelOf(env.student(a).growth)).toBe(8);
  });

  it('growth=62 连续两次扣 10：52（仍 Lv.8）→ 42（Lv.7）；先撤回第二笔恢复 Lv.8，再撤回第一笔回到 62', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    env.must({ type: 'score.custom', points: 50, reason: '前置', studentIds: [a] });
    env.must({ type: 'score.custom', points: 12, reason: '前置', studentIds: [a] });
    expect(env.student(a).growth).toBe(62);
    const d1 = env.must<{ batchId: string }>({ type: 'score.custom', points: -10, reason: '扣1', studentIds: [a] }, T1);
    expect(env.student(a).growth).toBe(52);
    expect(levelOf(52)).toBe(8);
    const d2 = env.must<{ batchId: string }>({ type: 'score.custom', points: -10, reason: '扣2', studentIds: [a] }, T2);
    expect(env.student(a).growth).toBe(42);
    expect(levelOf(42)).toBe(7);
    env.must({ type: 'batch.undo', batchId: d2.batchId }, T3);
    expect(env.student(a).growth).toBe(52);
    expect(levelOf(52)).toBe(8);
    env.must({ type: 'batch.undo', batchId: d1.batchId });
    expect(env.student(a).growth).toBe(62);
    expect(levelOf(62)).toBe(8);
  });
});

describe('import.apply / 更正 / 撤回链', () => {
  function setupRuiXue() {
    const env = new TestEnv();
    const cls = env.addClass('E4 睿学WX7');
    const andy = env.addStudent(cls, 'Andy', { petId: 'panda' });
    const vivian = env.addStudent(cls, 'Vivian', { petId: 'rabbit' });
    return { env, cls, andy, vivian };
  }

  const effectsV1 = (andy: string, vivian: string) => ({
    andy: [
      fx(RULE_IDS.practiceFull, 1, '不规则默写', '100'),
      fx(RULE_IDS.homeworkMissing, -1, 'Reading', '未完成'),
    ],
    vivian: [
      fx(RULE_IDS.practiceFull, 1, 'IP', '100'),
      fx(RULE_IDS.practiceFull, 1, 'Grammar', '100'),
      fx(RULE_IDS.reciteDone, 1, '课文背诵（录像发群）', '✅'),
      fx(RULE_IDS.oralPass, 1, ORAL_COL, '5'),
    ],
    ids: { andy, vivian },
  });

  it('首次导入：生成 import 批次；requestedDelta/appliedDelta/ruleTotals 正确', () => {
    const { env, cls, andy, vivian } = setupRuiXue();
    const fx1 = effectsV1(andy, vivian);
    const source = makeSource();
    const plan: ImportPlan = {
      classId: cls,
      source,
      rows: [
        { studentId: andy, rawName: 'Andy', effects: fx1.andy },
        { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
      ],
    };
    const data = env.must<{ outcome: string; batchId: string; studentCount: number; requestedDelta: number; appliedDelta: number }>(
      { type: 'import.apply', plan },
      T1,
    );
    expect(data).toMatchObject({ outcome: 'imported', studentCount: 2, requestedDelta: 4, appliedDelta: 4 });
    expect(env.student(andy).growth).toBe(0); // +1 −1 抵消
    expect(env.student(vivian).growth).toBe(4);

    const batch = batchById(env, data.batchId);
    expect(batch).toMatchObject({
      kind: 'import',
      classId: cls,
      termId: 'term_1',
      title: '第 16 课 · 反馈表导入',
      status: 'active',
      createdAt: T1,
      source,
    });
    expect(batch.correctionOf).toBeUndefined();
    expect(batch.ruleRefs).toEqual([
      { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分' },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业' },
      { ruleId: RULE_IDS.reciteDone, ruleName: '按时完成背诵' },
      { ruleId: RULE_IDS.oralPass, ruleName: '打卡达标' },
    ]);
    expect(batch.students).toEqual([
      {
        studentId: andy,
        rawName: 'Andy',
        effects: fx1.andy,
        ruleTotals: [
          { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 },
          { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -1 },
        ],
        requestedDelta: 0,
        appliedDelta: 0,
      },
      {
        studentId: vivian,
        rawName: 'Vivian',
        effects: fx1.vivian,
        ruleTotals: [
          { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 2 },
          { ruleId: RULE_IDS.reciteDone, ruleName: '按时完成背诵', points: 1 },
          { ruleId: RULE_IDS.oralPass, ruleName: '打卡达标', points: 1 },
        ],
        requestedDelta: 4,
        appliedDelta: 4,
      },
    ]);
    expect(validateSnapshot(env.snapshot)).toEqual({ ok: true, snapshot: env.snapshot });
  });

  it('同内容重复导入（sourceHash 相同）→ unchanged，不产生批次、快照不变', () => {
    const { env, cls, andy, vivian } = setupRuiXue();
    const fx1 = effectsV1(andy, vivian);
    const first = env.must<{ batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'same-hash' }),
        rows: [
          { studentId: andy, rawName: 'Andy', effects: fx1.andy },
          { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
        ],
      },
    });
    const before = env.snapshot;
    const again = env.run<{ outcome: string; batchId: string }>(
      {
        type: 'import.apply',
        plan: {
          classId: cls,
          source: makeSource({ sourceHash: 'same-hash', parsedAt: T2 }),
          rows: [
            { studentId: andy, rawName: 'Andy', effects: fx1.andy },
            { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
          ],
        },
      },
      T2,
    );
    expect(again.result).toMatchObject({ ok: true, nochange: true, data: { outcome: 'unchanged', batchId: first.batchId } });
    expect(again.snapshot).toBe(before);
    expect(env.snapshot.batches).toHaveLength(1);
  });

  it('更正：Andy Reading 未完成→100，该生更正差值 +2；原批次 superseded；其他人不变', () => {
    const { env, cls, andy, vivian } = setupRuiXue();
    const fx1 = effectsV1(andy, vivian);
    const first = env.must<{ batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v1' }),
        rows: [
          { studentId: andy, rawName: 'Andy', effects: fx1.andy },
          { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
        ],
      },
    }, T1);
    expect(env.student(andy).growth).toBe(0);
    expect(env.student(vivian).growth).toBe(4);

    const data = env.must<{ outcome: string; batchId: string; supersededBatchId: string; requestedDelta: number; appliedDelta: number }>(
      {
        type: 'import.apply',
        plan: {
          classId: cls,
          source: makeSource({ sourceHash: 'hash-v2' }),
          rows: [
            {
              studentId: andy,
              rawName: 'Andy',
              effects: [
                fx(RULE_IDS.practiceFull, 1, '不规则默写', '100'),
                fx(RULE_IDS.practiceFull, 1, 'Reading', '100'),
              ],
            },
            { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
          ],
        },
      },
      T2,
    );
    expect(data).toMatchObject({ outcome: 'corrected', supersededBatchId: first.batchId, requestedDelta: 2, appliedDelta: 2 });
    expect(env.student(andy).growth).toBe(2);
    expect(env.student(vivian).growth).toBe(4);

    const corr = batchById(env, data.batchId);
    expect(corr).toMatchObject({
      kind: 'correction',
      correctionOf: first.batchId,
      title: '第 16 课 · 反馈表更正',
      status: 'active',
      createdAt: T2,
    });
    expect(corr.source?.sourceHash).toBe('hash-v2');
    expect(corr.ruleRefs).toEqual([
      { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分' },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业' },
    ]);
    // Andy：差值 = (new − old)：练习满分 +1（+2 − +1），未完成作业 +1（0 − (−1)）
    expect(corr.students[0]).toEqual({
      studentId: andy,
      rawName: 'Andy',
      effects: [
        { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1, columnName: '更正', rawText: '' },
        { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: 1, columnName: '更正', rawText: '' },
      ],
      ruleTotals: [
        { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 },
        { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: 1 },
      ],
      requestedDelta: 2,
      appliedDelta: 2,
    });
    // Vivian 无差值：保留记录但 0 效果
    expect(corr.students[1]).toEqual({
      studentId: vivian,
      rawName: 'Vivian',
      effects: [],
      ruleTotals: [],
      requestedDelta: 0,
      appliedDelta: 0,
    });

    const prev = batchById(env, first.batchId);
    expect(prev.status).toBe('superseded');
    expect(prev.supersededBy).toBe(data.batchId);
    // 原批次已生效效果保留
    expect(prev.students[0]?.effects).toEqual(fx1.andy);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);

    // superseded 批次禁止直接撤回
    expect(env.run({ type: 'batch.undo', batchId: first.batchId }).result).toMatchObject({ ok: false, code: 'BATCH_SUPERSEDED' });
  });

  it('撤回更正 → 恢复原批次 active；再撤回原导入；撤回后再次导入按首次处理', () => {
    const { env, cls, andy, vivian } = setupRuiXue();
    const fx1 = effectsV1(andy, vivian);
    const first = env.must<{ batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v1' }),
        rows: [
          { studentId: andy, rawName: 'Andy', effects: fx1.andy },
          { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
        ],
      },
    }, T1);
    const corr = env.must<{ batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v2' }),
        rows: [
          {
            studentId: andy,
            rawName: 'Andy',
            effects: [fx(RULE_IDS.practiceFull, 1, 'Reading', '100'), fx(RULE_IDS.practiceFull, 1, '不规则默写', '100')],
          },
        ],
      },
    }, T2);
    expect(env.student(andy).growth).toBe(2);

    const undoCorr = env.must<{ restored: number; reactivatedBatchId: string }>({ type: 'batch.undo', batchId: corr.batchId }, T3);
    expect(undoCorr).toMatchObject({ restored: -2, reactivatedBatchId: first.batchId });
    expect(env.student(andy).growth).toBe(0);
    expect(env.student(vivian).growth).toBe(4);
    expect(batchById(env, corr.batchId).status).toBe('undone');
    const restoredPrev = batchById(env, first.batchId);
    expect(restoredPrev.status).toBe('active');
    expect(restoredPrev.supersededBy).toBeUndefined();

    // 再次撤回原导入：Vivian −4 → 0；Andy appliedDelta=0 不变
    const undoFirst = env.must<{ restored: number; restoredStudentIds: string[] }>({ type: 'batch.undo', batchId: first.batchId });
    expect(undoFirst.restored).toBe(-4);
    expect(undoFirst.restoredStudentIds.sort()).toEqual([andy, vivian].sort());
    expect(env.student(andy).growth).toBe(0);
    expect(env.student(vivian).growth).toBe(0);
    expect(batchById(env, first.batchId).status).toBe('undone');
    expect(env.run({ type: 'batch.undo', batchId: corr.batchId }).result).toMatchObject({ ok: false, code: 'BATCH_UNDONE' });

    // 撤回后该课无 active 批次 → 同内容再次导入按首次导入处理（生成新的 import 批次）
    const again = env.must<{ outcome: string; batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v1' }),
        rows: [{ studentId: andy, rawName: 'Andy', effects: fx1.andy }],
      },
    });
    expect(again.outcome).toBe('imported');
    expect(batchById(env, again.batchId).kind).toBe('import');
  });

  it('更正表漏掉某学生：该生不变，不产生负差值', () => {
    const { env, cls, andy, vivian } = setupRuiXue();
    const fx1 = effectsV1(andy, vivian);
    env.must({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v1' }),
        rows: [
          { studentId: andy, rawName: 'Andy', effects: fx1.andy },
          { studentId: vivian, rawName: 'Vivian', effects: fx1.vivian },
        ],
      },
    });
    const corr = env.must<{ batchId: string; studentCount: number }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'hash-v2' }),
        rows: [
          {
            studentId: andy,
            rawName: 'Andy',
            effects: [fx(RULE_IDS.practiceFull, 1, '不规则默写', '100'), fx(RULE_IDS.practiceFull, 1, 'Reading', '100')],
          },
        ],
      },
    });
    expect(corr.studentCount).toBe(1);
    expect(batchById(env, corr.batchId).students.map((row) => row.studentId)).toEqual([andy]);
    expect(env.student(andy).growth).toBe(2);
    expect(env.student(vivian).growth).toBe(4); // 未出现在更正表中 → 不变
  });

  it('连续更正链：第 2 次更正基于生效链累计值求差（避免重复抵消）', () => {
    const { env, cls, andy } = setupRuiXue();
    env.must({ type: 'score.custom', points: 10, reason: '前置成长', studentIds: [andy] });

    // 第 1 次：IP 100(+1) + Reading 未完成(−1) → 净 0
    const i = env.must<{ batchId: string }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'h1' }),
        rows: [
          {
            studentId: andy,
            rawName: 'Andy',
            effects: [fx(RULE_IDS.practiceFull, 1, 'IP', '100'), fx(RULE_IDS.homeworkMissing, -1, 'Reading', '未完成')],
          },
        ],
      },
    }, T1);
    expect(env.student(andy).growth).toBe(10);

    // 更正 1：Reading 改 100 → homework_missing +1（old −1 → new 0）且 Reading 新增练习满分 +1 → 共 +2
    const c1 = env.must<{ batchId: string; requestedDelta: number }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'h2' }),
        rows: [
          {
            studentId: andy,
            rawName: 'Andy',
            effects: [fx(RULE_IDS.practiceFull, 1, 'IP', '100'), fx(RULE_IDS.practiceFull, 1, 'Reading', '100')],
          },
        ],
      },
    }, T2);
    expect(c1.requestedDelta).toBe(2);
    expect(env.student(andy).growth).toBe(12);
    expect(batchById(env, c1.batchId).students[0]?.ruleTotals).toEqual([
      { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: 1 },
    ]);

    // 更正 2：Grammar 也拿 100 → 练习满分再 +1；Reading 保持 100（不能因为 C1 的差值里含 homework +1 而又扣回去）
    const c2 = env.must<{ batchId: string; requestedDelta: number; appliedDelta: number }>({
      type: 'import.apply',
      plan: {
        classId: cls,
        source: makeSource({ sourceHash: 'h3' }),
        rows: [
          {
            studentId: andy,
            rawName: 'Andy',
            effects: [
              fx(RULE_IDS.practiceFull, 1, 'IP', '100'),
              fx(RULE_IDS.practiceFull, 1, 'Reading', '100'),
              fx(RULE_IDS.practiceFull, 1, 'Grammar', '100'),
            ],
          },
        ],
      },
    }, T3);
    expect(c2).toMatchObject({ requestedDelta: 1, appliedDelta: 1 });
    expect(env.student(andy).growth).toBe(13);
    const c2Batch = batchById(env, c2.batchId);
    expect(c2Batch.kind).toBe('correction');
    expect(c2Batch.correctionOf).toBe(c1.batchId);
    expect(c2Batch.students[0]?.ruleTotals).toEqual([{ ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 }]);

    // 链状态：i superseded by c1；c1 superseded by c2
    expect(batchById(env, i.batchId)).toMatchObject({ status: 'superseded', supersededBy: c1.batchId });
    expect(batchById(env, c1.batchId)).toMatchObject({ status: 'superseded', supersededBy: c2.batchId });

    // 撤回顺序：c2 → c1 恢复 active（成长 12）→ 再撤回 c1 → i 恢复 active（成长 10）
    const undo2 = env.must<{ restored: number; reactivatedBatchId: string }>({ type: 'batch.undo', batchId: c2.batchId });
    expect(undo2).toMatchObject({ restored: -1, reactivatedBatchId: c1.batchId });
    expect(env.student(andy).growth).toBe(12);
    expect(batchById(env, c1.batchId).status).toBe('active');
    expect(env.run({ type: 'batch.undo', batchId: c2.batchId }).result).toMatchObject({ ok: false, code: 'BATCH_UNDONE' });
    expect(env.run({ type: 'batch.undo', batchId: c1.batchId }).result.ok).toBe(true);
    expect(env.student(andy).growth).toBe(10);
    expect(batchById(env, i.batchId).status).toBe('active');
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('更正差值也会被 0 下限截断，并可精确撤回', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const r = (points: number) => ({ studentId: a, rawName: 'A', effects: points === 0 ? [] : [fx(RULE_IDS.practiceFull, points, 'IP', '100')] });
    env.must({ type: 'import.apply', plan: { classId: cls, source: makeSource({ lessonNo: 5, sourceHash: 'h1' }), rows: [r(2)] } });
    expect(env.student(a).growth).toBe(2);
    const c1 = env.must<{ batchId: string; requestedDelta: number; appliedDelta: number }>({
      type: 'import.apply',
      plan: { classId: cls, source: makeSource({ lessonNo: 5, sourceHash: 'h2' }), rows: [r(0)] },
    });
    expect(c1).toMatchObject({ requestedDelta: -2, appliedDelta: -2 });
    expect(env.student(a).growth).toBe(0);
    env.must({ type: 'batch.undo', batchId: c1.batchId });
    expect(env.student(a).growth).toBe(2);
  });

  it('可附带新增学生、列策略记忆与图片标签（原子写入）', () => {
    const { env, cls, andy } = setupRuiXue();
    const plan: ImportPlan = {
      classId: cls,
      source: makeSource({ lessonNo: 3, sourceHash: 'hash-new', templateId: null }),
      newStudents: [{ key: 'newkid', englishName: '  Newkid ', chineseName: '新同学', petId: 'cat' }],
      rows: [
        { studentId: andy, rawName: 'Andy', effects: [fx(RULE_IDS.practiceFull, 1, 'IP', '100')] },
        {
          newStudentKey: 'NEWKID',
          rawName: 'Newkid',
          effects: [fx(RULE_IDS.practiceFull, 1, 'IP', '100'), fx(RULE_IDS.oralPass, 1, ORAL_COL, '5')],
        },
      ],
      template: {
        name: '睿学 列策略',
        classId: cls,
        columns: [{ normalized: '', name: 'Reading', policy: 'practice' }],
      },
      imageLabels: [{ hash: 'abcdef0123456789', label: 'done', firstSeenAt: T0 }],
    };
    const data = env.must<{ outcome: string; batchId: string; newStudentIds: string[]; templateId: string }>({ type: 'import.apply', plan }, T1);
    expect(data.outcome).toBe('imported');
    expect(data.newStudentIds).toHaveLength(1);
    const newkid = env.byName('Newkid');
    expect(newkid).toMatchObject({
      classId: cls,
      chineseName: '新同学',
      petId: 'cat',
      growth: 2,
      active: true,
      sortOrder: 3,
      createdAt: T1,
    });
    expect(newkid.id).toBe(data.newStudentIds[0]);
    const batch = batchById(env, data.batchId);
    expect(batch.source?.templateId).toBe(data.templateId);
    expect(batch.students.map((row) => [row.rawName, row.studentId, row.requestedDelta])).toEqual([
      ['Andy', andy, 1],
      ['Newkid', newkid.id, 2],
    ]);
    expect(env.snapshot.templates).toHaveLength(1);
    expect(env.snapshot.templates[0]).toMatchObject({ id: data.templateId, name: '睿学 列策略', classId: cls, columns: [{ normalized: 'reading', name: 'Reading', policy: 'practice' }] });
    expect(env.snapshot.imageLibrary).toEqual([{ hash: 'abcdef0123456789', label: 'done', firstSeenAt: T1 }]);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('import.apply 新增学生按 newStudents 顺序追加到班级末尾（与 id 生成顺序无关）', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    env.addStudent(cls, 'Existing');
    let n = 0;
    const ids = ['stu_z', 'stu_a'];
    const applied = applyCommand(
      env.snapshot,
      {
        type: 'import.apply',
        plan: {
          classId: cls,
          source: makeSource({ lessonNo: 20, sourceHash: 'h-order' }),
          newStudents: [
            { key: 'k1', englishName: 'First', petId: 'cat' },
            { key: 'k2', englishName: 'Second', petId: 'dog' },
          ],
          rows: [
            { newStudentKey: 'k1', rawName: 'First', effects: [] },
            { newStudentKey: 'k2', rawName: 'Second', effects: [] },
          ],
        },
      },
      {
        now: T1,
        device: { deviceId: 'dev_test', deviceName: '测试设备' },
        newId: (prefix) => {
          if (prefix === 'stu') return ids[n++] as string;
          n += 1;
          return `${prefix}_x${n}`;
        },
      },
    );
    expect(applied.result.ok).toBe(true);
    const ordered = applied.snapshot.students
      .filter((s) => s.classId === cls)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => [s.englishName, s.sortOrder]);
    expect(ordered).toEqual([
      ['Existing', 1],
      ['First', 2],
      ['Second', 3],
    ]);
  });

  it('import.apply 校验：课次/哈希/空行/学生引用/重名新增/停用导入等整单失败且快照不变', () => {
    const { env, cls, andy } = setupRuiXue();
    const row = (effects: BatchEffect[] = [fx(RULE_IDS.practiceFull, 1)]) => [{ studentId: andy, rawName: 'Andy', effects }];
    const cases: { name: string; plan: ImportPlan; code: string }[] = [
      { name: '课次 0', plan: { classId: cls, source: makeSource({ lessonNo: 0 }), rows: row() }, code: 'INVALID' },
      { name: '课次 1000', plan: { classId: cls, source: makeSource({ lessonNo: 1000 }), rows: row() }, code: 'INVALID' },
      { name: '缺 sourceHash', plan: { classId: cls, source: makeSource({ sourceHash: '' }), rows: row() }, code: 'INVALID' },
      { name: '空行', plan: { classId: cls, source: makeSource(), rows: [] }, code: 'INVALID' },
      { name: '班级不存在', plan: { classId: 'nope', source: makeSource(), rows: row() }, code: 'NOT_FOUND' },
      { name: '学生不存在', plan: { classId: cls, source: makeSource(), rows: [{ studentId: 'nope', rawName: 'X', effects: [] }] }, code: 'NOT_FOUND' },
      { name: '同时给 studentId 和 newStudentKey', plan: { classId: cls, source: makeSource(), rows: [{ studentId: andy, newStudentKey: 'k', rawName: 'Andy', effects: [] }] }, code: 'INVALID' },
      { name: '两者都不给', plan: { classId: cls, source: makeSource(), rows: [{ rawName: 'Andy', effects: [] }] }, code: 'INVALID' },
      { name: '同一学生重复', plan: { classId: cls, source: makeSource(), rows: [{ studentId: andy, rawName: 'Andy', effects: [] }, { studentId: andy, rawName: 'Andy', effects: [] }] }, code: 'INVALID' },
      { name: '新增引用不存在', plan: { classId: cls, source: makeSource(), rows: [{ newStudentKey: 'ghost', rawName: 'Ghost', effects: [] }] }, code: 'INVALID' },
      { name: '新增学生与现有重名', plan: { classId: cls, source: makeSource(), newStudents: [{ key: 'k', englishName: 'andy', petId: 'cat' }], rows: [{ newStudentKey: 'k', rawName: 'andy', effects: [] }] }, code: 'DUPLICATE' },
      { name: '新增学生英文名无字母', plan: { classId: cls, source: makeSource(), newStudents: [{ key: 'k', englishName: '新同学', petId: 'cat' }], rows: [{ newStudentKey: 'k', rawName: '新同学', effects: [] }] }, code: 'INVALID' },
      { name: 'effect points 非整数', plan: { classId: cls, source: makeSource(), rows: row([{ ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1.5, columnName: 'IP', rawText: '100' }]) }, code: 'INVALID' },
      { name: '模板列策略非法', plan: { classId: cls, source: makeSource(), rows: row(), template: { name: 't', classId: cls, columns: [{ normalized: 'x', name: 'X', policy: 'weird' as never }] } }, code: 'INVALID' },
    ];
    for (const item of cases) {
      const before = env.snapshot;
      const { result, snapshot } = env.run({ type: 'import.apply', plan: item.plan });
      expect(result.ok, item.name).toBe(false);
      if (!result.ok) expect(result.code, item.name).toBe(item.code);
      expect(snapshot, item.name).toBe(before);
    }
    // 学生与班级均未被副作用修改
    expect(env.snapshot.students).toHaveLength(2);
    expect(env.snapshot.batches).toHaveLength(0);
    // 已删除学生不能导入计分
    env.must({ type: 'score.manual', ruleId: env.classRuleId(cls, RULE_IDS.praise), studentIds: [andy] });
    env.must({ type: 'student.delete', studentId: andy });
    expect(env.run({ type: 'import.apply', plan: { classId: cls, source: makeSource(), rows: row() } }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });
});

describe('term.startNew / archive.delete', () => {
  it('归档当前学期并清零成长值：保留班级/名单/petId/规则/模板/曲线；批次清空；归档快照不可变', () => {
    const env = new TestEnv({ termName: '2026 秋', termStartedAt: '2026-09-01' });
    const cls = env.addClass('E4 好学WX5');
    const ada = env.addStudent(cls, 'Ada', { chineseName: '邹宜霖', petId: 'cat' });
    const alice = env.addStudent(cls, 'Alice', { petId: 'fox' });
    const removed = env.addStudent(cls, 'Removed', { petId: 'dog' });
    const praiseClassRule = env.classRuleId(cls, RULE_IDS.praise);
    const criticizeClassRule = env.classRuleId(cls, RULE_IDS.criticize);
    env.must({ type: 'score.custom', points: 50, reason: '前置', studentIds: [ada] });
    env.must({ type: 'score.custom', points: 2, reason: '前置', studentIds: [ada] });
    env.must({ type: 'import.apply', plan: { classId: cls, source: makeSource({ lessonNo: 16, sourceHash: 'h1' }), rows: [{ studentId: ada, rawName: 'Ada', effects: [fx(RULE_IDS.practiceFull, 1, 'IP', '100')] }] } });
    env.must({ type: 'score.manual', ruleId: criticizeClassRule, studentIds: [alice] }, T1);
    const undone = env.must<{ batchId: string }>({ type: 'score.custom', points: 3, reason: '会被撤回', studentIds: [ada] });
    env.must({ type: 'batch.undo', batchId: undone.batchId });
    env.must({ type: 'score.custom', points: 1, reason: '有批次将被软删', studentIds: [removed] });
    env.must({ type: 'student.delete', studentId: removed });
    env.must({ type: 'classRule.update', ruleId: praiseClassRule, patch: { manual: { enabled: true, direction: 'add', points: 3 } } });
    env.must({ type: 'template.save', template: { name: '好学 列策略', classId: cls, columns: [{ normalized: 'reading', name: 'Reading', policy: 'practice' }] } });
    env.must({ type: 'settings.update', patch: { levelThresholds: [0, 2, 6, 12, 20, 28, 38, 50], displayNameMode: 'both' } });
    env.must({ type: 'image.label', hash: 'img1', label: 'done' });

    const beforeSnapshot = JSON.parse(JSON.stringify(env.snapshot)) as typeof env.snapshot;
    const beforeAda = env.student(ada).growth;
    expect(beforeAda).toBe(53);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);

    const data = env.must<{ archiveId: string; termId: string; archivedBatchCount: number; resetStudentCount: number }>(
      { type: 'term.startNew', name: ' 2027 春 ', startedAt: '2027-02-20' },
      T2,
    );
    expect(data).toMatchObject({ archivedBatchCount: 6, resetStudentCount: 2 });
    expect(data.termId).not.toBe('term_1');

    // ---- 新状态：清零、批次清空、保留班级/名单/petId/规则/模板/曲线/设置 ----
    expect(env.snapshot.term).toEqual({ id: data.termId, name: '2027 春', startedAt: '2027-02-20' });
    expect(env.snapshot.students.every((s) => s.growth === 0)).toBe(true);
    expect(env.snapshot.batches).toEqual([]);
    expect(env.snapshot.classes).toEqual(beforeSnapshot.classes);
    expect(env.snapshot.students.map((s) => [s.id, s.englishName, s.petId, s.active, s.chineseName])).toEqual([
      [ada, 'Ada', 'cat', true, '邹宜霖'],
      [alice, 'Alice', 'fox', true, undefined],
      [removed, 'Removed', 'dog', false, undefined],
    ]);
    expect(env.snapshot.rules).toEqual(beforeSnapshot.rules);
    expect(env.snapshot.templates).toEqual(beforeSnapshot.templates);
    expect(env.snapshot.imageLibrary).toEqual(beforeSnapshot.imageLibrary);
    expect(env.snapshot.settings).toEqual(beforeSnapshot.settings);
    expect(env.snapshot.settings.levelThresholds).toEqual([0, 2, 6, 12, 20, 28, 38, 50]);

    // ---- 归档内容完整 ----
    const archive = env.snapshot.archives[0] as TermArchive;
    expect(archive).toMatchObject({
      id: data.archiveId,
      name: '2026 秋',
      startedAt: '2026-09-01',
      endedAt: '2027-02-20',
      archivedAt: T2,
    });
    expect(archive.summary).toEqual({
      classCount: 1,
      studentCount: 3,
      batchCount: 6,
      totalGrowth: 54, // Ada 53 + Alice 0（扣分截断）+ Removed 1
      activeBatchCount: 5, // 6 个批次中 1 个已撤回
    });
    const archivedAda = archive.snapshot.students.find((s) => s.id === ada)!;
    expect(archivedAda).toMatchObject({ growth: 53, petId: 'cat' });
    expect(archive.snapshot.students.find((s) => s.id === removed)).toMatchObject({ active: false, growth: 1 });
    expect(archive.snapshot.batches).toEqual(beforeSnapshot.batches);
    expect(archive.snapshot.rules).toEqual(beforeSnapshot.rules);
    expect(archive.snapshot.templates).toEqual(beforeSnapshot.templates);
    expect(archive.snapshot.imageLibrary).toEqual(beforeSnapshot.imageLibrary);
    expect(archive.snapshot.classes).toEqual(beforeSnapshot.classes);
    expect(archive.snapshot.levelThresholds).toEqual([0, 2, 6, 12, 20, 28, 38, 50]);

    // 新学期计分从 0 开始，且新批次 termId 为新学期
    const fresh = env.must<{ batchId: string }>({ type: 'score.manual', ruleId: praiseClassRule, studentIds: [ada] });
    expect(env.student(ada).growth).toBe(3); // 班级规则被改为 +3（新学期保留）
    expect(batchById(env, fresh.batchId).termId).toBe(data.termId);
    // 归档不可变：新学期操作不影响归档
    expect(env.snapshot.archives[0]).toEqual(archive);
    expect(env.snapshot.archives[0]?.snapshot.students.find((s) => s.id === ada)?.growth).toBe(53);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);

    // archive.delete
    env.must({ type: 'archive.delete', archiveId: data.archiveId });
    expect(env.snapshot.archives).toEqual([]);
    expect(env.run({ type: 'archive.delete', archiveId: data.archiveId }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('term.startNew 校验：空名称/非法日期拒绝；可省略 startedAt 取 ctx.now 日期', () => {
    const env = new TestEnv();
    expect(env.run({ type: 'term.startNew', name: '  ' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'term.startNew', name: '2027 春', startedAt: '2027/02/20' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.snapshot.archives).toEqual([]);
    env.must({ type: 'term.startNew', name: '2027 春' }, '2027-01-15T00:00:00.000Z');
    expect(env.snapshot.term.startedAt).toBe('2027-01-15');
    expect(env.snapshot.archives).toHaveLength(1);
    expect(env.snapshot.archives[0]?.endedAt).toBe('2027-01-15');
  });
});
