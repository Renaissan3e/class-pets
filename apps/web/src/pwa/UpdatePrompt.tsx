/**
 * PWA 更新提示（registerType: 'prompt'，绝不自动刷新——避免加分/导入中途重载丢状态）
 *
 *  - 仅 production 构建注册 Service Worker；`vite dev` 下直接返回（不注册、不报错）。
 *  - 发现新版本（SW 进入 waiting）→ 底部显示「发现新版本」提示条；
 *    用户点击「点击刷新」→ updateSW(true) 发送 SKIP_WAITING，新 SW 接管后页面 reload；
 *    点击关闭 → 仅隐藏提示，等用户下次手动刷新或下次打开再提示。
 *  - 首次安装完成（offlineReady）与注册失败均静默，不影响本地功能。
 */
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import './pwa.css';

type UpdateSW = (reloadPage?: boolean) => Promise<void>;

export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateSW, setUpdateSW] = useState<UpdateSW | null>(null);

  useEffect(() => {
    // 开发模式 / 非安全上下文 / 不支持 Service Worker：静默跳过
    if (!import.meta.env.PROD) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    let update: UpdateSW | null = null;
    try {
      update = registerSW({
        immediate: true,
        onNeedRefresh: () => {
          if (!cancelled) setNeedRefresh(true);
        },
        onOfflineReady: () => {
          // 离线壳首次就绪：静默（不打扰）
        },
        onRegisterError: () => {
          // 注册失败（隐私模式、SW 被禁用等）：静默，本地功能不受影响
        },
      });
      if (!cancelled) setUpdateSW(() => update);
    } catch {
      // 极端环境（如 file:// 或 SW 被策略禁用）：静默
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = useCallback(() => {
    if (updateSW === null || updating) return;
    setUpdating(true);
    void updateSW(true).catch(() => {
      // 更新失败：恢复按钮，可重试；不自动刷新
      setUpdating(false);
    });
  }, [updateSW, updating]);

  if (!needRefresh) return null;

  return (
    <div className="cp-pwa-update" role="status" aria-live="polite">
      <span className="cp-pwa-update-dot" aria-hidden="true" />
      <span className="cp-pwa-update-text">发现新版本</span>
      <button type="button" className="cp-pwa-update-btn" onClick={handleRefresh} disabled={updating}>
        <RefreshCw size={14} aria-hidden="true" className={updating ? 'is-spinning' : undefined} />
        {updating ? '正在更新…' : '点击刷新'}
      </button>
      <button
        type="button"
        className="cp-pwa-update-close"
        aria-label="稍后更新"
        title="稍后更新"
        onClick={() => setNeedRefresh(false)}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
