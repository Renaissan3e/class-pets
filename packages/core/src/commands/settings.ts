/**
 * 设置命令（清单 6.6 / 10.6）：显示名、成长曲线、大屏轮询与 PIN、导入计分参数、
 * 以及当前学期名称/开始日期。任一字段非法则整体拒绝（原子）。
 */
import { BOARD_POLL_MAX, BOARD_POLL_MIN } from '../constants';
import { isValidThresholds } from '../levels';
import type { DisplayNameMode, Snapshot } from '../types';
import { fail, normalizeName, ok } from './helpers';
import type { CommandContext, CommandOutcome, SettingsUpdateCommand, SettingsUpdateData } from './types';

const DISPLAY_MODES: readonly DisplayNameMode[] = ['english', 'chinese', 'both'];
const LOCAL_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function settingsUpdate(
  draft: Snapshot,
  cmd: SettingsUpdateCommand,
  ctx: CommandContext,
): CommandOutcome<SettingsUpdateData> {
  const rawPatch: unknown = cmd.patch;
  if (typeof rawPatch !== 'object' || rawPatch === null || Array.isArray(rawPatch)) {
    return fail('INVALID', '设置补丁格式不正确');
  }
  const patch = cmd.patch;

  const next = JSON.parse(JSON.stringify(draft.settings)) as Snapshot['settings'];
  const changed: string[] = [];

  if (patch.displayNameMode !== undefined) {
    if (!DISPLAY_MODES.includes(patch.displayNameMode)) {
      return fail('INVALID', '显示名模式只能为 english / chinese / both');
    }
    next.displayNameMode = patch.displayNameMode;
    changed.push('displayNameMode');
  }

  if (patch.levelThresholds !== undefined) {
    if (!Array.isArray(patch.levelThresholds) || !isValidThresholds(patch.levelThresholds)) {
      return fail('INVALID', '成长曲线须为 8 个严格递增的整数，且首项为 0（默认 [0,3,8,14,21,29,37,46]）');
    }
    next.levelThresholds = [...patch.levelThresholds];
    changed.push('levelThresholds');
  }

  if (patch.board !== undefined) {
    if (typeof patch.board !== 'object' || patch.board === null) return fail('INVALID', '大屏设置格式不正确');
    const boardPatch = patch.board;
    if (boardPatch.pollSeconds !== undefined) {
      const seconds = boardPatch.pollSeconds;
      if (
        typeof seconds !== 'number' ||
        !Number.isInteger(seconds) ||
        seconds < BOARD_POLL_MIN ||
        seconds > BOARD_POLL_MAX
      ) {
        return fail('INVALID', `大屏轮询间隔须为 ${BOARD_POLL_MIN}–${BOARD_POLL_MAX} 的整数秒`);
      }
      next.board.pollSeconds = seconds;
    }
    if (boardPatch.pinHash !== undefined) {
      if (boardPatch.pinHash !== null && (typeof boardPatch.pinHash !== 'string' || boardPatch.pinHash === '')) {
        return fail('INVALID', 'PIN 哈希格式不正确');
      }
      next.board.pinHash = boardPatch.pinHash;
    }
    if (boardPatch.pinSalt !== undefined) {
      if (boardPatch.pinSalt !== null && (typeof boardPatch.pinSalt !== 'string' || boardPatch.pinSalt === '')) {
        return fail('INVALID', 'PIN 盐值格式不正确');
      }
      next.board.pinSalt = boardPatch.pinSalt;
    }
    if ((next.board.pinHash === null) !== (next.board.pinSalt === null)) {
      return fail('INVALID', 'PIN 哈希与盐值必须同时设置或同时清空');
    }
    changed.push('board');
  }

  if (patch.importScoring !== undefined) {
    if (typeof patch.importScoring !== 'object' || patch.importScoring === null) {
      return fail('INVALID', '导入计分设置格式不正确');
    }
    const scoringPatch = patch.importScoring;
    if (scoringPatch.dictationNotQualifiedBelow !== undefined) {
      const threshold = scoringPatch.dictationNotQualifiedBelow;
      if (typeof threshold !== 'number' || !Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
        return fail('INVALID', '默写不合格阈值须为 0–100 的整数');
      }
      next.importScoring.dictationNotQualifiedBelow = threshold;
    }
    if (scoringPatch.latenessOncePerLesson !== undefined) {
      if (typeof scoringPatch.latenessOncePerLesson !== 'boolean') {
        return fail('INVALID', '「迟到每课一次」必须为布尔值');
      }
      next.importScoring.latenessOncePerLesson = scoringPatch.latenessOncePerLesson;
    }
    if (scoringPatch.notDoneStacksPerItem !== undefined) {
      if (typeof scoringPatch.notDoneStacksPerItem !== 'boolean') {
        return fail('INVALID', '「未完成按项累计」必须为布尔值');
      }
      next.importScoring.notDoneStacksPerItem = scoringPatch.notDoneStacksPerItem;
    }
    changed.push('importScoring');
  }

  let nextTerm: { name?: string; startedAt?: string } | null = null;
  if (patch.term !== undefined) {
    if (typeof patch.term !== 'object' || patch.term === null) return fail('INVALID', '学期信息格式不正确');
    nextTerm = {};
    if (patch.term.name !== undefined) {
      const name = normalizeName(patch.term.name);
      if (name === '') return fail('INVALID', '学期名称不能为空');
      nextTerm.name = name;
    }
    if (patch.term.startedAt !== undefined) {
      if (typeof patch.term.startedAt !== 'string' || !LOCAL_DATE_PATTERN.test(patch.term.startedAt)) {
        return fail('INVALID', '学期开始日期格式应为 YYYY-MM-DD');
      }
      nextTerm.startedAt = patch.term.startedAt;
    }
    if (nextTerm.name !== undefined || nextTerm.startedAt !== undefined) changed.push('term');
  }

  if (changed.length === 0) return fail('INVALID', '没有需要更新的设置项');

  draft.settings = next;
  if (nextTerm !== null) {
    if (nextTerm.name !== undefined) draft.term.name = nextTerm.name;
    if (nextTerm.startedAt !== undefined) draft.term.startedAt = nextTerm.startedAt;
  }
  void ctx;
  return ok({ changed });
}
