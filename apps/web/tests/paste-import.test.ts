import { describe, expect, it } from 'vitest';
import {
  CUSTOM_REASON_MAX_LENGTH,
  CUSTOM_SCORE_MAX,
  CUSTOM_SCORE_MIN,
  applyCommand,
  createEmptySnapshot,
  type CommandContext,
  type Snapshot,
  type Student,
} from '@class-pets/core';
import {
  buildPastePreview,
  buildRosterIndex,
  matchPasteName,
  parsePasteScore,
  parsePasteText,
  splitPasteLine,
} from '../src/features/import/pasteImport';
import {
  batchTotals,
  describeEffect,
  effectsText,
  filterBatches,
  DEFAULT_FILTERS,
  isBatchAddBatch,
  ruleSummaryText,
} from '../src/features/history/historyModel';

const THRESHOLDS = [0, 3, 8, 14, 21, 29, 37, 46];
const T0 = '2026-12-30T09:00:00.000Z';

function makeStudent(id: string, englishName: string, chineseName: string | null, growth = 0): Student {
  return {
    id,
    classId: 'cls_1',
    englishName,
    ...(chineseName !== null ? { chineseName } : {}),
    petId: 'panda',
    growth,
    sortOrder: 1,
    active: true,
    createdAt: T0,
    updatedAt: T0,
  };
}

const CLASS_STUDENTS: Student[] = [
  makeStudent('s_ava', 'Ava', '安然', 0),
  makeStudent('s_ben', 'Ben', '贝宁', 0),
  makeStudent('s_cara', 'Cara', '晨星', 2),
  makeStudent('s_daniel', 'Daniel D', '丹尼尔', 5),
  makeStudent('s_eva', 'Eva', null, 0),
];

describe('粘贴文本拆列与分数解析', () => {
  it('分隔符：Tab / 英文逗号 / 中文逗号 / 2+ 空格；单个空格不拆列；首尾空白忽略', () => {
    expect(splitPasteLine('Ava\t+3')).toEqual(['Ava', '+3']);
    expect(splitPasteLine('  Ava ,  +3  ')).toEqual(['Ava', '+3']);
    expect(splitPasteLine('Ava，-2')).toEqual(['Ava', '-2']);
    expect(splitPasteLine('Ava   +3')).toEqual(['Ava', '+3']);
    expect(splitPasteLine('Daniel D\t-2')).toEqual(['Daniel D', '-2']);
    expect(splitPasteLine('Daniel D  -2')).toEqual(['Daniel D', '-2']);
    // 单个空格不作为列分隔（英文名可含空格）
    expect(splitPasteLine('Daniel D -2')).toEqual(['Daniel D -2']);
    expect(splitPasteLine('Ava +3')).toEqual(['Ava +3']);
    expect(splitPasteLine('   ')).toEqual([]);
    // Tab 优先于逗号（姓名含逗号时）
    expect(splitPasteLine('Doe, John\t3')).toEqual(['Doe, John', '3']);
    // 多余列只取前两列
    expect(splitPasteLine('Ava\t3\t备注')).toEqual(['Ava', '3', '备注']);
    // 不换行空格（NBSP，从网页 / Word / 聊天记录复制常见）按普通空格处理：2 个及以上可拆列，单个并入英文名
    expect(splitPasteLine('Ava\u00A0\u00A0+3')).toEqual(['Ava', '+3']);
    expect(splitPasteLine('Daniel\u00A0D\t-2')).toEqual(['Daniel D', '-2']);
    expect(splitPasteLine('Daniel\u00A0D\u00A0\u00A0-2')).toEqual(['Daniel D', '-2']);
  });

  it('NBSP 分隔的粘贴文本可正常预览（不再报「未识别到分数列」）', () => {
    const preview = buildPastePreview('Ava\u00A0\u00A0+4\nBen\u00A0\u00A0-2', CLASS_STUDENTS, THRESHOLDS);
    expect(preview.invalidCount).toBe(0);
    expect(preview.matchedRows.map((row) => [row.englishName, row.score])).toEqual([
      ['Ava', 4],
      ['Ben', -2],
    ]);
    expect(preview.requestedTotal).toBe(2); // +4 − 2
    expect(preview.appliedTotal).toBe(4); // Ava 0 → 4；Ben 0 起步 −2 被 0 截断
    expect(preview.trimmedCount).toBe(1);
  });

  it('分数：整数 −50..+50；容忍 + 前缀、全角符号、Unicode 减号；0 合法；小数/非数字/超范围报原因', () => {
    expect(parsePasteScore('+3')).toEqual({ ok: true, score: 3 });
    expect(parsePasteScore('3')).toEqual({ ok: true, score: 3 });
    expect(parsePasteScore('-2')).toEqual({ ok: true, score: -2 });
    expect(parsePasteScore('−1')).toEqual({ ok: true, score: -1 }); // U+2212
    expect(parsePasteScore('–2')).toEqual({ ok: true, score: -2 }); // en dash
    expect(parsePasteScore('－2')).toEqual({ ok: true, score: -2 }); // 全角减号
    expect(parsePasteScore('＋4')).toEqual({ ok: true, score: 4 }); // 全角加号
    expect(parsePasteScore('  +50 ')).toEqual({ ok: true, score: CUSTOM_SCORE_MAX });
    expect(parsePasteScore('-50')).toEqual({ ok: true, score: CUSTOM_SCORE_MIN });
    expect(parsePasteScore('0')).toEqual({ ok: true, score: 0 });
    expect(parsePasteScore('+0')).toEqual({ ok: true, score: 0 });
    expect(parsePasteScore('-0')).toEqual({ ok: true, score: 0 });

    expect(parsePasteScore('2.5')).toMatchObject({ ok: false, reason: 'not_integer' });
    expect(parsePasteScore('+3.0')).toMatchObject({ ok: false, reason: 'not_integer' });
    expect(parsePasteScore('abc')).toMatchObject({ ok: false, reason: 'not_number' });
    expect(parsePasteScore('3分')).toMatchObject({ ok: false, reason: 'not_number' });
    expect(parsePasteScore('')).toMatchObject({ ok: false, reason: 'missing_score' });
    expect(parsePasteScore('  ')).toMatchObject({ ok: false, reason: 'missing_score' });
    expect(parsePasteScore('51')).toMatchObject({ ok: false, reason: 'out_of_range' });
    expect(parsePasteScore('-51')).toMatchObject({ ok: false, reason: 'out_of_range' });
    expect(parsePasteScore(`+${CUSTOM_SCORE_MAX + 1}`)).toMatchObject({ ok: false, reason: 'out_of_range' });
  });
});

describe('parsePasteText：空行 / 表头 / 无效行 / 0 分', () => {
  it('自动忽略空行、跳过中英文表头并记录行号；单个空格数据行报缺少分数列', () => {
    const text = [
      '',
      '英文名\t分数',
      '',
      'Ava\t+3',
      '姓名，得分',
      'Ben\t−2',
      'Cara\t0',
      'Drew 5', // 单空格：不拆列 → 无效
      'Eva\tabc', // 非数字
      'Frank\t2.5', // 小数
      'Gina\t51', // 超范围
      '   ',
      'name score', // 首行以外：不是表头？第二行不是数字且 "name score" 作为第一列……这里应视为普通无效/名单外，具体由后续测试覆盖
    ].join('\n');
    const parsed = parsePasteText(text);
    expect(parsed.headerLines).toEqual([2, 5]);
    expect(parsed.blankLineCount).toBeGreaterThanOrEqual(3);
    const byLine = new Map(parsed.rows.map((row) => [row.line, row]));
    expect(byLine.get(4)).toMatchObject({ kind: 'valid', rawName: 'Ava', score: 3 });
    expect(byLine.get(6)).toMatchObject({ kind: 'valid', rawName: 'Ben', score: -2 });
    expect(byLine.get(7)).toMatchObject({ kind: 'zero', rawName: 'Cara', score: 0 });
    expect(byLine.get(8)).toMatchObject({ kind: 'invalid', rawName: 'Drew 5', reason: 'bad_format' });
    expect(byLine.get(9)).toMatchObject({ kind: 'invalid', rawName: 'Eva', scoreText: 'abc', reason: 'not_number' });
    expect(byLine.get(10)).toMatchObject({ kind: 'invalid', rawName: 'Frank', scoreText: '2.5', reason: 'not_integer' });
    expect(byLine.get(11)).toMatchObject({ kind: 'invalid', rawName: 'Gina', scoreText: '51', reason: 'out_of_range' });
  });

  it('表头识别：英文/中文/组合写法，以及第二个单元格不是数字且像表头', () => {
    expect(parsePasteText('English Name\tScore\nAva\t+1').headerLines).toEqual([1]);
    expect(parsePasteText('name   points\nAva\t+1').headerLines).toEqual([1]);
    expect(parsePasteText('学生姓名,本次得分\nAva,+1').headerLines).toEqual([1]);
    expect(parsePasteText('英文名,满分\nAva,+1').headerLines).toEqual([1]);
    // 首行单空格连写「英文名 分数」也当表头跳过
    expect(parsePasteText('英文名 分数\nAva\t+1').headerLines).toEqual([1]);
    expect(parsePasteText('Name Score\nAva\t+1').headerLines).toEqual([1]);
    // 首个内容行是数据时不能误判为表头
    const dataFirst = parsePasteText('Ava 3\nBen\t+2');
    expect(dataFirst.headerLines).toEqual([]);
    expect(dataFirst.rows[0]).toMatchObject({ kind: 'invalid', rawName: 'Ava 3', reason: 'bad_format' });
    // 第二个单元格是数字时不当作表头（即使第一列写着类似表头的词）
    const notHeader = parsePasteText('Ava\t3\nBen\t+2');
    expect(notHeader.headerLines).toEqual([]);
    expect(notHeader.rows[0]).toMatchObject({ kind: 'valid', rawName: 'Ava', score: 3 });
  });

  it('缺少姓名 / 缺少分数 / 只有姓名等边界', () => {
    const parsed = parsePasteText('\t3\nAva\t\nAva\n，2');
    const rows = parsed.rows;
    expect(rows[0]).toMatchObject({ kind: 'invalid', rawName: '', reason: 'missing_name' });
    expect(rows[1]).toMatchObject({ kind: 'invalid', rawName: 'Ava', scoreText: '', reason: 'missing_score' });
    expect(rows[2]).toMatchObject({ kind: 'invalid', rawName: 'Ava', reason: 'bad_format' });
    expect(rows[3]).toMatchObject({ kind: 'invalid', rawName: '', scoreText: '2', reason: 'missing_name' });
  });
});

describe('名单匹配：英文名/中文名/组合、大小写空格、名单外、歧义', () => {
  const index = buildRosterIndex(CLASS_STUDENTS);

  it('英文名忽略大小写与首尾/多余空格；含空格的英文名（Daniel D）正常匹配', () => {
    expect(matchPasteName(index, 'Ava')).toMatchObject({ status: 'matched' });
    expect(matchPasteName(index, '  ava  ')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, 'DANIEL   D')).toMatchObject({ status: 'matched', student: { id: 's_daniel' } });
    expect(matchPasteName(index, 'ＡＶＡ')).toMatchObject({ status: 'matched', student: { id: 's_ava' } }); // 全角
    expect(matchPasteName(index, 'Newkid')).toEqual({ status: 'unmatched' });
  });

  it('兼容中文名与「英文名 中文名」「中文名 英文名」「英文名（中文名）」组合', () => {
    expect(matchPasteName(index, '安然')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, 'Ava 安然')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, '安然 Ava')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, 'Ava（安然）')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, 'ava安然')).toMatchObject({ status: 'matched', student: { id: 's_ava' } });
    expect(matchPasteName(index, '丹尼尔')).toMatchObject({ status: 'matched', student: { id: 's_daniel' } });
    // 没有中文名的学生：'Eva 安然' 不能误配
    expect(matchPasteName(index, 'Eva 安然')).toEqual({ status: 'unmatched' });
  });

  it('班内中文名重复导致别名歧义 → unmatched（ambiguous）；英文名仍可唯一匹配', () => {
    const roster = [
      makeStudent('m1', 'Ming A', '小明'),
      makeStudent('m2', 'Ming B', '小明'),
      makeStudent('m3', 'Lan', '兰兰'),
    ];
    const idx = buildRosterIndex(roster);
    expect(matchPasteName(idx, '小明').status).toBe('ambiguous');
    expect(matchPasteName(idx, 'Ming A')).toMatchObject({ status: 'matched', student: { id: 'm1' } });
    expect(matchPasteName(idx, 'Ming B').status).toBe('matched');
    const preview = buildPastePreview('小明\t+2\nMing A\t+3\n兰兰\t1', roster, THRESHOLDS);
    expect(preview.matchedRows.map((r) => r.englishName)).toEqual(['Ming A', 'Lan']);
    expect(preview.unmatchedRows).toHaveLength(1);
    expect(preview.unmatchedRows[0]?.reason).toContain('不唯一');
  });
});

describe('buildPastePreview：匹配 / 重复 / 名单外 / 0 分 / 截断 / 等级变化', () => {
  it('正常匹配 + 0 截断 + 等级变化 + 汇总统计', () => {
    const text = [
      '英文名\t分数',
      'Ben\t-3', // 0 起步 −3：请求 −3 实际 0，等级不变
      'Cara\t+5', // 2 → 7：请求 +5 实际 +5，Lv.1 → Lv.2
      'Daniel D\t-1', // 5 → 4：−1
      'Ava\t+6', // 0 → 6：+6，Lv.1 → Lv.2
      '安然\t0', // 0 分跳过
      'Newkid\t+2', // 名单外
      'Eva\t2.5', // 无效
    ].join('\n');
    const preview = buildPastePreview(text, CLASS_STUDENTS, THRESHOLDS);
    expect(preview.headerLines).toEqual([1]);
    expect(preview.matchedCount).toBe(4);
    expect(preview.matchedRows.map((row) => [row.englishName, row.score, row.growthBefore, row.growthAfter])).toEqual([
      ['Ben', -3, 0, 0],
      ['Cara', 5, 2, 7],
      ['Daniel D', -1, 5, 4],
      ['Ava', 6, 0, 6],
    ]);
    const ben = preview.matchedRows[0]!;
    expect(ben).toMatchObject({ outcome: 'matched', appliedDelta: 0, trimmed: true, levelBefore: 1, levelAfter: 1 });
    expect(preview.matchedRows[1]).toMatchObject({ appliedDelta: 5, trimmed: false, levelBefore: 1, levelAfter: 2 });
    expect(preview.matchedRows[2]).toMatchObject({ appliedDelta: -1, trimmed: false, levelBefore: 2, levelAfter: 2 });
    expect(preview.matchedRows[3]).toMatchObject({ appliedDelta: 6, trimmed: false, levelBefore: 1, levelAfter: 2 });
    expect(preview.requestedTotal).toBe(7); // −3 + 5 − 1 + 6
    expect(preview.appliedTotal).toBe(10); // 0 + 5 − 1 + 6
    expect(preview.trimmedCount).toBe(1);
    expect(preview.levelUpCount).toBe(2);
    expect(preview.levelDownCount).toBe(0);
    expect(preview.zeroCount).toBe(1);
    expect(preview.zeroRows[0]).toMatchObject({ rawName: '安然', score: 0, outcome: 'zero' });
    expect(preview.unmatchedRows.map((row) => row.rawName)).toEqual(['Newkid']);
    expect(preview.unmatchedRows[0]?.reason).toContain('名单外');
    expect(preview.invalidRows[0]).toMatchObject({ rawName: 'Eva', scoreText: '2.5', outcome: 'invalid' });
    expect(preview.duplicateCount).toBe(0);
    expect(preview.problemCount).toBe(2); // Newkid + Eva
    // 名单里没出现的学生（Eva 只以无效行出现、其余匹配）保持不动，不产生任何问题行
    expect(preview.rows.find((row) => row.englishName === 'Eva')).toBeUndefined();
  });

  it('重复命中同一学生：全部标为重复错误、均不导入（大小写/中英文指向同一人）', () => {
    const preview = buildPastePreview('Ava\t+3\nava\t+1\n安然\t-2\nBen\t+2', CLASS_STUDENTS, THRESHOLDS);
    expect(preview.matchedRows.map((row) => row.englishName)).toEqual(['Ben']);
    expect(preview.requestedTotal).toBe(2);
    expect(preview.appliedTotal).toBe(2);
    expect(preview.duplicateCount).toBe(3);
    expect(preview.duplicateRows.map((row) => [row.line, row.rawName, row.outcome])).toEqual([
      [1, 'Ava', 'duplicate'],
      [2, 'ava', 'duplicate'],
      [3, '安然', 'duplicate'],
    ]);
    for (const row of preview.duplicateRows) {
      expect(row.reason).toContain('重复');
      expect(row.duplicateLines).toHaveLength(2);
      expect(row.duplicateLines).not.toContain(row.line);
      expect(row.growthAfter).toBeUndefined();
    }
    expect(preview.rows.filter((row) => row.outcome === 'duplicate').flatMap((row) => row.duplicateLines ?? []).sort()).toEqual([1, 1, 2, 2, 3, 3]);
    expect(preview.problemCount).toBe(3);
  });

  it('0 分全部跳过 + 无效/名单外/重复混合统计；没有有效行时 matchedCount=0', () => {
    const allZero = buildPastePreview('Ava\t0\nBen\t+0\nCara\t-0\nNewkid\t0', CLASS_STUDENTS, THRESHOLDS);
    expect(allZero.matchedCount).toBe(0);
    expect(allZero.zeroCount).toBe(4);
    expect(allZero.unmatchedCount).toBe(0);
    expect(allZero.problemCount).toBe(0);
    expect(allZero.requestedTotal).toBe(0);

    const mixed = buildPastePreview(
      ['Name\tScore', 'Ava\t+2', 'Ava\t-1', 'Ben\tabc', 'Newkid\t+1', 'Cara\t0'].join('\n'),
      CLASS_STUDENTS,
      THRESHOLDS,
    );
    expect(mixed.headerLines).toEqual([1]);
    expect(mixed.matchedCount).toBe(0);
    expect(mixed.duplicateCount).toBe(2);
    expect(mixed.invalidCount).toBe(1);
    expect(mixed.unmatchedCount).toBe(1);
    expect(mixed.zeroCount).toBe(1);
    expect(mixed.problemCount).toBe(4);
    expect(mixed.matchedRows).toEqual([]);
  });

  it('分数为 0 的行与同名学生非零行不构成重复（0 分本来就不导入）', () => {
    const preview = buildPastePreview('Ava\t0\nAva\t+2', CLASS_STUDENTS, THRESHOLDS);
    expect(preview.matchedRows.map((row) => row.englishName)).toEqual(['Ava']);
    expect(preview.zeroCount).toBe(1);
    expect(preview.duplicateCount).toBe(0);
    expect(preview.requestedTotal).toBe(2);
  });

  it('全角/Unicode 减号与中文名组合列（Tab 分隔）可正常匹配；空文本无任何行', () => {
    const preview = buildPastePreview('Ava 安然\t−2\nCara，＋4', CLASS_STUDENTS, THRESHOLDS);
    expect(preview.matchedRows.map((row) => [row.englishName, row.score, row.rawName])).toEqual([
      ['Ava', -2, 'Ava 安然'],
      ['Cara', 4, 'Cara'],
    ]);
    expect(preview.requestedTotal).toBe(2); // −2 + 4
    expect(preview.appliedTotal).toBe(4); // Ava 0 起步被截断为 0，Cara 2 + 4 = 6
    expect(preview.trimmedCount).toBe(1);
    expect(preview.matchedRows[0]).toMatchObject({ growthBefore: 0, growthAfter: 0, trimmed: true });
    expect(preview.matchedRows[1]).toMatchObject({ growthBefore: 2, growthAfter: 6, trimmed: false });
    const empty = buildPastePreview('', CLASS_STUDENTS, THRESHOLDS);
    expect(empty.rows).toEqual([]);
    expect(empty.matchedCount).toBe(0);
  });

  it('等级下降：扣分足够大时 Lv 下降并计入 levelDownCount', () => {
    const roster = [makeStudent('s1', 'Ava', '安然', 9)]; // Lv.3（阈值 8）
    const preview = buildPastePreview('Ava\t-6', roster, THRESHOLDS);
    expect(preview.matchedRows[0]).toMatchObject({ growthBefore: 9, appliedDelta: -6, growthAfter: 3, levelBefore: 3, levelAfter: 2, trimmed: false });
    expect(preview.levelDownCount).toBe(1);
    expect(preview.levelUpCount).toBe(0);
  });
});

describe('批量加分批次与历史模型兼容（复用手动批次结构）', () => {
  function run(snapshot: Snapshot, command: Parameters<typeof applyCommand>[1], ctx: CommandContext): Snapshot {
    const out = applyCommand(snapshot, command, ctx);
    if (!out.result.ok) throw new Error(out.result.message);
    return out.snapshot;
  }

  it('score.batch 批次在历史模型中识别为批量加分，明细/汇总/搜索/导出文本正确', () => {
    let seq = 0;
    const ctx: CommandContext = {
      now: T0,
      device: { deviceId: 'dev_t', deviceName: '测试设备' },
      newId: (prefix) => `${prefix}_${(seq += 1)}`,
    };
    let snapshot = createEmptySnapshot({ now: T0, termStartedAt: '2026-09-01' });
    snapshot = run(snapshot, { type: 'class.add', name: 'E4 睿学WX7' }, ctx);
    const classId = snapshot.classes[0]!.id;
    snapshot = run(
      snapshot,
      {
        type: 'student.bulkAdd',
        classId,
        items: [
          { englishName: 'Ava', chineseName: '安然', petId: 'panda' },
          { englishName: 'Ben', chineseName: '贝宁', petId: 'panda' },
        ],
      },
      ctx,
    );
    snapshot = run(snapshot, { type: 'score.custom', points: 2, reason: '前置', studentIds: [snapshot.students[1]!.id] }, ctx);
    const avaId = snapshot.students[0]!.id;
    const benId = snapshot.students[1]!.id;
    snapshot = run(
      snapshot,
      {
        type: 'score.batch',
        label: '第 3 课',
        date: '2026-12-31',
        items: [
          { studentId: avaId, points: 3 },
          { studentId: benId, points: -5 },
        ],
      },
      ctx,
    );
    expect(snapshot.students.find((s) => s.id === avaId)?.growth).toBe(3);
    expect(snapshot.students.find((s) => s.id === benId)?.growth).toBe(0);
    const batch = snapshot.batches[snapshot.batches.length - 1]!;
    expect(batch.kind).toBe('manual');
    expect(batch.title).toBe('批量加分 · 第 3 课（2026-12-31） · 2 人');
    expect(isBatchAddBatch(batch)).toBe(true);
    expect(batchTotals(batch)).toEqual({
      studentCount: 2,
      requestedTotal: -2, // 3 − 5
      appliedTotal: 1, // 3 + (−2)
      trimmedCount: 1,
      zeroAppliedCount: 0,
    });
    const avaRow = batch.students[0]!;
    const benRow = batch.students[1]!;
    expect(ruleSummaryText(avaRow)).toBe('自定义分值 +3');
    expect(describeEffect(avaRow.effects[0]!, 'manual')).toBe('自定义分值 +3（粘贴导入 · 第 3 课）');
    expect(effectsText(avaRow, 'manual')).toBe('来源：粘贴导入，原因：第 3 课');
    expect(effectsText(benRow, 'manual')).toBe('来源：粘贴导入，原因：第 3 课');
    expect(ruleSummaryText(benRow)).toBe('自定义分值 −5');
    // 历史搜索支持批次标题（课次/备注/批量加分）
    const studentsById = new Map(snapshot.students.map((s) => [s.id, s]));
    expect(filterBatches(snapshot.batches, studentsById, { ...DEFAULT_FILTERS, search: '第 3 课' }).map((b) => b.id)).toEqual([batch.id]);
    expect(filterBatches(snapshot.batches, studentsById, { ...DEFAULT_FILTERS, search: '批量加分' }).map((b) => b.id)).toEqual([batch.id]);
    expect(filterBatches(snapshot.batches, studentsById, { ...DEFAULT_FILTERS, kind: 'manual' })).toHaveLength(2);
    // 其它常规手动批次不会被误判为批量加分
    expect(isBatchAddBatch(snapshot.batches[0]!)).toBe(false);
    // 撤回整批：精确恢复
    snapshot = run(snapshot, { type: 'batch.undo', batchId: batch.id }, ctx);
    expect(snapshot.students.find((s) => s.id === avaId)?.growth).toBe(0);
    expect(snapshot.students.find((s) => s.id === benId)?.growth).toBe(2);
    expect(snapshot.batches.find((b) => b.id === batch.id)?.status).toBe('undone');
  });

  it('默认课次「批量加分」的标题为 批量加分（日期） · N 人（不重复），历史模型仍识别为批量加分批次', () => {
    let seq = 0;
    const ctx: CommandContext = {
      now: T0,
      device: { deviceId: 'dev_t', deviceName: '测试设备' },
      newId: (prefix) => `${prefix}_${(seq += 1)}`,
    };
    let snapshot = createEmptySnapshot({ now: T0, termStartedAt: '2026-09-01' });
    snapshot = run(snapshot, { type: 'class.add', name: '班' }, ctx);
    const classId = snapshot.classes[0]!.id;
    snapshot = run(
      snapshot,
      {
        type: 'student.bulkAdd',
        classId,
        items: [
          { englishName: 'Ava', petId: 'panda' },
          { englishName: 'Ben', petId: 'panda' },
        ],
      },
      ctx,
    );
    const [avaId, benId] = snapshot.students.map((s) => s.id);
    snapshot = run(
      snapshot,
      {
        type: 'score.batch',
        label: '批量加分',
        date: '2026-12-31',
        items: [
          { studentId: avaId as string, points: 2 },
          { studentId: benId as string, points: 1 },
        ],
      },
      ctx,
    );
    const batch = snapshot.batches[snapshot.batches.length - 1]!;
    expect(batch.title).toBe('批量加分（2026-12-31） · 2 人');
    expect(batch.title.startsWith('批量加分')).toBe(true);
    expect(isBatchAddBatch(batch)).toBe(true);
    expect(effectsText(batch.students[0]!, 'manual')).toBe('来源：粘贴导入，原因：批量加分');
    // 标题仍含日期/人数，按日期关键词搜索仍命中
    const byTitle = filterBatches(
      snapshot.batches,
      new Map(snapshot.students.map((s) => [s.id, s])),
      { ...DEFAULT_FILTERS, search: '2026-12-31' },
    );
    expect(byTitle.map((b) => b.id)).toEqual([batch.id]);
  });

  it('isBatchAddBatch：自定义原因恰以「批量加分」开头的手动批次不会被误判为批量加分', () => {
    const manualCustom = {
      kind: 'manual' as const,
      title: '批量加分说明 · 1 人',
      students: [
        {
          studentId: 's1',
          rawName: 'Ava',
          effects: [{ ruleId: 'custom', ruleName: '自定义分值', points: 1, columnName: '手动', rawText: '批量加分说明' }],
          ruleTotals: [{ ruleId: 'custom', ruleName: '自定义分值', points: 1 }],
          requestedDelta: 1,
          appliedDelta: 1,
        },
      ],
    };
    expect(isBatchAddBatch(manualCustom)).toBe(false);
    const batchAdd = {
      kind: 'manual' as const,
      title: '批量加分 · 第 3 课（2026-12-31） · 1 人',
      students: [
        {
          studentId: 's1',
          rawName: 'Ava',
          effects: [{ ruleId: 'custom', ruleName: '自定义分值', points: 3, columnName: '粘贴导入', rawText: '第 3 课' }],
          ruleTotals: [{ ruleId: 'custom', ruleName: '自定义分值', points: 3 }],
          requestedDelta: 3,
          appliedDelta: 3,
        },
      ],
    };
    expect(isBatchAddBatch(batchAdd)).toBe(true);
    // 缺少明细时退回标题前缀判断
    expect(isBatchAddBatch({ kind: 'manual', title: '批量加分 · 旧数据' })).toBe(true);
    expect(isBatchAddBatch({ kind: 'import', title: '批量加分 · 导入' } as never)).toBe(false);
  });

  it('常量：备注长度上限 100 与 core 一致（UI 使用 CUSTOM_REASON_MAX_LENGTH）', () => {
    expect(CUSTOM_REASON_MAX_LENGTH).toBe(100);
  });
});
