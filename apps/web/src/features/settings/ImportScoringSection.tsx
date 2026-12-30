/**
 * 设置 → 导入计分：默写不合格阈值（0–100 整数，默认 60）、迟到每课一次、未完成按项累计；
 * 保存调用 settings.update { importScoring }；并展示口语颜色口径与默认规则映射表（静态说明）。
 */
import { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, RotateCcw, Save } from 'lucide-react';
import {
  DEFAULT_DICTATION_NOT_QUALIFIED_BELOW,
  ORAL_FULL_MIN_DAYS,
  ORAL_MISS_MAX_DAYS,
  ORAL_PASS_MIN_DAYS,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';

const DEFAULT_LATENESS_ONCE = true;
const DEFAULT_NOT_DONE_STACKS = true;

export function ImportScoringSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();

  const saved = snapshot?.settings.importScoring ?? {
    dictationNotQualifiedBelow: DEFAULT_DICTATION_NOT_QUALIFIED_BELOW,
    latenessOncePerLesson: DEFAULT_LATENESS_ONCE,
    notDoneStacksPerItem: DEFAULT_NOT_DONE_STACKS,
  };
  const savedKey = `${saved.dictationNotQualifiedBelow}|${saved.latenessOncePerLesson}|${saved.notDoneStacksPerItem}`;

  const [thresholdInput, setThresholdInput] = useState(String(saved.dictationNotQualifiedBelow));
  const [latenessOnce, setLatenessOnce] = useState(saved.latenessOncePerLesson);
  const [notDoneStacks, setNotDoneStacks] = useState(saved.notDoneStacksPerItem);
  const lastSavedRef = useRef(savedKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (lastSavedRef.current !== savedKey) {
      lastSavedRef.current = savedKey;
      setThresholdInput(String(saved.dictationNotQualifiedBelow));
      setLatenessOnce(saved.latenessOncePerLesson);
      setNotDoneStacks(saved.notDoneStacksPerItem);
    }
  }, [savedKey, saved]);

  if (!snapshot) return null;

  const trimmed = thresholdInput.trim();
  const thresholdValid = /^\d+$/.test(trimmed) && Number(trimmed) >= 0 && Number(trimmed) <= 100;
  const thresholdError = !thresholdValid
    ? trimmed === ''
      ? '请填写 0–100 的整数'
      : '须为 0–100 的整数'
    : null;
  const dirty =
    thresholdValid
      ? `${Number(trimmed)}|${latenessOnce}|${notDoneStacks}` !== savedKey
      : `${trimmed}|${latenessOnce}|${notDoneStacks}` !== savedKey;
  const isDefaultSaved =
    savedKey === `${DEFAULT_DICTATION_NOT_QUALIFIED_BELOW}|${DEFAULT_LATENESS_ONCE}|${DEFAULT_NOT_DONE_STACKS}`;
  const isDefaultForm =
    Number(trimmed) === DEFAULT_DICTATION_NOT_QUALIFIED_BELOW &&
    latenessOnce === DEFAULT_LATENESS_ONCE &&
    notDoneStacks === DEFAULT_NOT_DONE_STACKS;

  async function handleSave(): Promise<void> {
    if (busy) return;
    setError(null);
    if (!thresholdValid) {
      setError('默写不合格阈值须为 0–100 的整数');
      return;
    }
    setBusy(true);
    try {
      const result = await dispatch({
        type: 'settings.update',
        patch: {
          importScoring: {
            dictationNotQualifiedBelow: Number(trimmed),
            latenessOncePerLesson: latenessOnce,
            notDoneStacksPerItem: notDoneStacks,
          },
        },
      });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: '导入计分参数已保存', tone: 'success' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      showToast({ message: `保存失败：${message}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreDefaults(): Promise<void> {
    if (busy) return;
    setError(null);
    if (isDefaultSaved) {
      setThresholdInput(String(DEFAULT_DICTATION_NOT_QUALIFIED_BELOW));
      setLatenessOnce(DEFAULT_LATENESS_ONCE);
      setNotDoneStacks(DEFAULT_NOT_DONE_STACKS);
      showToast({ message: '已填入默认导入计分参数', tone: 'info' });
      return;
    }
    setBusy(true);
    try {
      const result = await dispatch({
        type: 'settings.update',
        patch: {
          importScoring: {
            dictationNotQualifiedBelow: DEFAULT_DICTATION_NOT_QUALIFIED_BELOW,
            latenessOncePerLesson: DEFAULT_LATENESS_ONCE,
            notDoneStacksPerItem: DEFAULT_NOT_DONE_STACKS,
          },
        },
      });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: '已恢复默认导入计分参数（阈值 60、迟到每课一次、未完成按项累计）', tone: 'success' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      showToast({ message: `恢复默认失败：${message}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const threshold = thresholdValid ? Number(trimmed) : saved.dictationNotQualifiedBelow;
  const latenessText = latenessOnce ? '每生每课至多 −1 次' : '多处出现可累计扣分';
  const notDoneText = notDoneStacks ? '每列各 −1（可累计）' : '每生每课至多 −1 次';

  return (
    <div className="cp-set-stack">
      <section className="cp-card" aria-label="导入计分参数">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <FileSpreadsheet size={18} aria-hidden="true" />
              导入计分参数
            </h3>
            <p className="cp-set-hint">仅影响之后新导入的反馈表；已生成的批次保留当时的分值与效果。当前生效：阈值 {saved.dictationNotQualifiedBelow} 分、迟到{latenessOnce ? '每课一次' : '可累计'}、未完成{notDoneStacks ? '按项累计' : '每课一次'}。</p>
          </div>
          {dirty ? <span className="cp-badge cp-badge-warning">有未保存修改</span> : null}
        </div>

        {error !== null ? (
          <div className="cp-set-inline-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="cp-set-field cp-set-field-narrow">
          <label htmlFor="cp-import-threshold">默写不合格阈值（0–100 整数）</label>
          <div className="cp-set-input-with-suffix">
            <input
              id="cp-import-threshold"
              className="cp-set-input cp-set-input-num"
              type="text"
              inputMode="numeric"
              value={thresholdInput}
              aria-invalid={thresholdError !== null}
              onChange={(event) => {
                setThresholdInput(event.target.value);
                setError(null);
              }}
            />
            <span>分</span>
          </div>
          {thresholdError !== null ? (
            <span className="cp-set-field-error" role="alert">
              {thresholdError}
            </span>
          ) : (
            <span className="cp-set-hint">
              单词默写 / 不规则默写：数字 &lt; {threshold} 判为不合格（−1）；{threshold}–99、订正、/、空白 → 0。默认 60。
            </span>
          )}
        </div>

        <div className="cp-set-switch-list">
          <label className="cp-set-check cp-set-check-card">
            <input
              type="checkbox"
              checked={latenessOnce}
              onChange={(event) => {
                setLatenessOnce(event.target.checked);
                setError(null);
              }}
            />
            <span>
              <strong>上课迟到每生每课最多扣一次</strong>
              <span className="cp-set-hint">
                开启（默认）：出勤「迟到」与默写 / 练习列的「迟到」「迟到未完成」合计只触发一次「上课迟到」；关闭后多处出现可累计扣分。当前：{latenessText}。
              </span>
            </span>
          </label>

          <label className="cp-set-check cp-set-check-card">
            <input
              type="checkbox"
              checked={notDoneStacks}
              onChange={(event) => {
                setNotDoneStacks(event.target.checked);
                setError(null);
              }}
            />
            <span>
              <strong>未完成作业按项累计（每列各 −1）</strong>
              <span className="cp-set-hint">
                开启（默认）：课文背诵、词汇抄写、各练习列分别出现「未完成 / 未按时完成」时每列各 −1；关闭后每生每课最多只扣一次。当前：{notDoneText}。
              </span>
            </span>
          </label>
        </div>

        <div className="cp-set-actions-row">
          <button
            type="button"
            className="cp-btn cp-btn-secondary"
            disabled={busy || (isDefaultSaved && isDefaultForm)}
            onClick={() => void handleRestoreDefaults()}
          >
            <RotateCcw size={16} aria-hidden="true" />
            恢复默认（60 / 开 / 开）
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-primary"
            disabled={busy || !thresholdValid || !dirty}
            onClick={() => void handleSave()}
          >
            <Save size={16} aria-hidden="true" />
            {busy ? '正在保存…' : '保存导入计分参数'}
          </button>
        </div>
      </section>

      <section className="cp-card cp-card-compact" aria-label="口语打卡颜色口径">
        <h4 className="cp-set-subtitle">口语打卡颜色口径：颜色优先、数值兜底</h4>
        <div className="cp-set-oral-grid">
          <div className="cp-set-oral cp-set-oral-red">
            <span className="cp-set-oral-swatch" aria-hidden="true" />
            <div>
              <strong>红色（不合格）</strong>
              <span>
                &lt; {ORAL_MISS_MAX_DAYS + 1} 天 → 打卡未达标 <b>−1</b>
              </span>
            </div>
          </div>
          <div className="cp-set-oral cp-set-oral-none">
            <span className="cp-set-oral-swatch" aria-hidden="true" />
            <div>
              <strong>无色（合格）</strong>
              <span>
                {ORAL_PASS_MIN_DAYS}–{ORAL_FULL_MIN_DAYS - 1} 天 → 打卡达标 <b>+1</b>
              </span>
            </div>
          </div>
          <div className="cp-set-oral cp-set-oral-green">
            <span className="cp-set-oral-swatch" aria-hidden="true" />
            <div>
              <strong>绿色（达标）</strong>
              <span>
                ≥ {ORAL_FULL_MIN_DAYS} 天 → 打卡全勤 <b>+2</b>
              </span>
            </div>
          </div>
        </div>
        <ul className="cp-set-list cp-set-list-tight">
          <li>同时读取单元格静态填充色与条件格式（&lt;4 红、≥7 绿）；红 / 绿优先于天数。</li>
          <li>无颜色信息时按天数兜底：&lt;4 天 → −1，4–6 天 → +1，≥7 天（含 8 天）→ +2；`/`、空白 → 0。</li>
          <li>颜色与天数冲突时以颜色为准，并在导入预览中告警（例：绿色但填 3 天 → 按绿色 +2）。</li>
          <li>整行斑马纹等非红 / 绿填充不参与口语判定。</li>
        </ul>
      </section>

      <section className="cp-card cp-card-compact" aria-label="默认规则映射表">
        <h4 className="cp-set-subtitle">默认规则映射表（自动导入固定口径）</h4>
        <p className="cp-set-hint" style={{ marginBottom: 12 }}>
          下表为静态说明：自动导入始终按 9 条固定规则 id 匹配，名称与分值可在「加减分规则」中调整；当前默写阈值 {threshold} 分，迟到{latenessText}，未完成{notDoneText}。
        </p>
        <div className="cp-set-table-wrap">
          <table className="cp-set-table cp-set-map-table">
            <thead>
              <tr>
                <th scope="col">列策略</th>
                <th scope="col">识别列</th>
                <th scope="col">取值</th>
                <th scope="col">计分效果</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>出勤</td>
                <td>等于 / 以「出勤」开头</td>
                <td>迟到；✅ / √ / 请假 / 缺勤 / 调课 / 网课 / 跟补 等</td>
                <td>迟到 → 上课迟到 −1；其余 → 0</td>
              </tr>
              <tr>
                <td>课堂表现（仅记录）</td>
                <td>以「专注力 / 互动 / 坐姿 / 纪律 / 卫生」开头</td>
                <td>100 / 95 / 90 / 空白</td>
                <td>仅记录，不加不扣</td>
              </tr>
              <tr>
                <td>默写</td>
                <td>单词默写、不规则默写</td>
                <td>≥100；&lt; {threshold}、未完成、加油、迟到未完成；迟到；订正 / / / 空白</td>
                <td>≥100 → 练习满分 +1；不合格项 → 对应「单词 / 不规则默写不合格」−1；迟到未完成 / 迟到 → 上课迟到 −1（{latenessText}）；{threshold}–99 等 → 0</td>
              </tr>
              <tr>
                <td>课文背诵</td>
                <td>以「课文背诵」开头</td>
                <td>✅ / √；未完成 / 未按时完成；其他</td>
                <td>✅ / √ → 按时完成背诵 +1；未完成 / 未按时完成 → 未完成作业 −1（{notDoneText}）；其他 → 0</td>
              </tr>
              <tr>
                <td>词汇抄写</td>
                <td>以「词汇抄写」开头</td>
                <td>未完成 / 未按时完成；100 / 免抄 / 订正 / 未写中文 / 书写潦草 / 空白</td>
                <td>未完成 / 未按时完成 → 未完成作业 −1（{notDoneText}）；其余 → 0</td>
              </tr>
              <tr>
                <td>练习列</td>
                <td>词汇抄写之后、口语打卡之前的其余数据列（任意练习册 / 小测）</td>
                <td>≥100；未完成 / 未按时完成；迟到；迟到未完成；95 / 90…、没带、订正、已完成、加油、空白</td>
                <td>≥100 → 练习满分 +1（每列各 +1）；未完成 → 未完成作业 −1（{notDoneText}）；迟到 → 上课迟到 −1（{latenessText}）；迟到未完成 → 两者各 −1；其余 → 0</td>
              </tr>
              <tr>
                <td>口语打卡</td>
                <td>含「口语打卡」的列</td>
                <td>红；无色 4–6 天；绿 ≥7 天；/、空白</td>
                <td>红 → 打卡未达标 −1；无色 → 打卡达标 +1；绿 → 打卡全勤 +2（互斥）；颜色缺失时 &lt;4 → −1、4–6 → +1、≥7 → +2；/、空白 → 0</td>
              </tr>
              <tr>
                <td>忽略</td>
                <td>中文名、序号、左侧英文名、尾部重复英文名及其右侧列、空列、备注行</td>
                <td>任意</td>
                <td>不解析、不计分</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
