/**
 * 全局布局（Phase 0 设计系统）：
 *  - 桌面 ≥1024：左侧 232px 导航 + 右侧内容区；1024–1199 侧栏 216px；768–1023 侧栏收为 64px 图标轨道；
 *  - 移动 ≤767：顶部 56px 品牌栏 + 右侧抽屉导航（焦点圈闭 / Esc / 遮罩点击 / 背景滚动锁 / 关闭后还原焦点）；
 *  - 顶栏为「面包屑细条 + 本机保存状态」（保留原路由 label 文本），页内 h2 为唯一主标题；
 *  - 首个可聚焦元素为「跳到主要内容」跳转链接。
 * 导航项来自 app/routes.tsx 的 APP_ROUTES，新增页面只需在路由表登记。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, PawPrint, X } from 'lucide-react';
import { APP_ROUTES } from '../app/routes';
import { useAppStore } from '../store/appStore';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function Brand() {
  return (
    <NavLink to="/" end className="cp-brand">
      <span className="cp-brand-mark">
        <PawPrint size={18} strokeWidth={2.4} aria-hidden="true" />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className="cp-brand-name">班级宠物</span>
        <span className="cp-brand-sub">Class Pets · 纯本地工具</span>
      </span>
    </NavLink>
  );
}

function SidebarFooter() {
  return (
    <div className="cp-sidebar-footer">
      <span className="cp-sidebar-status">
        <span className="cp-dot is-success" aria-hidden="true" />
        仅保存在本机
      </span>
      <span className="cp-sidebar-note">离线可用 · 最近备份自动保留 10 份</span>
    </div>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const persistence = useAppStore((state) => state.persistence);
  const current = APP_ROUTES.find((route) => route.path === location.pathname);
  const mainRoutes = APP_ROUTES.filter((route) => route.group === 'main');
  const systemRoutes = APP_ROUTES.filter((route) => route.group === 'system');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  // 路由变化时收起抽屉
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // 抽屉打开：锁定 body 滚动，焦点移入抽屉；关闭后恢复滚动并还原焦点到菜单按钮
  useEffect(() => {
    if (!drawerOpen) return;
    // 抽屉只由移动顶栏菜单按钮打开：关闭后统一还原焦点到该按钮
    restoreFocusRef.current = menuBtnRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      drawerRef.current?.focus({ preventScroll: true });
    }, 20);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      const previous = restoreFocusRef.current;
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [drawerOpen]);

  // 抽屉键盘：Esc 关闭 + Tab 焦点圈闭
  useEffect(() => {
    if (!drawerOpen) return;
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = drawerRef.current;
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
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === panel) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  function renderNavLinks() {
    return (
      <nav className="cp-nav" aria-label="页面导航">
        <span className="cp-nav-group-label">教学</span>
        {mainRoutes.map((route) => (
          <NavLink
            key={route.path}
            to={route.path}
            end={route.path === '/'}
            className={({ isActive }) => `cp-nav-link${isActive ? ' is-active' : ''}`}
            title={route.description}
            onClick={closeDrawer}
          >
            <route.icon size={18} aria-hidden="true" />
            <span>{route.label}</span>
          </NavLink>
        ))}
        <span className="cp-nav-group-label">系统</span>
        {systemRoutes.map((route) => (
          <NavLink
            key={route.path}
            to={route.path}
            className={({ isActive }) => `cp-nav-link${isActive ? ' is-active' : ''}`}
            title={route.description}
            onClick={closeDrawer}
          >
            <route.icon size={18} aria-hidden="true" />
            <span>{route.label}</span>
          </NavLink>
        ))}
      </nav>
    );
  }

  return (
    <div className="cp-shell">
      <a className="cp-skip-link" href="#cp-main">
        跳到主要内容
      </a>

      <aside className="cp-sidebar" aria-label="主导航">
        <Brand />
        {renderNavLinks()}
        <SidebarFooter />
      </aside>

      <header className="cp-mobile-bar">
        <NavLink to="/" end className="cp-mobile-brand" onClick={closeDrawer}>
          <span className="cp-brand-mark">
            <PawPrint size={16} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span className="cp-mobile-brand-name">班级宠物</span>
        </NavLink>
        <button
          ref={menuBtnRef}
          type="button"
          className="cp-icon-btn cp-mobile-menu-btn"
          aria-label="打开导航菜单"
          aria-expanded={drawerOpen}
          aria-controls="cp-mobile-drawer"
          onClick={() => setDrawerOpen(true)}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="cp-main">
        <header className="cp-topbar">
          <div className="cp-topbar-title">
            <p className="cp-topbar-crumb">{current?.label ?? '班级宠物'}</p>
            <span>{current?.description ?? ''}</span>
          </div>
          <div className="cp-topbar-meta" role="status" aria-live="polite">
            <span className={`cp-dot ${persistence === 'memory' ? 'is-warning' : 'is-success'}`} aria-hidden="true" />
            <span>{persistence === 'memory' ? '仅内存模式' : '已保存到本机'}</span>
          </div>
        </header>
        <main id="cp-main" tabIndex={-1} className="cp-content">
          {children}
        </main>
      </div>

      {drawerOpen
        ? createPortal(
            <>
              <div
                className="cp-drawer-backdrop"
                aria-hidden="true"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setDrawerOpen(false);
                }}
              />
              <div
                ref={drawerRef}
                id="cp-mobile-drawer"
                className="cp-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="导航菜单"
                tabIndex={-1}
              >
                <div className="cp-drawer-head">
                  <Brand />
                  <button
                    type="button"
                    className="cp-icon-btn cp-drawer-close"
                    aria-label="关闭导航菜单"
                    onClick={() => setDrawerOpen(false)}
                  >
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
                {renderNavLinks()}
                <SidebarFooter />
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}
