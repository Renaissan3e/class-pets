/**
 * 学期归档页弹窗：薄封装在共享 Dialog 上（docs/ui-redesign-plan.md D.9 / E.7）。
 * 保留原 TermModal API（open/title/subtitle/onClose/children/footer/size/tone/busy），
 * 渲染、焦点圈闭、Esc / 遮罩关闭、滚动锁与 ≤560 底部 sheet 均由 components/Dialog 提供。
 */
import type { ReactNode } from 'react';
import { Dialog } from '../../components/Dialog';

export interface TermModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'default' | 'danger';
  busy?: boolean;
  /** 可选：标题左侧语义图标（透传给 Dialog） */
  icon?: ReactNode;
  iconTone?: 'default' | 'danger' | 'warning' | 'info';
}

export function TermModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
  tone = 'default',
  busy = false,
  icon,
  iconTone,
}: TermModalProps) {
  return (
    <Dialog
      open={open}
      title={title}
      description={subtitle}
      onClose={onClose}
      footer={footer}
      size={size}
      busy={busy}
      icon={icon}
      iconTone={iconTone ?? (tone === 'danger' ? 'danger' : 'default')}
    >
      {children}
    </Dialog>
  );
}
