/**
 * 设置 → 云同步（本地版占位，只读）：
 *  - 展示 store 的 syncStatus / syncMeta / persistence（未配置云同步、本地模式）；
 *  - 说明后续接入 Cloudflare Worker + 坚果云 WebDAV 后在此配置 Worker URL、同步令牌、设备名、测试连接 / 立即同步；
 *  - 不实现浏览器直连 WebDAV，不写 localStorage 凭据（禁用样式占位输入不绑定任何状态）。
 */
import { CloudOff, HardDrive, Info, Lock, RefreshCw, Server } from 'lucide-react';
import type { SyncState } from '@class-pets/core';
import { useAppStore } from '../../store/appStore';
import { formatDateTime } from '../../lib/format';

const SYNC_STATE_LABELS: Record<SyncState, string> = {
  unconfigured: '未配置云同步 · 本地模式',
  idle: '待同步',
  syncing: '同步中…',
  synced: '已同步',
  dirty: '有未同步更改',
  offline: '离线 · 显示本机数据',
  conflict: '数据冲突待处理',
  error: '同步出错',
};

export function SyncSection() {
  const syncStatus = useAppStore((state) => state.syncStatus);
  const syncMeta = useAppStore((state) => state.syncMeta);
  const persistence = useAppStore((state) => state.persistence);
  const snapshot = useAppStore((state) => state.snapshot);

  const stateLabel = SYNC_STATE_LABELS[syncStatus.state] ?? syncStatus.state;
  const persistenceLabel =
    persistence === 'indexeddb' ? 'IndexedDB 持久化' : persistence === 'memory' ? '仅内存模式（刷新后丢失）' : '载入中…';

  return (
    <div className="cp-set-stack">
      <section className="cp-card" aria-label="当前同步状态">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <CloudOff size={18} aria-hidden="true" />
              云同步状态（只读）
            </h3>
            <p className="cp-set-hint">本地版不联网、不上传学生数据；以下状态来自本机 store，接入同步引擎后会自动反映。</p>
          </div>
          <span className="cp-badge cp-badge-neutral">
            <Lock size={13} aria-hidden="true" />
            本地模式
          </span>
        </div>

        <dl className="cp-set-kv">
          <div>
            <dt>当前状态</dt>
            <dd>
              <span className="cp-badge cp-badge-neutral">{stateLabel}</span>
            </dd>
          </div>
          <div>
            <dt>本机持久化</dt>
            <dd>
              <HardDrive size={14} aria-hidden="true" /> {persistenceLabel}
            </dd>
          </div>
          <div>
            <dt>本机待同步更改</dt>
            <dd>{syncMeta.dirty ? '有（dirty=true，仅记录在 syncMeta）' : '无'}</dd>
          </div>
          <div>
            <dt>上次同步时间</dt>
            <dd>{syncStatus.lastSyncedAt ? formatDateTime(syncStatus.lastSyncedAt) : '尚未同步（本地版无云端）'}</dd>
          </div>
          <div>
            <dt>待处理冲突</dt>
            <dd>{syncStatus.pendingConflict || syncMeta.pendingConflict !== null ? '有（需在同步中心处理）' : '无'}</dd>
          </div>
          <div>
            <dt>快照修订号</dt>
            <dd>
              本机 revision <strong className="cp-num">{snapshot?.revision ?? 0}</strong> · 云端修订号{' '}
              <strong className="cp-num">{syncMeta.cloudRevision ?? '—'}</strong>
            </dd>
          </div>
          <div>
            <dt>最近同步错误</dt>
            <dd>
              {syncStatus.error
                ? `${syncStatus.error.code}：${syncStatus.error.message}`
                : syncMeta.lastError
                  ? `${syncMeta.lastError.code}：${syncMeta.lastError.message}（${formatDateTime(syncMeta.lastError.at)}）`
                  : '无'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="cp-card cp-set-disabled-card" aria-label="云同步配置（后续版本）">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <Server size={18} aria-hidden="true" />
              云同步配置
            </h3>
            <p className="cp-set-hint">
              后续接入 Cloudflare Worker + 坚果云 WebDAV 后，在此配置 Worker URL、同步令牌、设备名，并提供「测试连接」「立即同步」。
            </p>
          </div>
          <span className="cp-badge cp-badge-primary">后续版本接入</span>
        </div>

        <div className="cp-set-form-grid">
          <div className="cp-set-field">
            <label htmlFor="cp-sync-worker">Worker URL</label>
            <input
              id="cp-sync-worker"
              className="cp-set-input"
              type="url"
              disabled
              placeholder="https://class-pets-sync.<subdomain>.workers.dev"
            />
          </div>
          <div className="cp-set-field">
            <label htmlFor="cp-sync-device">设备名</label>
            <input id="cp-sync-device" className="cp-set-input" type="text" disabled placeholder="例：教师笔记本 / 教室大屏" />
          </div>
          <div className="cp-set-field cp-set-field-span2">
            <label htmlFor="cp-sync-token">同步令牌（SYNC_TOKEN）</label>
            <input
              id="cp-sync-token"
              className="cp-set-input"
              type="password"
              disabled
              autoComplete="off"
              placeholder="后续版本由 Worker 部署时配置；本地版不会保存任何同步凭据"
            />
            <span className="cp-set-hint">
              坚果云账号与应用密码只存 Worker Secrets；浏览器只持同步令牌。本地版不实现浏览器直连 WebDAV，也不会在 localStorage 写入凭据。
            </span>
          </div>
        </div>

        <div className="cp-set-actions-row">
          <button type="button" className="cp-btn cp-btn-secondary" disabled>
            <RefreshCw size={16} aria-hidden="true" />
            测试连接
          </button>
          <button type="button" className="cp-btn cp-btn-primary" disabled>
            立即同步
          </button>
          <span className="cp-set-hint">以上按钮在后续版本接入同步引擎后启用。</span>
        </div>
      </section>

      <div className="cp-set-info">
        <Info size={16} aria-hidden="true" />
        <span>
          数据安全：当前所有数据只保存在本机浏览器 IndexedDB（数据库名 class-pets）。在接入云同步前，请定期在「数据与备份」中导出完整 JSON 或使用本机备份（最近 10 份）。
        </span>
      </div>
    </div>
  );
}
