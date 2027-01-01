import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULE_ID_SET,
  RULE_IDS,
  RULE_MODEL_VERSION,
  availableLibraryRulesForClass,
  classRulesOf,
  createDefaultRules,
  createEmptySnapshot,
  libraryRules,
  migrateSnapshot,
  parseSnapshot,
  usableClassRulesOf,
  validateSnapshot,
} from '../src/index';
import type { Rule, TermArchive } from '../src/index';
import { T0, T1, T2, TestEnv } from './helpers';

describe('规则库模型：通用规则库 + 班级独立规则库', () => {
  it('新建班级默认复制通用库中所有 manual.enabled 的可手动规则（默认 15 条，含练习满分）', () => {
    const env = new TestEnv();
    const cls = env.addClass('一班');
    expect(env.snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    const library = libraryRules(env.snapshot);
    expect(library).toHaveLength(15);
    expect(library.every((rule) => rule.manual?.enabled === true)).toBe(true);
    const practiceFull = library.find((rule) => rule.id === RULE_IDS.practiceFull)!;
    expect(practiceFull).toMatchObject({ name: '练习满分', manual: { enabled: true, direction: 'add', points: 1 } });
    const expectedManual = library.filter((rule) => rule.manual?.enabled === true);
    expect(expectedManual).toHaveLength(15);
    const copies = classRulesOf(env.snapshot, cls);
    expect(copies).toHaveLength(15);
    expect(copies.map((rule) => rule.sourceRuleId).sort()).toEqual(expectedManual.map((rule) => rule.id).sort());
    expect(copies.some((rule) => rule.sourceRuleId === RULE_IDS.practiceFull)).toBe(true);
    // 副本内容拷贝当前通用规则：名称/分类/方向/分值/别名等，id 独立且 scope=classId
    for (const copy of copies) {
      const source = library.find((rule) => rule.id === copy.sourceRuleId)!;
      expect(copy.id).not.toBe(source.id);
      expect(copy.scope).toBe(cls);
      expect(copy.name).toBe(source.name);
      expect(copy.category).toBe(source.category);
      expect(copy.manual).toEqual(source.manual);
      expect(copy.aliases).toEqual(source.aliases);
      expect(copy.autoImport).toBe(source.autoImport);
    }
    expect(usableClassRulesOf(env.snapshot, cls)).toHaveLength(15);
    // 已加入的通用规则不再出现在“可选用”列表
    expect(availableLibraryRulesForClass(env.snapshot, cls)).toHaveLength(0);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('通用规则库编辑不自动改变已有班级副本；班级内编辑只影响该班，不影响其他班与通用库', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const r1 = env.classRuleId(c1, RULE_IDS.praise);
    const r2 = env.classRuleId(c2, RULE_IDS.praise);

    env.must({
      type: 'rule.update',
      ruleId: RULE_IDS.praise,
      patch: { name: '通用表扬', manual: { enabled: true, direction: 'add', points: 4 } },
    });
    // 通用库改动后，已有副本保持创建时内容
    expect(classRulesOf(env.snapshot, c1).find((rule) => rule.id === r1)).toMatchObject({
      name: '老师点名表扬',
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    expect(classRulesOf(env.snapshot, c2).find((rule) => rule.id === r2)?.name).toBe('老师点名表扬');

    // 仅在一班内编辑保存
    env.must({
      type: 'classRule.update',
      ruleId: r1,
      patch: { name: '一班表扬', manual: { enabled: true, direction: 'add', points: 3 }, category: '班级特色' },
    });
    expect(classRulesOf(env.snapshot, c1).find((rule) => rule.id === r1)).toMatchObject({
      name: '一班表扬',
      category: '班级特色',
      manual: { enabled: true, direction: 'add', points: 3 },
    });
    // 二班与通用库不受影响
    expect(classRulesOf(env.snapshot, c2).find((rule) => rule.id === r2)).toMatchObject({
      name: '老师点名表扬',
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    expect(libraryRules(env.snapshot).find((rule) => rule.id === RULE_IDS.praise)).toMatchObject({
      name: '通用表扬',
      manual: { enabled: true, direction: 'add', points: 4 },
    });

    // 通用库后来新增的规则不会被已有班级自动加入；新建班级才复制最新内容
    const added = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '积极发言', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 2 } },
    }).ruleId;
    expect(classRulesOf(env.snapshot, c1).some((rule) => rule.sourceRuleId === added)).toBe(false);
    expect(availableLibraryRulesForClass(env.snapshot, c1).map((rule) => rule.id)).toEqual([added]);
    const c3 = env.addClass('三班');
    const c3Rule = classRulesOf(env.snapshot, c3).find((rule) => rule.sourceRuleId === added);
    expect(c3Rule).toMatchObject({ name: '积极发言', manual: { enabled: true, direction: 'add', points: 2 } });
    // 三班同时拿到通用库当前内容的“通用表扬”（+4）
    expect(classRulesOf(env.snapshot, c3).find((rule) => rule.sourceRuleId === RULE_IDS.praise)).toMatchObject({
      name: '通用表扬',
      manual: { enabled: true, direction: 'add', points: 4 },
    });
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('classRule.add 选用 / classRule.remove 移除 / 重新加入用通用库当前内容；重复与非法输入拒绝', () => {
    const env = new TestEnv();
    const cls = env.addClass('一班');
    const added = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '积极发言', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 2 } },
    }).ruleId;
    const classRuleId = env.must<{ ruleId: string }>({
      type: 'classRule.add',
      classId: cls,
      libraryRuleId: added,
    }).ruleId;
    expect(classRulesOf(env.snapshot, cls).find((rule) => rule.id === classRuleId)).toMatchObject({
      name: '积极发言',
      sourceRuleId: added,
      manual: { enabled: true, direction: 'add', points: 2 },
    });

    // 同一通用规则重复加入 / 同名冲突拒绝
    expect(env.run({ type: 'classRule.add', classId: cls, libraryRuleId: added }).result).toMatchObject({
      ok: false,
      code: 'DUPLICATE',
    });
    // 练习满分已默认可手动并随建班复制；重复加入按 DUPLICATE 拒绝
    expect(env.run({ type: 'classRule.add', classId: cls, libraryRuleId: RULE_IDS.practiceFull }).result).toMatchObject({
      ok: false,
      code: 'DUPLICATE',
    });
    // 自定义 manual.enabled=false 的通用规则不能加入班级
    const nonManual = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '仅自动导入规则', category: '行为类指标', manual: { enabled: false, direction: 'add', points: 1 } },
    }).ruleId;
    expect(env.run({ type: 'classRule.add', classId: cls, libraryRuleId: nonManual }).result).toMatchObject({
      ok: false,
      code: 'INVALID',
    });
    expect(env.run({ type: 'classRule.add', classId: 'nope', libraryRuleId: added }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
    expect(env.run({ type: 'classRule.add', classId: cls, libraryRuleId: 'nope' }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
    // 同班重名（编辑另一个规则改成已有名称）拒绝；跨班允许同名
    const otherRule = env.classRuleId(cls, RULE_IDS.praise);
    expect(env.run({ type: 'classRule.update', ruleId: otherRule, patch: { name: '积极发言' } }).result).toMatchObject({
      ok: false,
      code: 'DUPLICATE',
    });
    expect(env.run({ type: 'classRule.update', ruleId: otherRule, patch: { category: '' } }).result).toMatchObject({
      ok: false,
      code: 'INVALID',
    });
    expect(
      env.run({
        type: 'classRule.update',
        ruleId: otherRule,
        patch: { manual: { enabled: true, direction: 'add', points: 0 } },
      }).result,
    ).toMatchObject({ ok: false, code: 'INVALID' });
    expect(env.run({ type: 'classRule.update', ruleId: 'nope', patch: { name: 'x' } }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });

    // 移除班级规则后，通用库仍在；可重新加入
    env.must({ type: 'classRule.remove', ruleId: classRuleId });
    expect(classRulesOf(env.snapshot, cls).some((rule) => rule.id === classRuleId)).toBe(false);
    expect(libraryRules(env.snapshot).some((rule) => rule.id === added)).toBe(true);

    // 修改通用库当前内容后重新加入，应使用通用库最新内容（而不是之前班级编辑过的内容）
    env.must({
      type: 'rule.update',
      ruleId: added,
      patch: { name: '积极发言新版', manual: { enabled: true, direction: 'add', points: 5 } },
    });
    const readded = env.must<{ ruleId: string }>({
      type: 'classRule.add',
      classId: cls,
      libraryRuleId: added,
    }).ruleId;
    expect(readded).not.toBe(classRuleId);
    expect(classRulesOf(env.snapshot, cls).find((rule) => rule.id === readded)).toMatchObject({
      name: '积极发言新版',
      manual: { enabled: true, direction: 'add', points: 5 },
      sourceRuleId: added,
    });
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('通用库删除：物理移除通用规则并同步移除各班引用副本；历史批次仍显示/可撤回', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const ada = env.addStudent(c1, 'Ada');
    const custom = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '奖励贴纸', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 2 } },
    }).ruleId;
    const c1Rule = env.must<{ ruleId: string }>({ type: 'classRule.add', classId: c1, libraryRuleId: custom }).ruleId;
    const c2Rule = env.must<{ ruleId: string }>({ type: 'classRule.add', classId: c2, libraryRuleId: custom }).ruleId;
    env.must({ type: 'score.manual', ruleId: c1Rule, studentIds: [ada] }, T1);
    const batchBefore = JSON.parse(JSON.stringify(env.snapshot.batches[0])) as unknown;

    const deleted = env.must<{ archived: boolean; removedClassRuleIds: string[]; affectedClassIds: string[] }>({
      type: 'rule.delete',
      ruleId: custom,
    });
    expect(deleted.archived).toBe(false);
    expect(deleted.removedClassRuleIds.sort()).toEqual([c1Rule, c2Rule].sort());
    expect(deleted.affectedClassIds.sort()).toEqual([c1, c2].sort());
    expect(env.snapshot.rules.some((rule) => rule.id === custom)).toBe(false);
    expect(env.snapshot.rules.some((rule) => rule.id === c1Rule || rule.id === c2Rule)).toBe(false);
    // 历史批次完整保留，仍可撤回
    expect(env.snapshot.batches[0]).toEqual(batchBefore);
    expect(env.student(ada).growth).toBe(2);
    env.must({ type: 'batch.undo', batchId: env.snapshot.batches[0]!.id }, T2);
    expect(env.student(ada).growth).toBe(0);
    // 重新从通用库恢复需重新加入（已删除无法选用）
    expect(env.run({ type: 'classRule.add', classId: c1, libraryRuleId: custom }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
    // 相同名称的新通用规则可重新创建并加入
    const recreated = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '奖励贴纸', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 3 } },
    }).ruleId;
    const c1Again = env.must<{ ruleId: string }>({ type: 'classRule.add', classId: c1, libraryRuleId: recreated }).ruleId;
    env.must({ type: 'score.manual', ruleId: c1Again, studentIds: [ada] }, T2);
    expect(env.student(ada).growth).toBe(3);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('班级规则排序与班级删除清理；classRule 相关命令纳入 isKnownCommandType', () => {
    const env = new TestEnv();
    const cls = env.addClass('一班');
    const ids = classRulesOf(env.snapshot, cls).map((rule) => rule.id);
    const reordered = [ids[2]!, ids[0]!];
    env.must({ type: 'classRule.reorder', classId: cls, orderedIds: reordered });
    const sorted = classRulesOf(env.snapshot, cls).map((rule) => rule.id);
    expect(sorted.slice(0, 2)).toEqual(reordered);
    expect(sorted).toHaveLength(ids.length);
    expect(new Set(sorted)).toEqual(new Set(ids));
    expect(env.run({ type: 'classRule.reorder', classId: cls, orderedIds: [ids[0], ids[0]!] }).result).toMatchObject({
      ok: false,
      code: 'INVALID',
    });
    expect(env.run({ type: 'classRule.reorder', classId: cls, orderedIds: [RULE_IDS.praise] }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
    expect(env.run({ type: 'classRule.reorder', classId: 'nope', orderedIds: [] }).result).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
    // 通用库重排不影响班级规则顺序
    const classOrderBefore = classRulesOf(env.snapshot, cls).map((rule) => [rule.id, rule.sortOrder]);
    env.must({ type: 'rule.reorder', orderedIds: [RULE_IDS.litter, RULE_IDS.praise] });
    expect(classRulesOf(env.snapshot, cls).map((rule) => [rule.id, rule.sortOrder])).toEqual(classOrderBefore);

    // 空班级物理删除时清理其班级规则
    env.must({ type: 'class.delete', classId: cls });
    expect(env.snapshot.rules.some((rule) => rule.scope === cls)).toBe(false);
    expect(libraryRules(env.snapshot)).toHaveLength(15);
  });

  it('score.manual 使用班级规则计分；班级规则后续修改/删除不影响历史批次显示与撤回', () => {
    const env = new TestEnv();
    const cls = env.addClass('一班');
    const ada = env.addStudent(cls, 'Ada');
    const praise = env.classRuleId(cls, RULE_IDS.praise);
    env.must({ type: 'classRule.update', ruleId: praise, patch: { name: '一班点赞', manual: { enabled: true, direction: 'add', points: 2 } } });
    const scored = env.must<{ batchId: string }>({ type: 'score.manual', ruleId: praise, studentIds: [ada] }, T1);
    const batch = env.snapshot.batches.find((item) => item.id === scored.batchId)!;
    expect(batch.ruleRefs).toEqual([{ ruleId: praise, ruleName: '一班点赞' }]);
    expect(batch.students[0]?.effects[0]).toMatchObject({ ruleId: praise, ruleName: '一班点赞', points: 2 });
    expect(env.student(ada).growth).toBe(2);

    env.must({ type: 'classRule.update', ruleId: praise, patch: { name: '改名后', manual: { enabled: true, direction: 'add', points: 5 } } });
    env.must({ type: 'classRule.remove', ruleId: praise });
    expect(env.run({ type: 'score.manual', ruleId: praise, studentIds: [ada] }).result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(env.snapshot.batches.find((item) => item.id === scored.batchId)).toEqual(batch);
    env.must({ type: 'batch.undo', batchId: scored.batchId }, T2);
    expect(env.student(ada).growth).toBe(0);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('rule.resetDefaults：恢复 15 条默认并移除自定义规则；同步移除源自自定义规则的班级规则，保留默认规则班级副本', () => {
    const env = new TestEnv();
    const cls = env.addClass('一班');
    const praiseClass = env.classRuleId(cls, RULE_IDS.praise);
    env.must({ type: 'classRule.update', ruleId: praiseClass, patch: { name: '班级专属表扬', manual: { enabled: true, direction: 'add', points: 9 } } });
    const custom = env.must<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '自定义加分', category: '行为类指标', manual: { enabled: true, direction: 'add', points: 1 } },
    }).ruleId;
    const customClass = env.must<{ ruleId: string }>({ type: 'classRule.add', classId: cls, libraryRuleId: custom }).ruleId;

    const reset = env.must<{ removedCustom: number; removedClassRules: number; total: number }>({ type: 'rule.resetDefaults' });
    expect(reset.removedCustom).toBe(1);
    expect(reset.removedClassRules).toBe(1);
    expect(libraryRules(env.snapshot)).toEqual(createDefaultRules());
    expect(env.snapshot.rules.some((rule) => rule.id === custom || rule.id === customClass)).toBe(false);
    // 班级内对默认规则的专属修改在 resetDefaults 后保留（班级独立）
    expect(classRulesOf(env.snapshot, cls).find((rule) => rule.id === praiseClass)).toMatchObject({
      name: '班级专属表扬',
      manual: { enabled: true, direction: 'add', points: 9 },
    });
    expect(reset.total).toBe(env.snapshot.rules.length);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });

  it('term.startNew 保留通用规则库与各班规则库，归档快照包含两者且可校验', () => {
    const env = new TestEnv({ termName: '2026 秋' });
    const cls = env.addClass('一班');
    const ada = env.addStudent(cls, 'Ada');
    const praiseClass = env.classRuleId(cls, RULE_IDS.praise);
    env.must({ type: 'classRule.update', ruleId: praiseClass, patch: { name: '保留我', manual: { enabled: true, direction: 'add', points: 4 } } });
    const rulesBefore = JSON.parse(JSON.stringify(env.snapshot.rules)) as Rule[];

    const data = env.must<{ archiveId: string }>({ type: 'term.startNew', name: '2027 春' }, T1);
    expect(env.snapshot.rules).toEqual(rulesBefore);
    expect(libraryRules(env.snapshot)).toHaveLength(15);
    expect(classRulesOf(env.snapshot, cls).find((rule) => rule.id === praiseClass)).toMatchObject({ name: '保留我' });
    const archive = env.snapshot.archives.find((item) => item.id === data.archiveId) as TermArchive;
    expect(archive.snapshot.rules).toEqual(rulesBefore);
    expect(archive.snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    // 新学期仍可用保留的班级规则计分
    env.must({ type: 'score.manual', ruleId: praiseClass, studentIds: [ada] }, T2);
    expect(env.student(ada).growth).toBe(4);
    expect(validateSnapshot(env.snapshot).ok).toBe(true);
  });
});

describe('旧快照兼容与迁移', () => {
  function makeLegacySnapshot(): { legacy: Record<string, unknown>; env: TestEnv; c1: string; c2: string; c3: string; ada: string } {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const c3 = env.addClass('三班');
    const ada = env.addStudent(c1, 'Ada');
    // 生成包含历史批次的合法快照（导入批次引用 oralFull）
    env.must({
      type: 'import.apply',
      plan: {
        classId: c1,
        source: {
          fileName: 'f.xlsx',
          sheetName: 'Sheet1',
          title: 't',
          templateId: null,
          lessonNo: 1,
          lessonDate: null,
          parsedAt: T0,
          sourceHash: 'legacy-hash',
          hiddenSkipped: [],
          hiddenIncluded: false,
          totalRows: 1,
          unmatchedIgnored: [],
        },
        rows: [
          {
            studentId: ada,
            rawName: 'Ada',
            effects: [
              { ruleId: RULE_IDS.oralFull, ruleName: '打卡全勤', points: 2, columnName: '口语', rawText: '8' },
              { ruleId: RULE_IDS.late, ruleName: '上课迟到', points: -1, columnName: '出勤', rawText: '迟到' },
            ],
          },
        ],
      },
    });
    // 归档三班，模拟旧快照中已归档班级
    env.must({ type: 'class.delete', classId: c3 });
    const legacy = JSON.parse(JSON.stringify(env.snapshot)) as Record<string, unknown>;
    delete legacy.ruleModelVersion;

    const oldRules: Record<string, unknown>[] = createDefaultRules().map((rule) => ({
      ...rule,
      // 旧默认库练习满分不可手动（v4 迁移应改为可手动 +1）
      ...(rule.id === RULE_IDS.practiceFull
        ? { manual: { enabled: false, direction: 'add', points: 1 } }
        : {}),
      archived: rule.id === RULE_IDS.oralFull,
    }));
    // 旧版班级专属规则（scope=classId）
    oldRules.push({
      id: 'rule.legacy_c1',
      name: '一班专属旧规则',
      aliases: [],
      category: '行为类指标',
      scope: c1,
      manual: { enabled: true, direction: 'add', points: 3 },
      autoImport: false,
      archived: false,
      sortOrder: 20,
    });
    // 旧版已归档的班级规则 / 已归档通用规则应被清理
    oldRules.push({
      id: 'rule.legacy_archived_c1',
      name: '已归档旧规则',
      aliases: [],
      category: '行为类指标',
      scope: c1,
      manual: { enabled: true, direction: 'add', points: 2 },
      autoImport: false,
      archived: true,
      sortOrder: 21,
    });
    legacy.rules = oldRules;
    return { legacy, env, c1, c2, c3, ada };
  }

  it('validateSnapshot / parseSnapshot 自动升级旧快照：清理 archived、保留通用库、按班初始化副本、历史批次不丢', () => {
    const { legacy, c1, c2, c3 } = makeLegacySnapshot();
    const result = validateSnapshot(legacy);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const snapshot = result.snapshot;
    expect(snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    expect(snapshot.rules.every((rule) => !('archived' in rule))).toBe(true);
    expect(snapshot.rules.some((rule) => rule.id === 'rule.legacy_archived_c1')).toBe(false);
    // 通用库：旧 scope=all 且未 archived 的 14 条（oralFull 被清理，保留可手动练习满分），不含班级专属规则
    const library = libraryRules(snapshot);
    expect(library).toHaveLength(14);
    expect(library.some((rule) => rule.id === RULE_IDS.oralFull)).toBe(false);
    expect(library.some((rule) => rule.id === 'rule.legacy_c1')).toBe(false);
    expect(library.find((rule) => rule.id === RULE_IDS.practiceFull)).toMatchObject({
      name: '练习满分',
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    // 在用班级一班：按原 ruleAppliesToClass 初始化（所有有效通用规则 + 原班级专属规则）
    const c1Rules = classRulesOf(snapshot, c1);
    expect(c1Rules).toHaveLength(15);
    expect(c1Rules.some((rule) => rule.id === 'rule.legacy_c1')).toBe(true);
    expect(c1Rules.filter((rule) => typeof rule.sourceRuleId === 'string')).toHaveLength(14);
    expect(c1Rules.some((rule) => rule.sourceRuleId === RULE_IDS.oralFull)).toBe(false);
    expect(c1Rules.find((rule) => rule.sourceRuleId === RULE_IDS.practiceFull)).toMatchObject({
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    // 二班只得到通用库规则副本
    const c2Rules = classRulesOf(snapshot, c2);
    expect(c2Rules).toHaveLength(14);
    expect(c2Rules.some((rule) => rule.id === 'rule.legacy_c1')).toBe(false);
    expect(c2Rules.find((rule) => rule.sourceRuleId === RULE_IDS.practiceFull)).toMatchObject({
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    // 已归档三班不初始化规则副本
    expect(classRulesOf(snapshot, c3)).toHaveLength(0);
    // 历史批次完整保留（含引用已清理 oralFull 的 ruleRefs/effects）
    expect(snapshot.batches).toHaveLength(1);
    expect(snapshot.batches[0]?.ruleRefs).toEqual([
      { ruleId: RULE_IDS.oralFull, ruleName: '打卡全勤' },
      { ruleId: RULE_IDS.late, ruleName: '上课迟到' },
    ]);
    expect(snapshot.rules.every((rule) => rule.id !== RULE_IDS.oralFull || rule.scope !== 'all')).toBe(true);

    const parsed = parseSnapshot(legacy);
    expect(parsed.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    expect(validateSnapshot(parsed).ok).toBe(true);
  });

  it('migrateSnapshot 返回 migrated=true 且迁移可重复执行（幂等）', () => {
    const { legacy } = makeLegacySnapshot();
    const first = migrateSnapshot(legacy);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.migrated).toBe(true);
    expect(first.fromVersion).toBe(1);
    expect(first.toVersion).toBe(1);
    expect(validateSnapshot(first.snapshot).ok).toBe(true);

    const second = migrateSnapshot(first.snapshot);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.migrated).toBe(false);
    expect(second.snapshot).toEqual(first.snapshot);
    // 新创建快照无需迁移
    const fresh = migrateSnapshot(createEmptySnapshot({ now: T0 }));
    expect(fresh.ok && fresh.migrated).toBe(false);
  });

  it('旧归档快照（含 archived/班级 scope 规则）在加载时升级且展示校验兼容', () => {
    const { legacy, c1 } = makeLegacySnapshot();
    const legacySnapshot = JSON.parse(JSON.stringify(legacy)) as Record<string, unknown>;
    const legacyArchive = {
      id: 'arc_old',
      name: '2025 秋',
      startedAt: '2025-09-01',
      endedAt: '2026-01-20',
      archivedAt: T0,
      summary: { classCount: 1, studentCount: 0, batchCount: 0, totalGrowth: 0, activeBatchCount: 0 },
      snapshot: {
        classes: [
          { id: c1, name: '一班', sortOrder: 1, createdAt: T0, archived: false },
        ],
        students: [],
        rules: [
          {
            id: RULE_IDS.praise,
            name: '老师点名表扬',
            aliases: [],
            category: '行为类指标',
            scope: 'all',
            manual: { enabled: true, direction: 'add', points: 1 },
            autoImport: false,
            archived: false,
            sortOrder: 1,
          },
          {
            id: 'rule.old_archived',
            name: '旧版停用规则',
            aliases: [],
            category: '行为类指标',
            scope: 'all',
            manual: { enabled: true, direction: 'add', points: 1 },
            autoImport: false,
            archived: true,
            sortOrder: 2,
          },
        ],
        templates: [],
        imageLibrary: [],
        batches: [],
        levelThresholds: [0, 3, 8, 14, 21, 29, 37, 46],
      },
    };
    legacySnapshot.archives = [legacyArchive];

    const migrated = migrateSnapshot(legacySnapshot);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migrated).toBe(true);
    const archive = migrated.snapshot.archives[0] as TermArchive;
    expect(archive.snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    expect(archive.snapshot.rules.some((rule) => rule.id === 'rule.old_archived')).toBe(false);
    expect(archive.snapshot.rules.some((rule) => rule.id === RULE_IDS.praise && rule.scope === 'all')).toBe(true);
    expect(archive.snapshot.rules.some((rule) => rule.scope === c1 && rule.sourceRuleId === RULE_IDS.praise)).toBe(true);
    expect(validateSnapshot(migrated.snapshot).ok).toBe(true);

    // 旧归档在新快照中也可直接通过校验（不报错）
    const direct = validateSnapshot(legacySnapshot);
    expect(direct.ok).toBe(true);
  });

  it('v2 快照迁移到 v4：练习满分通用规则与班级副本启用可手动，保留自定义方向/分值、其他规则与历史批次', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    const c2 = env.addClass('二班');
    const ada = env.addStudent(c1, 'Ada');
    env.must({
      type: 'import.apply',
      plan: {
        classId: c1,
        source: {
          fileName: 'f.xlsx',
          sheetName: 'Sheet1',
          title: 't',
          templateId: null,
          lessonNo: 1,
          lessonDate: null,
          parsedAt: T0,
          sourceHash: 'v2-practice-full-history',
          hiddenSkipped: [],
          hiddenIncluded: false,
          totalRows: 1,
          unmatchedIgnored: [],
        },
        rows: [
          {
            studentId: ada,
            rawName: 'Ada',
            effects: [
              { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1, columnName: 'IP', rawText: '100' },
            ],
          },
        ],
      },
    });
    const batchesBefore = JSON.parse(JSON.stringify(env.snapshot.batches)) as unknown;
    const otherRulesBefore = JSON.parse(JSON.stringify(
      env.snapshot.rules.filter(
        (rule) => rule.id !== RULE_IDS.practiceFull && rule.sourceRuleId !== RULE_IDS.practiceFull,
      ),
    )) as unknown;
    const legacyV2 = JSON.parse(JSON.stringify(env.snapshot)) as Record<string, unknown>;
    legacyV2.ruleModelVersion = 2;
    const rules = legacyV2.rules as Record<string, unknown>[];

    const generalPractice = rules.find(
      (rule) => rule.scope === 'all' && rule.id === RULE_IDS.practiceFull,
    )!;
    generalPractice.name = '满分奖励';
    generalPractice.category = '自定义分类';
    generalPractice.aliases = ['满分'];
    generalPractice.sortOrder = 5;
    generalPractice.manual = { enabled: false, direction: 'deduct', points: 3 };

    const c1Practice = rules.find(
      (rule) => rule.scope === c1 && rule.sourceRuleId === RULE_IDS.practiceFull,
    )!;
    c1Practice.manual = { enabled: false, direction: 'deduct', points: 3 };

    const c2Practice = rules.find(
      (rule) => rule.scope === c2 && rule.sourceRuleId === RULE_IDS.practiceFull,
    )!;
    delete c2Practice.manual;

    const migrated = migrateSnapshot(legacyV2);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migrated).toBe(true);
    const snapshot = migrated.snapshot;
    expect(snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    const migratedGeneral = snapshot.rules.find(
      (rule) => rule.scope === 'all' && rule.id === RULE_IDS.practiceFull,
    )!;
    expect(migratedGeneral).toMatchObject({
      name: '满分奖励',
      category: '自定义分类',
      aliases: ['满分'],
      sortOrder: 5,
      manual: { enabled: true, direction: 'add', points: 1 },
      autoImport: true,
    });
    const migratedC1 = snapshot.rules.find(
      (rule) => rule.scope === c1 && rule.sourceRuleId === RULE_IDS.practiceFull,
    )!;
    expect(migratedC1.manual).toEqual({ enabled: true, direction: 'deduct', points: 3 });
    const migratedC2 = snapshot.rules.find(
      (rule) => rule.scope === c2 && rule.sourceRuleId === RULE_IDS.practiceFull,
    )!;
    expect(migratedC2.manual).toEqual({ enabled: true, direction: 'add', points: 1 });
    // 其他规则、班级规则与历史批次保持原样
    expect(snapshot.rules.filter(
      (rule) => rule.id !== RULE_IDS.practiceFull && rule.sourceRuleId !== RULE_IDS.practiceFull,
    )).toEqual(otherRulesBefore);
    expect(snapshot.batches).toEqual(batchesBefore);
    expect(validateSnapshot(snapshot).ok).toBe(true);

    const second = migrateSnapshot(snapshot);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.migrated).toBe(false);
    expect(second.snapshot).toEqual(snapshot);
  });

  it('v3 快照迁移到 v4：补回通用库练习满分与在用班级缺失副本，保留已有副本/编辑与历史批次，幂等', () => {
    const env = new TestEnv();
    const cActive = env.addClass('一班');
    const cArchived = env.addClass('二班');
    const cHasCopy = env.addClass('三班');
    const ada = env.addStudent(cActive, 'Ada');
    env.addStudent(cArchived, 'Bob');
    const praiseActive = env.classRuleId(cActive, RULE_IDS.praise);
    env.must({
      type: 'classRule.update',
      ruleId: praiseActive,
      patch: { name: '一班专属表扬', manual: { enabled: true, direction: 'add', points: 7 } },
    });
    const hasCopyRule = env.classRuleId(cHasCopy, RULE_IDS.practiceFull);
    env.must({
      type: 'classRule.update',
      ruleId: hasCopyRule,
      patch: { name: '三班满分', manual: { enabled: true, direction: 'add', points: 2 } },
    });
    env.must({ type: 'class.delete', classId: cArchived }); // 有学生 → 班级归档
    env.must({
      type: 'import.apply',
      plan: {
        classId: cActive,
        source: {
          fileName: 'f.xlsx',
          sheetName: 'Sheet1',
          title: 't',
          templateId: null,
          lessonNo: 1,
          lessonDate: null,
          parsedAt: T0,
          sourceHash: 'v3-practice-full-history',
          hiddenSkipped: [],
          hiddenIncluded: false,
          totalRows: 1,
          unmatchedIgnored: [],
        },
        rows: [
          {
            studentId: ada,
            rawName: 'Ada',
            effects: [
              { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1, columnName: 'IP', rawText: '100' },
            ],
          },
        ],
      },
    });
    const batchesBefore = JSON.parse(JSON.stringify(env.snapshot.batches)) as unknown;
    const legacyV3 = JSON.parse(JSON.stringify(env.snapshot)) as Record<string, unknown>;
    legacyV3.ruleModelVersion = 3;
    const rules = legacyV3.rules as Record<string, unknown>[];
    for (let i = rules.length - 1; i >= 0; i -= 1) {
      const rule = rules[i]!;
      const isGeneralPractice = rule.scope === 'all' && rule.id === RULE_IDS.practiceFull;
      const isRemovedClassCopy =
        (rule.scope === cActive || rule.scope === cArchived) &&
        (rule.id === RULE_IDS.practiceFull || rule.sourceRuleId === RULE_IDS.practiceFull);
      if (isGeneralPractice || isRemovedClassCopy) rules.splice(i, 1);
    }

    const migrated = migrateSnapshot(legacyV3);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migrated).toBe(true);
    const snapshot = migrated.snapshot;
    expect(snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    // 补回通用库练习满分：默认定义 + 追加排序（原通用规则最大排序 15 → 16）
    const generalPractice = snapshot.rules.find(
      (rule) => rule.scope === 'all' && rule.id === RULE_IDS.practiceFull,
    )!;
    expect(generalPractice).toMatchObject({
      name: '练习满分',
      category: '学习类指标',
      aliases: [],
      autoImport: true,
      sortOrder: 16,
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    // 在用一班补建缺失副本（确定性 id、复制通用库当前内容、追加排序）
    const activeRules = classRulesOf(snapshot, cActive);
    const addedCopy = activeRules.find((rule) => rule.sourceRuleId === RULE_IDS.practiceFull)!;
    expect(addedCopy).toMatchObject({
      id: `cr_${cActive}_${RULE_IDS.practiceFull}`,
      scope: cActive,
      sourceRuleId: RULE_IDS.practiceFull,
      name: '练习满分',
      category: '学习类指标',
      aliases: [],
      autoImport: true,
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    expect(addedCopy.sortOrder).toBe(
      Math.max(...activeRules.filter((rule) => rule.id !== addedCopy.id).map((rule) => rule.sortOrder)) + 1,
    );
    // 已在 v3 存在的班级副本保留用户改动，不重复补建
    const hasCopyRules = classRulesOf(snapshot, cHasCopy).filter(
      (rule) => rule.sourceRuleId === RULE_IDS.practiceFull || rule.id === RULE_IDS.practiceFull,
    );
    expect(hasCopyRules).toHaveLength(1);
    expect(hasCopyRules[0]).toMatchObject({
      id: hasCopyRule,
      name: '三班满分',
      manual: { enabled: true, direction: 'add', points: 2 },
    });
    // 已归档班级不补建副本
    expect(snapshot.rules.some(
      (rule) =>
        rule.scope === cArchived &&
        (rule.id === RULE_IDS.practiceFull || rule.sourceRuleId === RULE_IDS.practiceFull),
    )).toBe(false);
    // 其他班级内编辑保留；历史批次不动
    expect(classRulesOf(snapshot, cActive).find((rule) => rule.id === praiseActive)).toMatchObject({
      name: '一班专属表扬',
      manual: { enabled: true, direction: 'add', points: 7 },
    });
    expect(snapshot.batches).toEqual(batchesBefore);
    expect(validateSnapshot(snapshot).ok).toBe(true);

    const second = migrateSnapshot(snapshot);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.migrated).toBe(false);
    expect(second.snapshot).toEqual(snapshot);
  });

  it('v3 快照迁移：通用库已有同名不同 id 规则时跳过补回练习满分且不崩溃', () => {
    const env = new TestEnv();
    const c1 = env.addClass('一班');
    env.addStudent(c1, 'Ada');
    const legacyV3 = JSON.parse(JSON.stringify(env.snapshot)) as Record<string, unknown>;
    legacyV3.ruleModelVersion = 3;
    const rules = legacyV3.rules as Record<string, unknown>[];
    for (let i = rules.length - 1; i >= 0; i -= 1) {
      const rule = rules[i]!;
      if (
        (rule.scope === 'all' && rule.id === RULE_IDS.practiceFull) ||
        (rule.scope === c1 && (rule.id === RULE_IDS.practiceFull || rule.sourceRuleId === RULE_IDS.practiceFull))
      ) {
        rules.splice(i, 1);
      }
    }
    const late = rules.find((rule) => rule.scope === 'all' && rule.id === RULE_IDS.late)!;
    late.name = '练习满分';

    const migrated = migrateSnapshot(legacyV3);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    const snapshot = migrated.snapshot;
    expect(snapshot.ruleModelVersion).toBe(RULE_MODEL_VERSION);
    expect(snapshot.rules.some(
      (rule) => rule.scope === 'all' && rule.id === RULE_IDS.practiceFull,
    )).toBe(false);
    expect(snapshot.rules.some(
      (rule) => rule.scope === c1 && (rule.id === RULE_IDS.practiceFull || rule.sourceRuleId === RULE_IDS.practiceFull),
    )).toBe(false);
    expect(snapshot.rules.find((rule) => rule.scope === 'all' && rule.id === RULE_IDS.late)?.name).toBe('练习满分');
    expect(validateSnapshot(snapshot).ok).toBe(true);
  });

  it('DEFAULT_RULE_ID_SET 常量与默认规则 id 保持一致（15 条，含 practiceFull）', () => {
    expect([...DEFAULT_RULE_ID_SET]).toEqual(Object.values(RULE_IDS));
    expect(DEFAULT_RULE_ID_SET.has(RULE_IDS.practiceFull)).toBe(true);
    expect(Object.values(RULE_IDS).length).toBe(15);
  });
});
