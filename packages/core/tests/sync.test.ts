import { describe, expect, it } from 'vitest';
import {
  RULE_IDS,
  applyCommand,
  decideSync,
  hasUserData,
  summarizeDiff,
  summarizeSnapshot,
  type Command,
  type CommandContext,
  type Snapshot,
  type SyncMeta,
} from '../src/index';
import { T0, T1, T2, T3, TEST_DEVICE, TestEnv } from './helpers';

function meta(over: Partial<SyncMeta> = {}): SyncMeta {
  return {
    etag: null,
    cloudRevision: null,
    lastSyncedHash: null,
    lastSyncedAt: null,
    dirty: false,
    pendingConflict: null,
    lastError: null,
    ...over,
  };
}

function revision(snapshot: Snapshot, rev: number): Snapshot {
  return { ...structuredClone(snapshot), revision: rev };
}

function emptyLocal(): Snapshot {
  return new TestEnv().snapshot;
}

function localWithData(): Snapshot {
  const env = new TestEnv();
  const cls = env.addClass('好学');
  env.addStudent(cls, 'Ada', { petId: 'cat' });
  return env.snapshot;
}

describe('decideSync —— 清单 8.3 十二种情形', () => {
  const empty = emptyLocal();
  const data = localWithData();
  const cloudBase = revision(empty, 3);

  it('1 未配置同步/无令牌 → unconfigured（优先级最高）', () => {
    expect(decideSync({ configured: false, online: false, local: data, meta: meta({ dirty: true }), cloud: cloudBase, localHash: 'x' })).toBe('unconfigured');
    expect(decideSync({ configured: false, online: true, local: data, meta: meta(), cloud: null, localHash: 'x' })).toBe('unconfigured');
  });

  it('2 离线 → offline（保留脏标记；即使有冲突待处理）', () => {
    expect(decideSync({ configured: true, online: false, local: data, meta: meta({ dirty: true }), cloud: cloudBase, localHash: 'x' })).toBe('offline');
    const conflictMeta = meta({ pendingConflict: { cloud: cloudBase, etag: 'e1', detectedAt: T0 } });
    expect(decideSync({ configured: true, online: false, local: data, meta: conflictMeta, cloud: cloudBase, localHash: 'x' })).toBe('offline');
  });

  it('3 云端无文件，本地无用户数据 → noop', () => {
    expect(hasUserData(empty)).toBe(false);
    expect(decideSync({ configured: true, online: true, local: empty, meta: meta(), cloud: null, localHash: 'h' })).toBe('noop');
    expect(decideSync({ configured: true, online: true, local: empty, meta: meta({ dirty: true }), cloud: null, localHash: 'h' })).toBe('noop');
  });

  it('4 云端无文件，本地有用户数据 → push-create', () => {
    expect(hasUserData(data)).toBe(true);
    expect(decideSync({ configured: true, online: true, local: data, meta: meta(), cloud: null, localHash: 'h' })).toBe('push-create');
    expect(decideSync({ configured: true, online: true, local: data, meta: meta({ dirty: true }), cloud: null, localHash: 'h' })).toBe('push-create');
  });

  it('5 云端有文件，本地无用户数据且 cloudRevision===null（新设备）→ pull', () => {
    expect(decideSync({ configured: true, online: true, local: empty, meta: meta({ cloudRevision: null }), cloud: cloudBase, localHash: 'h' })).toBe('pull');
    // 即使本地 revision 恰好等于云端（都为 0/3）也按新设备拉取
    expect(decideSync({ configured: true, online: true, local: revision(empty, 3), meta: meta({ cloudRevision: null }), cloud: cloudBase, localHash: 'h' })).toBe('pull');
  });

  it('6 云端有文件，dirty=false 且同修订且本地哈希===lastSyncedHash → noop', () => {
    const local = revision(data, 3);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 3, lastSyncedHash: 'hash-3', dirty: false }), cloud: revision(data, 3), localHash: 'hash-3' })).toBe('noop');
  });

  it('7 云端有文件，dirty=false 且 cloud.revision > local.revision → pull（仅云端有改动）', () => {
    const local = revision(data, 2);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 2, lastSyncedHash: 'hash-2', dirty: false }), cloud: revision(data, 3), localHash: 'hash-2' })).toBe('pull');
  });

  it('8 云端有文件，dirty=true 且 local.revision===cloud.revision → push（仅本地有改动）', () => {
    const local = revision(data, 3);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 3, lastSyncedHash: 'hash-3', dirty: true }), cloud: revision(empty, 3), localHash: 'hash-local-edited' })).toBe('push');
  });

  it('9 云端有文件，dirty=true 且 cloud.revision > local.revision → conflict', () => {
    const local = revision(data, 2);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 2, lastSyncedHash: 'hash-2', dirty: true }), cloud: revision(data, 3), localHash: 'hash-local-edited' })).toBe('conflict');
    // 新设备在本地建了数据再配置同步（cloudRevision 仍为 null）且云端更新 → conflict
    expect(decideSync({ configured: true, online: true, local: revision(data, 0), meta: meta({ cloudRevision: null, dirty: true }), cloud: revision(empty, 1), localHash: 'h' })).toBe('conflict');
  });

  it('10 云端有文件，dirty=false 且 cloud.revision < local.revision → conflict（云端被回退）', () => {
    const local = revision(data, 5);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 5, lastSyncedHash: 'hash-5', dirty: false }), cloud: revision(data, 4), localHash: 'hash-5' })).toBe('conflict');
  });

  it('11 云端有文件，dirty=false 且同修订但本地哈希≠lastSyncedHash → conflict', () => {
    const local = revision(data, 3);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 3, lastSyncedHash: 'hash-old', dirty: false }), cloud: revision(empty, 3), localHash: 'hash-new' })).toBe('conflict');
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 3, lastSyncedHash: null, dirty: false }), cloud: revision(empty, 3), localHash: 'hash-new' })).toBe('conflict');
  });

  it('12 pendingConflict 未解决 → conflict（即使修订与哈希一致）', () => {
    const local = revision(data, 3);
    const pending = meta({ cloudRevision: 3, lastSyncedHash: 'hash-3', dirty: false, pendingConflict: { cloud: revision(empty, 3), etag: 'e', detectedAt: T0 } });
    expect(decideSync({ configured: true, online: true, local, meta: pending, cloud: revision(data, 3), localHash: 'hash-3' })).toBe('conflict');
  });

  it('补充：dirty=true 且 cloud.revision < local.revision → conflict（云端落后又有本地改动）', () => {
    const local = revision(data, 5);
    expect(decideSync({ configured: true, online: true, local, meta: meta({ cloudRevision: 5, dirty: true }), cloud: revision(data, 4), localHash: 'h' })).toBe('conflict');
  });
});

function runOn(snapshot: Snapshot, commands: Command[], tag: string): Snapshot {
  let current = snapshot;
  let seq = 0;
  for (const command of commands) {
    const ctx: CommandContext = {
      now: T1,
      device: { ...TEST_DEVICE },
      newId: (prefix) => `${prefix}_${tag}_${++seq}`,
    };
    const out = applyCommand(current, command, ctx);
    if (!out.result.ok) throw new Error(`runOn ${command.type} 失败：${out.result.message}`);
    current = out.snapshot;
  }
  return current;
}

describe('summarizeSnapshot / summarizeDiff（冲突摘要）', () => {
  it('summarizeSnapshot：按 createdAt 倒序取最近 N 个批次，统计人数与成长值', () => {
    const env = new TestEnv({ termName: '2026 秋' });
    const cls = env.addClass('好学');
    const ada = env.addStudent(cls, 'Ada');
    const alice = env.addStudent(cls, 'Alice');
    const removed = env.addStudent(cls, 'Removed');
    env.must({ type: 'score.custom', points: 5, reason: 'b1', studentIds: [ada] }, T0);
    env.must({ type: 'score.custom', points: 2, reason: 'b2', studentIds: [ada, alice] }, T1);
    const b3 = env.must<{ batchId: string }>({ type: 'score.custom', points: 1, reason: 'b3', studentIds: [alice] }, T2);
    env.must({ type: 'batch.undo', batchId: b3.batchId }, T3);
    env.must({ type: 'score.manual', ruleId: env.classRuleId(cls, RULE_IDS.praise), studentIds: [removed] }, T3);
    env.must({ type: 'student.delete', studentId: removed }, T3);

    const summary = summarizeSnapshot(env.snapshot, 3);
    expect(summary).toMatchObject({
      termName: '2026 秋',
      revision: 0,
      classCount: 1,
      studentCount: 3,
      activeStudentCount: 2,
      batchCount: 4,
      activeBatchCount: 3,
      totalGrowth: 10, // Ada 5+2 + Alice 2（+1 已撤回）+ Removed 1
    });
    expect(summary.clientUpdatedAt).toBe(T3);
    expect(summary.lastModifiedBy).toEqual(TEST_DEVICE);
    expect(summary.recentBatches).toHaveLength(3);
    expect(summary.recentBatches.map((batch) => batch.title)).toEqual(['老师点名表扬 · 1 人', 'b3 · 1 人', 'b2 · 2 人']);
    expect(summary.recentBatches.map((batch) => batch.status)).toEqual(['active', 'undone', 'active']);
    expect(summary.recentBatches[0]?.kind).toBe('manual');
  });

  it('summarizeDiff：成长值差异（按 |delta| 降序，限制条数）+ 仅本机/仅云端批次、学生、班级数量', () => {
    const env = new TestEnv();
    const cls = env.addClass('共享班');
    const ada = env.addStudent(cls, 'Ada');
    const bob = env.addStudent(cls, 'Bob');
    const shared = env.addStudent(cls, 'Shared');
    env.must({ type: 'score.custom', points: 3, reason: '共享批次', studentIds: [ada, bob, shared] }, T0);
    const base = structuredClone(env.snapshot);

    // 本机：Ada +7（→10）、Bob +2（→5）、新增 LocalOnly 得 2 分、新增一个班级
    let local = runOn(base, [{ type: 'student.add', classId: cls, englishName: 'LocalOnly', petId: 'cat' }], 'L1');
    const localOnlyId = local.students.find((s) => s.englishName === 'LocalOnly')!.id;
    local = runOn(
      local,
      [
        { type: 'score.custom', points: 7, reason: 'local-1', studentIds: [ada] },
        { type: 'score.custom', points: 2, reason: 'local-2', studentIds: [bob] },
        { type: 'score.custom', points: 2, reason: 'local-3', studentIds: [localOnlyId] },
        { type: 'class.add', name: '本机新班' },
      ],
      'L2',
    );

    // 云端：Bob +1（→4）、Shared +3（→6）、新增 CloudOnly 得 2 分
    let cloud = runOn(base, [{ type: 'student.add', classId: cls, englishName: 'CloudOnly', petId: 'fox' }], 'C1');
    const cloudOnlyId = cloud.students.find((s) => s.englishName === 'CloudOnly')!.id;
    cloud = runOn(
      cloud,
      [
        { type: 'score.custom', points: 1, reason: 'cloud-1', studentIds: [bob] },
        { type: 'score.custom', points: 3, reason: 'cloud-2', studentIds: [shared] },
        { type: 'score.custom', points: 2, reason: 'cloud-3', studentIds: [cloudOnlyId] },
      ],
      'C2',
    );

    const diff = summarizeDiff(local, cloud);
    expect(diff.growthDiffCount).toBe(5);
    expect(diff.growthDiffs.map((item) => [item.name, item.localGrowth, item.cloudGrowth, item.delta])).toEqual([
      ['Ada', 10, 3, 7],
      ['Shared', 3, 6, -3],
      ['CloudOnly', 0, 2, -2],
      ['LocalOnly', 2, 0, 2],
      ['Bob', 5, 4, 1],
    ]);
    expect(diff.localOnlyBatchCount).toBe(3);
    expect(diff.cloudOnlyBatchCount).toBe(3);
    expect(diff.localOnlyStudentCount).toBe(1);
    expect(diff.cloudOnlyStudentCount).toBe(1);
    expect(diff.localOnlyClassCount).toBe(1);
    expect(diff.cloudOnlyClassCount).toBe(0);

    // limit 限制条数，但 growthDiffCount 仍是总数
    const limited = summarizeDiff(local, cloud, 2);
    expect(limited.growthDiffs.map((item) => item.name)).toEqual(['Ada', 'Shared']);
    expect(limited.growthDiffCount).toBe(5);

    // 相同快照无差异
    const same = summarizeDiff(local, local);
    expect(same).toMatchObject({ growthDiffCount: 0, growthDiffs: [], localOnlyBatchCount: 0, cloudOnlyBatchCount: 0 });
  });
});
