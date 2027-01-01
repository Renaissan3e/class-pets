import { describe, expect, it } from 'vitest';
import {
  CUSTOM_RULE_ID,
  CUSTOM_RULE_NAME,
  RULE_IDS,
  validateSnapshot,
  type BatchUndoData,
  type ScoreData,
  type ScoringBatch,
} from '../src/index';
import { T0, T1, T2, TestEnv } from './helpers';

function batchById(env: TestEnv, id: string): ScoringBatch {
  const found = env.snapshot.batches.find((batch) => batch.id === id);
  if (!found) throw new Error(`批次不存在：${id}`);
  return found;
}

describe('score.batch：批量自定义分值（粘贴导入）', () => {
  it('一次原子写入一个 manual 批次：每生不同分值、0 截断、标题/原因带课次与日期，快照校验通过', () => {
    const env = new TestEnv();
    const cls = env.addClass('E4 睿学WX7');
    const ava = env.addStudent(cls, 'Ava', { chineseName: '安然', petId: 'panda' });
    const ben = env.addStudent(cls, 'Ben', { chineseName: '贝宁', petId: 'panda' });
    const cara = env.addStudent(cls, 'Cara', { chineseName: '晨星', petId: 'panda' });
    // Ben 先有 2 分，稍后 −5 会被 0 截断为 −2
    env.must({ type: 'score.custom', points: 2, reason: '前置', studentIds: [ben] }, T0);
    const data = env.must<ScoreData>(
      {
        type: 'score.batch',
        label: '  第 3 课  ',
        date: '2026-12-31',
        items: [
          { studentId: ava, points: 3 },
          { studentId: ben, points: -5 },
          { studentId: cara, points: 1 },
        ],
      },
      T1,
    );
    expect(data).toEqual({
      batchId: data.batchId,
      batchTitle: '批量加分 · 第 3 课（2026-12-31） · 3 人',
      studentIds: [ava, ben, cara],
      requestedDelta: -1, // 3 − 5 + 1
      appliedDelta: 2, // 3 − 2 + 1
      trimmedCount: 1,
    });
    expect(env.student(ava)).toMatchObject({ growth: 3, updatedAt: T1 });
    expect(env.student(ben)).toMatchObject({ growth: 0, updatedAt: T1 });
    expect(env.student(cara)).toMatchObject({ growth: 1, updatedAt: T1 });

    const batch = batchById(env, data.batchId);
    expect(batch).toMatchObject({
      id: data.batchId,
      kind: 'manual',
      classId: cls,
      termId: 'term_1',
      title: '批量加分 · 第 3 课（2026-12-31） · 3 人',
      createdAt: T1,
      createdBy: { deviceId: 'dev_test', deviceName: '测试设备' },
      status: 'active',
      ruleRefs: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME }],
    });
    expect(batch.source).toBeUndefined();
    expect(batch.students).toEqual([
      {
        studentId: ava,
        rawName: 'Ava',
        effects: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: 3, columnName: '粘贴导入', rawText: '第 3 课' }],
        ruleTotals: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: 3 }],
        requestedDelta: 3,
        appliedDelta: 3,
      },
      {
        studentId: ben,
        rawName: 'Ben',
        effects: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: -5, columnName: '粘贴导入', rawText: '第 3 课' }],
        ruleTotals: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: -5 }],
        requestedDelta: -5,
        appliedDelta: -2,
      },
      {
        studentId: cara,
        rawName: 'Cara',
        effects: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: 1, columnName: '粘贴导入', rawText: '第 3 课' }],
        ruleTotals: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: 1 }],
        requestedDelta: 1,
        appliedDelta: 1,
      },
    ]);
    expect(validateSnapshot(env.snapshot)).toEqual({ ok: true, snapshot: env.snapshot });
  });

  it('date 缺省使用 ctx.now 的 UTC 日期；label 仅含空白/非字符串时拒绝', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const data = env.must<ScoreData>({ type: 'score.batch', label: '第 4 课', items: [{ studentId: a, points: 2 }] }, T0);
    expect(data.batchTitle).toBe('批量加分 · 第 4 课（2026-12-30） · 1 人');
    expect(batchById(env, data.batchId).title).toContain('2026-12-30');
  });

  it('label 为默认「批量加分」时标题不重复：批量加分（日期） · N 人；其他课次保持 批量加分 · 课次（日期） · N 人', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'Ava');
    const b = env.addStudent(cls, 'Ben');
    // 默认课次（含首尾空白，经 normalizeName 归一后等于「批量加分」）
    const def = env.must<ScoreData>(
      {
        type: 'score.batch',
        label: '  批量加分  ',
        date: '2026-12-31',
        items: [
          { studentId: a, points: 2 },
          { studentId: b, points: -1 },
        ],
      },
      T1,
    );
    expect(def.batchTitle).toBe('批量加分（2026-12-31） · 2 人');
    const defBatch = batchById(env, def.batchId);
    expect(defBatch.title).toBe('批量加分（2026-12-31） · 2 人');
    // 原因/原始值仍保留默认课次文本；来源列与 ruleRefs 不变
    expect(defBatch.students[0]?.effects[0]).toMatchObject({ columnName: '粘贴导入', rawText: '批量加分' });
    expect(defBatch.ruleRefs).toEqual([{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME }]);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);

    // 填了具体课次：仍为「批量加分 · 第 3 课（日期） · N 人」
    const lesson = env.must<ScoreData>(
      { type: 'score.batch', label: '第 3 课', date: '2026-12-31', items: [{ studentId: a, points: 1 }] },
      T2,
    );
    expect(lesson.batchTitle).toBe('批量加分 · 第 3 课（2026-12-31） · 1 人');
    // 仅前缀相同但不同的备注（如「批量加分说明」）不按默认值处理
    const other = env.must<ScoreData>(
      { type: 'score.batch', label: '批量加分说明', date: '2026-12-31', items: [{ studentId: a, points: 1 }] },
      T2,
    );
    expect(other.batchTitle).toBe('批量加分 · 批量加分说明（2026-12-31） · 1 人');
    expect(batchById(env, other.batchId).title).toBe('批量加分 · 批量加分说明（2026-12-31） · 1 人');
  });

  it('撤回整批：按 appliedDelta 精确恢复所有学生（含被 0 截断者），撤回后不可重复撤回', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const ava = env.addStudent(cls, 'Ava');
    const ben = env.addStudent(cls, 'Ben');
    env.must({ type: 'score.custom', points: 2, reason: '前置', studentIds: [ben] }, T0);
    const data = env.must<ScoreData>(
      {
        type: 'score.batch',
        label: '第 5 课',
        date: '2026-12-31',
        items: [
          { studentId: ava, points: 4 },
          { studentId: ben, points: -5 },
        ],
      },
      T1,
    );
    expect(env.student(ava).growth).toBe(4);
    expect(env.student(ben).growth).toBe(0);

    const undo = env.must<BatchUndoData>({ type: 'batch.undo', batchId: data.batchId }, T2);
    expect(undo).toEqual({ batchId: data.batchId, restored: -2, restoredStudentIds: [ava, ben] }); // −(4 + −2)
    expect(env.student(ava).growth).toBe(0);
    expect(env.student(ben).growth).toBe(2);
    const batch = batchById(env, data.batchId);
    expect(batch.status).toBe('undone');
    expect(batch.undoneAt).toBe(T2);
    // 撤回后不能再次撤回
    const again = env.run({ type: 'batch.undo', batchId: data.batchId }, T2);
    expect(again.result).toMatchObject({ ok: false, code: 'BATCH_UNDONE' });
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('校验失败整单拒绝且快照不变：空 items / 空 label / label 过长 / 日期非法 / 分数非法 / 重复 / 跨班 / 已删除', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const a = env.addStudent(c1, 'A');
    const b = env.addStudent(c1, 'B');
    const c = env.addStudent(c2, 'C');
    const removed = env.addStudent(c1, 'D');
    env.must({ type: 'student.delete', studentId: removed }, T0);
    const before = env.snapshot;
    const batchesBefore = env.snapshot.batches.length;

    const badCases: unknown[] = [
      { type: 'score.batch', label: '第1课', items: [] },
      { type: 'score.batch', label: '   ', items: [{ studentId: a, points: 1 }] },
      { type: 'score.batch', label: 'x'.repeat(101), items: [{ studentId: a, points: 1 }] },
      { type: 'score.batch', label: '第1课', date: '2026-13-40', items: [{ studentId: a, points: 1 }] },
      { type: 'score.batch', label: '第1课', date: '2026/12/31', items: [{ studentId: a, points: 1 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: 1.5 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: 0 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: 51 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: -51 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: '3' }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: '', points: 1 }] },
      {
        type: 'score.batch',
        label: '第1课',
        items: [
          { studentId: a, points: 1 },
          { studentId: a, points: 2 },
        ],
      },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: 1 }, { studentId: c, points: 2 }] }, // 跨班
      { type: 'score.batch', label: '第1课', items: [{ studentId: removed, points: 1 }] }, // 已删除
      { type: 'score.batch', label: '第1课', items: [{ studentId: 'stu_missing', points: 1 }] },
      { type: 'score.batch', label: '第1课', items: [{ studentId: a, points: 1 }, null] },
    ];
    for (const cmd of badCases) {
      const out = env.run(cmd as never, T1);
      expect(out.result.ok, JSON.stringify(cmd)).toBe(false);
      if (!out.result.ok) expect(['INVALID', 'NOT_FOUND']).toContain(out.result.code);
      expect(out.snapshot, JSON.stringify(cmd)).toBe(before);
    }
    expect(env.snapshot.batches.length).toBe(batchesBefore);
    expect(env.student(a).growth).toBe(0);
    expect(env.student(b).growth).toBe(0);

    // 边界值 ±50 与 100 字 label 合法
    const okData = env.must<ScoreData>(
      {
        type: 'score.batch',
        label: 'y'.repeat(100),
        items: [
          { studentId: a, points: 50 },
          { studentId: b, points: -50 },
        ],
      },
      T2,
    );
    expect(okData).toMatchObject({ requestedDelta: 0, appliedDelta: 50, trimmedCount: 1 });
    expect(env.student(a).growth).toBe(50);
    expect(env.student(b).growth).toBe(0);
  });

  it('与既有 score.manual / score.custom 批次可共存，ruleRefs 互不影响', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const praiseRuleId = env.classRuleId(cls, RULE_IDS.praise);
    env.must({ type: 'score.manual', ruleId: praiseRuleId, studentIds: [a] }, T0);
    env.must({ type: 'score.batch', label: '第 1 课', items: [{ studentId: a, points: 2 }] }, T1);
    expect(env.student(a).growth).toBe(3);
    expect(env.snapshot.batches.map((batch) => batch.kind)).toEqual(['manual', 'manual']);
    expect(env.snapshot.batches[0]?.ruleRefs).toEqual([{ ruleId: praiseRuleId, ruleName: '老师点名表扬' }]);
    expect(env.snapshot.batches[1]?.ruleRefs).toEqual([{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME }]);
    // 撤回较早的手动批次：成长值按 appliedDelta 精确扣回
    env.must({ type: 'batch.undo', batchId: env.snapshot.batches[0]!.id }, T2);
    expect(env.student(a).growth).toBe(2);
  });
});
