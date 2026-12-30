/**
 * 总览页（/）：本地版说明 + 实时统计 + 演示数据入口 + 班级成长榜 + 快捷入口。
 * 所有数据都来自 store.snapshot（IndexedDB 中的本地快照）；演示数据通过标准命令写入。
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  History,
  ListChecks,
  MonitorPlay,
  Rocket,
  ShieldCheck,
  Sparkles,
  Table2,
  Users,
  X,
} from 'lucide-react';
import {
  RULE_IDS,
  levelProgress,
  type ClassData,
  type Command,
  type ScoreData,
  type StudentBulkAddData,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { activeClasses } from '../../store/selectors';

interface DemoStudent {
  englishName: string;
  chineseName: string;
  petId: string;
}

const DEMO_CLASS_NAME = 'E4 睿学WX7（演示）';

const DEMO_ROSTER: DemoStudent[] = [
  { englishName: 'Ada', chineseName: '小艾', petId: 'llama' },
  { englishName: 'Alex', chineseName: '小杰', petId: 'panda' },
  { englishName: 'Alice', chineseName: '小莉', petId: 'silver-cat' },
  { englishName: 'Andy', chineseName: '小安', petId: 'koel-duck' },
  { englishName: 'Elsa', chineseName: '小艾莎', petId: 'border-collie' },
  { englishName: 'Cindy', chineseName: '小欣', petId: 'westie' },
];

const QUICK_LINKS = [
  { to: '/score', icon: Sparkles, title: '加减分操作台', desc: '选学生 → 点规则，生成可撤销的手动批次' },
  { to: '/import', icon: FileSpreadsheet, title: '反馈表导入', desc: '上传单课 .xlsx，自动识别列策略并计分' },
  { to: '/board', icon: MonitorPlay, title: '课堂大屏', desc: '只读宠物卡片墙，8 阶段成长展示' },
  { to: '/history', icon: History, title: '评价历史', desc: '按批次查看明细、来源与整批撤回' },
];

export default function OverviewPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const persistence = useAppStore((state) => state.persistence);
  const lastError = useAppStore((state) => state.lastError);
  const clearError = useAppStore((state) => state.clearError);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const [loadingDemo, setLoadingDemo] = useState(false);

  const view = useMemo(() => {
    if (snapshot === null) {
      return {
        classes: [],
        activeStudentCount: 0,
        activeBatchCount: 0,
        activeRuleCount: 0,
        totalRuleCount: 0,
        ranked: [] as {
          id: string;
          englishName: string;
          chineseName?: string;
          petId: string;
          growth: number;
          className: string;
          level: number;
          percent: number;
          remaining: number;
          isMax: boolean;
        }[],
      };
    }
    const classes = activeClasses(snapshot);
    const classNames = new Map<string, string>();
    for (const item of snapshot.classes) classNames.set(item.id, item.name);
    const thresholds = snapshot.settings.levelThresholds;
    const ranked = snapshot.students
      .filter((student) => student.active)
      .map((student) => {
        const progress = levelProgress(student.growth, thresholds);
        return {
          id: student.id,
          englishName: student.englishName,
          ...(student.chineseName !== undefined ? { chineseName: student.chineseName } : {}),
          petId: student.petId,
          growth: student.growth,
          className: classNames.get(student.classId) ?? '未知班级',
          sortOrder: student.sortOrder,
          level: progress.level,
          percent: progress.percent,
          remaining: progress.remaining,
          isMax: progress.isMax,
        };
      })
      .sort((a, b) => b.growth - a.growth || a.sortOrder - b.sortOrder || a.englishName.localeCompare(b.englishName));
    return {
      classes,
      activeStudentCount: ranked.length,
      activeBatchCount: snapshot.batches.filter((batch) => batch.status === 'active').length,
      activeRuleCount: snapshot.rules.filter((rule) => !rule.archived).length,
      totalRuleCount: snapshot.rules.length,
      ranked,
    };
  }, [snapshot]);

  const maxThreshold = snapshot ? snapshot.settings.levelThresholds[snapshot.settings.levelThresholds.length - 1] : 46;
  const isEmpty = view.classes.length === 0 && view.activeStudentCount === 0;

  async function loadDemoData(): Promise<void> {
    setLoadingDemo(true);
    try {
      const classResult = await dispatch<ClassData>({ type: 'class.add', name: DEMO_CLASS_NAME });
      if (!classResult.ok) throw new Error(classResult.message);
      const classId = classResult.data.classId;

      const bulkResult = await dispatch<StudentBulkAddData>({
        type: 'student.bulkAdd',
        classId,
        items: DEMO_ROSTER,
      });
      if (!bulkResult.ok) throw new Error(bulkResult.message);
      // 顺序：Ada, Alex, Alice, Andy, Elsa, Cindy
      const [ada, alex, , , elsa, cindy] = bulkResult.data.studentIds;
      const everyone = bulkResult.data.studentIds;

      const steps: Command[] = [
        { type: 'score.manual', ruleId: RULE_IDS.oralPass, studentIds: everyone },
        { type: 'score.manual', ruleId: RULE_IDS.reciteDone, studentIds: [ada, alex, elsa] },
        { type: 'score.manual', ruleId: RULE_IDS.praise, studentIds: [ada] },
        { type: 'score.manual', ruleId: RULE_IDS.late, studentIds: [cindy] },
      ];
      for (const step of steps) {
        const scored = await dispatch<ScoreData>(step);
        if (!scored.ok) throw new Error(scored.message);
      }

      showToast({ message: `演示数据已载入：1 个班级 · ${everyone.length} 名学生 · ${steps.length} 个批次`, tone: 'success' });
    } catch (error) {
      showToast({ message: `载入演示数据失败：${error instanceof Error ? error.message : String(error)}`, tone: 'error' });
    } finally {
      setLoadingDemo(false);
    }
  }

  return (
    <>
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
            班级宠物面向英语老师自用：自定义加减分规则、复制出来的单课反馈表一键导入、8 级成长曲线、8 阶段宠物素材，
            每学期一键归档并保留学生的宠物选择。当前版本先把本地数据与核心计分跑通，数据只保存在这台设备的浏览器里。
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
              导入反馈表
            </Link>
          </div>
        </div>

        <div className="cp-hero-panel">
          <span className="cp-hero-panel-title">当前运行状态</span>
          <div className="cp-hero-fact">
            <Database size={16} aria-hidden="true" />
            <span>
              {persistence === 'indexeddb'
                ? 'IndexedDB 持久化已启用：快照、同步元数据、设备偏好与最近 10 份本机备份都在本机。'
                : '未检测到 IndexedDB：当前为仅内存模式。'}
            </span>
          </div>
          <div className="cp-hero-fact">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>云同步（Worker + 坚果云 WebDAV）尚未配置；本地版不联网、不上传学生数据。</span>
          </div>
          <div className="cp-hero-fact">
            <Table2 size={16} aria-hidden="true" />
            <span>
              成长曲线：8 级 · 满级 {maxThreshold}；宠物每级一张图（Lv.1–Lv.8 共 8 阶段），扣分可降级、最低 0。
            </span>
          </div>
          <div className="cp-hero-fact">
            <ListChecks size={16} aria-hidden="true" />
            <span>默认 15 条规则（学习 / 行为 / 健康），批次记账、按 appliedDelta 精确撤回。</span>
          </div>
        </div>
      </section>

      <section className="cp-stat-grid" aria-label="当前学期统计">
        <div className="cp-stat">
          <span className="cp-stat-label">当前学期</span>
          <span className="cp-stat-value" style={{ fontSize: 20, lineHeight: 1.6 }}>
            {snapshot?.term.name ?? '—'}
          </span>
          <span className="cp-stat-hint">开始于 {snapshot?.term.startedAt ?? '—'}</span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">班级 / 在读学生</span>
          <span className="cp-stat-value">
            {view.classes.length} <span style={{ fontSize: 16, color: 'var(--cp-text-muted)' }}>/</span>{' '}
            {view.activeStudentCount}
          </span>
          <span className="cp-stat-hint">已归档班级 {snapshot ? snapshot.classes.filter((item) => item.archived === true).length : 0} 个</span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">生效中的批次</span>
          <span className="cp-stat-value">{view.activeBatchCount}</span>
          <span className="cp-stat-hint">
            共 {snapshot?.batches.length ?? 0} 个批次（含已撤回 / 已更正）
          </span>
        </div>
        <div className="cp-stat">
          <span className="cp-stat-label">启用规则</span>
          <span className="cp-stat-value">
            {view.activeRuleCount} <span style={{ fontSize: 16, color: 'var(--cp-text-muted)' }}>/ {view.totalRuleCount}</span>
          </span>
          <span className="cp-stat-hint">自动导入按固定 id 匹配，改名不影响</span>
        </div>
      </section>

      {isEmpty ? (
        <section className="cp-card cp-empty" aria-label="开始使用">
          <div className="cp-empty-icon">
            <Users size={30} aria-hidden="true" />
          </div>
          <h3>还没有班级，先试试演示数据？</h3>
          <p>
            点击「载入演示数据」会创建 1 个演示班级「{DEMO_CLASS_NAME}」、6 名学生（附 8 阶段宠物）并写入 4 条示例加减分批次。
            所有写入都走正式命令与 IndexedDB 事务，数据只保存在本机浏览器。之后可在「班级与学生」中自行创建真实班级（下一阶段开放界面）。
          </p>
          <div className="cp-empty-actions">
            <button type="button" className="cp-btn cp-btn-primary" onClick={() => void loadDemoData()} disabled={loadingDemo}>
              <Sparkles size={17} aria-hidden="true" />
              {loadingDemo ? '正在写入演示数据…' : '载入演示数据'}
            </button>
            <Link to="/classes" className="cp-btn cp-btn-secondary">
              查看班级与学生
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : (
        <section className="cp-section" aria-label="成长榜">
          <div className="cp-section-head">
            <h3>成长榜</h3>
            <Link to="/classes" className="cp-btn cp-btn-ghost cp-btn-sm">
              班级与学生
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="cp-card" style={{ padding: 'var(--cp-space-4)' }}>
            {view.ranked.length === 0 ? (
              <p style={{ padding: 'var(--cp-space-4)', color: 'var(--cp-text-secondary)' }}>
                还没有在读学生。前往「班级与学生」添加，或在空班级中重新载入演示数据。
              </p>
            ) : (
              <div className="cp-list">
                {view.ranked.slice(0, 10).map((student, index) => (
                  <div className="cp-list-row" key={student.id} style={{ border: 'none', background: index % 2 === 0 ? 'var(--cp-primary-softer)' : 'transparent' }}>
                    <span className={`cp-rank${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
                    <div style={{ flex: '0 0 168px', minWidth: 0 }}>
                      <div className="cp-list-row-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {student.englishName}
                        {student.chineseName ? (
                          <span style={{ color: 'var(--cp-text-muted)', fontWeight: 500, marginLeft: 6, fontSize: 12.5 }}>
                            {student.chineseName}
                          </span>
                        ) : null}
                      </div>
                      <div className="cp-list-row-sub">
                        {student.className} · 宠物 {student.petId}
                      </div>
                    </div>
                    <div style={{ flex: '1 1 160px', display: 'flex', alignItems: 'center', gap: 12, minWidth: 120 }}>
                      <span className="cp-badge cp-badge-primary">Lv.{student.level}</span>
                      <div
                        className="cp-progress"
                        role="progressbar"
                        aria-label={`${student.englishName} 本级进度`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={student.percent}
                      >
                        <div className="cp-progress-bar" style={{ width: `${student.percent}%` }} />
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--cp-text-muted)', whiteSpace: 'nowrap' }}>
                        {student.isMax ? '已满级' : `差 ${student.remaining} 升级`}
                      </span>
                    </div>
                    <span className={`cp-growth-pill${student.growth === 0 ? ' is-zero' : ''}`} title="当前成长值">
                      {student.growth}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="cp-section" aria-label="快捷入口">
        <div className="cp-section-head">
          <h3>快捷入口</h3>
          <span className="cp-badge cp-badge-neutral">路由已就绪 · 业务页面下一阶段接入</span>
        </div>
        <div className="cp-quick-grid">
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

      <section className="cp-banner cp-banner-info" aria-label="阶段说明">
        <CheckCircle2 size={18} aria-hidden="true" />
        <span>
          本阶段已交付：npm workspaces 脚手架、纯函数核心（计分策略 / 命令 / 撤回 / 更正 / 新学期 / 同步决策，140+ 单测）、
          Dexie 数据层与事务写路径（多标签页广播）、HashRouter 布局与占位路由。业务页面、反馈表解析与同步引擎将在后续阶段接入。
        </span>
      </section>
    </>
  );
}
