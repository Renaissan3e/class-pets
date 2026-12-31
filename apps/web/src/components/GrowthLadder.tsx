/**
 * 8 段成长阶梯（唯一成长可视化原语，见 docs/ui-redesign-plan.md D.8）：
 *  - 8 段刻度：已走过等级 is-done、当前等级 is-current（按当前等级内进度 --fill 填充）、未来等级空白；
 *  - tone="max" 或 level 达到 maxLevel 时用满级金色；
 *  - 装饰性图形（aria-hidden），语义由并排的「Lv.N」与「成长值 / 再 +N 升级」文字承载。
 *  - progress = (growth - thresholds[level-1]) / (thresholds[level] - thresholds[level-1])（满级为 1），由展示层计算。
 */
import type { CSSProperties } from 'react';

export interface GrowthLadderProps {
  /** 1..maxLevel */
  level: number;
  /** 默认 8 */
  maxLevel?: number;
  /** 0..1：当前等级内进度 */
  progress?: number;
  size?: 'sm' | 'md' | 'lg';
  /** max：满级金色 */
  tone?: 'default' | 'max';
  className?: string;
}

export function GrowthLadder({
  level,
  maxLevel = 8,
  progress = 0,
  size = 'md',
  tone = 'default',
  className = '',
}: GrowthLadderProps) {
  const total = Math.max(1, Math.trunc(maxLevel));
  const safeLevel = Math.min(Math.max(Math.trunc(level), 1), total);
  const fill = Math.min(Math.max(progress, 0), 1);
  const isMax = tone === 'max' || safeLevel >= total;
  const classes = ['cp-ladder', `cp-ladder--${size}`, isMax ? 'cp-ladder--max tone-max' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} aria-hidden="true">
      {Array.from({ length: total }, (_, index) => {
        const step = index + 1;
        const stateClass = step < safeLevel ? 'is-done' : step === safeLevel ? 'is-current' : undefined;
        const style =
          step === safeLevel ? ({ '--fill': fill } as CSSProperties) : undefined;
        return <i key={step} className={stateClass} style={style} />;
      })}
    </span>
  );
}
