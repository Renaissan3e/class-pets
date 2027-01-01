/**
 * 手动计分命令（清单 6.2）：
 *  - score.manual：按规则库某条「可手动」规则给一组同班在读学生计分；
 *  - score.custom：自定义分值（−50..+50 整数，不含 0）+ 原因；
 *  - score.batch：批量自定义分值（每名学生一个不同的 −50..+50 整数分值）+ 课次/备注 + 日期，
 *    一次原子写入一个 kind='manual' 批次（供「粘贴导入：英文名 + 分数」使用）。
 * 三者都生成 kind='manual' 的批次；appliedDelta = max(0, growth + requestedDelta) − growth。
 */
import {
  CUSTOM_REASON_MAX_LENGTH,
  CUSTOM_RULE_ID,
  CUSTOM_RULE_NAME,
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
  DEFAULT_BATCH_ADD_LABEL,
  utcDateOf,
} from '../constants';
import type { BatchStudent, ID, LocalDate, ScoringBatch, Snapshot, Student } from '../types';
import { fail, isRecord, normalizeName, ok, resolveScoringStudents, signedRulePoints } from './helpers';
import type {
  CommandContext,
  CommandOutcome,
  ScoreBatchCommand,
  ScoreCustomCommand,
  ScoreData,
  ScoreManualCommand,
} from './types';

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
  // 手动计分只使用“班级规则库”中的规则副本（通用规则库是跨班模板，不能直接用于计分）
  const rule = draft.rules.find((item) => item.id === cmd.ruleId && item.scope !== 'all');
  if (!rule) return fail('NOT_FOUND', '班级规则不存在');
  if (!rule.manual || !rule.manual.enabled) {
    return fail('INVALID', `规则「${rule.name}」未开启手动加减分`);
  }
  const resolved = resolveScoringStudents(draft, cmd.studentIds);
  if (!resolved.ok) return fail(resolved.code, resolved.message);
  if (rule.scope !== resolved.classId) {
    return fail('INVALID', `规则「${rule.name}」不属于所选学生所在班级`);
  }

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
  if (reason.length > CUSTOM_REASON_MAX_LENGTH) return fail('INVALID', `原因不能超过 ${CUSTOM_REASON_MAX_LENGTH} 个字符`);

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

function isValidLocalDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map((part) => Number(part));
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** 批量自定义分值（粘贴导入）：一次原子写入一个 kind='manual' 批次，每生分值可不同 */
export function scoreBatch(
  draft: Snapshot,
  cmd: ScoreBatchCommand,
  ctx: CommandContext,
): CommandOutcome<ScoreData> {
  const rawItems: unknown = cmd.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return fail('INVALID', '请至少提供一名学生及其分数');
  }
  const label = normalizeName(cmd.label);
  if (label === '') return fail('INVALID', '课次/备注不能为空');
  if (label.length > CUSTOM_REASON_MAX_LENGTH) {
    return fail('INVALID', `课次/备注不能超过 ${CUSTOM_REASON_MAX_LENGTH} 个字符`);
  }

  let dateText: LocalDate;
  if (cmd.date === undefined || cmd.date === null || cmd.date === '') {
    dateText = utcDateOf(ctx.now);
  } else if (typeof cmd.date !== 'string' || !isValidLocalDate(cmd.date)) {
    return fail('INVALID', '日期格式须为 YYYY-MM-DD');
  } else {
    dateText = cmd.date;
  }

  const items: { studentId: ID; points: number }[] = [];
  const seen = new Set<ID>();
  for (let index = 0; index < rawItems.length; index += 1) {
    const raw: unknown = rawItems[index];
    const label2 = `第 ${index + 1} 项`;
    if (!isRecord(raw)) return fail('INVALID', `${label2}格式不正确`);
    const studentId = typeof raw.studentId === 'string' ? raw.studentId.trim() : '';
    if (studentId === '') return fail('INVALID', `${label2}缺少学生`);
    const points = raw.points;
    if (typeof points !== 'number' || !Number.isInteger(points)) {
      return fail('INVALID', `${label2}分数必须为整数`);
    }
    if (points === 0) return fail('INVALID', `${label2}分数不能为 0（0 分请直接跳过）`);
    if (points < CUSTOM_SCORE_MIN || points > CUSTOM_SCORE_MAX) {
      return fail('INVALID', `${label2}分数须在 ${CUSTOM_SCORE_MIN} 到 +${CUSTOM_SCORE_MAX} 之间`);
    }
    if (seen.has(studentId)) return fail('INVALID', `同一学生在本次批量加分中出现多次（${studentId}）`);
    seen.add(studentId);
    items.push({ studentId, points });
  }

  const resolved = resolveScoringStudents(draft, items.map((item) => item.studentId));
  if (!resolved.ok) return fail(resolved.code, resolved.message);
  if (resolved.students.length !== items.length) return fail('INVALID', '存在无效或重复的学生');

  const batchId = ctx.newId('bat');
  const students: BatchStudent[] = [];
  let requestedTotal = 0;
  let appliedTotal = 0;
  let trimmedCount = 0;
  for (let index = 0; index < items.length; index += 1) {
    const student = resolved.students[index] as Student;
    const item = items[index] as { studentId: ID; points: number };
    const requestedDelta = item.points;
    const appliedDelta = Math.max(0, student.growth + requestedDelta) - student.growth;
    if (appliedDelta !== requestedDelta) trimmedCount += 1;
    student.growth += appliedDelta;
    student.updatedAt = ctx.now;
    requestedTotal += requestedDelta;
    appliedTotal += appliedDelta;
    students.push({
      studentId: student.id,
      rawName: student.englishName,
      effects: [
        {
          ruleId: CUSTOM_RULE_ID,
          ruleName: CUSTOM_RULE_NAME,
          points: requestedDelta,
          columnName: '粘贴导入',
          rawText: label,
        },
      ],
      ruleTotals: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME, points: requestedDelta }],
      requestedDelta,
      appliedDelta,
    });
  }

  // 默认课次「批量加分」不重复前缀：批量加分（日期） · N 人；填写了其它课次时为 批量加分 · 第 3 课（日期） · N 人
  const title =
    label === DEFAULT_BATCH_ADD_LABEL
      ? `${DEFAULT_BATCH_ADD_LABEL}（${dateText}） · ${students.length} 人`
      : `${DEFAULT_BATCH_ADD_LABEL} · ${label}（${dateText}） · ${students.length} 人`;
  const batch: ScoringBatch = {
    id: batchId,
    kind: 'manual',
    classId: resolved.classId,
    termId: draft.term.id,
    title,
    createdAt: ctx.now,
    createdBy: { deviceId: ctx.device.deviceId, deviceName: ctx.device.deviceName },
    status: 'active',
    ruleRefs: [{ ruleId: CUSTOM_RULE_ID, ruleName: CUSTOM_RULE_NAME }],
    students,
  };
  draft.batches.push(batch);

  return ok({
    batchId,
    batchTitle: title,
    studentIds: resolved.students.map((student) => student.id),
    requestedDelta: requestedTotal,
    appliedDelta: appliedTotal,
    trimmedCount,
  });
}
