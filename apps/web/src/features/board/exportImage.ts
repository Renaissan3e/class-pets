/**
 * 大屏「导出图片」：在本地用 Canvas 绘制当前班级的宠物卡片 PNG（不依赖外网 / 额外依赖）。
 *
 *  - 纯前端、同源素材：宠物图用原卡片同一套 `pets/<petId>/level-N.webp`（按当前成长值取当前等级），
 *    加载失败用 `pets/egg.webp` 鸡蛋兜底；不使用跨域图片，导出不会触发 Canvas 污染；
 *  - 画布固定宽 1600px，高度随学生数自适应；大班自动多列（最多 6 列）排布，全部在读学生都会出现；
 *  - 内容只读取传入的快照数据（班级名 / 学期名 / 学生当前成长值与等级 / 显示名模式），不写任何数据；
 *  - 纯布局与文件名校验函数（exportColumns / planBoardExport / boardExportFileName）不依赖 DOM，可在 Node 单测。
 */
import {
  levelProgress,
  type DisplayNameMode,
  type PetDefinition,
  type Student,
} from '@class-pets/core';
import { displayName } from '../../lib/format';
import { assetUrl, petImageUrl } from './pets';

export const EXPORT_IMAGE_WIDTH = 1600;

const OUTER_PAD = 64;
const GRID_TOP = 148;
const FOOTER_SPACE = 66;

const FONT_STACK =
  "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Hiragino Sans GB', 'Segoe UI', system-ui, sans-serif";

const COLOR = {
  text: '#2B2540',
  textSecondary: '#57516A',
  textMuted: '#8A8399',
  primary: '#5B3FD6',
  primarySoft: '#F0EBFF',
  primaryBorder: '#D5C8FF',
  border: '#E7DFD6',
  gold: '#D9A21B',
  goldSoft: '#FFF6E0',
  goldBorder: '#EBCB80',
  goldInk: '#7A5200',
  ladderTrack: '#EFEAF8',
  defaultPet: '#EDE7FF',
  creatureFallback: '#FFF7EC',
  surface: '#FFFFFF',
} as const;

/* ------------------------------------------------------------------ */
/* 纯函数：布局 / 文件名（供单测与导出共用）                              */
/* ------------------------------------------------------------------ */

export interface BoardExportPlan {
  width: number;
  height: number;
  count: number;
  cols: number;
  rows: number;
  cardWidth: number;
  cardHeight: number;
  columnGap: number;
  rowGap: number;
  gridTop: number;
  padding: number;
}

/** 导出图片的多列排布：1–4 人单行/少列，5–12 人 4 列，13–20 人 5 列，21+ 人 6 列 */
export function exportColumns(count: number): number {
  const n = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
  if (n <= 4) return n;
  if (n <= 6) return 3;
  if (n <= 12) return 4;
  if (n <= 20) return 5;
  return 6;
}

function exportCardHeight(cols: number): number {
  if (cols <= 2) return 380;
  if (cols === 3) return 356;
  if (cols === 4) return 336;
  if (cols === 5) return 304;
  return 288;
}

export function planBoardExport(count: number): BoardExportPlan {
  const safeCount = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
  const cols = exportColumns(safeCount);
  const rows = Math.ceil(safeCount / cols);
  const columnGap = cols >= 5 ? 16 : 22;
  const rowGap = cols >= 5 ? 18 : 22;
  const cardWidth = Math.floor((EXPORT_IMAGE_WIDTH - OUTER_PAD * 2 - columnGap * (cols - 1)) / cols);
  const cardHeight = exportCardHeight(cols);
  const height = GRID_TOP + rows * cardHeight + (rows - 1) * rowGap + FOOTER_SPACE;
  return {
    width: EXPORT_IMAGE_WIDTH,
    height,
    count: safeCount,
    cols,
    rows,
    cardWidth,
    cardHeight,
    columnGap,
    rowGap,
    gridTop: GRID_TOP,
    padding: OUTER_PAD,
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function boardExportDateStamp(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function chineseDate(date: Date): string {
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]}`;
}

/** 文件名片段清洗：去掉 Windows/macOS 非法字符、折叠空白、限制长度，空值回退「班级」 */
export function sanitizeFileNamePart(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  const limited = Array.from(cleaned).slice(0, 48).join('');
  return limited === '' ? '班级' : limited;
}

/** 导出文件名：班级宠物-<班级名>-<YYYY-MM-DD>.png */
export function boardExportFileName(className: string, date: Date): string {
  return `班级宠物-${sanitizeFileNamePart(className)}-${boardExportDateStamp(date)}.png`;
}

/* ------------------------------------------------------------------ */
/* Canvas 绘制辅助                                                      */
/* ------------------------------------------------------------------ */

function hexToRgb(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace(/^#/, '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function rgba(hex: string, alpha: number, fallback: string = COLOR.defaultPet): string {
  const rgb = hexToRgb(hex) ?? hexToRgb(fallback) ?? [237, 231, 255];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: number,
): number {
  let size = startSize;
  setFont(ctx, size, weight);
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    setFont(ctx, size, weight);
  }
  return size;
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  let result = '';
  for (const ch of chars) {
    if (ctx.measureText(`${result}${ch}…`).width > maxWidth) break;
    result += ch;
  }
  return `${result}…`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of Array.from(text)) {
    const next = current + ch;
    if (current !== '' && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current !== '') lines.push(current);
  return lines.length > 0 ? lines : [text];
}

/** 卡片姓名：优先单行完整显示（必要时缩小字号），极长姓名换成两行，绝不裁切 */
function drawCardName(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  areaTop: number,
  areaHeight: number,
  maxWidth: number,
  startSize: number,
  minSize: number,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLOR.text;
  let size = startSize;
  setFont(ctx, size, 700);
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    setFont(ctx, size, 700);
  }
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, centerX, areaTop + areaHeight / 2);
    return;
  }
  // 极长姓名：在最小字号基础上继续缩小直至可换行为不超过两行
  let lines = wrapLines(ctx, text, maxWidth);
  while (lines.length > 2 && size > 10) {
    size -= 1;
    setFont(ctx, size, 700);
    lines = wrapLines(ctx, text, maxWidth);
  }
  let shown = lines;
  if (lines.length > 2) {
    let rest = lines.slice(1).join('');
    while (Array.from(rest).length > 1 && ctx.measureText(`${rest}…`).width > maxWidth) {
      rest = Array.from(rest).slice(0, -1).join('');
    }
    shown = [lines[0] as string, `${rest}…`];
  }
  const lineHeight = Math.min(size * 1.08, areaHeight / shown.length);
  const top = areaTop + (areaHeight - lineHeight * shown.length) / 2 + lineHeight / 2;
  shown.forEach((line, index) => {
    ctx.fillText(line, centerX, top + index * lineHeight);
  });
}

/* ------------------------------------------------------------------ */
/* 图片加载（同源 + 失败返回 null）                                       */
/* ------------------------------------------------------------------ */

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(url);
  if (cached !== undefined) return cached;
  const pending = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      resolve(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null);
    };
    image.onerror = () => resolve(null);
    image.src = url;
  }).then((image) => {
    // 失败的加载不长期缓存：下一次导出可重试（本次仍由 egg 兜底）
    if (image === null) imageCache.delete(url);
    return image;
  });
  imageCache.set(url, pending);
  return pending;
}

function drawPawGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
  ctx.fillStyle = COLOR.creatureFallback;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 7 * scale, 12 * scale, 10 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  const toes: [number, number, number, number][] = [
    [-12, -4, 5, 7],
    [-4, -11, 5, 7],
    [5, -11, 5, 7],
    [13, -4, 5, 7],
  ];
  for (const [dx, dy, rx, ry] of toes) {
    ctx.beginPath();
    ctx.ellipse(cx + dx * scale, cy + dy * scale, rx * scale, ry * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawVectorEgg(ctx: CanvasRenderingContext2D, cx: number, cy: number, maxW: number, maxH: number): void {
  const rx = Math.min(maxW * 0.32, maxH * 0.3);
  const ry = Math.min(maxH * 0.42, rx * 1.25);
  ctx.save();
  ctx.fillStyle = COLOR.creatureFallback;
  ctx.strokeStyle = 'rgba(217, 162, 27, 0.45)';
  ctx.lineWidth = Math.max(2, rx * 0.06);
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.12, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawPawGlyph(ctx, cx, cy + ry * 0.12, rx / 34);
  ctx.restore();
}

function drawFallbackBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  height: number,
  options: { fill: string; stroke: string; color: string; fontSize: number },
): number {
  setFont(ctx, options.fontSize, 700);
  const textWidth = ctx.measureText(text).width;
  const width = Math.ceil(textWidth + 16);
  roundRectPath(ctx, x, y, width, height, 7);
  ctx.fillStyle = options.fill;
  ctx.fill();
  ctx.strokeStyle = options.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = options.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 8, y + height / 2 + 0.5);
  return width;
}

/* ------------------------------------------------------------------ */
/* 对外接口                                                            */
/* ------------------------------------------------------------------ */

export interface BoardExportStudentEntry {
  student: Student;
  progress: ReturnType<typeof levelProgress>;
  pet: PetDefinition | null;
  imageUrl: string | null;
}

export interface BoardExportInput {
  className: string;
  termName: string;
  students: readonly Student[];
  thresholds: readonly number[];
  nameMode: DisplayNameMode;
  petMap: ReadonlyMap<string, PetDefinition>;
  date?: Date;
}

export interface BoardExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  studentCount: number;
}

export async function exportBoardImage(input: BoardExportInput): Promise<BoardExportResult> {
  const count = input.students.length;
  if (count === 0) throw new Error('当前班级暂无在读学生，无法导出图片');
  if (typeof document === 'undefined') throw new Error('当前环境不支持 Canvas 绘图');

  const date = input.date ?? new Date();
  const plan = planBoardExport(count);

  const entries: BoardExportStudentEntry[] = input.students.map((student) => {
    const progress = levelProgress(student.growth, input.thresholds);
    const pet = input.petMap.get(student.petId) ?? null;
    const stage =
      pet === null
        ? undefined
        : pet.stages.find((item) => item.level === progress.level) ?? pet.stages[progress.petIndex];
    const imageUrl =
      stage !== undefined && typeof stage.image === 'string' && stage.image !== '' ? petImageUrl(stage.image) : null;
    return { student, progress, pet, imageUrl };
  });

  const eggUrl = assetUrl('pets/egg.webp');
  const brandUrl = assetUrl('pwa/icon-192.png');
  const [eggImage, brandImage, ...petImages] = await Promise.all([
    loadImage(eggUrl),
    loadImage(brandUrl),
    ...entries.map((entry) => (entry.imageUrl === null ? Promise.resolve(null) : loadImage(entry.imageUrl))),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('当前浏览器不支持 Canvas 绘图');

  /* ---------- 背景 ---------- */
  const backdrop = ctx.createLinearGradient(0, 0, 0, plan.height);
  backdrop.addColorStop(0, '#FFFBF6');
  backdrop.addColorStop(0.55, '#F7F2FA');
  backdrop.addColorStop(1, '#F4EEF8');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, plan.width, plan.height);

  const glowRight = ctx.createRadialGradient(plan.width * 0.92, 0, 0, plan.width * 0.92, 0, 620);
  glowRight.addColorStop(0, 'rgba(255, 122, 182, 0.14)');
  glowRight.addColorStop(1, 'rgba(255, 122, 182, 0)');
  ctx.fillStyle = glowRight;
  ctx.fillRect(0, 0, plan.width, 700);

  const glowLeft = ctx.createRadialGradient(0, 0, 0, 0, 0, 640);
  glowLeft.addColorStop(0, 'rgba(124, 92, 252, 0.16)');
  glowLeft.addColorStop(1, 'rgba(124, 92, 252, 0)');
  ctx.fillStyle = glowLeft;
  ctx.fillRect(0, 0, plan.width, 700);

  /* ---------- 页头：品牌图标 + 标题 + 班级名 + 日期 ---------- */
  const brandSize = 64;
  if (brandImage !== null) {
    ctx.drawImage(brandImage, plan.padding, 46, brandSize, brandSize);
  } else {
    roundRectPath(ctx, plan.padding, 46, brandSize, brandSize, 18);
    ctx.fillStyle = COLOR.primary;
    ctx.fill();
    drawPawGlyph(ctx, plan.padding + brandSize / 2, 46 + brandSize / 2, 0.9);
  }

  const titleX = plan.padding + brandSize + 20;
  const rightEdge = plan.width - plan.padding;
  const rightMaxWidth = 390;
  const leftMaxWidth = rightEdge - rightMaxWidth - 28 - titleX;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 22, 700);
  ctx.fillStyle = COLOR.primary;
  ctx.fillText('班级宠物', titleX, 76);

  setFont(ctx, 42, 700);
  ctx.fillStyle = COLOR.text;
  fitFontSize(ctx, input.className, leftMaxWidth, 42, 24, 700);
  ctx.fillText(truncateToWidth(ctx, input.className, leftMaxWidth), titleX, 120);

  const dateText = chineseDate(date);
  ctx.textAlign = 'right';
  setFont(ctx, 22, 700);
  ctx.fillStyle = '#3A334C';
  ctx.fillText(dateText, rightEdge, 78);

  const subText = `${input.termName} · 共 ${count} 名学生`;
  setFont(ctx, 15, 500);
  ctx.fillStyle = COLOR.textMuted;
  fitFontSize(ctx, subText, rightMaxWidth, 15, 12, 500);
  ctx.fillText(truncateToWidth(ctx, subText, rightMaxWidth), rightEdge, 110);

  /* ---------- 卡片网格 ---------- */
  const gridContentWidth = plan.cols * plan.cardWidth + plan.columnGap * (plan.cols - 1);
  const gridLeft = plan.padding + (plan.width - plan.padding * 2 - gridContentWidth) / 2;

  entries.forEach((entry, index) => {
    const col = index % plan.cols;
    const row = Math.floor(index / plan.cols);
    const x = gridLeft + col * (plan.cardWidth + plan.columnGap);
    const y = plan.gridTop + row * (plan.cardHeight + plan.rowGap);
    const width = plan.cardWidth;
    const height = plan.cardHeight;
    const { student, progress, pet } = entry;
    const isMax = progress.isMax;
    const petColor = pet?.color !== undefined && pet.color.trim() !== '' ? pet.color : COLOR.defaultPet;
    const compact = plan.cols >= 5;
    const padX = compact ? 12 : 16;

    // 卡片底与描边（满级金色）
    if (isMax) {
      const gold = ctx.createLinearGradient(x, y, x, y + height);
      gold.addColorStop(0, '#FFFEFB');
      gold.addColorStop(1, '#FFF4DA');
      ctx.fillStyle = gold;
    } else {
      ctx.fillStyle = COLOR.surface;
    }
    ctx.save();
    roundRectPath(ctx, x, y, width, height, 20);
    ctx.fill();
    ctx.shadowColor = 'rgba(43, 37, 64, 0.08)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.strokeStyle = isMax ? COLOR.goldBorder : rgba(petColor, 0.5, COLOR.border);
    ctx.lineWidth = isMax ? 2.5 : 1.5;
    ctx.stroke();
    ctx.restore();

    // 宠物舞台：柔光 + 当前等级宠物图（失败用 egg 兜底）
    const stageX = x + padX;
    const stageY = y + 12;
    const stageW = width - padX * 2;
    const stageH = height - 130;
    const stageCx = stageX + stageW / 2;
    const stageCy = stageY + stageH / 2;

    const halo = ctx.createRadialGradient(stageCx, stageCy, 0, stageCx, stageCy, Math.min(stageW, stageH) * 0.55);
    halo.addColorStop(0, isMax ? 'rgba(245, 197, 66, 0.30)' : rgba(petColor, 0.42, COLOR.defaultPet));
    halo.addColorStop(1, rgba(petColor, 0, COLOR.defaultPet));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(stageCx, stageCy, Math.min(stageW, stageH) * 0.55, 0, Math.PI * 2);
    ctx.fill();

    const creature = petImages[index] ?? eggImage;
    if (creature !== null) {
      const maxW = stageW - 12;
      const maxH = stageH - 8;
      const scale = Math.min(maxW / creature.naturalWidth, maxH / creature.naturalHeight);
      const drawW = creature.naturalWidth * scale;
      const drawH = creature.naturalHeight * scale;
      ctx.drawImage(creature, stageCx - drawW / 2, stageCy - drawH / 2, drawW, drawH);
    } else {
      drawVectorEgg(ctx, stageCx, stageCy, stageW, stageH);
    }

    // 等级角标 + 满级标记
    let badgeX = x + padX + 2;
    const badgeY = y + 10;
    const badgeH = 26;
    badgeX += drawFallbackBadge(ctx, `Lv.${progress.level}`, badgeX, badgeY, badgeH, {
      fill: isMax ? COLOR.goldSoft : 'rgba(255, 255, 255, 0.94)',
      stroke: isMax ? COLOR.goldBorder : COLOR.primaryBorder,
      color: isMax ? COLOR.goldInk : COLOR.primary,
      fontSize: 15,
    });
    if (isMax) {
      drawFallbackBadge(ctx, '满级', badgeX + 5, badgeY, badgeH, {
        fill: COLOR.goldSoft,
        stroke: COLOR.goldBorder,
        color: COLOR.goldInk,
        fontSize: 13,
      });
    }

    // 姓名
    const name = displayName(student, input.nameMode);
    const nameTop = stageY + stageH + 4;
    const nameHeight = 34;
    drawCardName(
      ctx,
      name,
      x + width / 2,
      nameTop,
      nameHeight,
      width - padX * 2,
      compact ? (plan.cols === 5 ? 23 : 21) : plan.cols === 4 ? 27 : 30,
      compact ? 13 : 15,
    );

    // 8 段成长刻度
    const ladderTop = nameTop + nameHeight + 4;
    const ladderLeft = x + padX + 2;
    const ladderWidth = width - (padX + 2) * 2;
    const bars = Math.max(1, input.thresholds.length);
    const barGap = 3;
    const barWidth = (ladderWidth - barGap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i += 1) {
      const step = i + 1;
      const bx = ladderLeft + i * (barWidth + barGap);
      roundRectPath(ctx, bx, ladderTop, barWidth, 6, 3);
      ctx.fillStyle = COLOR.ladderTrack;
      ctx.fill();
      const doneColor = isMax ? COLOR.gold : COLOR.primary;
      if (step < progress.level) {
        roundRectPath(ctx, bx, ladderTop, barWidth, 6, 3);
        ctx.fillStyle = doneColor;
        ctx.fill();
      } else if (step === progress.level) {
        const ratio = Math.min(1, Math.max(0, progress.percent / 100));
        if (ratio > 0) {
          roundRectPath(ctx, bx, ladderTop, Math.max(3, barWidth * ratio), 6, 3);
          ctx.fillStyle = doneColor;
          ctx.fill();
        }
      }
    }

    // 成长值 + 距下一级差值（两行，完整显示）
    const growthTop = ladderTop + 6 + 8;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const growthText = `成长值 ${student.growth}`;
    setFont(ctx, compact ? 16 : 17, 700);
    fitFontSize(ctx, growthText, width - padX * 2, compact ? 16 : 17, 11, 700);
    ctx.fillStyle = COLOR.text;
    ctx.fillText(truncateToWidth(ctx, growthText, width - padX * 2), x + width / 2, growthTop + 12);

    const subGrowth = isMax ? '已满级' : `距 Lv.${progress.level + 1} 还差 ${progress.remaining}`;
    setFont(ctx, compact ? 13 : 14, 500);
    fitFontSize(ctx, subGrowth, width - padX * 2, compact ? 13 : 14, 10, 500);
    ctx.fillStyle = isMax ? COLOR.goldInk : COLOR.textSecondary;
    ctx.fillText(truncateToWidth(ctx, subGrowth, width - padX * 2), x + width / 2, growthTop + 32);
  });

  /* ---------- 页脚 ---------- */
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  setFont(ctx, 13.5, 500);
  ctx.fillStyle = COLOR.textMuted;
  ctx.fillText('由「班级宠物」本地生成 · 数据为导出时的只读快照', plan.width / 2, plan.height - 28);

  /* ---------- 导出 PNG（全部同源图片，不会触发画布污染） ---------- */
  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((result) => {
        if (result !== null) resolve(result);
        else reject(new Error('浏览器未能生成 PNG 图片'));
      }, 'image/png');
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });

  return {
    blob,
    filename: boardExportFileName(input.className, date),
    width: plan.width,
    height: plan.height,
    studentCount: count,
  };
}

/** 触发浏览器下载（对象 URL 用后延迟释放，避免部分浏览器下载未开始就被回收） */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
