/**
 * import.apply（清单 6.2 / 9.5 / 9.6）
 *
 * 原子应用一个 ImportPlan：
 *  - 同班同 term 同课次已有 active 的 import/correction 批次：
 *      · sourceHash 相同 → 内容未变化，返回 outcome='unchanged'（快照不变，nochange=true）；
 *      · 不同 → 生成更正批次（kind='correction', correctionOf=原 active 批次 id），原批次转 superseded；
 *  - 更正按「每生每规则」求差值：delta = newTotals（本次全量）− oldTotals（当前生效链累计）。
 *      oldTotals 沿 active 批次的 correctionOf 链回溯，把根导入与链上各更正批次的 ruleTotals 相加
 *      （单次更正时即原导入批次的 ruleTotals；连续多次更正时得到当前真正生效的每规则累计值）。
 *      未出现在本次表中的学生不变（不当作 0）；
 *  - 更正批次的 effects / ruleTotals 均为差值，columnName='更正'，rawText=''；
 *  - 新批次 requestedDelta = Σ ruleTotals.points；appliedDelta = max(0, growth + requestedDelta) − growth；
 *  - 可附带新增学生（newStudents，原子创建）、列策略记忆（template）与图片标签（imageLabels）。
 */
import { LESSON_NO_MAX, LESSON_NO_MIN } from '../constants';
import type {
  BatchEffect,
  BatchRuleTotal,
  BatchStudent,
  ID,
  ImportSource,
  ScoringBatch,
  Snapshot,
  Student,
} from '../types';
import {
  activeStudentsOf,
  cleanOptionalText,
  deepClone,
  fail,
  findActiveClass,
  isNameTaken,
  isValidEnglishName,
  isRecord,
  normalizeEnglishName,
  normalizeName,
  ok,
  okNochange,
  renumberClassStudents,
  resolveRuleName,
} from './helpers';
import { applyImageLabel, applyTemplateUpsert } from './templates';
import type {
  CommandContext,
  CommandOutcome,
  ImportApplyCommand,
  ImportApplyData,
  ImportPlanNewStudent,
} from './types';

/** 本次导入内的临时键规范化：去空白 + 小写 */
function normalizePlanKey(raw: string): string {
  return normalizeName(raw).toLowerCase();
}

function sanitizeEffects(raw: unknown): { ok: true; value: BatchEffect[] } | { ok: false; message: string } {
  if (!Array.isArray(raw)) return { ok: false, message: 'effects 必须为数组' };
  const result: BatchEffect[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return { ok: false, message: 'effect 格式不正确' };
    const ruleId = typeof item.ruleId === 'string' ? item.ruleId.trim() : '';
    if (ruleId === '') return { ok: false, message: 'effect 缺少 ruleId' };
    const points = item.points;
    if (typeof points !== 'number' || !Number.isInteger(points)) {
      return { ok: false, message: `effect（${ruleId}）的 points 必须为整数` };
    }
    result.push({
      ruleId,
      ruleName: typeof item.ruleName === 'string' ? item.ruleName : '',
      points,
      columnName: typeof item.columnName === 'string' ? item.columnName : '',
      rawText: typeof item.rawText === 'string' ? item.rawText : item.rawText === null || item.rawText === undefined ? '' : String(item.rawText),
    });
  }
  return { ok: true, value: result };
}

/** 沿 correctionOf 链回溯，累计某学生当前生效的每规则总分（根导入 + 链上所有更正） */
function buildEffectiveTotals(prev: ScoringBatch, allBatches: readonly ScoringBatch[]): Map<ID, Map<ID, BatchRuleTotal>> {
  const chain: ScoringBatch[] = [];
  const guard = new Set<ID>();
  let cursor: ScoringBatch | undefined = prev;
  while (cursor !== undefined && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    chain.push(cursor);
    const previousId: ID | undefined = cursor.correctionOf;
    cursor = previousId === undefined ? undefined : allBatches.find((batch) => batch.id === previousId);
  }

  const totalsByStudent = new Map<ID, Map<ID, BatchRuleTotal>>();
  for (const batch of chain) {
    for (const row of batch.students) {
      let byRule = totalsByStudent.get(row.studentId);
      if (!byRule) {
        byRule = new Map();
        totalsByStudent.set(row.studentId, byRule);
      }
      for (const total of row.ruleTotals) {
        const existing = byRule.get(total.ruleId);
        if (existing) existing.points += total.points;
        else byRule.set(total.ruleId, { ruleId: total.ruleId, ruleName: total.ruleName, points: total.points });
      }
    }
  }
  return totalsByStudent;
}

export function importApply(
  draft: Snapshot,
  cmd: ImportApplyCommand,
  ctx: CommandContext,
): CommandOutcome<ImportApplyData> {
  if (!isRecord(cmd.plan)) return fail('INVALID', '导入计划格式不正确');
  const plan = cmd.plan;

  if (!findActiveClass(draft, plan.classId)) return fail('NOT_FOUND', '班级不存在或已删除');
  if (!isRecord(plan.source)) return fail('INVALID', '导入计划缺少来源信息');
  const source = plan.source;
  const lessonNo = source.lessonNo;
  if (
    typeof lessonNo !== 'number' ||
    !Number.isInteger(lessonNo) ||
    lessonNo < LESSON_NO_MIN ||
    lessonNo > LESSON_NO_MAX
  ) {
    return fail('INVALID', `课次号须为 ${LESSON_NO_MIN}–${LESSON_NO_MAX} 的整数`);
  }
  if (typeof source.sourceHash !== 'string' || source.sourceHash.trim() === '') {
    return fail('INVALID', '导入计划缺少 sourceHash');
  }
  if (!Array.isArray(plan.rows)) return fail('INVALID', '导入计划缺少学生行');

  // 1) 同班同 term 同课次当前 active 的导入/更正批次
  const prev = draft.batches.find(
    (batch) =>
      batch.classId === plan.classId &&
      batch.termId === draft.term.id &&
      batch.status === 'active' &&
      (batch.kind === 'import' || batch.kind === 'correction') &&
      batch.source !== undefined &&
      batch.source.lessonNo === lessonNo,
  );

  // 2) 内容完全相同 → 跳过（不产生批次、不改快照）
  if (prev && prev.source?.sourceHash === source.sourceHash) {
    return okNochange({ outcome: 'unchanged', batchId: prev.id });
  }

  if (plan.rows.length === 0) return fail('INVALID', '导入计划中没有可计分的学生行');

  // 3) 校验新增学生定义
  const newDefinitions = Array.isArray(plan.newStudents) ? plan.newStudents : [];
  const newKeyMap = new Map<string, ImportPlanNewStudent>();
  for (const def of newDefinitions) {
    if (!isRecord(def)) return fail('INVALID', '新增学生信息格式不正确');
    const keySource = typeof def.key === 'string' && def.key.trim() !== '' ? def.key : def.englishName;
    const key = normalizePlanKey(typeof keySource === 'string' ? keySource : '');
    if (key === '') return fail('INVALID', '新增学生缺少姓名');
    if (newKeyMap.has(key)) return fail('DUPLICATE', `新增学生「${String(def.englishName)}」重复`);
    newKeyMap.set(key, def);
  }

  // 4) 校验行（学生引用、effects、重复目标）
  interface ResolvedRow {
    rawName: string;
    studentId?: ID;
    newKey?: string;
    effects: BatchEffect[];
    student?: Student;
  }
  const resolvedRows: ResolvedRow[] = [];
  const seenTargets = new Set<string>();
  for (let i = 0; i < plan.rows.length; i += 1) {
    const row = plan.rows[i]!;
    if (!isRecord(row)) return fail('INVALID', `第 ${i + 1} 行格式不正确`);
    const rawName = typeof row.rawName === 'string' ? row.rawName : '';
    const label = rawName === '' ? '未命名' : rawName;
    const hasStudentId = typeof row.studentId === 'string' && row.studentId !== '';
    const hasNewKey = typeof row.newStudentKey === 'string' && row.newStudentKey !== '';
    if (hasStudentId === hasNewKey) {
      return fail('INVALID', `第 ${i + 1} 行（${label}）必须且只能指定 studentId 或 newStudentKey 之一`);
    }
    const effects = sanitizeEffects(row.effects);
    if (!effects.ok) return fail('INVALID', `第 ${i + 1} 行（${label}）：${effects.message}`);

    if (hasStudentId) {
      const student = draft.students.find((item) => item.id === row.studentId);
      if (!student) return fail('NOT_FOUND', `第 ${i + 1} 行（${label}）学生不存在（${String(row.studentId)}）`);
      if (!student.active) {
        return fail('INVALID', `第 ${i + 1} 行（${label}）：学生「${student.englishName}」已删除，不能导入计分`);
      }
      if (student.classId !== plan.classId) {
        return fail('INVALID', `第 ${i + 1} 行（${label}）：学生「${student.englishName}」不在该班级`);
      }
      const targetKey = `existing:${student.id}`;
      if (seenTargets.has(targetKey)) {
        return fail('INVALID', `导入计划中同一学生「${student.englishName}」出现多次`);
      }
      seenTargets.add(targetKey);
      resolvedRows.push({
        rawName: rawName === '' ? student.englishName : rawName,
        studentId: student.id,
        effects: effects.value,
        student,
      });
    } else {
      const key = normalizePlanKey(row.newStudentKey as string);
      const def = newKeyMap.get(key);
      if (!def) {
        return fail('INVALID', `第 ${i + 1} 行（${label}）引用的新增学生「${String(row.newStudentKey)}」不在 newStudents 中`);
      }
      const targetKey = `new:${key}`;
      if (seenTargets.has(targetKey)) {
        return fail('INVALID', `导入计划中新增学生「${String(def.englishName)}」出现多次`);
      }
      seenTargets.add(targetKey);
      resolvedRows.push({
        rawName: rawName === '' ? String(def.englishName) : rawName,
        newKey: key,
        effects: effects.value,
      });
    }
  }

  // 5) 原子创建新增学生（按 newStudents 顺序追加到班级末尾；重名/非法英文名则整单失败）
  const existingActive = activeStudentsOf(draft, plan.classId);
  const appendBase = existingActive.length === 0 ? 0 : (existingActive[existingActive.length - 1] as Student).sortOrder;
  const keyToStudent = new Map<string, Student>();
  const newStudentIds: ID[] = [];
  for (const [key, def] of newKeyMap) {
    const englishName = normalizeEnglishName(def.englishName);
    if (englishName === '') return fail('INVALID', '新增学生的英文名必填');
    if (!isValidEnglishName(englishName)) return fail('INVALID', `新增学生英文名「${englishName}」须包含英文字母`);
    if (isNameTaken(draft, plan.classId, englishName)) {
      return fail('DUPLICATE', `本班已存在英文名为「${englishName}」的在读学生，不能重复新增`);
    }
    const chineseName = cleanOptionalText(def.chineseName);
    const studentNo = cleanOptionalText(def.studentNo);
    const petId = typeof def.petId === 'string' ? def.petId.trim() : '';
    const student: Student = {
      id: ctx.newId('stu'),
      classId: plan.classId,
      englishName,
      ...(chineseName !== undefined ? { chineseName } : {}),
      ...(studentNo !== undefined ? { studentNo } : {}),
      petId,
      growth: 0,
      sortOrder: appendBase + newStudentIds.length + 1,
      active: true,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    };
    draft.students.push(student);
    keyToStudent.set(key, student);
    newStudentIds.push(student.id);
  }
  if (newStudentIds.length > 0) renumberClassStudents(draft, plan.classId);

  for (const row of resolvedRows) {
    if (row.student === undefined && row.newKey !== undefined) {
      const created = keyToStudent.get(row.newKey);
      if (!created) return fail('INVALID', `新增学生引用无效（${row.newKey}）`);
      row.student = created;
    }
  }

  // 6) 可选的列策略记忆 / 图片标签
  let templateId: ID | undefined =
    typeof source.templateId === 'string' && source.templateId !== '' ? source.templateId : undefined;
  if (plan.template !== undefined) {
    const saved = applyTemplateUpsert(draft, plan.template, ctx);
    if (!saved.ok) return fail(saved.code, saved.message);
    templateId = saved.data.templateId;
  }
  if (Array.isArray(plan.imageLabels)) {
    for (const label of plan.imageLabels) {
      if (!isRecord(label)) return fail('INVALID', '图片标签格式不正确');
      const applied = applyImageLabel(draft, label.hash, label.label, label.note, ctx);
      if (!applied.ok) return fail(applied.code, applied.message);
    }
  }

  // 7) 逐生求差值 / 全量并截断落账
  const isCorrection = prev !== undefined;
  const effectiveTotals = prev ? buildEffectiveTotals(prev, draft.batches) : null;
  const newBatchId = ctx.newId('bat');
  const ruleRefs = new Map<ID, string>();
  const batchStudents: BatchStudent[] = [];
  let totalRequested = 0;
  let totalApplied = 0;

  for (const row of resolvedRows) {
    const student = row.student as Student;

    // 本次全量每规则汇总
    const newTotals = new Map<ID, BatchRuleTotal>();
    for (const effect of row.effects) {
      if (effect.points === 0) continue; // 0 分效果不计入
      const ruleName = effect.ruleName !== '' ? effect.ruleName : resolveRuleName(draft, effect.ruleId);
      const existing = newTotals.get(effect.ruleId);
      if (existing) existing.points += effect.points;
      else newTotals.set(effect.ruleId, { ruleId: effect.ruleId, ruleName, points: effect.points });
    }

    let finalEffects: BatchEffect[];
    let finalTotals: BatchRuleTotal[];

    if (isCorrection && effectiveTotals) {
      const oldTotals = effectiveTotals.get(student.id) ?? new Map<ID, BatchRuleTotal>();
      const ruleIds = new Set<ID>([...oldTotals.keys(), ...newTotals.keys()]);
      finalEffects = [];
      finalTotals = [];
      for (const ruleId of ruleIds) {
        const oldPoints = oldTotals.get(ruleId)?.points ?? 0;
        const newPoints = newTotals.get(ruleId)?.points ?? 0;
        const delta = newPoints - oldPoints;
        if (delta === 0) continue;
        const ruleName =
          newTotals.get(ruleId)?.ruleName ??
          oldTotals.get(ruleId)?.ruleName ??
          resolveRuleName(draft, ruleId);
        finalEffects.push({ ruleId, ruleName, points: delta, columnName: '更正', rawText: '' });
        finalTotals.push({ ruleId, ruleName, points: delta });
      }
    } else {
      finalEffects = [];
      for (const effect of row.effects) {
        if (effect.points === 0) continue;
        finalEffects.push({
          ruleId: effect.ruleId,
          ruleName: effect.ruleName !== '' ? effect.ruleName : resolveRuleName(draft, effect.ruleId),
          points: effect.points,
          columnName: effect.columnName,
          rawText: effect.rawText,
        });
      }
      finalTotals = [...newTotals.values()];
    }

    const requestedDelta = finalTotals.reduce((sum, item) => sum + item.points, 0);
    const appliedDelta = Math.max(0, student.growth + requestedDelta) - student.growth;
    if (appliedDelta !== 0) {
      student.growth += appliedDelta;
      student.updatedAt = ctx.now;
    }
    totalRequested += requestedDelta;
    totalApplied += appliedDelta;

    for (const effect of finalEffects) {
      if (!ruleRefs.has(effect.ruleId)) ruleRefs.set(effect.ruleId, effect.ruleName);
    }

    batchStudents.push({
      studentId: student.id,
      rawName: row.rawName,
      effects: finalEffects,
      ruleTotals: finalTotals,
      requestedDelta,
      appliedDelta,
    });
  }

  // 8) 原 active 批次转 superseded；新批次入列
  if (prev) {
    prev.status = 'superseded';
    prev.supersededBy = newBatchId;
  }

  const batchSource: ImportSource = { ...deepClone(source), templateId: templateId ?? null };
  const newBatch: ScoringBatch = {
    id: newBatchId,
    kind: isCorrection ? 'correction' : 'import',
    classId: plan.classId,
    termId: draft.term.id,
    title: isCorrection ? `第 ${lessonNo} 课 · 反馈表更正` : `第 ${lessonNo} 课 · 反馈表导入`,
    createdAt: ctx.now,
    createdBy: { deviceId: ctx.device.deviceId, deviceName: ctx.device.deviceName },
    status: 'active',
    ...(prev ? { correctionOf: prev.id } : {}),
    source: batchSource,
    ruleRefs: [...ruleRefs.entries()].map(([ruleId, ruleName]) => ({ ruleId, ruleName })),
    students: batchStudents,
  };
  draft.batches.push(newBatch);

  return ok({
    outcome: isCorrection ? 'corrected' : 'imported',
    batchId: newBatchId,
    ...(prev ? { supersededBatchId: prev.id } : {}),
    newStudentIds,
    studentCount: batchStudents.length,
    requestedDelta: totalRequested,
    appliedDelta: totalApplied,
    ...(templateId !== undefined ? { templateId } : {}),
  });
}
