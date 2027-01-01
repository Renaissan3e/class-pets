import { describe, expect, it } from 'vitest';
import {
  APP_ID,
  DEFAULT_LEVEL_THRESHOLDS,
  RULE_CATEGORIES,
  RULE_IDS,
  SCHEMA_VERSION,
  applyCommand,
  createDefaultRules,
  createDefaultSettings,
  createEmptySnapshot,
  validateSnapshot,
  type Rule,
  type ScoringBatch,
} from '../src/index';
import { T0, T1, T2, TEST_DEVICE, TestEnv } from './helpers';

function ruleById(rules: Rule[], id: string): Rule {
  const found = rules.find((rule) => rule.id === id);
  if (!found) throw new Error(`规则缺失：${id}`);
  return found;
}

describe('默认规则库 / 默认设置 / 空快照', () => {
  it('默认 14 条规则：固定 id、名称、分类、分值、全部可手动、自动导入标记，且不含练习满分', () => {
    const rules = createDefaultRules();
    expect(rules).toHaveLength(14);
    expect(rules.every((rule) => rule.manual?.enabled === true)).toBe(true);
    expect(rules.some((rule) => rule.id === RULE_IDS.practiceFull)).toBe(false);
    expect(rules.some((rule) => rule.name === '练习满分')).toBe(false);
    expect(rules.map((rule) => rule.id)).toEqual([
      'rule.dict_word_fail',
      'rule.dict_irregular_fail',
      'rule.homework_missing',
      'rule.oral_pass',
      'rule.oral_full',
      'rule.oral_miss',
      'rule.recite_done',
      'rule.late',
      'rule.interact_win',
      'rule.praise',
      'rule.restroom',
      'rule.criticize',
      'rule.no_material',
      'rule.litter',
    ]);
    const expected: [string, string, string, 'add' | 'deduct', number, boolean, boolean][] = [
      [RULE_IDS.dictWordFail, '单词默写不合格', '学习类指标', 'deduct', 1, true, true],
      [RULE_IDS.dictIrregularFail, '不规则默写不合格', '学习类指标', 'deduct', 1, true, true],
      [RULE_IDS.homeworkMissing, '未完成作业', '学习类指标', 'deduct', 1, true, true],
      [RULE_IDS.oralPass, '打卡达标', '学习类指标', 'add', 1, true, true],
      [RULE_IDS.oralFull, '打卡全勤', '学习类指标', 'add', 2, true, true],
      [RULE_IDS.oralMiss, '打卡未达标', '学习类指标', 'deduct', 1, true, true],
      [RULE_IDS.reciteDone, '按时完成背诵', '行为类指标', 'add', 1, true, true],
      [RULE_IDS.late, '上课迟到', '行为类指标', 'deduct', 1, true, true],
      [RULE_IDS.interactWin, '课堂互动获胜小组', '行为类指标', 'add', 1, true, false],
      [RULE_IDS.praise, '老师点名表扬', '行为类指标', 'add', 1, true, false],
      [RULE_IDS.restroom, '上课去上卫生间', '行为类指标', 'deduct', 1, true, false],
      [RULE_IDS.criticize, '老师点名批评', '行为类指标', 'deduct', 1, true, false],
      [RULE_IDS.noMaterial, '忘带学具/教材', '行为类指标', 'deduct', 1, true, false],
      [RULE_IDS.litter, '课后留下垃圾', '健康类指标', 'deduct', 1, true, false],
    ];
    expected.forEach(([id, name, category, direction, points, manualEnabled, autoImport], index) => {
      const rule = ruleById(rules, id);
      expect(rule).toMatchObject({
        id,
        name,
        category,
        scope: 'all',
        manual: { enabled: manualEnabled, direction, points },
        autoImport,
        sortOrder: index + 1,
        aliases: [],
      });
      expect('archived' in rule).toBe(false);
    });
    expect([...RULE_CATEGORIES]).toEqual(['学习类指标', '行为类指标', '健康类指标']);
  });

  it('默认设置：阈值 / 导入计分 / 大屏 / 显示名', () => {
    expect(createDefaultSettings()).toEqual({
      displayNameMode: 'english',
      levelThresholds: [0, 3, 8, 14, 21, 29, 37, 46],
      board: { pollSeconds: 45, pinHash: null, pinSalt: null },
      importScoring: {
        dictationNotQualifiedBelow: 60,
        latenessOncePerLesson: true,
        notDoneStacksPerItem: true,
      },
    });
  });

  it('空快照：term 名称/默认规则/空集合，且通过 validateSnapshot', () => {
    const snapshot = createEmptySnapshot({ now: T0 });
    expect(snapshot.schemaVersion).toBe(SCHEMA_VERSION);
    expect(snapshot.app).toBe(APP_ID);
    expect(snapshot.revision).toBe(0);
    expect(snapshot.clientUpdatedAt).toBe(T0);
    expect(snapshot.lastModifiedBy).toBeNull();
    expect(snapshot.term).toMatchObject({ name: '当前学期', startedAt: '2026-12-30' });
    expect(snapshot.rules).toHaveLength(14);
    expect(snapshot.classes).toEqual([]);
    expect(snapshot.students).toEqual([]);
    expect(snapshot.batches).toEqual([]);
    expect(snapshot.archives).toEqual([]);
    expect(snapshot.templates).toEqual([]);
    expect(snapshot.imageLibrary).toEqual([]);
    expect(snapshot.settings.levelThresholds).toEqual([...DEFAULT_LEVEL_THRESHOLDS]);
    expect(validateSnapshot(snapshot)).toEqual({ ok: true, snapshot });
  });
});

describe('班级命令', () => {
  it('class.add：去空白、不区分大小写唯一、空名拒绝', () => {
    const env = new TestEnv();
    const classId = env.addClass('  E4 睿学WX7 ');
    const cls = env.snapshot.classes[0]!;
    expect(cls).toMatchObject({ id: classId, name: 'E4 睿学WX7', sortOrder: 1, createdAt: T0 });
    expect(env.run({ type: 'class.add', name: 'e4 睿学wx7' }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'class.add', name: '   ' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    const second = env.addClass('E4 好学WX5');
    expect(env.snapshot.classes.map((c) => c.sortOrder)).toEqual([1, 2]);
    expect(second).not.toBe(classId);
  });

  it('class.rename：唯一性与存在性', () => {
    const env = new TestEnv();
    const a = env.addClass('A班');
    const b = env.addClass('B班');
    env.must({ type: 'class.rename', classId: a, name: 'A班（新）' });
    expect(env.snapshot.classes.find((c) => c.id === a)?.name).toBe('A班（新）');
    expect(env.run({ type: 'class.rename', classId: a, name: 'b班' }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'class.rename', classId: a, name: '' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'class.rename', classId: 'nope', name: 'X' }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    // 只改自己大小写是允许的
    expect(env.run({ type: 'class.rename', classId: b, name: 'b班' }).result.ok).toBe(true);
  });

  it('class.delete：空班级物理删除；有学生的班级归档 + 学生软删 + 历史保留 + 名称可复用', () => {
    const env = new TestEnv();
    const emptyClass = env.addClass('空班');
    env.must({ type: 'class.delete', classId: emptyClass });
    expect(env.snapshot.classes.find((c) => c.id === emptyClass)).toBeUndefined();

    const cls = env.addClass('好学');
    const s1 = env.addStudent(cls, 'Ada', { petId: 'cat' });
    const s2 = env.addStudent(cls, 'Alice', { petId: 'fox' });
    env.must({ type: 'score.custom', points: 3, reason: '测试', studentIds: [s1] });
    const batchBefore = JSON.parse(JSON.stringify(env.snapshot.batches)) as ScoringBatch[];

    const result = env.must<{ archived: boolean; softDeletedStudentIds: string[] }>({ type: 'class.delete', classId: cls });
    expect(result.archived).toBe(true);
    expect(result.softDeletedStudentIds.sort()).toEqual([s1, s2].sort());
    const classroom = env.snapshot.classes.find((c) => c.id === cls)!;
    expect(classroom.archived).toBe(true);
    expect(env.snapshot.students.every((s) => !s.active)).toBe(true);
    expect(env.snapshot.batches).toEqual(batchBefore);
    expect(env.student(s1).growth).toBe(3);

    // 归档班级名称可复用
    const again = env.addClass('好学');
    expect(env.snapshot.classes.find((c) => c.id === again)?.archived).toBeUndefined();
    // 对已归档班级再次操作 → NOT_FOUND
    expect(env.run({ type: 'class.delete', classId: cls }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.run({ type: 'class.rename', classId: cls, name: 'x' }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    // 不能向已归档班级加学生
    expect(env.run({ type: 'student.add', classId: cls, englishName: 'Bob' }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });
});

describe('学生命令', () => {
  it('student.add：规范英文名、必填含字母、班内不区分大小写唯一、跨班可重名、追加排序', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const ada = env.must<{ studentId: string }>({
      type: 'student.add',
      classId: c1,
      englishName: '  Ada   Lin ',
      chineseName: ' 邹宜霖 ',
      studentNo: '001',
      petId: 'cat',
    });
    expect(env.student(ada.studentId)).toMatchObject({
      classId: c1,
      englishName: 'Ada Lin',
      chineseName: '邹宜霖',
      studentNo: '001',
      petId: 'cat',
      growth: 0,
      sortOrder: 1,
      active: true,
      createdAt: T0,
      updatedAt: T0,
    });
    expect(env.run({ type: 'student.add', classId: c1, englishName: 'ada lin' }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'student.add', classId: c1, englishName: '张三' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.add', classId: c1, englishName: '   ' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    // 跨班可重名
    const cross = env.addStudent(c2, 'Ada Lin', { petId: 'fox' });
    expect(env.student(cross).growth).toBe(0);
    // 追加到末尾
    const bob = env.addStudent(c1, 'Bob');
    expect(env.student(bob).sortOrder).toBe(2);
    // 中文名/学号选填，缺省不写空字段
    expect('chineseName' in env.student(bob)).toBe(false);
    expect('studentNo' in env.student(bob)).toBe(false);
  });

  it('student.bulkAdd：原子写入；错误行/批内重复/与现有重名 → 整批拒绝并说明原因', () => {
    const env = new TestEnv();
    const cls = env.addClass('好学');
    env.addStudent(cls, 'Ada');
    const before = env.snapshot;

    const bad = env.run({
      type: 'student.bulkAdd',
      classId: cls,
      items: [{ englishName: 'Bob' }, { englishName: '张三' }, { englishName: 'ada' }],
    });
    expect(bad.result).toMatchObject({ ok: false, code: 'INVALID' });
    if (!bad.result.ok) {
      expect(bad.result.message).toContain('第 2 行');
      expect(bad.result.message).toContain('第 3 行');
    }
    expect(env.snapshot).toBe(before); // 原快照引用不变
    expect(env.snapshot.students).toHaveLength(1);

    const dupInBatch = env.run({
      type: 'student.bulkAdd',
      classId: cls,
      items: [{ englishName: 'Bob' }, { englishName: 'bob' }],
    });
    expect(dupInBatch.result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.snapshot.students).toHaveLength(1);

    const good = env.must<{ studentIds: string[] }>({
      type: 'student.bulkAdd',
      classId: cls,
      items: [
        { englishName: 'Bob', chineseName: '鲍勃', petId: 'dog' },
        { englishName: 'Cindy', studentNo: '03' },
        { englishName: 'Elsa', petId: 'rabbit' },
      ],
    });
    expect(good.studentIds).toHaveLength(3);
    expect(env.snapshot.students.map((s) => [s.englishName, s.sortOrder])).toEqual([
      ['Ada', 1],
      ['Bob', 2],
      ['Cindy', 3],
      ['Elsa', 4],
    ]);
    expect(env.run({ type: 'student.bulkAdd', classId: cls, items: [] }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('student.bulkAdd：严格按粘贴顺序追加到末尾（即使 id 生成顺序与输入顺序不一致）', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    env.addStudent(cls, 'Existing');
    // 故意让 id 逆序/乱序：旧实现同时间戳下按 id 排序会导致名单顺序随机
    const ids = ['stu_z', 'stu_a', 'stu_m'];
    let i = 0;
    const applied = applyCommand(
      env.snapshot,
      { type: 'student.bulkAdd', classId: cls, items: [{ englishName: 'First' }, { englishName: 'Second' }, { englishName: 'Third' }] },
      { now: T1, device: TEST_DEVICE, newId: (prefix) => (prefix === 'stu' ? (ids[i++] as string) : `${prefix}_x`) },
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
      ['Third', 4],
    ]);
  });

  it('student.update：改名唯一性、清空可选字段、更换宠物', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const ada = env.addStudent(cls, 'Ada', { chineseName: '小艾', studentNo: '1', petId: 'cat' });
    env.addStudent(cls, 'Bob');
    env.must({ type: 'student.update', studentId: ada, patch: { englishName: ' Ada  W ', chineseName: null, studentNo: '', petId: 'panda' } }, T1);
    expect(env.student(ada)).toMatchObject({ englishName: 'Ada W', petId: 'panda', updatedAt: T1 });
    expect('chineseName' in env.student(ada)).toBe(false);
    expect('studentNo' in env.student(ada)).toBe(false);
    expect(env.run({ type: 'student.update', studentId: ada, patch: { englishName: 'bob' } }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'student.update', studentId: ada, patch: { englishName: '11' } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.update', studentId: 'nope', patch: { petId: 'x' } }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('student.move：班内 0 起始索引重排；跨班追加到末尾并保留成长/宠物；原班排序补齐', () => {
    const env = new TestEnv();
    const a = env.addClass('A');
    const b = env.addClass('B');
    const s1 = env.addStudent(a, 'S1', { petId: 'cat' });
    const s2 = env.addStudent(a, 'S2', { petId: 'dog' });
    const s3 = env.addStudent(a, 'S3', { petId: 'fox' });
    const b1 = env.addStudent(b, 'B1', { petId: 'bear' });
    env.must({ type: 'score.custom', points: 4, reason: '前置', studentIds: [s3] });

    // 班内把 S3 移到最前
    env.must({ type: 'student.move', studentId: s3, sortOrder: 0 });
    expect(env.snapshot.students.filter((s) => s.classId === a).sort((x, y) => x.sortOrder - y.sortOrder).map((s) => s.englishName)).toEqual(['S3', 'S1', 'S2']);

    // 跨班移动 S1 到 B（默认追加末尾）
    env.must({ type: 'student.move', studentId: s1, classId: b });
    expect(env.student(s1)).toMatchObject({ classId: b, petId: 'cat', growth: 0 });
    const bOrder = env.snapshot.students.filter((s) => s.classId === b).sort((x, y) => x.sortOrder - y.sortOrder).map((s) => s.englishName);
    expect(bOrder).toEqual(['B1', 'S1']);
    expect(env.student(b1).sortOrder).toBe(1);
    expect(env.student(s1).sortOrder).toBe(2);
    // 原班补齐 1..n
    const aOrder = env.snapshot.students.filter((s) => s.classId === a).sort((x, y) => x.sortOrder - y.sortOrder);
    expect(aOrder.map((s) => [s.englishName, s.sortOrder])).toEqual([['S3', 1], ['S2', 2]]);

    // 跨班指定位置 0
    env.must({ type: 'student.move', studentId: s2, classId: b, sortOrder: 0 });
    const bOrder2 = env.snapshot.students.filter((s) => s.classId === b).sort((x, y) => x.sortOrder - y.sortOrder).map((s) => s.englishName);
    expect(bOrder2).toEqual(['S2', 'B1', 'S1']);
    expect(env.student(s3).growth).toBe(4); // 被移动学生的成长值保留

    expect(env.run({ type: 'student.move', studentId: s3, classId: 'nope' }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    env.must({ type: 'student.delete', studentId: s3 });
    expect(env.run({ type: 'student.move', studentId: s3, sortOrder: 0 }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('student.reorder：必须是本班在读学生的完整排列', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const b = env.addStudent(cls, 'B');
    const c = env.addStudent(cls, 'C');
    env.must({ type: 'student.reorder', classId: cls, orderedIds: [c, a, b] });
    expect(env.snapshot.students.sort((x, y) => x.sortOrder - y.sortOrder).map((s) => s.englishName)).toEqual(['C', 'A', 'B']);
    expect(env.run({ type: 'student.reorder', classId: cls, orderedIds: [a, b] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.reorder', classId: cls, orderedIds: [a, a, b] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.reorder', classId: cls, orderedIds: [a, b, 'x'] }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('student.delete / restore：无批次彻底删除；有批次软删可恢复；重名/归档班冲突拒绝恢复', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A');
    const b = env.addStudent(cls, 'B');
    const c = env.addStudent(cls, 'C');
    const praiseRuleId = env.classRuleId(cls, RULE_IDS.praise);
    env.must({ type: 'score.manual', ruleId: praiseRuleId, studentIds: [b] });

    // 无任何批次记录 → 彻底删除
    const hard = env.must<{ hardDeleted: boolean }>({ type: 'student.delete', studentId: a });
    expect(hard.hardDeleted).toBe(true);
    expect(env.snapshot.students.map((s) => s.englishName)).toEqual(['B', 'C']);

    // 有批次 → 软删，历史保留，排序补齐
    const soft = env.must<{ hardDeleted: boolean }>({ type: 'student.delete', studentId: b });
    expect(soft.hardDeleted).toBe(false);
    expect(env.student(b)).toMatchObject({ active: false });
    expect(env.snapshot.batches).toHaveLength(1);
    expect(env.student(c).sortOrder).toBe(1);
    // 软删后不能计分/导入
    expect(env.run({ type: 'score.manual', ruleId: praiseRuleId, studentIds: [b] }).result).toMatchObject({ ok: false, code: 'INVALID' });

    // 恢复：追加到末尾
    env.must({ type: 'student.restore', studentId: b });
    expect(env.student(b)).toMatchObject({ active: true, sortOrder: 2 });
    expect(env.run({ type: 'student.restore', studentId: b }).result).toMatchObject({ ok: false, code: 'INVALID' });

    // 恢复时重名冲突
    env.must({ type: 'student.delete', studentId: b });
    env.addStudent(cls, 'b');
    expect(env.run({ type: 'student.restore', studentId: b }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });

    // 班级被删除后不可恢复
    const env2 = new TestEnv();
    const cls2 = env2.addClass('班2');
    const x = env2.addStudent(cls2, 'X');
    env2.must({ type: 'student.delete', studentId: x }); // 无批次 → 彻底删除
    expect(env2.run({ type: 'student.restore', studentId: x }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    const y = env2.addStudent(cls2, 'Y');
    env2.must({ type: 'score.custom', points: 1, reason: 'x', studentIds: [y] });
    env2.must({ type: 'student.delete', studentId: y }); // 有批次 → 软删
    env2.must({ type: 'class.delete', classId: cls2 });
    expect(env2.run({ type: 'student.restore', studentId: y }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('student.assignPet：单个/批量更换；空名单/空宠物/已删除学生拒绝', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const a = env.addStudent(cls, 'A', { petId: 'cat' });
    const b = env.addStudent(cls, 'B', { petId: 'cat' });
    env.must({ type: 'student.assignPet', assignments: [{ studentId: a, petId: 'fox' }, { studentId: b, petId: 'panda' }] });
    expect(env.student(a).petId).toBe('fox');
    expect(env.student(b).petId).toBe('panda');
    expect(env.run({ type: 'student.assignPet', assignments: [] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.assignPet', assignments: [{ studentId: a, petId: '  ' }] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'student.assignPet', assignments: [{ studentId: 'x', petId: 'cat' }] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });
});

describe('规则命令', () => {
  it('rule.add：新增自定义规则；校验名称唯一、分值 1–100 整数、自动规则必须有 manual', () => {
    const env = new TestEnv();
    const added = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '积极发言', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 2 }, aliases: ['发言'] },
    });
    const rule = env.snapshot.rules.find((r) => r.id === added.ruleId)!;
    expect(rule).toMatchObject({
      name: '积极发言',
      category: '行为类指标',
      scope: 'all',
      manual: { enabled: true, direction: 'add', points: 2 },
      autoImport: false,
      sortOrder: 15,
      aliases: ['发言'],
    });
    expect('archived' in rule).toBe(false);
    // 自定义规则仍可选择不可手动（保留能力，不影响默认规则库）
    const noManual = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '仅自动导入', category: '行为类指标', manual: { enabled: false, direction: 'add', points: 1 }, autoImport: false },
    }).ruleId;
    expect(ruleById(env.snapshot.rules, noManual).manual).toEqual({ enabled: false, direction: 'add', points: 1 });
    expect(env.run({ type: 'rule.add', rule: { name: '积极发言', category: 'x', manual: null } }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'rule.add', rule: { name: '', category: 'x', manual: null } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.add', rule: { name: 'X1', category: 'x', manual: { enabled: true, direction: 'add', points: 0 } } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.add', rule: { name: 'X2', category: 'x', manual: { enabled: true, direction: 'add', points: 101 } } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.add', rule: { name: 'X3', category: 'x', manual: { enabled: true, direction: 'add', points: 1.5 } } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.add', rule: { name: 'X4', category: 'x', manual: null, autoImport: true } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.add', rule: { name: 'X5', category: 'x', manual: null, scope: 'cls_missing' } }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('rule.update：改分值/名称；默认规则 id 不变；停用字段已取消；非法修改整体拒绝', () => {
    const env = new TestEnv();
    env.must({ type: 'rule.update', ruleId: RULE_IDS.praise, patch: { name: '点名表扬', manual: { enabled: true, direction: 'add', points: 2 }, aliases: ['表扬'] } });
    expect(ruleById(env.snapshot.rules, RULE_IDS.praise)).toMatchObject({ name: '点名表扬', manual: { enabled: true, direction: 'add', points: 2 }, aliases: ['表扬'] });
    const before = env.snapshot;
    expect(env.run({ type: 'rule.update', ruleId: RULE_IDS.litter, patch: { archived: true } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.update', ruleId: RULE_IDS.late, patch: { manual: null } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.update', ruleId: RULE_IDS.late, patch: { name: '点名表扬' } }).result).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(env.run({ type: 'rule.update', ruleId: 'nope', patch: { name: 'x' } }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.snapshot).toBe(before);
  });

  it('rule.delete：物理删除通用规则并同步移除班级规则；历史批次快照保留', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const ada = env.addStudent(cls, 'Ada');
    const custom = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '临时规则', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 1 } },
    }).ruleId;
    const custom2 = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '已用规则', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 2 } },
    }).ruleId;
    const custom2ClassRule = env.must<{ ruleId: string }>({
      type: 'classRule.add',
      classId: cls,
      libraryRuleId: custom2,
    }).ruleId;
    env.must({ type: 'score.manual', ruleId: custom2ClassRule, studentIds: [ada] });

    const delUnused = env.must<{ archived: boolean }>({ type: 'rule.delete', ruleId: custom });
    expect(delUnused.archived).toBe(false);
    expect(env.snapshot.rules.some((r) => r.id === custom)).toBe(false);

    const delUsed = env.must<{ archived: boolean; removedClassRuleIds: string[] }>({ type: 'rule.delete', ruleId: custom2 });
    expect(delUsed.archived).toBe(false);
    expect(delUsed.removedClassRuleIds).toEqual([custom2ClassRule]);
    expect(env.snapshot.rules.some((r) => r.id === custom2)).toBe(false);
    expect(env.snapshot.rules.some((r) => r.id === custom2ClassRule)).toBe(false);
    // 历史批次仍在，ruleName 快照保留，可撤回
    expect(env.snapshot.batches).toHaveLength(1);
    expect(env.snapshot.batches[0]?.ruleRefs).toEqual([{ ruleId: custom2ClassRule, ruleName: '已用规则' }]);
    env.must({ type: 'batch.undo', batchId: env.snapshot.batches[0]!.id });
    expect(env.student(ada).growth).toBe(0);

    // 固定自动规则同样物理删除，并移除各班源自它的班级规则
    const oralFullClassRule = env.classRuleId(cls, RULE_IDS.oralFull);
    const delDefault = env.must<{ archived: boolean; removedClassRuleIds: string[] }>({ type: 'rule.delete', ruleId: RULE_IDS.oralFull });
    expect(delDefault.archived).toBe(false);
    expect(delDefault.removedClassRuleIds).toEqual([oralFullClassRule]);
    expect(env.snapshot.rules.some((r) => r.id === RULE_IDS.oralFull)).toBe(false);
    expect(env.snapshot.rules.some((r) => r.id === oralFullClassRule)).toBe(false);
    expect(env.run({ type: 'rule.delete', ruleId: 'nope' }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('rule.reorder：按给定顺序重排，未列出的规则排在后面', () => {
    const env = new TestEnv();
    const ids = env.snapshot.rules.map((r) => r.id);
    const moved = [RULE_IDS.praise, RULE_IDS.late];
    env.must({ type: 'rule.reorder', orderedIds: moved });
    const sorted = [...env.snapshot.rules].sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id);
    expect(sorted.slice(0, 2)).toEqual(moved);
    expect(sorted).toHaveLength(ids.length);
    expect(new Set(sorted)).toEqual(new Set(ids));
    expect(env.run({ type: 'rule.reorder', orderedIds: [RULE_IDS.late, RULE_IDS.late] }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'rule.reorder', orderedIds: ['nope'] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('rule.resetDefaults：恢复 14 条默认规则（无练习满分）；自定义规则移除并同步移除源自它的班级规则', () => {
    const env = new TestEnv();
    const cls = env.addClass('班');
    const ada = env.addStudent(cls, 'Ada');
    env.must({ type: 'rule.update', ruleId: RULE_IDS.praise, patch: { manual: { enabled: true, direction: 'add', points: 5 } } });
    env.must({ type: 'rule.delete', ruleId: RULE_IDS.oralFull });
    env.must({ type: 'rule.add', rule: { name: '未用自定义', category: 'x', manual: { enabled: true, direction: 'add', points: 1 } } });
    const used = env.must<{ ruleId: string }>({ type: 'rule.add', rule: { name: '已用自定义', category: 'x', manual: { enabled: true, direction: 'add', points: 1 } } }).ruleId;
    const usedClassRule = env.must<{ ruleId: string }>({ type: 'classRule.add', classId: cls, libraryRuleId: used }).ruleId;
    env.must({ type: 'score.manual', ruleId: usedClassRule, studentIds: [ada] });

    const reset = env.must<{ removedCustom: number; archivedCustom: number; removedClassRules: number; total: number }>({ type: 'rule.resetDefaults' });
    expect(reset).toEqual({ removedCustom: 2, archivedCustom: 0, removedClassRules: 1, total: 27 });
    const libraryRules = env.snapshot.rules.filter((r) => r.scope === 'all');
    expect(libraryRules).toHaveLength(14);
    expect(libraryRules.every((r) => r.manual?.enabled === true)).toBe(true);
    expect(libraryRules.some((r) => r.id === RULE_IDS.practiceFull)).toBe(false);
    expect(libraryRules).toEqual(createDefaultRules());
    expect(env.snapshot.rules.some((r) => r.id === used)).toBe(false);
    expect(env.snapshot.rules.some((r) => r.id === usedClassRule)).toBe(false);
    expect(ruleById(env.snapshot.rules, RULE_IDS.praise)).toMatchObject({ manual: { enabled: true, direction: 'add', points: 1 } });
    // 班级中原有的默认规则副本保留（班级内曾做的编辑/全局后续修改互不影响）
    expect(env.snapshot.rules.filter((r) => r.scope === cls)).toHaveLength(13);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });
});

describe('模板 / 图片标签 / 设置命令', () => {
  it('template.save / delete：新建、更新、列策略校验与去重', () => {
    const env = new TestEnv();
    const cls = env.addClass('睿学');
    const saved = env.must<{ templateId: string }>({
      type: 'template.save',
      template: {
        name: '睿学列策略',
        classId: cls,
        columns: [
          { normalized: '', name: 'Reading', policy: 'practice' },
          { normalized: '', name: ' 阅读  练习 ', policy: 'ignore' },
          { normalized: '', name: 'Reading', policy: 'practice' },
          { normalized: 'daily', name: '每日口语打卡', policy: 'oral_days' },
        ],
      },
    });
    const tpl = env.snapshot.templates.find((t) => t.id === saved.templateId)!;
    expect(tpl).toMatchObject({ name: '睿学列策略', classId: cls, createdAt: T0, updatedAt: T0, lastUsedAt: T0 });
    expect(tpl.columns).toEqual([
      { normalized: 'reading', name: 'Reading', policy: 'practice' },
      { normalized: '阅读练习', name: '阅读 练习', policy: 'ignore' },
      { normalized: 'daily', name: '每日口语打卡', policy: 'oral_days' },
    ]);

    env.must({ type: 'template.save', template: { id: saved.templateId, name: '睿学列策略 v2', classId: null, columns: [{ normalized: 'ip', name: 'IP', policy: 'practice' }] } }, T1);
    expect(env.snapshot.templates).toHaveLength(1);
    expect(env.snapshot.templates[0]).toMatchObject({ name: '睿学列策略 v2', classId: null, updatedAt: T1, lastUsedAt: T1 });

    expect(env.run({ type: 'template.save', template: { name: 'bad', classId: null, columns: [{ normalized: 'x', name: 'X', policy: 'nope' as never }] } }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'template.save', template: { name: 'bad', classId: 'nope', columns: [] } }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.run({ type: 'template.save', template: { name: ' ', classId: null, columns: [] } }).result).toMatchObject({ ok: false, code: 'INVALID' });

    env.must({ type: 'template.delete', templateId: saved.templateId });
    expect(env.snapshot.templates).toEqual([]);
    expect(env.run({ type: 'template.delete', templateId: saved.templateId }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('image.label：新增 / 更新（保留 firstSeenAt）/ 非法标签拒绝', () => {
    const env = new TestEnv();
    env.must({ type: 'image.label', hash: 'abc123', label: 'done', note: '第一处' });
    env.must({ type: 'image.label', hash: 'abc123', label: 'not_done', note: '改为未完成' }, T1);
    expect(env.snapshot.imageLibrary).toEqual([{ hash: 'abc123', label: 'not_done', firstSeenAt: T0, note: '改为未完成' }]);
    env.must({ type: 'image.label', hash: 'def456', label: 'ignore' });
    expect(env.snapshot.imageLibrary[1]).toEqual({ hash: 'def456', label: 'ignore', firstSeenAt: T1 });
    expect(env.run({ type: 'image.label', hash: '', label: 'done' }).result).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'image.label', hash: 'x', label: 'maybe' as never }).result).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('settings.update：成长曲线/大屏/导入计分/显示名/学期信息；非法输入整体拒绝', () => {
    const env = new TestEnv();
    const changed = env.must<{ changed: string[] }>({
      type: 'settings.update',
      patch: {
        displayNameMode: 'both',
        levelThresholds: [0, 2, 6, 12, 20, 28, 38, 50],
        board: { pollSeconds: 60 },
        importScoring: { dictationNotQualifiedBelow: 70, notDoneStacksPerItem: false },
        term: { name: '2026 秋（修订）', startedAt: '2026-09-02' },
      },
    });
    expect(changed.changed).toEqual(['displayNameMode', 'levelThresholds', 'board', 'importScoring', 'term']);
    expect(env.snapshot.settings).toMatchObject({
      displayNameMode: 'both',
      levelThresholds: [0, 2, 6, 12, 20, 28, 38, 50],
      board: { pollSeconds: 60, pinHash: null, pinSalt: null },
      importScoring: { dictationNotQualifiedBelow: 70, latenessOncePerLesson: true, notDoneStacksPerItem: false },
    });
    expect(env.snapshot.term).toMatchObject({ name: '2026 秋（修订）', startedAt: '2026-09-02' });

    const before = env.snapshot;
    const badPatches: unknown[] = [
      { levelThresholds: [0, 3, 8, 14, 21, 29, 37] },
      { levelThresholds: [1, 3, 8, 14, 21, 29, 37, 46] },
      { levelThresholds: [0, 3, 8, 14, 21, 29, 37, 37] },
      { levelThresholds: [0, 3, 8, 14, 21, 29, 37, 46.5] },
      { board: { pollSeconds: 10 } },
      { board: { pollSeconds: 301 } },
      { board: { pinHash: 'h', pinSalt: null } },
      { importScoring: { dictationNotQualifiedBelow: 101 } },
      { displayNameMode: 'korean' },
      { term: { startedAt: '2026/09/01' } },
      { term: { name: '  ' } },
      {},
    ];
    for (const patch of badPatches) {
      expect(env.run({ type: 'settings.update', patch: patch as never }).result, JSON.stringify(patch)).toMatchObject({ ok: false, code: 'INVALID' });
    }
    expect(env.snapshot).toBe(before);

    env.must({ type: 'settings.update', patch: { board: { pinHash: 'hash', pinSalt: 'salt' } } });
    expect(env.snapshot.settings.board).toMatchObject({ pinHash: 'hash', pinSalt: 'salt' });
    env.must({ type: 'settings.update', patch: { board: { pinHash: null, pinSalt: null } } });
    expect(env.snapshot.settings.board.pinHash).toBeNull();
    env.must({ type: 'settings.update', patch: { importScoring: { latenessOncePerLesson: false } } });
    expect(env.snapshot.settings.importScoring.latenessOncePerLesson).toBe(false);
  });

  it('applyCommand 失败时返回原快照引用；成功时更新 clientUpdatedAt 与 lastModifiedBy', () => {
    const env = new TestEnv();
    const original = env.snapshot;
    const failed = env.run({ type: 'class.rename', classId: 'missing', name: 'x' }, T2);
    expect(failed.result.ok).toBe(false);
    expect(failed.snapshot).toBe(original);

    const okRun = env.run({ type: 'class.add', name: '班' }, T2);
    expect(okRun.result.ok).toBe(true);
    expect(okRun.snapshot).not.toBe(original);
    expect(okRun.snapshot.clientUpdatedAt).toBe(T2);
    expect(okRun.snapshot.lastModifiedBy).toEqual({ deviceId: 'dev_test', deviceName: '测试设备' });
    expect(original.classes).toEqual([]); // 输入快照未被修改
  });
});
