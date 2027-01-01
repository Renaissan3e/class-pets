/**
 * 总览页（/）— 设计方向「点名册的秩序 + 成长阶梯的童趣」（docs/ui-redesign-plan.md E.1）：
 *  - 页头（h2 总览）→ 无数据时只显示「三步开始使用 + 演示数据」引导卡；
 *  - 有数据：白底当前班简报卡 → 4 个统计 → 班级概览 → 最近批次；
 *  - 所有数据来自 store.snapshot；演示数据通过 features/demo 的 ensureDemoClass 标准命令写入，幂等复用演示班。
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  FileSpreadsheet,
  FolderPlus,
  History,
  ListChecks,
  MonitorPlay,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { levelOf } from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { formatDateTime, signedText } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import {
  activeClasses,
  activeStudents,
  classSummary,
  resolveCurrentClassId,
  sortedBatches,
} from '../../store/selectors';
import { DEMO_CLASS_NAME, DEMO_ROSTER, ensureDemoClass } from '../demo/demoClass';
import { loadPetPack } from '../pets/petsPack';
import { batchKindLabel, batchStatusLabel } from '../settings/exporters';
import './overview.css';

const KIND_BADGE: Record<string, string> = {
  manual: 'cp-badge cp-badge-primary',
  import: 'cp-badge cp-badge-info',
  correction: 'cp-badge cp-badge-warning',
};

const STATUS_BADGE: Record<string, string> = {
  active: 'cp-badge cp-badge-success',
  undone: 'cp-badge cp-badge-neutral',
  superseded: 'cp-badge cp-badge-warning',
};

export default function OverviewPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const persistence = useAppStore((state) => state.persistence);
  const lastError = useAppStore((state) => state.lastError);
  const clearError = useAppStore((state) => state.clearError);
  const devicePrefs = useAppStore((state) => state.devicePrefs);
  const updatePrefs = useAppStore((state) => state.updatePrefs);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [loadingDemo, setLoadingDemo] = useState(false);

  const view = useMemo(() => {
    if (snapshot === null) return null;
    const classes = activeClasses(snapshot);
    const currentClassId = resolveCurrentClassId(snapshot, devicePrefs);
    const thresholds = snapshot.settings.levelThresholds;
    const maxThreshold = thresholds[thresholds.length - 1] ?? 46;
    const maxLevel = thresholds.length;

    const classCards = classes.map((item) => {
      const summary = classSummary(snapshot, item.id);
      return {
        id: item.id,
        name: item.name,
        studentCount: summary.studentCount,
        totalGrowth: summary.totalGrowth,
        averageGrowth: summary.averageGrowth,
        maxLevelCount: summary.maxLevelCount,
        isCurrent: item.id === currentClassId,
      };
    });

    const allStudents = classes.flatMap((item) => activeStudents(snapshot, item.id));
    const totalStudents = allStudents.length;
    const totalGrowth = allStudents.reduce((sum, student) => sum + student.growth, 0);
    const averageGrowth = totalStudents === 0 ? 0 : Math.round((totalGrowth / totalStudents) * 10) / 10;
    const maxLevelCount = allStudents.filter((student) => levelOf(student.growth, thresholds) === maxLevel).length;
    const currentCard = classCards.find((card) => card.isCurrent) ?? null;
    const activeBatchCount = snapshot.batches.filter((batch) => batch.status === 'active').length;

    const classNames = new Map(snapshot.classes.map((item) => [item.id, item.name] as const));
    const recentBatches = sortedBatches(snapshot)
      .slice(0, 5)
      .map((batch) => {
        let requested = 0;
        let applied = 0;
        for (const row of batch.students) {
          requested += row.requestedDelta;
          applied += row.appliedDelta;
        }
        return {
          id: batch.id,
          title: batch.title,
          kind: batch.kind,
          status: batch.status,
          createdAt: batch.createdAt,
          className: classNames.get(batch.classId) ?? '未知班级',
          studentCount: batch.students.length,
          requested,
          applied,
        };
      });

    return {
      termName: snapshot.term.name,
      termStartedAt: snapshot.term.startedAt,
      classes: classCards,
      currentCard,
      totalStudents,
      totalGrowth,
      averageGrowth,
      maxLevelCount,
      maxThreshold,
      maxLevel,
      activeBatchCount,
      totalBatchCount: snapshot.batches.length,
      archivedClassCount: snapshot.classes.filter((item) => item.archived === true).length,
      activeRuleCount: snapshot.rules.filter((rule) => !rule.archived).length,
      totalRuleCount: snapshot.rules.length,
      recentBatches,
    };
  }, [snapshot, devicePrefs]);

  if (snapshot === null || view === null) {
    return (
      <div className="cp-ov-page">
        <header className="cp-page-header">
          <div>
            <h2>总览</h2>
          </div>
        </header>
        <div className="cp-card cp-ov-loading" aria-busy="true" aria-label="正在载入总览">
          <div className="cp-skeleton cp-ov-skeleton-line" />
          <div className="cp-skeleton cp-ov-skeleton-block" />
          <div className="cp-skeleton cp-ov-skeleton-block" />
        </div>
      </div>
    );
  }

  const isEmpty = view.classes.length === 0;

  async function loadDemoData(): Promise<void> {
    setLoadingDemo(true);
    try {
      // 用素材包里的真实宠物 id 循环分配；素材包加载失败时 ensureDemoClass 回退到内置兜底池
      let petIds: string[] = [];
      try {
        const pack = await loadPetPack();
        petIds = pack.pets.map((pet) => pet.id);
      } catch {
        petIds = [];
      }
      const result = await ensureDemoClass(petIds);
      if (!result.ok) throw new Error(result.message ?? '创建演示班级失败');
      const total = result.totalStudentCount ?? DEMO_ROSTER.length;
      const added = result.addedStudentCount ?? 0;
      showToast({
        message: result.createdClass
          ? `演示班级「${DEMO_CLASS_NAME}」已创建：${total} 名假名学生（已设为当前班）。可前往「批量导入」粘贴「英文名 + 分数」快速加分。`
          : added > 0
            ? `演示班级「${DEMO_CLASS_NAME}」已存在，已补齐 ${added} 名学生（共 ${total} 人）并设为当前班；可前往「批量导入」粘贴「英文名 + 分数」快速加分。`
            : `演示班级「${DEMO_CLASS_NAME}」已存在（${total} 名学生），已设为当前班；可前往「批量导入」粘贴「英文名 + 分数」快速加分，或去加减分 / 大屏。`,
        tone: 'success',
        durationMs: 5200,
      });
    } catch (error) {
      showToast({
        message: `载入演示数据失败：${error instanceof Error ? error.message : String(error)}`,
        tone: 'error',
      });
    } finally {
      setLoadingDemo(false);
    }
  }

  async function selectClass(classId: string, name: string): Promise<void> {
    await updatePrefs({ currentClassId: classId });
    showToast({ message: `当前班已切换为「${name}」`, tone: 'info', durationMs: 2200 });
  }

  async function goScore(classId: string): Promise<void> {
    await updatePrefs({ currentClassId: classId });
    navigate('/score');
  }

  return (
    <div className="cp-ov-page">
      <header className="cp-page-header">
        <div>
          <h2>总览</h2>
        </div>
      </header>

      {lastError ? (
        <div className="cp-banner cp-banner-danger" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span className="cp-ov-banner-text">{lastError}</span>
          <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={clearError}>
            <X size={15} aria-hidden="true" />
            知道了
          </button>
        </div>
      ) : null}

      {persistence === 'memory' ? (
        <div className="cp-banner cp-banner-warning" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>当前浏览器无法使用 IndexedDB，已进入仅内存模式：可以体验，但刷新页面后数据会丢失。</span>
        </div>
      ) : null}

      {isEmpty ? (
        <>
          <section className="cp-card cp-ov-onboarding" aria-label="首次使用引导">
            <div className="cp-ov-onboarding-main">
              <h3>三步开始使用</h3>

              <ol className="cp-ov-steps">
                <li>
                  <span className="cp-ov-step-num" aria-hidden="true">
                    1
                  </span>
                  <div className="cp-ov-step-body">
                    <strong>创建班级</strong>
                    <span>在「班级与学生」新建班级。</span>
                  </div>
                  <Link to="/classes" className="cp-btn cp-btn-primary cp-btn-sm">
                    <FolderPlus size={15} aria-hidden="true" />
                    去创建班级
                  </Link>
                </li>
                <li>
                  <span className="cp-ov-step-num" aria-hidden="true">
                    2
                  </span>
                  <div className="cp-ov-step-body">
                    <strong>添加学生</strong>
                    <span>单个添加或批量粘贴名单，并选择宠物。</span>
                  </div>
                  <Link to="/classes" className="cp-btn cp-btn-secondary cp-btn-sm">
                    <UserPlus size={15} aria-hidden="true" />
                    添加学生
                  </Link>
                </li>
                <li>
                  <span className="cp-ov-step-num" aria-hidden="true">
                    3
                  </span>
                  <div className="cp-ov-step-body">
                    <strong>开始计分</strong>
                    <span>选学生点规则，或粘贴「英文名 + 分数」批量加分。</span>
                  </div>
                  <Link to="/score" className="cp-btn cp-btn-secondary cp-btn-sm">
                    <Sparkles size={15} aria-hidden="true" />
                    去加减分
                  </Link>
                </li>
              </ol>
            </div>

            <aside className="cp-ov-demo" aria-label="演示数据">
              <strong>想先看看效果？</strong>
              <span>
                创建演示班级「{DEMO_CLASS_NAME}」和 {DEMO_ROSTER.length} 名假学生，不预置分数。
              </span>
              <button
                type="button"
                className="cp-btn cp-btn-secondary cp-ov-demo-btn"
                onClick={() => void loadDemoData()}
                disabled={loadingDemo}
                aria-busy={loadingDemo}
              >
                {loadingDemo ? <span className="cp-spinner" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                {loadingDemo ? '正在创建演示班级…' : '载入演示数据'}
              </button>
            </aside>
          </section>
        </>
      ) : (
        <>
          {/* 当前班简报卡（替代旧紫色渐变 Hero） */}
          <section className="cp-card cp-ov-brief" aria-label="当前班简报">
            <div className="cp-ov-brief-top">
              <div className="cp-ov-brief-main">
                <div className="cp-ov-brief-title">
                  <span className="cp-badge cp-badge-primary is-pill">当前班</span>
                  <h3 className="cp-ov-brief-class">{view.currentCard ? view.currentCard.name : '未选择当前班'}</h3>
                </div>
                <p className="cp-ov-brief-meta">
                  当前学期「{view.termName}」· 开始于 <span className="cp-num">{view.termStartedAt}</span>
                </p>
                <p className="cp-ov-brief-stats">
                  {view.currentCard
                    ? `${view.currentCard.studentCount} 名学生 · 平均成长值 ${view.currentCard.averageGrowth} · 满级 ${view.currentCard.maxLevelCount} 人`
                    : '还没有在读学生，前往「班级与学生」添加。'}
                </p>
              </div>
              <div className="cp-ov-brief-actions">
                <Link to="/score" className="cp-btn cp-btn-primary">
                  <Sparkles size={16} aria-hidden="true" />
                  去加减分
                </Link>
                <Link to="/board" className="cp-btn cp-btn-secondary">
                  <MonitorPlay size={16} aria-hidden="true" />
                  打开大屏
                </Link>
                <Link to="/import" className="cp-btn cp-btn-secondary">
                  <FileSpreadsheet size={16} aria-hidden="true" />
                  批量导入
                </Link>
              </div>
            </div>
            <div className="cp-ov-brief-facts">
              <span>
                <ListChecks size={14} aria-hidden="true" />
                规则 启用 {view.activeRuleCount}/{view.totalRuleCount} 条
              </span>
              <span>
                <TrendingUp size={14} aria-hidden="true" />
                成长曲线 8 级 · 满分线 {view.maxThreshold}
              </span>
            </div>
          </section>

          {/* 4 个统计 */}
          <section className="cp-ov-stat-grid" aria-label="当前学期统计">
            <div className="cp-ov-stat">
              <span className="cp-ov-stat-label">当前学期</span>
              <span className="cp-ov-stat-value cp-ov-stat-text">{view.termName}</span>
              <span className="cp-ov-stat-hint">
                开始于 {view.termStartedAt} · 有效批次 {view.activeBatchCount} / {view.totalBatchCount}
              </span>
            </div>
            <div className="cp-ov-stat">
              <span className="cp-ov-stat-label">班级 / 在读学生</span>
              <span className="cp-ov-stat-value">
                {view.classes.length} <span className="cp-ov-stat-sep">/</span> {view.totalStudents}
              </span>
              {view.archivedClassCount > 0 ? (
                <span className="cp-ov-stat-hint">已归档班级 {view.archivedClassCount} 个</span>
              ) : null}
            </div>
            <div className="cp-ov-stat">
              <span className="cp-ov-stat-label">成长值合计</span>
              <span className="cp-ov-stat-value">{view.totalGrowth}</span>
              <span className="cp-ov-stat-hint">全部班平均 {view.averageGrowth} / 人</span>
            </div>
            <div className="cp-ov-stat">
              <span className="cp-ov-stat-label">满级人数</span>
              <span className="cp-ov-stat-value">{view.maxLevelCount}</span>
              <span className="cp-ov-stat-hint">Lv.{view.maxLevel} · 满级线 {view.maxThreshold}</span>
            </div>
          </section>

          {/* 班级概览 */}
          <section className="cp-section" aria-label="班级概览">
            <div className="cp-section-head">
              <h3>班级概览</h3>
              <Link to="/classes" className="cp-btn cp-btn-ghost is-accent cp-btn-sm">
                <Users size={15} aria-hidden="true" />
                管理班级与学生
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            <div className="cp-ov-class-grid">
              {view.classes.map((card) => {
                const percent =
                  view.maxThreshold > 0
                    ? Math.max(0, Math.min(100, Math.round((card.averageGrowth / view.maxThreshold) * 100)))
                    : 0;
                return (
                  <article key={card.id} className={`cp-ov-class-card${card.isCurrent ? ' is-current' : ''}`}>
                    <header className="cp-ov-class-head">
                      <h4>{card.name}</h4>
                      {card.isCurrent ? <span className="cp-badge cp-badge-primary is-pill">当前班</span> : null}
                    </header>
                    <div className="cp-ov-class-stats">
                      <div>
                        <span>人数</span>
                        <strong className="cp-num">{card.studentCount}</strong>
                      </div>
                      <div>
                        <span>平均成长值</span>
                        <strong className="cp-num">{card.averageGrowth}</strong>
                      </div>
                      <div>
                        <span>成长值合计</span>
                        <strong className="cp-num">{card.totalGrowth}</strong>
                      </div>
                      <div>
                        <span>满级人数</span>
                        <strong className="cp-num">{card.maxLevelCount}</strong>
                      </div>
                    </div>
                    <div className="cp-ov-class-progress">
                      <div
                        className="cp-progress"
                        role="progressbar"
                        aria-label={`${card.name} 平均成长值进度`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                      >
                        <div className="cp-progress-bar" style={{ width: `${percent}%` }} />
                      </div>
                      <span className="cp-ov-class-progress-text">
                        平均 {card.averageGrowth} / 满级 {view.maxThreshold}
                      </span>
                    </div>
                    <footer className="cp-ov-class-actions">
                      {card.isCurrent ? (
                        <span className="cp-ov-current-tag">当前班</span>
                      ) : (
                        <button
                          type="button"
                          className="cp-btn cp-btn-secondary cp-btn-sm"
                          onClick={() => void selectClass(card.id, card.name)}
                        >
                          设为当前班
                        </button>
                      )}
                      <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={() => void goScore(card.id)}>
                        <Sparkles size={14} aria-hidden="true" />
                        去加减分
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 最近批次 */}
          <section className="cp-section" aria-label="最近批次">
            <div className="cp-section-head">
              <h3>最近批次</h3>
              <Link to="/history" className="cp-btn cp-btn-ghost is-accent cp-btn-sm">
                查看全部评价历史
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            {view.recentBatches.length === 0 ? (
              <div className="cp-card cp-ov-recent-empty">
                <span className="cp-ov-recent-empty-icon" aria-hidden="true">
                  <History size={18} />
                </span>
                <div>
                  <strong>还没有评价批次</strong>
                  <p>
                    去
                    <Link to="/score"> 加减分 </Link>
                    或
                    <Link to="/import"> 批量导入 </Link>
                    记一次，批次会显示在这里。
                  </p>
                </div>
              </div>
            ) : (
              <div className="cp-card cp-card-flush cp-ov-recent-card">
                <div className="cp-ov-recent-list">
                  {view.recentBatches.map((batch) => (
                    <div key={batch.id} className={`cp-ov-recent-row${batch.status !== 'active' ? ' is-inactive' : ''}`}>
                      <span className={`${KIND_BADGE[batch.kind] ?? 'cp-badge cp-badge-neutral'} cp-ov-recent-kind`}>
                        {batchKindLabel(batch.kind)}
                      </span>
                      <div className="cp-ov-recent-main">
                        <strong>{batch.title}</strong>
                        <span>
                          {batch.className} · {formatDateTime(batch.createdAt)} · {batch.studentCount} 人
                        </span>
                      </div>
                      <div className="cp-ov-recent-delta">
                        <span
                          className={`cp-ov-delta${batch.applied > 0 ? ' is-plus' : batch.applied < 0 ? ' is-minus' : ''}`}
                          title="实际变化合计（考虑 0 下限截断）"
                        >
                          {signedText(batch.applied)}
                        </span>
                        {batch.requested !== batch.applied ? <em>请求 {signedText(batch.requested)}</em> : null}
                      </div>
                      <span className={`${STATUS_BADGE[batch.status] ?? 'cp-badge cp-badge-neutral'} cp-ov-recent-status`}>
                        {batchStatusLabel(batch.status)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

        </>
      )}
    </div>
  );
}
