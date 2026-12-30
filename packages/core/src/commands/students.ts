/**
 * 学生命令（清单 6.4）
 * - 英文名必填（含英文字母）、班内不区分大小写唯一；中文名/学号选填；
 * - 任意写操作后，相关班级的在读学生 sortOrder 重排为连续 1..n；
 * - 删除默认软删；无任何批次记录的学生彻底删除；已删除学生可恢复；
 * - 跨班移动保留成长值、宠物与历史（历史批次仍记原班级）。
 */
import type { ID, Snapshot, Student } from '../types';
import {
  activeStudentsOf,
  cleanOptionalText,
  fail,
  findActiveClass,
  findStudent,
  isNameTaken,
  isValidEnglishName,
  nameKey,
  normalizeEnglishName,
  ok,
  renumberClassStudents,
} from './helpers';
import type {
  CommandContext,
  CommandOutcome,
  StudentAddCommand,
  StudentAssignPetCommand,
  StudentAssignPetData,
  StudentBulkAddCommand,
  StudentBulkAddData,
  StudentData,
  StudentDeleteCommand,
  StudentDeleteData,
  StudentInput,
  StudentMoveCommand,
  StudentMoveData,
  StudentReorderCommand,
  StudentRestoreCommand,
  StudentUpdateCommand,
} from './types';

interface NewStudentDraft {
  englishName: string;
  chineseName?: string;
  studentNo?: string;
  petId: string;
}

function normalizeStudentInput(input: StudentInput): { ok: true; value: NewStudentDraft } | { ok: false; message: string } {
  const englishName = normalizeEnglishName(input.englishName);
  if (englishName === '') return { ok: false, message: '英文名必填' };
  if (!isValidEnglishName(englishName)) return { ok: false, message: `英文名「${englishName}」须包含英文字母` };
  const chineseName = cleanOptionalText(input.chineseName);
  const studentNo = cleanOptionalText(input.studentNo);
  let petId = '';
  if (input.petId !== undefined) {
    if (typeof input.petId !== 'string') return { ok: false, message: '宠物 id 格式不正确' };
    petId = input.petId.trim();
  }
  return {
    ok: true,
    value: {
      englishName,
      ...(chineseName !== undefined ? { chineseName } : {}),
      ...(studentNo !== undefined ? { studentNo } : {}),
      petId,
    },
  };
}

function createStudent(
  draft: Snapshot,
  classId: ID,
  value: NewStudentDraft,
  ctx: CommandContext,
  sortOrder: number = Number.MAX_SAFE_INTEGER,
): Student {
  const student: Student = {
    id: ctx.newId('stu'),
    classId,
    englishName: value.englishName,
    ...(value.chineseName !== undefined ? { chineseName: value.chineseName } : {}),
    ...(value.studentNo !== undefined ? { studentNo: value.studentNo } : {}),
    petId: value.petId,
    growth: 0,
    sortOrder,
    active: true,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  draft.students.push(student);
  return student;
}

/** 追加到某班末尾时的起始排序号（在读学生当前最大 sortOrder；空班为 0） */
function appendSortOrderBase(draft: Snapshot, classId: ID): number {
  const active = activeStudentsOf(draft, classId);
  return active.length === 0 ? 0 : (active[active.length - 1] as Student).sortOrder;
}

export function studentAdd(
  draft: Snapshot,
  cmd: StudentAddCommand,
  ctx: CommandContext,
): CommandOutcome<StudentData> {
  if (!findActiveClass(draft, cmd.classId)) return fail('NOT_FOUND', '班级不存在或已删除');
  const normalized = normalizeStudentInput(cmd);
  if (!normalized.ok) return fail('INVALID', normalized.message);
  const value = normalized.value;
  if (isNameTaken(draft, cmd.classId, value.englishName)) {
    return fail('DUPLICATE', `本班已存在英文名为「${value.englishName}」的在读学生`);
  }
  const student = createStudent(draft, cmd.classId, value, ctx);
  renumberClassStudents(draft, cmd.classId);
  return ok({ studentId: student.id });
}

export function studentBulkAdd(
  draft: Snapshot,
  cmd: StudentBulkAddCommand,
  ctx: CommandContext,
): CommandOutcome<StudentBulkAddData> {
  if (!findActiveClass(draft, cmd.classId)) return fail('NOT_FOUND', '班级不存在或已删除');
  if (!Array.isArray(cmd.items) || cmd.items.length === 0) return fail('INVALID', '没有可添加的学生');

  // 全量校验（原子写入：任一行有误则整批不写入）
  const values: NewStudentDraft[] = [];
  const batchKeys = new Set<string>();
  const errors: string[] = [];
  cmd.items.forEach((item, index) => {
    const normalized = normalizeStudentInput(item);
    if (!normalized.ok) {
      errors.push(`第 ${index + 1} 行：${normalized.message}`);
      return;
    }
    const value = normalized.value;
    const key = nameKey(value.englishName);
    if (batchKeys.has(key)) {
      errors.push(`第 ${index + 1} 行：英文名「${value.englishName}」在本次粘贴中重复`);
      return;
    }
    if (isNameTaken(draft, cmd.classId, value.englishName)) {
      errors.push(`第 ${index + 1} 行：本班已存在英文名为「${value.englishName}」的在读学生`);
      return;
    }
    batchKeys.add(key);
    values.push(value);
  });
  if (errors.length > 0) {
    const preview = errors.slice(0, 3).join('；');
    const more = errors.length > 3 ? ` 等 ${errors.length} 处问题` : '';
    return fail('INVALID', `批量添加失败：${preview}${more}`);
  }

  // 按粘贴顺序追加到末尾（显式分配递增 sortOrder，避免同一时间戳下按随机 id 排序）
  const base = appendSortOrderBase(draft, cmd.classId);
  const studentIds: ID[] = [];
  values.forEach((value, index) => {
    const student = createStudent(draft, cmd.classId, value, ctx, base + index + 1);
    studentIds.push(student.id);
  });
  renumberClassStudents(draft, cmd.classId);
  return ok({ studentIds });
}

export function studentUpdate(
  draft: Snapshot,
  cmd: StudentUpdateCommand,
  ctx: CommandContext,
): CommandOutcome<StudentData> {
  const student = findStudent(draft, cmd.studentId);
  if (!student) return fail('NOT_FOUND', '学生不存在');
  const patch = cmd.patch;

  if (patch.englishName !== undefined) {
    const englishName = normalizeEnglishName(patch.englishName);
    if (englishName === '') return fail('INVALID', '英文名必填');
    if (!isValidEnglishName(englishName)) return fail('INVALID', `英文名「${englishName}」须包含英文字母`);
    if (student.active && isNameTaken(draft, student.classId, englishName, student.id)) {
      return fail('DUPLICATE', `本班已存在英文名为「${englishName}」的在读学生`);
    }
    student.englishName = englishName;
  }
  if (patch.chineseName !== undefined) {
    const chineseName = cleanOptionalText(patch.chineseName);
    if (chineseName === undefined) delete student.chineseName;
    else student.chineseName = chineseName;
  }
  if (patch.studentNo !== undefined) {
    const studentNo = cleanOptionalText(patch.studentNo);
    if (studentNo === undefined) delete student.studentNo;
    else student.studentNo = studentNo;
  }
  if (patch.petId !== undefined) {
    const petId = typeof patch.petId === 'string' ? patch.petId.trim() : '';
    if (petId === '') return fail('INVALID', '宠物 id 不能为空');
    student.petId = petId;
  }
  student.updatedAt = ctx.now;
  return ok({ studentId: student.id });
}

export function studentMove(
  draft: Snapshot,
  cmd: StudentMoveCommand,
  ctx: CommandContext,
): CommandOutcome<StudentMoveData> {
  const student = findStudent(draft, cmd.studentId);
  if (!student) return fail('NOT_FOUND', '学生不存在');
  if (!student.active) return fail('INVALID', '已删除的学生不能移动，请先恢复');

  const sourceClassId = student.classId;
  const targetClassId = cmd.classId ?? sourceClassId;
  if (!findActiveClass(draft, targetClassId)) return fail('NOT_FOUND', '目标班级不存在或已删除');

  const movedClass = targetClassId !== sourceClassId;
  if (movedClass) {
    student.classId = targetClassId;
    student.sortOrder = Number.MAX_SAFE_INTEGER;
    student.updatedAt = ctx.now;
  }

  if (cmd.sortOrder !== undefined) {
    if (!Number.isFinite(cmd.sortOrder)) return fail('INVALID', '排序位置必须为数字');
    const ordered = activeStudentsOf(draft, targetClassId).filter((item) => item.id !== student.id);
    const index = Math.max(0, Math.min(ordered.length, Math.trunc(cmd.sortOrder)));
    ordered.splice(index, 0, student);
    ordered.forEach((item, i) => {
      item.sortOrder = i + 1;
    });
    if (movedClass) student.updatedAt = ctx.now;
  } else {
    renumberClassStudents(draft, targetClassId);
  }

  if (movedClass) renumberClassStudents(draft, sourceClassId);
  return ok({ studentId: student.id, classId: targetClassId });
}

export function studentDelete(
  draft: Snapshot,
  cmd: StudentDeleteCommand,
  ctx: CommandContext,
): CommandOutcome<StudentDeleteData> {
  const index = draft.students.findIndex((item) => item.id === cmd.studentId);
  if (index < 0) return fail('NOT_FOUND', '学生不存在');
  const student = draft.students[index]!;

  const referenced = draft.batches.some((batch) =>
    batch.students.some((row) => row.studentId === student.id),
  );

  if (referenced) {
    if (student.active) {
      student.active = false;
      student.updatedAt = ctx.now;
    }
    renumberClassStudents(draft, student.classId);
    return ok({ studentId: student.id, hardDeleted: false });
  }

  // 无任何批次记录 → 彻底删除
  draft.students.splice(index, 1);
  renumberClassStudents(draft, student.classId);
  return ok({ studentId: cmd.studentId, hardDeleted: true });
}

export function studentRestore(
  draft: Snapshot,
  cmd: StudentRestoreCommand,
  ctx: CommandContext,
): CommandOutcome<StudentData> {
  const student = findStudent(draft, cmd.studentId);
  if (!student) return fail('NOT_FOUND', '学生不存在');
  if (student.active) return fail('INVALID', `学生「${student.englishName}」未被删除`);
  if (!findActiveClass(draft, student.classId)) return fail('INVALID', '所在班级已删除，无法恢复该学生');
  if (isNameTaken(draft, student.classId, student.englishName, student.id)) {
    return fail('DUPLICATE', `本班已存在英文名为「${student.englishName}」的在读学生，请先改名或处理重名`);
  }
  student.active = true;
  student.sortOrder = Number.MAX_SAFE_INTEGER;
  student.updatedAt = ctx.now;
  renumberClassStudents(draft, student.classId);
  return ok({ studentId: student.id });
}

export function studentReorder(
  draft: Snapshot,
  cmd: StudentReorderCommand,
  ctx: CommandContext,
): CommandOutcome<{ classId: ID }> {
  const classRoom = findActiveClass(draft, cmd.classId);
  if (!classRoom) return fail('NOT_FOUND', '班级不存在或已删除');
  const active = activeStudentsOf(draft, classRoom.id);
  const activeIds = new Set(active.map((item) => item.id));
  const ordered = cmd.orderedIds;
  if (ordered.length !== activeIds.size || new Set(ordered).size !== ordered.length) {
    return fail('INVALID', '排序名单必须恰好包含本班全部在读学生，且不能重复');
  }
  if (ordered.some((id) => !activeIds.has(id))) {
    return fail('INVALID', '排序名单中包含不属于本班的在读学生');
  }
  ordered.forEach((id, index) => {
    const student = findStudent(draft, id);
    if (student) student.sortOrder = index + 1;
  });
  void ctx;
  return ok({ classId: classRoom.id });
}

export function studentAssignPet(
  draft: Snapshot,
  cmd: StudentAssignPetCommand,
  ctx: CommandContext,
): CommandOutcome<StudentAssignPetData> {
  if (!Array.isArray(cmd.assignments) || cmd.assignments.length === 0) {
    return fail('INVALID', '没有需要更换宠物的学生');
  }
  // 先校验
  for (const item of cmd.assignments) {
    const student = findStudent(draft, item.studentId);
    if (!student) return fail('NOT_FOUND', `学生不存在（${item.studentId}）`);
    if (!student.active) return fail('INVALID', `学生「${student.englishName}」已删除，不能更换宠物`);
    if (typeof item.petId !== 'string' || item.petId.trim() === '') {
      return fail('INVALID', '宠物 id 不能为空');
    }
  }
  const updated = new Set<ID>();
  for (const item of cmd.assignments) {
    const student = findStudent(draft, item.studentId) as Student;
    student.petId = item.petId.trim();
    student.updatedAt = ctx.now;
    updated.add(student.id);
  }
  return ok({ updated: updated.size });
}

/** 供其它命令复用：按英文名规范化后查找学生（导入匹配等） */
export function findStudentByEnglishName(snapshot: Snapshot, classId: ID, englishName: string): Student | undefined {
  const key = nameKey(englishName);
  return snapshot.students.find(
    (student) => student.active && student.classId === classId && nameKey(student.englishName) === key,
  );
}
