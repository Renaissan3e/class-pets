/**
 * 评价历史（/history）：
 *  - 筛选（班级 / 类型 / 状态 / 搜索 / 时间范围）只在内存中进行，不写库；
 *  - 批次按 createdAt 倒序；展开查看逐学生明细（规则汇总 + 来源 + 请求/实际变化 + 截断标注）与导入来源面板；
 *  - 有效批次可撤回整批（共享 Dialog 确认，列出将恢复的学生与按 appliedDelta 反向的预计变化）；superseded 禁用并提示；
 *  - 导出当前筛选结果为 XLSX（批次汇总 + 学生明细两个 sheet）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Info,
  Monitor,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type {
  BatchEffect,
  BatchKind,
  BatchStatus,
  BatchStudent,
  BatchUndoData,
  DisplayNameMode,
  ImportSource,
  ScoringBatch,
  Student,
} from '@class-pets/core';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import { displayName, signedText } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import {
  DEFAULT_FILTERS,
  KIND_LABEL,
  STATUS_LABEL,
  batchStudents,
  batchTotals,
  buildUndoPreview,
  exportBatchesToXlsx,
  filterBatches,
  formatLocalDateTime,
  hasActiveFilters,
  isBatchAddBatch,
  ruleSummaryItems,
  sortClassesForFilter,
  type HistoryFilters,
  type UndoPreview,
} from './historyModel';
import './history.css';

const EMPTY_BATCHES: ScoringBatch[] = [];

const KIND_BADGE: Record<BatchKind, string> = {
  manual: 'cp-badge-primary',
  import: 'cp-badge-neutral',
  correction: 'cp-badge-warning',
};

const STATUS_BADGE: Record<BatchStatus, string> = {
  active: 'cp-badge-success',
  undone: 'cp-badge-neutral',
  superseded: 'cp-badge-warning',
};

function toneClass(value: number): string {
  if (value > 0) return 'cph-pos';
  if (value < 0) return 'cph-neg';
  return 'cph-zero';
}

/* ------------------------------------------------------------------ */
/* 小组件                                                              */
/* ------------------------------------------------------------------ */

function KindBadge({ kind }: { kind: BatchKind }) {
  return <span className={`cp-badge ${KIND_BADGE[kind] ?? 'cp-badge-neutral'}`}>{KIND_LABEL[kind] ?? kind}</span>;
}

function StatusBadge({ status }: { status: BatchStatus }) {
  return <span className={`cp-badge ${STATUS_BADGE[status] ?? 'cp-badge-neutral'}`}>{STATUS_LABEL[status] ?? status}</span>;
}

function NameChips({ names }: { names: readonly string[] }) {
  return (
    <span className="cph-name-list">
      {names.map((name, index) => (
        <span className="cph-name-chip" key={`${name}-${index}`}>
          {name}
        </span>
      ))}
    </span>
  );
}

function SourcePanel({ source }: { source: ImportSource | undefined }) {
  if (source === undefined || source === null) {
    return (
      <div className="cph-source-empty">
        该批次没有记录导入来源信息（可能是旧数据或来源缺失），仍可查看学生明细与撤回。
      </div>
    );
  }
  const hiddenSkipped = Array.isArray(source.hiddenSkipped) ? source.hiddenSkipped : [];
  const unmatchedIgnored = Array.isArray(source.unmatchedIgnored) ? source.unmatchedIgnored : [];
  return (
    <div className="cph-source">
      <div className="cph-source-head">
        <FileSpreadsheet size={14} aria-hidden="true" />
        导入来源
      </div>
      <dl className="cph-source-grid">
        <div className="cph-source-item cph-span-all">
          <dt>文件</dt>
          <dd>{source.fileName || '—'}</dd>
        </div>
        <div className="cph-source-item">
          <dt>工作表</dt>
          <dd>{source.sheetName || '—'}</dd>
        </div>
        <div className="cph-source-item">
          <dt>课次 / 上课日期</dt>
          <dd>
            {typeof source.lessonNo === 'number' ? `第 ${source.lessonNo} 课` : '—'}
            {source.lessonDate ? ` · ${source.lessonDate}` : ''}
          </dd>
        </div>
        <div className="cph-source-item cph-span-all">
          <dt>来源标题 / 表名</dt>
          <dd>{source.title || '—'}</dd>
        </div>
        <div className="cph-source-item">
          <dt>隐藏行处理</dt>
          <dd>
            {source.hiddenIncluded ? '已包含隐藏行' : '已跳过隐藏行'}
            {typeof source.totalRows === 'number' ? ` · 数据总行数 ${source.totalRows}` : ''}
          </dd>
        </div>
        <div className="cph-source-item">
          <dt>隐藏跳过（{hiddenSkipped.length} 人）</dt>
          <dd>{hiddenSkipped.length > 0 ? <NameChips names={hiddenSkipped} /> : '无'}</dd>
        </div>
        <div className="cph-source-item cph-span-all">
          <dt>未匹配且忽略的名单外学生（{unmatchedIgnored.length} 人）</dt>
          <dd>{unmatchedIgnored.length > 0 ? <NameChips names={unmatchedIgnored} /> : '无'}</dd>
        </div>
        {source.templateId ? (
          <div className="cph-source-item">
            <dt>列策略模板 ID</dt>
            <dd className="cph-mono">{source.templateId}</dd>
          </div>
        ) : null}
        <div className="cph-source-item">
          <dt>解析时间</dt>
          <dd>{formatLocalDateTime(source.parsedAt)}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 学生明细行                                                          */
/* ------------------------------------------------------------------ */

interface SourceLine {
  key: string;
  text: string;
  title: string;
}

/**
 * 规则胶囊已展示「规则名 + 次数 + 合计分值」；来源行只补充来源列 / 原始值 / 手动原因，
 * 不再重复规则名。来源列与规则名相同、或来源列为「手动」时不显示来源行。
 */
function buildSourceLines(effects: readonly BatchEffect[], kind: BatchKind): SourceLine[] {
  const lines: SourceLine[] = [];
  effects.forEach((effect, index) => {
    const raw = (effect.rawText ?? '').trim();
    const column = (effect.columnName ?? '').trim();
    const rule = (effect.ruleName ?? '').trim();
    const title = `${rule} ${signedText(effect.points)}`;
    if (kind === 'manual') {
      if (column !== '' && column !== '手动') {
        lines.push({
          key: `${index}`,
          text: `来源：${raw !== '' && raw !== '手动' ? raw : '—'} · ${column}`,
          title,
        });
      } else if (raw !== '' && raw !== '手动') {
        lines.push({ key: `${index}`, text: `原因：${raw}`, title });
      }
      return;
    }
    // 旧反馈表导入 / 更正：来源列名与规则名不同才补充，避免与规则胶囊重复
    if (column === '' || column === rule) return;
    lines.push({ key: `${index}`, text: `来源：${raw !== '' ? raw : '—'} · ${column}`, title });
  });
  return lines;
}

interface StudentRowProps {
  row: BatchStudent;
  kind: BatchKind;
  student: Student | undefined;
  nameMode: DisplayNameMode;
}

function StudentRow({ row, kind, student, nameMode }: StudentRowProps) {
  const items = ruleSummaryItems(row);
  const effects = Array.isArray(row.effects) ? row.effects : [];
  const requested = row.requestedDelta ?? 0;
  const applied = row.appliedDelta ?? 0;
  const trimmed = applied !== requested;
  const display = student !== undefined ? displayName(student, nameMode) : row.rawName || '未知学生';
  const rawName = (row.rawName ?? '').trim();
  const rawDiffers =
    student !== undefined &&
    rawName !== '' &&
    rawName.toLowerCase() !== student.englishName.trim().toLowerCase() &&
    rawName.toLowerCase() !== (student.chineseName ?? '').trim().toLowerCase();
  const sourceLines = buildSourceLines(effects, kind);

  return (
    <div className="cph-student">
      <div className="cph-stu-name">
        <strong>{display}</strong>
        {student === undefined ? (
          <span className="cph-stu-sub">
            <span className="cp-badge cp-badge-neutral">学生档案已不存在</span>
          </span>
        ) : null}
        {rawDiffers ? <span className="cph-stu-sub">表中姓名：{row.rawName}</span> : null}
        {student === undefined && rawName !== '' ? <span className="cph-stu-sub">表中姓名：{rawName}</span> : null}
      </div>

      <div className="cph-stu-rules">
        {items.length > 0 ? (
          <div className="cph-rule-chips">
            {items.map((item) => (
              <span className="cph-rule-chip" key={item.ruleId}>
                <span>{item.ruleName}</span>
                {item.count > 1 ? <span className="cph-rule-count">×{item.count}</span> : null}
                <span className="cph-rule-pts">{signedText(item.points)}</span>
              </span>
            ))}
          </div>
        ) : (
          <span className="cph-muted">仅记录，无规则变化</span>
        )}

        {sourceLines.length > 0 ? (
          <ul className="cph-source-lines">
            {sourceLines.map((line) => (
              <li key={line.key} title={line.title}>
                {line.text}
              </li>
            ))}
          </ul>
        ) : null}

        {effects.length > 0 ? (
          <details className="cph-effect-details">
            <summary>完整效果明细</summary>
            <ul className="cph-effect-list">
              {effects.map((effect, index) => {
                const column = (effect.columnName ?? '').trim();
                const raw = (effect.rawText ?? '').trim();
                return (
                  <li key={`${effect.ruleId}-${index}`}>
                    <span className="cph-effect-col">
                      {effect.ruleName}
                      {column !== '' && column !== '手动' ? ` · ${column}` : ''}
                    </span>
                    <span className="cph-effect-raw" title={effect.rawText}>
                      {raw !== '' ? effect.rawText : '—'}
                    </span>
                    <span className="cph-effect-arrow" aria-hidden="true">
                      →
                    </span>
                    <b className={toneClass(effect.points)}>{signedText(effect.points)}</b>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </div>

      <div
        className="cph-stu-deltas"
        aria-label={`请求变化 ${signedText(requested)}，实际变化 ${signedText(applied)}`}
      >
        <span className="cph-delta">
          <span className="cph-delta-label">请求</span>
          <b className={`cp-num cph-delta-val ${toneClass(requested)}`}>{signedText(requested)}</b>
        </span>
        <span className="cph-delta-arrow" aria-hidden="true">
          →
        </span>
        <span className="cph-delta">
          <span className="cph-delta-label">实际</span>
          <b className={`cp-num cph-delta-val ${toneClass(applied)}`}>{signedText(applied)}</b>
        </span>
        {trimmed ? (
          <span
            className="cp-badge cp-badge-warning cph-trim-badge"
            title="成长值最低为 0：实际变化 appliedDelta 已按 0 下限截断"
          >
            {applied === 0 && requested !== 0 ? '已按 0 截断为 0' : '已按 0 截断'}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 批次卡片                                                            */
/* ------------------------------------------------------------------ */

interface BatchCardProps {
  batch: ScoringBatch;
  className: string;
  batchesById: ReadonlyMap<string, ScoringBatch>;
  studentsById: ReadonlyMap<string, Student>;
  nameMode: DisplayNameMode;
  open: boolean;
  onToggle: (batchId: string) => void;
  onRequestUndo: (batch: ScoringBatch) => void;
  onJumpToBatch: (batchId: string) => void;
}

function BatchCard({
  batch,
  className,
  batchesById,
  studentsById,
  nameMode,
  open,
  onToggle,
  onRequestUndo,
  onJumpToBatch,
}: BatchCardProps) {
  const totals = batchTotals(batch);
  const rows = batchStudents(batch);
  const inactive = batch.status !== 'active';
  const detailId = `history-detail-${batch.id}`;
  const correctionTarget = batch.supersededBy !== undefined ? batchesById.get(batch.supersededBy) : undefined;
  const originalTarget = batch.correctionOf !== undefined ? batchesById.get(batch.correctionOf) : undefined;
  const deviceName = batch.createdBy?.deviceName?.trim() || '未知设备';

  return (
    <article
      id={`history-batch-${batch.id}`}
      className={`cph-batch${inactive ? ' is-inactive' : ''}${batch.status === 'undone' ? ' is-undone' : ''}${
        batch.status === 'superseded' ? ' is-superseded' : ''
      }${open ? ' is-open' : ''}`}
      data-batch-id={batch.id}
      data-status={batch.status}
    >
      <div className="cph-batch-head">
        <button
          type="button"
          className="cph-batch-toggle"
          aria-expanded={open}
          aria-controls={detailId}
          onClick={() => onToggle(batch.id)}
        >
          <span className="cph-batch-top">
            <KindBadge kind={batch.kind} />
            {isBatchAddBatch(batch) ? <span className="cp-badge cp-badge-info">批量加分</span> : null}
            <StatusBadge status={batch.status} />
            {totals.trimmedCount > 0 ? (
              <span className="cp-badge cp-badge-warning" title="有学生扣分被 0 下限截断，实际变化小于请求变化">
                {totals.trimmedCount} 人被 0 截断
              </span>
            ) : null}
            <span className="cph-toggle-icon" aria-hidden="true">
              {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </span>
          </span>

          <span className="cph-batch-title">{batch.title || '（无标题批次）'}</span>

          <span className="cph-batch-meta">
            <span className="cph-meta-item">
              <Users size={14} aria-hidden="true" />
              {className}
            </span>
            <span className="cph-meta-item">
              <Clock size={14} aria-hidden="true" />
              {formatLocalDateTime(batch.createdAt)}
            </span>
            <span className="cph-meta-item">
              <Monitor size={14} aria-hidden="true" />
              {deviceName}
            </span>
            <span className="cph-meta-item">
              <Users size={14} aria-hidden="true" />
              {totals.studentCount} 人
            </span>
            <span className="cph-meta-item">
              请求合计
              <b className={`cph-meta-num cp-num ${toneClass(totals.requestedTotal)}`}>{signedText(totals.requestedTotal)}</b>
            </span>
            <span className="cph-meta-item">
              实际合计
              <b className={`cph-meta-num cp-num ${toneClass(totals.appliedTotal)}`}>{signedText(totals.appliedTotal)}</b>
            </span>
            {batch.status === 'undone' && batch.undoneAt ? (
              <span className="cph-meta-item cph-meta-undone">撤回于 {formatLocalDateTime(batch.undoneAt)}</span>
            ) : null}
          </span>
        </button>

        <div className="cph-batch-actions">
          {batch.status === 'active' ? (
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm cph-undo-btn"
              onClick={() => onRequestUndo(batch)}
              title="撤回整批（按实际生效变化反向恢复）"
            >
              <RotateCcw size={14} aria-hidden="true" />
              撤回整批
            </button>
          ) : null}

          {batch.status === 'superseded' ? (
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary cp-btn-sm cph-undo-btn"
                disabled
                title="请先撤回对应的更正批次"
              >
                <RotateCcw size={14} aria-hidden="true" />
                撤回整批
              </button>
              <span className="cph-action-hint">
                <span>请先撤回对应的更正批次</span>
                {batch.supersededBy !== undefined ? (
                  <button
                    type="button"
                    className="cph-link-btn"
                    onClick={() => onJumpToBatch(batch.supersededBy as string)}
                  >
                    查看更正批次{batch.supersededBy !== undefined && correctionTarget ? `：${correctionTarget.title}` : ''}
                  </button>
                ) : null}
              </span>
            </>
          ) : null}

          {batch.status === 'undone' ? <span className="cph-action-note">已撤回 · 不可反撤回</span> : null}
        </div>
      </div>

      {open ? (
        <div id={detailId} className="cph-batch-detail">
          {batch.status === 'undone' ? (
            <div className="cp-banner cph-banner cph-banner-muted" role="note">
              <Info size={16} aria-hidden="true" />
              <span>
                该批次已于 {formatLocalDateTime(batch.undoneAt)} 撤回；以下为撤回前的记录，撤回不可反撤回。
              </span>
            </div>
          ) : null}
          {batch.status === 'superseded' ? (
            <div className="cp-banner cp-banner-warning cph-banner" role="note">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>该批次已被更正，以下内容仅作历史对照；如需撤回原批次，请先撤回对应的更正批次。</span>
            </div>
          ) : null}

          {batch.correctionOf !== undefined || batch.supersededBy !== undefined ? (
            <div className="cph-relation">
              <span className="cph-relation-label">关联批次</span>
              {batch.correctionOf !== undefined ? (
                <span className="cph-relation-item">
                  更正自：
                  {originalTarget !== undefined ? (
                    <button
                      type="button"
                      className="cph-link-btn"
                      onClick={() => onJumpToBatch(originalTarget.id)}
                    >
                      《{originalTarget.title || originalTarget.id}》
                    </button>
                  ) : (
                    <span className="cph-mono">{batch.correctionOf}</span>
                  )}
                  {originalTarget !== undefined ? (
                    <span className="cph-relation-state">（{STATUS_LABEL[originalTarget.status]}）</span>
                  ) : null}
                </span>
              ) : null}
              {batch.supersededBy !== undefined ? (
                <span className="cph-relation-item">
                  已被更正为：
                  {correctionTarget !== undefined ? (
                    <button
                      type="button"
                      className="cph-link-btn"
                      onClick={() => onJumpToBatch(correctionTarget.id)}
                    >
                      《{correctionTarget.title || correctionTarget.id}》
                    </button>
                  ) : (
                    <span className="cph-mono">{batch.supersededBy}</span>
                  )}
                </span>
              ) : null}
            </div>
          ) : null}

          {totals.trimmedCount > 0 ? (
            <p className="cph-detail-note">
              本批次有 {totals.trimmedCount} 名学生的请求变化被 0 下限截断（请求合计 {signedText(totals.requestedTotal)}，
              实际合计 {signedText(totals.appliedTotal)}）；撤回时按实际生效变化（appliedDelta）反向恢复。
            </p>
          ) : null}

          <section className="cph-detail-section" aria-label="学生明细">
            <div className="cph-detail-title">
              <Users size={15} aria-hidden="true" />
              学生明细（{rows.length} 人）
            </div>
            {rows.length === 0 ? (
              <p className="cph-muted">本批次没有学生记录。</p>
            ) : (
              <div className="cph-students">
                <div className="cph-student-head" aria-hidden="true">
                  <span>学生</span>
                  <span>生效规则 / 来源</span>
                  <span className="cph-head-right">请求 → 实际</span>
                </div>
                {rows.map((row, index) => (
                  <StudentRow
                    key={`${row.studentId}-${index}`}
                    row={row}
                    kind={batch.kind}
                    student={studentsById.get(row.studentId)}
                    nameMode={nameMode}
                  />
                ))}
              </div>
            )}
          </section>

          {batch.kind !== 'manual' ? (
            <section className="cph-detail-section" aria-label="导入来源">
              <div className="cph-detail-title">
                <FileSpreadsheet size={15} aria-hidden="true" />
                {batch.kind === 'correction' ? '更正来源' : '导入来源'}
              </div>
              <SourcePanel source={batch.source} />
            </section>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* 撤回确认弹窗（共享 Dialog）                                          */
/* ------------------------------------------------------------------ */

interface UndoDialogProps {
  batch: ScoringBatch;
  preview: UndoPreview;
  nameMode: DisplayNameMode;
  /** 撤回后将被恢复为有效的原批次（仅撤回更正批次且满足 core 恢复条件时） */
  reactivateBatch: ScoringBatch | null;
  undoing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function UndoDialog({
  batch,
  preview,
  nameMode,
  reactivateBatch,
  undoing,
  onCancel,
  onConfirm,
}: UndoDialogProps) {
  const affectedRows = preview.rows.filter((row) => row.exists && row.appliedDelta !== 0);
  const zeroRows = preview.rows.filter((row) => row.exists && row.appliedDelta === 0).length;

  const footer = (
    <>
      <button
        type="button"
        className="cp-btn cp-btn-secondary"
        onClick={onCancel}
        disabled={undoing}
        data-autofocus
      >
        取消
      </button>
      <button
        type="button"
        className="cp-btn cp-btn-danger"
        onClick={onConfirm}
        disabled={undoing}
        aria-busy={undoing ? true : undefined}
      >
        {undoing ? <span className="cp-spinner" aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
        {undoing ? '撤回中…' : '确认撤回'}
      </button>
    </>
  );

  return (
    <Dialog
      open
      title="确认撤回整批"
      onClose={onCancel}
      size="md"
      busy={undoing}
      className="cph-undo-dialog"
      icon={<AlertTriangle size={18} aria-hidden="true" />}
      iconTone="warning"
      footer={footer}
    >
      <div className="cph-undo-sub">
        <KindBadge kind={batch.kind} />
        {isBatchAddBatch(batch) ? <span className="cp-badge cp-badge-info">批量加分</span> : null}
        <span className="cph-undo-title">{batch.title || '（无标题批次）'}</span>
      </div>

      <p className="cph-undo-desc">
        撤回将按<strong>当时实际生效的变化（appliedDelta）</strong>反向恢复学生成长值，而不是按请求变化值。
        {preview.trimmedCount > 0
          ? ` 本批次有 ${preview.trimmedCount} 名学生当时被 0 下限截断，仍按实际变化反向恢复。`
          : ''}
      </p>

      {affectedRows.length > 0 ? (
        <div className="cph-undo-list-wrap">
          <div className="cph-undo-list-head">
            <span>将恢复的学生（{affectedRows.length} 人）</span>
            <span>当前成长值 → 撤回后</span>
          </div>
          <ul className="cph-undo-list">
            {affectedRows.map((row) => {
              const name =
                row.englishName !== ''
                  ? displayName({ englishName: row.englishName, chineseName: row.chineseName }, nameMode)
                  : row.rawName || '未知学生';
              return (
                <li className="cph-undo-row" key={row.studentId}>
                  <span className="cph-undo-name">
                    <strong>{name}</strong>
                    {row.trimmed ? (
                      <span className="cp-badge cp-badge-warning cph-undo-trim">原请求与实发不同</span>
                    ) : null}
                  </span>
                  <span className="cph-undo-growth cp-num">
                    {row.currentGrowth}
                    <span className="cph-delta-arrow" aria-hidden="true">
                      →
                    </span>
                    {row.nextGrowth}
                  </span>
                  <span className={`cph-undo-delta cp-num ${toneClass(row.change)}`}>{signedText(row.change)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="cph-undo-note">
          本批次没有实际改变任何学生的成长值（实际变化均为 0），撤回只会把批次标记为「已撤回」。
        </p>
      )}

      {affectedRows.length > 0 ? (
        <div className="cph-undo-summary">
          <span>预计合计恢复</span>
          <strong className={`cp-num ${toneClass(preview.netChange)}`}>{signedText(preview.netChange)}</strong>
          <span>· 涉及 {affectedRows.length} 名学生</span>
        </div>
      ) : null}

      {affectedRows.length > 0 && zeroRows > 0 ? (
        <p className="cph-undo-note">另有 {zeroRows} 名学生实际变化为 0，不受影响。</p>
      ) : null}
      {preview.missingCount > 0 ? (
        <p className="cph-undo-note">
          有 {preview.missingCount} 名学生的档案已不存在，将不会恢复其成长值。
        </p>
      ) : null}
      {reactivateBatch !== null ? (
        <p className="cph-undo-info">
          <Info size={15} aria-hidden="true" />
          <span>撤回后，原批次《{reactivateBatch.title || reactivateBatch.id}》将恢复为「有效」。</span>
        </p>
      ) : null}

      <div className="cp-banner cp-banner-warning cph-undo-warning">
        <AlertTriangle size={16} aria-hidden="true" />
        <span>
          撤回后<strong>不可反撤回</strong>（如需恢复请重新操作）；历史记录会保留并标记为「已撤回」。
        </span>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 页面                                                                */
/* ------------------------------------------------------------------ */

export default function HistoryPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const lastError = useAppStore((state) => state.lastError);
  const clearError = useAppStore((state) => state.clearError);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();

  const [filters, setFilters] = useState<HistoryFilters>(DEFAULT_FILTERS);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set<string>());
  const [undoTargetId, setUndoTargetId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const undoingRef = useRef(false);

  const classesSorted = useMemo(() => sortClassesForFilter(snapshot?.classes ?? []), [snapshot]);
  const classMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const item of snapshot?.classes ?? []) map.set(item.id, item);
    return map;
  }, [snapshot]);
  const batchesById = useMemo(() => {
    const map = new Map<string, ScoringBatch>();
    for (const batch of snapshot?.batches ?? []) map.set(batch.id, batch);
    return map;
  }, [snapshot]);
  const studentsById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const student of snapshot?.students ?? []) map.set(student.id, student);
    return map;
  }, [snapshot]);

  const allBatches = snapshot?.batches ?? EMPTY_BATCHES;
  const nameMode: DisplayNameMode = snapshot?.settings.displayNameMode ?? 'english';

  const filtered = useMemo(
    () => filterBatches(allBatches, studentsById, filters),
    [allBatches, studentsById, filters],
  );

  const activeFiltering = hasActiveFilters(filters);
  const allFilteredExpanded = filtered.length > 0 && filtered.every((batch) => expanded.has(batch.id));

  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  const toggleBatch = useCallback((batchId: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  }, []);

  const toggleAllExpanded = useCallback(() => {
    setExpanded((previous) => {
      const next = new Set(previous);
      const allOpen = filtered.length > 0 && filtered.every((batch) => next.has(batch.id));
      for (const batch of filtered) {
        if (allOpen) next.delete(batch.id);
        else next.add(batch.id);
      }
      return next;
    });
  }, [filtered]);

  const jumpToBatch = useCallback(
    (targetId: string) => {
      if (snapshot === null) return;
      if (!snapshot.batches.some((batch) => batch.id === targetId)) {
        showToast({ message: '关联批次已不存在', tone: 'warning' });
        return;
      }
      setExpanded((previous) => new Set(previous).add(targetId));
      setFilters((previous) =>
        filterBatches(snapshot.batches, studentsById, previous).some((batch) => batch.id === targetId)
          ? previous
          : DEFAULT_FILTERS,
      );
      setScrollTarget(targetId);
    },
    [snapshot, studentsById, showToast],
  );

  useEffect(() => {
    if (scrollTarget === null) return;
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`history-batch-${scrollTarget}`);
      if (element !== null) {
        const reduce =
          typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        element.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      }
      setScrollTarget(null);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [scrollTarget, filtered]);

  /* ---------- 撤回 ---------- */
  const requestUndo = useCallback((batch: ScoringBatch) => {
    if (batch.status !== 'active') return;
    setUndoTargetId(batch.id);
  }, []);

  const undoBatch = useMemo(
    () => (undoTargetId === null || snapshot === null ? null : snapshot.batches.find((batch) => batch.id === undoTargetId) ?? null),
    [snapshot, undoTargetId],
  );

  useEffect(() => {
    if (undoTargetId === null) return;
    if (undoBatch === null || undoBatch.status !== 'active') setUndoTargetId(null);
  }, [undoTargetId, undoBatch]);

  const undoDialogOpen = undoTargetId !== null && undoBatch !== null && undoBatch.status === 'active';

  const undoPreview = useMemo(
    () => (undoDialogOpen && undoBatch !== null ? buildUndoPreview(undoBatch, studentsById) : null),
    [undoDialogOpen, undoBatch, studentsById],
  );

  const reactivateBatch = useMemo(() => {
    if (!undoDialogOpen || undoBatch === null || undoBatch.kind !== 'correction' || undoBatch.correctionOf === undefined) {
      return null;
    }
    const original = batchesById.get(undoBatch.correctionOf);
    if (original === undefined) return null;
    return original.status === 'superseded' && original.supersededBy === undoBatch.id ? original : null;
  }, [undoDialogOpen, undoBatch, batchesById]);

  const closeUndoDialog = useCallback(() => {
    if (undoingRef.current) return;
    setUndoTargetId(null);
  }, []);

  const confirmUndo = useCallback(async () => {
    if (undoBatch === null || undoingRef.current) return;
    const target = undoBatch;
    undoingRef.current = true;
    setUndoing(true);
    try {
      const result = await dispatch<BatchUndoData>({ type: 'batch.undo', batchId: target.id });
      if (result.ok) {
        const count = result.data.restoredStudentIds.length;
        const parts = [
          `已撤回《${target.title}》，按实际变化恢复 ${count} 名学生的成长值（合计 ${signedText(result.data.restored)}）`,
        ];
        if (result.data.reactivatedBatchId !== undefined) {
          const latest = useAppStore.getState().snapshot;
          const reactivated = latest?.batches.find((batch) => batch.id === result.data.reactivatedBatchId);
          parts.push(`原批次${reactivated ? `《${reactivated.title}》` : ''}已恢复为「有效」`);
        }
        showToast({ message: parts.join('；'), tone: 'success', durationMs: 5200 });
        setUndoTargetId(null);
      } else {
        showToast({ message: `撤回失败：${result.message}`, tone: 'error', durationMs: 5200 });
        if (result.code === 'BATCH_SUPERSEDED' || result.code === 'BATCH_UNDONE' || result.code === 'BATCH_NOT_FOUND') {
          setUndoTargetId(null);
        }
      }
    } catch (error) {
      showToast({
        message: `撤回失败：${error instanceof Error ? error.message : String(error)}`,
        tone: 'error',
        durationMs: 5200,
      });
    } finally {
      undoingRef.current = false;
      setUndoing(false);
    }
  }, [dispatch, showToast, undoBatch]);

  /* ---------- 导出 ---------- */
  const handleExport = useCallback(async () => {
    if (exporting) return;
    if (filtered.length === 0) {
      showToast({ message: '当前筛选条件下没有可导出的记录', tone: 'warning' });
      return;
    }
    setExporting(true);
    try {
      const result = await exportBatchesToXlsx({
        batches: filtered,
        classes: classesSorted,
        students: snapshot?.students ?? [],
        classFilter: filters.classId,
      });
      showToast({
        message: `已导出 ${result.batchCount} 个批次、${result.studentRowCount} 条学生明细：${result.fileName}`,
        tone: 'success',
        durationMs: 5200,
      });
    } catch (error) {
      showToast({
        message: `导出失败：${error instanceof Error ? error.message : String(error)}`,
        tone: 'error',
        durationMs: 5200,
      });
    } finally {
      setExporting(false);
    }
  }, [classesSorted, exporting, filtered, filters.classId, showToast, snapshot]);

  /* ---------- 加载态 ---------- */
  if (snapshot === null) {
    return (
      <div className="cp-card cph-loading" role="status" aria-live="polite" aria-busy="true">
        <span className="cp-sr-only">正在载入评价历史…</span>
        <div className="cp-skeleton cph-skel cph-skel-title" aria-hidden="true" />
        <div className="cp-skeleton cph-skel cph-skel-row" aria-hidden="true" />
        <div className="cp-skeleton cph-skel cph-skel-row" aria-hidden="true" />
      </div>
    );
  }

  const emptyPage = allBatches.length === 0 && !activeFiltering;

  return (
    <div className="cph-page">
      {lastError !== null ? (
        <div className="cp-banner cp-banner-danger" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span style={{ flex: '1 1 auto' }}>{lastError}</span>
          <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={clearError}>
            <X size={15} aria-hidden="true" />
            知道了
          </button>
        </div>
      ) : null}

      <div className="cp-page-header">
        <div>
          <h2>评价历史</h2>
          <p>按批次核对加减分；展开看明细，必要时整批撤回。</p>
        </div>
        {!emptyPage ? (
          <div className="cp-page-header-actions cph-header-actions">
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              onClick={() => void handleExport()}
              disabled={exporting}
              aria-busy={exporting ? true : undefined}
              title={
                filtered.length === 0
                  ? '当前筛选条件下没有可导出的记录'
                  : `按当前筛选结果导出 ${filtered.length} 个批次（含批次汇总与学生明细两个 sheet）`
              }
            >
              {exporting ? (
                <span className="cp-spinner" aria-hidden="true" />
              ) : (
                <Download size={16} aria-hidden="true" />
              )}
              {exporting ? '导出中…' : `导出 XLSX（${filtered.length}）`}
            </button>
          </div>
        ) : null}
      </div>

      {emptyPage ? (
        <section className="cp-card cp-empty cph-empty" aria-label="暂无评价记录">
          <div className="cp-empty-icon" aria-hidden="true">
            <History size={22} />
          </div>
          <h3>暂无记录</h3>
          <p>还没有任何记录。去「加减分」或「批量导入」记一次，批次会显示在这里，可展开核对并整批撤回。</p>
          <div className="cp-empty-actions">
            <Link to="/score" className="cp-btn cp-btn-primary">
              <Sparkles size={16} aria-hidden="true" />
              去加减分
            </Link>
            <Link to="/import" className="cp-btn cp-btn-secondary">
              <FileSpreadsheet size={16} aria-hidden="true" />
              去批量导入
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="cp-card cph-filters" aria-label="筛选评价记录">
            <div className="cph-filter-row cph-filter-row--primary">
              <label className="cph-field">
                <span>班级</span>
                <select
                  className="cp-select"
                  value={filters.classId}
                  onChange={(event) => setFilters((previous) => ({ ...previous, classId: event.target.value }))}
                >
                  <option value="all">全部班级</option>
                  {classesSorted.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.archived === true ? '（已归档）' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="cph-field">
                <span>类型</span>
                <select
                  className="cp-select"
                  value={filters.kind}
                  onChange={(event) =>
                    setFilters((previous) => ({ ...previous, kind: event.target.value as HistoryFilters['kind'] }))
                  }
                >
                  <option value="all">全部类型</option>
                  <option value="manual">手动</option>
                  <option value="import">导入</option>
                  <option value="correction">更正</option>
                </select>
              </label>

              <label className="cph-field">
                <span>状态</span>
                <select
                  className="cp-select"
                  value={filters.status}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      status: event.target.value as HistoryFilters['status'],
                    }))
                  }
                >
                  <option value="all">全部状态</option>
                  <option value="active">有效</option>
                  <option value="undone">已撤回</option>
                  <option value="superseded">已更正</option>
                </select>
              </label>

              <div className="cph-field cph-field-search">
                <label className="cph-field-label" htmlFor="cph-search-input">
                  搜索
                </label>
                <div className="cp-search-box">
                  <Search size={17} className="cp-search-icon" aria-hidden="true" />
                  <input
                    id="cph-search-input"
                    type="search"
                    className="cp-input cp-search-input cph-search-input"
                    placeholder="英文名、中文名、课次/备注或批次标题"
                    value={filters.search}
                    onChange={(event) => setFilters((previous) => ({ ...previous, search: event.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {filters.search !== '' ? (
                    <button
                      type="button"
                      className="cp-search-clear"
                      aria-label="清空搜索"
                      title="清空搜索"
                      onClick={() => setFilters((previous) => ({ ...previous, search: '' }))}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="cph-filter-row cph-filter-row--secondary">
              <label className="cph-field">
                <span>开始日期</span>
                <input
                  type="date"
                  className="cp-input"
                  value={filters.startDate}
                  max={filters.endDate !== '' ? filters.endDate : undefined}
                  onChange={(event) => setFilters((previous) => ({ ...previous, startDate: event.target.value }))}
                />
              </label>

              <label className="cph-field">
                <span>结束日期</span>
                <input
                  type="date"
                  className="cp-input"
                  value={filters.endDate}
                  min={filters.startDate !== '' ? filters.startDate : undefined}
                  onChange={(event) => setFilters((previous) => ({ ...previous, endDate: event.target.value }))}
                />
              </label>

              <div className="cph-filter-meta">
                <span className="cph-filter-count" role="status" aria-live="polite">
                  共 {allBatches.length} 条记录 · 当前筛选 <strong>{filtered.length}</strong> 条
                  {activeFiltering ? ' · 已启用筛选' : ''}
                </span>
                <div className="cph-filter-actions">
                  {filtered.length > 0 ? (
                    <button
                      type="button"
                      className="cp-btn cp-btn-ghost cp-btn-sm is-accent"
                      onClick={toggleAllExpanded}
                    >
                      {allFilteredExpanded ? (
                        <ChevronUp size={15} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={15} aria-hidden="true" />
                      )}
                      {allFilteredExpanded ? '全部收起' : '全部展开'}
                    </button>
                  ) : null}
                  {activeFiltering ? (
                    <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={resetFilters}>
                      <RotateCcw size={15} aria-hidden="true" />
                      清空筛选
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          {filtered.length === 0 ? (
            <section className="cp-empty cph-empty cph-empty--filtered" aria-label="没有符合筛选条件的记录">
              <div className="cp-empty-icon" aria-hidden="true">
                <Search size={22} />
              </div>
              <h3>没有符合筛选条件的记录</h3>
              <p>试试放宽筛选条件，或清空筛选查看全部 {allBatches.length} 条记录。</p>
              <div className="cp-empty-actions">
                <button type="button" className="cp-btn cp-btn-secondary" onClick={resetFilters}>
                  <RotateCcw size={16} aria-hidden="true" />
                  清空筛选
                </button>
              </div>
            </section>
          ) : (
            <div className="cph-list" aria-label="批次列表">
              {filtered.map((batch) => (
                <BatchCard
                  key={batch.id}
                  batch={batch}
                  className={classMap.get(batch.classId)?.name ?? '未知班级'}
                  batchesById={batchesById}
                  studentsById={studentsById}
                  nameMode={nameMode}
                  open={expanded.has(batch.id)}
                  onToggle={toggleBatch}
                  onRequestUndo={requestUndo}
                  onJumpToBatch={jumpToBatch}
                />
              ))}
            </div>
          )}
        </>
      )}

      {undoDialogOpen && undoBatch !== null && undoPreview !== null ? (
        <UndoDialog
          batch={undoBatch}
          preview={undoPreview}
          nameMode={nameMode}
          reactivateBatch={reactivateBatch}
          undoing={undoing}
          onCancel={closeUndoDialog}
          onConfirm={() => void confirmUndo()}
        />
      ) : null}
    </div>
  );
}
