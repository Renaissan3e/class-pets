/**
 * 「开启新学期」向导（两步弹窗，共享 Dialog 底座；docs/ui-redesign-plan.md E.7）：
 *  Step 1 确认变更：保留 / 清零 / 归档 三类清单 + 当前学期摘要；
 *  Step 2 填写新学期名称（默认「当前学期名（新学期）」）与开始日期（默认今天 YYYY-MM-DD），
 *         强制勾选「我已知晓成长值将清零，旧学期会归档」。
 * 确认时：先 store.backupNow('before-term-reset') → dispatch({ type: 'term.startNew', name, startedAt })。
 * 备份失败或命令失败都会中止并显示错误；成功后 toast 结果摘要并关闭。
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eraser,
  ShieldCheck,
} from 'lucide-react';
import type { TermStartNewData } from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { formatLocalDate } from '../../lib/context';
import { useAppStore } from '../../store/appStore';
import { TermModal } from './Modal';

export interface NewTermWizardProps {
  onClose: () => void;
}

function isValidLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function NewTermWizard({ onClose }: NewTermWizardProps) {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const backupNow = useAppStore((state) => state.backupNow);
  const { showToast } = useToast();

  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(() => (snapshot ? `${snapshot.term.name}（新学期）` : '新学期'));
  const [startedAt, setStartedAt] = useState(() => formatLocalDate());
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // 切到第 2 步时把焦点移到新学期名称输入框（Dialog 只在打开时自动聚焦一次）
  useEffect(() => {
    if (step !== 2) return undefined;
    const timer = window.setTimeout(() => nameInputRef.current?.focus({ preventScroll: true }), 40);
    return () => window.clearTimeout(timer);
  }, [step]);

  if (snapshot === null) return null;

  const term = snapshot.term;
  const thresholds = snapshot.settings.levelThresholds;
  const activeClassCount = snapshot.classes.filter((item) => item.archived !== true).length;
  const archivedClassCount = snapshot.classes.length - activeClassCount;
  const activeStudentCount = snapshot.students.filter((student) => student.active).length;
  const totalGrowth = snapshot.students.reduce((sum, student) => sum + student.growth, 0);
  const growthStudents = snapshot.students.filter((student) => student.growth > 0).length;
  const activeBatchCount = snapshot.batches.filter((batch) => batch.status === 'active').length;
  const undoneBatchCount = snapshot.batches.filter((batch) => batch.status === 'undone').length;
  const supersededBatchCount = snapshot.batches.filter((batch) => batch.status === 'superseded').length;

  const trimmedName = name.trim().replace(/\s+/g, ' ');
  const nameValid = trimmedName !== '';
  const dateValid = isValidLocalDate(startedAt);
  const canSubmit = nameValid && dateValid && ack && !busy;

  async function handleConfirm(event?: FormEvent<HTMLFormElement>): Promise<void> {
    event?.preventDefault();
    if (busy) return;
    setError(null);
    if (!nameValid) {
      setError('请填写新学期名称（不能为空白）');
      return;
    }
    if (!dateValid) {
      setError('开始日期格式应为 YYYY-MM-DD 且为有效日期');
      return;
    }
    if (!ack) {
      setError('请先勾选「我已知晓成长值将清零，旧学期会归档」');
      return;
    }

    setBusy(true);
    try {
      // 1) 先自动本机备份（失败则中止，避免不可逆误操作）
      const backup = await backupNow('before-term-reset', '开启新学期前自动备份');
      if (backup === null) {
        setError('自动备份失败，已取消开启新学期。请检查浏览器存储空间后重试。');
        return;
      }
      // 2) 执行 term.startNew
      const result = await dispatch<TermStartNewData>({
        type: 'term.startNew',
        name: trimmedName,
        startedAt,
      });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({
        message: `已开启新学期「${trimmedName}」：旧学期「${term.name}」已归档（${result.data.archivedBatchCount} 个批次），${result.data.resetStudentCount} 名学生成长值清零；开启前已自动备份`,
        tone: 'success',
        durationMs: 7000,
      });
      onClose();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(`开启新学期失败：${message}`);
      showToast({ message: `开启新学期失败：${message}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const footer =
    step === 1 ? (
      <>
        <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
          取消
        </button>
        <button
          type="button"
          className="cp-btn cp-btn-primary"
          data-autofocus
          onClick={() => {
            setError(null);
            setStep(2);
          }}
        >
          下一步：填写新学期信息
        </button>
      </>
    ) : (
      <>
        <button
          type="button"
          className="cp-btn cp-btn-secondary"
          disabled={busy}
          onClick={() => {
            setError(null);
            setStep(1);
          }}
        >
          上一步
        </button>
        <button
          type="submit"
          form="cp-term-wizard-form"
          className="cp-btn cp-btn-danger"
          disabled={!canSubmit}
          aria-busy={busy}
        >
          {busy ? <span className="cp-spinner" aria-hidden="true" /> : null}
          {busy ? '正在归档…' : '确认开启新学期'}
        </button>
      </>
    );

  return (
    <TermModal
      open
      onClose={onClose}
      busy={busy}
      size="xl"
      title="开启新学期"
      subtitle={`第 ${step}/2 步 · ${step === 1 ? '确认变更内容' : '填写新学期信息并确认'}`}
      footer={footer}
    >
      {error !== null ? (
        <div className="cp-form-error" role="alert">
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="cp-term-wizard">
          <div className="cp-term-wizard-summary">
            <div>
              <span>当前学期</span>
              <strong>{term.name}</strong>
            </div>
            <div>
              <span>开始日期</span>
              <strong className="cp-num">{term.startedAt}</strong>
            </div>
            <div>
              <span>班级（在读 / 已归档）</span>
              <strong className="cp-num">
                {activeClassCount} / {archivedClassCount}
              </strong>
            </div>
            <div>
              <span>学生（在读 / 全部）</span>
              <strong className="cp-num">
                {activeStudentCount} / {snapshot.students.length}
              </strong>
            </div>
            <div>
              <span>本学期批次（有效 / 全部）</span>
              <strong className="cp-num">
                {activeBatchCount} / {snapshot.batches.length}
              </strong>
            </div>
            <div>
              <span>成长值合计</span>
              <strong className="cp-num">{totalGrowth}</strong>
            </div>
          </div>

          <div className="cp-term-wizard-grid">
            <section className="cp-term-wizard-card is-keep" aria-label="保留内容">
              <header>
                <CheckCircle2 size={16} aria-hidden="true" />
                <h4>保留（原样带入新学期）</h4>
              </header>
              <ul>
                <li>
                  班级 <b>{activeClassCount}</b> 个（含已归档 {archivedClassCount} 个）
                </li>
                <li>
                  学生名单（英文名 / 中文名 / 学号）<b>{snapshot.students.length}</b> 人
                </li>
                <li>宠物选择（petId）与排序</li>
                <li>
                  规则库 <b>{snapshot.rules.length}</b> 条（含启停状态与分值）
                </li>
                <li>
                  图片标注 <b>{snapshot.imageLibrary.length}</b> 条
                </li>
                <li>
                  成长曲线 <code>[{thresholds.join(', ')}]</code>
                </li>
                <li>显示名、大屏轮询与 PIN 等设置</li>
              </ul>
            </section>

            <section className="cp-term-wizard-card is-reset" aria-label="清零内容">
              <header>
                <Eraser size={16} aria-hidden="true" />
                <h4>清零（回到起点）</h4>
              </header>
              <ul>
                <li>
                  所有学生成长值 <code>growth = 0</code> → 回到 <b>Lv.1</b>
                </li>
                <li>
                  当前有成长值的学生 <b>{growthStudents}</b> 人会被清零
                </li>
                <li>本学期批次从新学期重新累计</li>
                <li>宠物种类、班级、名单、规则与设置不变</li>
              </ul>
            </section>

            <section className="cp-term-wizard-card is-archive" aria-label="归档内容">
              <header>
                <Archive size={16} aria-hidden="true" />
                <h4>归档（旧学期完整保留）</h4>
              </header>
              <ul>
                <li>
                  当前学期全部批次 <b>{snapshot.batches.length}</b> 个
                  <span className="cp-term-muted">
                    （有效 {activeBatchCount} · 已撤回 {undoneBatchCount} · 已更正 {supersededBatchCount}）
                  </span>
                </li>
                <li>学生最终成长值、宠物与等级（按当前成长曲线）</li>
                <li>规则库、图片标注、成长曲线快照</li>
                <li>归档后可在本页查看、导出 JSON / XLSX 或删除</li>
              </ul>
            </section>
          </div>

          <div className="cp-term-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              点击「下一步」后填写新学期名称与开始日期；确认时会先自动创建本机备份（原因 <code>before-term-reset</code>），再执行归档与清零。数据仅保存在本机浏览器，归档也保存在本机。
            </span>
          </div>
        </div>
      ) : (
        <form id="cp-term-wizard-form" className="cp-term-wizard-form" onSubmit={(event) => void handleConfirm(event)} noValidate>
          <div className="cp-term-wizard-form-grid">
            <div className="cp-field">
              <label className="cp-field-label" htmlFor="cp-term-new-name">
                新学期名称 <span className="cp-required" aria-hidden="true">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="cp-term-new-name"
                className="cp-input"
                type="text"
                value={name}
                maxLength={40}
                placeholder="例：2027 春季学期"
                autoComplete="off"
                data-autofocus
                disabled={busy}
                aria-invalid={!nameValid}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
              />
              {nameValid ? (
                <span className="cp-field-hint">将作为新学期名称显示在总览、大屏与导出文件中（首尾空白会被去除）。</span>
              ) : (
                <span className="cp-field-error" role="alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  新学期名称不能为空
                </span>
              )}
            </div>

            <div className="cp-field">
              <label className="cp-field-label" htmlFor="cp-term-new-date">
                开始日期 <span className="cp-required" aria-hidden="true">*</span>
              </label>
              <input
                id="cp-term-new-date"
                className="cp-input cp-term-date-input"
                type="date"
                value={startedAt}
                disabled={busy}
                aria-invalid={!dateValid}
                onChange={(event) => {
                  setStartedAt(event.target.value);
                  setError(null);
                }}
              />
              {dateValid ? (
                <span className="cp-field-hint">旧学期归档的结束日期（endedAt）也会记为该日期。</span>
              ) : (
                <span className="cp-field-error" role="alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  请选择有效的开始日期（YYYY-MM-DD）
                </span>
              )}
            </div>
          </div>

          <div className="cp-term-wizard-preview">
            <span className="cp-term-badge is-archive">归档</span>
            <span>
              旧学期「<strong>{term.name}</strong>」({term.startedAt} ~ {startedAt || '—'})：{snapshot.batches.length} 个批次、
              {snapshot.students.length} 名学生最终成长值（合计 {totalGrowth}）
            </span>
            <span className="cp-term-badge is-keep">新学期</span>
            <span>
              「<strong>{trimmedName || '（未填写）'}</strong>」自 {startedAt || '—'} 开始：{snapshot.students.length} 名学生成长值清零，保留班级、宠物与规则。
            </span>
          </div>

          <div className="cp-banner cp-banner-warning cp-term-warning" role="note">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>
              确认后会先自动创建本机备份（<code>before-term-reset</code>），随后成长值立即清零、当前学期批次全部转入归档。归档不可修改，只能查看、导出或删除（删除前也会自动备份）。
            </span>
          </div>

          <label className="cp-term-ack">
            <input
              type="checkbox"
              checked={ack}
              disabled={busy}
              onChange={(event) => {
                setAck(event.target.checked);
                setError(null);
              }}
            />
            <span>
              <strong>我已知晓成长值将清零，旧学期会归档</strong>
              <span className="cp-field-hint">必须勾选后才能开启新学期。</span>
            </span>
          </label>
        </form>
      )}
    </TermModal>
  );
}
