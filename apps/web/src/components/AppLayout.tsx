/**
 * 全局布局：左侧导航（教学 / 系统分组）+ 顶栏（页面标题 + 同步徽标）+ 内容区。
 * 导航项来自 app/routes.tsx 的 APP_ROUTES，新增页面只需在路由表登记。
 */
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { PawPrint } from 'lucide-react';
import { APP_ROUTES } from '../app/routes';
import { SyncBadge } from './SyncBadge';

export function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const current = APP_ROUTES.find((route) => route.path === location.pathname);
  const mainRoutes = APP_ROUTES.filter((route) => route.group === 'main');
  const systemRoutes = APP_ROUTES.filter((route) => route.group === 'system');

  return (
    <div className="cp-shell">
      <aside className="cp-sidebar" aria-label="主导航">
        <NavLink to="/" end className="cp-brand">
          <span className="cp-brand-mark">
            <PawPrint size={22} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span className="cp-brand-name">班级宠物</span>
            <span className="cp-brand-sub">Class Pets · 本地版</span>
          </span>
        </NavLink>

        <nav className="cp-nav">
          <span className="cp-nav-group-label">教学</span>
          {mainRoutes.map((route) => (
            <NavLink
              key={route.path}
              to={route.path}
              end={route.path === '/'}
              className={({ isActive }) => `cp-nav-link${isActive ? ' is-active' : ''}`}
              title={route.description}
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
            >
              <route.icon size={18} aria-hidden="true" />
              <span>{route.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="cp-sidebar-footer">
          <strong style={{ color: 'var(--cp-text)' }}>数据只保存在本机浏览器</strong>
          <span>快照 + 批次记账 + 本机备份（最近 10 份）。可安装为 PWA 离线使用；云同步后续接入。</span>
        </div>
      </aside>

      <div className="cp-main">
        <header className="cp-topbar">
          <div className="cp-topbar-title">
            <h1>{current?.label ?? '班级宠物'}</h1>
            <span>{current?.description ?? ''}</span>
          </div>
          <SyncBadge />
        </header>
        <main className="cp-content">{children}</main>
      </div>
    </div>
  );
}
