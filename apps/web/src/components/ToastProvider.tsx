/**
 * 轻量 Toast 容器：useToast().showToast({ message, tone, durationMs, action })
 *  - 手动计分等可撤销操作：action = { label: '撤销', onClick }，默认停留 10 秒；
 *  - 普通提示默认停留 3.6 秒；role="status" + aria-live="polite"。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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
const MAX_TOASTS = 4;

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle2 size={18} className="cp-toast-icon" aria-hidden="true" />;
  if (tone === 'warning') return <AlertTriangle size={18} className="cp-toast-icon" aria-hidden="true" />;
  if (tone === 'error') return <XCircle size={18} className="cp-toast-icon" aria-hidden="true" />;
  return <Info size={18} className="cp-toast-icon" aria-hidden="true" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput): number => {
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
      setToasts((current) => [...current.slice(-(MAX_TOASTS - 1)), item]);
      if (durationMs > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((current) => current.filter((toast) => toast.id !== id));
        }, durationMs);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [],
  );

  // 卸载时清理全部计时器
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="cp-toast-viewport" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`cp-toast cp-toast-${toast.tone}`}>
            <ToneIcon tone={toast.tone} />
            <div className="cp-toast-body">{toast.message}</div>
            {toast.action !== undefined ? (
              <button
                type="button"
                className="cp-toast-action"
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
