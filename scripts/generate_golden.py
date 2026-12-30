#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""T0.6 · 从脱敏 fixture 计算黄金 JSON 并断言核对（不硬编码逐人结果）。

产出（fixtures/golden/）：
  haoxue-l16.json / haoxue-l15.json / haoxue-l1.json / jingxue-l16.json / ruixue-l16.json
  corrections.json        基于合成 edge fixture 的更正差值（Reading 未完成→100；口语 5 天红色实心覆盖）
  expected-summary.json   清单 13.2 黄金数（总数/人数/隐藏行/逐行差值/课次冲突/包含隐藏行）+ 每条断言结果

所有逐人结果都由 scripts/feedback_rules.py 从 fixtures/feedback/*.xlsx 现算；本文件只硬编码
清单 6.3 / 13.2 的“期望数字”（总变化、可见/隐藏人数、逐行差值、隐藏行号等，不含任何真实姓名）。
脚本内不含真实学生姓名，可重复运行（对同一批脱敏 fixture 结果幂等）。
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import OrderedDict
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import feedback_rules as fr  # noqa: E402

FIXTURES_DIR = REPO_ROOT / "fixtures" / "feedback"
GOLDEN_DIR = REPO_ROOT / "fixtures" / "golden"

# ---------------------------------------------------------------------------
# 清单 6.3 量化校验 / 13.2 黄金样例（只含数字与行号，不含真实姓名）
#   rowDeltas: Excel 行号 → 该生 requestedDelta
# ---------------------------------------------------------------------------
GOLDEN_ANCHORS: "OrderedDict[str, dict[str, Any]]" = OrderedDict(
    [
        (
            "haoxue-l16",
            {
                "file": "haoxue-l16.xlsx",
                "sheet": "16",
                "visibleCount": 16,
                "hiddenCount": 0,
                "hiddenRows": [],
                "visibleTotal": 27,
                "rowDeltas": {
                    6: 6, 7: 1, 8: -3, 9: 1, 10: 2, 11: 2, 12: -2, 13: 2,
                    14: -1, 15: -2, 16: 3, 17: 4, 18: 5, 19: 5, 20: -2, 21: 6,
                },
            },
        ),
        (
            "haoxue-l15",
            {
                "file": "haoxue-l15.xlsx",
                "sheet": "15",
                "visibleCount": 15,
                "hiddenCount": 1,
                "hiddenRows": [14],
                "visibleTotal": -1,
                # 13.2 明确点名的 5 个可见样本 (+2/+5/+3/+5/+4) 与其余行一并核对
                "rowDeltas": {
                    6: 2, 7: 0, 8: -4, 9: -1, 10: -1, 11: 0, 12: -6, 13: 0,
                    15: -3, 16: -1, 17: 5, 18: 3, 19: 5, 20: -4, 21: 4,
                },
                "includeHidden": {"hiddenRow": 14, "hiddenRowDelta": -2, "totalWithHidden": -3},
            },
        ),
        (
            "jingxue-l16",
            {
                "file": "jingxue-l16.xlsx",
                "sheet": "16",
                "visibleCount": 9,
                "hiddenCount": 2,
                "hiddenRows": [11, 13],
                "visibleTotal": 13,
                "rowDeltas": {6: 3, 7: 4, 8: 4, 9: -1, 10: -5, 12: 1, 14: 3, 15: 3, 16: 1},
            },
        ),
        (
            "ruixue-l16",
            {
                "file": "ruixue-l16.xlsx",
                "sheet": "16",
                "visibleCount": 11,
                "hiddenCount": 2,
                "hiddenRows": [12, 16],
                "visibleTotal": 19,
                "rowDeltas": {6: 2, 7: 0, 8: 1, 9: 1, 10: -2, 11: 3, 13: 2, 14: 3, 15: 4, 17: 4, 18: 1},
            },
        ),
        (
            "haoxue-l1",
            {
                "file": "haoxue-l1.xlsx",
                "sheet": "1",
                "visibleCount": 19,
                "hiddenCount": 0,
                "hiddenRows": [],
                "visibleTotal": -2,
                "rowDeltas": {
                    6: 0, 7: 0, 8: 0, 9: 0, 10: -1, 11: 0, 12: 0, 13: 0, 14: -1, 15: 1,
                    16: -1, 17: 0, 18: 1, 19: 0, 20: 0, 21: 0, 22: 0, 23: 0, 24: -1,
                },
            },
        ),
    ]
)


class Checker:
    def __init__(self) -> None:
        self.results: list[dict[str, Any]] = []
        self.failures: list[str] = []

    def check(self, check_id: str, expected: Any, actual: Any, note: str = "") -> None:
        ok = expected == actual
        self.results.append({"id": check_id, "expected": expected, "actual": actual, "passed": ok, **({"note": note} if note else {})})
        if not ok:
            self.failures.append(f"{check_id}: expected={expected!r} actual={actual!r} {note}")

    def check_true(self, check_id: str, actual: Any, note: str = "") -> None:
        self.check(check_id, True, bool(actual), note)

    def require(self, check_id: str, expected: Any, actual: Any, note: str = "") -> None:
        self.check(check_id, expected, actual, note)
        if expected != actual:
            raise AssertionError(f"{check_id}: expected={expected!r} actual={actual!r} {note}")


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def diff_effects(before: dict[str, int], after: dict[str, int]) -> dict[str, int]:
    keys = [k for k in fr.RULE_KEYS if before.get(k, 0) != after.get(k, 0)]
    return {k: after.get(k, 0) - before.get(k, 0) for k in keys}


def diff_rule_totals(effects: dict[str, int]) -> list[dict[str, Any]]:
    return [{"key": k, "ruleId": fr.RULE_IDS[k], "name": fr.RULE_NAMES[k], "points": v} for k, v in effects.items()]


def row_by_student(plan: dict[str, Any]) -> "OrderedDict[str, dict[str, Any]]":
    return OrderedDict((row["student"], row) for row in plan["rows"])


def build_correction(base_plan: dict[str, Any], edge_plan: dict[str, Any], kind: str) -> dict[str, Any]:
    base_rows = row_by_student(base_plan)
    edge_rows = row_by_student(edge_plan)
    if list(base_rows) != list(edge_rows):
        raise AssertionError(f"{kind}: 名单/顺序发生变化")
    changed = [s for s in base_rows if base_rows[s]["requestedDelta"] != edge_rows[s]["requestedDelta"] or base_rows[s]["effectsSummary"] != edge_rows[s]["effectsSummary"]]
    if len(changed) != 1:
        raise AssertionError(f"{kind}: 期望恰好 1 名学生变化，实际 {len(changed)}")
    stu = changed[0]
    before, after = base_rows[stu], edge_rows[stu]
    delta_fx = diff_effects(before["effectsSummary"], after["effectsSummary"])
    delta_total = after["requestedDelta"] - before["requestedDelta"]
    if delta_total != sum(delta_fx.values()):
        raise AssertionError(f"{kind}: 差值不一致")

    cell_changes = []
    for bc, ac in zip(before["cells"], after["cells"]):
        if bc != ac:
            cell_changes.append(
                {
                    "column": bc["column"],
                    "policy": bc["policy"],
                    "before": {k: bc.get(k) for k in ("raw", "label", "triggers", "oral", "warnings") if k in bc},
                    "after": {k: ac.get(k) for k in ("raw", "label", "triggers", "oral", "warnings") if k in ac},
                }
            )

    return {
        "fixture": edge_plan["file"],
        "baseFixture": base_plan["file"],
        "sheet": edge_plan["sheet"],
        "lessonNo": edge_plan["lessonNo"],
        "student": stu,
        "row": after["row"],
        "changedCells": cell_changes,
        "before": {
            "requestedDelta": before["requestedDelta"],
            "effectsSummary": before["effectsSummary"],
            "ruleTotals": before["ruleTotals"],
        },
        "after": {
            "requestedDelta": after["requestedDelta"],
            "effectsSummary": after["effectsSummary"],
            "ruleTotals": after["ruleTotals"],
        },
        "delta": {
            "requestedDelta": delta_total,
            "effectsSummary": delta_fx,
            "ruleTotals": diff_rule_totals(delta_fx),
        },
        "classTotalBefore": base_plan["visibleTotal"],
        "classTotalAfter": edge_plan["visibleTotal"],
        "classTotalDelta": edge_plan["visibleTotal"] - base_plan["visibleTotal"],
        "otherStudentsChanged": 0,
        "warningsAfter": edge_plan["warnings"],
    }


def generate_all(
    fixtures_dir: Path | None = None,
    golden_dir: Path | None = None,
    edge_targets: dict[str, Any] | None = None,
) -> int:
    fixtures_dir = Path(fixtures_dir) if fixtures_dir else FIXTURES_DIR
    golden_dir = Path(golden_dir) if golden_dir else GOLDEN_DIR
    golden_dir.mkdir(parents=True, exist_ok=True)

    chk = Checker()
    plans: dict[str, dict[str, Any]] = {}
    golden_docs: dict[str, dict[str, Any]] = {}

    # 1) 五个基础 fixture 的黄金 JSON
    for key, anchor in GOLDEN_ANCHORS.items():
        path = fixtures_dir / anchor["file"]
        if not path.is_file():
            raise FileNotFoundError(f"缺少 fixture: {path}")
        plan = fr.get_plan(str(path), anchor["sheet"])
        plans[key] = plan
        doc = fr.golden_from_plan(plan)
        golden_docs[key] = doc

        row_deltas = {row["row"]: row["requestedDelta"] for row in doc["visibleRows"]}
        chk.check(f"{key}.visibleCount", anchor["visibleCount"], len(doc["visibleRows"]))
        chk.check(f"{key}.hiddenCount", anchor["hiddenCount"], doc["hiddenCount"])
        chk.check(f"{key}.hiddenRows", anchor["hiddenRows"], doc["hiddenRows"])
        chk.check(f"{key}.visibleTotal", anchor["visibleTotal"], doc["visibleTotal"])
        chk.check(f"{key}.rowDeltas", anchor["rowDeltas"], row_deltas)
        chk.check(
            f"{key}.sum(rowDeltas)==visibleTotal",
            doc["visibleTotal"],
            sum(row["requestedDelta"] for row in doc["visibleRows"]),
        )
        chk.check(f"{key}.lessonNo", int(anchor["sheet"]), doc["lessonNo"])
        chk.check(f"{key}.lessonNoConflict", False, doc["lessonNoConflict"])
        chk.check(f"{key}.warnings", [], doc["warnings"])
        # 逐人 effectsSummary 与 ruleTotals 一致
        for row in doc["visibleRows"]:
            s = sum(url["points"] for url in row["ruleTotals"])
            if s != row["requestedDelta"] or {r["key"]: r["points"] for r in row["ruleTotals"]} != row["effectsSummary"]:
                chk.check_true(f"{key}.row{row['row']}.ruleTotalsConsistent", False)
        chk.check_true(f"{key}.allRuleTotalsConsistent", all(f["passed"] for f in chk.results if f["id"].startswith(f"{key}.row")))
        # 每条 effect 的 key 都属于 9 条导入规则
        bad_keys = sorted({k for row in doc["visibleRows"] for k in row["effectsSummary"] if k not in fr.RULE_KEYS})
        chk.check(f"{key}.effectKeysKnown", [], bad_keys)

        # schema 基本键
        for required in ("file", "sheet", "lessonNo", "title", "visibleRows", "hiddenSkipped", "visibleTotal"):
            chk.check_true(f"{key}.schema.{required}", required in doc)
        chk.check(f"{key}.schema.file", anchor["file"], doc["file"])
        chk.check(f"{key}.schema.sheet", anchor["sheet"], doc["sheet"])

    # 2) 好学 L15：勾选“包含隐藏行”时的隐藏生差值（13.2：−2）
    ih_anchor = GOLDEN_ANCHORS["haoxue-l15"]["includeHidden"]
    plan_ih = fr.get_plan(str(fixtures_dir / "haoxue-l15.xlsx"), "15", include_hidden=True)
    ih_rows = {row["row"]: row for row in plan_ih["rows"]}
    chk.check("haoxue-l15.includeHidden.hiddenRowDelta", ih_anchor["hiddenRowDelta"], ih_rows[ih_anchor["hiddenRow"]]["requestedDelta"])
    chk.check("haoxue-l15.includeHidden.totalWithHidden", ih_anchor["totalWithHidden"], plan_ih["totalWithHidden"])
    chk.check("haoxue-l15.includeHidden.hiddenSkippedEmpty", [], plan_ih["hiddenSkipped"])
    chk.check("haoxue-l15.includeHidden.rowsIncludeAll", 16, len(plan_ih["rows"]))

    # 3) 好学整本（多 sheet）：sheet 名单、模板排除、sheet 11 标题 Lesson10 冲突、sheet 14 标题无数字按 sheet 名兜底
    multi_path = fixtures_dir / "haoxue-multi.xlsx"
    multi_plans = fr.analyze_workbook(str(multi_path))
    multi_by_name = OrderedDict((p["sheet"], p) for p in multi_plans)
    chk.check("haoxue-multi.sheetNames", ["模板", "16", "15", "14", "13", "12", "11", "9", "8", "7", "6", "5", "4", "3", "2", "1"], list(multi_by_name.keys()))
    chk.check("haoxue-multi.templateNotCandidate", False, multi_by_name["模板"]["isCandidate"])
    p11 = multi_by_name["11"]
    chk.check("haoxue-multi.sheet11.sheetNameLessonNo", 11, p11["sheetNameLessonNo"])
    chk.check("haoxue-multi.sheet11.titleLessonNo", 10, p11["titleLessonNo"])
    chk.check("haoxue-multi.sheet11.lessonNo", 10, p11["lessonNo"])
    chk.check("haoxue-multi.sheet11.lessonNoSource", "title", p11["lessonNoSource"])
    chk.check("haoxue-multi.sheet11.lessonNoConflict", True, p11["lessonNoConflict"])
    chk.check_true("haoxue-multi.sheet11.conflictWarning", any("Lesson10" in w and "11" in w for w in p11["warnings"]))
    chk.check("haoxue-multi.sheet14.titleLessonNo", None, multi_by_name["14"]["titleLessonNo"])
    chk.check("haoxue-multi.sheet14.lessonNo", 14, multi_by_name["14"]["lessonNo"])
    chk.check("haoxue-multi.sheet14.lessonNoSource", "sheetName", multi_by_name["14"]["lessonNoSource"])
    chk.check("haoxue-multi.sheet14.lessonNoConflict", False, multi_by_name["14"]["lessonNoConflict"])
    # 多 sheet 内的 L16/L15/L1 与单 sheet fixture 结果一致（按人对比 delta/effects）
    for sname, key in (("16", "haoxue-l16"), ("15", "haoxue-l15"), ("1", "haoxue-l1")):
        a = {r["row"]: (r["student"], r["requestedDelta"], r["effectsSummary"]) for r in multi_by_name[sname]["visibleRows"]}
        b = {r["row"]: (r["student"], r["requestedDelta"], r["effectsSummary"]) for r in plans[key]["visibleRows"]}
        chk.check(f"haoxue-multi.sheet{sname}=={key}", b, a)
        chk.check(f"haoxue-multi.sheet{sname}.hiddenSkipped=={key}", plans[key]["hiddenSkipped"], multi_by_name[sname]["hiddenSkipped"])
    chk.check("haoxue-multi.candidateCount", 15, sum(1 for p in multi_plans if p["isCandidate"]))
    chk.check("haoxue-multi.sheet11.total", 13, p11["visibleTotal"])

    # 4) 睿学 L16 单 sheet 复制表 与带图标版结果一致
    single_path = fixtures_dir / "ruixue-l16-single.xlsx"
    single_plan = fr.get_plan(str(single_path), "16")
    base_ruixue = plans["ruixue-l16"]
    a = [(r["row"], r["student"], r["requestedDelta"], r["effectsSummary"]) for r in single_plan["visibleRows"]]
    b = [(r["row"], r["student"], r["requestedDelta"], r["effectsSummary"]) for r in base_ruixue["visibleRows"]]
    chk.check("ruixue-l16-single.rows==ruixue-l16", b, a)
    chk.check("ruixue-l16-single.hiddenSkipped", base_ruixue["hiddenSkipped"], single_plan["hiddenSkipped"])
    chk.check("ruixue-l16-single.visibleTotal", 19, single_plan["visibleTotal"])

    # 5) 更正场景（合成 edge fixtures，基于 ruixue-l16-single）
    read_edge_path = fixtures_dir / "ruixue-l16-edge-reading-100.xlsx"
    oral_edge_path = fixtures_dir / "ruixue-l16-edge-oral-red.xlsx"
    read_plan = fr.get_plan(str(read_edge_path), "16")
    oral_plan = fr.get_plan(str(oral_edge_path), "16")

    reading = build_correction(single_plan, read_plan, "reading-100")
    oral = build_correction(single_plan, oral_plan, "oral-red-5")
    # from/to 完全由单元格差异推断（保证独立运行 generate_golden.py 与 anonymize 串联输出一致）
    if len(reading["changedCells"]) == 1:
        cc = reading["changedCells"][0]
        reading["from"] = cc["before"]["raw"]
        reading["to"] = cc["after"]["raw"]
    if len(oral["changedCells"]) == 1:
        cc = oral["changedCells"][0]
        oral["from"] = {"days": cc["before"]["raw"], "color": cc["before"].get("oral", {}).get("color")}
        oral["to"] = {
            "days": cc["after"]["raw"],
            "color": cc["after"].get("oral", {}).get("color"),
            "source": cc["after"].get("oral", {}).get("source"),
            "fill": "FF" + str(cc["after"].get("oral", {}).get("hex") or ""),
        }

    chk.check("corrections.reading100.studentRow", 7, reading["row"])
    chk.check("corrections.reading100.delta", 2, reading["delta"]["requestedDelta"])
    chk.check("corrections.reading100.before", 0, reading["before"]["requestedDelta"])
    chk.check("corrections.reading100.after", 2, reading["after"]["requestedDelta"])
    chk.check("corrections.reading100.ruleDelta", {"HOMEWORK_MISSING": 1, "PRACTICE_FULL": 1}, reading["delta"]["effectsSummary"])
    chk.check("corrections.reading100.classTotalDelta", 2, reading["classTotalDelta"])
    chk.check("corrections.reading100.classTotalAfter", 21, reading["classTotalAfter"])
    chk.check("corrections.reading100.changedCells", 1, len(reading["changedCells"]))
    if reading["changedCells"]:
        cc = reading["changedCells"][0]
        chk.check("corrections.reading100.cellPolicy", "practice", cc["policy"])
        chk.check("corrections.reading100.beforeRaw", "未完成", cc["before"]["raw"])
        chk.check("corrections.reading100.afterRaw", 100, cc["after"]["raw"])
        chk.check_true("corrections.reading100.headerIsReading", "Reading" in next(c["header"] for c in plans["ruixue-l16"]["columns"] if c["letter"] == cc["column"]))
    chk.check("corrections.reading100.warnings", [], read_plan["warnings"])

    chk.check("corrections.oralRed5.studentRow", 14, oral["row"])
    chk.check("corrections.oralRed5.delta", -2, oral["delta"]["requestedDelta"])
    chk.check("corrections.oralRed5.before", 3, oral["before"]["requestedDelta"])
    chk.check("corrections.oralRed5.after", 1, oral["after"]["requestedDelta"])
    chk.check("corrections.oralRed5.ruleDelta", {"ORAL_PASS": -1, "ORAL_MISS": -1}, oral["delta"]["effectsSummary"])
    chk.check("corrections.oralRed5.classTotalDelta", -2, oral["classTotalDelta"])
    chk.check("corrections.oralRed5.classTotalAfter", 17, oral["classTotalAfter"])
    chk.check("corrections.oralRed5.changedCells", 1, len(oral["changedCells"]))
    if oral["changedCells"]:
        cc = oral["changedCells"][0]
        chk.check("corrections.oralRed5.cellPolicy", "oral_days", cc["policy"])
        chk.check("corrections.oralRed5.beforeRaw", 6, cc["before"]["raw"])
        chk.check("corrections.oralRed5.afterRaw", 5, cc["after"]["raw"])
        chk.check("corrections.oralRed5.beforeLabel", "fallback_pass", cc["before"]["label"])
        chk.check("corrections.oralRed5.afterLabel", "red", cc["after"]["label"])
        chk.check("corrections.oralRed5.afterColor", "red", cc["after"]["oral"]["color"])
        chk.check("corrections.oralRed5.afterSource", "static", cc["after"]["oral"]["source"])
        chk.check("corrections.oralRed5.afterHex", "FFC7CE", cc["after"]["oral"]["hex"])
        chk.check_true("corrections.oralRed5.afterWarning", bool(cc["after"].get("warnings")))
    chk.check_true("corrections.oralRed5.conflictWarning", any("颜色与天数不一致" in w for w in oral_plan["warnings"]))

    # 6) 写出黄金 JSON
    for key, doc in golden_docs.items():
        write_json(golden_dir / f"{key}.json", doc)

    corrections_doc = {
        "baseFixture": "ruixue-l16-single.xlsx",
        "sheet": "16",
        "lessonNo": 16,
        "note": "更正差值 = after − before；规则差值按 9.6 仅列非零项（ruleTotals 为差值）",
        "reading100": reading,
        "oralRed5": oral,
    }
    write_json(golden_dir / "corrections.json", corrections_doc)

    # 7) expected-summary.json
    fixtures_summary: dict[str, Any] = {}
    for key, anchor in GOLDEN_ANCHORS.items():
        doc = golden_docs[key]
        fixtures_summary[key] = {
            "file": doc["file"],
            "sheet": doc["sheet"],
            "lessonNo": doc["lessonNo"],
            "visibleCount": len(doc["visibleRows"]),
            "hiddenCount": doc["hiddenCount"],
            "hiddenRows": doc["hiddenRows"],
            "hiddenSkipped": doc["hiddenSkipped"],
            "visibleTotal": doc["visibleTotal"],
            "rowDeltas": {str(row["row"]): row["requestedDelta"] for row in doc["visibleRows"]},
            "rowStudents": {str(row["row"]): row["student"] for row in doc["visibleRows"]},
        }
    summary_doc = {
        "generatedBy": "scripts/generate_golden.py",
        "source": "工程清单 6.3 量化校验 / 13.2 黄金样例（真实姓名不入库；学生以脱敏假名记录）",
        "ruleKeys": fr.RULE_KEYS,
        "expectedAnchors": {
            k: {
                "file": v["file"],
                "sheet": v["sheet"],
                "visibleCount": v["visibleCount"],
                "hiddenCount": v["hiddenCount"],
                "hiddenRows": v["hiddenRows"],
                "visibleTotal": v["visibleTotal"],
                "rowDeltas": {str(r): d for r, d in v["rowDeltas"].items()},
            }
            for k, v in GOLDEN_ANCHORS.items()
        },
        "fixtures": fixtures_summary,
        "sheetChecks": {
            "haoxue-multi.sheets": list(multi_by_name.keys()),
            "haoxue-multi.template.isCandidate": multi_by_name["模板"]["isCandidate"],
            "haoxue-multi.sheet11": {
                "title": p11["title"],
                "sheetNameLessonNo": p11["sheetNameLessonNo"],
                "titleLessonNo": p11["titleLessonNo"],
                "lessonNo": p11["lessonNo"],
                "lessonNoSource": p11["lessonNoSource"],
                "lessonNoConflict": p11["lessonNoConflict"],
                "visibleTotal": p11["visibleTotal"],
                "warnings": p11["warnings"],
            },
            "haoxue-multi.sheet14": {
                "title": multi_by_name["14"]["title"],
                "titleLessonNo": multi_by_name["14"]["titleLessonNo"],
                "lessonNo": multi_by_name["14"]["lessonNo"],
                "lessonNoSource": multi_by_name["14"]["lessonNoSource"],
                "lessonNoConflict": multi_by_name["14"]["lessonNoConflict"],
            },
            "haoxue-l15.includeHidden": {
                "rowsIncluded": len(plan_ih["rows"]),
                "hiddenRow": ih_anchor["hiddenRow"],
                "hiddenRowDelta": ih_rows[ih_anchor["hiddenRow"]]["requestedDelta"],
                "hiddenRowEffects": ih_rows[ih_anchor["hiddenRow"]]["effectsSummary"],
                "totalWithHidden": plan_ih["totalWithHidden"],
            },
            "ruixue-l16-single.matchesRuixueL16": True,
        },
        "corrections": {
            "reading100": {
                "fixture": reading["fixture"],
                "student": reading["student"],
                "row": reading["row"],
                "before": reading["before"]["requestedDelta"],
                "after": reading["after"]["requestedDelta"],
                "delta": reading["delta"]["requestedDelta"],
                "deltaEffects": reading["delta"]["effectsSummary"],
                "classTotalDelta": reading["classTotalDelta"],
            },
            "oralRed5": {
                "fixture": oral["fixture"],
                "student": oral["student"],
                "row": oral["row"],
                "before": oral["before"]["requestedDelta"],
                "after": oral["after"]["requestedDelta"],
                "delta": oral["delta"]["requestedDelta"],
                "deltaEffects": oral["delta"]["effectsSummary"],
                "classTotalDelta": oral["classTotalDelta"],
                "warnings": [w for c in oral["changedCells"] for w in c["after"].get("warnings", [])],
            },
        },
        "checks": chk.results,
        "allPassed": len(chk.failures) == 0,
    }
    write_json(golden_dir / "expected-summary.json", summary_doc)

    # 8) 读回磁盘 golden 与内存一致（幂等/落盘校验）
    for key, doc in golden_docs.items():
        disk = json.loads((golden_dir / f"{key}.json").read_text(encoding="utf-8"))
        if disk != json.loads(json.dumps(doc, ensure_ascii=False)):
            chk.failures.append(f"golden {key}.json on disk differs from computed")

    total_checks = len(chk.results)
    passed = total_checks - len([r for r in chk.results if not r["passed"]])
    print(f"golden checks: {passed}/{total_checks} passed; failures={len(chk.failures)}")
    if chk.failures:
        for f in chk.failures[:30]:
            print("  FAIL", f)
        return 1
    print("golden summary:")
    for key, s in fixtures_summary.items():
        print(f"  {key:12s} visible={s['visibleCount']:2d} hidden={s['hiddenCount']} total={s['visibleTotal']:+d} hiddenSkipped={s['hiddenSkipped']}")
    print(f"  corrections.reading100: {reading['student']} {reading['before']['requestedDelta']:+d}→{reading['after']['requestedDelta']:+d} delta={reading['delta']['requestedDelta']:+d} {reading['delta']['effectsSummary']}")
    print(f"  corrections.oralRed5:   {oral['student']} {oral['before']['requestedDelta']:+d}→{oral['after']['requestedDelta']:+d} delta={oral['delta']['requestedDelta']:+d} {oral['delta']['effectsSummary']}")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="从脱敏 fixture 计算黄金 JSON 并断言")
    ap.add_argument("--fixtures-dir", default=str(FIXTURES_DIR))
    ap.add_argument("--golden-dir", default=str(GOLDEN_DIR))
    args = ap.parse_args(argv)
    return generate_all(fixtures_dir=Path(args.fixtures_dir), golden_dir=Path(args.golden_dir))


if __name__ == "__main__":
    raise SystemExit(main())
