import { describe, it, expect } from 'vitest';
import {
  RULE_IDS,
  applyCommand,
  normalizeHeader,
  type ImportApplyData,
  type ImportPlan,
  type Snapshot,
} from '@class-pets/core';
import { parseSheet, parseWorkbook, type ParsedSheet, type ParsedWorkbook } from '../src/lib/xlsx';
import {
  buildImportPlan,
  buildTemplateColumns,
  imageScoringValue,
  type UnmatchedDecision,
} from '../src/features/import/plan';
import {
  T0,
  makeCtx,
  readFixture,
  readGolden,
  run,
  snapshotWithClass,
  studentByName,
  type GoldenDoc,
  type RosterStudent,
} from './import-test-helpers';

const GOLDEN_KEYS = ['haoxue-l16', 'haoxue-l15', 'haoxue-l1', 'jingxue-l16', 'ruixue-l16'] as const;

const wbCache = new Map<string, Promise<ParsedWorkbook>>();
function wbOf(file: string): Promise<ParsedWorkbook> {
  let p = wbCache.get(file);
  if (!p) {
    p = parseWorkbook(readFixture(file), file);
    wbCache.set(file, p);
  }
  return p;
}

function rosterOf(parsed: ParsedSheet): RosterStudent[] {
  return parsed.rows.map((r) => ({ englishName: r.student, petId: 'panda' }));
}

function summaryOf(effects: { ruleId: string; points: number }[]): Record<string, number> {
  const ids: Record<string, string> = {
    [RULE_IDS.practiceFull]: 'PRACTICE_FULL',
    [RULE_IDS.dictWordFail]: 'WORD_FAIL',
    [RULE_IDS.dictIrregularFail]: 'IRREGULAR_FAIL',
    [RULE_IDS.homeworkMissing]: 'HOMEWORK_MISSING',
    [RULE_IDS.oralPass]: 'ORAL_PASS',
    [RULE_IDS.oralFull]: 'ORAL_FULL',
    [RULE_IDS.oralMiss]: 'ORAL_MISS',
    [RULE_IDS.reciteDone]: 'RECITE_DONE',
    [RULE_IDS.late]: 'LATE',
  };
  const out: Record<string, number> = {};
  for (const e of effects) {
    const key = ids[e.ruleId] ?? e.ruleId;
    out[key] = (out[key] ?? 0) + e.points;
  }
  return out;
}

function applyImport(snapshot: Snapshot, plan: ImportPlan, now = T0): { snapshot: Snapshot; result: ReturnType<typeof applyCommand>['result'] } {
  const applied = applyCommand(snapshot, { type: 'import.apply', plan }, makeCtx(now));
  return { snapshot: applied.snapshot, result: applied.result };
}

function expectOkData<T>(result: ReturnType<typeof applyCommand>['result']): T {
  if (!result.ok) throw new Error(`import.apply failed: ${result.message}`);
  return result.data as T;
}

describe('黄金 fixture：逐生 requestedDelta / 规则汇总 / 合计 / 隐藏跳过', () => {
  it('haoxue-l16 / haoxue-l15 / haoxue-l1 / jingxue-l16 / ruixue-l16 与 golden 完全一致', async () => {
    for (const key of GOLDEN_KEYS) {
      const doc = readGolden<GoldenDoc>(`${key}.json`);
      const wb = await wbOf(doc.file);
      const parsed = await parseSheet(wb, doc.sheet);
      const { snapshot, classId, students } = snapshotWithClass(`${key} 测试班`, rosterOf(parsed));
      const result = buildImportPlan(parsed, snapshot, {
        classId,
        lessonNo: doc.lessonNo,
        lessonDate: '2026-09-05',
        includeHidden: false,
        parsedAt: T0,
      });

      expect(result.outcome, key).toBe('import');
      expect(result.blocking, key).toEqual([]);
      expect(result.plan, key).not.toBeNull();
      expect(result.hiddenSkipped, key).toEqual(doc.hiddenSkipped);
      expect(result.rows.map((r) => r.row), key).toEqual(doc.visibleRows.map((r) => r.row));
      expect(result.rows.map((r) => r.rawName), key).toEqual(doc.visibleRows.map((r) => r.student));
      expect(result.rows.length, key).toBe(doc.visibleRows.length);

      for (let i = 0; i < doc.visibleRows.length; i += 1) {
        const g = doc.visibleRows[i]!;
        const row = result.rows[i]!;
        expect(row.full.requestedDelta, `${key} r${g.row}`).toBe(g.requestedDelta);
        expect(summaryOf(row.full.effects), `${key} r${g.row} effects`).toEqual(g.effectsSummary);
        expect(summaryOf(row.full.ruleTotals), `${key} r${g.row} ruleTotals`).toEqual(g.effectsSummary);
        expect(Object.fromEntries(row.full.ruleTotals.map((t) => [t.ruleId, t.points]))).toEqual(
          Object.fromEntries(row.full.ruleTotals.map((t) => [t.ruleId, t.points])),
        );
        // ruleTotals 与 effects 按 ruleId 汇总一致
        expect(summaryOf(row.full.effects)).toEqual(summaryOf(row.full.ruleTotals));
        expect(row.full.appliedDelta).toBe(Math.max(0, 0 + g.requestedDelta));
        expect(row.invalid).toEqual([]);
        expect(row.cells).toHaveLength(doc.columns.length);
        // plan rows 与预览一致（plan.effects 为全量 effects）
        expect(row.planRow?.rawName).toBe(g.student);
        expect(row.planRow?.effects).toEqual(row.full.effects);
        expect(row.planRow?.studentId).toBe(studentByName(students, g.student).id);
      }
      expect(result.classTotals.requestedDelta, key).toBe(doc.visibleTotal);
      expect(result.classTotals.studentCount, key).toBe(doc.visibleCount);
      expect(result.unmatched, key).toEqual([]);
      expect(result.missingRoster, key).toEqual([]);
      expect(result.colorWarnings, key).toEqual([]);
      expect(result.unknownValues, key).toEqual([]);

      const plan = result.plan!;
      expect(plan.classId).toBe(classId);
      expect(plan.source).toMatchObject({
        fileName: doc.file,
        sheetName: doc.sheet,
        title: doc.title,
        templateId: null,
        lessonNo: doc.lessonNo,
        lessonDate: '2026-09-05',
        hiddenSkipped: doc.hiddenSkipped,
        hiddenIncluded: false,
        totalRows: doc.visibleCount + doc.hiddenCount,
        unmatchedIgnored: [],
        sourceHash: parsed.sourceHash,
      });
      expect(plan.rows).toHaveLength(doc.visibleCount);

      // 用 core import.apply 落账：outcome=imported，成长值 = max(0, requestedDelta)
      const { snapshot: after, result: cmdResult } = applyImport(snapshot, plan);
      const data = expectOkData<ImportApplyData>(cmdResult);
      expect(data.outcome, key).toBe('imported');
      expect(data.studentCount, key).toBe(doc.visibleCount);
      expect(data.requestedDelta, key).toBe(doc.visibleTotal);
      for (const g of doc.visibleRows) {
        expect(studentByName(after.students, g.student).growth, `${key} ${g.student}`).toBe(Math.max(0, g.requestedDelta));
      }
      const batch = after.batches.find((b) => b.id === data.batchId)!;
      expect(batch.kind).toBe('import');
      expect(batch.students).toHaveLength(doc.visibleCount);
      expect(batch.students.reduce((s, st) => s + st.requestedDelta, 0)).toBe(doc.visibleTotal);
    }
  });

  it('好学 L16：变体个例——Ava +6、Ben +1、Cara −3、Remy +1、Owen −2；截断/升级统计', async () => {
    const parsed = await parseSheet(await wbOf('haoxue-l16.xlsx'), '16');
    const { snapshot, classId } = snapshotWithClass('好学', rosterOf(parsed));
    const result = buildImportPlan(parsed, snapshot, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    const by = new Map(result.rows.map((r) => [r.rawName, r]));
    expect(by.get('Ava')!.full.requestedDelta).toBe(6);
    expect(summaryOf(by.get('Ava')!.full.effects)).toEqual({ PRACTICE_FULL: 4, ORAL_PASS: 1, RECITE_DONE: 1 });
    expect(by.get('Ben')!.full.requestedDelta).toBe(1);
    expect(summaryOf(by.get('Ben')!.full.effects)).toEqual({ PRACTICE_FULL: 1, HOMEWORK_MISSING: -2, ORAL_FULL: 2 });
    expect(by.get('Cara')!.full.requestedDelta).toBe(-3);
    expect(by.get('Owen')!.full.requestedDelta).toBe(-2);
    // 全为 0 起步：负分学生被 0 截断 → 实际合计 = 正分之和 37（请求合计 27 = 37 − 10），截断 5 人（Cara/Gus/Ivan/Jade/Owen）
    expect(result.classTotals.requestedDelta).toBe(27);
    expect(result.classTotals.appliedDelta).toBe(37);
    expect(result.classTotals.trimmedCount).toBe(5);
    // 0 → 3/4/5/6 分可升到 Lv.2（阈值 3）：Ava +6、Kai +3、Lena +4、Milo +5、Nora +5、Pia +6 共 6 人升级
    expect(result.classTotals.levelUp).toBe(6);
    expect(result.classTotals.levelDown).toBe(0);
    expect(by.get('Cara')!.full).toMatchObject({ requestedDelta: -3, appliedDelta: 0 });
  });

  it('好学 L15：默认跳过隐藏生 Ivan；勾选“包含隐藏行”后 Ivan −2、全班请求合计 −3、sourceHash 改变', async () => {
    const wb = await wbOf('haoxue-l15.xlsx');
    const parsedVisible = await parseSheet(wb, '15');
    const parsedAll = await parseSheet(wb, '15', { includeHidden: true });
    const { snapshot, classId } = snapshotWithClass('好学 L15', rosterOf(parsedVisible));

    const visible = buildImportPlan(parsedVisible, snapshot, { classId, lessonNo: 15, lessonDate: null, includeHidden: false });
    expect(visible.outcome).toBe('import');
    expect(visible.rows).toHaveLength(15);
    expect(visible.hiddenSkipped).toEqual(['Ivan']);
    expect(visible.classTotals.requestedDelta).toBe(-1);
    expect(visible.plan?.source).toMatchObject({ hiddenSkipped: ['Ivan'], hiddenIncluded: false, totalRows: 16 });

    const all = buildImportPlan(parsedAll, snapshot, { classId, lessonNo: 15, lessonDate: null, includeHidden: true });
    expect(all.outcome).toBe('import');
    expect(all.hiddenIncluded).toBe(true);
    expect(all.hiddenSkipped).toEqual([]);
    expect(all.rows).toHaveLength(16);
    const ivan = all.rows.find((r) => r.rawName === 'Ivan')!;
    expect(ivan.row).toBe(14);
    expect(ivan.hidden).toBe(true);
    expect(ivan.full.requestedDelta).toBe(-2);
    expect(summaryOf(ivan.full.effects)).toEqual({ HOMEWORK_MISSING: -1, ORAL_MISS: -1 });
    expect(all.classTotals.requestedDelta).toBe(-3);
    expect(all.sourceHash).not.toBe(visible.sourceHash);
    expect(all.plan?.source).toMatchObject({ hiddenSkipped: [], hiddenIncluded: true, totalRows: 16 });
    expect(all.plan?.rows).toHaveLength(16);
    // 0 起步：负分全部截断为 0，正分照常加 → 实际合计 = 正分之和 19（请求 −3 = 19 − 22），截断 8 人
    expect(all.classTotals.requestedDelta).toBe(-3);
    expect(all.classTotals.appliedDelta).toBe(19);
    expect(all.classTotals.trimmedCount).toBe(8);
    expect(ivan.full).toMatchObject({ requestedDelta: -2, appliedDelta: 0 });
    expect(all.plan?.rows.find((r) => r.rawName === 'Ivan')?.effects.map((e) => e.ruleId).sort()).toEqual(
      [RULE_IDS.homeworkMissing, RULE_IDS.oralMiss].sort(),
    );
  });

  it('corrections：Reading 未完成→100 差值 +2；口语 6→5 天静态红差值 −2（颜色优先 + 告警）；更正链与 unchanged', async () => {
    const baseParsed = await parseSheet(await wbOf('ruixue-l16-single.xlsx'), '16');
    const { snapshot: s0, classId, students } = snapshotWithClass('睿学', rosterOf(baseParsed));
    const ctx = makeCtx();

    // 1) 首次导入
    const basePlanRes = buildImportPlan(baseParsed, s0, { classId, lessonNo: 16, lessonDate: null, includeHidden: false, parsedAt: T0 });
    expect(basePlanRes.outcome).toBe('import');
    expect(basePlanRes.plan).not.toBeNull();
    const first = applyImport(s0, basePlanRes.plan!);
    const firstData = expectOkData<ImportApplyData>(first.result);
    expect(firstData.outcome).toBe('imported');
    expect(firstData.requestedDelta).toBe(19);
    const s1 = first.snapshot;
    const baseBatchId = firstData.batchId!;
    expect(studentByName(s1.students, 'Ben').growth).toBe(0);
    expect(studentByName(s1.students, 'Jade').growth).toBe(3);
    expect(studentByName(s1.students, 'Ava').growth).toBe(2);

    // 2) 同内容重复导入 → unchanged，不生成批次，快照不变
    const again = buildImportPlan(baseParsed, s1, { classId, lessonNo: 16, lessonDate: null, includeHidden: false, parsedAt: T0 });
    expect(again.outcome).toBe('unchanged');
    expect(again.blocking).toEqual([]);
    expect(again.colorWarnings).toEqual([]);
    const againApplied = applyImport(s1, again.plan!);
    expect(againApplied.result).toMatchObject({ ok: true, nochange: true, data: { outcome: 'unchanged', batchId: baseBatchId } });
    expect(againApplied.snapshot).toBe(s1);
    expect(s1.batches).toHaveLength(1);

    // 3) Reading 未完成→100：Ben 差值 +2（HOMEWORK_MISSING +1、PRACTICE_FULL +1）
    const readParsed = await parseSheet(await wbOf('ruixue-l16-edge-reading-100.xlsx'), '16');
    const readRes = buildImportPlan(readParsed, s1, { classId, lessonNo: 16, lessonDate: null, includeHidden: false, parsedAt: T0 });
    expect(readRes.outcome).toBe('correction');
    expect(readRes.blocking).toEqual([]);
    expect(readRes.prevBatch).toMatchObject({ id: baseBatchId, kind: 'import', requestedDelta: 19 });
    expect(readRes.rows).toHaveLength(11);
    const ben = readRes.rows.find((r) => r.rawName === 'Ben')!;
    expect(ben.row).toBe(7);
    expect(ben.full.requestedDelta).toBe(2);
    expect(ben.correction).toBeDefined();
    expect(ben.correction!.requestedDelta).toBe(2);
    expect(ben.correction!.appliedDelta).toBe(2);
    expect(ben.correction!.growthBefore).toBe(0);
    expect(ben.correction!.growthAfter).toBe(2);
    expect(ben.correction!.deltaRuleTotals).toEqual([
      { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 },
      { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: 1 },
    ]);
    expect(ben.correction!.deltaEffects.every((e) => e.columnName === '更正' && e.rawText === '')).toBe(true);
    expect(summaryOf(ben.correction!.deltaEffects)).toEqual({ PRACTICE_FULL: 1, HOMEWORK_MISSING: 1 });
    expect(ben.correction!.previousRuleTotals).toEqual(
      expect.arrayContaining([
        { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 3 },
        { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -2 },
      ]),
    );
    for (const row of readRes.rows) {
      if (row.rawName !== 'Ben') {
        expect(row.correction!.requestedDelta, row.rawName).toBe(0);
        expect(row.correction!.deltaEffects, row.rawName).toEqual([]);
      }
    }
    expect(readRes.classTotals.requestedDelta).toBe(2);
    expect(readRes.classTotals.appliedDelta).toBe(2);
    // plan.rows[].effects 仍是“本次全表全量 effects”（差值由 core 算）
    expect(readRes.plan!.rows.find((r) => r.rawName === 'Ben')!.effects).toEqual(ben.full.effects);

    const readApplied = applyImport(s1, readRes.plan!);
    const readData = expectOkData<ImportApplyData>(readApplied.result);
    expect(readData).toMatchObject({ outcome: 'corrected', supersededBatchId: baseBatchId, requestedDelta: 2, appliedDelta: 2 });
    const s2 = readApplied.snapshot;
    expect(studentByName(s2.students, 'Ben').growth).toBe(2);
    expect(studentByName(s2.students, 'Jade').growth).toBe(3);
    expect(studentByName(s2.students, 'Ava').growth).toBe(2);
    const baseBatch = s2.batches.find((b) => b.id === baseBatchId)!;
    expect(baseBatch.status).toBe('superseded');
    expect(baseBatch.supersededBy).toBe(readData.batchId);
    const corr1 = s2.batches.find((b) => b.id === readData.batchId)!;
    expect(corr1).toMatchObject({ kind: 'correction', correctionOf: baseBatchId, status: 'active', title: '第 16 课 · 反馈表更正' });
    const benBatch = corr1.students.find((st) => st.rawName === 'Ben')!;
    expect(benBatch.requestedDelta).toBe(2);
    expect(benBatch.effects.every((e) => e.columnName === '更正')).toBe(true);
    expect(corr1.students.filter((st) => st.rawName !== 'Ben').every((st) => st.requestedDelta === 0 && st.effects.length === 0)).toBe(true);

    // 3b) 再导入同一份 Reading 更正表 → 与当前 active 相同 → unchanged
    const readAgain = buildImportPlan(readParsed, s2, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(readAgain.outcome).toBe('unchanged');
    expect(readAgain.plan).not.toBeNull();

    // 4) 口语 5 天 + 静态红（以首次导入后的 s1 为基线，对应 golden/corrections.json 的口径）：
    //    Jade 差值 −2（ORAL_PASS −1、ORAL_MISS −1），颜色优先 + 告警；其余学生 0
    const oralParsed = await parseSheet(await wbOf('ruixue-l16-edge-oral-red.xlsx'), '16');
    const oralRes = buildImportPlan(oralParsed, s1, { classId, lessonNo: 16, lessonDate: null, includeHidden: false, parsedAt: T0 });
    expect(oralRes.outcome).toBe('correction');
    expect(oralRes.blocking).toEqual([]);
    const jade = oralRes.rows.find((r) => r.rawName === 'Jade')!;
    expect(jade.row).toBe(14);
    expect(jade.full.requestedDelta).toBe(1);
    expect(summaryOf(jade.full.effects)).toEqual({ PRACTICE_FULL: 1, ORAL_MISS: -1, RECITE_DONE: 1 });
    expect(jade.correction!.requestedDelta).toBe(-2);
    expect(jade.correction!.growthBefore).toBe(3);
    expect(jade.correction!.appliedDelta).toBe(-2);
    expect(jade.correction!.growthAfter).toBe(1);
    expect(jade.correction!.deltaRuleTotals).toEqual([
      { ruleId: RULE_IDS.oralPass, ruleName: '打卡达标', points: -1 },
      { ruleId: RULE_IDS.oralMiss, ruleName: '打卡未达标', points: -1 },
    ]);
    expect(summaryOf(jade.correction!.deltaEffects)).toEqual({ ORAL_PASS: -1, ORAL_MISS: -1 });
    const jadeOralCell = jade.cells.find((c) => c.column === 'S')!;
    expect(jadeOralCell.raw).toBe(5);
    expect(jadeOralCell.oral).toMatchObject({ color: 'red', source: 'static', hex: 'FFC7CE' });
    expect(jade.warnings.some((w) => w.includes('颜色与天数不一致'))).toBe(true);
    expect(oralRes.colorWarnings).toHaveLength(1);
    expect(oralRes.colorWarnings[0]).toMatchObject({ row: 14, student: 'Jade' });
    expect(oralRes.colorWarnings[0]!.columnName).toContain('口语打卡');
    expect(oralRes.unknownValues).toEqual([]);
    for (const row of oralRes.rows) {
      if (row.rawName !== 'Jade') expect(row.correction!.requestedDelta, row.rawName).toBe(0);
    }
    expect(oralRes.classTotals.requestedDelta).toBe(-2);
    expect(oralRes.classTotals.appliedDelta).toBe(-2);

    const oralApplied = applyImport(s1, oralRes.plan!);
    const oralData = expectOkData<ImportApplyData>(oralApplied.result);
    expect(oralData).toMatchObject({ outcome: 'corrected', supersededBatchId: baseBatchId, requestedDelta: -2, appliedDelta: -2 });
    const sOral = oralApplied.snapshot;
    expect(studentByName(sOral.students, 'Jade').growth).toBe(1);
    expect(studentByName(sOral.students, 'Ben').growth).toBe(0);
    const oralBatch = sOral.batches.find((b) => b.id === oralData.batchId)!;
    expect(oralBatch).toMatchObject({ kind: 'correction', correctionOf: baseBatchId, status: 'active' });
    expect(sOral.batches.find((b) => b.id === baseBatchId)!.status).toBe('superseded');

    // 5) 连续更正链：在“base → 口语更正”之后导入 Reading 表（与 active 口语更正表内容不同 → correction）。
    //    oldTotals 必须沿 correctionOf 链累计（base + 口语更正）：
    //      Ben：base 生效值 0（practice 3, missing −2, oral −1）；Reading 表全量 +2 → 差值 +2；
    //      Jade：base +3 + 口语更正 −2 = 当前生效 +1；Reading 表全量 +3 → 差值 +2
    //            （若只看紧邻的口语更正批次 ruleTotals=−2，会误算成 +5）。
    //    全班差值 = +4；应用后 Jade 回到 +3、Ben 为 +2。
    const chainRes = buildImportPlan(readParsed, sOral, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(chainRes.outcome).toBe('correction');
    expect(chainRes.blocking).toEqual([]);
    const chainBen = chainRes.rows.find((r) => r.rawName === 'Ben')!;
    expect(chainBen.correction!.requestedDelta).toBe(2);
    expect(chainBen.correction!.previousRuleTotals).toEqual(
      expect.arrayContaining([
        { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 3 },
        { ruleId: RULE_IDS.homeworkMissing, ruleName: '未完成作业', points: -2 },
        { ruleId: RULE_IDS.oralMiss, ruleName: '打卡未达标', points: -1 },
      ]),
    );
    const chainJade = chainRes.rows.find((r) => r.rawName === 'Jade')!;
    expect(chainJade.correction!.requestedDelta).toBe(2);
    expect(chainJade.correction!.previousRuleTotals).toEqual(
      expect.arrayContaining([
        { ruleId: RULE_IDS.practiceFull, ruleName: '练习满分', points: 1 },
        { ruleId: RULE_IDS.reciteDone, ruleName: '按时完成背诵', points: 1 },
        { ruleId: RULE_IDS.oralMiss, ruleName: '打卡未达标', points: -1 },
      ]),
    );
    expect(summaryOf(chainJade.correction!.deltaEffects)).toEqual({ ORAL_PASS: 1, ORAL_MISS: 1 });
    expect(chainRes.rows.filter((r) => r.rawName !== 'Ben' && r.rawName !== 'Jade').every((r) => r.correction!.requestedDelta === 0)).toBe(true);
    expect(chainRes.classTotals.requestedDelta).toBe(4);
    expect(chainRes.classTotals.appliedDelta).toBe(4);
    const chainApplied = applyImport(sOral, chainRes.plan!);
    const chainData = expectOkData<ImportApplyData>(chainApplied.result);
    expect(chainData).toMatchObject({ outcome: 'corrected', supersededBatchId: oralData.batchId, requestedDelta: 4, appliedDelta: 4 });
    expect(studentByName(chainApplied.snapshot.students, 'Ben').growth).toBe(2);
    expect(studentByName(chainApplied.snapshot.students, 'Jade').growth).toBe(3);
    expect(chainApplied.snapshot.batches).toHaveLength(3);
    expect(chainApplied.snapshot.batches.find((b) => b.id === oralData.batchId)!.status).toBe('superseded');
    const chainBatch = chainApplied.snapshot.batches.find((b) => b.id === chainData.batchId)!;
    expect(chainBatch).toMatchObject({ kind: 'correction', correctionOf: oralData.batchId, status: 'active' });
    void ctx;
    void students;
  });
});

describe('名单匹配：名单外新增 / 匹配 / 忽略，名单缺失不变', () => {
  async function baseSetup() {
    const parsed = await parseSheet(await wbOf('ruixue-l16-single.xlsx'), '16');
    const visible = parsed.visibleRows.map((r) => ({ englishName: r.student, petId: 'panda' as const }));
    const roster = visible.filter((s) => s.englishName !== 'Nora');
    roster.push({ englishName: 'Zed', petId: 'panda' });
    const setup = snapshotWithClass('睿学缺一人', roster);
    return { parsed, ...setup };
  }

  it('默认忽略名单外名字：不阻断、不计入、source.unmatchedIgnored 记录；名单内未出现列出', async () => {
    const { parsed, snapshot, classId, students } = await baseSetup();
    const res = buildImportPlan(parsed, snapshot, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(res.outcome).toBe('import');
    expect(res.blocking).toEqual([]);
    expect(res.unmatched).toHaveLength(1);
    expect(res.unmatched[0]).toMatchObject({ key: 'nora', name: 'Nora', count: 1, rows: [18], defaultDecision: { action: 'ignore' } });
    expect(res.unmatchedIgnored).toEqual(['Nora']);
    expect(res.ignoredUnmatchedRowNumbers).toEqual([18]);
    expect(res.rows.map((r) => r.rawName)).not.toContain('Nora');
    expect(res.rows).toHaveLength(10);
    expect(res.classTotals.requestedDelta).toBe(18); // 19 − Nora(+1)
    expect(res.missingRoster).toEqual([{ studentId: studentByName(students, 'Zed').id, englishName: 'Zed', chineseName: null }]);
    expect(res.plan!.rows).toHaveLength(10);
    expect(res.plan!.source.unmatchedIgnored).toEqual(['Nora']);
    expect(res.plan!.source.totalRows).toBe(13);
    const { snapshot: after, result } = applyImport(snapshot, res.plan!);
    expect(expectOkData<ImportApplyData>(result)).toMatchObject({ outcome: 'imported', studentCount: 10, requestedDelta: 18 });
    expect(studentByName(after.students, 'Zed').growth).toBe(0);
    expect(after.students.filter((s) => s.active)).toHaveLength(11);
  });

  it('选择新增为本班学生：newStudents 带 petId；一次 import.apply 原子创建并计分；缺宠物阻断', async () => {
    const { parsed, snapshot, classId, students } = await baseSetup();
    const missingPet = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      decisions: { nora: { action: 'add', petId: '  ' } },
    });
    expect(missingPet.blocking.some((b) => b.code === 'ADD_MISSING_PET' && b.row === 18)).toBe(true);
    expect(missingPet.plan).toBeNull();
    expect(missingPet.newStudents).toEqual([]);

    const decisions: Record<string, UnmatchedDecision> = { nora: { action: 'add', petId: 'rabbit' } };
    const res = buildImportPlan(parsed, snapshot, { classId, lessonNo: 16, lessonDate: null, includeHidden: false, decisions, parsedAt: T0 });
    expect(res.blocking).toEqual([]);
    expect(res.unmatchedIgnored).toEqual([]);
    expect(res.rows).toHaveLength(11);
    expect(res.newStudents).toEqual([{ key: 'nora', englishName: 'Nora', petId: 'rabbit', chineseName: '宁远' }]);
    const noraRow = res.rows.find((r) => r.rawName === 'Nora')!;
    expect(noraRow.isNew).toBe(true);
    expect(noraRow.targetLabel).toContain('新增');
    expect(noraRow.planRow?.newStudentKey).toBe('nora');
    expect(noraRow.full.requestedDelta).toBe(1);
    expect(noraRow.growthBefore).toBe(0);
    expect(res.classTotals.requestedDelta).toBe(19);
    expect(res.plan!.newStudents).toHaveLength(1);
    expect(res.plan!.source.unmatchedIgnored).toEqual([]);

    const { snapshot: after, result } = applyImport(snapshot, res.plan!);
    const data = expectOkData<ImportApplyData>(result);
    expect(data.outcome).toBe('imported');
    expect(data.newStudentIds).toHaveLength(1);
    expect(after.students.filter((s) => s.active)).toHaveLength(12); // 10 匹配 + Zed + 新 Nora
    const created = after.students.find((s) => s.id === data.newStudentIds![0])!;
    expect(created).toMatchObject({ englishName: 'Nora', petId: 'rabbit', classId, active: true, growth: 1 });
    // 再次导入同内容：Nora 已匹配，不需要新增 → unchanged
    const second = buildImportPlan(parsed, after, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(second.outcome).toBe('unchanged');
    expect(second.unmatched).toEqual([]);
    expect(second.newStudents).toEqual([]);
    expect(students.filter((s) => s.active)).toHaveLength(11);
  });

  it('选择匹配到已有学生：用该生 studentId；目标重复时阻断；未知目标阻断', async () => {
    const { parsed, snapshot, classId, students } = await baseSetup();
    const zed = studentByName(students, 'Zed');
    const res = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      decisions: { nora: { action: 'match', studentId: zed.id } },
    });
    expect(res.blocking).toEqual([]);
    expect(res.rows).toHaveLength(11);
    const noraRow = res.rows.find((r) => r.rawName === 'Nora')!;
    expect(noraRow.studentId).toBe(zed.id);
    expect(noraRow.isNew).toBe(false);
    expect(noraRow.planRow?.studentId).toBe(zed.id);
    expect(res.plan!.newStudents).toBeUndefined();
    const { snapshot: after, result } = applyImport(snapshot, res.plan!);
    expect(expectOkData<ImportApplyData>(result)).toMatchObject({ outcome: 'imported', studentCount: 11, requestedDelta: 19 });
    expect(studentByName(after.students, 'Zed').growth).toBe(1);

    // 匹配到已出现在表中的学生（Ava）→ 目标重复阻断
    const ava = studentByName(students, 'Ava');
    const dup = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      decisions: { nora: { action: 'match', studentId: ava.id } },
    });
    expect(dup.blocking.some((b) => b.code === 'DUPLICATE_STUDENT')).toBe(true);
    expect(dup.plan).toBeNull();

    // 匹配到不存在的学生 → 阻断
    const missing = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      decisions: { nora: { action: 'match', studentId: 'stu_missing' } },
    });
    expect(missing.blocking.some((b) => b.code === 'MATCH_TARGET_NOT_FOUND')).toBe(true);
    expect(missing.plan).toBeNull();
  });
});

describe('列策略覆盖 / 模板记忆 / 阻断项', () => {
  async function baseSetup() {
    const parsed = await parseSheet(await wbOf('ruixue-l16-single.xlsx'), '16');
    const roster = parsed.visibleRows.map((r) => ({ englishName: r.student, petId: 'panda' as const }));
    return { parsed, ...snapshotWithClass('睿学模板班', roster) };
  }

  it('模板叠加：共享模板 → 本班模板；本次手工覆盖优先；可随 import.apply 保存模板', async () => {
    const { parsed, snapshot: s0, classId } = await baseSetup();
    const ctx = makeCtx();
    let snapshot = run(s0, {
      type: 'template.save',
      template: {
        name: '共享模板',
        classId: null,
        columns: [{ normalized: normalizeHeader('Reading\n阅读练习册'), name: 'Reading\n阅读练习册', policy: 'ignore' }],
      },
    }, ctx);
    snapshot = run(snapshot, {
      type: 'template.save',
      template: {
        name: '本班模板',
        classId,
        columns: [{ normalized: normalizeHeader('Grammar\n语法练习册'), name: 'Grammar\n语法练习册', policy: 'ignore' }],
      },
    }, ctx);
    const classTpl = snapshot.templates.find((t) => t.name === '本班模板')!;

    // 应用两个模板：Reading 忽略 → Ben/Anne 的未完成作业 −1 消失
    const res = buildImportPlan(parsed, snapshot, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(res.blocking).toEqual([]);
    expect(res.columnPolicies[normalizeHeader('Reading\n阅读练习册')]).toBe('ignore');
    expect(res.columnPolicies[normalizeHeader('Grammar\n语法练习册')]).toBe('ignore');
    expect(res.appliedTemplates.map((t) => `${t.scope}:${t.name}`)).toEqual(['shared:共享模板', 'class:本班模板']);
    expect(res.templateOverridesApplied).toBe(2);
    // Reading 列被忽略：Ben 0→+1、Cara +1→+2（不再扣未完成），Drew +1→0、Milo +4→+3（不再加满分 +1）
    // 全班合计仍为 19（忽略练习列会同时移除该列满分加分与未完成扣分）
    expect(res.rows.find((r) => r.rawName === 'Ben')!.full.requestedDelta).toBe(1);
    expect(res.rows.find((r) => r.rawName === 'Cara')!.full.requestedDelta).toBe(2);
    expect(res.rows.find((r) => r.rawName === 'Drew')!.full.requestedDelta).toBe(0);
    expect(res.rows.find((r) => r.rawName === 'Milo')!.full.requestedDelta).toBe(3);
    expect(res.classTotals.requestedDelta).toBe(19);
    expect(res.plan!.source.templateId).toBe(classTpl.id);

    // 本次手工覆盖 Reading 回 practice → 覆盖模板
    const manual = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      columnPolicies: { [normalizeHeader('Reading\n阅读练习册')]: 'practice' },
    });
    expect(manual.columnPolicies[normalizeHeader('Reading\n阅读练习册')]).toBe('practice');
    expect(manual.columnPolicies[normalizeHeader('Grammar\n语法练习册')]).toBe('ignore');
    expect(manual.manualOverrides).toEqual({ [normalizeHeader('Reading\n阅读练习册')]: 'practice' });
    expect(manual.rows.find((r) => r.rawName === 'Ben')!.full.requestedDelta).toBe(0);
    expect(manual.classTotals.requestedDelta).toBe(19);

    // 随 import.apply 保存列策略记忆（Reading 改为忽略，其余沿用模板/自动结果）
    const effective = buildTemplateColumns(parsed, { ...manual.columnPolicies, [normalizeHeader('Reading\n阅读练习册')]: 'ignore' });
    const save = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      columnPolicies: { [normalizeHeader('Reading\n阅读练习册')]: 'ignore' },
      saveTemplate: { name: '本班列策略 2026', classId, columns: effective },
    });
    expect(save.templateToSave?.name).toBe('本班列策略 2026');
    const applied = applyImport(snapshot, save.plan!);
    const data = expectOkData<ImportApplyData>(applied.result);
    expect(data.outcome).toBe('imported');
    expect(data.templateId).toBeDefined();
    const savedTpl = applied.snapshot.templates.find((t) => t.id === data.templateId)!;
    expect(savedTpl).toMatchObject({ name: '本班列策略 2026', classId });
    expect(savedTpl.columns.length).toBe(parsed.columns.length);
    expect(savedTpl.columns.find((c) => c.normalized === normalizeHeader('Reading\n阅读练习册'))).toMatchObject({ policy: 'ignore' });
    const newBatch = applied.snapshot.batches.find((b) => b.id === data.batchId)!;
    expect(newBatch.source?.templateId).toBe(data.templateId);
  });

  it('课次非法 / 未知值 / 自动规则停用 → 阻断且 plan=null', async () => {
    const { parsed, snapshot, classId } = await baseSetup();
    const noLesson = buildImportPlan(parsed, snapshot, { classId, lessonNo: null, lessonDate: null, includeHidden: false });
    expect(noLesson.blocking).toEqual([expect.objectContaining({ code: 'LESSON_NO_REQUIRED' })]);
    expect(noLesson.plan).toBeNull();
    expect(noLesson.rows).toHaveLength(11); // 仍给出预览
    const badLesson = buildImportPlan(parsed, snapshot, { classId, lessonNo: 1000, lessonDate: null, includeHidden: false });
    expect(badLesson.blocking.some((b) => b.code === 'LESSON_NO_REQUIRED')).toBe(true);

    // 未知值：把 Reading 列当作默写（dictation）→ 未完成 是合法 fail；改用 frequency? 用课堂表现列改 practice 且值 90 合法。
    // 把口语列覆盖成 attendance → 值 3 在出勤列是未知值
    const unknown = buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: 16,
      lessonDate: null,
      includeHidden: false,
      columnPolicies: { [normalizeHeader('每日口语打卡（4天达标，7天全勤）')]: 'attendance' },
    });
    expect(unknown.unknownValues.length).toBeGreaterThan(0);
    expect(unknown.blocking.every((b) => b.code === 'UNKNOWN_VALUE')).toBe(true);
    expect(unknown.plan).toBeNull();
    expect(unknown.unknownValues[0]).toMatchObject({ student: 'Ava', columnName: '每日口语打卡（4天达标，7天全勤）', rawText: '3', policy: 'attendance' });

    // 自动规则停用：archived=true → 触发它的行产生阻断
    const modified: Snapshot = structuredClone(snapshot);
    const oralMissRule = modified.rules.find((r) => r.id === RULE_IDS.oralMiss)!;
    oralMissRule.archived = true;
    const disabled = buildImportPlan(parsed, modified, { classId, lessonNo: 16, lessonDate: null, includeHidden: false });
    expect(disabled.blocking.some((b) => b.code === 'RULE_DISABLED')).toBe(true);
    expect(disabled.plan).toBeNull();
  });

  it('图片标签映射为 core 等价文本（数据行 DISPIMG 通用能力）', () => {
    expect(imageScoringValue('practice', 'done')).toBe('已完成');
    expect(imageScoringValue('practice', 'not_done')).toBe('未完成');
    expect(imageScoringValue('practice', 'absent')).toBe('');
    expect(imageScoringValue('attendance', 'done')).toBe('✅');
    expect(imageScoringValue('attendance', 'not_done')).toBe('缺勤');
    expect(imageScoringValue('attendance', 'absent')).toBe('请假');
    expect(imageScoringValue('oral_days', 'na')).toBe('');
    expect(imageScoringValue('oral_days', 'ignore')).toBe('');
  });
});
