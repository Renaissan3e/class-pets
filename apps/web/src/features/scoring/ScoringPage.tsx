/**
 * 加减分操作台（#/score）：
 *  - 左侧：班级下拉 + 搜索 + 多选工具栏 + 学生卡片网格（当前阶段宠物图 / 显示名 / Lv / 进度条 / 成长值）；
 *  - 右侧：按分类分组的手动规则按钮（加分绿 / 扣分红）+ 自定义分值；
 *  - 恰好选 1 人点规则 → 立即 dispatch score.manual + Toast「撤销」；
 *  - 选中多人 / 全班 → 确认框列出名单、分值、截断与升降级预览后 dispatch；
 *  - 自定义分值弹窗（−50..+50 非 0 整数 + 可选原因）→ dispatch score.custom；
 *  - 撤销通过 batch.undo 按 appliedDelta 精确恢复。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  GraduationCap,
  HeartPulse,
  Info,
  MonitorPlay,
  Plus,
  Search,
  Settings2,
  Smile,
  Sparkles,
  Tag,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  CUSTOM_RULE_NAME,
  DEFAULT_LEVEL_THRESHOLDS,
  levelProgress,
  ruleSignedPoints,
  type BatchUndoData,
  type Command,
  type Rule,
  type ScoreData,
  type Student,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { displayName, signedText } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents, resolveCurrentClassId, ruleAppliesToClass } from '../../store/selectors';
import { Dialog } from '../../components/Dialog';
import { PetImage } from '../pets/PetImage';
import { usePetPack } from '../pets/usePetPack';
import { getPetDisplayName } from '../pets/petsPack';
import { CustomScoreDialog } from './CustomScoreDialog';
import { ScorePreviewList } from './ScorePreviewList';
import {
  buildScorePreview,
  categoryToneClass,
  describeScoreResult,
  groupRulesByCategory,
} from './scoringUtils';
import './scoring.css';

interface PendingRule {
  rule: Rule;
  points: number;
}

function categoryIcon(category: string): LucideIcon {
  if (category === '学习类指标') return GraduationCap;
  if (category === '行为类指标') return Smile;
  if (category === '健康类指标') return HeartPulse;
  return Tag;
}

function filterStudents(
  students: readonly Student[],
  keyword: string,
  petNameOf: (petId: string) => string,
): Student[] {
  const k = keyword.trim().toLowerCase();
  if (k === '') return [...students];
  return students.filter((student) =>
    `${student.englishName} ${student.chineseName ?? ''} ${student.studentNo ?? ''} ${petNameOf(student.petId)}`
      .toLowerCase()
      .includes(k),
  );
}

export default function ScoringPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const devicePrefs = useAppStore((state) => state.devicePrefs);
  const dispatch = useAppStore((state) => state.dispatch);
  const updatePrefs = useAppStore((state) => state.updatePrefs);
  const { showToast } = useToast();
  const { pack } = usePetPack();

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [pendingRule, setPendingRule] = useState<PendingRule | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // 同步提交锁：防止同一 tick 内连续触发两次提交（极快的双击）生成两个相同批次
  const submitLockRef = useRef(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  // 派生数据
  const classes = useMemo(() => (snapshot ? activeClasses(snapshot) : []), [snapshot]);
  const currentClassId = snapshot ? resolveCurrentClassId(snapshot, devicePrefs) : null;
  const currentClass = classes.find((item) => item.id === currentClassId) ?? null;
  const students = useMemo(
    () => (snapshot && currentClassId ? activeStudents(snapshot, currentClassId) : []),
    [snapshot, currentClassId],
  );
  const thresholds = snapshot?.settings.levelThresholds ?? DEFAULT_LEVEL_THRESHOLDS;
  const displayMode = snapshot?.settings.displayNameMode ?? 'english';
  const nameOf = useCallback((student: Student) => displayName(student, displayMode), [displayMode]);
  const petNameOf = useCallback((petId: string) => getPetDisplayName(pack, petId), [pack]);

  const filteredStudents = useMemo(() => filterStudents(students, query, petNameOf), [students, query, petNameOf]);
  const selectedStudents = useMemo(
    () => students.filter((student) => selectedIds.has(student.id)),
    [students, selectedIds],
  );
  const selectedCount = selectedStudents.length;
  const allFilteredSelected =
    filteredStudents.length > 0 && filteredStudents.every((student) => selectedIds.has(student.id));
  const filteredActive = query.trim() !== '';

  const classCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!snapshot) return map;
    for (const student of snapshot.students) {
      if (!student.active) continue;
      map.set(student.classId, (map.get(student.classId) ?? 0) + 1);
    }
    return map;
  }, [snapshot]);

  const ruleGroups = useMemo(() => {
    if (!snapshot) return [];
    const usable = snapshot.rules.filter(
      (rule) => !rule.archived && rule.manual !== null && rule.manual.enabled && ruleAppliesToClass(rule, currentClassId),
    );
    return groupRulesByCategory(usable);
  }, [snapshot, currentClassId]);

  const usableRuleCount = ruleGroups.reduce((sum, group) => sum + group.rules.length, 0);

  // 当前班级写入 devicePrefs.currentClassId
  useEffect(() => {
    if (currentClassId !== null && devicePrefs.currentClassId !== currentClassId) {
      void updatePrefs({ currentClassId });
    }
  }, [currentClassId, devicePrefs.currentClassId, updatePrefs]);

  // 切换班级：清空选择、搜索与弹窗
  useEffect(() => {
    setSelectedIds(new Set());
    setQuery('');
    setPendingRule(null);
    setCustomOpen(false);
    setDialogError(null);
  }, [currentClassId]);

  // 名单变化（删除 / 移动 / 恢复 / 多标签页同步）后剔除无效勾选
  const studentIdsKey = students.map((student) => student.id).join('|');
  useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.size === 0) return previous;
      const valid = new Set(students.map((student) => student.id));
      const next = new Set([...previous].filter((id) => valid.has(id)));
      return next.size === previous.size ? previous : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentIdsKey]);

  // ---- 选择 ----
  function toggleStudent(id: string): void {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectFiltered(): void {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allFilteredSelected) {
        for (const student of filteredStudents) next.delete(student.id);
      } else {
        for (const student of filteredStudents) next.add(student.id);
      }
      return next;
    });
  }

  function selectWholeClass(): void {
    setSelectedIds(new Set(students.map((student) => student.id)));
  }

  function clearSelection(): void {
    setSelectedIds(new Set());
  }

  // ---- 撤销 ----
  async function undoBatch(batchId: string, label: string): Promise<void> {
    const result = await dispatch<BatchUndoData>({ type: 'batch.undo', batchId });
    if (result.ok) {
      showToast({
        message: `已撤销「${label}」，成长值恢复 ${signedText(result.data.restored)}`,
        tone: 'success',
      });
    } else {
      showToast({ message: `撤销失败：${result.message}`, tone: 'error' });
    }
  }

  function toastScoreSuccess(
    data: ScoreData,
    preview: ReturnType<typeof buildScorePreview>,
    points: number,
    label: string,
    targetText: string,
    multi: boolean,
    batchLabel: string,
  ): void {
    const message = describeScoreResult({
      preview,
      points,
      label,
      targetText,
      multi,
      nameOf,
      meta: {
        requestedDelta: data.requestedDelta,
        appliedDelta: data.appliedDelta,
        trimmedCount: data.trimmedCount,
      },
    });
    showToast({
      message,
      tone: 'success',
      action: {
        label: '撤销',
        onClick: () => {
          void undoBatch(data.batchId, batchLabel);
        },
      },
    });
  }

  // ---- 规则计分（score.manual）----
  async function applyRuleToSelection(rule: Rule, points: number, targets: Student[]): Promise<boolean> {
    if (submitting || submitLockRef.current || targets.length === 0) return false;
    const preview = buildScorePreview(targets, points, thresholds);
    const multi = targets.length > 1;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const result = await dispatch<ScoreData>({
        type: 'score.manual',
        ruleId: rule.id,
        studentIds: targets.map((student) => student.id),
      });
      if (!result.ok) {
        setDialogError(result.message);
        showToast({ message: `计分失败：${result.message}`, tone: 'error' });
        return false;
      }
      const targetText = multi ? `${targets.length} 人` : nameOf(targets[0] as Student);
      toastScoreSuccess(
        result.data,
        preview,
        points,
        rule.name,
        targetText,
        multi,
        `${rule.name} · ${targets.length} 人`,
      );
      return true;
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  function handleRuleClick(rule: Rule): void {
    if (submitting) return;
    if (selectedCount === 0) {
      showToast({ message: '请先选择至少一名学生，再点击规则', tone: 'warning' });
      return;
    }
    const points = ruleSignedPoints(rule);
    if (points === 0) {
      showToast({ message: `规则「${rule.name}」的分值为 0，无法计分`, tone: 'warning' });
      return;
    }
    setDialogError(null);
    if (selectedCount === 1) {
      void applyRuleToSelection(rule, points, selectedStudents);
      return;
    }
    setPendingRule({ rule, points });
  }

  async function confirmPendingRule(): Promise<void> {
    if (!pendingRule || submitting) return;
    if (selectedStudents.length === 0) {
      setDialogError('已选学生已发生变化，请关闭弹窗后重新选择');
      return;
    }
    const succeeded = await applyRuleToSelection(pendingRule.rule, pendingRule.points, selectedStudents);
    if (succeeded) {
      setPendingRule(null);
      setDialogError(null);
    }
  }

  // ---- 自定义分值（score.custom）----
  function openCustomDialog(): void {
    if (submitting) return;
    if (selectedCount === 0) {
      showToast({ message: '请先选择至少一名学生，再使用自定义分值', tone: 'warning' });
      return;
    }
    setDialogError(null);
    setCustomOpen(true);
  }

  async function submitCustom(points: number, reason: string): Promise<void> {
    if (submitting || submitLockRef.current) return;
    const targets = selectedStudents;
    if (targets.length === 0) {
      setDialogError('已选学生已发生变化，请关闭弹窗后重新选择');
      return;
    }
    const preview = buildScorePreview(targets, points, thresholds);
    const multi = targets.length > 1;
    const label = reason === '' ? CUSTOM_RULE_NAME : reason;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const command: Command = {
        type: 'score.custom',
        points,
        ...(reason !== '' ? { reason } : {}),
        studentIds: targets.map((student) => student.id),
      };
      const result = await dispatch<ScoreData>(command);
      if (!result.ok) {
        setDialogError(result.message);
        showToast({ message: `计分失败：${result.message}`, tone: 'error' });
        return;
      }
      const targetText = multi ? `${targets.length} 人` : nameOf(targets[0] as Student);
      toastScoreSuccess(result.data, preview, points, label, targetText, multi, `${label} · ${targets.length} 人`);
      setCustomOpen(false);
      setDialogError(null);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  if (snapshot === null) {
    return (
      <div className="cp-card cp-empty">
        <div className="cp-empty-icon">
          <Sparkles size={30} aria-hidden="true" />
        </div>
        <h3>正在加载加减分操作台…</h3>
        <p>如果长时间没有响应，请刷新页面重试。</p>
      </div>
    );
  }

  const pendingPreview = pendingRule ? buildScorePreview(selectedStudents, pendingRule.points, thresholds) : null;
  const pendingIsAdd = pendingRule !== null && pendingRule.points > 0;
  const allClassSelected = students.length > 0 && selectedCount === students.length;
  const confirmDescription = pendingRule
    ? allClassSelected
      ? `面向全班 ${students.length} 名学生，每人 ${signedText(pendingRule.points)} 分（共 ${signedText(pendingRule.points * students.length)} 分）。提交后会生成一个可整体撤销的批次，请核对名单与分值变化。`
      : `将给已选 ${selectedCount} 名学生每人 ${signedText(pendingRule.points)} 分（共 ${signedText(pendingRule.points * selectedCount)} 分），请确认名单与分值变化。`
    : undefined;

  return (
    <div className="cp-score-page">
      <header className="cp-page-header">
        <div>
          <span className="cp-eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            SCORING · 加减分操作台
          </span>
          <h2>加减分操作台</h2>
          <p>
            选择班级 → 勾选学生 → 点击规则。只选 1 人时立即生效，并在 Toast 中提供「撤销」；选中多人或全班会先弹出确认框，列出名单与分值变化。
          </p>
        </div>
        <div className="cp-score-head-actions">
          <Link to="/board" className="cp-btn cp-btn-secondary">
            <MonitorPlay size={16} aria-hidden="true" />
            打开大屏
          </Link>
        </div>
      </header>

      {classes.length === 0 ? (
        <section className="cp-card cp-empty" aria-label="还没有班级">
          <div className="cp-empty-icon">
            <Users size={30} aria-hidden="true" />
          </div>
          <h3>还没有班级，无法开始加减分</h3>
          <p>请先到「班级与学生」创建一个班级并添加学生；也可以在「总览」页一键载入演示数据再回来体验。</p>
          <div className="cp-empty-actions">
            <Link to="/classes" className="cp-btn cp-btn-primary">
              <Users size={16} aria-hidden="true" />
              去创建班级
            </Link>
            <Link to="/" className="cp-btn cp-btn-secondary">
              返回总览
            </Link>
          </div>
        </section>
      ) : (
        <div className="cp-score-layout">
          {/* 左侧：学生区 */}
          <section className="cp-score-students" aria-label="选择学生">
            <div className="cp-card cp-card-compact cp-score-toolbar">
              <div className="cp-score-toolbar-row">
                <label className="cp-score-class-select">
                  <Users size={16} aria-hidden="true" />
                  <span className="cp-sr-only">选择班级</span>
                  <select
                    className="cp-input cp-input-sm"
                    value={currentClassId ?? ''}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (next !== '' && next !== currentClassId) void updatePrefs({ currentClassId: next });
                    }}
                    disabled={submitting}
                    aria-label="切换班级"
                  >
                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}（{classCounts.get(item.id) ?? 0} 人）
                      </option>
                    ))}
                  </select>
                </label>
                <div className="cp-search-box cp-score-search">
                  <Search size={17} className="cp-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="cp-input cp-search-input"
                    placeholder="搜索学生姓名、学号或宠物"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="搜索学生"
                    disabled={submitting}
                  />
                  {query !== '' ? (
                    <button
                      type="button"
                      className="cp-search-clear"
                      aria-label="清空搜索"
                      onClick={() => setQuery('')}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="cp-score-toolbar-row cp-score-select-row">
                <span className="cp-score-selected-count" aria-live="polite">
                  <Check size={15} aria-hidden="true" />
                  已选 <strong>{selectedCount}</strong> / {students.length} 人
                  {filteredActive ? <span className="cp-score-filter-note">当前筛选 {filteredStudents.length} 人</span> : null}
                </span>
                <div className="cp-score-select-actions">
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary cp-btn-sm"
                    onClick={toggleSelectFiltered}
                    disabled={filteredStudents.length === 0 || submitting}
                  >
                    {allFilteredSelected
                      ? filteredActive
                        ? '取消全选筛选'
                        : '取消全选'
                      : filteredActive
                        ? `全选筛选（${filteredStudents.length}）`
                        : `全选（${filteredStudents.length}）`}
                  </button>
                  {filteredActive && filteredStudents.length !== students.length ? (
                    <button
                      type="button"
                      className="cp-btn cp-btn-secondary cp-btn-sm"
                      onClick={selectWholeClass}
                      disabled={students.length === 0 || allClassSelected || submitting}
                      title="选中本班全部在读学生（需在确认框中确认）"
                    >
                      全班（{students.length}）
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="cp-btn cp-btn-ghost cp-btn-sm"
                    onClick={clearSelection}
                    disabled={selectedCount === 0 || submitting}
                  >
                    清空
                  </button>
                </div>
              </div>
            </div>

            {students.length === 0 ? (
              <div className="cp-card cp-empty">
                <div className="cp-empty-icon">
                  <Users size={28} aria-hidden="true" />
                </div>
                <h3>「{currentClass?.name ?? '当前班级'}」还没有在读学生</h3>
                <p>请先到「班级与学生」添加或恢复学生，再回来加减分。</p>
                <div className="cp-empty-actions">
                  <Link to="/classes" className="cp-btn cp-btn-primary">
                    <Users size={16} aria-hidden="true" />
                    去添加学生
                  </Link>
                </div>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="cp-card cp-empty">
                <div className="cp-empty-icon">
                  <Search size={26} aria-hidden="true" />
                </div>
                <h3>没有找到匹配「{query.trim()}」的学生</h3>
                <p>可以按英文名、中文名、学号或宠物名搜索。</p>
                <div className="cp-empty-actions">
                  <button type="button" className="cp-btn cp-btn-secondary" onClick={() => setQuery('')}>
                    清空搜索
                  </button>
                </div>
              </div>
            ) : (
              <ul className="cp-score-grid" aria-label="学生列表">
                {filteredStudents.map((student) => {
                  const progress = levelProgress(student.growth, thresholds);
                  const selected = selectedIds.has(student.id);
                  const primary = displayName(student, displayMode);
                  const secondary =
                    displayMode === 'both'
                      ? student.studentNo
                        ? `学号 ${student.studentNo}`
                        : ''
                      : displayMode === 'english'
                        ? student.chineseName ?? ''
                        : student.englishName;
                  return (
                    <li key={student.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        className={`cp-score-card${selected ? ' is-selected' : ''}`}
                        onClick={() => toggleStudent(student.id)}
                        disabled={submitting}
                        aria-label={`${primary}，Lv.${progress.level}，成长值 ${student.growth}${selected ? '，已选中' : '，未选中'}`}
                      >
                        <span className="cp-score-card-check" aria-hidden="true">
                          {selected ? <Check size={14} strokeWidth={3} /> : null}
                        </span>
                        <PetImage
                          petId={student.petId}
                          level={progress.level}
                          size="lg"
                          alt=""
                          className="cp-score-card-pet"
                        />
                        <span className="cp-score-card-name" title={primary}>
                          {primary}
                        </span>
                        {secondary !== '' ? (
                          <span className="cp-score-card-sub" title={secondary}>
                            {secondary}
                          </span>
                        ) : (
                          <span className="cp-score-card-sub is-placeholder" aria-hidden="true">
                            &nbsp;
                          </span>
                        )}
                        <span className="cp-score-card-meta">
                          <span className={`cp-score-lv${progress.isMax ? ' is-max' : ''}`}>
                            Lv.{progress.level}
                            {progress.isMax ? ' · 满级' : ''}
                          </span>
                          <span className={`cp-growth-pill${student.growth === 0 ? ' is-zero' : ''}`}>
                            {student.growth}
                          </span>
                        </span>
                        <span className="cp-score-card-progress" aria-hidden="true">
                          <span className="cp-progress">
                            <span className="cp-progress-bar" style={{ width: `${progress.percent}%` }} />
                          </span>
                          <span className="cp-score-card-hint">
                            {progress.isMax
                              ? '已满级'
                              : `本级 ${progress.current}/${progress.required} · 差 ${progress.remaining} 升级`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 右侧：规则面板 */}
          <aside className="cp-card cp-score-rules" aria-label="规则面板">
            <div className="cp-score-rules-head">
              <div className="cp-score-rules-heading">
                <h3>
                  <Sparkles size={17} aria-hidden="true" />
                  规则面板
                </h3>
                <p className="cp-score-rules-sub" aria-live="polite">
                  {selectedCount === 0
                    ? '未选择学生：请先在左侧勾选学生'
                    : selectedCount === 1
                      ? `将应用到：${nameOf(selectedStudents[0] as Student)}`
                      : allClassSelected
                        ? `将应用到：全班 ${selectedCount} 人（需确认）`
                        : `将应用到：已选 ${selectedCount} 人（需确认）`}
                </p>
              </div>
              <Link to="/settings" className="cp-btn cp-btn-ghost cp-btn-sm" title="前往设置管理规则库">
                <Settings2 size={15} aria-hidden="true" />
                管理规则
              </Link>
            </div>

            {ruleGroups.length === 0 ? (
              <div className="cp-score-rules-empty">
                <Info size={22} aria-hidden="true" />
                <p>
                  当前班级没有可用的手动规则。可能是规则被停用、关闭了「手动计分」，或只适用于其它班级；可到设置页的规则库中开启或新增。
                </p>
                <Link to="/settings" className="cp-btn cp-btn-secondary cp-btn-sm">
                  <Settings2 size={15} aria-hidden="true" />
                  去设置规则库
                </Link>
              </div>
            ) : (
              <>
                <div className="cp-score-rule-groups">
                  {ruleGroups.map((group) => {
                    const tone = categoryToneClass(group.category);
                    const Icon = categoryIcon(group.category);
                    return (
                      <section key={group.category} className={`cp-score-rule-group ${tone}`} aria-label={group.category}>
                        <h4 className="cp-score-rule-group-title">
                          <span className="cp-score-rule-cat-icon" aria-hidden="true">
                            <Icon size={15} />
                          </span>
                          {group.category}
                          <span className="cp-score-rule-group-count">{group.rules.length}</span>
                        </h4>
                        <div className="cp-score-rule-list">
                          {group.rules.map((rule) => {
                            const points = ruleSignedPoints(rule);
                            const isAdd = points > 0;
                            return (
                              <button
                                key={rule.id}
                                type="button"
                                className={`cp-rule-btn ${isAdd ? 'is-add' : 'is-deduct'}`}
                                onClick={() => handleRuleClick(rule)}
                                disabled={submitting}
                                title={`${rule.name}：${signedText(points)} 分${
                                  selectedCount === 0 ? '（请先选择学生）' : ''
                                }`}
                              >
                                <span className="cp-rule-name">{rule.name}</span>
                                <span className="cp-rule-points">{signedText(points)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>

                <div className="cp-score-rules-foot">
                  <button
                    type="button"
                    className="cp-btn cp-btn-primary cp-score-custom-btn"
                    onClick={openCustomDialog}
                    disabled={submitting}
                  >
                    <Plus size={17} aria-hidden="true" />
                    自定义分值
                  </button>
                  <p className="cp-score-rules-hint">
                    <Info size={13} aria-hidden="true" />
                    <span>
                      共 {usableRuleCount} 条手动规则可用。只选 1 人时点击规则立即生效；多人或全班会先弹出确认框。所有加减分都会生成可撤销批次。
                    </span>
                  </p>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* 多人 / 全班规则确认 */}
      <Dialog
        open={pendingRule !== null}
        title={pendingRule ? `确认应用「${pendingRule.rule.name}」？` : '确认计分'}
        {...(confirmDescription !== undefined ? { description: confirmDescription } : {})}
        onClose={() => {
          if (!submitting) {
            setPendingRule(null);
            setDialogError(null);
          }
        }}
        size="md"
        busy={submitting}
        footer={
          <>
            <button
              type="button"
              className="cp-btn cp-btn-ghost"
              onClick={() => {
                setPendingRule(null);
                setDialogError(null);
              }}
              disabled={submitting}
            >
              取消
            </button>
            <button
              type="button"
              className={`cp-btn ${pendingIsAdd ? 'cp-btn-primary' : 'cp-btn-danger'}`}
              onClick={() => void confirmPendingRule()}
              disabled={submitting || selectedCount === 0}
              data-autofocus
            >
              {submitting
                ? '提交中…'
                : pendingRule
                  ? `确认 ${signedText(pendingRule.points)}（${selectedCount} 人）`
                  : '确认'}
            </button>
          </>
        }
      >
        {dialogError ? (
          <div className="cp-form-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{dialogError}</span>
          </div>
        ) : null}
        {pendingRule && pendingPreview ? (
          <>
            {allClassSelected ? (
              <div className="cp-score-fullclass-note">
                <Users size={15} aria-hidden="true" />
                已选中全班 {students.length} 名学生，请核对名单与分值后再确认。
              </div>
            ) : null}
            <ScorePreviewList preview={pendingPreview} nameOf={nameOf} />
          </>
        ) : null}
      </Dialog>

      {/* 自定义分值 */}
      <CustomScoreDialog
        open={customOpen}
        students={selectedStudents}
        thresholds={thresholds}
        nameOf={nameOf}
        busy={submitting}
        error={dialogError}
        onClose={() => {
          if (!submitting) {
            setCustomOpen(false);
            setDialogError(null);
          }
        }}
        onSubmit={(points, reason) => void submitCustom(points, reason)}
      />
    </div>
  );
}
