/**
 * 学期归档页（/archives）：
 *  - 顶部当前学期信息（名称、开始日期、学生数、本学期 active/all 批次数、成长值合计）+「开启新学期」主按钮；
 *  - 新学期向导（NewTermWizard：保留 / 清零 / 归档 清单 → 名称与日期 → 强制勾选 → 先备份再 term.startNew）；
 *  - 归档列表（倒序）：ArchiveCard 展示摘要 / 展开学生最终成长值与批次概要 / 导出 JSON、XLSX / 删除（先备份再 archive.delete）。
 */
import { useEffect, useState } from 'react';
import {
  Archive,
  CalendarPlus,
  Clock,
  Rocket,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { TermArchive } from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { ArchiveCard } from './ArchiveCard';
import { TermModal } from './Modal';
import { NewTermWizard } from './NewTermWizard';
import {
  downloadArchiveJson,
  exportArchiveScoresXlsx,
  loadPetNames,
} from '../settings/exporters';
import './term.css';

export default function ArchivesPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const backupNow = useAppStore((state) => state.backupNow);
  const { showToast } = useToast();

  const [wizardOpen, setWizardOpen] = useState(false);
  const [expandedArchives, setExpandedArchives] = useState<Record<string, boolean>>({});
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TermArchive | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [petNames, setPetNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    void loadPetNames().then((map) => {
      if (alive) setPetNames(map);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (snapshot === null) {
    return (
      <div className="cp-card cp-empty">
        <h3>正在载入学期信息…</h3>
        <p>请稍候，本机数据载入后会自动显示。</p>
      </div>
    );
  }

  const term = snapshot.term;
  const activeClassCount = snapshot.classes.filter((item) => item.archived !== true).length;
  const archivedClassCount = snapshot.classes.length - activeClassCount;
  const activeStudentCount = snapshot.students.filter((student) => student.active).length;
  const totalGrowth = snapshot.students.reduce((sum, student) => sum + student.growth, 0);
  const activeBatchCount = snapshot.batches.filter((batch) => batch.status === 'active').length;
  const totalBatchCount = snapshot.batches.length;
  const archives = [...snapshot.archives].sort((a, b) => {
    if (a.archivedAt < b.archivedAt) return 1;
    if (a.archivedAt > b.archivedAt) return -1;
    return a.id.localeCompare(b.id);
  });

  function toggleArchive(archiveId: string): void {
    setExpandedArchives((current) => ({ ...current, [archiveId]: !current[archiveId] }));
  }

  function handleExportJson(archive: TermArchive): void {
    try {
      const fileName = downloadArchiveJson(archive);
      showToast({ message: `已导出归档 JSON：${fileName}`, tone: 'success', durationMs: 5000 });
    } catch (caught) {
      showToast({
        message: `导出归档 JSON 失败：${caught instanceof Error ? caught.message : String(caught)}`,
        tone: 'error',
      });
    }
  }

  async function handleExportXlsx(archive: TermArchive): Promise<void> {
    if (exportingId !== null) return;
    setExportingId(archive.id);
    try {
      const names = Object.keys(petNames).length > 0 ? petNames : await loadPetNames();
      const result = await exportArchiveScoresXlsx(archive, names);
      showToast({
        message: `已导出归档成绩「${archive.name}」：${result.studentCount} 名在读学生（${result.fileName}）`,
        tone: 'success',
        durationMs: 5500,
      });
    } catch (caught) {
      showToast({
        message: `导出归档成绩失败：${caught instanceof Error ? caught.message : String(caught)}`,
        tone: 'error',
      });
    } finally {
      setExportingId(null);
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (deleteTarget === null || deleteBusy) return;
    const target = deleteTarget;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const backup = await backupNow('before-archive-delete', `删除归档「${target.name}」前自动备份`);
      if (backup === null) {
        setDeleteError('删除前自动备份失败，已取消删除。请检查浏览器存储空间后重试。');
        return;
      }
      const result = await dispatch({ type: 'archive.delete', archiveId: target.id });
      if (!result.ok) {
        setDeleteError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      setDeleteTarget(null);
      setExpandedArchives((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
      showToast({
        message: `已删除归档「${target.name}」（删除前已自动备份，可在 设置 → 数据与备份 中恢复）`,
        tone: 'success',
        durationMs: 6500,
      });
    } catch (caught) {
      const message = `删除归档失败：${caught instanceof Error ? caught.message : String(caught)}`;
      setDeleteError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="cp-term-page">
      <section className="cp-term-hero" aria-label="当前学期">
        <div className="cp-term-hero-main">
          <span className="cp-eyebrow">
            <Clock size={14} aria-hidden="true" />
            CURRENT TERM · 当前学期
          </span>
          <h2>{term.name}</h2>
          <p className="cp-term-hero-sub">
            开始于 <span className="cp-num">{term.startedAt}</span> · {activeClassCount} 个未归档班级
            {archivedClassCount > 0 ? `（另有 ${archivedClassCount} 个已归档班级）` : ''} · 数据仅保存在本机浏览器
          </p>

          <div className="cp-term-hero-stats">
            <div className="cp-term-hero-stat">
              <span>在读学生</span>
              <strong className="cp-num">{activeStudentCount}</strong>
              <em>全部 {snapshot.students.length} 人</em>
            </div>
            <div className="cp-term-hero-stat">
              <span>本学期批次</span>
              <strong className="cp-num">
                {activeBatchCount}
                <small> / {totalBatchCount}</small>
              </strong>
              <em>有效 / 全部（含已撤回、已更正）</em>
            </div>
            <div className="cp-term-hero-stat">
              <span>成长值合计</span>
              <strong className="cp-num">{totalGrowth}</strong>
              <em>全部学生当前成长值之和</em>
            </div>
            <div className="cp-term-hero-stat">
              <span>已归档学期</span>
              <strong className="cp-num">{archives.length}</strong>
              <em>可查看、导出与删除</em>
            </div>
          </div>
        </div>

        <div className="cp-term-hero-side">
          <button type="button" className="cp-btn cp-term-btn-primary-lg" onClick={() => setWizardOpen(true)}>
            <Rocket size={18} aria-hidden="true" />
            开启新学期
          </button>
          <p>
            <ShieldCheck size={14} aria-hidden="true" />
            成长值清零 · 旧学期归档 · 操作前自动备份
          </p>
          <ul className="cp-term-hero-facts">
            <li>保留：班级、名单、宠物选择、规则库、列策略记忆、图片标注、成长曲线、显示 / 导入设置</li>
            <li>清零：所有学生成长值 → 0（回到 Lv.1）</li>
            <li>归档：当前学期全部批次与学生最终成长值</li>
          </ul>
        </div>
      </section>

      <section className="cp-term-section" aria-label="历史归档">
        <div className="cp-section-head">
          <h3>历史归档</h3>
          <span className="cp-badge cp-badge-neutral">
            <Archive size={13} aria-hidden="true" />共 {archives.length} 个 · 按归档时间倒序
          </span>
        </div>

        {archives.length === 0 ? (
          <div className="cp-card cp-empty" aria-label="暂无归档">
            <div className="cp-empty-icon">
              <Archive size={30} aria-hidden="true" />
            </div>
            <h3>还没有学期归档</h3>
            <p>
              点击「开启新学期」后，当前学期「{term.name}」的全部批次、学生最终成长值与规则快照会被完整归档到这里；新学期从 0 成长值开始，班级、名单、宠物选择与规则全部保留。
            </p>
            <div className="cp-empty-actions">
              <button type="button" className="cp-btn cp-btn-primary" onClick={() => setWizardOpen(true)}>
                <CalendarPlus size={17} aria-hidden="true" />
                开启新学期
              </button>
              <a href="#/settings" className="cp-btn cp-btn-secondary">
                <Users size={16} aria-hidden="true" />
                前往设置管理规则与备份
              </a>
            </div>
          </div>
        ) : (
          <div className="cp-term-archive-list">
            {archives.map((archive) => (
              <ArchiveCard
                key={archive.id}
                archive={archive}
                expanded={expandedArchives[archive.id] === true}
                onToggle={() => toggleArchive(archive.id)}
                petNames={petNames}
                onExportJson={() => handleExportJson(archive)}
                onExportXlsx={() => void handleExportXlsx(archive)}
                onDelete={() => {
                  setDeleteError(null);
                  setDeleteTarget(archive);
                }}
                exportingXlsx={exportingId === archive.id}
              />
            ))}
          </div>
        )}
      </section>

      {wizardOpen ? <NewTermWizard onClose={() => setWizardOpen(false)} /> : null}

      {deleteTarget !== null ? (
        <TermModal
          open
          onClose={() => {
            if (!deleteBusy) setDeleteTarget(null);
          }}
          busy={deleteBusy}
          size="sm"
          tone="danger"
          title={`删除归档「${deleteTarget.name}」？`}
          subtitle={`${deleteTarget.startedAt} ~ ${deleteTarget.endedAt} · 归档于 ${deleteTarget.archivedAt.slice(0, 10)}`}
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-term-btn-danger-solid"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDelete()}
              >
                {deleteBusy ? '正在备份并删除…' : '确认删除归档'}
              </button>
            </>
          }
        >
          {deleteError !== null ? (
            <div className="cp-term-inline-error" role="alert">
              {deleteError}
            </div>
          ) : null}
          <div className="cp-term-stack-sm">
            <p>
              将永久删除归档「<strong>{deleteTarget.name}</strong>」：{deleteTarget.summary.classCount} 个班级 ·{' '}
              {deleteTarget.summary.studentCount} 名学生 · {deleteTarget.summary.batchCount} 个批次（有效{' '}
              {deleteTarget.summary.activeBatchCount} 个）· 总成长值 {deleteTarget.summary.totalGrowth}。
            </p>
            <div className="cp-term-warning" role="note">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                删除前会自动创建一份本机备份（原因 <code>before-archive-delete</code>），如误删可在「设置 → 数据与备份」中恢复。当前学期数据不受影响。
              </span>
            </div>
          </div>
        </TermModal>
      ) : null}
    </div>
  );
}
