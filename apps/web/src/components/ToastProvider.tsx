/**
 * 轻量 Toast 容器：useToast().showToast({ message, tone, durationMs, action })
 *  - 手动计分等可撤销操作：action = { label: '撤销', onClick }，默认停留 10 秒；
 *  - 普通提示默认停留 3.6 秒；role="status" + aria-live="polite"；
 *  - 最多同时显示 3 条；鼠标悬停或焦点在 toast 内时暂停自动关闭计时，离开后按剩余时间继续。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  message: string;
  tone?: ToastTone;
  /** 停留毫秒数；缺省：带 action 为 10000，否则 3600 */
  durationMs?: number;
  action?: ToastAction;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  durationMs: number;
  action?: ToastAction;
}

interface ToastTimerMeta {
  remaining: number;
  startedAt: number;
  timeout: ReturnType<typeof setTimeout> | null;
}

export interface ToastApi {
  showToast: (input: ToastInput) => number;
  dismissToast: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (context === null) throw new Error('useToast 必须在 <ToastProvider> 内使用');
  return context;
}

const DEFAULT_DURATION_MS = 3600;
const ACTION_DURATION_MS = 10000;
const MAX_TOASTS = 3;

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle2 size={18} className="cp-toast-icon" aria-hidden="true" />;
  if (tone === 'warning') return <AlertTriangle size={18} className="cp-toast-icon" aria-hidden="true" />;
  if (tone === 'error') return <XCircle size={18} className="cp-toast-icon" aria-hidden="true" />;
  return <Info size={18} className="cp-toast-icon" aria-hidden="true" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef(new Map<number, ToastTimerMeta>());

  const removeToast = useCallback((id: number) => {
    const meta = timersRef.current.get(id);
    if (meta?.timeout !== null && meta?.timeout !== undefined) clearTimeout(meta.timeout);
    timersRef.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const dismissToast = removeToast;

  const showToast = useCallback((input: ToastInput): number => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    const tone: ToastTone = input.tone ?? 'info';
    const durationMs = input.durationMs ?? (input.action !== undefined ? ACTION_DURATION_MS : DEFAULT_DURATION_MS);
    const item: ToastItem = {
      id,
      message: input.message,
      tone,
      durationMs,
      ...(input.action !== undefined ? { action: input.action } : {}),
    };
    if (durationMs > 0) {
      const meta: ToastTimerMeta = {
        remaining: durationMs,
        startedAt: Date.now(),
        timeout: setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((current) => current.filter((toast) => toast.id !== id));
        }, durationMs),
      };
      timersRef.current.set(id, meta);
    }
    setToasts((current) => {
      const next = [...current, item];
      while (next.length > MAX_TOASTS) {
        const evicted = next.shift();
        if (evicted !== undefined) {
          const meta = timersRef.current.get(evicted.id);
          if (meta?.timeout !== null && meta?.timeout !== undefined) clearTimeout(meta.timeout);
          timersRef.current.delete(evicted.id);
        }
      }
      return next;
    });
    return id;
  }, []);

  const pauseToast = useCallback((id: number) => {
    const meta = timersRef.current.get(id);
    if (!meta || meta.timeout === null) return;
    clearTimeout(meta.timeout);
    meta.timeout = null;
    meta.remaining = Math.max(0, meta.remaining - (Date.now() - meta.startedAt));
  }, []);

  const resumeToast = useCallback((id: number) => {
    const meta = timersRef.current.get(id);
    if (!meta || meta.timeout !== null) return;
    if (meta.remaining <= 0) {
      removeToast(id);
      return;
    }
    meta.startedAt = Date.now();
    meta.timeout = setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, meta.remaining);
  }, [removeToast]);

  // 卸载时清理全部计时器
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        if (timer.timeout !== null) clearTimeout(timer.timeout);
      }
      timers.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="cp-toast-viewport" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`cp-toast cp-toast-${toast.tone}`}
            onMouseEnter={() => pauseToast(toast.id)}
            onMouseLeave={() => resumeToast(toast.id)}
            onFocusCapture={() => pauseToast(toast.id)}
            onBlurCapture={(event: ReactFocusEvent<HTMLDivElement>) => {
              const next = event.relatedTarget as Node | null;
              if (!(next !== null && event.currentTarget.contains(next))) resumeToast(toast.id);
            }}
          >
            <ToneIcon tone={toast.tone} />
            <div className="cp-toast-body">{toast.message}</div>
            {toast.action !== undefined ? (
              <button
                type="button"
                className="cp-toast-action"
                aria-label={toast.action.label === '撤销' ? '撤销刚才的操作' : undefined}
                onClick={() => {
                  const action = toast.action;
                  dismissToast(toast.id);
                  action?.onClick();
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              className="cp-toast-close"
              aria-label="关闭提示"
              onClick={() => dismissToast(toast.id)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
