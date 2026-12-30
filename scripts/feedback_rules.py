#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""班级宠物 · 反馈表计分规则参考实现（Python oracle，仅用于 T0.4/T0.6 黄金数据与 fixture 自检）。

口径来源：C:/Users/Yong Liu/.opencode/plan/class-pets-engineering-checklist.md 的 6.3 / 9.2 / 9.3（最终口径）。
本模块只依赖标准库 + openpyxl（读取 xlsx 网格/隐藏行/静态填充）与 raw XML（条件格式 + dxf），
不参与前端构建；前端 apps/web/src/lib/xlsx 的正式实现见后续任务 T2.4a/b/c。

规则 key（effectsSummary / ruleTotals / golden JSON 统一使用）：
    PRACTICE_FULL     练习满分        +1   rule.practice_full
    WORD_FAIL         单词默写不合格  -1   rule.dict_word_fail
    IRREGULAR_FAIL    不规则默写不合格 -1  rule.dict_irregular_fail
    HOMEWORK_MISSING  未完成作业      -1   rule.homework_missing
    ORAL_PASS         打卡达标        +1   rule.oral_pass
    ORAL_FULL         打卡全勤        +2   rule.oral_full
    ORAL_MISS         打卡未达标      -1   rule.oral_miss
    RECITE_DONE       按时完成背诵    +1   rule.recite_done
    LATE              上课迟到        -1   rule.late
"""
from __future__ import annotations

import re
import unicodedata
import warnings
import zipfile
import xml.etree.ElementTree as ET
from collections import OrderedDict, defaultdict
from typing import Any

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter, column_index_from_string, range_boundaries

# ---------------------------------------------------------------------------
# 规则库（仅导入会自动触发的 9 条；其余 6 条仅手动）
# ---------------------------------------------------------------------------
RULES: list[tuple[str, str, str, int]] = [
    ("PRACTICE_FULL", "rule.practice_full", "练习满分", 1),
    ("WORD_FAIL", "rule.dict_word_fail", "单词默写不合格", -1),
    ("IRREGULAR_FAIL", "rule.dict_irregular_fail", "不规则默写不合格", -1),
    ("HOMEWORK_MISSING", "rule.homework_missing", "未完成作业", -1),
    ("ORAL_PASS", "rule.oral_pass", "打卡达标", 1),
    ("ORAL_FULL", "rule.oral_full", "打卡全勤", 2),
    ("ORAL_MISS", "rule.oral_miss", "打卡未达标", -1),
    ("RECITE_DONE", "rule.recite_done", "按时完成背诵", 1),
    ("LATE", "rule.late", "上课迟到", -1),
]
RULE_KEYS = [r[0] for r in RULES]
RULE_IDS = {r[0]: r[1] for r in RULES}
RULE_NAMES = {r[0]: r[2] for r in RULES}
RULE_POINTS = {r[0]: r[3] for r in RULES}

DONE_MARKS = {"✅", "√", "✓", "☑"}
MISSING_WORDS = {"未完成", "未按时完成"}
NEUTRAL_MARKS = {"", "/", "—", "–", "-", "n/a", "na"}
NAME_HEADERS = {"英文名", "姓名", "学生", "name", "englishname"}
CLASSROOM_PREFIXES = ("专注力", "互动", "坐姿", "纪律", "卫生")
STOP_ROW_WORDS = {"合计", "统计", "平均", "备注"}

_M_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_NS = {"m": _M_NS, "r": _R_NS}

# 颜色分类（清单 9.3）
KNOWN_RED = {"FFC7CE", "FF0000", "C00000"}
KNOWN_GREEN = {"C6EFCE", "00B050", "92D050"}


# ---------------------------------------------------------------------------
# 文本 / 数值 / 颜色基础
# ---------------------------------------------------------------------------
def nfkc(v: Any) -> str:
    if v is None:
        return ""
    return unicodedata.normalize("NFKC", str(v))


def norm_header(v: Any) -> str:
    """表头规范化：NFKC → 去所有空白/换行 → 小写（保留括号内容）。"""
    return re.sub(r"\s+", "", nfkc(v)).lower()


def norm_value(v: Any) -> str:
    """值规范化（用于比较）：NFKC → 去首尾空白 → 压缩连续空白 → 去掉全部空白。"""
    s = re.sub(r"\s+", " ", nfkc(v)).strip()
    return re.sub(r"\s+", "", s)


def parse_num(v: Any) -> float | None:
    """数值或数值字符串（支持 '100分'、'97.5'）→ float；其余 None。"""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    t = re.sub(r"\s+", "", nfkc(v)).strip()
    m = re.fullmatch(r"([+-]?\d+(?:\.\d+)?)分?", t)
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def classify_color(rgb: str | None) -> str:
    """返回 'red' | 'green' | 'other' | 'none'。rgb 可为 ARGB 或 RGB。"""
    if not rgb:
        return "none"
    h = str(rgb).strip().upper().lstrip("#")
    if len(h) == 8:
        h = h[-6:]
    if len(h) != 6 or not re.fullmatch(r"[0-9A-F]{6}", h):
        return "none"
    if h in KNOWN_RED:
        return "red"
    if h in KNOWN_GREEN:
        return "green"
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    if r >= 150 and r >= 1.25 * g and r >= 1.25 * b:
        return "red"
    if g >= 130 and g >= 1.15 * r and g >= 1.15 * b:
        return "green"
    # 纯色纯红/纯绿边界（如 00B050 已在已知表；相近色）
    return "other"


def cell_static_fill_hex(cell) -> str | None:
    """openpyxl 单元格的静态实心填充 fgColor rgb（6 位）；无 / theme / indexed → None。"""
    f = getattr(cell, "fill", None)
    if f is None or f.fill_type != "solid":
        return None
    fg = getattr(f, "fgColor", None)
    if fg is None or getattr(fg, "type", None) != "rgb":
        return None
    rgb = fg.rgb
    if not isinstance(rgb, str):
        return None
    rgb = rgb.upper().lstrip("#")
    if len(rgb) == 8:
        rgb = rgb[-6:]
    return rgb if re.fullmatch(r"[0-9A-F]{6}", rgb) else None


# ---------------------------------------------------------------------------
# Raw XML：条件格式 + dxf + 工作表路径
# ---------------------------------------------------------------------------
def load_style_info(path: str) -> dict[str, Any]:
    """读取 styles.xml 的 dxfs 填充色与各 sheet 的 conditionalFormatting 规则。"""
    with zipfile.ZipFile(path) as z:
        styles = ET.fromstring(z.read("xl/styles.xml"))
        dxf_colors: list[str | None] = []
        dxfs_el = styles.find("m:dxfs", _NS)
        if dxfs_el is not None:
            for dx in dxfs_el.findall("m:dxf", _NS):
                col = None
                pf = dx.find("m:fill/m:patternFill", _NS)
                if pf is not None and pf.get("patternType") == "solid":
                    fg = pf.find("m:fgColor", _NS)
                    bg = pf.find("m:bgColor", _NS)
                    # Excel dxf 实心填充惯例：bgColor 为底色；WPS 两种写法都有
                    for c in (bg, fg):
                        if c is not None and c.get("rgb"):
                            col = c.get("rgb")
                            break
                dxf_colors.append(col)

        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        relmap = {rel.get("Id"): rel.get("Target") for rel in rels}
        sheet_parts: "OrderedDict[str, str]" = OrderedDict()
        for s in wb.find("m:sheets", _NS):
            rid = s.get("{%s}id" % _R_NS)
            tgt = relmap[rid]
            part = tgt.lstrip("/")
            if not part.startswith("xl/"):
                part = "xl/" + part
            sheet_parts[s.get("name")] = part

        cf_by_sheet: dict[str, list[dict[str, Any]]] = {}
        for name, part in sheet_parts.items():
            root = ET.fromstring(z.read(part))
            rules: list[dict[str, Any]] = []
            for cf_el in root.findall("m:conditionalFormatting", _NS):
                sqref = cf_el.get("sqref", "")
                for idx, rule in enumerate(cf_el.findall("m:cfRule", _NS)):
                    dxf_id = rule.get("dxfId")
                    formulas = [f.text or "" for f in rule.findall("m:formula", _NS)]
                    rules.append(
                        {
                            "sqref": sqref,
                            "type": rule.get("type"),
                            "operator": rule.get("operator"),
                            "formula": formulas,
                            "dxfId": int(dxf_id) if dxf_id is not None else None,
                            "priority": int(rule.get("priority") or 0),
                            "order": idx,
                        }
                    )
            cf_by_sheet[name] = rules
    return {"dxf_colors": dxf_colors, "cf": cf_by_sheet}


def _parse_sqref(sqref: str) -> list[tuple[int, int, int, int]]:
    out = []
    for rng in sqref.split():
        try:
            out.append(range_boundaries(rng))
        except Exception:
            continue
    return out


def _rule_matches_cell(rule: dict[str, Any], col_idx: int, row_idx: int, value: Any) -> bool:
    if rule.get("type") != "cellIs" or not rule.get("formula"):
        return False
    if not any(c1 <= col_idx <= c2 and r1 <= row_idx <= r2 for (c1, r1, c2, r2) in _parse_sqref(rule["sqref"])):
        return False
    f_raw = str(rule["formula"][0]).strip()
    op = rule.get("operator")
    if len(f_raw) >= 2 and f_raw[0] == '"' and f_raw[-1] == '"':
        if parse_num(value) is not None:
            return False
        sval, lit = norm_value(value), norm_value(f_raw[1:-1])
        if op == "equal":
            return sval == lit
        if op == "notEqual":
            return sval != lit
        return False
    f = parse_num(f_raw)
    v = parse_num(value)
    if f is None or v is None:
        return False
    if op == "lessThan":
        return v < f
    if op == "lessThanOrEqual":
        return v <= f
    if op == "greaterThan":
        return v > f
    if op == "greaterThanOrEqual":
        return v >= f
    if op == "equal":
        return v == f
    if op == "notEqual":
        return v != f
    return False


def resolve_oral_color(cell, value: Any, style_info: dict[str, Any], sheet_name: str) -> tuple[str | None, str, str | None]:
    """口语列颜色：静态红/绿 → 条件格式红/绿（按 priority）→ 无色。返回 (color, source, hex)。"""
    static_hex = cell_static_fill_hex(cell)
    sc = classify_color(static_hex)
    if sc in ("red", "green"):
        return sc, "static", static_hex
    rules = [r for r in style_info["cf"].get(sheet_name, []) if r["type"] == "cellIs" and r["dxfId"] is not None]
    rules.sort(key=lambda r: (r["priority"] if r["priority"] > 0 else 1 << 30, r["order"]))
    dxfs = style_info["dxf_colors"]
    for r in rules:
        if _rule_matches_cell(r, cell.column, cell.row, value):
            hexc = dxfs[r["dxfId"]] if 0 <= r["dxfId"] < len(dxfs) else None
            c = classify_color(hexc)
            if c in ("red", "green"):
                return c, "conditional", hexc
            # 蓝斑马纹 / 仅字体色的 dxf 不是口语语义色：继续找下一条红/绿规则
    return None, "none", None


# ---------------------------------------------------------------------------
# 表头 / 布局
# ---------------------------------------------------------------------------
def classify_policy(header_raw: Any) -> str:
    """列策略识别（6.3，按优先级）。未知非空项目列在数据区内默认 practice（向导里才需人工确认）。"""
    n = norm_header(header_raw)
    if not n:
        return "ignore"
    if n.startswith("出勤"):
        return "attendance"
    if n.startswith(CLASSROOM_PREFIXES):
        return "classroom_record"
    if n.startswith("单词默写"):
        return "dictation_word"
    if n.startswith("不规则默写"):
        return "dictation_irregular"
    if n.startswith("课文背诵"):
        return "recitation"
    if n.startswith("词汇抄写"):
        return "copy"
    if "口语打卡" in n:
        return "oral_days"
    return "practice"


def _merged_lookup(ws):
    """返回 (r,c) -> 合并区左上角值 的取值函数。"""
    top_left: dict[tuple[int, int], Any] = {}
    for mr in ws.merged_cells.ranges:
        top_left[(mr.min_row, mr.min_col)] = ws.cell(mr.min_row, mr.min_col).value
    spans = [(mr.min_row, mr.min_col, mr.max_row, mr.max_col) for mr in ws.merged_cells.ranges]

    def get(r: int, c: int) -> Any:
        if (r, c) in top_left:
            return top_left[(r, c)]
        for (r1, c1, r2, c2) in spans:
            if r1 <= r <= r2 and c1 <= c <= c2:
                return top_left.get((r1, c1))
        return ws.cell(r, c).value

    return get


def detect_sheet_layout(ws) -> dict[str, Any] | None:
    """定位标题/表头/名称列/项目列/学生行。非候选 sheet（无名称表头）返回 None。"""
    max_row, max_col = ws.max_row, ws.max_column
    get_val = _merged_lookup(ws)

    # 名称表头行
    header_row = None
    name_cols: list[int] = []
    for r in range(1, min(10, max_row) + 1):
        cols = [c for c in range(1, max_col + 1) if norm_header(get_val(r, c)) in NAME_HEADERS]
        if cols:
            header_row, name_cols = r, cols
            break

    # 标题（第 1-2 行含 学情反馈 / Lesson / 反馈表 的字符串）
    title = ""
    for r in (1, 2):
        for c in range(1, max_col + 1):
            v = get_val(r, c)
            if isinstance(v, str) and ("学情反馈" in v or "Lesson" in v or "反馈表" in v):
                title = v.strip()
                break
        if title:
            break
    if not title:
        for r in (1, 2):
            for c in range(1, max_col + 1):
                v = get_val(r, c)
                if isinstance(v, str) and v.strip():
                    title = v.strip()
                    break
            if title:
                break

    if header_row is None:
        return {"headerRow": None, "title": title, "isCandidate": False}

    # 主名称列：最左侧“下方有非空文本数据”的名称表头候选列；其右侧同名候选列 = 重复英文名列。
    # 注意不能简单取“数据最多的候选列”：真实文件好学 sheet 6 的右侧重复英文名列多出一条跟补姓名，
    # 计数会反超主列，从而把主列误判成右列（见 docs/spikes/real-workbooks.md）。
    def data_count(col: int) -> int:
        n = 0
        for r in range(header_row + 1, max_row + 1):
            v = ws.cell(r, col).value
            if isinstance(v, str) and v.strip():
                n += 1
        return n

    with_data = [c for c in name_cols if data_count(c) > 0]
    main_col = with_data[0] if with_data else name_cols[0]
    right_cols = [c for c in name_cols if c > main_col]

    cn_col = None
    seq_col = None
    for c in range(1, max_col + 1):
        nh = norm_header(get_val(header_row, c))
        if cn_col is None and nh.startswith("中文名"):
            cn_col = c
        if seq_col is None and nh == "序号":
            seq_col = c

    # 项目名行：首个含 出勤 / 课堂表现列 / 口语打卡 的行
    project_row = None
    for r in range(header_row + 1, min(12, max_row) + 1):
        for c in range(1, max_col + 1):
            nh = norm_header(get_val(r, c))
            if not nh:
                continue
            if nh.startswith("出勤") or nh.startswith(CLASSROOM_PREFIXES) or "口语打卡" in nh:
                project_row = r
                break
        if project_row:
            break
    if project_row is None:
        project_row = header_row + 2

    data_start = project_row + 2
    data_end_search = max_row  # 扫描到表尾，兼容跟补行/追加行

    # 学生行：主名称列非空；连续 2 行主名称为空 / 备注行 / 【 停止
    student_rows: list[int] = []
    blank_streak = 0
    last_student_row = None
    for r in range(data_start, data_end_search + 1):
        mv = ws.cell(r, main_col).value
        if isinstance(mv, str):
            s = mv.strip()
            if s.startswith("【") or s in STOP_ROW_WORDS:
                break
            if s:
                student_rows.append(r)
                last_student_row = r
                blank_streak = 0
                continue
        blank_streak += 1
        if blank_streak >= 2 and last_student_row is not None:
            break

    # 项目列范围
    right_min = min(right_cols) if right_cols else None
    start_col = None
    for c in range(1, (right_min if right_min else max_col) + 1):
        if norm_header(get_val(project_row, c)).startswith("出勤"):
            start_col = c
            break
    if start_col is None:
        occupied = [c for c in [main_col, cn_col, seq_col] + right_cols if c]
        start_col = (max(occupied) if occupied else 0) + 1
    if right_min is not None:
        end_col = right_min - 1
    else:
        end_col = start_col - 1
        for c in range(start_col, max_col + 1):
            if norm_header(get_val(project_row, c)):
                end_col = c

    columns: list[dict[str, Any]] = []
    for c in range(start_col, end_col + 1):
        raw_header = get_val(project_row, c)
        raw_header = raw_header if isinstance(raw_header, str) else ("" if raw_header is None else str(raw_header))
        if not raw_header.strip():
            continue
        hint = get_val(project_row + 1, c)
        columns.append(
            {
                "letter": get_column_letter(c),
                "index": c,
                "header": raw_header.strip(),
                "headerNormalized": norm_header(raw_header),
                "hint": hint.strip() if isinstance(hint, str) else ("" if hint is None else str(hint)),
                "policy": classify_policy(raw_header),
            }
        )

    # 标题解析
    m = re.search(r"lesson\s*(\d+)", title, re.IGNORECASE)
    title_lesson = int(m.group(1)) if m else None
    sheet_lesson = int(ws.title.strip()) if re.fullmatch(r"\d+", str(ws.title).strip()) else None
    lesson_no = title_lesson if title_lesson is not None else sheet_lesson
    source = "title" if title_lesson is not None else ("sheetName" if sheet_lesson is not None else None)
    conflict = title_lesson is not None and sheet_lesson is not None and title_lesson != sheet_lesson

    template_like = norm_header(ws.title) in {"模板", "说明", "说明页", "template", "template页"}

    return {
        # 结构完整但名为 模板/说明 的 sheet 不作为默认候选（清单 9.2）
        "isCandidate": not template_like,
        "isTemplateLike": template_like,
        "headerRow": header_row,
        "title": title,
        "projectRow": project_row,
        "dataStartRow": data_start,
        "studentRows": student_rows,
        "mainNameCol": main_col,
        "rightNameCols": right_cols,
        "chineseNameCol": cn_col,
        "seqCol": seq_col,
        "projectColStart": start_col,
        "projectColEnd": end_col,
        "columns": columns,
        "titleLessonNo": title_lesson,
        "sheetNameLessonNo": sheet_lesson,
        "lessonNo": lesson_no,
        "lessonNoSource": source,
        "lessonNoConflict": conflict,
    }


# ---------------------------------------------------------------------------
# 单元格 → 规则触发
# ---------------------------------------------------------------------------
def _unknown(out: dict[str, Any], value: Any) -> None:
    out["label"] = "unknown"
    out["warnings"].append(f"未知值: {value!r}")


def classify_cell(policy: str, cell, value: Any, style_info: dict[str, Any], sheet_name: str) -> dict[str, Any]:
    out: dict[str, Any] = {"triggers": [], "raw": value, "warnings": [], "label": "", "policy": policy}
    t = norm_value(value)
    num = parse_num(value)

    if policy == "classroom_record":
        out["label"] = "record"
        return out

    if policy == "attendance":
        if t == "":
            out["label"] = "blank"
        elif t == "迟到":
            out["triggers"].append("LATE")
            out["label"] = "late"
        elif t in DONE_MARKS:
            out["label"] = "present"
        elif t in {"跟补", "调课", "请假", "缺勤", "网课", "迟到未完成"}:
            if t == "迟到未完成":
                out["triggers"].append("LATE")
                out["label"] = "late"
            else:
                out["label"] = "neutral"
        else:
            _unknown(out, value)
        return out

    if policy in ("dictation_word", "dictation_irregular"):
        fail = "WORD_FAIL" if policy == "dictation_word" else "IRREGULAR_FAIL"
        if t == "":
            out["label"] = "blank"
        elif t in MISSING_WORDS or t == "加油":
            out["triggers"].append(fail)
            out["label"] = "fail"
        elif t == "迟到未完成":
            out["triggers"].extend([fail, "LATE"])
            out["label"] = "late_not_done"
        elif t == "迟到":
            out["triggers"].append("LATE")
            out["label"] = "late"
        elif num is not None:
            if num >= 100:
                out["triggers"].append("PRACTICE_FULL")
                out["label"] = "full"
            elif num < 60:
                out["triggers"].append(fail)
                out["label"] = "fail"
            else:
                out["label"] = "ok"
        elif t in {"订正", "补", "需订正", "需要订正", "已订正", "n/a", "na"} or t in NEUTRAL_MARKS:
            out["label"] = "neutral"
        else:
            _unknown(out, value)
        return out

    if policy == "recitation":
        if t == "":
            out["label"] = "blank"
        elif t in DONE_MARKS:
            out["triggers"].append("RECITE_DONE")
            out["label"] = "done"
        elif t in MISSING_WORDS:
            out["triggers"].append("HOMEWORK_MISSING")
            out["label"] = "missing"
        elif t in NEUTRAL_MARKS:
            out["label"] = "neutral"
        else:
            _unknown(out, value)
        return out

    if policy == "copy":
        if t == "":
            out["label"] = "blank"
        elif t in MISSING_WORDS:
            out["triggers"].append("HOMEWORK_MISSING")
            out["label"] = "missing"
        elif t in {"100", "免抄", "需要订正", "订正", "需订正", "已订正", "未写中文", "书写潦草", "已完成", "补"} or t in NEUTRAL_MARKS:
            out["label"] = "neutral"
        else:
            _unknown(out, value)
        return out

    if policy == "practice":
        if t == "":
            out["label"] = "blank"
        elif t in MISSING_WORDS:
            out["triggers"].append("HOMEWORK_MISSING")
            out["label"] = "missing"
        elif t == "迟到未完成":
            out["triggers"].extend(["HOMEWORK_MISSING", "LATE"])
            out["label"] = "late_not_done"
        elif t == "迟到":
            out["triggers"].append("LATE")
            out["label"] = "late"
        elif num is not None:
            if num >= 100:
                out["triggers"].append("PRACTICE_FULL")
                out["label"] = "full"
            else:
                out["label"] = "ok"
        elif t in {"没带", "未带", "未带教材", "忘带", "订正", "需订正", "需要订正", "已订正", "写错了", "补", "已完成", "加油", "免抄"} or t in NEUTRAL_MARKS:
            out["label"] = "neutral"
        else:
            _unknown(out, value)
        return out

    if policy == "oral_days":
        if t == "" or t in NEUTRAL_MARKS:
            out["label"] = "none"
            out["oral"] = {"value": None, "color": None, "source": "blank", "hex": None, "label": "none"}
            return out
        color, source, hexc = resolve_oral_color(cell, value, style_info, sheet_name)
        if color == "red":
            out["triggers"].append("ORAL_MISS")
            label = "red"
        elif color == "green":
            out["triggers"].append("ORAL_FULL")
            label = "green"
        else:
            if t == "合格":
                out["triggers"].append("ORAL_PASS")
                label = "text_pass"
            elif num is None:
                _unknown(out, value)
                out["oral"] = {"value": t, "color": None, "source": source, "hex": hexc, "label": "unknown"}
                return out
            elif num < 4:
                out["triggers"].append("ORAL_MISS")
                label = "fallback_miss"
            elif num < 7:
                out["triggers"].append("ORAL_PASS")
                label = "fallback_pass"
            else:
                out["triggers"].append("ORAL_FULL")
                label = "fallback_full"
        if color is not None and num is not None:
            if color == "red" and num >= 4:
                out["warnings"].append(f"口语颜色与天数不一致：{num:g} 天被标红，按颜色计 打卡未达标 −1")
            if color == "green" and num < 7:
                out["warnings"].append(f"口语颜色与天数不一致：{num:g} 天被标绿，按颜色计 打卡全勤 +2")
        out["label"] = label
        out["oral"] = {
            "value": num if num is not None else t,
            "color": color,
            "source": source,
            "hex": hexc,
            "label": label,
        }
        return out

    _unknown(out, value)
    return out


# ---------------------------------------------------------------------------
# Sheet → plan
# ---------------------------------------------------------------------------
def _empty_summary() -> tuple[dict[str, int], list[dict[str, Any]], int]:
    return {}, [], 0


def aggregate_effects(trigger_lists: list[list[str]]) -> tuple[dict[str, int], list[dict[str, Any]], int]:
    """把多列的 trigger 列表合并为该生去重后的 effectsSummary / ruleTotals / requestedDelta。"""
    totals: "defaultdict[str, int]" = defaultdict(int)
    late_any = False
    for triggers in trigger_lists:
        for key in triggers:
            if key == "LATE":
                late_any = True
                continue
            totals[key] += RULE_POINTS[key]
    if late_any:
        totals["LATE"] = -1  # 每生每课至多一次
    effects = OrderedDict((k, totals[k]) for k in RULE_KEYS if totals.get(k, 0) != 0)
    rule_totals = [
        {"key": k, "ruleId": RULE_IDS[k], "name": RULE_NAMES[k], "points": effects[k]} for k in effects
    ]
    return dict(effects), rule_totals, int(sum(effects.values()))


def analyze_sheet(
    ws,
    style_info: dict[str, Any],
    file_name: str,
    include_hidden: bool = False,
) -> dict[str, Any]:
    sheet_name = ws.title
    layout = detect_sheet_layout(ws)
    base: dict[str, Any] = {
        "file": file_name,
        "sheet": sheet_name,
        "title": layout["title"] if layout else "",
        "isCandidate": bool(layout and layout.get("isCandidate")),
    }
    if not layout or not layout.get("isCandidate"):
        base.update(
            {
                "lessonNo": None,
                "titleLessonNo": None,
                "sheetNameLessonNo": int(sheet_name) if re.fullmatch(r"\d+", str(sheet_name).strip()) else None,
                "lessonNoSource": None,
                "lessonNoConflict": False,
                "columns": [],
                "rows": [],
                "visibleRows": [],
                "hiddenRows": [],
                "hiddenSkipped": [],
                "visibleTotal": 0,
                "visibleCount": 0,
                "hiddenCount": 0,
                "totalWithHidden": 0,
                "warnings": [],
                "headerRow": None,
                "projectRow": None,
                "dataStartRow": None,
                "nameColumn": None,
                "rightNameColumns": [],
                "chineseNameColumn": None,
            }
        )
        return base

    columns = layout["columns"]
    all_rows: list[dict[str, Any]] = []
    sheet_warnings: list[str] = []
    for r in layout["studentRows"]:
        row_cells: list[dict[str, Any]] = []
        trigger_lists: list[list[str]] = []
        for col in columns:
            cell = ws.cell(r, col["index"])
            raw = cell.value
            res = classify_cell(col["policy"], cell, raw, style_info, sheet_name)
            for w in res["warnings"]:
                sheet_warnings.append(f"第 {r} 行 {col['letter']} 列：{w}")
            trigger_lists.append(res["triggers"])
            entry = {
                "column": col["letter"],
                "policy": col["policy"],
                "raw": raw if not isinstance(raw, float) else (int(raw) if raw.is_integer() else raw),
                "label": res["label"],
                "triggers": res["triggers"],
            }
            if "oral" in res:
                entry["oral"] = res["oral"]
            if res["warnings"]:
                entry["warnings"] = res["warnings"]
            row_cells.append(entry)
        effects, rule_totals, delta = aggregate_effects(trigger_lists)
        en_main = ws.cell(r, layout["mainNameCol"]).value
        en_main = en_main.strip() if isinstance(en_main, str) else str(en_main)
        cn_val = ws.cell(r, layout["chineseNameCol"]).value if layout["chineseNameCol"] else None
        cn_name = cn_val.strip() if isinstance(cn_val, str) else (None if cn_val is None else str(cn_val))
        right_names = [ws.cell(r, c).value for c in layout["rightNameCols"]]
        right_names = [v.strip() if isinstance(v, str) else v for v in right_names if v not in (None, "")]
        hidden = bool(ws.row_dimensions[r].hidden)
        all_rows.append(
            {
                "row": r,
                "student": en_main,
                "chineseName": cn_name,
                "rightNames": right_names,
                "hidden": hidden,
                "cells": row_cells,
                "effectsSummary": effects,
                "ruleTotals": rule_totals,
                "requestedDelta": delta,
            }
        )

    visible_rows = [row for row in all_rows if not row["hidden"]]
    hidden_rows = [row for row in all_rows if row["hidden"]]

    if include_hidden:
        out_rows = all_rows
        hidden_skipped: list[str] = []
    else:
        out_rows = visible_rows
        hidden_skipped = [row["student"] for row in hidden_rows]

    warnings_all = list(sheet_warnings)
    if layout["lessonNoConflict"]:
        warnings_all.insert(
            0,
            f"标题解析为 Lesson{layout['titleLessonNo']}，与 sheet 名 {layout['sheetNameLessonNo']} 不一致，以标题为准",
        )
    if layout["lessonNo"] is None:
        warnings_all.insert(0, "标题未含课次号，需手动填写课次")

    base.update(
        {
            "lessonNo": layout["lessonNo"],
            "titleLessonNo": layout["titleLessonNo"],
            "sheetNameLessonNo": layout["sheetNameLessonNo"],
            "lessonNoSource": layout["lessonNoSource"],
            "lessonNoConflict": layout["lessonNoConflict"],
            "columns": columns,
            "rows": out_rows,
            "visibleRows": visible_rows,
            "hiddenRows": hidden_rows,
            "hiddenSkipped": hidden_skipped,
            "visibleTotal": sum(row["requestedDelta"] for row in visible_rows),
            "visibleCount": len(visible_rows),
            "hiddenCount": len(hidden_rows),
            "totalWithHidden": sum(row["requestedDelta"] for row in all_rows),
            "warnings": warnings_all,
            "headerRow": layout["headerRow"],
            "projectRow": layout["projectRow"],
            "dataStartRow": layout["dataStartRow"],
            "nameColumn": get_column_letter(layout["mainNameCol"]),
            "rightNameColumns": [get_column_letter(c) for c in layout["rightNameCols"]],
            "chineseNameColumn": get_column_letter(layout["chineseNameCol"]) if layout["chineseNameCol"] else None,
            "includeHidden": include_hidden,
        }
    )
    return base


def analyze_workbook(path: str, include_hidden: bool = False) -> list[dict[str, Any]]:
    """读取 fixture/工作簿，返回每个 sheet 的解析计划（黄金口径）。"""
    import os

    file_name = os.path.basename(path)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = load_workbook(path, data_only=False)
    style_info = load_style_info(path)
    plans = [analyze_sheet(ws, style_info, file_name, include_hidden=include_hidden) for ws in wb.worksheets]
    return plans


def get_plan(path: str, sheet_name: str, include_hidden: bool = False) -> dict[str, Any]:
    for plan in analyze_workbook(path, include_hidden=include_hidden):
        if plan["sheet"] == sheet_name:
            return plan
    raise KeyError(f"sheet {sheet_name!r} not found in {path}")


# ---------------------------------------------------------------------------
# Golden JSON 形状
# ---------------------------------------------------------------------------
def golden_from_plan(plan: dict[str, Any]) -> dict[str, Any]:
    rows = []
    for row in plan["visibleRows"]:
        rows.append(
            {
                "row": row["row"],
                "student": row["student"],
                "chineseName": row["chineseName"],
                "effectsSummary": row["effectsSummary"],
                "ruleTotals": row["ruleTotals"],
                "requestedDelta": row["requestedDelta"],
            }
        )
    return {
        "file": plan["file"],
        "sheet": plan["sheet"],
        "lessonNo": plan["lessonNo"],
        "lessonNoSource": plan["lessonNoSource"],
        "titleLessonNo": plan["titleLessonNo"],
        "sheetNameLessonNo": plan["sheetNameLessonNo"],
        "lessonNoConflict": plan["lessonNoConflict"],
        "title": plan["title"],
        "headerRow": plan["headerRow"],
        "projectRow": plan["projectRow"],
        "dataStartRow": plan["dataStartRow"],
        "nameColumn": plan["nameColumn"],
        "rightNameColumns": plan["rightNameColumns"],
        "chineseNameColumn": plan["chineseNameColumn"],
        "columns": [
            {"letter": c["letter"], "header": c["header"], "policy": c["policy"]} for c in plan["columns"]
        ],
        "visibleRows": rows,
        "hiddenSkipped": plan["hiddenSkipped"],
        "hiddenRows": [row["row"] for row in plan["hiddenRows"]],
        "visibleCount": len(rows),
        "hiddenCount": len(plan["hiddenRows"]),
        "visibleTotal": plan["visibleTotal"],
        "warnings": plan["warnings"],
    }


def export_effects_list(effects: dict[str, int]) -> list[dict[str, Any]]:
    return [{"key": k, "ruleId": RULE_IDS[k], "name": RULE_NAMES[k], "points": v} for k, v in effects.items()]


if __name__ == "__main__":
    import json
    import sys

    if len(sys.argv) < 2:
        print("usage: python scripts/feedback_rules.py <fixture.xlsx> [sheet]")
        raise SystemExit(2)
    target = sys.argv[1]
    if len(sys.argv) >= 3:
        plan = get_plan(target, sys.argv[2])
        print(json.dumps(golden_from_plan(plan), ensure_ascii=False, indent=2))
    else:
        for p in analyze_workbook(target):
            print(f"[{p['sheet']}] candidate={p['isCandidate']} lessonNo={p['lessonNo']} visible={p['visibleCount']} hidden={p['hiddenCount']} total={p['visibleTotal']} warnings={len(p['warnings'])}")
