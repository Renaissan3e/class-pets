/**
 * Dexie / IndexedDB 数据层（清单 7.1）
 *
 * 表：
 *  - kv（主键 key）：'snapshot' → Snapshot；'syncMeta' → SyncMeta；'devicePrefs' → DevicePrefs
 *  - backups（自增 id）：{ id, createdAt, reason, label, snapshot }，自动保留最近 MAX_BACKUPS(10) 份
 *
 * 这里只放“读写原语”；事务性的“读最新 → applyCommand → 写回”在 store/appStore.ts 的 dispatch 中完成。
 */
import Dexie, { type Table } from 'dexie';
import {
  MAX_BACKUPS,
  createEmptySnapshot,
  type BackupRecord,
  type DevicePrefs,
  type ID,
  type ISODateTime,
  type Snapshot,
  type SyncMeta,
} from '@class-pets/core';

export type { BackupRecord } from '@class-pets/core';

export type KvKey = 'snapshot' | 'syncMeta' | 'devicePrefs';

export interface KvRow<T = unknown> {
  key: KvKey;
  value: T;
}

export const DB_NAME = 'class-pets';
export const BACKUP_STORE = 'backups';

export class ClassPetsDatabase extends Dexie {
  kv!: Table<KvRow, KvKey>;
  backups!: Table<BackupRecord, number>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      kv: 'key',
      backups: '++id, createdAt, reason',
    });
  }
}

/** 应用运行期单例数据库（测试使用 fake-indexeddb 时同样走此实例） */
export const db = new ClassPetsDatabase();

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// ---------------------------------------------------------------------------
// 默认值
// ---------------------------------------------------------------------------

export function defaultSyncMeta(): SyncMeta {
  return {
    etag: null,
    cloudRevision: null,
    lastSyncedHash: null,
    lastSyncedAt: null,
    dirty: false,
    pendingConflict: null,
    lastError: null,
  };
}

export function defaultDevicePrefs(): DevicePrefs {
  return { currentClassId: null, boardClassId: null, lastRoute: '/' };
}

// ---------------------------------------------------------------------------
// kv 原语
// ---------------------------------------------------------------------------

export async function kvGet<T>(key: KvKey): Promise<T | undefined> {
  const row = await db.kv.get(key);
  return row === undefined ? undefined : (row.value as T);
}

export async function kvPut<T>(key: KvKey, value: T): Promise<void> {
  await db.kv.put({ key, value });
}

// ---------------------------------------------------------------------------
// 启动初始化：不存在则写入默认快照 / syncMeta / devicePrefs
// ---------------------------------------------------------------------------

export interface LoadLocalStateOptions {
  now?: ISODateTime;
  /** 本地日期 YYYY-MM-DD（学期开始日期默认值，按浏览器本地时区） */
  localDate?: string;
  newId?: (prefix: string) => ID;
}

export interface LocalState {
  snapshot: Snapshot;
  syncMeta: SyncMeta;
  devicePrefs: DevicePrefs;
  /** true = 本次新生成了默认快照 */
  created: boolean;
}

/** 在单个事务中读取本地状态；缺失的键以默认值补齐 */
export async function loadOrCreateLocalState(options: LoadLocalStateOptions = {}): Promise<LocalState> {
  return db.transaction('rw', db.kv, async () => {
    const now = options.now ?? new Date().toISOString();
    let created = false;

    let snapshot = await kvGet<Snapshot>('snapshot');
    if (snapshot === undefined) {
      snapshot = createEmptySnapshot({
        now,
        ...(options.localDate !== undefined ? { termStartedAt: options.localDate } : {}),
        ...(options.newId !== undefined ? { newId: options.newId } : {}),
      });
      await kvPut('snapshot', snapshot);
      created = true;
    }

    let syncMeta = await kvGet<SyncMeta>('syncMeta');
    if (syncMeta === undefined) {
      syncMeta = defaultSyncMeta();
      await kvPut('syncMeta', syncMeta);
    }

    let devicePrefs = await kvGet<DevicePrefs>('devicePrefs');
    if (devicePrefs === undefined) {
      devicePrefs = defaultDevicePrefs();
      await kvPut('devicePrefs', devicePrefs);
    }

    return { snapshot, syncMeta, devicePrefs, created };
  });
}

// ---------------------------------------------------------------------------
// 本机备份（保留最近 MAX_BACKUPS 份）
// ---------------------------------------------------------------------------

export interface CreateBackupInput {
  reason: string;
  label?: string;
  createdAt?: ISODateTime;
}

/** 删除超出 keep 份的最旧备份（按自增 id 升序 = 写入顺序） */
async function pruneBackups(keep: number): Promise<number> {
  const total = await db.backups.count();
  if (total <= keep) return 0;
  const excess = total - keep;
  const oldest = await db.backups.orderBy('id').limit(excess).toArray();
  const ids = oldest.map((row) => row.id).filter((id): id is number => id !== undefined);
  if (ids.length > 0) await db.backups.bulkDelete(ids);
  return ids.length;
}

/** 新增一份备份并自动裁剪到最近 MAX_BACKUPS 份（快照深拷贝） */
export async function createBackup(snapshot: Snapshot, input: CreateBackupInput): Promise<BackupRecord> {
  return db.transaction('rw', db.backups, async () => {
    const record: BackupRecord = {
      createdAt: input.createdAt ?? new Date().toISOString(),
      reason: input.reason,
      label: input.label ?? input.reason,
      snapshot: deepClone(snapshot),
    };
    const id = await db.backups.add(record);
    await pruneBackups(MAX_BACKUPS);
    return { ...record, id };
  });
}

/** 备份列表：最新在前 */
export async function listBackups(): Promise<BackupRecord[]> {
  const rows = await db.backups.orderBy('id').reverse().toArray();
  return rows;
}

export async function getBackup(id: number): Promise<BackupRecord | undefined> {
  return db.backups.get(id);
}

export async function deleteBackup(id: number): Promise<void> {
  await db.backups.delete(id);
}

export async function countBackups(): Promise<number> {
  return db.backups.count();
}

// ---------------------------------------------------------------------------
// 整体替换（JSON 导入 / 同步引擎采用云端快照时使用）
// ---------------------------------------------------------------------------

export async function persistSnapshot(
  snapshot: Snapshot,
  syncMeta?: SyncMeta,
  devicePrefs?: DevicePrefs,
): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    await kvPut('snapshot', snapshot);
    if (syncMeta !== undefined) await kvPut('syncMeta', syncMeta);
    if (devicePrefs !== undefined) await kvPut('devicePrefs', devicePrefs);
  });
}

/** 仅测试/“清除本机数据”使用：清空 kv 与 backups 两张表 */
export async function resetLocalDatabase(): Promise<void> {
  await db.transaction('rw', db.kv, db.backups, async () => {
    await db.kv.clear();
    await db.backups.clear();
  });
}
