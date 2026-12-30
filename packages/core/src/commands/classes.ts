/**
 * 班级命令（清单 6.4）
 * - 班级名称不区分大小写唯一（忽略已归档班级）；
 * - 删除有学生的班级 = 班级归档 + 该班全部学生软删，历史保留；
 * - 空班级物理删除。
 */
import type { Snapshot } from '../types';
import { fail, findClass, nameKey, nextSortOrder, normalizeName, ok } from './helpers';
import type {
  ClassAddCommand,
  ClassData,
  ClassDeleteCommand,
  ClassDeleteData,
  ClassRenameCommand,
  CommandContext,
  CommandOutcome,
} from './types';

export function classAdd(draft: Snapshot, cmd: ClassAddCommand, ctx: CommandContext): CommandOutcome<ClassData> {
  const name = normalizeName(cmd.name);
  if (name === '') return fail('INVALID', '班级名称不能为空');
  const key = nameKey(name);
  if (draft.classes.some((item) => item.archived !== true && nameKey(item.name) === key)) {
    return fail('DUPLICATE', `班级「${name}」已存在`);
  }
  const classId = ctx.newId('cls');
  draft.classes.push({
    id: classId,
    name,
    sortOrder: nextSortOrder(draft.classes),
    createdAt: ctx.now,
  });
  return ok({ classId });
}

export function classRename(
  draft: Snapshot,
  cmd: ClassRenameCommand,
  ctx: CommandContext,
): CommandOutcome<ClassData> {
  const target = findClass(draft, cmd.classId);
  if (!target || target.archived === true) return fail('NOT_FOUND', '班级不存在或已删除');
  const name = normalizeName(cmd.name);
  if (name === '') return fail('INVALID', '班级名称不能为空');
  const key = nameKey(name);
  if (draft.classes.some((item) => item.id !== target.id && item.archived !== true && nameKey(item.name) === key)) {
    return fail('DUPLICATE', `班级「${name}」已存在`);
  }
  target.name = name;
  void ctx;
  return ok({ classId: target.id });
}

export function classDelete(
  draft: Snapshot,
  cmd: ClassDeleteCommand,
  ctx: CommandContext,
): CommandOutcome<ClassDeleteData> {
  const index = draft.classes.findIndex((item) => item.id === cmd.classId && item.archived !== true);
  if (index < 0) return fail('NOT_FOUND', '班级不存在或已删除');
  const target = draft.classes[index]!;
  const students = draft.students.filter((student) => student.classId === target.id);

  if (students.length === 0) {
    draft.classes.splice(index, 1);
    return ok({ classId: target.id, archived: false, softDeletedStudentIds: [] });
  }

  // 有学生（含已软删学生）：班级归档 + 学生软删，历史保留
  target.archived = true;
  const softDeletedStudentIds: string[] = [];
  for (const student of students) {
    if (student.active) {
      student.active = false;
      student.updatedAt = ctx.now;
      softDeletedStudentIds.push(student.id);
    }
  }
  return ok({ classId: target.id, archived: true, softDeletedStudentIds });
}
