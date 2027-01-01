/**
 * 全局 Zustand store（清单 7.2 / 7.3）
 *
 * 写路径：
 *   UI → store.dispatch(command)
 *     → （Web Locks 互斥，可选）
 *     → Dexie 事务：读最新 snapshot/syncMeta → applyCommand（纯函数）→ 写回 kv.snapshot、syncMeta.dirty=true
 *     → 更新内存 Zustand → BroadcastChannel 广播 → 其他标签页 reloadFromDb()
 *     → 防抖 1.5s 调 SyncEngine.pushLocal()（本地版为 unconfigured noop）
 *
 * 先落库再更新内存/提示成功；写库失败或命令失败时保留原状态并返回 { ok:false }。
 * IndexedDB 不可用时降级为内存模式（persistence='memory'，刷新后丢失）。
 */
import { create } from 'zustand';
import {
  MAX_BACKUPS,
  applyCommand,
  createEmptySnapshot,
  migrateSnapshot,
  validateSnapshot,
  type BackupRecord,
  type Command,
  type CommandOutcome,
  type DevicePrefs,
  type Snapshot,
  type SyncEngine,
  type SyncMeta,
  type SyncStatus,
} from '@class-pets/core';
import {
  createBackup,
  db,
  defaultDevicePrefs,
  defaultSyncMeta,
  kvGet,
  kvPut,
  listBackups,
  loadOrCreateLocalState,
  persistSnapshot,
} from '../db/database';
import { createCommandContext, formatLocalDate } from '../lib/context';
import { createNoopSyncEngine, type SyncEngineStatusSource } from './noopSyncEngine';

export type PersistenceMode = 'loading' | 'indexeddb' | 'memory';

export interface AppState {
  /** 本地数据是否已载入 */
  ready: boolean;
  persistence: PersistenceMode;
  snapshot: Snapshot | null;
  syncMeta: SyncMeta;
  devicePrefs: DevicePrefs;
  syncStatus: SyncStatus;
  /** 最近的本机备份（最新在前，最多 10 份） */
  backups: BackupRecord[];
  /** 最近一次错误提示（IDB 不可用 / 校验失败 / 写入失败） */
  lastError: string | null;
  tabId: string;

  /** 启动：读本地快照（缺失则写默认快照）并初始化同步引擎 */
  init: () => Promise<void>;
  /** 执行命令：事务内读最新 → applyCommand → 写回 → 广播 */
  dispatch: <D = unknown>(command: Command) => Promise<CommandOutcome<D>>;
  /** 从 IndexedDB 重新载入（其他标签页广播后调用） */
  reloadFromDb: () => Promise<void>;
  /** 更新设备本地偏好（currentClassId / boardClassId / lastRoute），不标脏 */
  updatePrefs: (patch: Partial<DevicePrefs>) => Promise<void>;
  /** 立即本机备份（保留最近 10 份） */
  backupNow: (reason: string, label?: string) => Promise<BackupRecord | null>;
  /** 重新读取备份列表 */
  refreshBackups: () => Promise<void>;
  /** 整体替换快照（JSON 导入 / 同步引擎采用云端快照）：先校验，再落库并广播 */
  installSnapshot: (snapshot: Snapshot, syncMetaPatch?: Partial<SyncMeta>) => Promise<void>;
  /** 更新同步元数据（同步引擎写回 etag / cloudRevision / lastSyncedHash / dirty 等） */
  setSyncMeta: (meta: SyncMeta) => Promise<void>;
  /** 注册真实 SyncEngine（本地版无需调用） */
  registerSyncEngine: (engine: SyncEngine) => void;
  /** 清除最近错误提示 */
  clearError: () => void;
}

const CHANNEL_NAME = 'class-pets:store';
const SYNC_PUSH_DEBOUNCE_MS = 1500;

const initialSyncMeta: SyncMeta = defaultSyncMeta();
const initialPrefs: DevicePrefs = defaultDevicePrefs();
const initialStatus: SyncStatus = { state: 'unconfigured', lastSyncedAt: null, pendingConflict: false };

// ---- 模块级单例（非响应式） ----
const TAB_ID: string = `tab_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
let channel: BroadcastChannel | null = null;
let initializing: Promise<void> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeSync: (() => void) | null = null;

let syncEngine: SyncEngine = createNoopSyncEngine((): SyncEngineStatusSource => {
  const state = useAppStore.getState();
  return {
    lastSyncedAt: state.syncMeta.lastSyncedAt,
    pendingConflict: state.syncMeta.pendingConflict !== null,
  };
});

function broadcast(message: { type: 'snapshot-updated' | 'snapshot-replaced'; tabId: string }): void {
  if (channel === null) return;
  try {
    channel.postMessage(message);
  } catch {
    // 广播失败不影响本地写入
  }
}

function setupChannel(): void {
  if (channel !== null) return;
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; tabId?: string } | null;
      if (data === null || typeof data !== 'object' || data.tabId === TAB_ID) return;
      if (data.type === 'snapshot-updated' || data.type === 'snapshot-replaced') {
        void useAppStore.getState().reloadFromDb();
      }
    };
  } catch {
    channel = null;
  }
}

function closeChannel(): void {
  if (channel !== null) {
    try {
      channel.close();
    } catch {
      // ignore
    }
    channel = null;
  }
}

async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator === 'undefined') return;
    const storage = navigator.storage;
    if (!storage || typeof storage.persist !== 'function') return;
    const already = typeof storage.persisted === 'function' ? await storage.persisted() : false;
    if (!already) await storage.persist();
  } catch {
    // 申请持久化失败不影响使用
  }
}

function scheduleSyncAfterEdit(): void {
  if (pushTimer !== null) clearTimeout(pushTimer);
  const timer = setTimeout(() => {
    pushTimer = null;
    void syncEngine
      .pushLocal()
      .catch((): void => undefined)
      .finally(() => {
        useAppStore.setState({ syncStatus: syncEngine.getStatus() });
      });
  }, SYNC_PUSH_DEBOUNCE_MS) as ReturnType<typeof setTimeout> & { unref?: () => void };
  // Node（单元测试）下不阻止进程退出
  timer.unref?.();
  pushTimer = timer;
}

function refreshSyncStatus(): void {
  useAppStore.setState({ syncStatus: syncEngine.getStatus() });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function doInit(): Promise<void> {
  try {
    const local = await loadOrCreateLocalState({ localDate: formatLocalDate() });
    // 校验 / 版本检查：损坏或更高版本不覆盖原数据，只提示
    const checked = migrateSnapshot(local.snapshot);
    const snapshot = checked.ok ? checked.snapshot : local.snapshot;
    if (checked.ok && checked.migrated) {
      try {
        await kvPut('snapshot', checked.snapshot);
      } catch {
        // 迁移结果落库失败不阻止本次以迁移后的内存状态运行
      }
    }
    useAppStore.setState({
      ready: true,
      persistence: 'indexeddb',
      snapshot,
      syncMeta: local.syncMeta,
      devicePrefs: local.devicePrefs,
      lastError: checked.ok ? null : checked.message,
    });
    setupChannel();
    void useAppStore
      .getState()
      .refreshBackups()
      .catch((): void => undefined);
    void requestPersistentStorage();
  } catch (error) {
    // IndexedDB 不可用（隐私模式/被禁用等）→ 仅内存模式
    const now = new Date().toISOString();
    const snapshot = createEmptySnapshot({ now, termStartedAt: formatLocalDate() });
    useAppStore.setState({
      ready: true,
      persistence: 'memory',
      snapshot,
      syncMeta: defaultSyncMeta(),
      devicePrefs: defaultDevicePrefs(),
      lastError: `IndexedDB 不可用，已进入仅内存模式（刷新后数据会丢失）：${errorText(error)}`,
    });
  }

  try {
    await syncEngine.init();
  } catch {
    // 同步引擎初始化失败不影响本地使用
  }
  refreshSyncStatus();
}

export const useAppStore = create<AppState>()((set, get) => ({
  ready: false,
  persistence: 'loading',
  snapshot: null,
  syncMeta: initialSyncMeta,
  devicePrefs: initialPrefs,
  syncStatus: initialStatus,
  backups: [],
  lastError: null,
  tabId: TAB_ID,

  init: async () => {
    if (get().ready) return;
    if (initializing !== null) {
      await initializing;
      return;
    }
    initializing = doInit();
    try {
      await initializing;
    } finally {
      initializing = null;
    }
  },

  dispatch: async <D = unknown>(command: Command): Promise<CommandOutcome<D>> => {
    if (!get().ready || get().snapshot === null) {
      return { ok: false, code: 'INVALID', message: '应用尚未初始化完成，请稍后重试' };
    }

    const run = async (): Promise<{ outcome: CommandOutcome<D>; snapshot: Snapshot; syncMeta: SyncMeta }> => {
      if (get().persistence === 'memory') {
        const current = get().snapshot as Snapshot;
        const applied = applyCommand(current, command, createCommandContext());
        if (!applied.result.ok || applied.result.nochange === true) {
          return { outcome: applied.result as CommandOutcome<D>, snapshot: applied.result.ok ? applied.snapshot : current, syncMeta: get().syncMeta };
        }
        // 仅内存模式：不访问 IndexedDB，只更新内存状态
        const nextMeta: SyncMeta = { ...get().syncMeta, dirty: true };
        return { outcome: applied.result as CommandOutcome<D>, snapshot: applied.snapshot, syncMeta: nextMeta };
      }

      return db.transaction('rw', db.kv, async () => {
        const latestRaw = (await kvGet<Snapshot>('snapshot')) ?? (get().snapshot as Snapshot);
        const migrated = migrateSnapshot(latestRaw);
        const latest = migrated.ok ? migrated.snapshot : latestRaw;
        const meta = (await kvGet<SyncMeta>('syncMeta')) ?? get().syncMeta;
        const applied = applyCommand(latest, command, createCommandContext());

        if (!applied.result.ok) {
          return { outcome: applied.result as CommandOutcome<D>, snapshot: latest, syncMeta: meta };
        }
        if (applied.result.nochange === true) {
          // 例：导入内容未变化 → 不写快照、不标脏
          return { outcome: applied.result as CommandOutcome<D>, snapshot: latest, syncMeta: meta };
        }

        // 先落库
        await kvPut('snapshot', applied.snapshot);
        const nextMeta: SyncMeta = { ...meta, dirty: true };
        await kvPut('syncMeta', nextMeta);
        return { outcome: applied.result as CommandOutcome<D>, snapshot: applied.snapshot, syncMeta: nextMeta };
      });
    };

    try {
      const locks = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : undefined;
      const result =
        locks && typeof locks.request === 'function'
          ? await locks.request('class-pets:write', run)
          : await run();

      const ok = result.outcome.ok;
      const changed = ok && result.outcome.nochange !== true;

      if (changed) {
        // 落库成功后再更新内存 store 并广播
        set({ snapshot: result.snapshot, syncMeta: result.syncMeta, lastError: null });
        refreshSyncStatus();
        broadcast({ type: 'snapshot-updated', tabId: TAB_ID });
        scheduleSyncAfterEdit();
      } else if (ok) {
        // nochange：不标脏、不广播。若库中最新快照与内存一致则保留内存引用（避免无意义重渲染）；
        // 若其它标签页已写入更新的快照，则仅同步内存。
        set((prev) => ({
          snapshot:
            prev.snapshot !== null && JSON.stringify(prev.snapshot) === JSON.stringify(result.snapshot)
              ? prev.snapshot
              : result.snapshot,
          syncMeta: result.syncMeta,
        }));
        refreshSyncStatus();
      }
      return result.outcome;
    } catch (error) {
      const message = `写入本地数据库失败：${errorText(error)}`;
      set({ lastError: message });
      return { ok: false, code: 'INVALID', message };
    }
  },

  reloadFromDb: async () => {
    if (get().persistence === 'memory') return;
    try {
      const [rawSnapshot, meta, prefs] = await Promise.all([
        kvGet<Snapshot>('snapshot'),
        kvGet<SyncMeta>('syncMeta'),
        kvGet<DevicePrefs>('devicePrefs'),
      ]);
      let snapshot: Snapshot | undefined;
      if (rawSnapshot !== undefined) {
        const checked = migrateSnapshot(rawSnapshot);
        if (checked.ok) {
          snapshot = checked.snapshot;
          if (checked.migrated) {
            try {
              await kvPut('snapshot', checked.snapshot);
            } catch {
              // 忽略落库失败，内存使用迁移后快照
            }
          }
        } else {
          snapshot = rawSnapshot;
        }
      }
      set((state) => ({
        snapshot: snapshot ?? state.snapshot,
        syncMeta: meta ?? state.syncMeta,
        devicePrefs: prefs ?? state.devicePrefs,
      }));
      refreshSyncStatus();
    } catch (error) {
      set({ lastError: `重新载入本地数据失败：${errorText(error)}` });
    }
  },

  updatePrefs: async (patch: Partial<DevicePrefs>) => {
    const next: DevicePrefs = { ...get().devicePrefs, ...patch };
    try {
      if (get().persistence === 'indexeddb') await kvPut('devicePrefs', next);
    } catch (error) {
      set({ lastError: `保存设备偏好失败：${errorText(error)}` });
      return;
    }
    set({ devicePrefs: next });
  },

  backupNow: async (reason: string, label?: string) => {
    const snapshot = get().snapshot;
    if (snapshot === null) return null;
    try {
      if (get().persistence === 'memory') {
        const record: BackupRecord = {
          id: Date.now(),
          createdAt: new Date().toISOString(),
          reason,
          label: label ?? reason,
          snapshot: JSON.parse(JSON.stringify(snapshot)) as Snapshot,
        };
        const backups = [record, ...get().backups].slice(0, MAX_BACKUPS);
        set({ backups });
        return record;
      }
      const record = await createBackup(snapshot, { reason, ...(label !== undefined ? { label } : {}) });
      await get().refreshBackups();
      return record;
    } catch (error) {
      set({ lastError: `创建本机备份失败：${errorText(error)}` });
      return null;
    }
  },

  refreshBackups: async () => {
    if (get().persistence === 'memory') return;
    try {
      const backups = await listBackups();
      set({ backups });
    } catch (error) {
      set({ lastError: `读取本机备份失败：${errorText(error)}` });
    }
  },

  installSnapshot: async (snapshot: Snapshot, syncMetaPatch?: Partial<SyncMeta>) => {
    const checked = validateSnapshot(snapshot);
    if (!checked.ok) {
      throw new Error(`快照校验失败：${checked.errors.slice(0, 3).join('；')}`);
    }
    const nextMeta: SyncMeta = { ...get().syncMeta, ...(syncMetaPatch ?? {}) };
    const nextSnapshot = checked.snapshot;
    if (get().persistence === 'indexeddb') {
      await persistSnapshot(nextSnapshot, nextMeta);
    }
    set({ snapshot: nextSnapshot, syncMeta: nextMeta, lastError: null });
    refreshSyncStatus();
    broadcast({ type: 'snapshot-replaced', tabId: TAB_ID });
  },

  setSyncMeta: async (meta: SyncMeta) => {
    try {
      if (get().persistence === 'indexeddb') await kvPut('syncMeta', meta);
    } catch (error) {
      set({ lastError: `保存本机状态失败：${errorText(error)}` });
      return;
    }
    set({ syncMeta: meta });
    refreshSyncStatus();
  },

  registerSyncEngine: (engine: SyncEngine) => {
    if (unsubscribeSync !== null) {
      unsubscribeSync();
      unsubscribeSync = null;
    }
    syncEngine = engine;
    unsubscribeSync = engine.subscribe(() => {
      useAppStore.setState({ syncStatus: engine.getStatus() });
    });
    refreshSyncStatus();
  },

  clearError: () => set({ lastError: null }),
}));

/**
 * 重置 store 到未初始化状态（测试 / “清除本机数据”用）。
 * 不会清空 IndexedDB；需要时调用方另行 resetLocalDatabase()。
 */
export function resetAppStore(): void {
  if (pushTimer !== null) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  closeChannel();
  if (unsubscribeSync !== null) {
    unsubscribeSync();
    unsubscribeSync = null;
  }
  syncEngine = createNoopSyncEngine((): SyncEngineStatusSource => {
    const state = useAppStore.getState();
    return {
      lastSyncedAt: state.syncMeta.lastSyncedAt,
      pendingConflict: state.syncMeta.pendingConflict !== null,
    };
  });
  useAppStore.setState({
    ready: false,
    persistence: 'loading',
    snapshot: null,
    syncMeta: defaultSyncMeta(),
    devicePrefs: defaultDevicePrefs(),
    syncStatus: { state: 'unconfigured', lastSyncedAt: null, pendingConflict: false },
    backups: [],
    lastError: null,
  });
}

/** 仅测试使用：当前注入的 SyncEngine */
export function getRegisteredSyncEngineForTests(): SyncEngine {
  return syncEngine;
}
