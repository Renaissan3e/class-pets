/**
 * 粘贴导入（主入口，#/import 默认标签）：在 Excel 里算好每名学生的得分，复制「英文名 + 分数」两列粘贴进来，
 * 预览匹配 / 截断 / 等级变化后，以一次 score.batch 原子命令写入一个可撤回的 manual 批次。
 *
 * 纯解析/匹配/预览逻辑在 pasteImport.ts；本组件只处理交互、store 读取与 dispatch。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  History,
  Info,
  ListChecks,
  MonitorPlay,
  RotateCcw,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import {
  CUSTOM_REASON_MAX_LENGTH,
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
  DEFAULT_BATCH_ADD_LABEL,
  DEFAULT_LEVEL_THRESHOLDS,
  type ScoreData,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { formatLocalDate } from '../../lib/context';
import { signedText } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents, resolveCurrentClassId } from '../../store/selectors';
import { DEMO_CLASS_NAME, ensureDemoClass } from '../demo/demoClass';
import { buildPastePreview, type PastePreview, type PastePreviewRow } from './pasteImport';
import './import.css';

interface PasteCompletion {
  batchTitle: string;
  batchId: string;
  count: number;
  requestedDelta: number;
  appliedDelta: number;
  trimmedCount: number;
  label: string;
  date: string;
}

const DEFAULT_LABEL = DEFAULT_BATCH_ADD_LABEL;

function scoreTone(score: number): string {
  return score > 0 ? 'is-pos' : score < 0 ? 'is-neg' : '';
}

export default function PasteImportPanel() {
  const snapshot = useAppStore((s) => s.snapshot);
  const devicePrefs = useAppStore((s) => s.devicePrefs);
  const dispatch = useAppStore((s) => s.dispatch);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const { showToast } = useToast();
  const navigate = useNavigate();

  const classes = useMemo(() => (snapshot ? activeClasses(snapshot) : []), [snapshot]);
  const [classId, setClassId] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [label, setLabel] = useState(DEFAULT_LABEL);
  const [date, setDate] = useState(() => formatLocalDate());
  const [rosterOpen, setRosterOpen] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // 同步提交锁：同一 tick 内连续触发两次提交（极快的双击/回车）时，state 尚未重渲染也能拦住第二次，避免生成两个批次
  const submittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completion, setCompletion] = useState<PasteCompletion | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [copyHint, setCopyHint] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 默认班级：偏好里的班级仍可用则用之，否则第一个未归档班级
  useEffect(() => {
    if (!snapshot) return;
    setClassId((prev) => {
      if (prev !== null && classes.some((c) => c.id === prev)) return prev;
      return resolveCurrentClassId(snapshot, devicePrefs) ?? classes[0]?.id ?? null;
    });
  }, [snapshot, classes, devicePrefs]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const selectedClass = useMemo(() => classes.find((c) => c.id === classId) ?? null, [classes, classId]);
  const students = useMemo(
    () => (snapshot && classId ? activeStudents(snapshot, classId) : []),
    [snapshot, classId],
  );
  const thresholds = snapshot?.settings.levelThresholds ?? DEFAULT_LEVEL_THRESHOLDS;

  const preview: PastePreview = useMemo(
    () => buildPastePreview(pasteText, students, thresholds),
    [pasteText, students, thresholds],
  );

  const trimmedLabel = label.trim().replace(/\s+/g, ' ');
  const labelError =
    trimmedLabel === ''
      ? '请填写课次/备注（如「第 3 课」或「批量加分」）'
      : trimmedLabel.length > CUSTOM_REASON_MAX_LENGTH
        ? `课次/备注不能超过 ${CUSTOM_REASON_MAX_LENGTH} 个字符`
        : null;
  const trimmedDate = date.trim();
  const dateError =
    trimmedDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) ? '日期格式须为 YYYY-MM-DD，或留空使用今天' : null;
  /** 课次/备注或日期任一不合法都阻止提交（整单拒绝，不写入半截数据） */
  const metaError = labelError ?? dateError;
  const hasPasteContent = pasteText.trim() !== '';
  const canSubmit =
    snapshot !== null &&
    classId !== null &&
    students.length > 0 &&
    metaError === null &&
    preview.matchedCount > 0 &&
    !submitting;

  const handleLoadDemo = useCallback(async () => {
    setDemoLoading(true);
    try {
      const result = await ensureDemoClass();
      if (!result.ok) {
        showToast({ message: `载入演示班级失败：${result.message ?? '未知错误'}`, tone: 'error' });
        return;
      }
      if (result.classId !== undefined) setClassId(result.classId);
      setCompletion(null);
      setSubmitError(null);
      showToast({
        message: result.createdClass
          ? `演示班级「${DEMO_CLASS_NAME}」已创建（${result.totalStudentCount ?? 0} 人），可开始粘贴导入`
          : `已切换到演示班级「${DEMO_CLASS_NAME}」（${result.totalStudentCount ?? 0} 人）`,
        tone: 'success',
      });
    } finally {
      setDemoLoading(false);
    }
  }, [showToast]);

  const handleCopyEnglishNames = useCallback(async () => {
    if (students.length === 0) return;
    const text = students.map((student) => student.englishName).join('\n');
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      // 剪贴板 API 不可用/被拒绝：降级到隐藏 textarea + execCommand；仍失败则静默（不弹错误）
      try {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', 'readonly');
        helper.style.position = 'fixed';
        helper.style.top = '-1000px';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        copied = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch {
        copied = false;
      }
    }
    if (!copied) return;
    setCopyHint(`已复制 ${students.length} 个英文名`);
    showToast({ message: `已复制 ${students.length} 个英文名，可直接粘贴到 Excel 第一列`, tone: 'success' });
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyHint(null), 2600);
  }, [students, showToast]);

  const handleClassChange = (nextId: string) => {
    setClassId(nextId === '' ? null : nextId);
    setCompletion(null);
    setSubmitError(null);
    if (nextId !== '') void updatePrefs({ currentClassId: nextId });
  };

  const handlePasteChange = (value: string) => {
    setPasteText(value);
    if (completion !== null) setCompletion(null);
    if (submitError !== null) setSubmitError(null);
  };

  const handleResetInput = () => {
    setPasteText('');
    setSubmitError(null);
    setCompletion(null);
  };

  const focusPasteBox = () => {
    setCompletion(null);
    setSubmitError(null);
    setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleSubmit = async () => {
    if (!canSubmit || submitting || submittingRef.current || classId === null) return;
    if (preview.matchedRows.some((row) => row.studentId === undefined || row.score === null)) return;
    // 日期留空时显式传本地今天（与预览/标题预览一致，避免跨零点时与 core 的 UTC 默认值差一天）
    const submitDate = trimmedDate !== '' ? trimmedDate : formatLocalDate();
    const items = preview.matchedRows.map((row) => ({ studentId: row.studentId as string, points: row.score as number }));
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await dispatch<ScoreData>({
        type: 'score.batch',
        items,
        label: trimmedLabel,
        date: submitDate,
      });
      if (!result.ok) {
        setSubmitError(result.message);
        showToast({ message: `批量导入失败：${result.message}`, tone: 'error' });
        return;
      }
      const data = result.data;
      setCompletion({
        batchId: data.batchId,
        batchTitle: data.batchTitle,
        count: data.studentIds.length,
        requestedDelta: data.requestedDelta,
        appliedDelta: data.appliedDelta,
        trimmedCount: data.trimmedCount,
        label: trimmedLabel,
        date: submitDate,
      });
      // 结算完清空粘贴框（保留课次/日期方便继续导入下一课）
      setPasteText('');
      showToast({
        message: `批量导入成功：${data.studentIds.length} 人，合计 ${signedText(data.requestedDelta)}，实际生效 ${signedText(data.appliedDelta)}`,
        tone: 'success',
        action: { label: '查看历史', onClick: () => navigate('/history') },
      });
      void updatePrefs({ lastLessonDate: submitDate });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setSubmitError(message);
      showToast({ message: `批量导入失败：${message}`, tone: 'error' });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!snapshot) {
    return (
      <div className="cp-card imp-loading" aria-busy="true">
        <div className="cp-empty qi-empty">
          <h3>正在加载本地数据…</h3>
          <p>如果长时间没有响应，请刷新页面重试。</p>
        </div>
      </div>
    );
  }

  // ---- 无班级：引导建班或载入演示班级 ----
  if (classes.length === 0) {
    return (
      <section className="cp-card cp-empty qi-empty" aria-label="还没有班级">
        <div className="cp-empty-icon">
          <Users size={30} aria-hidden="true" />
        </div>
        <h3>还没有班级，无法批量导入</h3>
        <p>
          批量导入会把分数记到当前班每名学生的成长值上。你可以先到「班级与学生」新建班级与名单，或一键载入演示班级（
          {DEMO_CLASS_NAME}，11 名假名学生）马上体验。
        </p>
        <div className="cp-empty-actions qi-empty-actions">
          <button type="button" className="cp-btn cp-btn-primary" onClick={() => navigate('/classes')}>
            <Users size={16} aria-hidden="true" /> 前往班级与学生
          </button>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={() => void handleLoadDemo()} disabled={demoLoading}>
            <Sparkles size={16} aria-hidden="true" /> {demoLoading ? '正在载入…' : '一键载入演示班级'}
          </button>
        </div>
      </section>
    );
  }

  const noStudents = students.length === 0;

  return (
    <div className="qi-panel">
      <div className={`qi-layout${noStudents ? ' is-single' : ''}`}>
        {/* 1. 班级与英文名参考清单 */}
        <aside className="qi-side" aria-label="班级与英文名参考清单">
          <section className="cp-card qi-card">
            <div className="qi-card-head">
              <div>
                <h3>
                  <span className="qi-step-chip">1</span> 选择班级与英文名参考清单
                </h3>
                <p>只匹配当前班在读学生，不会跨班写入；没粘贴的学生保持不变。</p>
              </div>
            </div>
            <div className="qi-class-row">
              <label className="cp-field qi-field qi-class-select">
                <span className="cp-field-label">目标班级</span>
                <select
                  className="cp-select qi-input qi-select"
                  value={classId ?? ''}
                  onChange={(event) => handleClassChange(event.target.value)}
                  aria-label="选择目标班级"
                >
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}（{activeStudents(snapshot, item.id).length} 人）
                    </option>
                  ))}
                </select>
              </label>
              <div className="qi-class-meta">
                <span className="qi-pill">
                  <Users size={13} aria-hidden="true" /> {selectedClass?.name ?? '未选择班级'} · {students.length} 名在读学生
                </span>
                <span className="qi-pill is-soft">当前学期：{snapshot.term.name}</span>
              </div>
            </div>

            {noStudents ? (
              <div className="qi-no-students">
                <div className="cp-banner cp-banner-warning qi-inline-banner">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <div>
                    当前班级「{selectedClass?.name ?? '—'}」还没有在读学生，无法匹配姓名。请先到「班级与学生」添加学生，或一键载入/切换到演示班级。
                  </div>
                </div>
                <div className="cp-empty-actions qi-empty-actions">
                  <button type="button" className="cp-btn cp-btn-primary" onClick={() => navigate('/classes')}>
                    <Users size={16} aria-hidden="true" /> 去班级与学生添加
                  </button>
                  <button type="button" className="cp-btn cp-btn-secondary" onClick={() => void handleLoadDemo()} disabled={demoLoading}>
                    <Sparkles size={16} aria-hidden="true" /> {demoLoading ? '正在载入…' : '一键载入演示班级'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="qi-roster">
                <div className="qi-roster-toolbar">
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary cp-btn-sm"
                    onClick={() => setRosterOpen((open) => !open)}
                    aria-expanded={rosterOpen}
                  >
                    {rosterOpen ? '收起英文名参考清单' : `展开英文名参考清单（${students.length} 人）`}
                  </button>
                  <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={() => void handleCopyEnglishNames()}>
                    <Copy size={15} aria-hidden="true" /> 复制英文名列
                  </button>
                  {copyHint !== null ? (
                    <span className="qi-copy-hint" role="status">
                      <CheckCircle2 size={14} aria-hidden="true" /> {copyHint}
                    </span>
                  ) : (
                    <span
                      className="qi-hint-text"
                      title="点「复制英文名列」后可直接粘贴到 Excel 作为第一列，再用函数算第二列分数"
                    >
                      复制后可粘贴到 Excel 第一列
                    </span>
                  )}
                </div>
                {rosterOpen ? (
                  <ul className="qi-roster-list" aria-label="本班英文名与中文名参考清单">
                    {students.map((student) => (
                      <li key={student.id} className="qi-roster-item">
                        <strong>{student.englishName}</strong>
                        <span>{student.chineseName ?? '—'}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </section>
        </aside>

        {!noStudents ? (
          <div className="qi-main">
            {/* 完成态 */}
            {completion !== null ? (
              <section className="cp-card qi-done" aria-live="polite">
                <div className="qi-done-icon">
                  <CheckCircle2 size={24} aria-hidden="true" />
                </div>
                <div className="qi-done-main">
                  <h3>
                    批量导入成功：{completion.count} 人，合计 {signedText(completion.requestedDelta)}，实际生效 {signedText(completion.appliedDelta)}
                  </h3>
                  <p>
                    {completion.batchTitle} · 已生成本批次，可在评价历史中按学生查看明细或「撤回整批」精确恢复。
                    {completion.trimmedCount > 0
                      ? ` 其中 ${completion.trimmedCount} 人因成长值最低为 0 被截断（请求 ${signedText(completion.requestedDelta)} → 实际 ${signedText(completion.appliedDelta)}）。`
                      : ''}
                  </p>
                  <div className="qi-done-actions">
                    <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={() => navigate('/history')}>
                      <History size={15} aria-hidden="true" /> 查看评价历史
                    </button>
                    <button type="button" className="cp-btn cp-btn-primary cp-btn-sm" onClick={focusPasteBox}>
                      <RotateCcw size={15} aria-hidden="true" /> 继续导入下一课
                    </button>
                    <button type="button" className="cp-btn cp-btn-ghost is-accent cp-btn-sm" onClick={() => navigate('/board')}>
                      <MonitorPlay size={15} aria-hidden="true" /> 打开大屏
                    </button>
                  </div>
                </div>
              </section>
            ) : null}

            {/* 2. 粘贴与课次信息 */}
            <section className="cp-card qi-card">
              <div className="qi-card-head">
                <div>
                  <h3>
                    <span className="qi-step-chip">2</span> 粘贴「英文名 + 分数」并填写课次
                  </h3>
                </div>
                {hasPasteContent ? (
                  <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={handleResetInput} disabled={submitting}>
                    <RotateCcw size={14} aria-hidden="true" /> 清空粘贴框
                  </button>
                ) : null}
              </div>

              <label className="cp-field qi-field qi-paste-field">
                <span className="cp-field-label">粘贴区（每行：姓名 + 分数）</span>
                <textarea
                  ref={textareaRef}
                  className="cp-textarea is-code qi-textarea"
                  value={pasteText}
                  onChange={(event) => handlePasteChange(event.target.value)}
                  placeholder={'Ava\t+3\nBen\t-2'}
                  rows={10}
                  spellCheck={false}
                  autoComplete="off"
                  disabled={submitting}
                  aria-label="粘贴英文名和分数"
                />
                <small className="cp-field-hint qi-hint-text">
                  每行「英文名 + 分数」，支持 Tab / 逗号 / 中文逗号 / 2 个以上空格；粘贴自 Excel 即可。
                </small>
                <small className="cp-field-hint qi-hint-text">
                  分数范围 {CUSTOM_SCORE_MIN} 到 +{CUSTOM_SCORE_MAX} 的整数（允许 +3、3、-2、−1）；0 分视为无需变动并跳过；小数/非数字/超范围会标为无效行且不导入。
                </small>
              </label>

              <div className="qi-meta-row">
                <label className="cp-field qi-field">
                  <span className="cp-field-label qi-field-head">
                    <span>
                      课次 / 备注 <em className="cp-required qi-req" aria-hidden="true">*</em>
                    </span>
                    <span className="qi-char-count" aria-hidden="true">
                      {trimmedLabel.length}/{CUSTOM_REASON_MAX_LENGTH}
                    </span>
                  </span>
                  <input
                    id="qi-label-input"
                    className={`cp-input qi-input ${labelError !== null && hasPasteContent ? 'is-invalid' : ''}`}
                    type="text"
                    value={label}
                    maxLength={CUSTOM_REASON_MAX_LENGTH}
                    onChange={(event) => setLabel(event.target.value)}
                    placeholder="如：第 3 课 / 第 2 单元测验 / 批量加分"
                    disabled={submitting}
                    autoComplete="off"
                    name="lessonLabel"
                    required
                    aria-required="true"
                    aria-invalid={labelError !== null}
                    aria-describedby={labelError !== null && hasPasteContent ? 'qi-label-error' : 'qi-label-hint'}
                  />
                  {labelError !== null && hasPasteContent ? (
                    <small id="qi-label-error" className="cp-field-error qi-error-text">
                      <AlertTriangle size={14} aria-hidden="true" />
                      {labelError}
                    </small>
                  ) : (
                    <small id="qi-label-hint" className="cp-field-hint qi-hint-text">
                      会写入批次标题与每条记录的原因，历史页一眼看出是哪次课（最多 {CUSTOM_REASON_MAX_LENGTH} 字）
                    </small>
                  )}
                </label>
                <label className="cp-field qi-field">
                  <span className="cp-field-label">日期</span>
                  <input
                    id="qi-date-input"
                    className={`cp-input qi-input ${dateError !== null ? 'is-invalid' : ''}`}
                    type="date"
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                    disabled={submitting}
                    name="lessonDate"
                    aria-invalid={dateError !== null}
                    aria-describedby={dateError !== null ? 'qi-date-error' : 'qi-date-hint'}
                  />
                  {dateError !== null ? (
                    <small id="qi-date-error" className="cp-field-error qi-error-text">
                      <AlertTriangle size={14} aria-hidden="true" />
                      {dateError}
                    </small>
                  ) : (
                    <small id="qi-date-hint" className="cp-field-hint qi-hint-text">
                      默认今天；显示在批次标题中（清空则按导入当天）
                    </small>
                  )}
                </label>
              </div>

              <div className="qi-title-preview" aria-live="polite">
                <span>将写入批次标题</span>
                <code>
                  {trimmedLabel === DEFAULT_LABEL
                    ? `${DEFAULT_LABEL}（${trimmedDate !== '' ? trimmedDate : formatLocalDate()}）`
                    : `${DEFAULT_LABEL} · ${trimmedLabel !== '' ? trimmedLabel : '（课次/备注）'}（${trimmedDate !== '' ? trimmedDate : formatLocalDate()}）`}{' '}
                  · {preview.matchedCount > 0 ? preview.matchedCount : 'N'} 人
                </code>
              </div>
            </section>

            {/* 3. 预览与确认 */}
          <section className="cp-card qi-card qi-preview-card">
            <div className="qi-card-head">
              <div>
                <h3>
                  <span className="qi-step-chip">3</span> 预览并确认
                </h3>
                <p>确认后一次原子写入一个批次（同手动加分）；低于 0 的扣分会按 0 下限截断并在下方明确标出。</p>
              </div>
            </div>

            {!hasPasteContent ? (
              <div className="qi-preview-empty">
                <ListChecks size={24} aria-hidden="true" />
                <div>
                  <strong>把「英文名 + 分数」粘贴到上方后，这里会实时显示预览</strong>
                  <span>预览包含：匹配到的学生、成长值与等级前后变化、被 0 截断提示、0 分跳过、名单外/无效/重复行。</span>
                </div>
              </div>
            ) : (
              <>
                <div className="qi-summary-grid" aria-label="预览汇总">
                  <div className="qi-summary-item is-primary">
                    <span>匹配可导入</span>
                    <strong>{preview.matchedCount} 人</strong>
                  </div>
                  <div className="qi-summary-item">
                    <span>合计请求</span>
                    <strong className={scoreTone(preview.requestedTotal)}>{signedText(preview.requestedTotal)}</strong>
                  </div>
                  <div className="qi-summary-item">
                    <span>实际生效</span>
                    <strong className={scoreTone(preview.appliedTotal)}>{signedText(preview.appliedTotal)}</strong>
                  </div>
                  <div className="qi-summary-item">
                    <span>跳过 0 分</span>
                    <strong>{preview.zeroCount} 人</strong>
                  </div>
                  <div className={`qi-summary-item ${preview.problemCount > 0 ? 'is-warn' : ''}`}>
                    <span>名单外 / 无效</span>
                    <strong>{preview.problemCount} 行</strong>
                    {preview.problemCount > 0 ? (
                      <em>
                        名单外 {preview.unmatchedCount} · 无效 {preview.invalidCount} · 重复 {preview.duplicateCount}
                      </em>
                    ) : null}
                  </div>
                  {preview.trimmedCount > 0 ? (
                    <div className="qi-summary-item is-warn">
                      <span>被 0 截断</span>
                      <strong>{preview.trimmedCount} 人</strong>
                    </div>
                  ) : null}
                </div>

                <div className="qi-skip-line">
                  {preview.headerLines.length > 0 ? (
                    <span className="qi-chip is-soft">
                      <Info size={13} aria-hidden="true" /> 已自动跳过表头 {preview.headerLines.length} 行（第 {preview.headerLines.join('、')} 行）
                    </span>
                  ) : null}
                  {preview.blankLineCount > 0 ? <span className="qi-chip is-soft">已忽略空行 {preview.blankLineCount} 行</span> : null}
                  {preview.zeroRows.length > 0 ? (
                    <span className="qi-chip">
                      0 分无需变动 {preview.zeroRows.length} 行：{preview.zeroRows.map((row) => row.rawName).join('、')}
                    </span>
                  ) : null}
                  {preview.trimmedCount > 0 ? (
                    <span className="qi-chip is-warn">
                      <AlertTriangle size={13} aria-hidden="true" /> {preview.trimmedCount} 人扣分低于 0 被截断，请求与实际生效不同
                    </span>
                  ) : null}
                </div>

                {preview.matchedRows.length > 0 ? (
                  <div className="cp-table-wrap qi-table-wrap">
                    <table className="cp-table qi-table qi-preview-table">
                      <thead>
                        <tr>
                          <th>行</th>
                          <th>英文名</th>
                          <th>中文名</th>
                          <th className="qi-num is-num">分数</th>
                          <th className="qi-num is-num">成长值 前 → 后</th>
                          <th className="qi-num is-num">等级 前 → 后</th>
                          <th>说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.matchedRows.map((row) => (
                          <tr key={row.line} className={row.trimmed ? 'is-trimmed' : ''}>
                            <td className="qi-line-no is-num">{row.line}</td>
                            <td>
                              <strong>{row.englishName}</strong>
                              {row.rawName !== row.englishName ? <span className="qi-sub">表中：{row.rawName}</span> : null}
                            </td>
                            <td>{row.chineseName ?? <span className="qi-muted">—</span>}</td>
                            <td className="qi-num is-num">
                              <strong className={scoreTone(row.score ?? 0)}>{signedText(row.score ?? 0)}</strong>
                            </td>
                            <td className="qi-num is-num">
                              <span className="qi-growth">
                                {row.growthBefore} <span className="qi-arrow">→</span> <strong>{row.growthAfter}</strong>
                              </span>
                            </td>
                            <td className="qi-num is-num">
                              Lv.{row.levelBefore} <span className="qi-arrow">→</span>{' '}
                              <strong>
                                Lv.{row.levelAfter}
                                {row.levelAfter !== undefined && row.levelBefore !== undefined && row.levelAfter > row.levelBefore ? (
                                  <span className="qi-tag is-up">升级</span>
                                ) : null}
                                {row.levelAfter !== undefined && row.levelBefore !== undefined && row.levelAfter < row.levelBefore ? (
                                  <span className="qi-tag is-down">降级</span>
                                ) : null}
                              </strong>
                            </td>
                            <td>
                              {row.trimmed ? (
                                <span className="qi-tag is-trim">
                                  <AlertTriangle size={12} aria-hidden="true" /> 请求 {signedText(row.score ?? 0)} / 实际{' '}
                                  {signedText(row.appliedDelta ?? 0)}（0 下限截断）
                                </span>
                              ) : (
                                <span className="qi-muted">正常计入</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={3}>
                            <strong>合计（{preview.matchedCount} 人）</strong>
                          </td>
                          <td className="qi-num is-num">
                            <strong className={scoreTone(preview.requestedTotal)}>{signedText(preview.requestedTotal)}</strong>
                          </td>
                          <td className="qi-num is-num" colSpan={2}>
                            实际生效 <strong>{signedText(preview.appliedTotal)}</strong>
                            {preview.trimmedCount > 0 ? <span className="qi-trim-note">（{preview.trimmedCount} 人被截断）</span> : null}
                          </td>
                          <td>
                            {preview.levelUpCount > 0 ? <span className="qi-tag is-up">{preview.levelUpCount} 人升级</span> : null}
                            {preview.levelDownCount > 0 ? <span className="qi-tag is-down">{preview.levelDownCount} 人降级</span> : null}
                            {preview.levelUpCount === 0 && preview.levelDownCount === 0 ? <span className="qi-muted">等级无变化</span> : null}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="cp-banner cp-banner-info qi-inline-banner">
                    <Info size={16} aria-hidden="true" />
                    <div>当前粘贴内容里没有可导入的有效行：请检查姓名是否与上方英文名参考一致，以及分数是否为整数。</div>
                  </div>
                )}

                {/* 问题行 */}
                {preview.problemCount > 0 ? (
                  <div className="qi-problems">
                    {preview.duplicateRows.length > 0 ? (
                      <ProblemGroup
                        tone="warn"
                        title={`重复行（${preview.duplicateRows.length} 行，全部不导入）`}
                        rows={preview.duplicateRows}
                        renderReason={(row) => row.reason}
                      />
                    ) : null}
                    {preview.unmatchedRows.length > 0 ? (
                      <ProblemGroup
                        tone="neutral"
                        title={`名单外（${preview.unmatchedRows.length} 行，不导入）`}
                        rows={preview.unmatchedRows}
                        renderReason={(row) => row.reason}
                      />
                    ) : null}
                    {preview.invalidRows.length > 0 ? (
                      <ProblemGroup
                        tone="error"
                        title={`无效行（${preview.invalidRows.length} 行，不导入）`}
                        rows={preview.invalidRows}
                        renderReason={(row) => row.reason}
                      />
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {submitError !== null ? (
              <div className="cp-banner cp-banner-danger qi-inline-banner" role="alert">
                <XCircle size={16} aria-hidden="true" />
                <div>写入失败：{submitError}。未产生任何部分写入，粘贴内容与预览已保留，可修正后重试。</div>
              </div>
            ) : null}

            <div className="qi-confirm-bar">
              <div className="qi-confirm-info">
                {preview.matchedCount > 0 && metaError === null ? (
                  <>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>
                      将写入 <strong>{selectedClass?.name ?? '当前班级'}</strong> 的 {preview.matchedCount} 名学生（{trimmedLabel}，{trimmedDate || formatLocalDate()}）：
                      请求合计 <strong className={scoreTone(preview.requestedTotal)}>{signedText(preview.requestedTotal)}</strong>，实际生效{' '}
                      <strong className={scoreTone(preview.appliedTotal)}>{signedText(preview.appliedTotal)}</strong>
                      {preview.problemCount > 0 ? `；另有 ${preview.problemCount} 行名单外/无效/重复不会导入` : ''}。
                    </span>
                  </>
                ) : metaError !== null && hasPasteContent ? (
                  <span className="qi-error-text">
                    <AlertTriangle size={14} aria-hidden="true" /> {metaError}
                  </span>
                ) : (
                  <span className="qi-muted">粘贴内容并至少匹配到 1 名学生后即可确认导入。</span>
                )}
              </div>
              <button
                type="button"
                className="cp-btn cp-btn-primary cp-btn-lg qi-submit-btn"
                disabled={!canSubmit}
                onClick={() => void handleSubmit()}
                title={!canSubmit ? (preview.matchedCount === 0 ? '没有可导入的有效行' : metaError ?? '请检查输入') : '一次原子写入一个可撤回批次'}
              >
                {submitting ? (
                  <>
                    <span className="cp-spinner qi-spinner" aria-hidden="true" /> 正在写入…
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} aria-hidden="true" /> 确认导入 {preview.matchedCount > 0 ? `${preview.matchedCount} 人` : ''}
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface ProblemGroupProps {
  tone: 'warn' | 'neutral' | 'error';
  title: string;
  rows: PastePreviewRow[];
  renderReason: (row: PastePreviewRow) => string | undefined;
}

function ProblemGroup({ tone, title, rows, renderReason }: ProblemGroupProps) {
  return (
    <div className={`qi-problem-group is-${tone}`}>
      <h4>{title}</h4>
      <ul>
        {rows.map((row) => (
          <li key={`${row.line}-${row.outcome}`}>
            <span className="qi-problem-line">第 {row.line} 行</span>
            <span className="qi-problem-raw" title={row.raw}>
              {row.rawName !== '' ? row.rawName : '（空姓名）'}
              {row.scoreText !== '' ? ` · ${row.scoreText}` : ''}
            </span>
            <span className="qi-problem-reason">{renderReason(row)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
