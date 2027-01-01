import { describe, expect, it } from 'vitest';
import {
  RULE_IDS,
  SCHEMA_VERSION,
  checkSchemaVersion,
  createEmptySnapshot,
  migrateSnapshot,
  parseSnapshot,
  snapshotSchema,
  validateSnapshot,
} from '../src/index';
import { T0, T1, TestEnv } from './helpers';

function validEnv(): TestEnv {
  const env = new TestEnv();
  const cls = env.addClass('好学');
  const ada = env.addStudent(cls, 'Ada', { chineseName: '小艾', petId: 'cat' });
  env.addStudent(cls, 'Bob', { petId: 'dog' });
  env.must({ type: 'score.manual', ruleId: env.classRuleId(cls, RULE_IDS.praise), studentIds: [ada] }, T1);
  env.must({ type: 'score.custom', points: -2, reason: '自定义', studentIds: [ada] }, T1);
  return env;
}

describe('snapshotSchema / validateSnapshot', () => {
  it('空快照与含数据的快照通过校验', () => {
    const empty = createEmptySnapshot({ now: T0 });
    expect(validateSnapshot(empty)).toEqual({ ok: true, snapshot: empty });
    const env = validEnv();
    expect(validateSnapshot(env.snapshot)).toEqual({ ok: true, snapshot: env.snapshot });
    expect(parseSnapshot(env.snapshot)).toEqual(env.snapshot);
  });

  it('schemaVersion / app 不匹配被拒绝', () => {
    const empty = createEmptySnapshot({ now: T0 });
    expect(validateSnapshot({ ...empty, schemaVersion: 2 }).ok).toBe(false);
    expect(validateSnapshot({ ...empty, app: 'other' }).ok).toBe(false);
    expect(validateSnapshot(null).ok).toBe(false);
    expect(validateSnapshot(' snapshot ').ok).toBe(false);
    expect(() => parseSnapshot({})).toThrow(/快照校验失败/);
  });

  it('不变量 I3：growth 必须为 ≥0 整数；阈值长度 8、首项 0、严格递增整数', () => {
    const empty = createEmptySnapshot({ now: T0 });
    expect(validateSnapshot({ ...empty, settings: { ...empty.settings, levelThresholds: [0, 3, 8] } }).ok).toBe(false);
    expect(validateSnapshot({ ...empty, settings: { ...empty.settings, levelThresholds: [1, 3, 8, 14, 21, 29, 37, 46] } }).ok).toBe(false);
    expect(validateSnapshot({ ...empty, settings: { ...empty.settings, levelThresholds: [0, 3, 8, 14, 21, 29, 37, 37] } }).ok).toBe(false);

    const env = validEnv();
    const badGrowth = structuredClone(env.snapshot);
    badGrowth.students[0]!.growth = -1;
    expect(validateSnapshot(badGrowth).ok).toBe(false);
    const floatGrowth = structuredClone(env.snapshot);
    floatGrowth.students[0]!.growth = 1.5;
    expect(validateSnapshot(floatGrowth).ok).toBe(false);

    const badPoll = structuredClone(env.snapshot);
    badPoll.settings.board.pollSeconds = 5;
    expect(validateSnapshot(badPoll).ok).toBe(false);

    const badThreshold = structuredClone(env.snapshot);
    badThreshold.settings.importScoring.dictationNotQualifiedBelow = 120;
    expect(validateSnapshot(badThreshold).ok).toBe(false);
  });

  it('不变量 I2：各集合 id 唯一；学生必须属于存在的班级', () => {
    const env = validEnv();
    const dupClass = structuredClone(env.snapshot);
    dupClass.classes.push({ ...dupClass.classes[0]! });
    expect(validateSnapshot(dupClass).ok).toBe(false);

    const dupStudent = structuredClone(env.snapshot);
    dupStudent.students.push({ ...dupStudent.students[0]!, englishName: 'Other' });
    expect(validateSnapshot(dupStudent).ok).toBe(false);

    const orphan = structuredClone(env.snapshot);
    orphan.students[0]!.classId = 'cls_missing';
    const orphanResult = validateSnapshot(orphan);
    expect(orphanResult.ok).toBe(false);
    if (!orphanResult.ok) expect(orphanResult.errors.join(' ')).toContain('不存在的班级');

    const dupRule = structuredClone(env.snapshot);
    dupRule.rules.push({ ...dupRule.rules[0]! });
    expect(validateSnapshot(dupRule).ok).toBe(false);
  });

  it('不变量 I4：同班在读学生英文名规范化后唯一（忽略大小写）；已删除学生不冲突', () => {
    const env = validEnv();
    const dupName = structuredClone(env.snapshot);
    dupName.students.push({
      ...dupName.students[0]!,
      id: 'stu_dup',
      englishName: '  ada ',
    });
    const result = validateSnapshot(dupName);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('重名在读学生');

    // 已删除（active=false）不参与唯一性校验
    const inactive = structuredClone(env.snapshot);
    const clone = { ...inactive.students[0]!, id: 'stu_inactive', active: false };
    inactive.students.push(clone);
    expect(validateSnapshot(inactive).ok).toBe(true);
  });

  it('不变量 I7：批次 ruleTotals 与 effects 汇总一致、requestedDelta 与 Σ 一致、appliedDelta 范围合法', () => {
    const env = validEnv();
    const badTotals = structuredClone(env.snapshot);
    badTotals.batches[0]!.students[0]!.ruleTotals[0]!.points = 5;
    expect(validateSnapshot(badTotals).ok).toBe(false);

    const badRequested = structuredClone(env.snapshot);
    badRequested.batches[0]!.students[0]!.requestedDelta = 2;
    expect(validateSnapshot(badRequested).ok).toBe(false);

    const badApplied = structuredClone(env.snapshot);
    badApplied.batches[0]!.students[0]!.appliedDelta = 2; // requestedDelta=1，appliedDelta 不能超过 1
    expect(validateSnapshot(badApplied).ok).toBe(false);
  });

  it('不变量 I6：同班同 term 同课次最多一个 active 导入/更正批次', () => {
    const env = validEnv();
    const cls = env.addClass('睿学');
    const a = env.addStudent(cls, 'A');
    const source = {
      fileName: 'f.xlsx',
      sheetName: 'Sheet1',
      title: 't',
      templateId: null,
      lessonNo: 16,
      lessonDate: null,
      parsedAt: T0,
      sourceHash: 'h1',
      hiddenSkipped: [],
      hiddenIncluded: false,
      totalRows: 1,
      unmatchedIgnored: [],
    };
    env.must({
      type: 'import.apply',
      plan: { classId: cls, source, rows: [{ studentId: a, rawName: 'A', effects: [{ ruleId: RULE_IDS.praise, ruleName: '老师点名表扬', points: 1, columnName: 'IP', rawText: '1' }] }] },
    });
    expect(validateSnapshot(env.snapshot).ok).toBe(true);

    const broken = structuredClone(env.snapshot);
    broken.batches.push({ ...structuredClone(broken.batches.at(-1)!), id: 'bat_duplicate_active' });
    const result = validateSnapshot(broken);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('多个 active 导入批次');
  });

  it('snapshotSchema 可直接 safeParse（zod schema 导出）', () => {
    const empty = createEmptySnapshot({ now: T0 });
    expect(snapshotSchema.safeParse(empty).success).toBe(true);
    expect(snapshotSchema.safeParse({ ...empty, revision: -1 }).success).toBe(false);
  });
});

describe('migrate / checkSchemaVersion', () => {
  it('当前版本 v1：通过并返回 migrated=false', () => {
    const env = validEnv();
    expect(checkSchemaVersion(env.snapshot)).toEqual({ ok: true, version: 1 });
    const result = migrateSnapshot(env.snapshot);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.migrated).toBe(false);
      expect(result.fromVersion).toBe(1);
      expect(result.toVersion).toBe(SCHEMA_VERSION);
      expect(result.snapshot).toEqual(env.snapshot);
    }
  });

  it('更高版本：拒绝载入并提示刷新（UNSUPPORTED_SCHEMA_VERSION）', () => {
    const future = { ...createEmptySnapshot({ now: T0 }), schemaVersion: 2 };
    expect(checkSchemaVersion(future)).toMatchObject({ ok: false, code: 'UNSUPPORTED_SCHEMA_VERSION' });
    const result = migrateSnapshot(future);
    expect(result).toMatchObject({ ok: false, code: 'UNSUPPORTED_SCHEMA_VERSION' });
    if (!result.ok) expect(result.message).toContain('刷新');
  });

  it('缺失/非法版本或结构损坏：INVALID_SNAPSHOT', () => {
    expect(checkSchemaVersion(null)).toMatchObject({ ok: false, code: 'INVALID_SNAPSHOT' });
    expect(checkSchemaVersion({})).toMatchObject({ ok: false, code: 'INVALID_SNAPSHOT' });
    expect(checkSchemaVersion({ schemaVersion: 0 })).toMatchObject({ ok: false, code: 'INVALID_SNAPSHOT' });
    expect(checkSchemaVersion({ schemaVersion: '1' })).toMatchObject({ ok: false, code: 'INVALID_SNAPSHOT' });

    const broken = { ...createEmptySnapshot({ now: T0 }), classes: 'not-an-array' };
    const result = migrateSnapshot(broken);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_SNAPSHOT' });
    if (!result.ok) expect(result.errors?.length ?? 0).toBeGreaterThan(0);
  });
});
