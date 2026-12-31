/**
 * 自定义分值弹窗：分值（−50..+50 非 0 整数，快捷 ±1 ±2 ±3）+ 原因（可选）+ 已选学生列表与结果预览。
 * 弹窗本身就是确认步骤：确认后由父组件 dispatch score.custom。
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Student } from '@class-pets/core';
import { signedText } from '../../lib/format';
import { Dialog } from '../../components/Dialog';
import { ScorePreviewList } from './ScorePreviewList';
import { buildScorePreview, parsePointsInput } from './scoringUtils';
import './scoring.css';

const QUICK_POINTS = [1, 2, 3, -1, -2, -3] as const;
const REASON_MAX = 100;

export interface CustomScoreDialogProps {
  open: boolean;
  students: Student[];
  thresholds: readonly number[];
  nameOf: (student: Student) => string;
  busy: boolean;
  /** 来自 core 的错误信息 */
  error: string | null;
  onClose: () => void;
  onSubmit: (points: number, reason: string) => void;
}

export function CustomScoreDialog({
  open,
  students,
  thresholds,
  nameOf,
  busy,
  error,
  onClose,
  onSubmit,
}: CustomScoreDialogProps) {
  const formId = useId();
  const [pointsText, setPointsText] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPointsText('');
    setReason('');
    setTouched(false);
  }, [open]);

  const parsed = parsePointsInput(pointsText);
  const reasonLength = reason.trim().length;
  const reasonTooLong = reasonLength > REASON_MAX;
  const preview = parsed.value !== null ? buildScorePreview(students, parsed.value, thresholds) : null;
  const showPointsError = (touched || pointsText.trim() !== '') && parsed.error !== null;
  const canSubmit = parsed.value !== null && !reasonTooLong && !busy && students.length > 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setTouched(true);
    if (!canSubmit || parsed.value === null) return;
    onSubmit(parsed.value, reason.trim());
  }

  function pickQuick(value: number): void {
    setPointsText(signedText(value));
    setTouched(true);
  }

  const submitLabel = `确认（${students.length} 人）`;

  return (
    <Dialog
      open={open}
      title="自定义分值"
      description="给已选学生统一加 / 减一个自定义分值（−50 到 +50 的非 0 整数），原因可选；计入评价历史，可随时撤销。"
      onClose={onClose}
      size="sm"
      busy={busy}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button
            type="submit"
            form={formId}
            className="cp-btn cp-btn-primary"
            disabled={!canSubmit}
            aria-busy={busy || undefined}
          >
            {busy ? (
              <>
                <span className="cp-spinner" aria-hidden="true" />
                提交中…
              </>
            ) : (
              submitLabel
            )}
          </button>
        </>
      }
    >
      <form id={formId} className="cp-form-stack" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="cp-form-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="cp-field">
          <label className="cp-field-label" htmlFor={`${formId}-points`}>
            分值 <span className="cp-required">*</span>
          </label>
          <input
            id={`${formId}-points`}
            type="text"
            className="cp-input cp-custom-points-input"
            value={pointsText}
            onChange={(event) => {
              setPointsText(event.target.value);
              setTouched(true);
            }}
            placeholder="例如 +3 或 −2（−50..+50，不能为 0）"
            autoComplete="off"
            inputMode="text"
            aria-invalid={showPointsError || undefined}
            data-autofocus
            disabled={busy}
          />
          <div className="cp-custom-quick" role="group" aria-label="快捷分值">
            {QUICK_POINTS.map((value) => {
              const active = parsed.value === value && pointsText.trim() !== '';
              return (
                <button
                  key={value}
                  type="button"
                  className={`cp-custom-quick-btn ${value > 0 ? 'is-add' : 'is-deduct'}${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => pickQuick(value)}
                  disabled={busy}
                >
                  {signedText(value)}
                </button>
              );
            })}
          </div>
          {showPointsError ? (
            <p className="cp-custom-error" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              {parsed.error}
            </p>
          ) : (
            <span className="cp-field-hint">
              正数加分、负数扣分；成长值最低为 0，扣分不会变成负数，等级可降级。
            </span>
          )}
        </div>

        <div className="cp-field">
          <label className="cp-field-label" htmlFor={`${formId}-reason`}>
            原因 <span className="cp-field-optional">（可选，最多 {REASON_MAX} 字）</span>
          </label>
          <input
            id={`${formId}-reason`}
            type="text"
            className="cp-input"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="例如：课堂积极发言 / 帮助同学"
            autoComplete="off"
            maxLength={REASON_MAX + 20}
            aria-invalid={reasonTooLong || undefined}
            disabled={busy}
          />
          <div className="cp-custom-reason-foot">
            {reasonTooLong ? (
              <p className="cp-custom-error" role="alert">
                <AlertTriangle size={14} aria-hidden="true" />
                原因不能超过 {REASON_MAX} 个字符（当前 {reasonLength} 个）
              </p>
            ) : (
              <span className="cp-field-hint">不填时在评价历史中显示为「自定义分值」。</span>
            )}
            <span className={`cp-custom-counter${reasonTooLong ? ' is-over' : ''}`}>
              {reasonLength}/{REASON_MAX}
            </span>
          </div>
        </div>

        <div className="cp-custom-section-head">
          <span>
            已选学生 <strong>{students.length}</strong> 人
          </span>
          {parsed.value !== null ? (
            <span className={`cp-score-points-tag ${parsed.value > 0 ? 'is-add' : 'is-deduct'}`}>
              每人 {signedText(parsed.value)}
            </span>
          ) : null}
        </div>

        {preview ? (
          <ScorePreviewList preview={preview} nameOf={nameOf} />
        ) : (
          <div className="cp-name-chip-list" aria-label="已选学生">
            {students.map((student) => (
              <span className="cp-name-chip" key={student.id}>
                {nameOf(student)}
                <em>成长值 {student.growth}</em>
              </span>
            ))}
          </div>
        )}
      </form>
    </Dialog>
  );
}
