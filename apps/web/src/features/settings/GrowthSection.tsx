/**
 * 设置 → 成长曲线（docs/ui-redesign-plan.md E.9）：
 * 8 级阈值（Lv.1 固定 0），严格递增整数校验、每级增量、保存 settings.update { levelThresholds }、
 * 恢复默认 [0,3,8,14,21,29,37,46]。表格复用共享 .cp-table / .cp-input / .cp-badge 原语。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, Save, TrendingUp } from 'lucide-react';
import { DEFAULT_LEVEL_THRESHOLDS, levelOf } from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';

const LEVEL_LABELS = ['Lv.1', 'Lv.2', 'Lv.3', 'Lv.4', 'Lv.5', 'Lv.6', 'Lv.7', 'Lv.8'];
const DEFAULT_KEY = DEFAULT_LEVEL_THRESHOLDS.join(',');

interface ParsedCurve {
  values: (number | null)[];
  errors: (string | null)[];
  valid: boolean;
  increments: (number | null)[];
}

function parseCurve(inputs: string[]): ParsedCurve {
  const values: (number | null)[] = [0];
  const errors: (string | null)[] = [null];
  for (let i = 1; i < LEVEL_LABELS.length; i += 1) {
    const raw = (inputs[i] ?? '').trim();
    if (raw === '') {
      values.push(null);
      errors.push('请填写阈值');
      continue;
    }
    if (!/^\d+$/.test(raw)) {
      values.push(null);
      errors.push('须为非负整数');
      continue;
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
      values.push(null);
      errors.push('数值过大');
      continue;
    }
    const previous = values[i - 1];
    if (previous !== null && previous !== undefined && value <= previous) {
      values.push(value);
      errors.push(`须大于 ${LEVEL_LABELS[i - 1]} 的阈值 ${previous}`);
      continue;
    }
    values.push(value);
    errors.push(null);
  }
  const valid = errors.every((item) => item === null);
  const increments: (number | null)[] = [null];
  for (let i = 1; i < LEVEL_LABELS.length; i += 1) {
    const current = values[i];
    const previous = values[i - 1];
    increments.push(
      valid && current !== null && current !== undefined && previous !== null && previous !== undefined
        ? current - previous
        : null,
    );
  }
  return { values, errors, valid, increments };
}

export function GrowthSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const saved = snapshot?.settings.levelThresholds ?? [...DEFAULT_LEVEL_THRESHOLDS];
  const savedKey = saved.join(',');
  const [inputs, setInputs] = useState<string[]>(() => saved.map((value) => String(value)));
  const lastSavedRef = useRef(savedKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (lastSavedRef.current !== savedKey) {
      lastSavedRef.current = savedKey;
      setInputs(saved.map((value) => String(value)));
    }
  }, [savedKey, saved]);

  const parsed = useMemo(() => parseCurve(inputs), [inputs]);
  const dirty = inputs.map((item) => item.trim()).join(',') !== savedKey;
  const inputsAreDefault = inputs.map((item) => item.trim()).join(',') === DEFAULT_KEY;
  const isDefaultSaved = savedKey === DEFAULT_KEY;

  const stats = useMemo(() => {
    if (!snapshot) return { students: 0, totalGrowth: 0, average: 0, maxCount: 0, activeBatches: 0 };
    const thresholds = snapshot.settings.levelThresholds;
    const students = snapshot.students.filter((student) => student.active);
    const totalGrowth = students.reduce((sum, student) => sum + student.growth, 0);
    return {
      students: students.length,
      totalGrowth,
      average: students.length === 0 ? 0 : Math.round((totalGrowth / students.length) * 10) / 10,
      maxCount: students.filter((student) => levelOf(student.growth, thresholds) === thresholds.length).length,
      activeBatches: snapshot.batches.filter((batch) => batch.status === 'active').length,
    };
  }, [snapshot]);

  if (!snapshot) return null;

  function updateAt(index: number, value: string): void {
    setInputs((current) => current.map((item, i) => (i === index ? value : item)));
    setError(null);
  }

  async function handleSave(): Promise<void> {
    if (busy) return;
    setError(null);
    if (!parsed.valid) {
      setError('成长曲线不合法：请修正标红的阈值（8 个严格递增的非负整数，Lv.1 固定为 0）');
      return;
    }
    const thresholds = parsed.values.map((value) => value as number);
    setBusy(true);
    try {
      const result = await dispatch({ type: 'settings.update', patch: { levelThresholds: thresholds } });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: `成长曲线已保存：满级阈值 ${thresholds[thresholds.length - 1]}`, tone: 'success' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      showToast({ message: `保存成长曲线失败：${message}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreDefaults(): Promise<void> {
    if (busy) return;
    setError(null);
    const defaults = [...DEFAULT_LEVEL_THRESHOLDS];
    if (isDefaultSaved) {
      setInputs(defaults.map((value) => String(value)));
      showToast({ message: '已填入默认成长曲线 [0, 3, 8, 14, 21, 29, 37, 46]', tone: 'info' });
      return;
    }
    setBusy(true);
    try {
      const result = await dispatch({ type: 'settings.update', patch: { levelThresholds: defaults } });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: '已恢复默认成长曲线 [0, 3, 8, 14, 21, 29, 37, 46]', tone: 'success' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      showToast({ message: `恢复默认失败：${message}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const statusText = !parsed.valid
    ? '当前输入不合法，修正后才能保存（阈值须为严格递增的非负整数）。'
    : !dirty
      ? '当前输入与已保存的成长曲线一致。'
      : '有未保存修改；保存后大屏、总览与加减分立即按新曲线显示等级。';

  return (
    <div className="cp-set-stack">
      <section className="cp-card cp-set-card" aria-label="成长曲线编辑">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <TrendingUp size={18} aria-hidden="true" />
              成长曲线（8 级）
            </h3>
            <p className="cp-set-card-desc">
              成长值所在区间决定等级，实时重算，不落库。当前生效：
              <code className="cp-set-code">[{saved.join(', ')}]</code>
            </p>
          </div>
          {dirty ? <span className="cp-badge cp-badge-warning">有未保存修改</span> : null}
        </div>

        {error !== null ? (
          <div className="cp-form-error cp-set-alert" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="cp-table-wrap cp-set-table-wrap">
          <table className="cp-table cp-set-growth-table">
            <thead>
              <tr>
                <th scope="col">等级</th>
                <th scope="col">累计成长值下限（阈值）</th>
                <th scope="col">本级所需增量</th>
                <th scope="col">说明</th>
              </tr>
            </thead>
            <tbody>
              {LEVEL_LABELS.map((label, index) => {
                const isFirst = index === 0;
                const fieldError = parsed.errors[index];
                const hasError = fieldError !== null && fieldError !== undefined;
                const increment = parsed.increments[index];
                return (
                  <tr key={label} className={hasError ? 'has-error' : ''}>
                    <th scope="row">
                      <span className={`cp-set-level-pill is-lv${index + 1}`}>{label}</span>
                    </th>
                    <td>
                      {isFirst ? (
                        <span className="cp-set-fixed-zero">
                          <strong className="cp-num">0</strong>
                          <span className="cp-field-hint">固定（最低成长值 0）</span>
                        </span>
                      ) : (
                        <div className="cp-set-threshold-cell">
                          <input
                            className="cp-input cp-set-threshold-input"
                            type="text"
                            inputMode="numeric"
                            value={inputs[index] ?? ''}
                            aria-label={`${label} 阈值`}
                            aria-invalid={hasError}
                            autoComplete="off"
                            onChange={(event) => updateAt(index, event.target.value)}
                          />
                          {hasError ? (
                            <span className="cp-field-error" role="alert">
                              <AlertCircle size={13} aria-hidden="true" />
                              {fieldError}
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td>
                      {isFirst ? (
                        <span className="cp-set-dash">—</span>
                      ) : increment !== null && increment !== undefined ? (
                        <span className="cp-badge cp-badge-neutral cp-set-increment">+{increment}</span>
                      ) : (
                        <span className="cp-set-dash">—</span>
                      )}
                    </td>
                    <td>
                      <span className="cp-set-growth-desc">
                        {isFirst
                          ? 'Lv.1 起点；成长值最低 0，扣分不会低于 0'
                          : increment !== null && increment !== undefined
                            ? `${LEVEL_LABELS[index - 1]} → ${label}`
                            : '等待合法阈值后显示增量'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="cp-set-table-foot">
          <div className="cp-set-toolbar-actions">
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={busy || (isDefaultSaved && inputsAreDefault)}
              onClick={() => void handleRestoreDefaults()}
            >
              <RotateCcw size={15} aria-hidden="true" />
              恢复默认 [0, 3, 8, 14, 21, 29, 37, 46]
            </button>
            <button
              type="button"
              className="cp-btn cp-btn-primary cp-btn-sm"
              disabled={busy || !parsed.valid || !dirty}
              aria-busy={busy}
              onClick={() => void handleSave()}
            >
              {busy ? <span className="cp-spinner" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
              {busy ? '正在保存…' : '保存成长曲线'}
            </button>
          </div>
          <p className={parsed.valid ? 'cp-helper' : 'cp-field-error cp-set-table-status'}>{statusText}</p>
        </div>
      </section>

      <section className="cp-card cp-set-card" aria-label="成长曲线说明">
        <h3 className="cp-set-subtitle">口径说明</h3>
        <ul className="cp-set-explain-list">
          <li>
            <strong>净成长值</strong>：加分 − 扣分，整数，最低 0；扣分可降级（例如 Lv.4 扣到 Lv.3 甚至 Lv.1）。
          </li>
          <li>
            <strong>满级 46 默认约对应一学期</strong>：默认曲线 [0, 3, 8, 14, 21, 29, 37, 46] 按每周 +2～3 分、约 15–16 次课的节奏设计。
          </li>
          <li>
            <strong>修改即时生效</strong>：等级由成长值实时计算，修改阈值不会改写学生成长值或历史批次；保存后大屏、总览、图鉴的等级立即按新曲线显示。
          </li>
          <li>
            <strong>校验规则</strong>：长度 8、首项固定 0、严格递增的非负整数；任一字段非法则整条曲线不会保存。
          </li>
          <li>若部分学生长期停留在 Lv.1，可适当调低前几级阈值（例如 Lv.2 改为 2）。</li>
        </ul>
        <div className="cp-set-stat-row">
          <div className="cp-set-stat">
            <span>在读学生</span>
            <strong className="cp-num">{stats.students}</strong>
          </div>
          <div className="cp-set-stat">
            <span>成长值合计</span>
            <strong className="cp-num">{stats.totalGrowth}</strong>
          </div>
          <div className="cp-set-stat">
            <span>平均成长值</span>
            <strong className="cp-num">{stats.average}</strong>
          </div>
          <div className="cp-set-stat">
            <span>满级人数（按当前生效曲线）</span>
            <strong className="cp-num">
              {stats.maxCount} / {stats.students}
            </strong>
          </div>
          <div className="cp-set-stat">
            <span>本学期有效批次</span>
            <strong className="cp-num">{stats.activeBatches}</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
