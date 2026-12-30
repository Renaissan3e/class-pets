#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""T0.4 / T0.6 · 反馈表真实工作簿 → 脱敏 fixture 生成脚本。

功能：
  1. 读取三份真实 .xlsx（好学 WX5 / 精学 WX86 / 睿学 WX7），只读，不复制进仓库；
  2. 在 zip/XML 层把学生英文名、中文名（含跟补行/侧边列/模板 sheet 的名字）替换为假名；
     其余内容原样保留：sheet 名/标题/隐藏行/合并单元格/条件格式与 dxf/静态填充/公式(含缓存值)/
     DISPIMG/cellimages/DATA_VALIDATION/右侧重复英文名列与 COUNTIF 列/批注样式等；
  3. 由脱敏后的整本 zip 派生 fixture：
       haoxue-multi.xlsx            好学整本脱敏（模板 + 15 课，含 sheet 11 标题 Lesson10 冲突）
       haoxue-l16.xlsx              好学 Lesson16 单 sheet（保留 cellimages/表头图标/logo）
       haoxue-l15.xlsx              好学 Lesson15 单 sheet（隐藏行；为控制体积移除媒体与 DISPIMG 图标）
       haoxue-l1.xlsx               好学 Lesson1 单 sheet（早期布局：有 序号、无右侧重复英文名/COUNTIF；移除图标）
       jingxue-l16.xlsx             精学 Lesson16 单 sheet（保留 cellimages/图标）
       ruixue-l16.xlsx              睿学 Lesson16 单 sheet（保留 cellimages/图标）
       ruixue-l16-single.xlsx       睿学 Lesson16 的“复制表”单 sheet（无图标/媒体，保留标题/表头/隐藏行/CF/右侧列）
       ruixue-l16-edge-reading-100.xlsx  合成：睿学 L16 某生(Reading 未完成→100) 更正场景
       ruixue-l16-edge-oral-red.xlsx     合成：睿学 L16 某生口语 6 天→5 天 + 红色实心填充（颜色/天数冲突）
  4. 假名映射只写入系统临时目录（默认 %TEMP%/class-pets-fixture-mapping/），绝不写入仓库；
  5. 生成完毕自动调用 scripts/generate_golden.py 产出黄金 JSON 并断言核对。

用法：
  python scripts/anonymize_fixtures.py
  python scripts/anonymize_fixtures.py --haoxue "D:/real/haoxue.xlsx" --jingxue ... --ruixue ...
  python scripts/anonymize_fixtures.py --source-dir "C:/Users/.../Temp/opencode/openchamber"
  python scripts/anonymize_fixtures.py --skip-golden

注意：脚本源码中不出现任何真实学生姓名；fixture 内只出现固定假名池里的假名。
"""
from __future__ import annotations

import argparse
import html
import json
import os
import posixpath
import re
import sys
import tempfile
import time
import zipfile
from collections import OrderedDict
from pathlib import Path
from typing import Any

import openpyxl
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import feedback_rules as fr  # noqa: E402

FIXTURES_DIR = REPO_ROOT / "fixtures" / "feedback"
GOLDEN_DIR = REPO_ROOT / "fixtures" / "golden"

# 真实文件所在目录名（位于 %TEMP%/opencode/openchamber/<dir>/ 下；可用 --source-dir 覆盖）
CLASS_DIRS = {
    "haoxue": "0f876a87a4c51f50",   # 好学 WX5
    "jingxue": "9889f9910cdad06f",  # 精学 WX86
    "ruixue": "ce393ada945592b5",   # 睿学 WX7
}

# 固定假名池（顺序固定；运行时按“首次出现顺序”从池中分配，并过滤掉与真实姓名有包含关系的候选）
FAKE_EN_POOL = [
    "Ava", "Ben", "Cara", "Drew", "Fay", "Gus", "Hana", "Ivan", "Jade", "Kai",
    "Lena", "Milo", "Nora", "Owen", "Pia", "Quin", "Remy", "Sara", "Theo", "Uma",
    "Vic", "Wren", "Xena", "Yuri", "Zane", "Aiden", "Bella", "Coco", "Dylan", "Emma",
    "Finn", "Gina", "Hugo", "Iona", "Jace", "Kira", "Maya", "Noah", "Opal", "Pete",
    "Quinn", "Rosa", "Sam", "Tara", "Ula", "Vera", "Xyla", "Yara", "Zack", "Abel",
    "Blair", "Cleo", "Dean", "Etta", "Fred", "Gala", "Hank", "Ines", "Joel", "Koby",
    "Lucy", "Mark", "Nina", "Oren", "Pearl", "Rory", "Seth", "Tess", "Ugo", "Vito",
    "Addie", "Bobo", "Cato", "Dina", "Fifi", "Gwen",
]
FAKE_CN_POOL = [
    "安然", "贝宁", "晨星", "丁一", "恩泽", "方舟", "谷雨", "涵月", "嘉木", "可心",
    "乐言", "明轩", "宁远", "平川", "青禾", "若水", "天朗", "望舒", "心怡", "知夏",
    "子墨", "云舒", "星野", "书瑶", "景行", "清和", "南乔", "北辰", "知远", "沐阳",
    "初晴", "予安", "念慈", "嘉言", "画意", "诗涵", "语桐", "梓涵", "浩然", "宇轩",
    "欣怡", "雨桐", "佳宁", "博文", "思远", "晓彤", "天佑", "梦瑶", "俊熙", "诗琪",
    "一鸣", "明哲", "雅静", "书豪", "静怡", "文博", "小满", "立夏", "白露", "秋分",
    "冬至", "春晓", "夏至", "霜降", "惊蛰", "谷风",
]

T_RE = re.compile(r"<t\b[^>]*>(.*?)</t>", re.S)
SI_RE = re.compile(r"<si\b[^>]*>.*?</si>|<si\b[^>]*/>", re.S)
CELL_RE = re.compile(r"<c\b(?P<attrs>[^>]*?)(?:/>|>(?P<body>.*?)</c>)", re.S)
REL_RE = re.compile(r"<Relationship\b[^>]*?/>")
OVERRIDE_RE = re.compile(r"<Override\b[^>]*?/>")
DEFAULT_RE = re.compile(r"<Default\b[^>]*?/>")
STRAY_EN_RE = re.compile(r"[A-Za-z][A-Za-z .'\-]{0,19}")


def log(msg: str = "") -> None:
    print(msg, flush=True)


# ---------------------------------------------------------------------------
# 通用工具
# ---------------------------------------------------------------------------
def read_parts(path: Path) -> "OrderedDict[str, bytes]":
    parts: "OrderedDict[str, bytes]" = OrderedDict()
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            parts[info.filename] = z.read(info.filename)
    return parts


def write_parts(path: Path, parts: "OrderedDict[str, bytes]") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    names = list(parts.keys())
    priority = ["[Content_Types].xml", "_rels/.rels", "docProps/app.xml", "docProps/core.xml", "docProps/custom.xml", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"]
    ordered = [n for n in priority if n in parts] + [n for n in names if n not in priority]
    tmp = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for n in ordered:
            zi = zipfile.ZipInfo(n, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = (
                zipfile.ZIP_STORED if n.lower().endswith((".png", ".jpg", ".jpeg")) else zipfile.ZIP_DEFLATED
            )
            zi.external_attr = 0o600 << 16
            z.writestr(zi, parts[n])
    os.replace(tmp, path)


def xml_escape_text(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def xml_unescape(s: str) -> str:
    return html.unescape(s)


def decode(parts: dict[str, bytes], name: str) -> str:
    return parts[name].decode("utf-8")


def encode(parts: dict[str, bytes], name: str, text: str) -> None:
    parts[name] = text.encode("utf-8")


def norm_key(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().casefold()


def parse_si_list(sst_xml: str) -> tuple[list[str], list[str]]:
    raw_sis = [m.group(0) for m in SI_RE.finditer(sst_xml)]
    texts = [xml_unescape("".join(T_RE.findall(raw))) for raw in raw_sis]
    return raw_sis, texts


def sheet_part_map(parts: dict[str, bytes]) -> "OrderedDict[str, dict[str, str]]":
    """sheet 名 → {part, rid, target, rel_type}，按 workbook.xml 顺序。"""
    wbxml = decode(parts, "xl/workbook.xml")
    relsxml = decode(parts, "xl/_rels/workbook.xml.rels")
    rels: dict[str, dict[str, str]] = {}
    for tag in REL_RE.findall(relsxml):
        rid = re.search(r'\bId="([^"]+)"', tag).group(1)
        typ = re.search(r'\bType="([^"]+)"', tag).group(1)
        tgt = re.search(r'\bTarget="([^"]+)"', tag).group(1)
        rels[rid] = {"tag": tag, "type": typ, "target": tgt}
    out: "OrderedDict[str, dict[str, str]]" = OrderedDict()
    for tag in re.findall(r"<sheet\b[^>]*?/>", wbxml):
        name = xml_unescape(re.search(r'\bname="([^"]*)"', tag).group(1))
        rid = re.search(r'\br:id="([^"]+)"', tag).group(1)
        rel = rels[rid]
        tgt = rel["target"]
        part = tgt.lstrip("/")
        if not part.startswith("xl/"):
            part = "xl/" + part
        out[name] = {"part": part, "rid": rid, "target": tgt, "relType": rel["type"], "tag": tag}
    return out


def make_app_xml(sheet_names: list[str]) -> str:
    n = len(sheet_names)
    titles = "".join(f"<vt:lpstr>{xml_escape_text(s)}</vt:lpstr>" for s in sheet_names)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" '
        'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
        "<Application>Kingsoft Office</Application>"
        '<HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>工作表</vt:lpstr></vt:variant>'
        f'<vt:variant><vt:i4>{n}</vt:i4></vt:variant></vt:vector></HeadingPairs>'
        f'<TitlesOfParts><vt:vector size="{n}" baseType="lpstr">{titles}</vt:vector></TitlesOfParts>'
        "</Properties>"
    )


def add_full_calc_on_load(wbxml: str) -> str:
    m = re.search(r"<calcPr\b[^>]*/>", wbxml)
    if not m:
        return wbxml
    tag = m.group(0)
    if "fullCalcOnLoad" in tag:
        return wbxml
    new_tag = tag[:-2] + ' fullCalcOnLoad="1"/>'
    return wbxml[: m.start()] + new_tag + wbxml[m.end() :]


# ---------------------------------------------------------------------------
# 映射
# ---------------------------------------------------------------------------
class Mapping:
    def __init__(self) -> None:
        self.en_map: dict[str, int] = {}   # norm key -> person idx
        self.cn_map: dict[str, int] = {}
        self.en_idx: dict[int, str] = {}
        self.cn_idx: dict[int, str] = {}
        self.cn_by_slot: dict[int, str] = {}
        self.en_first_raw: dict[str, str] = {}
        self.cn_first_raw: dict[str, str] = {}
        self.next_idx = 0

    def _alloc(self) -> int:
        i = self.next_idx
        self.next_idx += 1
        return i

    def touch_en(self, raw: str) -> int:
        k = norm_key(raw)
        if k not in self.en_map:
            i = self._alloc()
            self.en_map[k] = i
            self.en_idx[i] = k
            self.en_first_raw[k] = raw
        return self.en_map[k]

    def touch_cn(self, raw: str, preferred: int | None = None) -> int:
        k = norm_key(raw)
        if k in self.cn_map:
            return self.cn_map[k]
        slot = preferred if (preferred is not None and preferred not in self.cn_by_slot) else self._alloc()
        self.cn_map[k] = slot
        self.cn_by_slot[slot] = k
        self.cn_first_raw[k] = raw
        return slot


def build_fake_names(m: Mapping) -> tuple[dict[str, str], dict[str, str]]:
    """按 person idx 从固定池取假名，过滤任何与真实姓名互为子串的候选。"""
    real_keys = set(m.en_map) | set(m.cn_map)

    def safe(cand: str) -> bool:
        c = cand.casefold()
        for rk in real_keys:
            if len(rk) >= 2 and (rk in c or c in rk):
                return False
        return True

    used: set[str] = set()

    def pick(pool: list[str], fallback_prefix: str, count: int) -> list[str]:
        out: list[str] = []
        for cand in pool:
            if len(out) >= count:
                break
            ck = cand.casefold()
            if ck in used or not safe(cand):
                continue
            used.add(ck)
            out.append(cand)
        n = 0
        while len(out) < count:
            cand = f"{fallback_prefix}{n:03d}"
            n += 1
            ck = cand.casefold()
            if ck in used or not safe(cand):
                continue
            used.add(ck)
            out.append(cand)
        return out

    count = m.next_idx
    ens = pick(FAKE_EN_POOL, "Zed", count)
    cns = pick(FAKE_CN_POOL, "匿名", count)
    fake_en = {i: ens[i] for i in range(count)}
    fake_cn = {i: cns[i] for i in range(count)}
    return fake_en, fake_cn


# ---------------------------------------------------------------------------
# 收集真实姓名单元格
# ---------------------------------------------------------------------------
def collect_names(wb, sheets: "OrderedDict[str, dict[str, str]]") -> tuple[list[tuple], dict[str, set[str]], dict[str, str]]:
    """返回 (events, name_cells_by_sheet, raw_kind)。

    events: ('row', sheet, row, [en raw...], cn raw|None) 或 ('stray', sheet, coord, raw)
    name_cells_by_sheet: sheet → {'B6', ...} 需被重写的坐标集合（含跟补行、侧边名字列）
    raw_kind: 原始字符串 → 'en' | 'cn'
    """
    events: list[tuple] = []
    name_cells: dict[str, set[str]] = {}
    raw_kind: dict[str, str] = {}

    for ws in wb.worksheets:
        if ws.title not in sheets:
            continue
        layout = fr.detect_sheet_layout(ws)
        if not layout or not layout.get("headerRow"):
            continue
        data_start = int(layout["projectRow"]) + 2
        main_col = int(layout["mainNameCol"])
        right_cols = [int(c) for c in layout["rightNameCols"]]
        cn_col = int(layout["chineseNameCol"]) if layout.get("chineseNameCol") else None
        seq_col = int(layout["seqCol"]) if layout.get("seqCol") else None
        name_cols = [main_col] + right_cols + ([cn_col] if cn_col else [])
        name_set = set(name_cols)

        # 1) 名称列中的姓名（覆盖全部行：含隐藏行、跟补行、模板行）
        for r in range(data_start, ws.max_row + 1):
            ens: list[str] = []
            cn_raw: str | None = None
            for c in name_cols:
                v = ws.cell(r, c).value
                if not isinstance(v, str) or v == "" or v.strip() == "" or v.startswith("="):
                    continue
                if c == cn_col:
                    cn_raw = v
                else:
                    ens.append(v)
                coord = f"{get_column_letter(c)}{r}"
                name_cells.setdefault(ws.title, set()).add(coord)
                raw_kind[v] = "cn" if c == cn_col else "en"
            if ens or cn_raw is not None:
                events.append(("row", ws.title, r, ens, cn_raw))

        # 2) 表外的纯拉丁短字符串（跟补学生的英文名/首字母，如 S22 / T17 / V19）
        for r in range(data_start, ws.max_row + 1):
            for c in range(1, ws.max_column + 1):
                if c in name_set or c == seq_col:
                    continue
                v = ws.cell(r, c).value
                if isinstance(v, str) and v.strip() and STRAY_EN_RE.fullmatch(v.strip()) and not v.strip().startswith("="):
                    coord = f"{get_column_letter(c)}{r}"
                    name_cells.setdefault(ws.title, set()).add(coord)
                    raw_kind[v] = "en"
                    events.append(("stray", ws.title, coord, v))
    return events, name_cells, raw_kind


# ---------------------------------------------------------------------------
# 单本工作簿脱敏
# ---------------------------------------------------------------------------
def anonymize_workbook(src: Path, class_key: str) -> dict[str, Any]:
    parts = read_parts(src)
    sheets = sheet_part_map(parts)
    wb = load_workbook(src, data_only=False)
    try:
        events, name_cells, raw_kind = collect_names(wb, sheets)
    finally:
        wb.close()

    m = Mapping()
    for ev in events:
        if ev[0] == "row":
            _, _sheet, _r, ens, cn_raw = ev
            idxs = [m.touch_en(v) for v in ens]
            if cn_raw is not None:
                m.touch_cn(cn_raw, preferred=idxs[0] if idxs else None)
        else:
            m.touch_en(ev[3])

    fake_en, fake_cn = build_fake_names(m)
    # 原始字符串（精确）→ 假名
    fake_exact: dict[str, str] = {}
    for raw, kind in raw_kind.items():
        k = norm_key(raw)
        if kind == "en":
            fake_exact[raw] = fake_en[m.en_map[k]]
        else:
            fake_exact[raw] = fake_cn[m.cn_map[k]]

    stats = {
        "persons": m.next_idx,
        "englishNames": len(m.en_map),
        "chineseNames": len(m.cn_map),
        "strayCells": sum(1 for e in events if e[0] == "stray"),
        "siRewritten": 0,
        "inlineRewritten": 0,
    }

    # --- sharedStrings.xml：整条 <si> 精确等于真实姓名 → 原地改写为假名 ---
    sst_name = "xl/sharedStrings.xml"
    sst_xml = decode(parts, sst_name)
    raw_sis, sis_texts = parse_si_list(sst_xml)
    rewritten_sis: set[int] = set()
    new_si_raw: list[str] = []
    for i, (raw, txt) in enumerate(zip(raw_sis, sis_texts)):
        fake = fake_exact.get(txt)
        if fake is None:
            stripped = txt.strip()
            if stripped != txt and stripped in fake_exact:
                fake = fake_exact[stripped]
        if fake is not None:
            rewritten_sis.add(i)
            new_si_raw.append(f"<si><t>{xml_escape_text(fake)}</t></si>")
        else:
            new_si_raw.append(raw)
    if rewritten_sis:
        it = iter(new_si_raw)
        sst_xml = SI_RE.sub(lambda _m: next(it), sst_xml)
        # 校验 count/uniqueCount 与实际一致（不改引用数量，仅确认真实姓名没有以其他形态残留）
        encode(parts, sst_name, sst_xml)
    stats["siRewritten"] = len(rewritten_sis)

    # 姓名精确表（给 sheet XML 校验/内联字符串用）
    fake_stripped = {k.strip(): v for k, v in fake_exact.items()}

    # --- 各 sheet XML：内联字符串改写 + 校验被改写的 si 仅被姓名单元格引用 ---
    for sheet_name, info in sheets.items():
        part = info["part"]
        xml = decode(parts, part)
        sheet_cells = name_cells.get(sheet_name, set())

        # 内联字符串（如精学某 sheet 的 inlineStr 真实姓名）
        def inline_repl(m: re.Match) -> str:
            attrs = m.group("attrs")
            body = m.group("body") or ""
            txt = xml_unescape("".join(T_RE.findall(body)))
            fake = fake_exact.get(txt, fake_stripped.get(txt.strip()))
            if fake is None:
                return m.group(0)
            stats["inlineRewritten"] += 1
            return f'<c{attrs}><is><t>{xml_escape_text(fake)}</t></is></c>'

        if 't="inlineStr"' in xml:
            xml = re.sub(r'<c\b(?P<attrs>[^>]*\bt="inlineStr"[^>]*)>(?P<body>.*?)</c>', inline_repl, xml, flags=re.S)

        # autoFilter 的筛选条件里也会缓存真实姓名（<filter val="..."/>）→ 同步替换
        def filter_repl(m: re.Match) -> str:
            val = xml_unescape(m.group("val"))
            fake = fake_exact.get(val, fake_stripped.get(val.strip()))
            if fake is None:
                return m.group(0)
            return f'{m.group("pre")}val="{html.escape(fake, quote=True)}"{m.group("post")}'

        if "<filter " in xml:
            xml = re.sub(r'(?P<pre><filter\b[^>]*?\bval=")(?P<val>[^"]*)"(?P<post>[^>]*/>)', filter_repl, xml)

        # 校验：引用了被改写 si 的单元格必须都在 name_cells 中
        if rewritten_sis:
            for cm in re.finditer(r'<c\b(?P<attrs>[^>]*?)(?:/>|>(?P<body>.*?)</c>)', xml, flags=re.S):
                attrs = cm.group("attrs")
                body = cm.group("body") or ""
                tm = re.search(r'\bt="s"', attrs)
                if not tm:
                    continue
                vm = re.search(r"<v>(\d+)</v>", body)
                if not vm:
                    continue
                si = int(vm.group(1))
                if si in rewritten_sis:
                    rm = re.search(r'\br="([A-Z]+\d+)"', attrs)
                    coord = rm.group(1) if rm else "?"
                    if coord not in sheet_cells:
                        raise RuntimeError(
                            f"[{class_key}] 姓名共享字符串 si={si} 被非姓名单元格 {sheet_name}!{coord} 引用，需单独处理"
                        )
        encode(parts, part, xml)

    # --- 隐私清理：本地路径 / 作者信息 ---
    wbxml = decode(parts, "xl/workbook.xml")
    wbxml = re.sub(r"<mc:AlternateContent\b.*?</mc:AlternateContent>", "", wbxml, flags=re.S)
    encode(parts, "xl/workbook.xml", wbxml)

    core = decode(parts, "docProps/core.xml")
    core = re.sub(r"<dc:creator>.*?</dc:creator>", "<dc:creator>class-pets fixtures</dc:creator>", core, flags=re.S)
    core = re.sub(r"<cp:lastModifiedBy>.*?</cp:lastModifiedBy>", "<cp:lastModifiedBy>class-pets fixtures</cp:lastModifiedBy>", core, flags=re.S)
    core = re.sub(r"(<dcterms:created[^>]*>).*?(</dcterms:created>)", r"\g<1>2026-01-01T00:00:00Z\g<2>", core, flags=re.S)
    core = re.sub(r"(<dcterms:modified[^>]*>).*?(</dcterms:modified>)", r"\g<1>2026-01-01T00:00:00Z\g<2>", core, flags=re.S)
    encode(parts, "docProps/core.xml", core)
    encode(parts, "docProps/app.xml", make_app_xml(list(sheets.keys())))

    # --- 脱敏后泄漏自检（真实姓名/本地路径不得残留） ---
    text_parts = {n: b.decode("utf-8", errors="ignore") for n, b in parts.items() if n.endswith((".xml", ".rels"))}
    for name, txt in text_parts.items():
        if "absPath" in txt or "C:\\Users" in txt:
            raise RuntimeError(f"[{class_key}] 脱敏后 {name} 仍含本地路径")
    all_sst_texts, _ = parse_si_list(decode(parts, sst_name))
    sst_after = [xml_unescape("".join(T_RE.findall(r))) for r in all_sst_texts]
    sst_after_set = set(sst_after)
    for raw in raw_kind:
        needle = raw.strip()
        if len(needle) >= 2:
            for part_name, txt in text_parts.items():
                if needle in txt:
                    raise RuntimeError(f"[{class_key}] 脱敏后 {part_name} 仍残留真实姓名（长度 {len(needle)}）")
        else:
            if needle in sst_after_set or any(needle == t.strip() for t in sst_after):
                raise RuntimeError(f"[{class_key}] 脱敏后 sharedStrings 仍残留单字符真实姓名")

    persons = []
    for i in range(m.next_idx):
        en_key = m.en_idx.get(i)
        cn_key = m.cn_by_slot.get(i)
        persons.append(
            {
                "index": i,
                "english": m.en_first_raw.get(en_key) if en_key else None,
                "chinese": m.cn_first_raw.get(cn_key) if cn_key else None,
                "fakeEnglish": fake_en[i],
                "fakeChinese": fake_cn[i],
            }
        )
    mapping_doc = {"class": class_key, "persons": persons}

    return {
        "class": class_key,
        "parts": parts,
        "sheet_names": list(sheets.keys()),
        "mapping": mapping_doc,
        "stats": stats,
    }


# ---------------------------------------------------------------------------
# 组装完整工作簿 / 单 sheet 子集
# ---------------------------------------------------------------------------
def build_full_workbook(anon: dict[str, Any]) -> "OrderedDict[str, bytes]":
    parts: "OrderedDict[str, bytes]" = OrderedDict(anon["parts"])
    encode(parts, "docProps/app.xml", make_app_xml(anon["sheet_names"]))
    encode(parts, "xl/workbook.xml", add_full_calc_on_load(decode(parts, "xl/workbook.xml")))
    return parts


def strip_sheet_icons(xml: str) -> str:
    """把 DISPIMG 公式单元格替换为保留样式的空单元格，并移除 drawing 引用。"""

    def cell_repl(m: re.Match) -> str:
        full = m.group(0)
        if "DISPIMG" not in full:
            return full
        attrs = m.group("attrs")
        r = re.search(r'\br="([^"]+)"', attrs)
        s = re.search(r'\bs="([^"]+)"', attrs)
        return f'<c r="{r.group(1)}"' + (f' s="{s.group(1)}"' if s else "") + "/>"

    xml = re.sub(r"<c\b(?P<attrs>[^>]*?)(?:/>|>(?P<body>.*?)</c>)", cell_repl, xml, flags=re.S)
    xml = re.sub(r"<drawing\b[^>]*?/>|<drawing\b[^>]*>\s*</drawing>", "", xml)
    return xml


def _resolve(base_part: str, target: str) -> str:
    """把 rels 里的相对 Target 解析为包内路径。base_part 为 rels 所属 part 的目录。"""
    if target.startswith("/"):
        return target.lstrip("/")
    return posixpath.normpath(posixpath.join(base_part, target))


def build_subset(anon: dict[str, Any], sheet_names: list[str], keep_icons: bool) -> "OrderedDict[str, bytes]":
    src: "OrderedDict[str, bytes]" = anon["parts"]
    all_infos = sheet_part_map(src)
    for n in sheet_names:
        if n not in all_infos:
            raise KeyError(f"sheet {n!r} not found; available={list(all_infos)}")

    wbxml = decode(src, "xl/workbook.xml")
    relsxml = decode(src, "xl/_rels/workbook.xml.rels")
    rels: dict[str, dict[str, str]] = {}
    for tag in REL_RE.findall(relsxml):
        rid = re.search(r'\bId="([^"]+)"', tag).group(1)
        typ = re.search(r'\bType="([^"]+)"', tag).group(1)
        tgt = re.search(r'\bTarget="([^"]+)"', tag).group(1)
        rels[rid] = {"tag": tag, "type": typ, "target": tgt}

    out: "OrderedDict[str, bytes]" = OrderedDict()

    # 1) workbook.xml：只保留选中的 sheet，重写 bookViews，移除 definedNames，开启全量重算
    selected_tags = [all_infos[n]["tag"] for n in sheet_names]
    wbxml = re.sub(r"<sheets>.*?</sheets>", "<sheets>" + "".join(selected_tags) + "</sheets>", wbxml, flags=re.S)
    wbxml = re.sub(
        r"<bookViews>.*?</bookViews>",
        '<bookViews><workbookView xWindow="240" yWindow="120" windowWidth="16000" windowHeight="9000" activeTab="0" firstSheet="0"/></bookViews>',
        wbxml,
        flags=re.S,
    )
    wbxml = re.sub(r"<definedNames>.*?</definedNames>", "", wbxml, flags=re.S)
    wbxml = add_full_calc_on_load(wbxml)
    encode(out, "xl/workbook.xml", wbxml)

    # 2) 需要的 workbook 级关系
    needed_rids: set[str] = {all_infos[n]["rid"] for n in sheet_names}
    for rid, rel in rels.items():
        typ = rel["type"]
        if typ.endswith("/styles") or typ.endswith("/sharedStrings") or typ.endswith("/theme"):
            needed_rids.add(rid)
    if keep_icons:
        for rid, rel in rels.items():
            if "cellImage" in rel["type"] or "cellimage" in rel["type"].lower():
                needed_rids.add(rid)
    kept_rel_tags = [rels[rid]["tag"] for rid in rels if rid in needed_rids]
    rels_head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
    encode(
        out,
        "xl/_rels/workbook.xml.rels",
        rels_head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(kept_rel_tags) + "</Relationships>",
    )

    # 3) 固定资源：styles / sharedStrings / theme
    out["xl/styles.xml"] = src["xl/styles.xml"]
    sst_xml = decode(src, "xl/sharedStrings.xml")
    raw_sis, sis_texts = parse_si_list(sst_xml)
    sst_xml = re.sub(r'(<sst\b[^>]*?)\bcount="\d+"', r'\g<1>count="0"', sst_xml, count=1)
    sst_xml = re.sub(r'(<sst\b[^>]*?)\buniqueCount="\d+"', '\\g<1>uniqueCount="%d"' % len(raw_sis), sst_xml, count=1)
    # count 稍后按子集实际 si 引用数改写
    theme_part = None
    for rid in needed_rids:
        if rels[rid]["type"].endswith("/theme"):
            theme_part = _resolve("xl", rels[rid]["target"])
    if theme_part and theme_part in src:
        out[theme_part] = src[theme_part]
    # 找到 styles / sharedStrings 实际 part 名（正常为 xl/styles.xml / xl/sharedStrings.xml）
    for rid in needed_rids:
        rel = rels[rid]
        if rel["type"].endswith("/styles"):
            p = _resolve("xl", rel["target"])
            if p != "xl/styles.xml" and p in src:
                out[p] = src[p]
        if rel["type"].endswith("/sharedStrings"):
            p = _resolve("xl", rel["target"])
            if p != "xl/sharedStrings.xml" and p in src:
                out[p] = src[p]
    encode(out, "xl/sharedStrings.xml", sst_xml)

    # 4) sheet 本体 + 图标/drawing/cellimages/media
    total_si_refs = 0
    for name in sheet_names:
        info = all_infos[name]
        sheet_part = info["part"]
        sheet_xml = decode(src, sheet_part)
        if not keep_icons:
            sheet_xml = strip_sheet_icons(sheet_xml)
        total_si_refs += len(re.findall(r'<c\b[^>]*?\bt="s"[^>]*>', sheet_xml))
        encode(out, sheet_part, sheet_xml)

        if not keep_icons:
            continue

        # sheet rels → drawing
        sheet_dir = posixpath.dirname(sheet_part)
        sheet_rels_part = f"{sheet_dir}/_rels/{posixpath.basename(sheet_part)}.rels"
        if sheet_rels_part in src:
            out[sheet_rels_part] = src[sheet_rels_part]
            for rtag in REL_RE.findall(decode(src, sheet_rels_part)):
                rtgt = re.search(r'\bTarget="([^"]+)"', rtag).group(1)
                dpart = _resolve(sheet_dir, rtgt)
                if dpart not in src:
                    raise RuntimeError(f"missing drawing part {dpart}")
                out[dpart] = src[dpart]
                d_dir = posixpath.dirname(dpart)
                d_rels = f"{d_dir}/_rels/{posixpath.basename(dpart)}.rels"
                if d_rels in src:
                    out[d_rels] = src[d_rels]
                    for drtag in REL_RE.findall(decode(src, d_rels)):
                        dtgt = re.search(r'\bTarget="([^"]+)"', drtag).group(1)
                        mpart = _resolve(d_dir, dtgt)
                        if mpart in src:
                            out[mpart] = src[mpart]

    if keep_icons:
        for rid in needed_rids:
            rel = rels[rid]
            if not ("cellImage" in rel["type"] or "cellimage" in rel["type"].lower()):
                continue
            ci_part = _resolve("xl", rel["target"])
            if ci_part not in src:
                raise RuntimeError(f"missing cellimages part {ci_part}")
            out[ci_part] = src[ci_part]
            ci_dir = "xl"
            ci_rels = f"{ci_dir}/_rels/{ci_part.split('/')[-1]}.rels"
            if ci_rels in src:
                out[ci_rels] = src[ci_rels]
                for crtag in REL_RE.findall(decode(src, ci_rels)):
                    ctgt = re.search(r'\bTarget="([^"]+)"', crtag).group(1)
                    mpart = _resolve(ci_dir, ctgt)
                    if mpart not in src:
                        raise RuntimeError(f"missing cellimages media {mpart}")
                    out[mpart] = src[mpart]

    # sharedStrings count 改为本子集实际引用数
    sst_final = decode(out, "xl/sharedStrings.xml")
    sst_final = re.sub(r'(<sst\b[^>]*?)\bcount="\d+"', rf'\g<1>count="{total_si_refs}"', sst_final, count=1)
    encode(out, "xl/sharedStrings.xml", sst_final)

    # 5) docProps
    out["docProps/core.xml"] = src["docProps/core.xml"]
    if "docProps/custom.xml" in src:
        out["docProps/custom.xml"] = src["docProps/custom.xml"]
    encode(out, "docProps/app.xml", make_app_xml(sheet_names))

    # 6) 根 rels 与 [Content_Types].xml
    out["_rels/.rels"] = src["_rels/.rels"]
    ct = decode(src, "[Content_Types].xml")
    defaults = DEFAULT_RE.findall(ct)
    overrides = []
    for tag in OVERRIDE_RE.findall(ct):
        pn = xml_unescape(re.search(r'\bPartName="([^"]+)"', tag).group(1)).lstrip("/")
        if pn in out:
            overrides.append(tag)
    ct_head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
    encode(
        out,
        "[Content_Types].xml",
        ct_head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + "".join(defaults) + "".join(overrides) + "</Types>",
    )

    # 7) 校验：所有内部关系目标都存在
    for pname in list(out.keys()):
        if pname.endswith(".rels"):
            rels_owner_dir = posixpath.dirname(posixpath.dirname(pname))  # _rels/x.rels → owner dir
            for rtag in REL_RE.findall(decode(out, pname)):
                if 'TargetMode="External"' in rtag:
                    continue
                tgt = re.search(r'\bTarget="([^"]+)"', rtag).group(1)
                resolved = _resolve(rels_owner_dir, tgt)
                if resolved not in out:
                    raise RuntimeError(f"dangling relationship in {pname}: {tgt} → {resolved}")
    # 内容类型覆写完整性：每个非 rels 的 xml part 要么有 Override，要么有 Default xml
    override_parts = {xml_unescape(re.search(r'\bPartName="([^"]+)"', t).group(1)).lstrip("/") for t in overrides}
    for pname in out:
        if pname.endswith(".xml") and pname != "[Content_Types].xml" and pname not in override_parts and pname != "docProps/custom.xml":
            raise RuntimeError(f"missing content-type override for {pname}")
    return out


# ---------------------------------------------------------------------------
# 合成 edge fixture（基于 ruixue-l16-single.xlsx）
# ---------------------------------------------------------------------------
def _sheet_cell_re(ref: str) -> re.Pattern:
    return re.compile(r'<c\b(?P<attrs>[^>]*?\br="' + re.escape(ref) + r'"[^>]*?)(?:/>|>(?P<body>.*?)</c>)', re.S)


def set_cell_value(parts: "OrderedDict[str, bytes]", sheet_part: str, ref: str, new_value: Any, new_style: int | None = None) -> None:
    xml = decode(parts, sheet_part)
    m = _sheet_cell_re(ref).search(xml)
    if not m:
        raise RuntimeError(f"cell {ref} not found in {sheet_part}")
    attrs = m.group("attrs")
    attrs = re.sub(r'\s+t="[^"]*"', "", attrs)
    attrs = re.sub(r'\s+cm="[^"]*"', "", attrs)
    attrs = re.sub(r'\s+vm="[^"]*"', "", attrs)
    if new_style is not None:
        attrs = re.sub(r'\s+s="[^"]*"', "", attrs) + f' s="{new_style}"'
    if isinstance(new_value, (int, float)) and not isinstance(new_value, bool):
        body = f"<v>{new_value}</v>"
    else:
        attrs += ' t="inlineStr"'
        body = f"<is><t>{xml_escape_text(str(new_value))}</t></is>"
    xml = xml[: m.start()] + f"<c{attrs}>{body}</c>" + xml[m.end() :]
    encode(parts, sheet_part, xml)


def apply_static_fill_and_value(parts: "OrderedDict[str, bytes]", sheet_part: str, ref: str, new_value: Any, rgb: str = "FFFFC7CE") -> None:
    """给单元格加静态实心填充并改值（保留 CF 与其它样式）。"""
    styles = decode(parts, "xl/styles.xml")
    fm = re.search(r'<fills count="(\d+)">(.*?)</fills>', styles, re.S)
    if not fm:
        raise RuntimeError("styles.xml: <fills> not found")
    fill_count = int(fm.group(1))
    fills_body = fm.group(2)
    fill_tags = re.findall(r"<fill>.*?</fill>", fills_body, re.S)
    rgb6 = rgb[-6:].upper()
    fill_idx = None
    for i, tag in enumerate(fill_tags):
        if "solid" in tag and re.search(r'rgb="(?:[0-9A-Fa-f]{2})?' + rgb6 + r'"', tag):
            fill_idx = i
            break
    if fill_idx is None:
        new_fill = f'<fill><patternFill patternType="solid"><fgColor rgb="{rgb}"/><bgColor indexed="64"/></patternFill></fill>'
        fills_body = fills_body + new_fill
        fill_idx = fill_count
        fill_count += 1
        styles = styles[: fm.start()] + f'<fills count="{fill_count}">{fills_body}</fills>' + styles[fm.end() :]

    xm = re.search(r'<cellXfs count="(\d+)">(.*?)</cellXfs>', styles, re.S)
    if not xm:
        raise RuntimeError("styles.xml: <cellXfs> not found")
    xf_count = int(xm.group(1))
    xfs_body = xm.group(2)
    xf_tags = re.findall(r"<xf\b[^>]*?/>|<xf\b[^>]*>.*?</xf>", xfs_body, re.S)

    # 当前单元格的 s
    sheet_xml = decode(parts, sheet_part)
    cm = _sheet_cell_re(ref).search(sheet_xml)
    if not cm:
        raise RuntimeError(f"cell {ref} not found")
    sm = re.search(r'\bs="(\d+)"', cm.group("attrs"))
    cur_s = int(sm.group(1)) if sm else 0
    xf = xf_tags[cur_s]
    new_xf = re.sub(r'\s+fillId="[^"]*"', "", xf)
    new_xf = re.sub(r'\s+applyFill="[^"]*"', "", new_xf)
    if new_xf.endswith("/>"):
        new_xf = new_xf[:-2] + f' fillId="{fill_idx}" applyFill="1"/>'
    else:
        gt = new_xf.index(">")
        new_xf = new_xf[:gt] + f' fillId="{fill_idx}" applyFill="1"' + new_xf[gt:]
    new_s = xf_count
    xfs_body2 = xfs_body + new_xf
    styles = styles[: xm.start()] + f'<cellXfs count="{xf_count + 1}">{xfs_body2}</cellXfs>' + styles[xm.end() :]
    encode(parts, "xl/styles.xml", styles)
    set_cell_value(parts, sheet_part, ref, new_value, new_style=new_s)


def make_edge_fixtures(single_path: Path) -> dict[str, Any]:
    """从 ruixue-l16-single.xlsx 合成两个 edge fixture，返回定位信息（不含真实姓名）。"""
    base_parts = read_parts(single_path)
    sheets = sheet_part_map(base_parts)
    sheet_name = next(iter(sheets))
    sheet_part = sheets[sheet_name]["part"]
    plan = fr.get_plan(str(single_path), sheet_name)
    cols = plan["columns"]
    reading_col = next((c for c in cols if c["headerNormalized"].startswith("reading")), None)
    irregular_col = next((c for c in cols if c["policy"] == "dictation_irregular"), None)
    oral_col = next((c for c in cols if c["policy"] == "oral_days"), None)
    if not (reading_col and irregular_col and oral_col):
        raise RuntimeError("edge fixture: 无法定位 Reading / 不规则默写 / 口语打卡 列")

    def cell_raw(row: dict[str, Any], col: dict[str, Any]) -> Any:
        for c in row["cells"]:
            if c["column"] == col["letter"]:
                return c["raw"]
        return None

    # 1) Reading 未完成→100：选第一条 Reading=未完成 且 不规则默写数值 < 100 的可见学生行
    reading_target = None
    for row in plan["visibleRows"]:
        if cell_raw(row, reading_col) == "未完成":
            irr = cell_raw(row, irregular_col)
            if isinstance(irr, (int, float)) and irr < 100:
                reading_target = row
                break
    if reading_target is None:
        raise RuntimeError("edge fixture: 未找到 Reading=未完成 且 不规则<100 的学生")

    p1: "OrderedDict[str, bytes]" = OrderedDict((k, bytes(v)) for k, v in base_parts.items())
    set_cell_value(p1, sheet_part, f"{reading_col['letter']}{reading_target['row']}", 100)
    reading_out = FIXTURES_DIR / "ruixue-l16-edge-reading-100.xlsx"
    write_parts(reading_out, p1)

    # 2) 口语 6 天→5 天 + 红色实心填充：选口语=6 的可见学生行（唯一）
    oral_target = next((row for row in plan["visibleRows"] if cell_raw(row, oral_col) == 6), None)
    if oral_target is None:
        raise RuntimeError("edge fixture: 未找到口语=6 的学生")
    p2: "OrderedDict[str, bytes]" = OrderedDict((k, bytes(v)) for k, v in base_parts.items())
    apply_static_fill_and_value(p2, sheet_part, f"{oral_col['letter']}{oral_target['row']}", 5, rgb="FFFFC7CE")
    oral_out = FIXTURES_DIR / "ruixue-l16-edge-oral-red.xlsx"
    write_parts(oral_out, p2)

    return {
        "reading": {
            "file": reading_out.name,
            "student": reading_target["student"],
            "row": reading_target["row"],
            "column": reading_col["letter"],
            "from": "未完成",
            "to": 100,
        },
        "oralRed": {
            "file": oral_out.name,
            "student": oral_target["student"],
            "row": oral_target["row"],
            "column": oral_col["letter"],
            "from": {"days": 6, "color": None},
            "to": {"days": 5, "color": "red", "fill": "FFFFC7CE"},
        },
    }


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------
def resolve_sources(args) -> dict[str, Path]:
    base = Path(args.source_dir) if args.source_dir else Path(tempfile.gettempdir()) / "opencode" / "openchamber"
    out: dict[str, Path] = {}
    for key, dirname in CLASS_DIRS.items():
        explicit = getattr(args, key)
        if explicit:
            p = Path(explicit)
        else:
            d = base / dirname
            xs = sorted(d.glob("*.xlsx")) if d.is_dir() else []
            if not xs:
                raise FileNotFoundError(
                    f"未找到 {key} 的真实工作簿（{d}/*.xlsx）。请用 --{key} <path> 或 --source-dir 指定。"
                )
            p = xs[0]
        if not p.is_file():
            raise FileNotFoundError(f"{key} 源文件不存在: {p}")
        if REPO_ROOT.resolve() in p.resolve().parents:
            raise RuntimeError(f"源文件不能位于仓库内: {p}")
        out[key] = p
    return out


def main(argv: list[str] | None = None) -> int:
    global FIXTURES_DIR
    ap = argparse.ArgumentParser(description="生成脱敏反馈表 fixture（真实文件只读，不复制进仓库）")
    ap.add_argument("--haoxue", help="好学 WX5 真实 xlsx 路径")
    ap.add_argument("--jingxue", help="精学 WX86 真实 xlsx 路径")
    ap.add_argument("--ruixue", help="睿学 WX7 真实 xlsx 路径")
    ap.add_argument("--source-dir", help="真实文件上级目录（默认 %%TEMP%%/opencode/openchamber）")
    ap.add_argument("--fixtures-dir", default=str(FIXTURES_DIR), help="输出 fixtures/feedback 目录")
    ap.add_argument("--mapping-dir", default=str(Path(tempfile.gettempdir()) / "class-pets-fixture-mapping"), help="假名映射表输出目录（临时目录，禁止在仓库内）")
    ap.add_argument("--skip-golden", action="store_true", help="只生成 xlsx，不调用 generate_golden.py")
    args = ap.parse_args(argv)

    FIXTURES_DIR = Path(args.fixtures_dir).resolve()
    mapping_dir = Path(args.mapping_dir).resolve()
    if REPO_ROOT.resolve() in mapping_dir.parents or mapping_dir == REPO_ROOT.resolve():
        raise RuntimeError("--mapping-dir 不能在仓库内（映射表含真实姓名，只允许放临时目录）")

    src = resolve_sources(args)
    log("== 读取真实工作簿（只读） ==")
    for k, p in src.items():
        log(f"  {k}: {p.name} · {p.stat().st_size:,} bytes")

    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    anon: dict[str, dict[str, Any]] = {}
    for k in ("haoxue", "jingxue", "ruixue"):
        anon[k] = anonymize_workbook(src[k], k)
        st = anon[k]["stats"]
        log(
            f"  脱敏 {k}: persons={st['persons']} en={st['englishNames']} cn={st['chineseNames']} "
            f"strayCells={st['strayCells']} siRewritten={st['siRewritten']} inlineRewritten={st['inlineRewritten']}"
        )

    # 映射表只写临时目录
    mapping_dir.mkdir(parents=True, exist_ok=True)
    for k in ("haoxue", "jingxue", "ruixue"):
        mp = mapping_dir / f"mapping-{k}.json"
        mp.write_text(json.dumps(anon[k]["mapping"], ensure_ascii=False, indent=2), encoding="utf-8")

    # 生成 fixtures
    outputs: "OrderedDict[str, OrderedDict[str, bytes]]" = OrderedDict()
    outputs["haoxue-multi.xlsx"] = build_full_workbook(anon["haoxue"])
    outputs["haoxue-l16.xlsx"] = build_subset(anon["haoxue"], ["16"], keep_icons=True)
    outputs["haoxue-l15.xlsx"] = build_subset(anon["haoxue"], ["15"], keep_icons=False)
    outputs["haoxue-l1.xlsx"] = build_subset(anon["haoxue"], ["1"], keep_icons=False)
    outputs["jingxue-l16.xlsx"] = build_subset(anon["jingxue"], ["16"], keep_icons=True)
    outputs["ruixue-l16.xlsx"] = build_subset(anon["ruixue"], ["16"], keep_icons=True)
    outputs["ruixue-l16-single.xlsx"] = build_subset(anon["ruixue"], ["16"], keep_icons=False)

    log("== 写出 fixtures/feedback ==")
    total = 0
    for fname, parts in outputs.items():
        out_path = FIXTURES_DIR / fname
        write_parts(out_path, parts)
        sz = out_path.stat().st_size
        total += sz
        log(f"  {fname:36s} {sz:>9,} bytes  ({sz / 1024:.0f} KB)")

    # edge fixtures 基于 ruixue-l16-single.xlsx
    edge_info = make_edge_fixtures(FIXTURES_DIR / "ruixue-l16-single.xlsx")
    for key in ("reading", "oralRed"):
        out_path = FIXTURES_DIR / edge_info[key]["file"]
        sz = out_path.stat().st_size
        total += sz
        log(f"  {out_path.name:36s} {sz:>9,} bytes  ({sz / 1024:.0f} KB)")

    log(f"  小计: {total:,} bytes ({total / 1024 / 1024:.2f} MB)")
    log(f"== 假名映射表（含真实姓名，仅临时目录）: {mapping_dir} ==")

    # 写 edge 定位信息到临时目录，供 generate_golden 使用（不入库）
    meta_path = mapping_dir / "edge-targets.json"
    meta_path.write_text(json.dumps(edge_info, ensure_ascii=False, indent=2), encoding="utf-8")

    if not args.skip_golden:
        import generate_golden

        log("== 生成黄金 JSON 并断言核对 ==")
        rc = generate_golden.generate_all(fixtures_dir=FIXTURES_DIR, golden_dir=GOLDEN_DIR, edge_targets=edge_info)
        if rc != 0:
            return rc
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
