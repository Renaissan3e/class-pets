/**
 * 全局同步徽标：已同步 / 同步中 / 未同步 N 项 / 离线 / 冲突待处理 / 未配置 / 仅内存模式。
 * 本地版（未接 Worker/WebDAV）默认显示「本地版 · 未配置云同步」；接入 SyncEngine 后自动反映其状态。
 */
import type { ReactElement } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  HardDrive,
  RefreshCw,
  Upload,
  WifiOff,
} from 'lucide-react';
import type { SyncState } from '@class-pets/core';
import { useAppStore } from '../store/appStore';
import { formatClock } from '../lib/format';

interface BadgeView {
  className: string;
  label: string;
  icon: ReactElement;
  title: string;
}

function describe(
  state: SyncState,
  dirty: boolean,
  persistence: 'loading' | 'indexeddb' | 'memory',
  lastSyncedAt: string | null,
  pendingConflict: boolean,
): BadgeView {
  if (persistence === 'memory') {
    return {
      className: 'is-offline',
      label: '仅内存模式',
      icon: <HardDrive size={15} aria-hidden="true" />,
      title: 'IndexedDB 不可用，本次修改不会持久保存',
    };
  }
  if (pendingConflict || state === 'conflict') {
    return {
      className: 'is-conflict',
      label: '数据冲突待处理',
      icon: <AlertTriangle size={15} aria-hidden="true" />,
      title: '本机与云端都有修改，请前往同步中心处理冲突（后续阶段接入）',
    };
  }
  switch (state) {
    case 'unconfigured':
      return {
        className: 'is-unconfigured',
        label: '本地版 · 未配置云同步',
        icon: <CloudOff size={15} aria-hidden="true" />,
        title: '数据只保存在本机浏览器；云同步（Worker + 坚果云 WebDAV）将在后续阶段接入',
      };
    case 'syncing':
      return {
        className: 'is-syncing',
        label: '同步中…',
        icon: <RefreshCw size={15} aria-hidden="true" />,
        title: '正在与云端同步',
      };
    case 'offline':
      return {
        className: 'is-offline',
        label: '离线 · 显示本机数据',
        icon: <WifiOff size={15} aria-hidden="true" />,
        title: lastSyncedAt ? `离线，显示本机数据（上次同步 ${formatClock(lastSyncedAt)}）` : '当前离线，显示本机数据',
      };
    case 'error':
      return {
        className: 'is-error',
        label: '同步出错',
        icon: <AlertTriangle size={15} aria-hidden="true" />,
        title: '最近一次同步失败，本地数据不受影响；稍后会自动重试',
      };
    case 'synced':
      return {
        className: 'is-synced',
        label: `已同步 ${formatClock(lastSyncedAt)}`,
        icon: <CheckCircle2 size={15} aria-hidden="true" />,
        title: `最近同步时间：${lastSyncedAt ?? '—'}`,
      };
    case 'dirty':
      return {
        className: 'is-dirty',
        label: '有未同步更改',
        icon: <Upload size={15} aria-hidden="true" />,
        title: '本机有尚未上传的更改',
      };
    case 'idle':
    default:
      if (dirty) {
        return {
          className: 'is-dirty',
          label: '有未同步更改',
          icon: <Upload size={15} aria-hidden="true" />,
          title: '本机有尚未上传的更改',
        };
      }
      return {
        className: 'is-unconfigured',
        label: '待同步',
        icon: <CloudOff size={15} aria-hidden="true" />,
        title: '等待同步',
      };
  }
}

export function SyncBadge() {
  const syncStatus = useAppStore((state) => state.syncStatus);
  const dirty = useAppStore((state) => state.syncMeta.dirty);
  const persistence = useAppStore((state) => state.persistence);

  const view = describe(syncStatus.state, dirty, persistence, syncStatus.lastSyncedAt, syncStatus.pendingConflict);

  return (
    <span className={`cp-sync-badge ${view.className}`} title={view.title} aria-label={`同步状态：${view.label}`}>
      {view.icon}
      <span>{view.label}</span>
    </span>
  );
}
