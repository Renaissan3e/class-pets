/**
 * 归档卡片（E.7）：白卡 hairline + 摘要 chips + 展开查看
 * （按班级学生最终成长值 / 等级 / 进度 / 宠物、批次概要及可展开学生摘要）+ 导出 / 删除操作。
 * 表格与进度条复用 components.css 的 .cp-table* / .cp-progress 原语。
 */
import { useMemo, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Trash2,
  Users,
} from 'lucide-react';
import {
  levelOf,
  levelProgress,
  type ScoringBatch,
  type Student,
  type TermArchive,
} from '@class-pets/core';
import { formatDateTime, signedText } from '../../lib/format';
import { batchKindLabel, batchStatusLabel } from '../settings/exporters';

export interface ArchiveCardProps {
  archive: TermArchive;
  expanded: boolean;
  onToggle: () => void;
  petNames: Record<string, string>;
  onExportJson: () => void;
  onExportXlsx: () => void;
  onDelete: () => void;
  exportingXlsx: boolean;
}

const KIND_BADGE: Record<ScoringBatch['kind'], string> = {
  manual: 'cp-badge cp-badge-primary',
  import: 'cp-badge cp-badge-info',
  correction: 'cp-badge cp-badge-warning',
};

const STATUS_BADGE: Record<ScoringBatch['status'], string> = {
  active: 'cp-badge cp-badge-success',
  undone: 'cp-badge cp-badge-neutral',
  superseded: 'cp-badge cp-badge-warning',
};

interface ClassGroup {
  id: string;
  name: string;
  archived: boolean;
  students: Student[];
}

function sortStudents(list: Student[]): Student[] {
  return [...list].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.sortOrder - b.sortOrder || a.englishName.localeCompare(b.englishName);
  });
}

function batchTotals(batch: ScoringBatch): { requested: number; applied: number } {
  let requested = 0;
  let applied = 0;
  for (const row of batch.students) {
    requested += row.requestedDelta;
    applied += row.appliedDelta;
  }
  return { requested, applied };
}

export function ArchiveCard({
  archive,
  expanded,
  onToggle,
  petNames,
  onExportJson,
  onExportXlsx,
  onDelete,
  exportingXlsx,
}: ArchiveCardProps) {
  const [openBatches, setOpenBatches] = useState<Record<string, boolean>>({});

  const groups = useMemo<ClassGroup[]>(() => {
    const classes = [...archive.snapshot.classes].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'),
    );
    const classIds = new Set(classes.map((item) => item.id));
    const result: ClassGroup[] = classes.map((item) => ({
      id: item.id,
      name: item.name,
      archived: item.archived === true,
      students: sortStudents(archive.snapshot.students.filter((student) => student.classId === item.id)),
    }));
    const orphans = archive.snapshot.students.filter((student) => !classIds.has(student.classId));
    if (orphans.length > 0) {
      result.push({ id: '__orphans__', name: '未归属班级', archived: false, students: sortStudents(orphans) });
    }
    return result;
  }, [archive.snapshot.classes, archive.snapshot.students]);

  const batches = useMemo(
    () =>
      [...archive.snapshot.batches].sort((a, b) => {
        if (a.createdAt < b.createdAt) return 1;
        if (a.createdAt > b.createdAt) return -1;
        return a.id.localeCompare(b.id);
      }),
    [archive.snapshot.batches],
  );

  const studentMap = useMemo(
    () => new Map(archive.snapshot.students.map((student) => [student.id, student] as const)),
    [archive.snapshot.students],
  );

  const thresholds = archive.snapshot.levelThresholds;
  const classCount = archive.snapshot.classes.length;
  const studentCount = archive.snapshot.students.length;
  const activeStudentCount = archive.snapshot.students.filter((student) => student.active).length;

  function toggleBatch(batchId: string): void {
    setOpenBatches((current) => ({ ...current, [batchId]: !current[batchId] }));
  }

  return (
    <article className={`cp-term-archive${expanded ? ' is-expanded' : ''}`} aria-label={`归档 ${archive.name}`}>
      <header className="cp-term-archive-head">
        <div className="cp-term-archive-title">
          <span className="cp-term-archive-icon" aria-hidden="true">
            <Archive size={16} />
          </span>
          <div className="cp-term-archive-title-text">
            <h3>{archive.name}</h3>
            <p className="cp-term-archive-dates">
              <span className="cp-num">
                {archive.startedAt} ~ {archive.endedAt}
              </span>
              <span>· 归档于 {formatDateTime(archive.archivedAt)}</span>
            </p>
          </div>
        </div>
        <div className="cp-term-archive-actions">
          <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={onToggle} aria-expanded={expanded}>
            {expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
            {expanded ? '收起明细' : '展开明细'}
          </button>
          <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={onExportJson}>
            <Download size={14} aria-hidden="true" />
            导出归档 JSON
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-secondary cp-btn-sm"
            disabled={exportingXlsx}
            aria-busy={exportingXlsx}
            onClick={onExportXlsx}
          >
            {exportingXlsx ? (
              <span className="cp-spinner" aria-hidden="true" />
            ) : (
              <FileSpreadsheet size={14} aria-hidden="true" />
            )}
            {exportingXlsx ? '正在生成…' : '导出归档成绩 XLSX'}
          </button>
          <button type="button" className="cp-btn cp-btn-danger-ghost cp-btn-sm" onClick={onDelete}>
            <Trash2 size={14} aria-hidden="true" />
            删除归档
          </button>
        </div>
      </header>

      <div className="cp-term-archive-summary" aria-label="归档摘要">
        <span className="cp-term-chip">
          班级 <b className="cp-num">{archive.summary.classCount}</b>
        </span>
        <span className="cp-term-chip">
          学生 <b className="cp-num">{archive.summary.studentCount}</b>
          {activeStudentCount !== archive.summary.studentCount ? (
            <em className="cp-term-chip-note">在读 {activeStudentCount}</em>
          ) : null}
        </span>
        <span className="cp-term-chip">
          批次 <b className="cp-num">{archive.summary.activeBatchCount}</b> 有效 /{' '}
          <b className="cp-num">{archive.summary.batchCount}</b> 全部
        </span>
        <span className="cp-term-chip is-growth">
          总成长值 <b className="cp-num">{archive.summary.totalGrowth}</b>
        </span>
      </div>

      {expanded ? (
        <div className="cp-term-archive-body">
          <section className="cp-term-archive-section" aria-label="学生最终成长值">
            <div className="cp-term-archive-section-head">
              <h4>
                <Users size={15} aria-hidden="true" />
                学生最终成长值与等级
              </h4>
              <span className="cp-helper">
                按归档时的成长曲线 <code>[{thresholds.join(', ')}]</code> 计算；共 {classCount} 个班级 · {studentCount} 名学生
              </span>
            </div>

            {groups.length === 0 || studentCount === 0 ? (
              <p className="cp-term-empty-note">该学期没有学生记录。</p>
            ) : (
              groups.map((group) => (
                <div key={group.id} className="cp-term-class-block">
                  <div className="cp-term-class-head">
                    <strong>{group.name}</strong>
                    {group.archived ? <span className="cp-term-badge is-muted">已归档班级</span> : null}
                    <span className="cp-helper">
                      {group.students.filter((student) => student.active).length} 名在读
                      {group.students.some((student) => !student.active)
                        ? ` · ${group.students.filter((student) => !student.active).length} 名已删除`
                        : ''}
                    </span>
                  </div>
                  {group.students.length === 0 ? (
                    <p className="cp-term-empty-note">该班级在归档时没有学生。</p>
                  ) : (
                    <div className="cp-table-wrap cp-term-table-wrap">
                      <table className="cp-table cp-term-table">
                        <thead>
                          <tr>
                            <th scope="col">学生</th>
                            <th scope="col">学号</th>
                            <th scope="col" className="is-num">
                              最终成长值
                            </th>
                            <th scope="col">等级</th>
                            <th scope="col">本级进度</th>
                            <th scope="col">宠物</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.students.map((student) => {
                            const level = levelOf(student.growth, thresholds);
                            const progress = levelProgress(student.growth, thresholds);
                            const petName = petNames[student.petId];
                            return (
                              <tr key={student.id} className={student.active ? '' : 'is-muted'}>
                                <td>
                                  <span className="cp-term-student-name">
                                    {student.englishName}
                                    {student.chineseName ? (
                                      <span className="cp-term-student-cn">{student.chineseName}</span>
                                    ) : null}
                                    {!student.active ? <span className="cp-term-badge is-muted">已删除</span> : null}
                                  </span>
                                </td>
                                <td>{student.studentNo || '—'}</td>
                                <td className="is-num">
                                  <strong>{student.growth}</strong>
                                </td>
                                <td>
                                  <span className={`cp-term-level is-lv${level}`}>Lv.{level}</span>
                                </td>
                                <td>
                                  <div className="cp-term-progress-cell">
                                    <div
                                      className="cp-progress"
                                      role="progressbar"
                                      aria-label={`${student.englishName} 归档时本级进度`}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                      aria-valuenow={progress.percent}
                                    >
                                      <div className="cp-progress-bar" style={{ width: `${progress.percent}%` }} />
                                    </div>
                                    <span className="cp-term-progress-text cp-num">
                                      {progress.isMax ? '已满级' : `${progress.percent}% · 差 ${progress.remaining}`}
                                    </span>
                                  </div>
                                </td>
                                <td>{petName ?? student.petId}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="cp-term-archive-section" aria-label="批次概要">
            <div className="cp-term-archive-section-head">
              <h4>批次概要（{batches.length} 个，最新在前）</h4>
              <span className="cp-helper">含有效、已撤回与已被更正的批次；合计变化 = 该批次全部学生 appliedDelta 之和</span>
            </div>
            {batches.length === 0 ? (
              <p className="cp-term-empty-note">该学期没有批次记录。</p>
            ) : (
              <div className="cp-term-batch-list">
                {batches.map((batch) => {
                  const totals = batchTotals(batch);
                  const open = openBatches[batch.id] === true;
                  return (
                    <div key={batch.id} className={`cp-term-batch${open ? ' is-open' : ''}`}>
                      <div className="cp-term-batch-row">
                        <div className="cp-term-batch-main">
                          <div className="cp-term-batch-title">
                            <span className={KIND_BADGE[batch.kind]}>{batchKindLabel(batch.kind)}</span>
                            <strong>{batch.title}</strong>
                            <span className={STATUS_BADGE[batch.status]}>{batchStatusLabel(batch.status)}</span>
                          </div>
                          <div className="cp-term-batch-meta">
                            <span>{formatDateTime(batch.createdAt)}</span>
                            <span>班级：{classMapName(batch.classId, archive)}</span>
                            <span>{batch.students.length} 名学生</span>
                            {batch.source ? (
                              <span title={batch.source.fileName}>
                                来源：{batch.source.fileName}（{batch.source.sheetName}）
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="cp-term-batch-side">
                          <span className="cp-term-batch-total" title="实际变化合计（考虑 0 下限截断）">
                            合计 <b>{signedText(totals.applied)}</b>
                            {totals.requested !== totals.applied ? (
                              <em>（请求 {signedText(totals.requested)}）</em>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            className="cp-btn cp-btn-ghost cp-btn-sm cp-term-batch-toggle"
                            aria-expanded={open}
                            onClick={() => toggleBatch(batch.id)}
                          >
                            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                            {open ? '收起学生' : '学生摘要'}
                          </button>
                        </div>
                      </div>
                      {open ? (
                        batch.students.length === 0 ? (
                          <p className="cp-term-empty-note cp-term-batch-empty">该批次没有学生记录。</p>
                        ) : (
                          <div className="cp-table-wrap cp-term-table-wrap cp-term-batch-students">
                            <table className="cp-table cp-term-table">
                              <thead>
                                <tr>
                                  <th scope="col">学生</th>
                                  <th scope="col" className="is-num">
                                    请求变化
                                  </th>
                                  <th scope="col" className="is-num">
                                    实际变化
                                  </th>
                                  <th scope="col">规则汇总</th>
                                </tr>
                              </thead>
                              <tbody>
                                {batch.students.map((row) => {
                                  const student = studentMap.get(row.studentId);
                                  const label = student
                                    ? `${student.englishName}${student.chineseName ? `（${student.chineseName}）` : ''}`
                                    : row.rawName;
                                  const totalsText =
                                    row.ruleTotals.length > 0
                                      ? row.ruleTotals
                                          .map((item) => `${item.ruleName} ${signedText(item.points)}`)
                                          .join('、')
                                      : '—';
                                  return (
                                    <tr key={`${batch.id}:${row.studentId}`}>
                                      <td>{label}</td>
                                      <td className="is-num">{signedText(row.requestedDelta)}</td>
                                      <td className="is-num">
                                        <strong>{signedText(row.appliedDelta)}</strong>
                                      </td>
                                      <td>{totalsText}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </article>
  );
}

function classMapName(classId: string, archive: TermArchive): string {
  const found = archive.snapshot.classes.find((item) => item.id === classId);
  return found ? found.name : `未知班级（${classId}）`;
}
