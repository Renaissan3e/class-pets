/**
 * web 数据层 / store 写路径测试（Vitest + fake-indexeddb，清单 13.1）
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  RULE_IDS,
  applyCommand,
  classRulesOf,
  libraryRules,
  type BatchUndoData,
  type ClassData,
  type ClassRuleData,
  type CommandContext,
  type ImportPlan,
  type RuleDeleteData,
  type RuleResetData,
  type ScoreData,
  type Snapshot,
  type StudentBulkAddData,
  type SyncEngine,
  type SyncMeta,
  type SyncOutcome,
  type SyncState,
  type SyncStatus,
} from '@class-pets/core';
import {
  countBackups,
  createBackup,
  defaultDevicePrefs,
  defaultSyncMeta,
  kvGet,
  kvPut,
  listBackups,
  loadOrCreateLocalState,
  resetLocalDatabase,
} from '../src/db/database';
import { resetAppStore, useAppStore } from '../src/store/appStore';

async function boot(): Promise<void> {
  resetAppStore();
  await resetLocalDatabase();
  await useAppStore.getState().init();
}

function state() {
  return useAppStore.getState();
}

beforeEach(async () => {
  await boot();
});

describe('数据库初始化', () => {
  it('首次启动写入默认快照、syncMeta 与 devicePrefs；再次读取不覆盖', async () => {
    resetAppStore();
    await resetLocalDatabase();

    const first = await loadOrCreateLocalState({ now: '2026-12-30T09:00:00.000Z', localDate: '2026-12-30' });
    expect(first.created).toBe(true);
    expect(first.snapshot.term).toMatchObject({ name: '当前学期', startedAt: '2026-12-30' });
    expect(first.snapshot.rules).toHaveLength(15);
    expect(first.snapshot.settings.levelThresholds).toEqual([0, 3, 8, 14, 21, 29, 37, 46]);
    expect(first.snapshot.classes).toEqual([]);
    expect(first.snapshot.batches).toEqual([]);
    expect(first.syncMeta).toEqual(defaultSyncMeta());
    expect(first.devicePrefs).toEqual(defaultDevicePrefs());

    // 已存在数据时再次调用：不覆盖（created=false）
    const stored = await kvGet<Snapshot>('snapshot');
    await kvPut('snapshot', { ...stored!, term: { ...stored!.term, name: '已改名的学期' } });
    const second = await loadOrCreateLocalState({ localDate: '2027-01-01' });
    expect(second.created).toBe(false);
    expect(second.snapshot.term.name).toBe('已改名的学期');
  });

  it('store.init：ready / indexeddb / 默认快照 / 未配置同步状态', async () => {
    const s = state();
    expect(s.ready).toBe(true);
    expect(s.persistence).toBe('indexeddb');
    expect(s.snapshot).not.toBeNull();
    expect(s.snapshot?.rules).toHaveLength(15);
    expect(s.syncStatus).toMatchObject({ state: 'unconfigured', pendingConflict: false });
    expect(s.syncMeta.dirty).toBe(false);
    // 重复 init 不报错也不重置
    await s.init();
    expect(state().ready).toBe(true);
  });
});

describe('dispatch 写路径（事务内读最新 → applyCommand → 写回 → 标脏）', () => {
  it('class.add / student.add / score.custom：先落库再更新 store，syncMeta.dirty=true', async () => {
    const cls = await state().dispatch<ClassData>({ type: 'class.add', name: '好学' });
    expect(cls.ok).toBe(true);
    if (!cls.ok) return;
    const classId = cls.data.classId;

    const single = await state().dispatch<{ studentId: string }>({ type: 'student.add', classId, englishName: 'Ada', petId: 'llama' });
    expect(single.ok).toBe(true);
    const bulk = await state().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId,
      items: [{ englishName: 'Bob', petId: 'panda' }, { englishName: 'Cindy', petId: 'westie' }],
    });
    expect(bulk.ok).toBe(true);
    if (!bulk.ok) return;
    const [bob, cindy] = bulk.data.studentIds;

    const scored = await state().dispatch<ScoreData>({ type: 'score.custom', points: 5, reason: '积极发言', studentIds: [bob, cindy] });
    expect(scored.ok).toBe(true);
    if (!scored.ok) return;

    // 内存 store
    const mem = state().snapshot!;
    expect(mem.classes).toHaveLength(1);
    expect(mem.students.filter((s) => s.active)).toHaveLength(3);
    expect(mem.students.find((s) => s.englishName === 'Bob')?.growth).toBe(5);
    expect(mem.batches[0]).toMatchObject({ id: scored.data.batchId, title: '积极发言 · 2 人', status: 'active' });
    expect(state().syncMeta.dirty).toBe(true);
    expect(mem.lastModifiedBy).not.toBeNull();

    // IndexedDB 已落库（与内存一致）
    const stored = await kvGet<Snapshot>('snapshot');
    const storedMeta = await kvGet<SyncMeta>('syncMeta');
    expect(stored).toEqual(mem);
    expect(storedMeta?.dirty).toBe(true);
  });

  it('失败命令不改状态、不写库、不标脏；返回 { ok:false }', async () => {
    const before = state().snapshot;
    const result = await state().dispatch({ type: 'class.rename', classId: 'missing', name: 'X' });
    expect(result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(state().snapshot).toBe(before);
    expect(state().syncMeta.dirty).toBe(false);
    expect(state().lastError).toBeNull();
    // 校验类失败（如重复班名）
    await state().dispatch({ type: 'class.add', name: 'A班' });
    const dup = await state().dispatch({ type: 'class.add', name: 'a班' });
    expect(dup).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(state().snapshot?.classes).toHaveLength(1);
  });

  it('扣分截断 + Toast 撤销路径：dispatch(batch.undo) 恢复成长值并持久化', async () => {
    const cls = await state().dispatch<ClassData>({ type: 'class.add', name: '好学' });
    if (!cls.ok) throw new Error('class.add failed');
    const classId = cls.data.classId;
    const added = await state().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId,
      items: [{ englishName: 'Ada', petId: 'llama' }],
    });
    if (!added.ok) throw new Error('bulkAdd failed');
    const ada = added.data.studentIds[0]!;

    // score.manual 只接受班级规则 id；通用规则库 id 不能直接用于计分
    const libraryOnly = await state().dispatch({ type: 'score.manual', ruleId: RULE_IDS.praise, studentIds: [ada] });
    expect(libraryOnly.ok).toBe(false);

    const praiseCopy = classRulesOf(state().snapshot!, classId).find((rule) => rule.sourceRuleId === RULE_IDS.praise);
    if (!praiseCopy) throw new Error('class rule copy missing');
    const plus = await state().dispatch<ScoreData>({ type: 'score.manual', ruleId: praiseCopy.id, studentIds: [ada] });
    const plus2 = await state().dispatch<ScoreData>({ type: 'score.manual', ruleId: praiseCopy.id, studentIds: [ada] });
    const plus3 = await state().dispatch<ScoreData>({ type: 'score.manual', ruleId: praiseCopy.id, studentIds: [ada] });
    expect(plus.ok && plus2.ok && plus3.ok).toBe(true);
    expect(state().snapshot!.students[0]!.growth).toBe(3);

    // growth=3 扣 5 → appliedDelta=-3 → growth 0
    const deduct = await state().dispatch<ScoreData>({ type: 'score.custom', points: -5, reason: '重扣', studentIds: [ada] });
    expect(deduct.ok).toBe(true);
    if (!deduct.ok) return;
    expect(deduct.data).toMatchObject({ requestedDelta: -5, appliedDelta: -3, trimmedCount: 1 });
    expect(state().snapshot!.students[0]!.growth).toBe(0);
    // 其它标签页可能通过 DB 读到的也是 0
    expect((await kvGet<Snapshot>('snapshot'))!.students[0]!.growth).toBe(0);

    // 撤销（与 Toast 撤销相同的命令）
    const undo = await state().dispatch<BatchUndoData>({ type: 'batch.undo', batchId: deduct.data.batchId });
    expect(undo.ok).toBe(true);
    if (!undo.ok) return;
    expect(undo.data).toMatchObject({ restored: 3, restoredStudentIds: [ada] });
    expect(state().snapshot!.students[0]!.growth).toBe(3);
    expect(state().snapshot!.batches.find((b) => b.id === deduct.data.batchId)).toMatchObject({ status: 'undone' });
    expect((await kvGet<Snapshot>('snapshot'))!.students[0]!.growth).toBe(3);

    // 重复撤回被守卫拒绝，状态不变
    const again = await state().dispatch({ type: 'batch.undo', batchId: deduct.data.batchId });
    expect(again).toMatchObject({ ok: false, code: 'BATCH_UNDONE' });
    expect(state().snapshot!.students[0]!.growth).toBe(3);
  });

  it('import.apply 同内容重复导入（nochange）：不写库、不广播、不改内存快照引用、不标脏', async () => {
    const cls = await state().dispatch<ClassData>({ type: 'class.add', name: '睿学' });
    if (!cls.ok) throw new Error('class.add failed');
    const classId = cls.data.classId;
    const added = await state().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId,
      items: [{ englishName: 'Andy', petId: 'panda' }],
    });
    if (!added.ok) throw new Error('bulkAdd failed');
    const andy = added.data.studentIds[0]!;

    const plan = (hash: string, points: number): ImportPlan => ({
      classId,
      source: {
        fileName: 'E4睿学WX7_Lesson16.xlsx',
        sheetName: 'Sheet1',
        title: 'Leon老师秋季 E4睿学WX7 学情反馈表 / Lesson16',
        templateId: null,
        lessonNo: 16,
        lessonDate: '2026-12-26',
        parsedAt: '2026-12-26T10:00:00.000Z',
        sourceHash: hash,
        hiddenSkipped: ['Jessica', 'Seven'],
        hiddenIncluded: false,
        totalRows: 13,
        unmatchedIgnored: [],
      },
      rows: [
        {
          studentId: andy,
          rawName: 'Andy',
          effects: [
            { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points, columnName: 'Reading', rawText: '100' },
          ],
        },
      ],
    });

    const first = await state().dispatch<{ outcome: string; batchId: string }>({ type: 'import.apply', plan: plan('hash-1', 1) });
    expect(first).toMatchObject({ ok: true, data: { outcome: 'imported' } });
    expect(state().snapshot!.students[0]!.growth).toBe(1);

    // 模拟“已同步干净”状态，验证 nochange 不会把它重新标脏
    await state().setSyncMeta({ ...state().syncMeta, dirty: false });
    const refBefore = state().snapshot;

    const second = await state().dispatch<{ outcome: string; batchId: string }>({ type: 'import.apply', plan: plan('hash-1', 1) });
    expect(second).toMatchObject({ ok: true, nochange: true, data: { outcome: 'unchanged' } });
    expect(state().snapshot).toBe(refBefore);
    expect(state().syncMeta.dirty).toBe(false);
    expect(state().snapshot!.batches).toHaveLength(1);

    // 不同内容 → 更正批次，重新标脏
    const third = await state().dispatch<{ outcome: string; requestedDelta: number }>({ type: 'import.apply', plan: plan('hash-2', 2) });
    expect(third).toMatchObject({ ok: true, data: { outcome: 'corrected', requestedDelta: 1 } });
    expect(state().syncMeta.dirty).toBe(true);
    expect(state().snapshot!.batches).toHaveLength(2);
    expect(state().snapshot!.students[0]!.growth).toBe(2);
    expect((await kvGet<Snapshot>('snapshot'))!.batches).toHaveLength(2);
  });
});

describe('规则库（通用库 + 班级规则副本）store 写路径', () => {
  it('新建班级各复制 14 条可手动通用规则；班级内编辑/移除只影响本班，classRule.add 重新选用', async () => {
    const a = await state().dispatch<ClassData>({ type: 'class.add', name: 'A班' });
    const b = await state().dispatch<ClassData>({ type: 'class.add', name: 'B班' });
    if (!a.ok || !b.ok) throw new Error('class.add failed');
    const snapshot = state().snapshot!;
    expect(libraryRules(snapshot)).toHaveLength(15);
    const rulesA = classRulesOf(snapshot, a.data.classId);
    const rulesB = classRulesOf(snapshot, b.data.classId);
    expect(rulesA).toHaveLength(14);
    expect(rulesB).toHaveLength(14);

    const praiseA = rulesA.find((rule) => rule.sourceRuleId === RULE_IDS.praise)!;
    const praiseB = rulesB.find((rule) => rule.sourceRuleId === RULE_IDS.praise)!;
    expect(praiseA.id).not.toBe(praiseB.id);

    const updated = await state().dispatch<ClassRuleData>({
      type: 'classRule.update',
      ruleId: praiseA.id,
      patch: { name: 'A班表扬', manual: { enabled: true, direction: 'add', points: 2 }, aliases: ['表扬'] },
    });
    expect(updated.ok).toBe(true);
    const afterEdit = state().snapshot!;
    const editedA = classRulesOf(afterEdit, a.data.classId).find((rule) => rule.id === praiseA.id)!;
    expect(editedA).toMatchObject({ name: 'A班表扬', manual: { enabled: true, direction: 'add', points: 2 } });
    expect(classRulesOf(afterEdit, b.data.classId).find((rule) => rule.id === praiseB.id)).toMatchObject({
      name: '老师点名表扬',
      manual: { enabled: true, direction: 'add', points: 1 },
    });
    const libraryPraise = libraryRules(afterEdit).find((rule) => rule.id === RULE_IDS.praise)!;
    expect(libraryPraise).toMatchObject({ name: '老师点名表扬', manual: { enabled: true, direction: 'add', points: 1 } });

    const removed = await state().dispatch({ type: 'classRule.remove', ruleId: praiseA.id });
    expect(removed.ok).toBe(true);
    expect(classRulesOf(state().snapshot!, a.data.classId)).toHaveLength(13);
    expect(classRulesOf(state().snapshot!, b.data.classId)).toHaveLength(14);

    const added = await state().dispatch<ClassRuleData>({
      type: 'classRule.add',
      classId: a.data.classId,
      libraryRuleId: RULE_IDS.praise,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const reAdded = classRulesOf(state().snapshot!, a.data.classId).find((rule) => rule.id === added.data.ruleId)!;
    expect(reAdded).toMatchObject({ name: '老师点名表扬', sourceRuleId: RULE_IDS.praise });
    const duplicate = await state().dispatch({
      type: 'classRule.add',
      classId: a.data.classId,
      libraryRuleId: RULE_IDS.praise,
    });
    expect(duplicate).toMatchObject({ ok: false, code: 'DUPLICATE' });
  });

  it('删除通用规则联动移除各班副本且历史批次仍可撤回；恢复默认清除自定义规则及其班级副本', async () => {
    const a = await state().dispatch<ClassData>({ type: 'class.add', name: 'A班' });
    const b = await state().dispatch<ClassData>({ type: 'class.add', name: 'B班' });
    if (!a.ok || !b.ok) throw new Error('class.add failed');
    const added = await state().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId: a.data.classId,
      items: [{ englishName: 'Ada', petId: 'llama' }],
    });
    if (!added.ok) throw new Error('bulkAdd failed');
    const ada = added.data.studentIds[0]!;
    const praiseA = classRulesOf(state().snapshot!, a.data.classId).find((rule) => rule.sourceRuleId === RULE_IDS.praise)!;
    const scored = await state().dispatch<ScoreData>({ type: 'score.manual', ruleId: praiseA.id, studentIds: [ada] });
    expect(scored.ok).toBe(true);
    if (!scored.ok) return;

    const deleted = await state().dispatch<RuleDeleteData>({ type: 'rule.delete', ruleId: RULE_IDS.praise });
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.data.removedClassRuleIds).toHaveLength(2);
    expect(deleted.data.affectedClassIds.sort()).toEqual([a.data.classId, b.data.classId].sort());
    const afterDelete = state().snapshot!;
    expect(libraryRules(afterDelete).some((rule) => rule.id === RULE_IDS.praise)).toBe(false);
    expect(classRulesOf(afterDelete, a.data.classId).some((rule) => rule.sourceRuleId === RULE_IDS.praise)).toBe(false);
    expect(classRulesOf(afterDelete, b.data.classId).some((rule) => rule.sourceRuleId === RULE_IDS.praise)).toBe(false);
    // 历史批次保留当时规则名快照，仍可撤回恢复成长值
    expect(afterDelete.batches.find((batch) => batch.id === scored.data.batchId)?.ruleRefs[0]).toMatchObject({
      ruleId: praiseA.id,
      ruleName: '老师点名表扬',
    });
    const undo = await state().dispatch<BatchUndoData>({ type: 'batch.undo', batchId: scored.data.batchId });
    expect(undo.ok).toBe(true);
    expect(state().snapshot!.students.find((student) => student.id === ada)?.growth).toBe(0);

    // 自定义通用规则 + 班级选用 → resetDefaults 清除自定义规则及其班级副本
    const custom = await state().dispatch<{ ruleId: string }>({
      type: 'rule.add',
      rule: { name: '自定义加分', category: '行为类指标', scope: 'all', manual: { enabled: true, direction: 'add', points: 3 }, autoImport: false, aliases: [] },
    });
    expect(custom.ok).toBe(true);
    if (!custom.ok) return;
    const addedA = await state().dispatch({ type: 'classRule.add', classId: a.data.classId, libraryRuleId: custom.data.ruleId });
    expect(addedA.ok).toBe(true);
    const reset = await state().dispatch<RuleResetData>({ type: 'rule.resetDefaults' });
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.data).toMatchObject({ removedCustom: 1, archivedCustom: 0, removedClassRules: 1 });
    const afterReset = state().snapshot!;
    expect(libraryRules(afterReset)).toHaveLength(15);
    expect(libraryRules(afterReset).some((rule) => rule.name === '自定义加分')).toBe(false);
    expect(classRulesOf(afterReset, a.data.classId).some((rule) => rule.sourceRuleId === custom.data.ruleId)).toBe(false);
  });
});

describe('本机备份（保留最近 10 份）', () => {
  it('createBackup 自动裁剪到最近 10 份；列表最新在前；store.backupNow 刷新列表', async () => {
    const snapshot = state().snapshot!;
    for (let i = 0; i < 12; i += 1) {
      await createBackup(snapshot, { reason: 'auto', label: `backup-${i}`, createdAt: `2026-12-30T09:${String(i).padStart(2, '0')}:00.000Z` });
    }
    expect(await countBackups()).toBe(10);
    const list = await listBackups();
    expect(list).toHaveLength(10);
    expect(list[0]!.label).toBe('backup-11');
    expect(list[9]!.label).toBe('backup-2'); // 最旧的 backup-0 / backup-1 已被裁剪
    expect(list[0]!.snapshot).toEqual(snapshot);

    const record = await state().backupNow('manual', '手动备份');
    expect(record).not.toBeNull();
    expect(record?.id).toBeTypeOf('number');
    expect(state().backups).toHaveLength(10);
    expect(state().backups[0]!.label).toBe('手动备份');
    expect(await countBackups()).toBe(10);
    expect(state().backups.some((item) => item.label === 'backup-2')).toBe(false);

    // 备份内容是深拷贝：之后修改快照不影响已保存的备份
    await state().dispatch({ type: 'class.add', name: '新班级' });
    expect(state().backups[0]!.snapshot.classes).toHaveLength(0);
    expect(state().snapshot!.classes).toHaveLength(1);
  });
});

describe('多标签页 / 设备偏好 / 整体替换 / SyncEngine 注入', () => {
  it('reloadFromDb：读到其他标签页写入 DB 的最新快照', async () => {
    await state().dispatch({ type: 'class.add', name: '本标签页班级' });
    const latest = (await kvGet<Snapshot>('snapshot'))!;

    // 模拟另一个标签页：直接读 DB → applyCommand → 写回
    let seq = 0;
    const ctx: CommandContext = {
      now: '2026-12-30T10:00:00.000Z',
      device: { deviceId: 'dev_other_tab', deviceName: '另一标签页' },
      newId: (prefix) => `${prefix}_other_${++seq}`,
    };
    const applied = applyCommand(latest, { type: 'class.add', name: '另一标签页班级' }, ctx);
    expect(applied.result.ok).toBe(true);
    await kvPut('snapshot', applied.snapshot);
    await kvPut('syncMeta', { ...state().syncMeta, dirty: true });

    // 本标签页内存仍是旧数据（1 个班）
    expect(state().snapshot!.classes).toHaveLength(1);
    // 收到广播后的重载路径
    await state().reloadFromDb();
    expect(state().snapshot!.classes.map((c) => c.name)).toEqual(['本标签页班级', '另一标签页班级']);
    expect(state().syncMeta.dirty).toBe(true);
    expect(state().snapshot!.lastModifiedBy).toEqual({ deviceId: 'dev_other_tab', deviceName: '另一标签页' });
  });

  it('updatePrefs：写入 kv.devicePrefs，不标脏', async () => {
    const cls = await state().dispatch<ClassData>({ type: 'class.add', name: '班' });
    if (!cls.ok) throw new Error('class.add failed');
    await state().setSyncMeta({ ...state().syncMeta, dirty: false });
    await state().updatePrefs({ currentClassId: cls.data.classId, lastRoute: '/score', boardClassId: cls.data.classId });
    expect(state().devicePrefs).toMatchObject({ currentClassId: cls.data.classId, lastRoute: '/score', boardClassId: cls.data.classId });
    expect(await kvGet('devicePrefs')).toEqual(state().devicePrefs);
    expect(state().syncMeta.dirty).toBe(false);
    expect((await kvGet<SyncMeta>('syncMeta'))!.dirty).toBe(false);
  });

  it('installSnapshot：校验后整体替换并落库；非法快照抛错且不改状态', async () => {
    const remote = (await kvGet<Snapshot>('snapshot'))!;
    const next: Snapshot = {
      ...remote,
      revision: 5,
      term: { id: 'term_remote', name: '云端学期', startedAt: '2027-02-20' },
      classes: [{ id: 'cls_remote', name: '云端班级', sortOrder: 1, createdAt: '2027-02-20T00:00:00.000Z' }],
    };
    await state().setSyncMeta({ ...state().syncMeta, dirty: true });
    await state().installSnapshot(next, { dirty: false, cloudRevision: 5, etag: 'etag-5', lastSyncedHash: 'hash-5' });

    expect(state().snapshot).toEqual(next);
    expect(state().syncMeta).toMatchObject({ dirty: false, cloudRevision: 5, etag: 'etag-5', lastSyncedHash: 'hash-5' });
    expect(await kvGet<Snapshot>('snapshot')).toEqual(next);
    expect((await kvGet<SyncMeta>('syncMeta'))!.cloudRevision).toBe(5);

    const before = state().snapshot;
    await expect(state().installSnapshot({ ...next, schemaVersion: 2 as never })).rejects.toThrow(/快照校验失败/);
    expect(state().snapshot).toBe(before);
  });

  it('registerSyncEngine：同步状态徽标数据随引擎状态与订阅更新', async () => {
    const listeners = new Set<() => void>();
    let status: SyncStatus = { state: 'syncing', lastSyncedAt: null, pendingConflict: false };
    const fakeEngine: SyncEngine = {
      async init() {},
      async check() {
        return 'noop';
      },
      async pushLocal(): Promise<SyncOutcome> {
        status = { state: 'synced', lastSyncedAt: '2026-12-30T09:30:00.000Z', pendingConflict: false };
        for (const listener of listeners) listener();
        return 'pushed';
      },
      async resolveConflict() {
        return 'noop';
      },
      getStatus: () => status,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };

    state().registerSyncEngine(fakeEngine);
    expect(state().syncStatus).toEqual(status);
    await fakeEngine.pushLocal();
    expect(state().syncStatus).toMatchObject({ state: 'synced' as SyncState, lastSyncedAt: '2026-12-30T09:30:00.000Z' });
    expect(listeners.size).toBe(1);

    // 重置后恢复 noop 引擎并取消订阅
    resetAppStore();
    expect(listeners.size).toBe(0);
    expect(state().syncStatus.state).toBe('unconfigured');
  });
});
