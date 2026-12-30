/**
 * 占位页：本阶段只搭壳，业务页面由后续任务（D / C）替换 features/<module>/ 下的实现。
 */
import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle2, FolderKanban } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface PlaceholderPageProps {
  title: string;
  description: string;
  /** 路由路径（展示用），例：/score */
  routePath: string;
  /** 计划在本页实现的能力清单 */
  planned: string[];
  /** 负责模块（展示用），例：features/scoring（Agent D） */
  owner?: string;
  /** 可选的下一步入口 */
  next?: { to: string; label: string };
  children?: ReactNode;
}

export function PlaceholderPage({ title, description, routePath, planned, owner, next, children }: PlaceholderPageProps) {
  return (
    <div className="cp-placeholder">
      <div className="cp-placeholder-intro">
        <div className="cp-page-header">
          <div>
            <span className="cp-eyebrow">本地版脚手架 · 占位页</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
        </div>
        <span className="cp-placeholder-route">
          <FolderKanban size={14} aria-hidden="true" />
          {routePath}
        </span>
        {children}
        {next ? (
          <div>
            <Link to={next.to} className="cp-btn cp-btn-secondary">
              {next.label}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>
      <section className="cp-card" aria-label="计划能力">
        <div className="cp-section-head" style={{ marginBottom: 'var(--cp-space-4)' }}>
          <h3>本页将提供的能力</h3>
          <span className="cp-badge cp-badge-primary">下一阶段接入</span>
        </div>
        <ul className="cp-feature-list">
          {planned.map((item) => (
            <li key={item}>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        {owner ? (
          <p style={{ marginTop: 'var(--cp-space-5)', fontSize: 12.5, color: 'var(--cp-text-muted)' }}>
            实现位置：{owner}
          </p>
        ) : null}
      </section>
    </div>
  );
}
