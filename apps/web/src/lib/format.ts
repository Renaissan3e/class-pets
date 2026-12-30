/**
 * 展示格式化工具（纯函数，业务页面共用）。
 */
import type { DisplayNameMode, ISODateTime, Student } from '@class-pets/core';

type NameLike = Pick<Student, 'englishName' | 'chineseName'>;

/** 按显示名模式取学生姓名：默认英文名；可切换中文名或「中文名（英文名）」；缺中文名时回退英文名 */
export function displayName(student: NameLike, mode: DisplayNameMode = 'english'): string {
  const english = student.englishName;
  const chinese = student.chineseName?.trim() ?? '';
  if (mode === 'chinese') return chinese !== '' ? chinese : english;
  if (mode === 'both') return chinese !== '' ? `${chinese}（${english}）` : english;
  return english;
}

/** 带符号数字：+3 / −2 / 0（用真正的减号 U+2212 展示负号） */
export function signedText(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

/** ISO 时间戳 → 本地时间 HH:mm:ss；无值返回「—」 */
export function formatClock(iso: ISODateTime | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** ISO 时间戳 → 本地日期时间 YYYY-MM-DD HH:mm */
export function formatDateTime(iso: ISODateTime | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
