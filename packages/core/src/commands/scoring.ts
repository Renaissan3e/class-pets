/**
 * 手动计分命令（清单 6.2）：
 *  - score.manual：按规则库某条「可手动」规则给一组同班在读学生计分；
 *  - score.custom：自定义分值（−50..+50 整数，不含 0）+ 原因。
 * 两者都生成 kind='manual' 的批次；appliedDelta = max(0, growth + requestedDelta) − growth。
 */
import {
  CUSTOM_RULE_ID,
  CUSTOM_RULE_NAME,
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
} from '../constants';
import type { BatchStudent, ID, ScoringBatch, Snapshot, Student } from '../types';
import { fail, normalizeName, ok, resolveScoringStudents, signedRulePoints } from './helpers';
import type { CommandContext, CommandOutcome, ScoreCustomCommand, ScoreData, ScoreManualCommand } from './types';

interface ScoreSpec {
  students: Student[];
  classId: ID;
  ruleId: ID;
  ruleName: string;
  /** 带符号分值 */
  points: number;
  columnName: string;
  rawText: string;
  title: string;
}

function createManualBatch(draft: Snapshot, spec: ScoreSpec, ctx: CommandContext): ScoreData {
  const batchId = ctx.newId('bat');
  let appliedTotal = 0;
  let trimmedCount = 0;

  const students: BatchStudent[] = spec.students.map((student) => {
    const requestedDelta = spec.points;
    const appliedDelta = Math.max(0, student.growth + requestedDelta) - student.growth;
    if (appliedDelta !== requestedDelta) trimmedCount += 1;
    student.growth += appliedDelta;
    student.updatedAt = ctx.now;
    appliedTotal += appliedDelta;
    return {
      studentId: student.id,
      rawName: student.englishName,
      effects: [
        {
          ruleId: spec.ruleId,
          ruleName: spec.ruleName,
          points: spec.points,
          columnName: spec.columnName,
          rawText: spec.rawText,
        },
      ],
      ruleTotals: [{ ruleId: spec.ruleId, ruleName: spec.ruleName, points: spec.points }],
      requestedDelta,
      appliedDelta,
    };
  });

  const batch: ScoringBatch = {
    id: batchId,
    kind: 'manual',
    classId: spec.classId,
    termId: draft.term.id,
    title: spec.title,
    createdAt: ctx.now,
    createdBy: { deviceId: ctx.device.deviceId, deviceName: ctx.device.deviceName },
    status: 'active',
    ruleRefs: [{ ruleId: spec.ruleId, ruleName: spec.ruleName }],
    students,
  };
  draft.batches.push(batch);

  return {
    batchId,
    batchTitle: spec.title,
    studentIds: spec.students.map((student) => student.id),
    requestedDelta: spec.points * spec.students.length,
    appliedDelta: appliedTotal,
    trimmedCount,
  };
}

export function scoreManual(
  draft: Snapshot,
  cmd: ScoreManualCommand,
  ctx: CommandContext,
): CommandOutcome<ScoreData> {
  const rule = draft.rules.find((item) => item.id === cmd.ruleId);
  if (!rule) return fail('NOT_FOUND', '规则不存在');
  if (rule.archived) return fail('INVALID', `规则「${rule.name}」已停用，请先在设置中启用`);
  if (!rule.manual || !rule.manual.enabled) {
    return fail('INVALID', `规则「${rule.name}」未开启手动加减分`);
  }
  const resolved = resolveScoringStudents(draft, cmd.studentIds);
  if (!resolved.ok) return fail(resolved.code, resolved.message);

  const points = signedRulePoints(rule);
  if (points === 0) return fail('INVALID', `规则「${rule.name}」的分值为 0，无法计分`);

  return ok(
    createManualBatch(
      draft,
      {
        students: resolved.students,
        classId: resolved.classId,
        ruleId: rule.id,
        ruleName: rule.name,
        points,
        columnName: '手动',
        rawText: rule.name,
        title: `${rule.name} · ${resolved.students.length} 人`,
      },
      ctx,
    ),
  );
}

export function scoreCustom(
  draft: Snapshot,
  cmd: ScoreCustomCommand,
  ctx: CommandContext,
): CommandOutcome<ScoreData> {
  const points = cmd.points;
  if (typeof points !== 'number' || !Number.isInteger(points)) {
    return fail('INVALID', '自定义分值必须为整数');
  }
  if (points < CUSTOM_SCORE_MIN || points > CUSTOM_SCORE_MAX) {
    return fail('INVALID', `自定义分值须在 ${CUSTOM_SCORE_MIN} 到 +${CUSTOM_SCORE_MAX} 之间`);
  }
  if (points === 0) return fail('INVALID', '自定义分值不能为 0');

  const reason = normalizeName(cmd.reason);
  if (reason.length > 100) return fail('INVALID', '原因不能超过 100 个字符');

  const resolved = resolveScoringStudents(draft, cmd.studentIds);
  if (!resolved.ok) return fail(resolved.code, resolved.message);

  const label = reason === '' ? CUSTOM_RULE_NAME : reason;
  return ok(
    createManualBatch(
      draft,
      {
        students: resolved.students,
        classId: resolved.classId,
        ruleId: CUSTOM_RULE_ID,
        ruleName: CUSTOM_RULE_NAME,
        points,
        columnName: '手动',
        rawText: label,
        title: `${label} · ${resolved.students.length} 人`,
      },
      ctx,
    ),
  );
}
