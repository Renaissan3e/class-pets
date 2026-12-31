/**
 * 设置 → 数据与备份（docs/ui-redesign-plan.md E.9）：
 *  - 导出完整 JSON（Blob 下载，文件名带日期）；导入 JSON（解析 → checkSchemaVersion + validateSnapshot → 预览 → 二次确认 → 先 backupNow('before-backup-restore') → installSnapshot）；
 *  - 导出评价明细 XLSX（当前学期全部批次扁平化）与学期成绩 XLSX（按班 + 各规则累计分）；
 *  - 本机备份列表（下载 JSON / 恢复 / 刷新）、立即备份（manual）、清除本机数据（危险，输入确认；先备份 before-clear 再 installSnapshot(createEmptySnapshot(...))，保留备份）。
 * 视觉：卡片 padding 20；表格复用共享 .cp-table；弹窗经 Modal.tsx 薄封装使用共享 Dialog；业务逻辑与原实现一致。
 */
import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileJson,
  FileSpreadsheet,
  Info,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_BACKUPS,
  checkSchemaVersion,
  createEmptySnapshot,
  validateSnapshot,
  type BackupRecord,
  type Snapshot,
} from '@class-pets/core';
import { getBackup } from '../../db/database';
import { useToast } from '../../components/ToastProvider';
import { createId, formatLocalDate } from '../../lib/context';
import { formatDateTime } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { Modal } from './Modal';
import {
  downloadBackupJson,
  downloadSnapshotJson,
  exportEvaluationXlsx,
  exportTermScoresXlsx,
  loadPetNames,
} from './exporters';

const MAX_IMPORT_JSON_BYTES = 24 * 1024 * 1024;
const CLEAR_PHRASE = '清除本机数据';

const BACKUP_REASON_LABELS: Record<string, string> = {
  manual: '手动备份',
  'before-term-reset': '开启新学期前',
  'before-import-json': '导入 JSON 前',
  'before-backup-restore': '恢复 / 导入前',
  'before-archive-delete': '删除归档前',
  'before-clear': '清除本机数据前',
  'before-cloud-overwrite': '旧版覆盖本机前',
};

function reasonLabel(reason: string): string {
  return BACKUP_REASON_LABELS[reason] ?? reason;
}

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught);
}

function backupSummary(backup: BackupRecord): string {
  const s = backup.snapshot;
  return `${s.term.name} · ${s.classes.length} 班 · ${s.students.length} 学生 · ${s.batches.length} 批次`;
}

interface ImportPreview {
  fileName: string;
  snapshot: Snapshot;
}

export function DataSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const backups = useAppStore((state) => state.backups);
  const persistence = useAppStore((state) => state.persistence);
  const backupNow = useAppStore((state) => state.backupNow);
  const refreshBackups = useAppStore((state) => state.refreshBackups);
  const installSnapshot = useAppStore((state) => state.installSnapshot);
  const updatePrefs = useAppStore((state) => state.updatePrefs);
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [exporting, setExporting] = useState<'eval' | 'scores' | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  const [manualBusy, setManualBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const [clearOpen, setClearOpen] = useState(false);
  const [clearPhrase, setClearPhrase] = useState('');
  const [clearBusy, setClearBusy] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  if (!snapshot) return null;

  // ---- JSON 导出 / 导入 ----------------------------------------------------

  function handleExportJson(): void {
    try {
      const fileName = downloadSnapshotJson(snapshot as Snapshot);
      showToast({ message: `已导出完整 JSON 快照：${fileName}`, tone: 'success' });
    } catch (caught) {
      showToast({ message: `导出失败：${errorText(caught)}`, tone: 'error' });
    }
  }

  async function handleImportFile(file: File): Promise<void> {
    setImportError(null);
    setImportPreview(null);
    setImporting(true);
    try {
      if (file.size > MAX_IMPORT_JSON_BYTES) {
        setImportError(
          `文件过大（${(file.size / 1024 / 1024).toFixed(1)} MB）：快照 JSON 上限约 8 MB，请确认选择的是完整快照 JSON 文件。`,
        );
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text()) as unknown;
      } catch (caught) {
        setImportError(`JSON 解析失败：${errorText(caught)}`);
        return;
      }
      const version = checkSchemaVersion(raw);
      if (!version.ok) {
        setImportError(version.message);
        return;
      }
      const checked = validateSnapshot(raw);
      if (!checked.ok) {
        setImportError(
          `快照校验失败（${checked.errors.length} 处问题）：${checked.errors.slice(0, 6).join('；')}${
            checked.errors.length > 6 ? ' …' : ''
          }`,
        );
        return;
      }
      setImportPreview({ fileName: file.name, snapshot: checked.snapshot });
    } catch (caught) {
      setImportError(`读取文件失败：${errorText(caught)}`);
    } finally {
      setImporting(false);
    }
  }

  async function handleConfirmImport(): Promise<void> {
    if (importPreview === null || importBusy) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const backup = await backupNow('before-backup-restore', '导入 JSON 前自动备份');
      if (backup === null) {
        setImportError('导入前自动备份失败，已取消导入。请检查浏览器存储空间后重试。');
        return;
      }
      await installSnapshot(importPreview.snapshot, {
        dirty: true,
        lastSyncedHash: null,
        pendingConflict: null,
      });
      const termName = importPreview.snapshot.term.name;
      setImportPreview(null);
      showToast({
        message: `已导入快照「${termName}」并替换本机数据（导入前已自动备份，可在本机备份中恢复）`,
        tone: 'success',
        durationMs: 6000,
      });
    } catch (caught) {
      const message = `导入失败：${errorText(caught)}`;
      setImportError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setImportBusy(false);
    }
  }

  // ---- XLSX 导出 -----------------------------------------------------------

  async function handleExportEvaluation(): Promise<void> {
    if (exporting !== null) return;
    setExporting('eval');
    try {
      const result = await exportEvaluationXlsx(snapshot as Snapshot);
      if (result.batchCount === 0) {
        showToast({ message: '当前学期还没有批次记录，无需导出评价明细', tone: 'info' });
      } else {
        showToast({
          message: `已导出评价明细：${result.batchCount} 个批次 / ${result.rowCount} 行（${result.fileName}）`,
          tone: 'success',
          durationMs: 5000,
        });
      }
    } catch (caught) {
      showToast({ message: `导出评价明细失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      setExporting(null);
    }
  }

  async function handleExportTermScores(): Promise<void> {
    if (exporting !== null) return;
    setExporting('scores');
    try {
      const petNames = await loadPetNames();
      const result = await exportTermScoresXlsx(snapshot as Snapshot, petNames);
      if (result.classCount === 0) {
        showToast({ message: '还没有未归档的班级，无需导出学期成绩', tone: 'info' });
      } else {
        showToast({
          message: `已导出学期成绩：${result.classCount} 个班级 / ${result.studentCount} 名在读学生（${result.fileName}）`,
          tone: 'success',
          durationMs: 5000,
        });
      }
    } catch (caught) {
      showToast({ message: `导出学期成绩失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      setExporting(null);
    }
  }

  // ---- 本机备份 -------------------------------------------------------------

  async function handleManualBackup(): Promise<void> {
    if (manualBusy) return;
    setManualBusy(true);
    try {
      const record = await backupNow('manual', '手动备份');
      if (record === null) {
        showToast({ message: '创建本机备份失败，请检查浏览器存储空间', tone: 'error' });
      } else {
        showToast({ message: `已创建本机备份（${formatDateTime(record.createdAt)}，保留最近 ${MAX_BACKUPS} 份）`, tone: 'success' });
      }
    } catch (caught) {
      showToast({ message: `创建本机备份失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      setManualBusy(false);
    }
  }

  async function handleRefreshBackups(): Promise<void> {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshBackups();
      showToast({ message: '已刷新本机备份列表', tone: 'info' });
    } catch (caught) {
      showToast({ message: `刷新备份列表失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDownloadBackup(backup: BackupRecord): Promise<void> {
    if (backup.id === undefined) {
      showToast({ message: '该备份缺少 id，无法读取', tone: 'error' });
      return;
    }
    try {
      const record = await getBackup(backup.id);
      if (record === undefined) {
        showToast({ message: '该备份已不存在（可能已被新的备份挤出最近 10 份）', tone: 'error' });
        await refreshBackups();
        return;
      }
      const fileName = downloadBackupJson(record);
      showToast({ message: `已下载备份 JSON：${fileName}`, tone: 'success' });
    } catch (caught) {
      showToast({ message: `下载备份失败：${errorText(caught)}`, tone: 'error' });
    }
  }

  async function handleConfirmRestore(): Promise<void> {
    if (restoreTarget === null || restoreBusy) return;
    setRestoreBusy(true);
    setRestoreError(null);
    try {
      const id = restoreTarget.id;
      if (id === undefined) {
        setRestoreError('该备份缺少 id，无法恢复');
        return;
      }
      // 先读出目标备份（避免创建新备份时把最旧的一份挤出后取不到）
      const record = await getBackup(id);
      if (record === undefined) {
        setRestoreError('该备份已不存在（可能已被新的备份挤出最近 10 份），请刷新列表后重试');
        await refreshBackups();
        return;
      }
      const safety = await backupNow('before-backup-restore', '恢复本机备份前自动备份');
      if (safety === null) {
        setRestoreError('恢复前自动备份失败，已取消恢复。请检查浏览器存储空间后重试。');
        return;
      }
      await installSnapshot(record.snapshot, {
        dirty: true,
        lastSyncedHash: null,
        pendingConflict: null,
      });
      setRestoreTarget(null);
      showToast({
        message: `已恢复备份（${formatDateTime(record.createdAt)} · ${reasonLabel(record.reason)}）；恢复前的数据已自动备份`,
        tone: 'success',
        durationMs: 6000,
      });
    } catch (caught) {
      const message = `恢复备份失败：${errorText(caught)}`;
      setRestoreError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setRestoreBusy(false);
    }
  }

  // ---- 清除本机数据 ---------------------------------------------------------

  async function handleConfirmClear(): Promise<void> {
    if (clearBusy) return;
    if (clearPhrase.trim() !== CLEAR_PHRASE) {
      setClearError(`请输入「${CLEAR_PHRASE}」以确认`);
      return;
    }
    setClearBusy(true);
    setClearError(null);
    try {
      const backup = await backupNow('before-clear', '清除本机数据前自动备份');
      if (backup === null) {
        setClearError('清除前自动备份失败，已取消清除。请检查浏览器存储空间后重试。');
        return;
      }
      const empty = createEmptySnapshot({
        now: new Date().toISOString(),
        termStartedAt: formatLocalDate(),
        newId: createId,
      });
      await installSnapshot(empty, {
        dirty: true,
        lastSyncedHash: null,
        pendingConflict: null,
      });
      await updatePrefs({ currentClassId: null, boardClassId: null });
      setClearOpen(false);
      setClearPhrase('');
      showToast({
        message: '已清除本机数据并重置为初始快照（清除前已自动备份，可在本机备份中恢复）',
        tone: 'success',
        durationMs: 6000,
      });
    } catch (caught) {
      const message = `清除本机数据失败：${errorText(caught)}`;
      setClearError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setClearBusy(false);
    }
  }

  // ---- 渲染 -----------------------------------------------------------------

  const preview = importPreview?.snapshot ?? null;
  const previewActiveStudents = preview ? preview.students.filter((student) => student.active).length : 0;
  const previewActiveBatches = preview ? preview.batches.filter((batch) => batch.status === 'active').length : 0;
  const previewActiveClasses = preview ? preview.classes.filter((item) => item.archived !== true).length : 0;

  return (
    <div className="cp-set-stack">
      {/* 1. JSON 导出 / 导入 */}
      <section className="cp-card cp-set-card" aria-label="JSON 快照导出与导入">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <FileJson size={18} aria-hidden="true" />
              完整快照 JSON（导出 / 导入）
            </h3>
            <p className="cp-set-card-desc">
              本机快照，可用于换设备迁移或手工备份。包含当前学期、班级、学生、规则库、批次、归档与全部设置。
            </p>
          </div>
          <div className="cp-set-toolbar-actions">
            <button type="button" className="cp-btn cp-btn-primary cp-btn-sm" onClick={handleExportJson}>
              <Download size={15} aria-hidden="true" />
              导出完整 JSON
            </button>
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={importing || importBusy}
              aria-busy={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {importing ? <span className="cp-spinner" aria-hidden="true" /> : <Upload size={15} aria-hidden="true" />}
              {importing ? '正在读取…' : '导入 JSON…'}
            </button>
            <input
              ref={fileInputRef}
              className="cp-sr-only"
              type="file"
              accept=".json,application/json"
              aria-label="选择要导入的 JSON 快照文件"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void handleImportFile(file);
              }}
            />
          </div>
        </div>

        {importError !== null ? (
          <div className="cp-form-error cp-set-import-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span className="cp-set-import-error-text">{importError}</span>
            <button
              type="button"
              className="cp-icon-btn cp-icon-btn-sm"
              aria-label="关闭错误提示"
              onClick={() => setImportError(null)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {preview !== null && importPreview !== null ? (
          <div className="cp-set-import-preview" aria-label="导入预览">
            <div className="cp-set-import-preview-head">
              <div>
                <strong>
                  <CheckCircle2 size={16} aria-hidden="true" /> 校验通过 · {importPreview.fileName}
                </strong>
                <span className="cp-field-hint">以下为即将导入的快照预览，请核对后确认。</span>
              </div>
              <span className="cp-badge cp-badge-success">
                schema v{preview.schemaVersion} · revision {preview.revision}
              </span>
            </div>
            <dl className="cp-set-kv cp-set-kv-compact">
              <div>
                <dt>学期名称</dt>
                <dd>{preview.term.name}</dd>
              </div>
              <div>
                <dt>开始日期</dt>
                <dd>
                  <span className="cp-num">{preview.term.startedAt}</span>
                </dd>
              </div>
              <div>
                <dt>班级数</dt>
                <dd>
                  <strong className="cp-num">{preview.classes.length}</strong> 个（在读 {previewActiveClasses} 个）
                </dd>
              </div>
              <div>
                <dt>学生数</dt>
                <dd>
                  共 <strong className="cp-num">{preview.students.length}</strong> 人（在读 {previewActiveStudents} 人）
                </dd>
              </div>
              <div>
                <dt>规则数</dt>
                <dd>
                  <strong className="cp-num">{preview.rules.length}</strong> 条（启用{' '}
                  {preview.rules.filter((rule) => !rule.archived).length} 条）
                </dd>
              </div>
              <div>
                <dt>批次数</dt>
                <dd>
                  共 <strong className="cp-num">{preview.batches.length}</strong> 个（有效 {previewActiveBatches} 个）
                </dd>
              </div>
              <div>
                <dt>归档数</dt>
                <dd>
                  <strong className="cp-num">{preview.archives.length}</strong> 个
                </dd>
              </div>
              <div>
                <dt>更新时间</dt>
                <dd>{formatDateTime(preview.clientUpdatedAt)}</dd>
              </div>
            </dl>
            <div className="cp-banner cp-banner-warning" role="note">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>
                <strong>导入将替换本机当前全部数据</strong>（当前学期 {snapshot.term.name}：{snapshot.classes.length} 个班级 /{' '}
                {snapshot.students.length} 名学生 / {snapshot.batches.length} 个批次）。确认后系统会先自动创建一份本机备份（before-backup-restore），再写入导入的快照；本操作只影响当前浏览器，不影响其他设备。
              </span>
            </div>
            <div className="cp-set-actions-row">
              <button
                type="button"
                className="cp-btn cp-btn-secondary cp-btn-sm"
                disabled={importBusy}
                onClick={() => {
                  setImportPreview(null);
                  setImportError(null);
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-primary cp-btn-sm"
                disabled={importBusy}
                aria-busy={importBusy}
                onClick={() => void handleConfirmImport()}
              >
                {importBusy ? <span className="cp-spinner" aria-hidden="true" /> : null}
                {importBusy ? '正在备份并导入…' : '确认导入并替换本机数据'}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. XLSX 导出 */}
      <section className="cp-card cp-set-card" aria-label="导出 Excel">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <FileSpreadsheet size={18} aria-hidden="true" />
              导出 Excel（XLSX）
            </h3>
            <p className="cp-set-card-desc">使用 SheetJS 在浏览器本地生成，不上传任何数据。旧学期成绩请在「学期归档」页导出。</p>
          </div>
        </div>

        <div className="cp-set-export-list">
          <div className="cp-set-export-row">
            <div className="cp-set-export-info">
              <strong>评价明细 XLSX</strong>
              <span className="cp-set-export-desc">
                当前学期全部批次按「学生 × 规则效果」扁平化：批次 / 类型 / 状态 / 时间 / 班级 / 学生 / 规则 / 来源列 / 原始值 / 分值 / 请求变化 / 实际变化；附「批次汇总」工作表（共 {snapshot.batches.length} 个批次）。
              </span>
            </div>
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={exporting !== null}
              aria-busy={exporting === 'eval'}
              onClick={() => void handleExportEvaluation()}
            >
              {exporting === 'eval' ? (
                <span className="cp-spinner" aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
              {exporting === 'eval' ? '正在生成…' : '导出评价明细'}
            </button>
          </div>
          <div className="cp-set-export-row">
            <div className="cp-set-export-info">
              <strong>学期成绩 XLSX</strong>
              <span className="cp-set-export-desc">
                按班分工作表：学生英文名 / 中文名 / 学号 / 成长值 / 等级 / 宠物 / 各规则累计分（本学期 active 批次 ruleTotals 汇总，已撤回与已被更正的批次不计）；附「学期概况」。
              </span>
            </div>
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={exporting !== null}
              aria-busy={exporting === 'scores'}
              onClick={() => void handleExportTermScores()}
            >
              {exporting === 'scores' ? (
                <span className="cp-spinner" aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
              {exporting === 'scores' ? '正在生成…' : '导出学期成绩'}
            </button>
          </div>
        </div>
      </section>

      {/* 3. 本机备份 */}
      <section className="cp-card cp-set-card" aria-label="本机备份">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <DatabaseBackup size={18} aria-hidden="true" />
              本机备份（最近 {MAX_BACKUPS} 份）
            </h3>
            <p className="cp-set-card-desc">
              开启新学期、导入 / 恢复 JSON、删除归档、清除本机数据前都会自动备份；超出 {MAX_BACKUPS} 份时自动移除最旧的一份。
              {persistence === 'memory' ? ' 当前为仅内存模式：备份只在本次会话有效，刷新后会丢失。' : ''}
            </p>
          </div>
          <div className="cp-set-toolbar-actions">
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={refreshing}
              aria-busy={refreshing}
              onClick={() => void handleRefreshBackups()}
            >
              {refreshing ? <span className="cp-spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              {refreshing ? '刷新中…' : '刷新'}
            </button>
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              disabled={manualBusy}
              aria-busy={manualBusy}
              onClick={() => void handleManualBackup()}
            >
              {manualBusy ? (
                <span className="cp-spinner" aria-hidden="true" />
              ) : (
                <DatabaseBackup size={15} aria-hidden="true" />
              )}
              {manualBusy ? '正在备份…' : '立即备份'}
            </button>
          </div>
        </div>

        {backups.length === 0 ? (
          <div className="cp-set-empty-note">
            <Info size={16} aria-hidden="true" />
            <span>还没有本机备份。点击「立即备份」创建第一份（最多保留最近 {MAX_BACKUPS} 份），之后可在任意破坏性操作前一键回滚。</span>
          </div>
        ) : (
          <div className="cp-table-wrap cp-set-backup-wrap">
            <table className="cp-table cp-set-table cp-set-backup-table">
              <thead>
                <tr>
                  <th scope="col">时间</th>
                  <th scope="col">原因</th>
                  <th scope="col">说明</th>
                  <th scope="col">内容摘要</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((backup, index) => (
                  <tr key={backup.id ?? `${backup.createdAt}-${index}`}>
                    <td className="cp-set-backup-time">{formatDateTime(backup.createdAt)}</td>
                    <td>
                      <div className="cp-set-backup-reason">
                        <span className="cp-badge cp-badge-neutral">{reasonLabel(backup.reason)}</span>
                        <code className="cp-set-backup-code">{backup.reason}</code>
                      </div>
                    </td>
                    <td>{backup.label !== backup.reason ? backup.label : '—'}</td>
                    <td className="cp-set-backup-summary">{backupSummary(backup)}</td>
                    <td>
                      <div className="cp-set-row-actions">
                        <button
                          type="button"
                          className="cp-btn cp-btn-ghost cp-btn-sm"
                          onClick={() => void handleDownloadBackup(backup)}
                        >
                          <Download size={14} aria-hidden="true" />
                          下载 JSON
                        </button>
                        <button
                          type="button"
                          className="cp-btn cp-btn-secondary cp-btn-sm"
                          onClick={() => {
                            setRestoreError(null);
                            setRestoreTarget(backup);
                          }}
                        >
                          <RotateCcw size={14} aria-hidden="true" />
                          恢复
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. 清除本机数据 */}
      <section className="cp-card cp-set-card cp-set-danger-card" aria-label="清除本机数据">
        <div className="cp-set-danger-row">
          <div>
            <h3 className="cp-set-danger-title">
              <AlertTriangle size={17} aria-hidden="true" />
              危险操作：清除本机数据
            </h3>
            <p className="cp-set-card-desc">
              把当前学期、班级、学生、批次、规则库与设置重置为初始快照（term「当前学期」+ 15 条默认规则）。清除前会自动创建本机备份（before-clear）并保留备份列表，之后可在上方备份中恢复；本操作只影响当前浏览器，不影响其他设备。
            </p>
          </div>
          <button
            type="button"
            className="cp-btn cp-btn-danger cp-set-danger-btn"
            onClick={() => {
              setClearError(null);
              setClearPhrase('');
              setClearOpen(true);
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            清除本机数据…
          </button>
        </div>
      </section>

      {/* 恢复备份确认弹窗（共享 Dialog） */}
      {restoreTarget !== null ? (
        <Modal
          open
          onClose={() => {
            if (!restoreBusy) setRestoreTarget(null);
          }}
          busy={restoreBusy}
          size="sm"
          icon={<RotateCcw size={18} aria-hidden="true" />}
          title="恢复本机备份？"
          subtitle={`${formatDateTime(restoreTarget.createdAt)} · ${reasonLabel(restoreTarget.reason)} · ${backupSummary(restoreTarget)}`}
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={restoreBusy}
                data-autofocus
                onClick={() => setRestoreTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-primary"
                disabled={restoreBusy}
                aria-busy={restoreBusy}
                onClick={() => void handleConfirmRestore()}
              >
                {restoreBusy ? <span className="cp-spinner" aria-hidden="true" /> : null}
                {restoreBusy ? '正在恢复…' : '确认恢复'}
              </button>
            </>
          }
        >
          {restoreError !== null ? (
            <div className="cp-form-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{restoreError}</span>
            </div>
          ) : null}
          <div className="cp-set-stack-sm">
            <p>
              将把本机当前数据（{snapshot.term.name} · {snapshot.classes.length} 个班级 · {snapshot.students.length} 名学生 ·{' '}
              {snapshot.batches.length} 个批次）替换为该备份中的快照。
            </p>
            <div className="cp-banner cp-banner-warning" role="note">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>恢复前会先自动创建一份本机备份（before-backup-restore），如恢复后发现选错，可在备份列表中找回当前数据。</span>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 清除本机数据确认弹窗（共享 Dialog） */}
      {clearOpen ? (
        <Modal
          open
          onClose={() => {
            if (!clearBusy) setClearOpen(false);
          }}
          busy={clearBusy}
          size="sm"
          tone="danger"
          icon={<Trash2 size={18} aria-hidden="true" />}
          iconTone="danger"
          title="清除本机数据（危险操作）"
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={clearBusy}
                onClick={() => setClearOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-danger"
                disabled={clearBusy || clearPhrase.trim() !== CLEAR_PHRASE}
                aria-busy={clearBusy}
                onClick={() => void handleConfirmClear()}
              >
                {clearBusy ? <span className="cp-spinner" aria-hidden="true" /> : null}
                {clearBusy ? '正在备份并清除…' : '确认清除本机数据'}
              </button>
            </>
          }
        >
          {clearError !== null ? (
            <div className="cp-form-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{clearError}</span>
            </div>
          ) : null}
          <div className="cp-set-stack-sm">
            <div className="cp-banner cp-banner-danger" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>
                <strong>此操作不可撤销（但会先自动备份）。</strong>
                将清空当前学期的班级、学生、批次、归档与自定义规则 / 设置，并重置为初始快照。
              </span>
            </div>
            <ul className="cp-set-list">
              <li>清除前自动创建本机备份（原因 before-clear），本机备份列表会保留，可用于恢复。</li>
              <li>本工具为纯本地工具，不会影响其他设备或其他浏览器中的数据。</li>
              <li>
                当前将清除：{snapshot.term.name} · {snapshot.classes.length} 个班级 · {snapshot.students.length} 名学生 ·{' '}
                {snapshot.batches.length} 个批次 · {snapshot.archives.length} 个归档。
              </li>
            </ul>
            <div className="cp-field">
              <label className="cp-field-label" htmlFor="cp-clear-phrase">
                请输入「{CLEAR_PHRASE}」以确认
              </label>
              <input
                id="cp-clear-phrase"
                className="cp-input"
                type="text"
                value={clearPhrase}
                autoComplete="off"
                placeholder={CLEAR_PHRASE}
                data-autofocus
                disabled={clearBusy}
                onChange={(event) => {
                  setClearPhrase(event.target.value);
                  setClearError(null);
                }}
              />
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
