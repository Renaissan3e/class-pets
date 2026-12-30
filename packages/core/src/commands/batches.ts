/**
 * 批次撤回（清单 6.2 / 9.6）：
 *  - 按 appliedDelta 精确反向恢复：growth = max(0, growth − appliedDelta)；
 *  - superseded 批次禁止直接撤回（提示先撤回对应更正批次）；
 *  - undone 批次不可再次撤回（不可反撤回，重新操作即可）；
 *  - 撤回更正批次时，若其更正的原批次仍指向它，则原批次恢复为 active。
 */
import type { ID, Snapshot } from '../types';
import { fail, ok } from './helpers';
import type { BatchUndoCommand, BatchUndoData, CommandContext, CommandOutcome } from './types';

export function batchUndo(
  draft: Snapshot,
  cmd: BatchUndoCommand,
  ctx: CommandContext,
): CommandOutcome<BatchUndoData> {
  const index = draft.batches.findIndex((item) => item.id === cmd.batchId);
  if (index < 0) return fail('BATCH_NOT_FOUND', '批次不存在');
  const batch = draft.batches[index]!;

  if (batch.status === 'undone') return fail('BATCH_UNDONE', '该批次已撤回，不能重复撤回');
  if (batch.status === 'superseded') {
    return fail('BATCH_SUPERSEDED', '该批次已被更正，请先撤回对应的更正批次');
  }

  let restored = 0;
  const restoredStudentIds: ID[] = [];
  for (const row of batch.students) {
    const student = draft.students.find((item) => item.id === row.studentId);
    if (!student) continue;
    if (row.appliedDelta !== 0) {
      student.growth = Math.max(0, student.growth - row.appliedDelta);
      student.updatedAt = ctx.now;
    }
    restored += -row.appliedDelta;
    restoredStudentIds.push(student.id);
  }

  batch.status = 'undone';
  batch.undoneAt = ctx.now;

  let reactivatedBatchId: ID | undefined;
  if (batch.kind === 'correction' && batch.correctionOf !== undefined) {
    const previous = draft.batches.find((item) => item.id === batch.correctionOf);
    if (previous && previous.status === 'superseded' && previous.supersededBy === batch.id) {
      previous.status = 'active';
      delete previous.supersededBy;
      reactivatedBatchId = previous.id;
    }
  }

  return ok({
    batchId: batch.id,
    restored,
    restoredStudentIds,
    ...(reactivatedBatchId !== undefined ? { reactivatedBatchId } : {}),
  });
}
