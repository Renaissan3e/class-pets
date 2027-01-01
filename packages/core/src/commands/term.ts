/**
 * 新学期与归档（清单 6.5）：
 *  - term.startNew：归档当前学期（班级/学生含 petId/规则/模板/图片标签/批次/成长曲线），
 *    保留班级、名单与宠物选择、规则库、列策略记忆、图片标签库、成长曲线与其它设置；
 *    所有学生 growth 清零；当前学期批次清空；term 换新名称/开始日期/新 id。
 *  - archive.delete：删除归档（二次确认与备份由调用方/Store 负责；归档写入后不可变）。
 */
import { RULE_MODEL_VERSION, utcDateOf } from '../constants';
import type { Snapshot, TermArchive, TermArchiveSnapshot } from '../types';
import { deepClone, fail, isRecord, normalizeName, ok } from './helpers';
import type {
  ArchiveDeleteCommand,
  ArchiveDeleteData,
  CommandContext,
  CommandOutcome,
  TermStartNewCommand,
  TermStartNewData,
} from './types';

const LOCAL_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function termStartNew(
  draft: Snapshot,
  cmd: TermStartNewCommand,
  ctx: CommandContext,
): CommandOutcome<TermStartNewData> {
  const name = normalizeName(cmd.name);
  if (name === '') return fail('INVALID', '新学期名称不能为空');
  const startedAt = cmd.startedAt ?? utcDateOf(ctx.now);
  if (typeof startedAt !== 'string' || !LOCAL_DATE_PATTERN.test(startedAt)) {
    return fail('INVALID', '新学期开始日期格式应为 YYYY-MM-DD');
  }

  const archiveId = ctx.newId('arc');
  const termId = ctx.newId('term');

  const snapshot: TermArchiveSnapshot = deepClone({
    classes: draft.classes,
    students: draft.students,
    rules: draft.rules,
    ruleModelVersion: draft.ruleModelVersion ?? RULE_MODEL_VERSION,
    templates: draft.templates,
    imageLibrary: draft.imageLibrary,
    batches: draft.batches,
    levelThresholds: draft.settings.levelThresholds,
  });

  const archive: TermArchive = {
    id: archiveId,
    name: draft.term.name,
    startedAt: draft.term.startedAt,
    endedAt: startedAt,
    archivedAt: ctx.now,
    summary: {
      classCount: snapshot.classes.length,
      studentCount: snapshot.students.length,
      batchCount: snapshot.batches.length,
      totalGrowth: snapshot.students.reduce((sum, student) => sum + student.growth, 0),
      activeBatchCount: snapshot.batches.filter((batch) => batch.status === 'active').length,
    },
    snapshot,
  };
  draft.archives.push(archive);

  // 新学期：保留班级/名单/petId/规则/模板/图片标签/成长曲线与其它设置；清零成长值、清空批次
  draft.term = { id: termId, name, startedAt };
  let resetStudentCount = 0;
  for (const student of draft.students) {
    if (student.growth !== 0) {
      student.growth = 0;
      student.updatedAt = ctx.now;
      resetStudentCount += 1;
    }
  }
  draft.batches = [];

  return ok({
    archiveId,
    termId,
    archivedBatchCount: archive.summary.batchCount,
    resetStudentCount,
  });
}

export function archiveDelete(
  draft: Snapshot,
  cmd: ArchiveDeleteCommand,
  ctx: CommandContext,
): CommandOutcome<ArchiveDeleteData> {
  if (!isRecord(cmd) || typeof cmd.archiveId !== 'string') return fail('INVALID', '缺少归档 id');
  const index = draft.archives.findIndex((item) => item.id === cmd.archiveId);
  if (index < 0) return fail('NOT_FOUND', '归档不存在');
  draft.archives.splice(index, 1);
  void ctx;
  return ok({ archiveId: cmd.archiveId });
}
