/**
 * 计分预览列表：逐人显示 成长值/等级 前后变化，并在底部汇总
 *  - 0 下限截断提示（「X 已为 0，实际扣减 0」）
 *  - 升级 / 降级提示（「Y 降到 Lv.2」）
 * 供多人规则确认弹窗与自定义分值弹窗复用。
 */
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Info } from 'lucide-react';
import type { Student } from '@class-pets/core';
import { buildPreviewNotices, type ScorePreviewSummary } from './scoringUtils';
import './scoring.css';

export interface ScorePreviewListProps {
  preview: ScorePreviewSummary;
  nameOf: (student: Student) => string;
}

export function ScorePreviewList({ preview, nameOf }: ScorePreviewListProps) {
  const notices = buildPreviewNotices(preview, nameOf);
  const hasLevelNotices = notices.levelUp.length > 0 || notices.levelDown.length > 0;

  return (
    <div className="cp-score-preview">
      <ul className="cp-score-preview-list">
        {preview.items.map((item) => (
          <li key={item.student.id} className={`cp-score-preview-item${item.trimmed ? ' is-trimmed' : ''}`}>
            <span className="cp-score-preview-name" title={nameOf(item.student)}>
              {nameOf(item.student)}
            </span>
            <span className="cp-score-preview-lv">
              <span className="cp-badge cp-badge-neutral">Lv.{item.levelBefore}</span>
              {item.levelAfter !== item.levelBefore ? (
                <>
                  <ArrowRight size={12} aria-hidden="true" />
                  <span
                    className={`cp-badge ${item.levelAfter > item.levelBefore ? 'cp-badge-success' : 'cp-badge-danger'}`}
                  >
                    Lv.{item.levelAfter}
                  </span>
                </>
              ) : null}
            </span>
            <span className="cp-score-preview-growth">
              <span className="cp-score-growth-before">{item.growthBefore}</span>
              <ArrowRight size={12} aria-hidden="true" />
              <strong className={item.applied > 0 ? 'is-up' : item.applied < 0 ? 'is-down' : 'is-flat'}>
                {item.growthAfter}
              </strong>
            </span>
            {item.trimmed ? (
              <em className="cp-score-trim-tag">
                <AlertTriangle size={12} aria-hidden="true" />
                已为 0，实际扣减 0
              </em>
            ) : null}
          </li>
        ))}
      </ul>

      {preview.trimmedCount > 0 ? (
        <div className="cp-banner cp-banner-warning cp-score-notice" role="note">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>
            <strong>成长值最低为 0，共 {preview.trimmedCount} 人被截断</strong>
            <ul>
              {notices.trimmed.map((line, index) => (
                <li key={`trimmed-${index}`}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {hasLevelNotices ? (
        <div className="cp-banner cp-banner-info cp-score-notice" role="note">
          <Info size={16} aria-hidden="true" />
          <div>
            <strong>
              等级变化：升级 {preview.levelUpItems.length} 人 · 降级 {preview.levelDownItems.length} 人
            </strong>
            <ul>
              {notices.levelUp.map((line, index) => (
                <li key={`up-${index}`} className="is-up">
                  <ArrowUp size={13} aria-hidden="true" />
                  {line}
                </li>
              ))}
              {notices.levelDown.map((line, index) => (
                <li key={`down-${index}`} className="is-down">
                  <ArrowDown size={13} aria-hidden="true" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
