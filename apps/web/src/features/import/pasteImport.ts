/**
 * 粘贴导入（英文名 + 分数）纯函数层：文本解析、名单匹配、预览计算（无 DOM / 无 store 依赖，便于单测）。
 *
 * 设计口径：
 *  - 两列：第一列姓名，第二列分数；分隔符支持 Tab（Excel 复制）、英文/中文逗号、2 个及以上空格；
 *    单个空格不作为列分隔（英文名可含空格，如 Daniel D）。
 *  - 空行忽略；表头行（英文名/姓名/名字/name/English name + 分数/得分/score/points，或首行“英文名 分数”）
 *    自动跳过并在预览告知；第二个单元格不是数字且文本像表头也会跳过。
 *  - 分数：整数，−50..+50（与 core score.custom 的上限/下限一致），允许正负号与全角/Unicode 减号；
 *    小数、非数字、超范围 → 无效行；0 分 → 无需变动（跳过统计）。
 *  - 姓名匹配：英文名（忽略大小写/全半角/首尾与多余空格）优先；兼容中文名与「英文名 中文名」组合；
 *    只匹配当前班在读学生；匹配不到 → 名单外（不导入）；同一学生被多行有效分数命中 → 这些行全部按重复错误、不导入。
 *  - 预览：按 core 的 0 下限截断与默认成长曲线计算 growth/level 前后值；任何无效/名单外/重复行不阻断其余有效行，
 *    但没有任何有效可导入行时 UI 禁用确认。
 */
import {
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
  levelOf,
  nameKey,
  type Student,
} from '@class-pets/core';

export type PasteParseReason = 'missing_name' | 'missing_score' | 'bad_format' | 'not_number' | 'not_integer' | 'out_of_range';

export interface PasteHeaderEntry {
  kind: 'header';
  line: number;
  raw: string;
}
export interface PasteInvalidEntry {
  kind: 'invalid';
  line: number;
  raw: string;
  rawName: string;
  scoreText: string;
  reason: PasteParseReason;
  message: string;
}
export interface PasteZeroEntry {
  kind: 'zero';
  line: number;
  raw: string;
  rawName: string;
  score: 0;
  scoreText: string;
}
export interface PasteValidEntry {
  kind: 'valid';
  line: number;
  raw: string;
  rawName: string;
  score: number;
  scoreText: string;
}
export type PasteEntry = PasteHeaderEntry | PasteInvalidEntry | PasteZeroEntry | PasteValidEntry;

export interface ParsedPasteText {
  rows: PasteEntry[];
  headerLines: number[];
  blankLineCount: number;
  totalLines: number;
}

const NAME_HEADER_WORDS = ['英文名', '英文名字', '姓名', '名字', '学生', '学生姓名', 'name', 'englishname', 'student', 'studentname'];
const SCORE_HEADER_WORDS = ['分数', '得分', '加分', '分值', '本次得分', '总得分', 'score', 'points', 'point'];

function compactToken(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, '')
    .toLowerCase();
}

function isNameHeaderCell(text: string): boolean {
  const t = compactToken(text);
  if (t === '') return false;
  if (NAME_HEADER_WORDS.includes(t)) return true;
  return t.startsWith('英文名') || t.startsWith('姓名') || t.startsWith('名字') || t.startsWith('name') || t.startsWith('student');
}

function looksLikeScoreHeaderCell(text: string): boolean {
  const t = compactToken(text);
  if (t === '') return false;
  return SCORE_HEADER_WORDS.some((word) => t === word || t.includes(word));
}

/** 分数 token 是否像一个纯整数（用于区分表头与数据；容忍符号/全角） */
function looksLikeIntegerToken(text: string): boolean {
  const t = text
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '');
  return /^[+-]?\d+$/.test(t);
}

/** 按优先级拆分一行：Tab → 逗号/中文逗号 → 2 个及以上空格；单个空格不拆分 */
export function splitPasteLine(line: string): string[] {
  // 不换行空格（NBSP）等 Unicode 空格统一成普通空格：从网页 / Word / 聊天记录复制的「姓名　分数」两列常以 NBSP 对齐
  const normalized = line.replace(/[\u00A0\u2007\u202F]/g, ' ');
  // Tab 优先且在去首部空白之前判断：Excel 空单元格会以行首/连续 Tab 保留位置（如 "\t3" → 姓名空、分数 3）
  if (normalized.includes('\t')) return normalized.split('\t').map((cell) => cell.trim());
  const trimmedStart = normalized.replace(/^[\s\u3000]+/, '');
  if (trimmedStart.trim() === '') return [];
  if (/[,，]/.test(trimmedStart)) return trimmedStart.split(/[,，]/).map((cell) => cell.trim());
  if (/[ \u3000]{2,}/.test(trimmedStart)) return trimmedStart.split(/[ \u3000]{2,}/).map((cell) => cell.trim());
  return [trimmedStart.trim()];
}

function isHeaderRow(cells: string[], raw: string, isFirstContentLine: boolean): boolean {
  if (cells.every((cell) => cell === '')) return false;
  if (cells.length >= 2) {
    const first = cells[0] ?? '';
    const second = cells[1] ?? '';
    if (isNameHeaderCell(first) && second !== '' && !looksLikeIntegerToken(second)) {
      // 第二个单元格不是数字且文本像表头（分数/得分/score/points… 或其它非数字表头词）
      if (looksLikeScoreHeaderCell(second) || !/\d/.test(second)) return true;
    }
  }
  if (isFirstContentLine) {
    // 首行可能是「英文名 分数」被单个空格连在一起（不拆分列），或单列标题
    const whole = compactToken(raw);
    const hasName = NAME_HEADER_WORDS.some((word) => whole.includes(word));
    const hasScore = SCORE_HEADER_WORDS.some((word) => whole.includes(word));
    if (hasName && hasScore && !/\d/.test(whole)) return true;
  }
  return false;
}

export type PasteScoreParse =
  | { ok: true; score: number }
  | { ok: false; reason: 'missing_score' | 'not_number' | 'not_integer' | 'out_of_range'; message: string };

/** 解析分数单元格：整数 −50..+50；容忍 + 前缀、全角符号、Unicode 减号（−/–/—） */
export function parsePasteScore(raw: string): PasteScoreParse {
  const original = raw.trim();
  const t = original
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '');
  if (t === '') return { ok: false, reason: 'missing_score', message: '缺少分数（第二列）' };
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(t)) {
    return { ok: false, reason: 'not_number', message: `分数「${original}」不是数字（只支持 −${Math.abs(CUSTOM_SCORE_MIN)} 到 +${CUSTOM_SCORE_MAX} 的整数）` };
  }
  if (t.includes('.')) {
    return { ok: false, reason: 'not_integer', message: `分数「${original}」须为整数，不支持小数` };
  }
  const n = Number(t);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    return { ok: false, reason: 'not_integer', message: `分数「${original}」须为整数` };
  }
  if (n < CUSTOM_SCORE_MIN || n > CUSTOM_SCORE_MAX) {
    return {
      ok: false,
      reason: 'out_of_range',
      message: `分数 ${n > 0 ? `+${n}` : n} 超出范围（允许 ${CUSTOM_SCORE_MIN} 到 +${CUSTOM_SCORE_MAX}）`,
    };
  }
  return { ok: true, score: n === 0 ? 0 : n };
}

/** 解析整段粘贴文本（不依赖班级）；空行忽略，表头行跳过并记录行号 */
export function parsePasteText(text: string): ParsedPasteText {
  const lines = text.split(/\r\n|\n|\r/);
  const rows: PasteEntry[] = [];
  const headerLines: number[] = [];
  let blankLineCount = 0;
  let firstContentSeen = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1;
    const raw = lines[index] ?? '';
    if (raw.trim() === '') {
      blankLineCount += 1;
      continue;
    }
    const cells = splitPasteLine(raw);
    const isFirst = !firstContentSeen;
    firstContentSeen = true;
    if (isHeaderRow(cells, raw, isFirst)) {
      rows.push({ kind: 'header', line, raw });
      headerLines.push(line);
      continue;
    }
    const rawName = (cells[0] ?? '').trim();
    const scoreText = (cells[1] ?? '').trim();
    if (rawName === '') {
      rows.push({ kind: 'invalid', line, raw, rawName, scoreText, reason: 'missing_name', message: '缺少姓名（第一列）' });
      continue;
    }
    if (cells.length < 2) {
      rows.push({
        kind: 'invalid',
        line,
        raw,
        rawName,
        scoreText,
        reason: 'bad_format',
        message: '未识别到分数列：请用 Tab、逗号或 2 个以上空格分隔姓名与分数（单个空格不会拆开英文名）',
      });
      continue;
    }
    const parsed = parsePasteScore(scoreText);
    if (!parsed.ok) {
      rows.push({ kind: 'invalid', line, raw, rawName, scoreText, reason: parsed.reason, message: parsed.message });
      continue;
    }
    if (parsed.score === 0) {
      rows.push({ kind: 'zero', line, raw, rawName, score: 0, scoreText });
      continue;
    }
    rows.push({ kind: 'valid', line, raw, rawName, score: parsed.score, scoreText });
  }
  return { rows, headerLines, blankLineCount, totalLines: lines.length };
}

// ---------------------------------------------------------------------------
// 名单索引与匹配
// ---------------------------------------------------------------------------
export interface RosterIndex {
  english: Map<string, Student>;
  /** 中文名 / 「英文名 中文名」等组合键；null 表示班内重名（歧义） */
  aliases: Map<string, Student | null>;
}

function addAlias(map: Map<string, Student | null>, key: string, student: Student): void {
  if (key === '') return;
  const existing = map.get(key);
  if (existing === undefined) map.set(key, student);
  else if (existing !== null && existing.id !== student.id) map.set(key, null);
}

/** 构建当前班匹配索引（只需要 activeStudents；英文名唯一由 core 保证） */
export function buildRosterIndex(students: readonly Student[]): RosterIndex {
  const english = new Map<string, Student>();
  const aliases = new Map<string, Student | null>();
  for (const student of students) {
    const en = nameKey(student.englishName);
    if (en !== '') {
      const existing = english.get(en);
      if (existing === undefined) english.set(en, student);
    }
    const cn = student.chineseName ? nameKey(student.chineseName) : '';
    if (cn !== '') {
      addAlias(aliases, cn, student);
      if (en !== '') {
        addAlias(aliases, `${en} ${cn}`, student);
        addAlias(aliases, `${cn} ${en}`, student);
        addAlias(aliases, `${en}(${cn})`, student);
        addAlias(aliases, `${cn}(${en})`, student);
        addAlias(aliases, `${en}${cn}`, student);
        addAlias(aliases, `${cn}${en}`, student);
      }
    }
  }
  return { english, aliases };
}

export type PasteMatchResult =
  | { status: 'matched'; student: Student }
  | { status: 'unmatched' }
  | { status: 'ambiguous' };

/** 姓名匹配：英文名优先 → 中文名/组合别名；空/未知 → unmatched；重名别名 → ambiguous */
export function matchPasteName(index: RosterIndex, rawName: string): PasteMatchResult {
  const key = nameKey(rawName);
  if (key === '') return { status: 'unmatched' };
  const byEnglish = index.english.get(key);
  if (byEnglish) return { status: 'matched', student: byEnglish };
  if (index.aliases.has(key)) {
    const alias = index.aliases.get(key);
    return alias === null || alias === undefined ? { status: 'ambiguous' } : { status: 'matched', student: alias };
  }
  return { status: 'unmatched' };
}

// ---------------------------------------------------------------------------
// 预览（匹配 + 去重 + 截断/等级变化 + 汇总）
// ---------------------------------------------------------------------------
export type PasteRowOutcome = 'header' | 'matched' | 'invalid' | 'duplicate' | 'unmatched' | 'zero';

export interface PastePreviewRow {
  line: number;
  raw: string;
  rawName: string;
  scoreText: string;
  score: number | null;
  outcome: PasteRowOutcome;
  studentId?: string;
  englishName?: string;
  chineseName?: string | null;
  growthBefore?: number;
  growthAfter?: number;
  appliedDelta?: number;
  levelBefore?: number;
  levelAfter?: number;
  trimmed?: boolean;
  /** 无效 / 名单外 / 重复原因 */
  reason?: string;
  /** 重复行对应的其它行号 */
  duplicateLines?: number[];
}

export interface PastePreview {
  /** 所有非空行（含表头行）按原始行号顺序 */
  rows: PastePreviewRow[];
  matchedRows: PastePreviewRow[];
  zeroRows: PastePreviewRow[];
  unmatchedRows: PastePreviewRow[];
  duplicateRows: PastePreviewRow[];
  invalidRows: PastePreviewRow[];
  headerLines: number[];
  blankLineCount: number;
  matchedCount: number;
  zeroCount: number;
  /** 名单外 + 无效 + 重复 的总行数 */
  problemCount: number;
  unmatchedCount: number;
  invalidCount: number;
  duplicateCount: number;
  requestedTotal: number;
  appliedTotal: number;
  trimmedCount: number;
  levelUpCount: number;
  levelDownCount: number;
}

/** 由粘贴文本 + 当前班学生 + 成长曲线生成预览（纯函数；不写库） */
export function buildPastePreview(
  text: string,
  students: readonly Student[],
  thresholds: readonly number[],
): PastePreview {
  const parsed = parsePasteText(text);
  const index = buildRosterIndex(students);
  const rows: PastePreviewRow[] = [];
  const candidates: PastePreviewRow[] = [];

  for (const entry of parsed.rows) {
    if (entry.kind === 'header') {
      rows.push({ line: entry.line, raw: entry.raw, rawName: '', scoreText: '', score: null, outcome: 'header' });
      continue;
    }
    if (entry.kind === 'invalid') {
      rows.push({
        line: entry.line,
        raw: entry.raw,
        rawName: entry.rawName,
        scoreText: entry.scoreText,
        score: null,
        outcome: 'invalid',
        reason: entry.message,
      });
      continue;
    }
    if (entry.kind === 'zero') {
      rows.push({
        line: entry.line,
        raw: entry.raw,
        rawName: entry.rawName,
        scoreText: entry.scoreText,
        score: 0,
        outcome: 'zero',
        reason: '0 分无需变动',
      });
      continue;
    }
    // valid 分数：匹配名单
    const match = matchPasteName(index, entry.rawName);
    if (match.status === 'unmatched') {
      rows.push({
        line: entry.line,
        raw: entry.raw,
        rawName: entry.rawName,
        scoreText: entry.scoreText,
        score: entry.score,
        outcome: 'unmatched',
        reason: '名单外：当前班级没有匹配的学生',
      });
      continue;
    }
    if (match.status === 'ambiguous') {
      rows.push({
        line: entry.line,
        raw: entry.raw,
        rawName: entry.rawName,
        scoreText: entry.scoreText,
        score: entry.score,
        outcome: 'unmatched',
        reason: '中文名在班内不唯一，请改用英文名或「英文名 中文名」',
      });
      continue;
    }
    const row: PastePreviewRow = {
      line: entry.line,
      raw: entry.raw,
      rawName: entry.rawName,
      scoreText: entry.scoreText,
      score: entry.score,
      outcome: 'matched',
      studentId: match.student.id,
      englishName: match.student.englishName,
      chineseName: match.student.chineseName ?? null,
    };
    rows.push(row);
    candidates.push(row);
  }

  // 重复命中同一学生：全部标为重复错误，不导入
  const byStudent = new Map<string, PastePreviewRow[]>();
  for (const row of candidates) {
    const id = row.studentId as string;
    const list = byStudent.get(id);
    if (list) list.push(row);
    else byStudent.set(id, [row]);
  }
  const duplicateLineSet = new Set<number>();
  for (const group of byStudent.values()) {
    if (group.length <= 1) continue;
    const allLines = group.map((row) => row.line);
    for (const row of group) {
      row.outcome = 'duplicate';
      row.duplicateLines = allLines.filter((line) => line !== row.line);
      row.reason = `重复：同一学生「${row.englishName ?? row.rawName}」出现 ${group.length} 次（第 ${allLines.join('、')} 行），相关行全部不导入`;
      delete row.growthBefore;
      delete row.growthAfter;
      delete row.appliedDelta;
      delete row.levelBefore;
      delete row.levelAfter;
      delete row.trimmed;
      duplicateLineSet.add(row.line);
    }
  }

  // 唯一命中：按 core 0 截断与成长曲线计算前后值
  const matchedRows: PastePreviewRow[] = [];
  for (const row of candidates) {
    if (duplicateLineSet.has(row.line)) continue;
    const student = students.find((item) => item.id === row.studentId);
    if (!student) continue; // 理论不可达
    const score = row.score as number;
    const before = student.growth;
    const applied = Math.max(0, before + score) - before;
    const after = before + applied;
    row.growthBefore = before;
    row.growthAfter = after;
    row.appliedDelta = applied;
    row.trimmed = applied !== score;
    row.levelBefore = levelOf(before, thresholds);
    row.levelAfter = levelOf(after, thresholds);
    matchedRows.push(row);
  }

  const zeroRows = rows.filter((row) => row.outcome === 'zero');
  const unmatchedRows = rows.filter((row) => row.outcome === 'unmatched');
  const duplicateRows = rows.filter((row) => row.outcome === 'duplicate');
  const invalidRows = rows.filter((row) => row.outcome === 'invalid');

  let requestedTotal = 0;
  let appliedTotal = 0;
  let trimmedCount = 0;
  let levelUpCount = 0;
  let levelDownCount = 0;
  for (const row of matchedRows) {
    requestedTotal += row.score as number;
    appliedTotal += row.appliedDelta as number;
    if (row.trimmed) trimmedCount += 1;
    if ((row.levelAfter as number) > (row.levelBefore as number)) levelUpCount += 1;
    if ((row.levelAfter as number) < (row.levelBefore as number)) levelDownCount += 1;
  }

  return {
    rows,
    matchedRows,
    zeroRows,
    unmatchedRows,
    duplicateRows,
    invalidRows,
    headerLines: parsed.headerLines,
    blankLineCount: parsed.blankLineCount,
    matchedCount: matchedRows.length,
    zeroCount: zeroRows.length,
    problemCount: unmatchedRows.length + invalidRows.length + duplicateRows.length,
    unmatchedCount: unmatchedRows.length,
    invalidCount: invalidRows.length,
    duplicateCount: duplicateRows.length,
    requestedTotal,
    appliedTotal,
    trimmedCount,
    levelUpCount,
    levelDownCount,
  };
}
