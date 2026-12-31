/**
 * 总览页（/）：
 *  - 当前学期名、当前班 / 全部班统计（班级数 / 学生数 / 成长值合计 / 平均 / 满级人数）；
 *  - 班级卡片（人数、平均成长值、合计、满级人数；可设为当前班 / 直接去加减分）；
 *  - 快捷入口（加减分操作台、批量导入、打开大屏、评价历史、新学期）；
 *  - 最近批次（最新 5 条，含有效 / 已撤回 / 已更正，显示标题、时间与合计变化）；
 *  - 无班级时显示首次引导（创建班级 → 添加学生 → 开始计分，并保留「载入演示数据」）。
 * 所有数据来自 store.snapshot；演示数据通过标准命令写入，不绕过 store / IndexedDB 事务。
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderPlus,
  History,
  ListChecks,
  MonitorPlay,
  Rocket,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  X,
  type LucideIcon,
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

const QUICK_LINKS: { to: string; icon: LucideIcon; title: string; desc: string }[] = [
  { to: '/score', icon: Sparkles, title: '加减分操作台', desc: '选学生 → 点规则，生成可撤销的手动批次' },
  { to: '/import', icon: FileSpreadsheet, title: '批量导入', desc: '粘贴「英文名 + 分数」快速给全班加分；高级：反馈表明细导入' },
  { to: '/board', icon: MonitorPlay, title: '打开大屏', desc: '只读宠物卡片墙，8 阶段成长展示' },
  { to: '/history', icon: History, title: '评价历史', desc: '按批次查看明细、来源与整批撤回' },
  { to: '/archives', icon: CalendarPlus, title: '新学期 / 归档', desc: '一键归档旧学期、成长值清零，保留宠物与规则' },
];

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
      <div className="cp-card cp-empty">
        <h3>正在载入总览…</h3>
        <p>请稍候，本机数据载入后会自动显示。</p>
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
          ? `演示班级「${DEMO_CLASS_NAME}」已创建：${total} 名假名学生（已设为当前班）。可前往「批量导入」粘贴「英文名 + 分数」快速加分，或上传 ruixue-l16-single.xlsx 体验反馈表导入（黄金合计 +19）。`
          : added > 0
            ? `演示班级「${DEMO_CLASS_NAME}」已存在，已补齐 ${added} 名学生（共 ${total} 人）并设为当前班；可直接导入 ruixue-l16-single.xlsx。`
            : `演示班级「${DEMO_CLASS_NAME}」已存在（${total} 名学生），已设为当前班；可直接导入 ruixue-l16-single.xlsx 或去加减分 / 大屏。`,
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
      {lastError ? (
        <div className="cp-banner cp-banner-danger" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span style={{ flex: '1 1 auto' }}>{lastError}</span>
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

      <section className="cp-hero" aria-label="本地版说明">
        <div>
          <span className="cp-eyebrow">
            <Rocket size={14} aria-hidden="true" />
            LOCAL-FIRST · 本地版 v0.1.0
          </span>
          <h2>把每一次加减分，都变成宠物的成长</h2>
          <p>
            当前学期「{view.termName}」：自定义加减分规则、粘贴「英文名 + 分数」两列快速批量加分（也支持上传单课反馈表精细导入）、
            8 级成长曲线与 8 阶段宠物素材，每学期一键归档并保留学生的宠物选择。数据只保存在这台设备的浏览器里。
          </p>
          <div className="cp-hero-actions">
            <Link to="/score" className="cp-btn cp-btn-primary">
              <Sparkles size={17} aria-hidden="true" />
              去加减分
            </Link>
            <Link to="/board" className="cp-btn cp-btn-secondary">
              <MonitorPlay size={17} aria-hidden="true" />
              打开大屏
            </Link>
            <Link to="/import" className="cp-btn cp-btn-secondary">
              <FileSpreadsheet size={17} aria-hidden="true" />
              批量导入
            </Link>
          </div>
        </div>

        <div className="cp-hero-panel">
          <span className="cp-hero-panel-title">当前运行状态</span>
          <div className="cp-hero-fact">
            <CalendarPlus size={16} aria-hidden="true" />
            <span>
              当前学期：{view.termName}（开始于 {view.termStartedAt}）
            </span>
          </div>
          <div className="cp-hero-fact">
            <Database size={16} aria-hidden="true" />
            <span>
              {persistence === 'indexeddb'
                ? 'IndexedDB 持久化已启用：快照、同步元数据、设备偏好与最近 10 份本机备份都在本机。'
                : '未检测到 IndexedDB：当前为仅内存模式，刷新后数据会丢失。'}
            </span>
          </div>
          <div className="cp-hero-fact">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>云同步（Worker + 坚果云 WebDAV）尚未配置：本地版不联网、不上传学生数据。</span>
          </div>
          <div className="cp-hero-fact">
            <TrendingUp size={16} aria-hidden="true" />
            <span>
              成长曲线：8 级 · 满级 {view.maxThreshold}；宠物每级一张图（Lv.1–Lv.8 共 8 阶段），扣分可降级、最低 0。
            </span>
          </div>
          <div className="cp-hero-fact">
            <ListChecks size={16} aria-hidden="true" />
            <span>
              规则库：启用 {view.activeRuleCount} / {view.totalRuleCount} 条（学习 / 行为 / 健康），自动导入按固定 id 匹配。
            </span>
          </div>
        </div>
      </section>

      <section className="cp-stat-grid" aria-label="当前学期统计">
        <div className="cp-stat">
          <span className="cp-stat-label">当前学期</span>
          <span className="cp-stat-value cp-ov-stat-text">{view.termName}</span>
          <span className="cp-stat-hint">
            开始于 {view.termStartedAt} · 本学期 {view.totalBatchCount} 个批次（有效 {view.activeBatchCount} 个）
          </span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">班级 / 在读学生</span>
          <span className="cp-stat-value">
            {view.classes.length} <span className="cp-ov-stat-sep">/</span> {view.totalStudents}
          </span>
          <span className="cp-stat-hint">
            当前班：{view.currentCard ? `${view.currentCard.name}（${view.currentCard.studentCount} 人）` : '未选择'}
            {view.archivedClassCount > 0 ? ` · 已归档班级 ${view.archivedClassCount} 个` : ''}
          </span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">成长值合计（在读学生）</span>
          <span className="cp-stat-value">{view.totalGrowth}</span>
          <span className="cp-stat-hint">
            全部班平均 {view.averageGrowth} / 人
            {view.currentCard
              ? ` · 当前班合计 ${view.currentCard.totalGrowth}（平均 ${view.currentCard.averageGrowth}）`
              : ''}
          </span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">满级人数（Lv.{view.maxLevel} · 成长值 ≥ {view.maxThreshold}）</span>
          <span className="cp-stat-value">{view.maxLevelCount}</span>
          <span className="cp-stat-hint">
            全部班 {view.maxLevelCount} / {view.totalStudents} 人
            {view.currentCard ? ` · 当前班 ${view.currentCard.maxLevelCount} / ${view.currentCard.studentCount} 人` : ''}
          </span>
        </div>
      </section>

      {isEmpty ? (
        <section className="cp-card cp-ov-onboarding" aria-label="首次使用引导">
          <div className="cp-ov-onboarding-head">
            <span className="cp-ov-onboarding-icon" aria-hidden="true">
              <Rocket size={26} />
            </span>
            <div>
              <h3>欢迎使用班级宠物 · 三步开始</h3>
              <p>还没有班级。先创建班级并添加学生，之后就能在加减分操作台手动计分，或在批量导入粘贴「英文名 + 分数」给整班加分。</p>
            </div>
          </div>

          <ol className="cp-ov-steps">
            <li>
              <span className="cp-ov-step-num">1</span>
              <div className="cp-ov-step-body">
                <strong>创建班级</strong>
                <span>前往「班级与学生」新建班级（例如 E4睿学WX7）。</span>
              </div>
              <Link to="/classes" className="cp-btn cp-btn-primary cp-btn-sm">
                <FolderPlus size={15} aria-hidden="true" />
                去创建班级
              </Link>
            </li>
            <li>
              <span className="cp-ov-step-num">2</span>
              <div className="cp-ov-step-body">
                <strong>添加学生</strong>
                <span>单个添加或批量粘贴英文名 / 中文名 / 学号，并为学生选择宠物。</span>
              </div>
              <Link to="/classes" className="cp-btn cp-btn-secondary cp-btn-sm">
                <UserPlus size={15} aria-hidden="true" />
                添加学生
              </Link>
            </li>
            <li>
              <span className="cp-ov-step-num">3</span>
              <div className="cp-ov-step-body">
                <strong>开始计分</strong>
                <span>在加减分操作台选学生、点规则，或在批量导入粘贴「英文名 + 分数」一次给全班记分。</span>
              </div>
              <Link to="/score" className="cp-btn cp-btn-secondary cp-btn-sm">
                <Sparkles size={15} aria-hidden="true" />
                去加减分
              </Link>
            </li>
          </ol>

          <div className="cp-ov-demo">
            <div>
              <strong>想先看看效果？载入演示数据</strong>
              <span>
                创建 1 个演示班级「{DEMO_CLASS_NAME}」和 {DEMO_ROSTER.length} 名假名学生（与 fixtures 的
                ruixue-l16-single.xlsx 名单一致，附 8 阶段宠物；不预置分数，导入该表后黄金合计 +19，隐藏行 Hana / Lena 不计分）。
                与「批量导入」页的演示入口是同一个班级，已存在时自动复用；所有写入都走正式命令与 IndexedDB 事务，数据只保存在本机浏览器。
              </span>
            </div>
            <button type="button" className="cp-btn cp-btn-secondary" onClick={() => void loadDemoData()} disabled={loadingDemo}>
              <Sparkles size={16} aria-hidden="true" />
              {loadingDemo ? '正在创建演示班级…' : '载入演示数据'}
            </button>
          </div>
        </section>
      ) : (
        <section className="cp-section" aria-label="班级概览">
          <div className="cp-section-head">
            <h3>班级概览</h3>
            <Link to="/classes" className="cp-btn cp-btn-ghost cp-btn-sm">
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
                    {card.isCurrent ? <span className="cp-badge cp-badge-primary">当前班</span> : null}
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
                      <span className="cp-ov-current-tag">
                        <CheckCircle2 size={14} aria-hidden="true" />
                        当前班
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="cp-btn cp-btn-secondary cp-btn-sm"
                        onClick={() => void selectClass(card.id, card.name)}
                      >
                        设为当前班
                      </button>
                    )}
                    <button type="button" className="cp-btn cp-btn-primary cp-btn-sm" onClick={() => void goScore(card.id)}>
                      <Sparkles size={14} aria-hidden="true" />
                      去加减分
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="cp-section" aria-label="快捷入口">
        <div className="cp-section-head">
          <h3>快捷入口</h3>
        </div>
        <div className="cp-ov-quick-grid">
          {QUICK_LINKS.map((item) => (
            <Link key={item.to} to={item.to} className="cp-quick">
              <span className="cp-quick-icon">
                <item.icon size={20} aria-hidden="true" />
              </span>
              <strong>{item.title}</strong>
              <span>{item.desc}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="cp-section" aria-label="最近批次">
        <div className="cp-section-head">
          <h3>最近批次</h3>
          <Link to="/history" className="cp-btn cp-btn-ghost cp-btn-sm">
            查看全部评价历史
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        {view.recentBatches.length === 0 ? (
          <div className="cp-card cp-ov-recent-empty">
            <History size={22} aria-hidden="true" />
            <div>
              <strong>还没有评价批次</strong>
              <p>
                去
                <Link to="/score"> 加减分操作台 </Link>
                给一位学生点一条规则，或到
                <Link to="/import"> 批量导入 </Link>
                粘贴英文名和分数（或上传单课反馈表），第一条批次记录会出现在这里。
              </p>
            </div>
          </div>
        ) : (
          <div className="cp-card cp-ov-recent-card">
            <div className="cp-ov-recent-list">
              {view.recentBatches.map((batch) => (
                <div key={batch.id} className={`cp-ov-recent-row${batch.status !== 'active' ? ' is-inactive' : ''}`}>
                  <span className={KIND_BADGE[batch.kind] ?? 'cp-badge cp-badge-neutral'}>{batchKindLabel(batch.kind)}</span>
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
                  <span className={STATUS_BADGE[batch.status] ?? 'cp-badge cp-badge-neutral'}>
                    {batchStatusLabel(batch.status)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
