/**
 * 本地版（未接 Worker / WebDAV）的占位 SyncEngine：
 * 状态恒为 unconfigured，check / pushLocal / resolveConflict 均返回 'unconfigured'。
 * 后续由同步模块（apps/web/src/sync）提供真实实现并通过 store.registerSyncEngine 注册。
 */
import type { SyncEngine, SyncOutcome, SyncState, SyncStatus, SyncTrigger } from '@class-pets/core';

export interface SyncEngineStatusSource {
  lastSyncedAt: string | null;
  pendingConflict: boolean;
}

export function createNoopSyncEngine(getSource?: () => SyncEngineStatusSource): SyncEngine {
  let state: SyncState = 'unconfigured';
  const listeners = new Set<() => void>();

  const notify = (): void => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // 单个订阅者异常不影响其它订阅者
      }
    }
  };

  return {
    async init(): Promise<void> {
      state = 'unconfigured';
      notify();
    },
    async check(_trigger: SyncTrigger): Promise<SyncOutcome> {
      void _trigger;
      return 'unconfigured';
    },
    async pushLocal(): Promise<SyncOutcome> {
      return 'unconfigured';
    },
    async resolveConflict(choice: 'cloud' | 'local' | 'later'): Promise<SyncOutcome> {
      void choice;
      return 'unconfigured';
    },
    getStatus(): SyncStatus {
      const source = getSource?.();
      return {
        state,
        lastSyncedAt: source?.lastSyncedAt ?? null,
        pendingConflict: source?.pendingConflict ?? false,
      };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const noopSyncEngine: SyncEngine = createNoopSyncEngine();
