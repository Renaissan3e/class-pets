/**
 * 大屏「导出图片」纯布局 / 文件名规则单测（不依赖 DOM；Canvas 绘制由无头浏览器验收）：
 *  - 画布固定宽 1600px，高度随人数自适应；大班多列（最多 6 列），全部学生都能排入；
 *  - 底部不绘制页脚说明文字，仅保留固定底部留白（EXPORT_BOTTOM_PADDING = 40px）；
 *  - 文件名：班级宠物-<班级名>-<YYYY-MM-DD>.png，非法字符清洗、空名回退「班级」。
 */
import { describe, expect, it } from 'vitest';
import {
  EXPORT_BOTTOM_PADDING,
  EXPORT_IMAGE_WIDTH,
  boardExportDateStamp,
  boardExportFileName,
  exportColumns,
  planBoardExport,
  sanitizeFileNamePart,
} from '../src/features/board/exportImage';

describe('大屏导出图片：布局规则', () => {
  it('列数按人数分档：小数/非法值安全回退，大班最多 6 列', () => {
    expect(exportColumns(1)).toBe(1);
    expect(exportColumns(4)).toBe(4);
    expect(exportColumns(5)).toBe(3);
    expect(exportColumns(6)).toBe(3);
    expect(exportColumns(11)).toBe(4);
    expect(exportColumns(12)).toBe(4);
    expect(exportColumns(13)).toBe(5);
    expect(exportColumns(20)).toBe(5);
    expect(exportColumns(24)).toBe(6);
    expect(exportColumns(40)).toBe(6);
    expect(exportColumns(60)).toBe(6);
    expect(exportColumns(0)).toBe(1);
    expect(exportColumns(-5)).toBe(1);
    expect(exportColumns(Number.NaN)).toBe(1);
  });

  it('11 人演示班：1600 宽 × 1240 高（已移除页脚预留）、4 列 × 3 行，卡片不变形', () => {
    const plan = planBoardExport(11);
    expect(plan.width).toBe(EXPORT_IMAGE_WIDTH);
    expect(plan.cols).toBe(4);
    expect(plan.rows).toBe(3);
    expect(plan.cardWidth).toBe(351);
    expect(plan.cardHeight).toBe(336);
    // 高度 = 页头/网格起点 148 + 3 行卡片 + 2 行间距 + 底部留白 40（不再有 FOOTER_SPACE=66）
    expect(plan.height).toBe(148 + 3 * 336 + 2 * 22 + EXPORT_BOTTOM_PADDING);
    expect(plan.height).toBe(1240);
    expect(plan.height).toBeLessThan(148 + 3 * 336 + 2 * 22 + 66);
    // 4 列卡片 + 列间距不超出左右 64px 内边距
    expect(plan.cols * plan.cardWidth + (plan.cols - 1) * plan.columnGap).toBeLessThanOrEqual(1600 - 128);
  });

  it('24 / 40 人大班：全部学生都能排入多行，画布高度随行数增长，宽度恒为 1600', () => {
    const p24 = planBoardExport(24);
    expect(p24).toMatchObject({ width: 1600, cols: 6, rows: 4, cardHeight: 288 });
    expect(p24.cols * p24.rows).toBeGreaterThanOrEqual(24);
    expect(p24.cardWidth).toBeGreaterThan(200);
    expect(p24.height).toBe(148 + 4 * 288 + 3 * 18 + EXPORT_BOTTOM_PADDING);
    expect(p24.height).toBe(1394);

    const p40 = planBoardExport(40);
    expect(p40).toMatchObject({ width: 1600, cols: 6, rows: 7 });
    expect(p40.cols * p40.rows).toBeGreaterThanOrEqual(40);
    expect(p40.height).toBe(148 + 7 * 288 + 6 * 18 + EXPORT_BOTTOM_PADDING);
    expect(p40.height).toBeGreaterThan(p24.height);

    const p50 = planBoardExport(50);
    expect(p50.rows).toBe(9);
    expect(p50.cols * p50.rows).toBeGreaterThanOrEqual(50);
    expect(p50.height).toBe(148 + 9 * 288 + 8 * 18 + EXPORT_BOTTOM_PADDING);
    expect(p50.height).toBeLessThan(6000);
  });
});

describe('大屏导出图片：文件名规则', () => {
  const date = new Date(2027, 0, 1, 9, 30, 0);

  it('日期戳使用本地日期 YYYY-MM-DD', () => {
    expect(boardExportDateStamp(date)).toBe('2027-01-01');
    expect(boardExportDateStamp(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  });

  it('文件名为 班级宠物-<班级名>-<日期>.png', () => {
    expect(boardExportFileName('演示班级', date)).toBe('班级宠物-演示班级-2027-01-01.png');
    expect(boardExportFileName('三年级 2 班', date)).toBe('班级宠物-三年级 2 班-2027-01-01.png');
  });

  it('非法文件名字符替换为 -，空名回退「班级」，超长截断到 48 字', () => {
    expect(sanitizeFileNamePart('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
    expect(sanitizeFileNamePart('   ')).toBe('班级');
    expect(sanitizeFileNamePart('...  ')).toBe('班级');
    const long = '班'.repeat(80);
    expect(Array.from(sanitizeFileNamePart(long))).toHaveLength(48);
    expect(boardExportFileName('a/b', date)).toBe('班级宠物-a-b-2027-01-01.png');
  });
});
