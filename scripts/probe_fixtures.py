#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""T0.4 / T0.6 · 脱敏 fixture 自检脚本（只依赖 Python 标准库 + openpyxl）。

检查内容：
  * zip 完整性 / 体积（单文件 <1.5MB、合计 <8MB）/ 文件名 ASCII
  * 每个 fixture 的 sheet 名单、标题、隐藏行（与真实文件一致）
  * 合并单元格、DATA_VALIDATION 数量与关键字、静态表头填充
  * 条件格式：口语列 <4 红 / ≥7 绿（dxf 颜色按实际色值判断，不假定 dxfId 顺序）、
    背诵列 ✅/未完成、蓝斑马纹保留/不存在、dataBar 保留
  * 右侧重复英文名列逐行与主名称列一致；COUNTIF 列公式 + 缓存值保留且被列为忽略列
  * DISPIMG / cellimages：保留图标的 fixture 中每个 ID 可解析到 media；去图标 fixture 中无 DISPIMG 单元格/
    drawing/cellimages，且图标单元格样式填充仍在
  * 名称列（含隐藏行/跟补行/模板）全部是固定假名池里的假名（不出现真实姓名）
  * 合成 edge fixture 的单元格值/静态红填充/规则结果
  * 黄金 JSON 与 fixtures 现算结果逐字段一致；expected-summary 全部断言通过；
    corrections 差值 +2 / −2；多 sheet 的 模板排除、sheet11 Lesson10 冲突、sheet14 无数字兜底

用法：python scripts/probe_fixtures.py [--fixtures-dir ...] [--golden-dir ...]
退出码 0 = 全部通过。
"""
from __future__ import annotations

import argparse
import glob
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import OrderedDict
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import feedback_rules as fr  # noqa: E402
from anonymize_fixtures import FAKE_CN_POOL, FAKE_EN_POOL, sheet_part_map  # noqa: E402

import warnings

warnings.filterwarnings("ignore")

from openpyxl import load_workbook  # noqa: E402

CELL_RE = re.compile(r"<c\b(?P<attrs>[^>]*?)(?:/>|>(?P<body>.*?)</c>)", re.S)
ALLOWED_EN = set(FAKE_EN_POOL)
ALLOWED_CN = set(FAKE_CN_POOL)
SIZE_LIMIT = int(1.5 * 1024 * 1024)
TOTAL_LIMIT = 8 * 1024 * 1024

PRIMARY_FILES = [
    "haoxue-multi.xlsx",
    "haoxue-l16.xlsx",
    "haoxue-l15.xlsx",
    "haoxue-l1.xlsx",
    "jingxue-l16.xlsx",
    "ruixue-l16.xlsx",
    "ruixue-l16-single.xlsx",
    "ruixue-l16-edge-reading-100.xlsx",
    "ruixue-l16-edge-oral-red.xlsx",
]

GOLDEN_FILES = [
    "haoxue-l1.json",
    "haoxue-l15.json",
    "haoxue-l16.json",
    "jingxue-l16.json",
    "ruixue-l16.json",
    "corrections.json",
    "expected-summary.json",
]

_COMMON_L16_FILLS = {"B1": "E0F3FF", "B2": "E3F2D9", "C2": "D2F4F2", "I2": "FFF3CA", "K2": "E3F2D9"}
_COMMON_L16_MERGES = ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:O2", "B1:Q1", "Q2:Q5"]

# 每个 fixture 的期望结构（来自真实文件 + 脱敏规则；不含真实姓名）
SPECS: "OrderedDict[str, dict[str, Any]]" = OrderedDict(
    [
        (
            "haoxue-multi.xlsx",
            {
                "sheets": ["模板", "16", "15", "14", "13", "12", "11", "9", "8", "7", "6", "5", "4", "3", "2", "1"],
                "icons": True,
                "multi": True,
                "drawingCount": 16,  # 每个 sheet 一个 logo drawing，共用 xl/media/image1.jpeg
                "hidden": {
                    "模板": [], "16": [], "15": [14], "14": [13, 17], "13": [17, 18], "12": [], "11": [],
                    "9": [], "8": [6, 12, 20, 22], "7": [17, 20, 21, 26, 27], "6": [12, 15, 19, 20, 23],
                    "5": [], "4": [], "3": [], "2": [], "1": [],
                },
            },
        ),
        (
            "haoxue-l16.xlsx",
            {
                "sheets": ["16"], "icons": True, "iconCells": 13, "titleLesson": 16, "dv": 3,
                "hidden": {"16": []}, "fills": _COMMON_L16_FILLS, "merges": _COMMON_L16_MERGES,
                "iconStyleCells": {"C3": "D2F4F2", "I3": "FFF3CA", "P3": "E3F2D9"},
                "target": {"sheet": "16", "oralCol": "P", "oralRange": "P6:P25", "redDxf": 1, "greenDxf": 0,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "Q", "countifCol": "R", "countifOralCol": "P",
                           "oralColorsUsed": ["red", "green"]},
            },
        ),
        (
            "haoxue-l15.xlsx",
            {
                "sheets": ["15"], "icons": False, "iconCells": 0, "titleLesson": 15, "dv": 3,
                "hidden": {"15": [14]}, "fills": _COMMON_L16_FILLS, "merges": _COMMON_L16_MERGES,
                "iconStyleCells": {"C3": "D2F4F2", "K3": "E3F2D9"},
                "target": {"sheet": "15", "oralCol": "P", "oralRange": "P6:P25", "redDxf": 1, "greenDxf": 0,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "Q", "countifCol": "R", "countifOralCol": "P",
                           "oralColorsUsed": ["red", "green"]},
            },
        ),
        (
            "haoxue-l1.xlsx",
            {
                "sheets": ["1"], "icons": False, "iconCells": 0, "titleLesson": 1, "dv": 3,
                "hidden": {"1": []},
                "fills": {"B1": "E0F3FF", "B2": "E3F2D9", "C2": "E3F2D9", "D2": "D2F4F2", "J2": "FFF3CA", "K2": "E3F2D9"},
                "merges": ["B1:P1", "A2:A5", "B2:B5", "C2:C5", "D2:I2", "K2:P2", "B26:Q26"],
                "iconStyleCells": {"D3": "D2F4F2", "J3": "FFF3CA", "P3": "E3F2D9"},
                "target": {"sheet": "1", "oralCol": "P", "oralRange": None, "recitationRange": None,
                           "recitationCF": False, "zebra": True, "rightCol": None, "countifCol": None,
                           "noOralNumericCF": True, "hasCountif": False},
            },
        ),
        (
            "jingxue-l16.xlsx",
            {
                "sheets": ["16"], "icons": True, "iconCells": 14, "titleLesson": 16, "dv": 4,
                "hidden": {"16": [11, 13]}, "fills": _COMMON_L16_FILLS,
                "merges": ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:P2", "R2:R5", "B1:R1"],
                "iconStyleCells": {"C3": "D2F4F2", "I3": "FFF3CA", "Q3": "E3F2D9"},
                "target": {"sheet": "16", "oralCol": "Q", "oralRange": "Q6:Q25", "redDxf": 1, "greenDxf": 0,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "R", "countifCol": "S", "countifOralCol": "Q",
                           "oralColorsUsed": ["red", "green"]},
            },
        ),
        (
            "ruixue-l16.xlsx",
            {
                "sheets": ["16"], "icons": True, "iconCells": 16, "titleLesson": 16, "dv": 4,
                "hidden": {"16": [12, 16]}, "fills": _COMMON_L16_FILLS,
                "merges": ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:R2", "B1:T1", "T2:T5"],
                "iconStyleCells": {"C3": "D2F4F2", "I3": "FFF3CA", "S3": "E3F2D9"},
                "target": {"sheet": "16", "oralCol": "S", "oralRange": "S6:S25", "redDxf": 0, "greenDxf": 1,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "T", "countifCol": "U", "countifOralCol": "S",
                           "oralColorsUsed": ["red"]},  # 睿学 L16 可见行无 ≥7 天，只命中红规则
            },
        ),
        (
            "ruixue-l16-single.xlsx",
            {
                "sheets": ["16"], "icons": False, "iconCells": 0, "titleLesson": 16, "dv": 4,
                "hidden": {"16": [12, 16]}, "fills": _COMMON_L16_FILLS,
                "merges": ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:R2", "B1:T1", "T2:T5"],
                "iconStyleCells": {"C3": "D2F4F2", "I3": "FFF3CA", "S3": "E3F2D9"},
                "target": {"sheet": "16", "oralCol": "S", "oralRange": "S6:S25", "redDxf": 0, "greenDxf": 1,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "T", "countifCol": "U", "countifOralCol": "S",
                           "oralColorsUsed": ["red"]},
            },
        ),
        (
            "ruixue-l16-edge-reading-100.xlsx",
            {
                "sheets": ["16"], "icons": False, "iconCells": 0, "titleLesson": 16, "dv": 4,
                "hidden": {"16": [12, 16]}, "fills": _COMMON_L16_FILLS,
                "merges": ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:R2", "B1:T1", "T2:T5"],
                "iconStyleCells": {"C3": "D2F4F2", "S3": "E3F2D9"},
                "edge": "reading",
                "target": {"sheet": "16", "oralCol": "S", "oralRange": "S6:S25", "redDxf": 0, "greenDxf": 1,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "T", "countifCol": "U", "countifOralCol": "S",
                           "oralColorsUsed": ["red"]},
            },
        ),
        (
            "ruixue-l16-edge-oral-red.xlsx",
            {
                "sheets": ["16"], "icons": False, "iconCells": 0, "titleLesson": 16, "dv": 4,
                "hidden": {"16": [12, 16]}, "fills": _COMMON_L16_FILLS,
                "merges": ["A2:A5", "B2:B5", "C2:H2", "I2:J2", "I3:J3", "K2:R2", "B1:T1", "T2:T5"],
                "iconStyleCells": {"C3": "D2F4F2", "S3": "E3F2D9"},
                "edge": "oralRed",
                "target": {"sheet": "16", "oralCol": "S", "oralRange": "S6:S25", "redDxf": 0, "greenDxf": 1,
                           "recitationRange": "K6:K25", "recitationCF": True, "zebra": False,
                           "rightCol": "T", "countifCol": "U", "countifOralCol": "S",
                           "oralColorsUsed": ["red"]},
            },
        ),
    ]
)


class Probe:
    def __init__(self) -> None:
        self.rows: list[tuple[bool, str, str]] = []

    def check(self, name: str, cond: Any, detail: str = "") -> bool:
        ok = bool(cond)
        self.rows.append((ok, name, detail))
        return ok

    def eq(self, name: str, expected: Any, actual: Any) -> bool:
        return self.check(name, expected == actual, "" if expected == actual else f"expected={expected!r} actual={actual!r}")

    def summary(self) -> int:
        passed = sum(1 for ok, _, _ in self.rows if ok)
        total = len(self.rows)
        for ok, name, detail in self.rows:
            if not ok:
                print(f"  [FAIL] {name}" + (f"  ({detail})" if detail else ""))
        print(f"probe_fixtures: {passed}/{total} checks passed, {total - passed} failed")
        return 0 if passed == total else 1


def is_fake_en(v: str) -> bool:
    return v in ALLOWED_EN or bool(re.fullmatch(r"Zed\d{3,}", v))


def is_fake_cn(v: str) -> bool:
    return v in ALLOWED_CN or bool(re.fullmatch(r"匿名\d{3,}", v))


def cf_sig(rule: dict[str, Any], style_info: dict[str, Any]) -> tuple[str, Any]:
    dxf_id = rule.get("dxfId")
    colors = style_info["dxf_colors"]
    hexc = colors[dxf_id] if dxf_id is not None and 0 <= dxf_id < len(colors) else None
    return fr.classify_color(hexc), hexc


def probe_cellimages(pr: Probe, fname: str, parts: dict[str, bytes]) -> dict[str, str]:
    """校验 cellimages.xml → rels → media；返回 ID → media 路径映射。"""
    ci = parts["xl/cellimages.xml"].decode("utf-8")
    ci_rels = parts["xl/_rels/cellimages.xml.rels"].decode("utf-8")
    rel_map = {}
    for m in re.finditer(r"<Relationship\b[^>]*?/>", ci_rels):
        tag = m.group(0)
        rid = re.search(r'\bId="([^"]+)"', tag).group(1)
        tgt = re.search(r'\bTarget="([^"]+)"', tag).group(1)
        rel_map[rid] = "xl/" + tgt.lstrip("/")
    id_map: dict[str, str] = {}
    for m in re.finditer(r"<etc:cellImage>.*?</etc:cellImage>", ci, re.S):
        block = m.group(0)
        nm = re.search(r'<xdr:cNvPr\b[^>]*\bname="(ID_[0-9A-F]+)"', block)
        blip = re.search(r'<a:blip\b[^>]*\br:embed="([^"]+)"', block)
        if nm and blip:
            id_map[nm.group(1)] = rel_map.get(blip.group(1), "")
    pr.check(f"{fname}.cellimages.ids", len(id_map) >= 13, f"{len(id_map)} ids")
    bad = [i for i, p in id_map.items() if not p or p not in parts]
    pr.eq(f"{fname}.cellimages.allTargetsExist", [], bad)
    pr.check(f"{fname}.cellimages.relsNonEmpty", len(rel_map) > 0, f"{len(rel_map)} rels")
    return id_map


def probe_fixture(pr: Probe, path: Path, spec: dict[str, Any]) -> None:
    fname = path.name
    size = path.stat().st_size
    pr.check(f"{fname}.size<1.5MB", size < SIZE_LIMIT, f"{size:,} bytes")
    pr.check(f"{fname}.asciiName", all(ord(ch) < 128 for ch in fname))
    with zipfile.ZipFile(path) as z:
        pr.check(f"{fname}.zipIntegrity", z.testzip() is None)
        parts = {n: z.read(n) for n in z.namelist() if not n.endswith("/")}
    names = set(parts)
    bad_xml = []
    for n, b in parts.items():
        if n.endswith(".xml") or n.endswith(".rels"):
            try:
                ET.fromstring(b)
            except Exception:
                bad_xml.append(n)
    pr.eq(f"{fname}.xmlWellFormed", [], bad_xml)
    icons = bool(spec["icons"])
    pr.eq(f"{fname}.icons.hasCellimages", icons, "xl/cellimages.xml" in names)
    drawing_parts = [n for n in names if re.match(r"xl/drawings/drawing\d+\.xml$", n)]
    media_parts = [n for n in names if n.startswith("xl/media/")]
    expected_drawings = spec.get("drawingCount", 1 if icons else 0)
    pr.eq(f"{fname}.icons.drawingCount", expected_drawings, len(drawing_parts))
    pr.check(f"{fname}.icons.media", bool(media_parts) == icons, f"{len(media_parts)} media")
    ci_ids: dict[str, str] = {}
    if icons:
        ci_ids = probe_cellimages(pr, fname, parts)

    # 关系目标完整性
    dangling = []
    for n in names:
        if not n.endswith(".rels"):
            continue
        owner_dir = n.rsplit("/_rels/", 1)[0] if "/_rels/" in n else ""
        rels_file = n.rsplit("/", 1)[-1]
        if rels_file == ".rels":
            owner_dir = ""
        for m in re.finditer(r"<Relationship\b[^>]*?/>", parts[n].decode("utf-8")):
            tag = m.group(0)
            if 'TargetMode="External"' in tag:
                continue
            tgt = re.search(r'\bTarget="([^"]+)"', tag).group(1)
            import posixpath

            resolved = posixpath.normpath(posixpath.join(owner_dir, tgt.lstrip("/"))) if not tgt.startswith("/") else tgt.lstrip("/")
            if resolved not in names:
                dangling.append(f"{n} → {tgt}")
    pr.eq(f"{fname}.rels.allTargetsExist", [], dangling)

    wb = load_workbook(path, data_only=False)
    pr.eq(f"{fname}.sheets", spec["sheets"], wb.sheetnames)
    smap = sheet_part_map(parts)
    style_info = fr.load_style_info(str(path))
    is_multi = bool(spec.get("multi"))

    # 逐 sheet：隐藏行（多 sheet 全量；单 sheet 用 target）
    for sname, exp_hidden in spec["hidden"].items():
        ws = wb[sname]
        got_hidden = sorted(r for r, dim in ws.row_dimensions.items() if dim.hidden)
        pr.eq(f"{fname}[{sname}].hiddenRows", exp_hidden, got_hidden)

    if is_multi:
        # 所有 DISPIMG 引用都能在 cellimages 中解析
        all_ids = set()
        for sname, info in smap.items():
            sxml = parts[info["part"]].decode("utf-8")
            for m in CELL_RE.finditer(sxml):
                body = m.group("body") or ""
                if "DISPIMG" in body:
                    all_ids.update(re.findall(r"DISPIMG\(&quot;(ID_[0-9A-F]+)&quot;", body))
        pr.check(f"{fname}.icons.allRefsResolve", all_ids and all_ids.issubset(set(ci_ids)), f"{len(all_ids)} referenced ids")
        # 模板 sheet 仍存在、可被排除
        pr.check(f"{fname}.template.present", "模板" in wb.sheetnames)
    else:
        t = spec["target"]
        sname = t["sheet"]
        ws = wb[sname]
        sxml = parts[smap[sname]["part"]].decode("utf-8")
        layout = fr.detect_sheet_layout(ws)
        raw_plan = fr.get_plan(str(path), sname)
        plan = fr.golden_from_plan(raw_plan)

        # --- 标题 ---
        b1 = ws["B1"].value or ""
        pr.check(f"{fname}.title.containsLesson{spec['titleLesson']}", f"Lesson{spec['titleLesson']}" in b1, b1.replace("\n", "\\n"))
        pr.check(f"{fname}.title.classNameKept", "学情反馈表" in b1)
        pr.check(f"{fname}.title.equalsGolden", plan["title"] == b1.strip())

        # --- 合并单元格 ---
        merges = {str(r) for r in ws.merged_cells.ranges}
        pr.eq(f"{fname}.merges", sorted(spec["merges"]), sorted(merges))

        # --- 表头静态填充 ---
        for cell_ref, expected_hex in spec["fills"].items():
            got = fr.cell_static_fill_hex(ws[cell_ref])
            pr.eq(f"{fname}.staticFill.{cell_ref}", expected_hex, got)
        solid_count = sum(1 for row in ws.iter_rows() for c in row if (c.fill is not None and c.fill.fill_type == "solid"))
        pr.check(f"{fname}.staticFill.count", solid_count >= 15, f"{solid_count} solid cells")

        # --- 数据有效性 ---
        dv_count = len(re.findall(r"<dataValidation\b", sxml))
        pr.eq(f"{fname}.dataValidation.count", spec["dv"], dv_count)
        pr.check(f"{fname}.dataValidation.words", all(k in sxml for k in ("跟补", "网课", "未完成", "免抄")))

        # --- 条件格式 ---
        rules = style_info["cf"].get(sname, [])
        pr.check(f"{fname}.cf.dataBarsPreserved", sum(1 for r in rules if r["type"] == "dataBar") >= 3, f"{sum(1 for r in rules if r['type'] == 'dataBar')} dataBar")
        if t.get("oralRange"):
            oral_rules = [r for r in rules if r["type"] == "cellIs" and r["sqref"] == t["oralRange"]]
            red_rule = next((r for r in oral_rules if r["operator"] == "lessThan" and r["formula"] == ["4"]), None)
            green_rule = next((r for r in oral_rules if r["operator"] == "greaterThanOrEqual" and r["formula"] == ["7"]), None)
            pr.check(f"{fname}.cf.oral.lt4.present", red_rule is not None)
            pr.check(f"{fname}.cf.oral.ge7.present", green_rule is not None)
            if red_rule and green_rule:
                rc, rh = cf_sig(red_rule, style_info)
                gc, gh = cf_sig(green_rule, style_info)
                pr.eq(f"{fname}.cf.oral.lt4.color", "red", rc)
                pr.eq(f"{fname}.cf.oral.ge7.color", "green", gc)
                pr.eq(f"{fname}.cf.oral.lt4.dxfId", t["redDxf"], red_rule["dxfId"])
                pr.eq(f"{fname}.cf.oral.ge7.dxfId", t["greenDxf"], green_rule["dxfId"])
                pr.check(f"{fname}.cf.oral.redHex", rh in ("FFC7CE", "FFFFC7CE"), str(rh))
                pr.check(f"{fname}.cf.oral.greenHex", gh in ("C6EFCE", "FFC6EFCE"), str(gh))
                pr.check(f"{fname}.cf.oral.priority", red_rule["priority"] != green_rule["priority"])
            # 实际数据行里按规则算出的口语颜色（不是全无色）
            oral_colors = set()
            for row in raw_plan["visibleRows"]:
                for c in row["cells"]:
                    if c["column"] == t["oralCol"] and "oral" in c and c["oral"]["color"]:
                        oral_colors.add(c["oral"]["color"])
            expect_colors = set(t.get("oralColorsUsed", ["red", "green"]))
            pr.eq(f"{fname}.cf.oral.actualColorsUsed", sorted(expect_colors), sorted(oral_colors))
        if t.get("recitationCF") and t.get("recitationRange"):
            rec_rules = [r for r in rules if r["type"] == "cellIs" and r["sqref"] == t["recitationRange"]]
            done_rule = next((r for r in rec_rules if r["operator"] == "equal" and r["formula"] == ['"✅"']), None)
            miss_rule = next((r for r in rec_rules if r["operator"] == "equal" and r["formula"] == ['"未完成"']), None)
            pr.check(f"{fname}.cf.recite.done.present", done_rule is not None)
            pr.check(f"{fname}.cf.recite.miss.present", miss_rule is not None)
            if done_rule and miss_rule:
                pr.eq(f"{fname}.cf.recite.done.color", "green", cf_sig(done_rule, style_info)[0])
                pr.eq(f"{fname}.cf.recite.miss.color", "red", cf_sig(miss_rule, style_info)[0])
            if t.get("noOralNumericCF"):
                oral_numeric = [r for r in rules if r["type"] == "cellIs" and r["sqref"] == t["oralRange"] and r["operator"] in ("lessThan", "greaterThanOrEqual")]
                # 好学 L1 真实文件口语列没有 <4/≥7 条件格式（全为 '/'，不影响结果）；这里记录为“与后期模板不同”
                pr.eq(f"{fname}.cf.oral.legacyNoNumericRule", 0, len(oral_numeric))
        zebra = [r for r in rules if r["type"] == "expression" and r["formula"] == ["MOD(ROW(),2)"]]
        if t.get("zebra"):
            pr.check(f"{fname}.cf.zebra.present", len(zebra) >= 1, f"{len(zebra)} zebra rules")
            pr.check(f"{fname}.cf.zebra.blueIgnored", all(cf_sig(r, style_info)[0] not in ("red", "green") for r in zebra))
        else:
            pr.eq(f"{fname}.cf.zebra.absent", 0, len(zebra))

        # --- 右侧重复英文名列 / COUNTIF 列 ---
        if t.get("rightCol"):
            rc = t["rightCol"]
            hdr_cell = ws[f"{rc}{layout['headerRow']}"].value
            pr.eq(f"{fname}.dupName.header", "英文名", (hdr_cell or "").strip())
            mism = []
            for r in layout["studentRows"]:
                a, b = ws.cell(r, layout["mainNameCol"]).value, ws[f"{rc}{r}"].value
                if a != b:
                    mism.append(r)
            pr.check(f"{fname}.dupName.rowsEqualMain", not mism, f"{len(layout['studentRows'])} rows, mismatches={mism}")
            cc = t["countifCol"]
            pr.check(f"{fname}.countif.colIsRightOfDupName", fr.column_index_from_string(cc) > fr.column_index_from_string(rc))
            pr.check(f"{fname}.countif.ignoredInColumns", all(c["letter"] != cc and c["letter"] != rc for c in plan["columns"]))
            pr.check(f"{fname}.countif.dupNameIgnored", all(c["letter"] != rc for c in plan["columns"]))
            # COUNTIF 列 6..25 行：公式 + 缓存值
            formula_cells, cached_cells, missing = 0, 0, []
            for r in range(6, 26):
                cm = re.search(r'<c\b(?P<attrs>[^>]*\br="' + cc + str(r) + r'"[^>]*?)(?:/>|>(?P<body>.*?)</c>)', sxml, re.S)
                body = (cm.group("body") or "") if cm else ""
                if "<f" in body:
                    formula_cells += 1
                else:
                    missing.append(r)
                if "<v>" in body:
                    cached_cells += 1
            pr.eq(f"{fname}.countif.formulaCells", 20, formula_cells)
            pr.eq(f"{fname}.countif.cachedValues", 20, cached_cells)
            pr.check(f"{fname}.countif.masterFormula", ("COUNTIF(" in sxml and "&quot;&gt;=7&quot;" in sxml and "&quot;&gt;=4&quot;" in sxml))
            pr.check(f"{fname}.countif.referencesOralCol", f"{t['countifOralCol']}6" in sxml.replace(" ", "") or f"{t['countifOralCol']}{{}}" in sxml)
        else:
            pr.eq(f"{fname}.legacy.noRightDupName", [], layout["rightNameCols"])
            pr.check(f"{fname}.legacy.noCountifInSheet", "COUNTIF" not in sxml)
        if t.get("hasCountif") is False:
            pr.check(f"{fname}.legacy.noCountifInSheet", "COUNTIF" not in sxml)

        # --- 图标 / DISPIMG / cellimages ---
        ref_cells = []
        referenced_ids = set()
        for m in CELL_RE.finditer(sxml):
            attrs, body = m.group("attrs"), m.group("body") or ""
            if "DISPIMG" in body:
                ref_cells.append(attrs)
                referenced_ids.update(re.findall(r"DISPIMG\(&quot;(ID_[0-9A-F]+)&quot;", body))
        pr.eq(f"{fname}.dispimg.cellCount", spec["iconCells"], len(ref_cells))
        if icons:
            pr.check(f"{fname}.dispimg.allRefsResolve", referenced_ids and referenced_ids.issubset(set(ci_ids)), f"{len(referenced_ids)} ids")
            pr.check(f"{fname}.dispimg.row3Icons", all('r="' in a for a in ref_cells))
        else:
            pr.eq(f"{fname}.dispimg.noRefsLeft", set(), referenced_ids)
            pr.check(f"{fname}.dispimg.noDrawingTag", "<drawing" not in sxml)
            pr.check(f"{fname}.dispimg.noSheetRels", not any(n.startswith("xl/worksheets/_rels/") for n in names))
        for cell_ref, expected_hex in spec["iconStyleCells"].items():
            pr.eq(f"{fname}.iconCellStyle.{cell_ref}", expected_hex, fr.cell_static_fill_hex(ws[cell_ref]))

        # --- 名称列全部为假名（不出现真实姓名） ---
        name_cols = [layout["mainNameCol"]] + list(layout["rightNameCols"]) + ([layout["chineseNameCol"]] if layout.get("chineseNameCol") else [])
        checked = 0
        bad_names = []
        for r in range(layout["projectRow"] + 2, ws.max_row + 1):
            for c in name_cols:
                v = ws.cell(r, c).value
                if isinstance(v, str) and v.strip():
                    checked += 1
                    ok = is_fake_cn(v) if c == layout.get("chineseNameCol") else is_fake_en(v)
                    if not ok:
                        bad_names.append(f"{fr.get_column_letter(c)}{r}")
        pr.check(f"{fname}.names.allFake", checked > 0 and not bad_names, f"checked={checked} bad={bad_names[:5]}")

        # --- 合成 edge 断言 ---
        if spec.get("edge") == "reading":
            v = ws["R7"].value
            pr.eq(f"{fname}.edge.R7.value", 100, v)
            pr.eq(f"{fname}.edge.R7.isNumber", True, isinstance(v, (int, float)) and not isinstance(v, bool))
            pr.check(f"{fname}.edge.R7.noRedFill", fr.classify_color(fr.cell_static_fill_hex(ws["R7"])) != "red")
            row7 = next(r for r in raw_plan["visibleRows"] if r["row"] == 7)
            pr.eq(f"{fname}.edge.row7.delta", 2, row7["requestedDelta"])
            pr.eq(f"{fname}.edge.row7.effects", {"PRACTICE_FULL": 4, "HOMEWORK_MISSING": -1, "ORAL_MISS": -1}, row7["effectsSummary"])
            pr.eq(f"{fname}.edge.visibleTotal", 21, plan["visibleTotal"])
            pr.eq(f"{fname}.edge.warnings", [], plan["warnings"])
            # 其它行与基础单表一致
            base = fr.golden_from_plan(fr.get_plan(str(path.parent / "ruixue-l16-single.xlsx"), "16"))
            pr.eq(f"{fname}.edge.othersUnchanged", True, all(a == b for a, b in zip(plan["visibleRows"], base["visibleRows"]) if a["row"] != 7))
        if spec.get("edge") == "oralRed":
            v = ws["S14"].value
            pr.eq(f"{fname}.edge.S14.value", 5, v)
            pr.eq(f"{fname}.edge.S14.staticFill", "red", fr.classify_color(fr.cell_static_fill_hex(ws["S14"])))
            pr.check(f"{fname}.edge.S14.solidFill", ws["S14"].fill is not None and ws["S14"].fill.fill_type == "solid")
            row14 = next(r for r in raw_plan["visibleRows"] if r["row"] == 14)
            pr.eq(f"{fname}.edge.row14.delta", 1, row14["requestedDelta"])
            pr.eq(f"{fname}.edge.row14.effects", {"PRACTICE_FULL": 1, "ORAL_MISS": -1, "RECITE_DONE": 1}, row14["effectsSummary"])
            oral_cell = next(c for c in row14["cells"] if c["column"] == "S")
            pr.eq(f"{fname}.edge.row14.oralColor", "red", oral_cell["oral"]["color"])
            pr.eq(f"{fname}.edge.row14.oralSource", "static", oral_cell["oral"]["source"])
            pr.check(f"{fname}.edge.conflictWarning", any("颜色与天数不一致" in w for w in plan["warnings"]), str(plan["warnings"]))
            pr.eq(f"{fname}.edge.visibleTotal", 17, plan["visibleTotal"])
            base = fr.golden_from_plan(fr.get_plan(str(path.parent / "ruixue-l16-single.xlsx"), "16"))
            pr.eq(f"{fname}.edge.othersUnchanged", True, all(a == b for a, b in zip(plan["visibleRows"], base["visibleRows"]) if a["row"] != 14))


def probe_golden(pr: Probe, fixtures_dir: Path, golden_dir: Path) -> None:
    # 文件清单
    actual_golden = sorted(p.name for p in golden_dir.glob("*.json"))
    pr.eq("golden.files", sorted(GOLDEN_FILES), actual_golden)

    anchors = GOLDEN_ANCHORS_LOCAL
    for key in ("haoxue-l16", "haoxue-l15", "jingxue-l16", "ruixue-l16", "haoxue-l1"):
        gpath = golden_dir / f"{key}.json"
        doc = json.loads(gpath.read_text(encoding="utf-8"))
        fixture = fixtures_dir / doc["file"]
        computed = json.loads(json.dumps(fr.golden_from_plan(fr.get_plan(str(fixture), doc["sheet"])), ensure_ascii=False))
        pr.eq(f"golden.{key}.matchesComputed", computed, doc)
        a = anchors[key]
        pr.eq(f"golden.{key}.visibleTotal", a["visibleTotal"], doc["visibleTotal"])
        pr.eq(f"golden.{key}.visibleCount", a["visibleCount"], len(doc["visibleRows"]))
        pr.eq(f"golden.{key}.hiddenSkippedCount", a["hiddenCount"], len(doc["hiddenSkipped"]))
        pr.eq(f"golden.{key}.rowDeltas", {str(r): d for r, d in a["rowDeltas"].items()}, {str(r["row"]): r["requestedDelta"] for r in doc["visibleRows"]})
        pr.check(f"golden.{key}.studentsFake", all(is_fake_en(r["student"]) and (r["chineseName"] is None or is_fake_cn(r["chineseName"])) for r in doc["visibleRows"]))
        pr.check(f"golden.{key}.hiddenStudentsFake", all(is_fake_en(s) for s in doc["hiddenSkipped"]))
        bad_keys = {k for r in doc["visibleRows"] for k in r["effectsSummary"] if k not in fr.RULE_KEYS}
        pr.eq(f"golden.{key}.effectKeysKnown", set(), bad_keys)
        bad_rows = []
        for row in doc["visibleRows"]:
            fx = {x["key"]: x["points"] for x in row["ruleTotals"]}
            if sum(fx.values()) != row["requestedDelta"] or fx != row["effectsSummary"]:
                bad_rows.append(row["row"])
        pr.eq(f"golden.{key}.rowsConsistent", [], bad_rows)

    # corrections.json 与现算一致
    corr = json.loads((golden_dir / "corrections.json").read_text(encoding="utf-8"))
    base_plan = fr.get_plan(str(fixtures_dir / "ruixue-l16-single.xlsx"), "16")
    read_plan = fr.get_plan(str(fixtures_dir / "ruixue-l16-edge-reading-100.xlsx"), "16")
    oral_plan = fr.get_plan(str(fixtures_dir / "ruixue-l16-edge-oral-red.xlsx"), "16")
    pr.eq("corrections.reading.delta", 2, corr["reading100"]["delta"]["requestedDelta"])
    pr.eq("corrections.reading.ruleDelta", {"PRACTICE_FULL": 1, "HOMEWORK_MISSING": 1}, corr["reading100"]["delta"]["effectsSummary"])
    pr.eq("corrections.reading.classTotalDelta", 2, corr["reading100"]["classTotalDelta"])
    pr.eq("corrections.reading.fixtureTotal", 21, read_plan["visibleTotal"])
    pr.eq("corrections.oral.delta", -2, corr["oralRed5"]["delta"]["requestedDelta"])
    pr.eq("corrections.oral.ruleDelta", {"ORAL_PASS": -1, "ORAL_MISS": -1}, corr["oralRed5"]["delta"]["effectsSummary"])
    pr.eq("corrections.oral.classTotalDelta", -2, corr["oralRed5"]["classTotalDelta"])
    pr.eq("corrections.oral.fixtureTotal", 17, oral_plan["visibleTotal"])
    # 独立重算：只改一个学生，差值 = after − before
    b = {r["student"]: r for r in base_plan["visibleRows"]}
    for label, plan, live_delta, live_rule in (
        ("reading", read_plan, 2, {"PRACTICE_FULL": 1, "HOMEWORK_MISSING": 1}),
        ("oral", oral_plan, -2, {"ORAL_PASS": -1, "ORAL_MISS": -1}),
    ):
        arows = {r["student"]: r for r in plan["visibleRows"]}
        changed = [s for s in b if b[s]["requestedDelta"] != arows[s]["requestedDelta"]]
        pr.eq(f"corrections.{label}.exactlyOneStudent", 1, len(changed))
        if len(changed) == 1:
            s = changed[0]
            pr.eq(f"corrections.{label}.studentDelta", live_delta, arows[s]["requestedDelta"] - b[s]["requestedDelta"])
            fx = {k: arows[s]["effectsSummary"].get(k, 0) - b[s]["effectsSummary"].get(k, 0) for k in fr.RULE_KEYS if arows[s]["effectsSummary"].get(k, 0) != b[s]["effectsSummary"].get(k, 0)}
            pr.eq(f"corrections.{label}.rules", live_rule, fx)
            pr.eq(f"corrections.{label}.matchesJsonStudent", corr["reading100" if label == "reading" else "oralRed5"]["student"], s)

    # expected-summary.json
    summ = json.loads((golden_dir / "expected-summary.json").read_text(encoding="utf-8"))
    pr.eq("expectedSummary.allPassed", True, summ["allPassed"])
    pr.check("expectedSummary.noFailedChecks", all(c["passed"] for c in summ["checks"]), f"{len(summ['checks'])} checks")
    pr.eq("expectedSummary.totals", {"haoxue-l16": 27, "haoxue-l15": -1, "jingxue-l16": 13, "ruixue-l16": 19, "haoxue-l1": -2}, {k: v["visibleTotal"] for k, v in summ["fixtures"].items()})
    sc = summ["sheetChecks"]
    pr.eq("expectedSummary.sheet11.conflict", True, sc["haoxue-multi.sheet11"]["lessonNoConflict"])
    pr.eq("expectedSummary.sheet11.lessonNo", 10, sc["haoxue-multi.sheet11"]["lessonNo"])
    pr.eq("expectedSummary.sheet14.fallback", 14, sc["haoxue-multi.sheet14"]["lessonNo"])
    pr.eq("expectedSummary.templateExcluded", False, sc["haoxue-multi.template.isCandidate"])
    pr.eq("expectedSummary.l15.includeHidden", -2, sc["haoxue-l15.includeHidden"]["hiddenRowDelta"])
    pr.eq("expectedSummary.singleMatches", True, sc["ruixue-l16-single.matchesRuixueL16"])

    # 多 sheet 结构：模板排除、sheet11 Lesson10、sheet14 无数字
    plans = fr.analyze_workbook(str(fixtures_dir / "haoxue-multi.xlsx"))
    by = OrderedDict((p["sheet"], p) for p in plans)
    pr.eq("multi.candidateCount", 15, sum(1 for p in plans if p["isCandidate"]))
    pr.eq("multi.templateNotCandidate", False, by["模板"]["isCandidate"])
    pr.eq("multi.sheet11.titleHasLesson10", True, "Lesson10" in by["11"]["title"])
    pr.eq("multi.sheet11.conflict", True, by["11"]["lessonNoConflict"])
    pr.eq("multi.sheet11.lessonNo", 10, by["11"]["lessonNo"])
    pr.check("multi.sheet11.warning", any("Lesson10" in w and "11" in w for w in by["11"]["warnings"]), str(by["11"]["warnings"]))
    pr.eq("multi.sheet14.titleNoNumber", None, by["14"]["titleLessonNo"])
    pr.eq("multi.sheet14.lessonNo", 14, by["14"]["lessonNo"])
    pr.eq("multi.sheet14.source", "sheetName", by["14"]["lessonNoSource"])


# 与 generate_golden.py 保持同一份期望（probe 独立导入；避免循环 import）
from generate_golden import GOLDEN_ANCHORS as GOLDEN_ANCHORS_LOCAL  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="脱敏 fixture 自检")
    ap.add_argument("--fixtures-dir", default=str(REPO_ROOT / "fixtures" / "feedback"))
    ap.add_argument("--golden-dir", default=str(REPO_ROOT / "fixtures" / "golden"))
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args(argv)
    fixtures_dir = Path(args.fixtures_dir)
    golden_dir = Path(args.golden_dir)

    pr = Probe()
    xlsx_files = sorted(p.name for p in fixtures_dir.glob("*.xlsx"))
    pr.eq("fixtures.feedback.fileSet", sorted(PRIMARY_FILES), xlsx_files)
    total = sum(p.stat().st_size for p in fixtures_dir.glob("*.xlsx"))
    pr.check("fixtures.feedback.totalSize<8MB", total < TOTAL_LIMIT, f"{total:,} bytes ({total / 1024 / 1024:.2f} MB)")
    pr.check("fixtures.feedback.totalSize>0", total > 0)
    icon_fixtures = []
    for fname in PRIMARY_FILES:
        path = fixtures_dir / fname
        if not path.is_file():
            pr.check(f"fixtures.feedback.exists.{fname}", False)
            continue
        spec = SPECS[fname]
        if spec["icons"]:
            icon_fixtures.append(fname)
        probe_fixture(pr, path, spec)
    pr.check("fixtures.feedback.hasIconFixture", len(icon_fixtures) >= 1, ",".join(icon_fixtures))
    probe_golden(pr, fixtures_dir, golden_dir)

    if args.verbose:
        for ok, name, detail in pr.rows:
            if ok:
                print(f"  [PASS] {name}" + (f"  ({detail})" if detail else ""))
    return pr.summary()


if __name__ == "__main__":
    raise SystemExit(main())
