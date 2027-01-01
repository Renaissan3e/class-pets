/**
 * 共享通用弹窗（供 features/classes、features/scoring、features/pets 及 Phase 1 各页面复用）：
 *  - Portal 到 body，遮罩 + 居中面板（≤560 自动变为底部 sheet）；Esc / 点击遮罩关闭（busy 时禁止）；
 *  - 打开时自动聚焦（[data-autofocus] → 内容区第一个可交互元素 → 面板），Tab 焦点圈闭；关闭后还原焦点；
 *  - 锁定页面滚动（多层嵌套弹窗用计数保证最外层关闭后才恢复滚动）；支持嵌套打开；aria-labelledby / aria-describedby。
 */
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** 提交中：禁止 Esc / 遮罩 / 关闭按钮关闭 */
  busy?: boolean;
  className?: string;
  /** 可选：标题左侧 32px 语义图标 */
  icon?: ReactNode;
  /** 图标底色语义（配合 icon 使用） */
  iconTone?: 'default' | 'danger' | 'warning' | 'info';
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** 嵌套弹窗共享的 body 滚动锁计数 */
let dialogScrollLockCount = 0;
let savedBodyOverflow = '';

/** 当前打开的弹窗栈：焦点不在弹窗内时（如复制图片后焦点落到 body），由最顶层弹窗兜底响应 document 级 Esc */
const dialogStack: symbol[] = [];

function lockBodyScroll(): void {
  if (dialogScrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  dialogScrollLockCount += 1;
}

function unlockBodyScroll(): void {
  dialogScrollLockCount = Math.max(0, dialogScrollLockCount - 1);
  if (dialogScrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
  busy = false,
  className = '',
  icon,
  iconTone = 'default',
}: DialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  onCloseRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    restoreFocusRef.current = active instanceof HTMLElement ? active : null;
    lockBodyScroll();
    const stackToken = Symbol('dialog');
    dialogStack.push(stackToken);

    // 面板内的 Esc 由下方 onKeyDown 处理（并阻止冒泡）；这里兜底焦点不在面板内的情况（document 冒泡阶段）。
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dialogStack[dialogStack.length - 1] !== stackToken) return;
      event.preventDefault();
      event.stopPropagation();
      if (!busyRef.current) onCloseRef.current();
    };
    document.addEventListener('keydown', onDocumentKeyDown);

    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const preferred = panel.querySelector<HTMLElement>('[data-autofocus]:not([disabled])');
      const target =
        preferred ??
        bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
        panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
        panel;
      target.focus({ preventScroll: true });
    }, 20);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onDocumentKeyDown);
      const stackIndex = dialogStack.lastIndexOf(stackToken);
      if (stackIndex >= 0) dialogStack.splice(stackIndex, 1);
      unlockBodyScroll();
      const previous = restoreFocusRef.current;
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) return null;

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!busyRef.current) onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (element) => element.offsetParent !== null || element === document.activeElement,
    );
    if (focusables.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = focusables[0] as HTMLElement;
    const last = focusables[focusables.length - 1] as HTMLElement;
    const current = document.activeElement;
    if (event.shiftKey) {
      if (current === first || current === panel) {
        event.preventDefault();
        last.focus();
      }
    } else if (current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const iconClass = `cp-dialog-icon${iconTone !== 'default' ? ` is-${iconTone}` : ''}`;

  return createPortal(
    <div
      className="cp-dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`cp-dialog cp-dialog--${size}${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <header className="cp-dialog-head">
          <div className="cp-dialog-heading">
            {icon !== undefined ? (
              <span className={iconClass} aria-hidden="true">
                {icon}
              </span>
            ) : null}
            <div className="cp-dialog-heading-text">
              <h2 id={titleId}>{title}</h2>
              {description ? (
                <p id={descId} className="cp-dialog-desc">
                  {description}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className="cp-dialog-close"
            aria-label="关闭"
            title="关闭（Esc）"
            onClick={onClose}
            disabled={busy}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div ref={bodyRef} className="cp-dialog-body">
          {children}
        </div>
        {footer !== undefined ? <footer className="cp-dialog-foot">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
