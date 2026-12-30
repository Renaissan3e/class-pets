import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEVEL_THRESHOLDS,
  isValidThresholds,
  levelOf,
  levelProgress,
  normalizeGrowth,
  petStageIndex,
} from '../src/index';

describe('等级边界（默认阈值 [0,3,8,14,21,29,37,46]）', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 2],
    [7, 2],
    [8, 3],
    [13, 3],
    [14, 4],
    [20, 4],
    [21, 5],
    [28, 5],
    [29, 6],
    [36, 6],
    [37, 7],
    [45, 7],
    [46, 8],
    [47, 8],
    [100, 8],
  ])('growth %i → Lv.%i', (growth, expected) => {
    expect(levelOf(growth, [...DEFAULT_LEVEL_THRESHOLDS])).toBe(expected);
  });

  it('默认阈值常量符合清单', () => {
    expect([...DEFAULT_LEVEL_THRESHOLDS]).toEqual([0, 3, 8, 14, 21, 29, 37, 46]);
  });

  it('growth 下限 0：负数与非整数按 0/向下取整处理', () => {
    expect(normalizeGrowth(-5)).toBe(0);
    expect(normalizeGrowth(3.9)).toBe(3);
    expect(normalizeGrowth(Number.NaN)).toBe(0);
    expect(normalizeGrowth(Number.POSITIVE_INFINITY)).toBe(0);
    expect(levelOf(-10)).toBe(1);
    expect(levelProgress(-10).current).toBe(0);
    expect(levelProgress(-10).percent).toBe(0);
    expect(levelOf(2.9)).toBe(1);
  });

  it('扣分可降级：同一函数按新成长值重新查表', () => {
    expect(levelOf(14)).toBe(4);
    expect(levelOf(14 - 6)).toBe(3); // 8 → Lv.3（从 Lv.4 降级）
    expect(levelOf(8)).toBe(3);
    expect(levelOf(8 - 1)).toBe(2); // 7 → Lv.2
    expect(levelOf(62)).toBe(8);
    expect(levelOf(62 - 20)).toBe(7); // 42 → Lv.7
    expect(levelOf(42 - 14)).toBe(5); // 28 → Lv.5
  });

  it('自定义阈值与非法阈值回退', () => {
    const custom = [0, 5, 10, 15, 20, 25, 30, 35];
    expect(levelOf(4, custom)).toBe(1);
    expect(levelOf(5, custom)).toBe(2);
    expect(levelOf(35, custom)).toBe(8);
    expect(isValidThresholds(custom)).toBe(true);
    // 非法阈值回退到默认曲线
    expect(levelOf(3, [0, 1])).toBe(2);
    expect(levelOf(46, [0, 1, 2, 3, 4, 5, 6, 7])).toBe(8);
  });

  it('isValidThresholds 校验：长度 8、首项 0、严格递增整数', () => {
    expect(isValidThresholds([0, 3, 8, 14, 21, 29, 37, 46])).toBe(true);
    expect(isValidThresholds([1, 3, 8, 14, 21, 29, 37, 46])).toBe(false);
    expect(isValidThresholds([0, 3, 8, 14, 21, 29, 37])).toBe(false);
    expect(isValidThresholds([0, 3, 3, 14, 21, 29, 37, 46])).toBe(false);
    expect(isValidThresholds([0, 3, 8, 14, 21, 29, 37, 45.5])).toBe(false);
    expect(isValidThresholds([0, 3, 8, 14, 21, 29, 37, -1])).toBe(false);
  });

  it('等级与宠物 8 阶段索引一一对应（petIndex = level - 1）', () => {
    expect([0, 3, 8, 14, 21, 29, 37, 46].map((g) => levelProgress(g).petIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(petStageIndex(1)).toBe(0);
    expect(petStageIndex(8)).toBe(7);
    expect(petStageIndex(0)).toBe(0);
    expect(petStageIndex(99)).toBe(7);
  });
});

describe('levelProgress 本级进度', () => {
  it('Lv.1 区间 [0, 3)', () => {
    expect(levelProgress(0)).toEqual({
      level: 1,
      petIndex: 0,
      current: 0,
      required: 3,
      remaining: 3,
      percent: 0,
      isMax: false,
    });
    const p = levelProgress(2);
    expect(p.level).toBe(1);
    expect(p.current).toBe(2);
    expect(p.required).toBe(3);
    expect(p.remaining).toBe(1);
    expect(p.percent).toBe(67);
  });

  it('升级瞬间进度归零', () => {
    const p = levelProgress(3);
    expect(p).toMatchObject({ level: 2, petIndex: 1, current: 0, required: 5, remaining: 5, percent: 0, isMax: false });
  });

  it('Lv.7 区间 [37, 46)', () => {
    expect(levelProgress(37)).toMatchObject({ level: 7, current: 0, required: 9, remaining: 9, percent: 0 });
    expect(levelProgress(45)).toMatchObject({ level: 7, current: 8, required: 9, remaining: 1, percent: 89, isMax: false });
  });

  it('满级：growth=46 及更高仍为 Lv.8，继续累计但 percent=100', () => {
    expect(levelProgress(46)).toEqual({
      level: 8,
      petIndex: 7,
      current: 9,
      required: 9,
      remaining: 0,
      percent: 100,
      isMax: true,
    });
    const over = levelProgress(60);
    expect(over.level).toBe(8);
    expect(over.isMax).toBe(true);
    expect(over.percent).toBe(100);
    expect(over.remaining).toBe(0);
    expect(over.current).toBe(23); // 60 − 37，满级后继续累计
    expect(levelOf(60)).toBe(8);
  });

  it('自定义阈值下进度区间随之变化', () => {
    const custom = [0, 5, 10, 15, 20, 25, 30, 35];
    expect(levelProgress(7, custom)).toMatchObject({ level: 2, current: 2, required: 5, remaining: 3, percent: 40 });
    expect(levelProgress(40, custom)).toMatchObject({ level: 8, isMax: true, percent: 100 });
  });
});
