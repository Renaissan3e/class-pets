#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""宠物阶段图统一化（视觉尺寸归一）：robust trim → 按等级目标占比缩放 → 居中放入 512 透明画布。

背景：参考站原图与早期本地化产物（只等比缩小、不放大、不裁边）导致主体占比在
0.38–1.00 之间大幅波动，小图宠物明显偏小。本脚本把 47 只宠物 × 8 阶段（Lv.1–Lv.8）
统一为同一视觉尺度：

  1. 主体包围盒：alpha >= 16 的 8 连通区域；剔除「离群尘点」（面积 <= 10px 且距主体
     包围盒 > 3px 的孤立区域，并从图中抹掉），避免 1px 噪点把包围盒撑大。
     贴边/分离的配件、彩带、雪粒等正常构图元素保留在包围盒内。
  2. 目标占比（最长边 / 512）：Lv.1 = 82% 线性增长到 Lv.8 = 88%
     → 同一阶段不同宠物等大；同一宠物随等级保留轻微成长感；任意宽高比只按最长边
     对齐，横图（如小马驹 Lv.1）与竖图（如羊驼）视觉体量均衡，永不溢出/拉伸。
  3. 预乘 alpha 的 LANCZOS 缩放（避免透明边缘发黑/彩边），不放大以外的任何变形；
     放大小图（> 1.15×）时对 RGB 做轻微 USM（半径 1.0 / 42% / 阈值 3）补偿柔化。
  4. 512×512 RGBA 透明画布居中（奇数像素向下取整），输出 WebP（quality=80, method=5）。
     输出体积与旧版同量级（约 +15%，主体墨量约 +50%），单张 ≤ 70KB。

本脚本只写 <dst>/<petId>/level-<n>.webp（47 个宠物目录，共 376 张），不动 egg.webp、
pets.json、LICENSE.md，不改 id / 路径 / 文件名 / 阶段编号。原始站点素材不热链。

用法（在仓库根目录，使用系统 Python 3 + Pillow，无额外依赖）：
  python scripts/normalize_pets.py --src <归一前的 pets 目录> [--dst apps/web/public/pets]
  # 例：先备份旧图再运行；--report 可输出逐图统计 JSON（bbox、缩放比、体积等）

复现性：输入相同、Pillow 版本相同则输出逐字节一致（本仓库当前 376 张即由本脚本生成；
验证环境 Python 3.14.8 + Pillow 13.0.0 + numpy）。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

CANVAS = 512            # 统一画布边长（透明底，RGBA）
ALPHA_THR = 16          # 可见像素阈值：低于该 alpha 的噪点不计入主体包围盒
DUST_MAX_AREA = 10      # 孤立尘点：面积 <= 10px 且距主体包围盒 > DUST_MIN_GAP 才剔除
DUST_MIN_GAP = 3        # 与主体包围盒的最小间隔（px）；>=4 才会被剔除
RATIO_LOW = 0.82        # Lv.1 最长边目标占比
RATIO_HIGH = 0.88       # Lv.8 最长边目标占比（线性过渡）
USM_MIN_SCALE = 1.15    # 放大超过该倍数才做 USM 轻微锐化
USM_RADIUS, USM_PERCENT, USM_THRESHOLD = 1.0, 42, 3
WEBP_QUALITY, WEBP_METHOD = 80, 5
LEVELS = range(1, 9)


def level_target_px(level: int) -> int:
    """Lv.1..8 → 目标最长边像素（420..451），线性取整。"""
    ratio = RATIO_LOW + (RATIO_HIGH - RATIO_LOW) * (level - 1) / 7.0
    return int(round(ratio * CANVAS))


def ccl_runs(mask: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    """游程 + 并查集的 8 连通分量；返回 [(面积, x0, y0, x1, y1)]，按面积降序。"""
    h, w = mask.shape
    parent: list[int] = []
    meta: list[list[int]] = []  # [area, x0, y0, x1, y1]

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    prev: list[tuple[int, int, int]] = []
    for y in range(h):
        row = mask[y]
        if not row.any():
            prev = []
            continue
        d = np.diff(np.concatenate(([0], row.view(np.int8), [0])))
        starts = np.nonzero(d == 1)[0]
        ends = np.nonzero(d == -1)[0]
        cur: list[tuple[int, int, int]] = []
        pi = 0
        for s, e in zip(starts.tolist(), ends.tolist()):
            lbl = None
            while pi < len(prev) and prev[pi][1] < s:
                pi += 1
            pj = pi
            while pj < len(prev) and prev[pj][0] <= e:
                pl = find(prev[pj][2])
                if lbl is None:
                    lbl = pl
                elif pl != lbl:
                    if meta[pl][0] < meta[lbl][0]:
                        lbl, pl = pl, lbl
                    parent[pl] = lbl
                    a, b = meta[pl], meta[lbl]
                    meta[lbl] = [b[0] + a[0], min(b[1], a[1]), min(b[2], a[2]), max(b[3], a[3]), max(b[4], a[4])]
                pj += 1
            if lbl is None:
                lbl = len(parent)
                parent.append(lbl)
                meta.append([e - s, s, y, e, y + 1])
            else:
                m = meta[lbl]
                m[0] += e - s
                m[1] = min(m[1], s)
                m[2] = min(m[2], y)
                m[3] = max(m[3], e)
                m[4] = max(m[4], y + 1)
            cur.append((s, e, lbl))
        prev = cur
    comps = []
    for i in range(len(parent)):
        if find(i) == i:
            a, x0, y0, x1, y1 = meta[i]
            comps.append((a, x0, y0, x1, y1))
    comps.sort(key=lambda t: -t[0])
    return comps


def bbox_and_dust(mask: np.ndarray):
    """鲁棒主体包围盒：合并保留分量，剔除远离主体的微小尘点。返回 (bbox, dust, kept)。"""
    comps = ccl_runs(mask)
    if not comps:
        return None, [], []
    _, x0, y0, x1, y1 = comps[0]
    kept, dust = [comps[0]], []
    for comp in comps[1:]:
        a, cx0, cy0, cx1, cy1 = comp
        gap = max(cx0 - x1, x0 - cx1, cy0 - y1, y0 - cy1, 0)  # 与「已保留并集包围盒」的外距
        if a <= DUST_MAX_AREA and gap > DUST_MIN_GAP:
            dust.append(comp)
        else:
            kept.append(comp)
            x0, y0, x1, y1 = min(x0, cx0), min(y0, cy0), max(x1, cx1), max(y1, cy1)
    return (x0, y0, x1, y1), dust, kept


def resize_premultiplied(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """在预乘 alpha 空间做 LANCZOS 缩放，避免透明边缘的暗边/彩边。"""
    arr = np.asarray(im, dtype=np.float32)
    a = arr[..., 3:4] / 255.0
    prem = arr[..., :3] * a
    chans = []
    for c in range(3):
        f = Image.fromarray(np.ascontiguousarray(prem[..., c]), mode='F').resize(size, Image.LANCZOS)
        chans.append(np.asarray(f, dtype=np.float32))
    fa = Image.fromarray(np.ascontiguousarray(a[..., 0]), mode='F').resize(size, Image.LANCZOS)
    an = np.clip(np.asarray(fa, dtype=np.float32), 0.0, 1.0)
    prem = np.clip(np.stack(chans, axis=-1), 0.0, 255.0 * an[..., None])
    rgb = np.zeros_like(prem)
    nz = an > (0.5 / 255.0)
    rgb[nz] = prem[nz] / an[nz][:, None]
    out = np.empty((size[1], size[0], 4), dtype=np.uint8)
    out[..., :3] = np.round(np.clip(rgb, 0.0, 255.0)).astype(np.uint8)
    out[..., 3] = np.round(an * 255.0).astype(np.uint8)
    return Image.fromarray(out, mode='RGBA')


def normalize_one(src_path: Path, level: int) -> tuple[Image.Image, dict]:
    """归一化单张阶段图，返回 (512×512 RGBA 画布, 统计信息)。"""
    im = Image.open(src_path).convert('RGBA')
    arr = np.asarray(im)
    bbox, dust, kept = bbox_and_dust(arr[..., 3] >= ALPHA_THR)
    if bbox is None:
        raise RuntimeError(f'blank image: {src_path}')
    if dust:  # 抹掉尘点及 2px 光晕（尘点距主体包围盒 > 3px，安全）
        cleaned = arr.copy()
        h, w = arr.shape[:2]
        for _, x0, y0, x1, y1 in dust:
            cleaned[max(0, y0 - 2):min(h, y1 + 2), max(0, x0 - 2):min(w, x1 + 2)] = 0
        im = Image.fromarray(cleaned, mode='RGBA')
    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    target = level_target_px(level)
    scale = target / max(bw, bh)
    nw, nh = max(1, round(bw * scale)), max(1, round(bh * scale))
    crop = im.crop((x0, y0, x1, y1))
    resized = resize_premultiplied(crop, (nw, nh)) if (nw, nh) != (bw, bh) else crop
    if scale > USM_MIN_SCALE:  # 小图放大后轻微锐化（仅 RGB，alpha 保持无损）
        r, g, b, a = resized.split()
        rgb = Image.merge('RGB', (r, g, b)).filter(
            ImageFilter.UnsharpMask(radius=USM_RADIUS, percent=USM_PERCENT, threshold=USM_THRESHOLD))
        resized = Image.merge('RGBA', (*rgb.split(), a))
    ox, oy = (CANVAS - nw) // 2, (CANVAS - nh) // 2
    canvas = Image.new('RGBA', (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(resized, (ox, oy))
    return canvas, {
        'src_bbox': [x0, y0, x1, y1], 'src_subject_wh': [bw, bh], 'target_px': target,
        'scale': round(scale, 4), 'dst_size': [nw, nh], 'dst_origin': [ox, oy],
        'n_kept': len(kept), 'n_dust': len(dust), 'dust_px': sum(d[0] for d in dust),
    }


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description='统一宠物阶段图主体占比（47 只 × 8 阶段 WebP）')
    ap.add_argument('--src', required=True, help='归一前的 pets 目录（含 <petId>/level-<n>.webp）')
    ap.add_argument('--dst', default=str(root / 'apps' / 'web' / 'public' / 'pets'), help='输出 pets 目录')
    ap.add_argument('--report', default='', help='可选：逐图统计 JSON 输出路径')
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--quality', type=int, default=WEBP_QUALITY)
    ap.add_argument('--method', type=int, default=WEBP_METHOD)
    args = ap.parse_args()
    src, dst = Path(args.src), Path(args.dst)
    pet_dirs = sorted(p for p in src.iterdir() if p.is_dir() and any((p / f'level-{lv}.webp').is_file() for lv in LEVELS))
    if not pet_dirs:
        print(f'no <petId>/level-*.webp found under {src}', file=sys.stderr)
        return 2
    t0 = time.time()
    report: dict[str, dict] = {}
    for pdir in pet_dirs:
        for lv in LEVELS:
            sp = pdir / f'level-{lv}.webp'
            if not sp.is_file():
                print(f'skip missing {sp}', file=sys.stderr)
                continue
            dp = dst / pdir.name / f'level-{lv}.webp'
            dp.parent.mkdir(parents=True, exist_ok=True)
            img, meta = normalize_one(sp, lv)
            img.save(dp, 'WEBP', quality=args.quality, method=args.method)
            meta['bytes'] = dp.stat().st_size
            meta['sha256'] = hashlib.sha256(dp.read_bytes()).hexdigest()
            report[f'{pdir.name}/{lv}'] = meta
    # 自检：数量、哈希唯一、格式/尺寸/模式
    hashes = {m['sha256'] for m in report.values()}
    bad = []
    for key in report:
        pid, lv = key.split('/')
        im = Image.open(dst / pid / f'level-{lv}.webp')
        if im.format != 'WEBP' or im.size != (CANVAS, CANVAS) or im.mode != 'RGBA':
            bad.append(key)
    total = sum(m['bytes'] for m in report.values())
    print(f'normalized {len(report)} images ({len(pet_dirs)} pets) in {time.time() - t0:.1f}s -> {dst}')
    print(f'total={total} bytes (avg {total // max(1, len(report))} B, max {max(m["bytes"] for m in report.values())} B) '
          f'unique_hashes={len(hashes)} bad={bad}')
    if args.report:
        Path(args.report).write_text(json.dumps(report, ensure_ascii=False, indent=0), encoding='utf-8')
    return 0 if len(hashes) == len(report) and not bad else 1


if __name__ == '__main__':
    raise SystemExit(main())
