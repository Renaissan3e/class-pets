import { describe, it, expect } from 'vitest';
import { normalizeHeader } from '@class-pets/core';
import {
  classifyColor,
  parseSheet,
  parseSheetNameLessonNo,
  parseTitleLessonNo,
  parseWorkbook,
  resolveLessonInfo,
  type ParsedSheet,
  type ParsedWorkbook,
} from '../src/lib/xlsx';
import { readFixture, readGolden, type GoldenDoc } from './import-test-helpers';

const GOLDEN_KEYS = ['haoxue-l16', 'haoxue-l15', 'haoxue-l1', 'jingxue-l16', 'ruixue-l16'] as const;

const workbookCache = new Map<string, Promise<ParsedWorkbook>>();
function workbookOf(file: string): Promise<ParsedWorkbook> {
  let p = workbookCache.get(file);
  if (!p) {
    p = parseWorkbook(readFixture(file), file);
    workbookCache.set(file, p);
  }
  return p;
}

const sheetCache = new Map<string, Promise<ParsedSheet>>();
function sheetOf(file: string, sheetName: string, options = {}): Promise<ParsedSheet> {
  const key = `${file}::${sheetName}::${JSON.stringify(options)}`;
  let p = sheetCache.get(key);
  if (!p) {
    p = workbookOf(file).then((wb) => parseSheet(wb, sheetName, options));
    sheetCache.set(key, p);
  }
  return p;
}

/** Python oracle 的 policy 命名 → core ColumnPolicyKind（默写两类合并为 dictation，由列名区分 word/irregular） */
function corePolicyOf(goldenPolicy: string): string {
  if (goldenPolicy === 'dictation_word' || goldenPolicy === 'dictation_irregular') return 'dictation';
  return goldenPolicy;
}

describe('课次 / 标题解析辅助', () => {
  it('标题优先、sheet 名兜底、冲突标记与 Lesson 无数字', () => {
    expect(parseTitleLessonNo('Leon老师秋季 E4好学WX5 学情反馈表\nLesson16')).toBe(16);
    expect(parseTitleLessonNo('Leon老师秋季 E4好学WX5 学情反馈表\nLesson')).toBeNull();
    expect(parseTitleLessonNo('xxx lesson 7')).toBe(7);
    expect(parseSheetNameLessonNo('16')).toBe(16);
    expect(parseSheetNameLessonNo('模板')).toBeNull();
    expect(parseSheetNameLessonNo('1a')).toBeNull();

    const normal = resolveLessonInfo('反馈表\nLesson16', '16');
    expect(normal).toMatchObject({ lessonNo: 16, titleLessonNo: 16, sheetNameLessonNo: 16, lessonNoSource: 'title', lessonNoConflict: false, conflictWarning: null });

    const conflict = resolveLessonInfo('反馈表\nLesson10', '11');
    expect(conflict).toMatchObject({ lessonNo: 10, titleLessonNo: 10, sheetNameLessonNo: 11, lessonNoSource: 'title', lessonNoConflict: true });
    expect(conflict.conflictWarning).toContain('Lesson10');
    expect(conflict.conflictWarning).toContain('11');

    const fallback = resolveLessonInfo('反馈表\nLesson', '14');
    expect(fallback).toMatchObject({ lessonNo: 14, titleLessonNo: null, sheetNameLessonNo: 14, lessonNoSource: 'sheetName', lessonNoConflict: false, conflictWarning: null });
    expect(resolveLessonInfo('反馈表\nLesson', '模板')).toMatchObject({ lessonNo: null, lessonNoSource: null, lessonNoConflict: false });
  });

  it('颜色归类：已知色表 + RGB 启发式 + none', () => {
    expect(classifyColor('FFFFC7CE')).toBe('red');
    expect(classifyColor('C00000')).toBe('red');
    expect(classifyColor('FFC6EFCE')).toBe('green');
    expect(classifyColor('00B050')).toBe('green');
    expect(classifyColor('FFD9E1F4')).toBe('other'); // 蓝斑马纹
    expect(classifyColor('FFFFFF00')).toBe('other');
    expect(classifyColor(null)).toBe('none');
    expect(classifyColor('zzz')).toBe('none');
    // 启发式：R>=150 且 R>=1.25G/B → red；G>=130 且 G>=1.15R/B → green
    expect(classifyColor('E06666')).toBe('red');
    expect(classifyColor('93C47D')).toBe('green');
  });
});

describe('parseWorkbook：候选 sheet 与摘要', () => {
  it('好学整本 16 sheet：模板非候选、sheet 11 标题 Lesson10 冲突、sheet 14 无数字兜底、sheet 6 主列不是 Q', async () => {
    const wb = await workbookOf('haoxue-multi.xlsx');
    expect(wb.sheetNames).toEqual(['模板', '16', '15', '14', '13', '12', '11', '9', '8', '7', '6', '5', '4', '3', '2', '1']);
    expect(wb.sheets).toHaveLength(16);
    expect(wb.candidates).toHaveLength(15);
    const by = new Map(wb.sheets.map((s) => [s.sheetName, s]));

    const tpl = by.get('模板')!;
    expect(tpl.isTemplateLike).toBe(true);
    expect(tpl.isCandidate).toBe(false);
    expect(tpl.hasItemRow).toBe(true);
    expect(tpl.rowCount).toBe(15); // 模板含 15 个英文名（第 21 行仅中文名的跟补行不是学生行）
    expect(tpl.lessonNo).toBeNull();
    expect(tpl.title).toContain('E4好学WX5');
    expect(tpl.headerPreview).toContain('E4好学WX5');

    const s11 = by.get('11')!;
    expect(s11.isCandidate).toBe(true);
    expect(s11.sheetNameLessonNo).toBe(11);
    expect(s11.titleLessonNo).toBe(10);
    expect(s11.lessonNo).toBe(10);
    expect(s11.lessonNoSource).toBe('title');
    expect(s11.lessonNoConflict).toBe(true);
    expect(s11.title).toContain('Lesson10');
    expect(s11.warning).toContain('Lesson10');

    const s14 = by.get('14')!;
    expect(s14.title.endsWith('Lesson')).toBe(true);
    expect(s14.titleLessonNo).toBeNull();
    expect(s14.sheetNameLessonNo).toBe(14);
    expect(s14.lessonNo).toBe(14);
    expect(s14.lessonNoSource).toBe('sheetName');
    expect(s14.lessonNoConflict).toBe(false);

    const s16 = by.get('16')!;
    expect(s16).toMatchObject({ isCandidate: true, lessonNo: 16, rowCount: 16, hiddenCount: 0, totalRows: 16 });
    expect(s16.title).toContain('Lesson16');
    expect(by.get('15')).toMatchObject({ rowCount: 15, hiddenCount: 1, totalRows: 16, hiddenRowNumbers: [14], hiddenNames: ['Ivan'] });
    expect(by.get('6')!.hiddenRowNumbers).toEqual([12, 15, 19, 20]);
    expect(by.get('6')!.rowCount).toBe(14);
    expect(by.get('8')!.hiddenRowNumbers).toEqual([6, 12, 20, 22]);

    // sheet 6：主名称列必须是最左侧有数据的 C，而不是多出一条名字的右侧重复列 Q
    const s6 = await sheetOf('haoxue-multi.xlsx', '6');
    expect(s6.nameColumn).toBe('C');
    expect(s6.rightNameColumns).toEqual(['Q']);
    expect(s6.columns.map((c) => c.letter)).not.toContain('Q');
    expect(s6.columns.map((c) => c.letter)).not.toContain('R');
    expect(s6.visibleCount).toBe(14);
    expect(s6.hiddenCount).toBe(4);
    expect(s6.hiddenRows.map((r) => r.row)).toEqual([12, 15, 19, 20]);
    expect(s6.ignoredColumns.some((c) => c.letter === 'Q' && c.reason === 'duplicate_name')).toBe(true);
    expect(s6.rows.every((r) => r.student !== '' && r.rightName === r.student)).toBe(true);
  });

  it('单课 fixture 摘要：人数 / 隐藏行 / 隐藏姓名与 golden 一致', async () => {
    for (const key of GOLDEN_KEYS) {
      const doc = readGolden<GoldenDoc>(`${key}.json`);
      const wb = await workbookOf(doc.file);
      expect(wb.sheets).toHaveLength(1);
      expect(wb.candidates).toHaveLength(1);
      const s = wb.candidates[0]!;
      expect(s.sheetName).toBe(doc.sheet);
      expect(s.lessonNo).toBe(doc.lessonNo);
      expect(s.lessonNoConflict).toBe(false);
      expect(s.rowCount).toBe(doc.visibleCount);
      expect(s.hiddenCount).toBe(doc.hiddenCount);
      expect(s.totalRows).toBe(doc.visibleCount + doc.hiddenCount);
      expect(s.hiddenRowNumbers).toEqual(doc.hiddenRows);
      expect(s.hiddenNames).toEqual(doc.hiddenSkipped);
      expect(s.title).toBe(doc.title);
    }
  });
});

describe('parseSheet：布局、列策略、忽略列、口语颜色', () => {
  it('五个黄金 fixture：列 / 行 / 隐藏跳过 / 忽略列与 golden 对齐', async () => {
    for (const key of GOLDEN_KEYS) {
      const doc = readGolden<GoldenDoc>(`${key}.json`);
      const parsed = await sheetOf(doc.file, doc.sheet);

      expect(parsed.title).toBe(doc.title);
      expect(parsed.lessonNo).toBe(doc.lessonNo);
      expect(parsed.lessonNoConflict).toBe(false);
      expect(parsed.warnings).toEqual([]);
      expect(parsed.headerRow).toBe(2);
      expect(parsed.projectRow).toBe(4);
      expect(parsed.dataStartRow).toBe(6);

      // 列：字母 / 原始项目名 / 规范化 / 自动策略
      expect(parsed.columns).toHaveLength(doc.columns.length);
      for (let i = 0; i < doc.columns.length; i += 1) {
        const g = doc.columns[i]!;
        const c = parsed.columns[i]!;
        expect(c.letter).toBe(g.letter);
        expect(c.name).toBe(g.header);
        expect(c.normalized).toBe(normalizeHeader(g.header));
        expect(c.policy).toBe(corePolicyOf(g.policy));
        expect(Array.isArray(c.samples)).toBe(true);
        expect(c.samples.length).toBeLessThanOrEqual(5);
      }
      // 右侧重复英文名列及其右侧统计列不在项目列中
      for (const rc of parsed.rightNameColumns) {
        expect(parsed.columns.some((c) => c.letter === rc)).toBe(false);
      }

      // 可见行
      expect(parsed.visibleRows.map((r) => ({ row: r.row, student: r.student, chineseName: r.chineseName }))).toEqual(
        doc.visibleRows.map((r) => ({ row: r.row, student: r.student, chineseName: r.chineseName })),
      );
      // 隐藏行 / 隐藏跳过
      expect(parsed.hiddenRows.map((r) => r.row)).toEqual(doc.hiddenRows);
      expect(parsed.hiddenSkipped).toEqual(doc.hiddenSkipped);
      expect(parsed.visibleCount).toBe(doc.visibleCount);
      expect(parsed.hiddenCount).toBe(doc.hiddenCount);
      expect(parsed.totalRows).toBe(doc.visibleCount + doc.hiddenCount);
      expect(parsed.includeHidden).toBe(false);

      // 右侧重复英文名列逐行等于主英文名
      for (const row of parsed.rows) {
        if (parsed.rightNameColumns.length > 0) expect(row.rightName).toBe(row.student);
      }
      // 每个学生每个项目列都有 cell
      for (const row of parsed.rows) expect(row.cells).toHaveLength(doc.columns.length);
    }
  });

  it('忽略列：重复英文名列 / 右侧 COUNTIF 列（好学 L16、精学 L16、睿学 L16）与好学 L1 旧模板无重复列', async () => {
    const h16 = await sheetOf('haoxue-l16.xlsx', '16');
    expect(h16.nameColumn).toBe('B');
    expect(h16.rightNameColumns).toEqual(['Q']);
    expect(h16.chineseNameColumn).toBe('A');
    expect(h16.ignoredColumns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ letter: 'Q', reason: 'duplicate_name' }),
        expect.objectContaining({ letter: 'R', reason: 'stats' }),
        expect.objectContaining({ letter: 'A', reason: 'chinese_name' }),
        expect.objectContaining({ letter: 'B', reason: 'name' }),
      ]),
    );
    expect(h16.projectColStart).toBe('C');
    expect(h16.projectColEnd).toBe('P');

    const j16 = await sheetOf('jingxue-l16.xlsx', '16');
    expect(j16.rightNameColumns).toEqual(['R']);
    expect(j16.ignoredColumns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ letter: 'R', reason: 'duplicate_name' }),
        expect.objectContaining({ letter: 'S', reason: 'stats' }),
      ]),
    );
    expect(j16.columns.map((c) => c.letter)).toEqual(['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q']);
    // 精学多出的 LIU 综合练习册 → practice
    expect(j16.columns.find((c) => c.letter === 'M')).toMatchObject({ normalized: 'liu综合练习册', policy: 'practice' });

    const r16 = await sheetOf('ruixue-l16.xlsx', '16');
    expect(r16.rightNameColumns).toEqual(['T']);
    expect(r16.ignoredColumns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ letter: 'T', reason: 'duplicate_name' }),
        expect.objectContaining({ letter: 'U', reason: 'stats' }),
      ]),
    );
    expect(r16.columns.map((c) => c.letter)).toEqual(['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S']);
    expect(r16.columns.find((c) => c.letter === 'M')).toMatchObject({ policy: 'practice' });
    expect(r16.columns.find((c) => c.letter === 'R')).toMatchObject({ policy: 'practice' });
    expect(r16.columns.find((c) => c.letter === 'I')).toMatchObject({ policy: 'dictation' });
    expect(r16.columns.find((c) => c.letter === 'J')).toMatchObject({ policy: 'dictation' });
    expect(r16.columns.find((c) => c.letter === 'S')).toMatchObject({ policy: 'oral_days' });

    const h1 = await sheetOf('haoxue-l1.xlsx', '1');
    expect(h1.nameColumn).toBe('C');
    expect(h1.rightNameColumns).toEqual([]);
    expect(h1.columns.map((c) => c.letter)).toEqual(['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P']);
    expect(h1.columns.find((c) => c.letter === 'D')).toMatchObject({ policy: 'attendance' });
    expect(h1.columns.find((c) => c.letter === 'J')).toMatchObject({ policy: 'dictation' });
    expect(h1.columns.find((c) => c.letter === 'K')).toMatchObject({ policy: 'recitation' });
    expect(h1.columns.find((c) => c.letter === 'P')).toMatchObject({ policy: 'oral_days' });
    expect(h1.ignoredColumns.some((c) => c.reason === 'duplicate_name' || c.reason === 'stats')).toBe(false);
    expect(h1.ignoredColumns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ letter: 'A', reason: 'chinese_name' }),
        expect.objectContaining({ letter: 'B', reason: 'seq' }),
        expect.objectContaining({ letter: 'C', reason: 'name' }),
      ]),
    );
    expect(h1.dataEndRow).toBe(24);
  });

  it('好学 L16/L15：重复英文名列数据一致、COUNTIF 列被忽略、header 合并分组与提示', async () => {
    const h16 = await sheetOf('haoxue-l16.xlsx', '16');
    expect(h16.merges).toEqual(expect.arrayContaining(['B1:Q1', 'A2:A5', 'B2:B5', 'Q2:Q5', 'C2:H2', 'I2:J2', 'K2:O2', 'I3:J3']));
    const c = (letter: string) => h16.columns.find((col) => col.letter === letter)!;
    expect(c('C')).toMatchObject({ name: '出勤', group: '课堂表现', policy: 'attendance' });
    expect(c('D')).toMatchObject({ name: '专注力', group: '课堂表现', policy: 'classroom_record' });
    expect(c('K')).toMatchObject({ group: '习题练习', policy: 'recitation' });
    expect(c('L')).toMatchObject({ group: '习题练习', policy: 'copy' });
    expect(c('M')).toMatchObject({ group: '习题练习', policy: 'practice' });
    expect(c('P').policy).toBe('oral_days');
    expect(c('P').group).toBeUndefined();
    expect(c('K').hint).toContain('✅');
    expect(c('I').hint).toContain('满分100');
    expect(c('P').hint).toBe('天数');
    expect(c('I').samples.map((s) => s.value)).toEqual(expect.arrayContaining(['100', '95']));
    // 合并单元格解析：B2:B5 的合并值只在 B2，主列识别仍正确
    expect(h16.rows.map((r) => r.row)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    // 隐藏行 L15
    const h15 = await sheetOf('haoxue-l15.xlsx', '15');
    expect(h15.hiddenRows).toHaveLength(1);
    expect(h15.hiddenRows[0]).toMatchObject({ row: 14, student: 'Ivan', hidden: true });
    expect(h15.hiddenSkipped).toEqual(['Ivan']);
    expect(h15.visibleRows.map((r) => r.row)).not.toContain(14);
    expect(h15.rows).toHaveLength(16);
  });

  it('口语颜色：好学/精学 dxf0=绿 dxf1=红，睿学 dxf0=红 dxf1=绿（按颜色而非 dxfId 顺序）', async () => {
    const h16 = await sheetOf('haoxue-l16.xlsx', '16');
    const hWb = await workbookOf('haoxue-l16.xlsx');
    expect(hWb.handle.styles.dxfs[0]).toBe('C6EFCE');
    expect(hWb.handle.styles.dxfs[1]).toBe('FFC7CE');
    // 好学 L16：r7 Ben 口语 7 天 → 绿（ORAL_FULL）；r6 Ava 5 天无色；r8 Cara 0 天 → 红
    const oralOf = (p: ParsedSheet, row: number) => p.visibleRows.find((r) => r.row === row)!.cells.find((c) => c.column === 'P')!.oral!;
    expect(oralOf(h16, 7)).toMatchObject({ color: 'green', source: 'conditional' });
    expect(oralOf(h16, 7).hex).toBe('C6EFCE');
    expect(oralOf(h16, 6)).toMatchObject({ color: 'none', source: 'none' });
    expect(oralOf(h16, 8)).toMatchObject({ color: 'red', source: 'conditional' });
    expect(oralOf(h16, 8).hex).toBe('FFC7CE');

    const j16 = await sheetOf('jingxue-l16.xlsx', '16');
    const jWb = await workbookOf('jingxue-l16.xlsx');
    expect(jWb.handle.styles.dxfs[0]).toBe('C6EFCE');
    expect(jWb.handle.styles.dxfs[1]).toBe('FFC7CE');
    const jOral = (row: number) => j16.visibleRows.find((r) => r.row === row)!.cells.find((c) => c.column === 'Q')!.oral!;
    expect(jOral(15)).toMatchObject({ color: 'green', source: 'conditional' }); // 7 天
    expect(jOral(6)).toMatchObject({ color: 'red', source: 'conditional' }); // 2 天
    expect(jOral(7)).toMatchObject({ color: 'none', source: 'none' }); // 5 天无色

    const r16 = await sheetOf('ruixue-l16.xlsx', '16');
    const rWb = await workbookOf('ruixue-l16.xlsx');
    expect(rWb.handle.styles.dxfs[0]).toBe('FFC7CE');
    expect(rWb.handle.styles.dxfs[1]).toBe('C6EFCE');
    const rOral = (row: number) => r16.visibleRows.find((r) => r.row === row)!.cells.find((c) => c.column === 'S')!.oral!;
    expect(rOral(6)).toMatchObject({ color: 'red', source: 'conditional', ruleDxfId: 0 }); // 3 天
    expect(rOral(14)).toMatchObject({ color: 'none', source: 'none' }); // 6 天无色
    expect(rOral(9)).toMatchObject({ color: 'red', source: 'conditional' }); // 3 天

    // 合成 edge：口语 5 天 + 静态红 → 静态优先，source=static；CF 规则仍在（红 dxf0 / 绿 dxf1）
    const red = await sheetOf('ruixue-l16-edge-oral-red.xlsx', '16');
    const redRow = red.visibleRows.find((r) => r.row === 14)!;
    const redCell = redRow.cells.find((c) => c.column === 'S')!;
    expect(redCell.raw).toBe(5);
    expect(redCell.oral).toMatchObject({ color: 'red', source: 'static', hex: 'FFC7CE' });
    const redWb = await workbookOf('ruixue-l16-edge-oral-red.xlsx');
    const rRules = redWb.handle.sheets.get('16')!.cfRules.filter((x) => x.sqref === 'S6:S25' && x.type === 'cellIs');
    expect(rRules.some((x) => x.operator === 'lessThan' && x.formulas[0] === '4' && x.dxfId === 0)).toBe(true);
    expect(rRules.some((x) => x.operator === 'greaterThanOrEqual' && x.formulas[0] === '7' && x.dxfId === 1)).toBe(true);
    // 未改动的行仍按 CF：r6 3 天红
    expect(red.visibleRows.find((r) => r.row === 6)!.cells.find((c) => c.column === 'S')!.oral).toMatchObject({ color: 'red', source: 'conditional' });
    // Reading 100 edge：R7 变为数值 100
    const read = await sheetOf('ruixue-l16-edge-reading-100.xlsx', '16');
    const r7 = read.visibleRows.find((r) => r.row === 7)!;
    expect(r7.cells.find((c) => c.column === 'R')!.raw).toBe(100);
    expect(r7.cells.find((c) => c.column === 'R')!.valueText).toBe('100');
  });

  it('图标与 cellimages：保留图标的 fixture 能解析 ID→hash/dataURL；去图标 fixture 无图片', async () => {
    for (const [file, iconCells, imageCount] of [
      ['haoxue-l16.xlsx', 13, 19],
      ['jingxue-l16.xlsx', 14, 20],
      ['ruixue-l16.xlsx', 16, 16],
    ] as const) {
      const wb = await workbookOf(file);
      const parsed = await sheetOf(file, '16');
      expect(parsed.headerIconCount).toBe(iconCells);
      expect(parsed.rows.every((r) => r.cells.every((c) => !c.image))).toBe(true);
      expect(wb.imageCount).toBe(imageCount);
      expect(wb.handle.images.size).toBe(imageCount);
      const first = [...wb.handle.images.values()][0]!;
      expect(first.resolved).toBe(true);
      expect(first.hash).toMatch(/^[0-9a-f]{16}$/);
      expect(first.dataURL).toMatch(/^data:image\/png;base64,/);
      // hash 稳定：同一张图在不同 workbook 解析结果一致（image2.png 图标被多本复用时哈希相同）
      expect(first.id).toMatch(/^ID_[0-9A-F]+$/);
    }
    for (const file of ['haoxue-l15.xlsx', 'haoxue-l1.xlsx', 'ruixue-l16-single.xlsx', 'ruixue-l16-edge-oral-red.xlsx']) {
      const wb = await workbookOf(file);
      const parsed = await sheetOf(file, file === 'haoxue-l15.xlsx' ? '15' : file === 'haoxue-l1.xlsx' ? '1' : '16');
      expect(wb.imageCount).toBe(0);
      expect(parsed.headerIconCount).toBe(0);
      expect(parsed.rows.every((r) => r.cells.every((c) => !c.image))).toBe(true);
    }
  });
});

describe('手动覆盖、includeHidden 与 sourceHash', () => {
  it('includeHidden：L15 隐藏生参与；sourceHash 改变；隐藏跳过清空', async () => {
    const visible = await sheetOf('haoxue-l15.xlsx', '15');
    const included = await sheetOf('haoxue-l15.xlsx', '15', { includeHidden: true });
    expect(visible.hiddenSkipped).toEqual(['Ivan']);
    expect(included.hiddenSkipped).toEqual([]);
    expect(included.rows).toHaveLength(16);
    expect(included.visibleRows).toHaveLength(15);
    expect(included.hiddenRows).toHaveLength(1);
    expect(included.includeHidden).toBe(true);
    expect(included.hiddenRowNumbers).toEqual([14]);
    expect(included.sourceHash).not.toBe(visible.sourceHash);
    expect(included.sourceHashPayload.rows).toHaveLength(16);
    expect(visible.sourceHashPayload.rows).toHaveLength(15);
    // 隐藏 bool 不进入哈希载荷
    expect(Object.keys(included.sourceHashPayload.rows[0]!)).toEqual(['student', 'cells']);
    expect(JSON.stringify(visible.sourceHashPayload)).not.toContain('formula');
    expect(JSON.stringify(visible.sourceHashPayload)).not.toContain('hidden');
  });

  it('sourceHash：同内容稳定、64 位 hex；值/颜色变化改变哈希；仅含规范化内容字段', async () => {
    const a = await parseSheet(await workbookOf('haoxue-l16.xlsx'), '16');
    const b = await parseSheet(await workbookOf('haoxue-l16.xlsx'), '16');
    expect(a.sourceHash).toBe(b.sourceHash);
    expect(a.sourceHash).toMatch(/^[0-9a-f]{64}$/);

    const base = await sheetOf('ruixue-l16-single.xlsx', '16');
    const baseWithIcons = await sheetOf('ruixue-l16.xlsx', '16');
    // 同一内容、带图标 vs 去图标：表头图标/样式/文件大小不参与哈希 → 哈希相同
    expect(base.sourceHash).toBe(baseWithIcons.sourceHash);
    const readEdge = await sheetOf('ruixue-l16-edge-reading-100.xlsx', '16');
    const oralEdge = await sheetOf('ruixue-l16-edge-oral-red.xlsx', '16');
    expect(readEdge.sourceHash).not.toBe(base.sourceHash);
    expect(oralEdge.sourceHash).not.toBe(base.sourceHash);
    expect(readEdge.sourceHash).not.toBe(oralEdge.sourceHash);

    const c0 = base.sourceHashPayload.rows[0]!.cells[0]!;
    expect(Object.keys(c0).sort()).toEqual(['column', 'value']);
    const oralCell = base.sourceHashPayload.rows[0]!.cells.find((c) => c.column === '每日口语打卡(4天达标,7天全勤)')!;
    expect(oralCell.oral).toBe('red');
    expect(oralEdge.sourceHashPayload.rows.find((r) => r.student === 'jade')!.cells.find((c) => c.column.includes('口语打卡'))!.oral).toBe('red');
    // 值变化：Ben 的 Reading 未完成 → 100
    const before = base.sourceHashPayload.rows.find((r) => r.student === 'ben')!.cells.find((c) => c.column.startsWith('reading'))!;
    const after = readEdge.sourceHashPayload.rows.find((r) => r.student === 'ben')!.cells.find((c) => c.column.startsWith('reading'))!;
    expect(before.value).toBe('未完成');
    expect(after.value).toBe('100');
  });

  it('手动覆盖：dataEndRow / dataStartRow / ignoredColumns / nameColumn / headerRow+itemRow', async () => {
    const full = await sheetOf('haoxue-l16.xlsx', '16');
    const cut = await sheetOf('haoxue-l16.xlsx', '16', { dataEndRow: 10 });
    expect(cut.dataEndRow).toBe(10);
    expect(cut.rows.map((r) => r.row)).toEqual([6, 7, 8, 9, 10]);
    expect(cut.visibleCount).toBe(5);
    expect(cut.manualApplied).toBe(true);
    expect(cut.warnings).toContain('已应用手动表头区域调整');
    expect(cut.sourceHash).not.toBe(full.sourceHash);

    const start8 = await sheetOf('haoxue-l16.xlsx', '16', { dataStartRow: 8 });
    expect(start8.rows[0]!.row).toBe(8);
    expect(start8.rows.map((r) => r.student)).not.toContain('Ava');
    expect(start8.visibleCount).toBe(14);

    const ignored = await sheetOf('haoxue-l16.xlsx', '16', { ignoredColumns: ['P'] });
    expect(ignored.columns.map((c) => c.letter)).not.toContain('P');
    expect(ignored.ignoredColumns).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'P', reason: 'manual' })]));
    expect(ignored.visibleRows[0]!.cells.some((c) => c.column === 'P')).toBe(false);
    expect(ignored.sourceHash).not.toBe(full.sourceHash);

    // nameColumn 手动指定（用 ruixue 的右侧重复列 T 作为主名称列，仍能读出 11 行）
    const nameT = await sheetOf('ruixue-l16-single.xlsx', '16', { nameColumn: 'T' });
    expect(nameT.nameColumn).toBe('T');
    expect(nameT.visibleRows).toHaveLength(11);
    expect(nameT.visibleRows[0]!.student).toBe('Ava');

    // headerRow / itemRow 显式写回默认值，结果与自动一致
    const explicit = await sheetOf('haoxue-l16.xlsx', '16', { headerRow: 2, itemRow: 4 });
    expect(explicit.columns.map((c) => c.letter)).toEqual(full.columns.map((c) => c.letter));
    expect(explicit.visibleRows.map((r) => r.student)).toEqual(full.visibleRows.map((r) => r.student));
    expect(explicit.sourceHash).toBe(full.sourceHash);
  });
});

describe('好学整本多 sheet 与单 sheet fixture 结果一致', () => {
  it('sheet 16 / 15 / 1 逐行值与颜色一致；sheet 11 / 14 / 模板 解析正确', async () => {
    for (const [sheetName, file, goldenKey] of [
      ['16', 'haoxue-l16.xlsx', 'haoxue-l16'],
      ['15', 'haoxue-l15.xlsx', 'haoxue-l15'],
      ['1', 'haoxue-l1.xlsx', 'haoxue-l1'],
    ] as const) {
      const multi = await sheetOf('haoxue-multi.xlsx', sheetName);
      const single = await sheetOf(file, sheetName);
      const keep = (p: ParsedSheet) => p.rows.map((r) => ({ row: r.row, student: r.student, hidden: r.hidden, values: r.cells.map((c) => [c.column, c.valueText, c.oral?.color ?? null]) }));
      expect(keep(multi)).toEqual(keep(single));
      expect(multi.sourceHash).toBe(single.sourceHash);
      expect(multi.lessonNo).toBe(readGolden<GoldenDoc>(`${goldenKey}.json`).lessonNo);
    }

    const s11 = await sheetOf('haoxue-multi.xlsx', '11');
    expect(s11.lessonNo).toBe(10);
    expect(s11.lessonNoConflict).toBe(true);
    expect(s11.warnings[0]).toContain('Lesson10');
    expect(s11.visibleCount).toBe(16);

    const s14 = await sheetOf('haoxue-multi.xlsx', '14');
    expect(s14.lessonNo).toBe(14);
    expect(s14.lessonNoConflict).toBe(false);
    expect(s14.warnings).toEqual([]);

    const tpl = await sheetOf('haoxue-multi.xlsx', '模板');
    expect(tpl.lessonNo).toBeNull();
    expect(tpl.visibleCount).toBe(15);
    expect(tpl.warnings.some((w) => w.includes('课次'))).toBe(true);
    expect(tpl.columns.map((c) => c.letter)).toContain('C');
  });
});
