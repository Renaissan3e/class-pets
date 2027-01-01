/**
 * applyCommand：唯一命令入口。
 * 纯函数：不修改传入快照；成功返回新快照（深拷贝后修改并更新 clientUpdatedAt / lastModifiedBy），
 * 失败或 nochange 返回传入的原快照引用。
 */
import type { Snapshot } from '../types';
import { batchUndo } from './batches';
import { classAdd, classDelete, classRename } from './classes';
import { deepClone, fail } from './helpers';
import { importApply } from './import';
import {
  classRuleAdd,
  classRuleRemove,
  classRuleReorder,
  classRuleUpdate,
  ruleAdd,
  ruleDelete,
  ruleReorder,
  ruleResetDefaults,
  ruleUpdate,
} from './rules';
import { scoreBatch, scoreCustom, scoreManual } from './scoring';
import { settingsUpdate } from './settings';
import { archiveDelete, termStartNew } from './term';
import { imageLabel, templateDelete, templateSave } from './templates';
import {
  studentAdd,
  studentAssignPet,
  studentBulkAdd,
  studentDelete,
  studentMove,
  studentReorder,
  studentRestore,
  studentUpdate,
} from './students';
import type { ApplyResult, Command, CommandContext, CommandOutcome } from './types';

function dispatch(draft: Snapshot, command: Command, ctx: CommandContext): CommandOutcome {
  switch (command.type) {
    case 'class.add':
      return classAdd(draft, command, ctx);
    case 'class.rename':
      return classRename(draft, command, ctx);
    case 'class.delete':
      return classDelete(draft, command, ctx);

    case 'student.add':
      return studentAdd(draft, command, ctx);
    case 'student.bulkAdd':
      return studentBulkAdd(draft, command, ctx);
    case 'student.update':
      return studentUpdate(draft, command, ctx);
    case 'student.move':
      return studentMove(draft, command, ctx);
    case 'student.delete':
      return studentDelete(draft, command, ctx);
    case 'student.restore':
      return studentRestore(draft, command, ctx);
    case 'student.reorder':
      return studentReorder(draft, command, ctx);
    case 'student.assignPet':
      return studentAssignPet(draft, command, ctx);

    case 'rule.add':
      return ruleAdd(draft, command, ctx);
    case 'rule.update':
      return ruleUpdate(draft, command, ctx);
    case 'rule.delete':
      return ruleDelete(draft, command, ctx);
    case 'rule.reorder':
      return ruleReorder(draft, command, ctx);
    case 'rule.resetDefaults':
      return ruleResetDefaults(draft, command, ctx);

    case 'classRule.add':
      return classRuleAdd(draft, command, ctx);
    case 'classRule.update':
      return classRuleUpdate(draft, command, ctx);
    case 'classRule.remove':
      return classRuleRemove(draft, command, ctx);
    case 'classRule.reorder':
      return classRuleReorder(draft, command, ctx);

    case 'score.manual':
      return scoreManual(draft, command, ctx);
    case 'score.custom':
      return scoreCustom(draft, command, ctx);
    case 'score.batch':
      return scoreBatch(draft, command, ctx);
    case 'batch.undo':
      return batchUndo(draft, command, ctx);

    case 'import.apply':
      return importApply(draft, command, ctx);

    case 'template.save':
      return templateSave(draft, command, ctx);
    case 'template.delete':
      return templateDelete(draft, command, ctx);
    case 'image.label':
      return imageLabel(draft, command, ctx);

    case 'term.startNew':
      return termStartNew(draft, command, ctx);
    case 'archive.delete':
      return archiveDelete(draft, command, ctx);
    case 'settings.update':
      return settingsUpdate(draft, command, ctx);

    default: {
      const unknownType = (command as { type?: unknown }).type;
      return fail('UNKNOWN_COMMAND', `未知命令：${String(unknownType)}`);
    }
  }
}

/** 应用一条命令（纯函数） */
export function applyCommand(snapshot: Snapshot, command: Command, ctx: CommandContext): ApplyResult {
  const draft = deepClone(snapshot);
  const outcome = dispatch(draft, command, ctx);
  if (!outcome.ok) return { snapshot, result: outcome };
  if (outcome.nochange === true) return { snapshot, result: outcome };
  draft.clientUpdatedAt = ctx.now;
  draft.lastModifiedBy = { deviceId: ctx.device.deviceId, deviceName: ctx.device.deviceName };
  return { snapshot: draft, result: outcome };
}

/** 判断命令类型是否受支持（供外部/测试做运行时防御） */
export function isKnownCommandType(type: string): boolean {
  switch (type) {
    case 'class.add':
    case 'class.rename':
    case 'class.delete':
    case 'student.add':
    case 'student.bulkAdd':
    case 'student.update':
    case 'student.move':
    case 'student.delete':
    case 'student.restore':
    case 'student.reorder':
    case 'student.assignPet':
    case 'rule.add':
    case 'rule.update':
    case 'rule.delete':
    case 'rule.reorder':
    case 'rule.resetDefaults':
    case 'classRule.add':
    case 'classRule.update':
    case 'classRule.remove':
    case 'classRule.reorder':
    case 'score.manual':
    case 'score.custom':
    case 'score.batch':
    case 'batch.undo':
    case 'import.apply':
    case 'template.save':
    case 'template.delete':
    case 'image.label':
    case 'term.startNew':
    case 'archive.delete':
    case 'settings.update':
      return true;
    default:
      return false;
  }
}
