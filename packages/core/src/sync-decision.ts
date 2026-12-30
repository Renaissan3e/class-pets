/**
 * 同步状态机纯函数（清单 8.3，12 种情形）与冲突摘要（summarizeSnapshot / summarizeDiff）。
 */
import type {
  BatchKind,
  BatchStatus,
  DeviceRef,
  ID,
  ISODateTime,
  Snapshot,
  SyncMeta,
} from './types';

export interface SyncDecisionInput {
  /** 同步已配置（Worker URL + 同步令牌均已填写） */
  configured: boolean;
  /** 浏览器在线 */
  online: boolean;
  local: Snapshot;
  meta: SyncMeta;
  /** 云端快照；云端无文件时为 null */
  cloud: Snapshot | null;
  /** 当前本地快照的稳定哈希（snapshotHash(local)） */
  localHash: string;
}

export type SyncAction = 'unconfigured' | 'offline' | 'noop' | 'push-create' | 'pull' | 'push' | 'conflict';

/** 「有用户数据」= 班级 / 学生 / 批次任意非空 */
export function hasUserData(snapshot: Snapshot): boolean {
  return snapshot.classes.length > 0 || snapshot.students.length > 0 || snapshot.batches.length > 0;
}

/**
 * 同步决策（按清单 8.3 顺序判定）：
 *  1 未配置 → unconfigured
 *  2 离线 → offline
 * 12 pendingConflict 未解决 → conflict
 *  3 云端无文件 + 本地无用户数据 → noop
 *  4 云端无文件 + 本地有用户数据 → push-create
 *  5 云端有文件 + 本地无用户数据 + meta.cloudRevision===null（新设备）→ pull
 *  6 云端有文件 + dirty=false + 同修订 + 本地哈希===lastSyncedHash → noop
 * 11 云端有文件 + dirty=false + 同修订 + 哈希不一致 → conflict
 *  8 云端有文件 + dirty=true + 同修订 → push
 *  9 云端有文件 + dirty=true + cloud.revision > local.revision → conflict
 *  7 云端有文件 + dirty=false + cloud.revision > local.revision → pull
 * 10 云端有文件 + dirty=false + cloud.revision < local.revision → conflict（云端被回退）
 * 其余（dirty=true 且 cloud.revision < local.revision，本地基于更新的修订号但云端落后）→ conflict
 */
export function decideSync(input: SyncDecisionInput): SyncAction {
  const { configured, online, local, meta, cloud, localHash } = input;

  if (!configured) return 'unconfigured';
  if (!online) return 'offline';
  if (meta.pendingConflict !== null) return 'conflict';

  if (cloud === null) {
    return hasUserData(local) ? 'push-create' : 'noop';
  }

  // 云端有文件
  if (meta.cloudRevision === null && !hasUserData(local)) return 'pull';

  const localRev = local.revision;
  const cloudRev = cloud.revision;
  const dirty = meta.dirty;

  if (!dirty && localRev === cloudRev) {
    return localHash === meta.lastSyncedHash ? 'noop' : 'conflict';
  }
  if (dirty && localRev === cloudRev) return 'push';
  if (dirty && cloudRev > localRev) return 'conflict';
  if (!dirty && cloudRev > localRev) return 'pull';
  // !dirty && cloudRev < localRev（云端被回退），以及 dirty && cloudRev < localRev
  return 'conflict';
}

// ---------------------------------------------------------------------------
// 冲突弹窗摘要（清单 8.4）
// ---------------------------------------------------------------------------

export interface BatchBrief {
  id: ID;
  title: string;
  kind: BatchKind;
  status: BatchStatus;
  createdAt: ISODateTime;
}

export interface SnapshotSummary {
  termName: string;
  revision: number;
  clientUpdatedAt: ISODateTime;
  lastModifiedBy: DeviceRef | null;
  classCount: number;
  studentCount: number;
  activeStudentCount: number;
  batchCount: number;
  activeBatchCount: number;
  totalGrowth: number;
  /** 最近 N 个批次（按 createdAt 倒序） */
  recentBatches: BatchBrief[];
}

/** 快照摘要（冲突弹窗「本机/云端」卡片） */
export function summarizeSnapshot(snapshot: Snapshot, recentLimit = 3): SnapshotSummary {
  const activeStudents = snapshot.students.filter((student) => student.active);
  const recentBatches = [...snapshot.batches]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .slice(0, Math.max(0, recentLimit))
    .map((batch) => ({
      id: batch.id,
      title: batch.title,
      kind: batch.kind,
      status: batch.status,
      createdAt: batch.createdAt,
    }));
  return {
    termName: snapshot.term.name,
    revision: snapshot.revision,
    clientUpdatedAt: snapshot.clientUpdatedAt,
    lastModifiedBy: snapshot.lastModifiedBy,
    classCount: snapshot.classes.length,
    studentCount: snapshot.students.length,
    activeStudentCount: activeStudents.length,
    batchCount: snapshot.batches.length,
    activeBatchCount: snapshot.batches.filter((batch) => batch.status === 'active').length,
    totalGrowth: snapshot.students.reduce((sum, student) => sum + student.growth, 0),
    recentBatches,
  };
}

export interface GrowthDiff {
  studentId: ID;
  name: string;
  localGrowth: number;
  cloudGrowth: number;
  /** local − cloud */
  delta: number;
}

export interface DiffSummary {
  /** 成长值不同的学生，最多 limit 个（按 |delta| 降序，其次姓名） */
  growthDiffs: GrowthDiff[];
  growthDiffCount: number;
  localOnlyBatchCount: number;
  cloudOnlyBatchCount: number;
  localOnlyStudentCount: number;
  cloudOnlyStudentCount: number;
  localOnlyClassCount: number;
  cloudOnlyClassCount: number;
}

/** 本机与云端快照差异摘要（只列成长值差异最多前 N 名 + 仅本机/仅云端批次数量） */
export function summarizeDiff(local: Snapshot, cloud: Snapshot, limit = 5): DiffSummary {
  const localStudents = new Map(local.students.map((student) => [student.id, student] as const));
  const cloudStudents = new Map(cloud.students.map((student) => [student.id, student] as const));

  const allDiffs: GrowthDiff[] = [];
  const allIds = new Set<ID>([...localStudents.keys(), ...cloudStudents.keys()]);
  for (const id of allIds) {
    const l = localStudents.get(id);
    const c = cloudStudents.get(id);
    const localGrowth = l?.growth ?? 0;
    const cloudGrowth = c?.growth ?? 0;
    if (l && c && localGrowth === cloudGrowth) continue;
    if (!l && !c) continue;
    const delta = localGrowth - cloudGrowth;
    if (delta === 0) continue;
    allDiffs.push({
      studentId: id,
      name: l?.englishName ?? c?.englishName ?? id,
      localGrowth,
      cloudGrowth,
      delta,
    });
  }
  allDiffs.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));

  const localBatchIds = new Set(local.batches.map((batch) => batch.id));
  const cloudBatchIds = new Set(cloud.batches.map((batch) => batch.id));
  const localClassIds = new Set(local.classes.map((item) => item.id));
  const cloudClassIds = new Set(cloud.classes.map((item) => item.id));

  const countOnlyInFirst = (first: Set<ID>, second: Set<ID>): number => {
    let count = 0;
    for (const id of first) if (!second.has(id)) count += 1;
    return count;
  };

  return {
    growthDiffs: allDiffs.slice(0, Math.max(0, limit)),
    growthDiffCount: allDiffs.length,
    localOnlyBatchCount: countOnlyInFirst(localBatchIds, cloudBatchIds),
    cloudOnlyBatchCount: countOnlyInFirst(cloudBatchIds, localBatchIds),
    localOnlyStudentCount: countOnlyInFirst(new Set(localStudents.keys()), new Set(cloudStudents.keys())),
    cloudOnlyStudentCount: countOnlyInFirst(new Set(cloudStudents.keys()), new Set(localStudents.keys())),
    localOnlyClassCount: countOnlyInFirst(localClassIds, cloudClassIds),
    cloudOnlyClassCount: countOnlyInFirst(cloudClassIds, localClassIds),
  };
}
