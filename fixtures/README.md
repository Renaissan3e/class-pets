# fixtures/ · 反馈表脱敏 fixture 与黄金数据

本目录是 T0.4 / T0.6 的产物，全部为**脱敏**内容：真实工作簿只在本机临时目录被读取，原文件与假名映射表从未进入仓库。
若需重新生成，见文末命令；**不要手工编辑** `fixtures/feedback/*.xlsx` 或 `fixtures/golden/*.json`，请改脚本后重新生成。

> 相关文档：`docs/spikes/real-workbooks.md`（真实文件结构结论、脱敏方案、XML 解析要点、风险与建议）。

## 1. 目录

```
fixtures/
├─ README.md
├─ feedback/                         脱敏 .xlsx（9 个，合计 5,376,517 bytes ≈ 5.13 MB；单个 ≤1.39 MB）
│  ├─ haoxue-multi.xlsx              好学整本脱敏：16 个 sheet（模板 + 15 课），保留全部图标/媒体
│  ├─ haoxue-l16.xlsx                好学 Lesson16 单 sheet，保留 cellimages/表头图标/logo
│  ├─ haoxue-l15.xlsx                好学 Lesson15 单 sheet（隐藏行 14），去图标/媒体
│  ├─ haoxue-l1.xlsx                 好学 Lesson1 单 sheet（早期布局：有 序号、无右侧重复列/COUNTIF），去图标
│  ├─ jingxue-l16.xlsx               精学 Lesson16 单 sheet，保留 cellimages/表头图标
│  ├─ ruixue-l16.xlsx                睿学 Lesson16 单 sheet，保留 cellimages/表头图标
│  ├─ ruixue-l16-single.xlsx         睿学 Lesson16 的“复制表”单 sheet（无图标/媒体，保留标题/表头/隐藏行/CF/右侧列）
│  ├─ ruixue-l16-edge-reading-100.xlsx  合成 edge：把某生 Reading 由 `未完成` 改为 `100`
│  └─ ruixue-l16-edge-oral-red.xlsx     合成 edge：把某生口语改为 5 天并加红色实心填充（颜色/天数冲突）
└─ golden/                           由脚本从脱敏 xlsx 现算的黄金 JSON
   ├─ haoxue-l16.json / haoxue-l15.json / haoxue-l1.json / jingxue-l16.json / ruixue-l16.json
   ├─ corrections.json               两个合成 edge 的更正差值
   └─ expected-summary.json          清单 6.3 / 13.2 的黄金数锚点 + 158 条断言结果
```

## 2. 规则 key（`effectsSummary` / `ruleTotals` 统一口径）

`effectsSummary` 是 `{规则 key: 分值}` 对象（仅列非零项）；`ruleTotals` 是数组 `[{key, ruleId, name, points}]`，按固定顺序：
`PRACTICE_FULL → WORD_FAIL → IRREGULAR_FAIL → HOMEWORK_MISSING → ORAL_PASS → ORAL_FULL → ORAL_MISS → RECITE_DONE → LATE`。

| key | `packages/core` 规则 id（T0.2 契约） | 中文名 | 单次分值 | 自动触发（清单 6.3） |
| --- | --- | --- | --- | --- |
| `PRACTICE_FULL` | `rule.practice_full` | 练习满分 | +1 | 单词/不规则默写或任意练习列数值 ≥100（每列各 +1） |
| `WORD_FAIL` | `rule.dict_word_fail` | 单词默写不合格 | −1 | 仅单词默写列：<60 / `未完成` / `未按时完成` / `加油` / `迟到未完成` |
| `IRREGULAR_FAIL` | `rule.dict_irregular_fail` | 不规则默写不合格 | −1 | 仅不规则默写列：同上 |
| `HOMEWORK_MISSING` | `rule.homework_missing` | 未完成作业 | −1 | 课文背诵 / 词汇抄写 / 任意练习列 = `未完成` / `未按时完成`（每列各 −1） |
| `ORAL_PASS` | `rule.oral_pass` | 打卡达标 | +1 | 口语打卡无色（4–6 天）或文本 `合格` |
| `ORAL_FULL` | `rule.oral_full` | 打卡全勤 | +2 | 口语打卡绿色（≥7 天，8 天按 ≥7） |
| `ORAL_MISS` | `rule.oral_miss` | 打卡未达标 | −1 | 口语打卡红色（<4 天） |
| `RECITE_DONE` | `rule.recite_done` | 按时完成背诵 | +1 | 课文背诵 = `✅` / `√` / `✓` / `☑` |
| `LATE` | `rule.late` | 上课迟到 | −1 | 出勤=`迟到`，或默写/练习列=`迟到`/`迟到未完成`；**每生每课至多 −1** |

补充：默认规则库其余 6 条规则（互动获胜、表扬、卫生间、批评、忘带学具、垃圾）仅手动，不出现在导入黄金数据里。
`requestedDelta = Σ effectsSummary`。`visibleRows` 其它字段：`row`（Excel 行号）、`student`（假名英文名）、`chineseName`（假名中文名）。

## 3. 假名映射规则（不泄露真实姓名）

- 由 `scripts/anonymize_fixtures.py` 运行时生成，**每个班独立**：
  1. 按工作簿 sheet 顺序（`模板 → 16 → 15 → … → 1`）、行号升序、名称列顺序（主英文名列、右侧重复英文名列、中文名列）扫描所有姓名单元格；
  2. 另扫描数据区（行 ≥ 项目名行+2）里名称列之外的纯拉丁短字符串（真实文件里是跟补学生的英文名/首字母，如跟补行右侧的 S/T/V 列）；
  3. 同一英文名（忽略大小写、压缩空白）跨 sheet 复用同一 person index；中文名优先挂到同一行英文名的 index，若该 index 已被别的中文名占用则新开一个 index；
  4. `index` 依次从固定假名池取名字：英文池 `Ava, Ben, Cara, Drew, Fay, Gus, Hana, Ivan, Jade, Kai, Lena, Milo, Nora, Owen, Pia, Quin, Remy, Sara, Theo, Uma, Vic, Wren, Xena, Yuri, Zane, …`（共 76 个），中文池 `安然, 贝宁, 晨星, 丁一, 恩泽, 方舟, 谷雨, 涵月, 嘉木, 可心, 乐言, 明轩, 宁远, 平川, 青禾, 若水, 天朗, 望舒, 心怡, 知夏, 子墨, 云舒, …`（共 66 个），池用完时回退为 `ZedNNN` / `匿名NNN`；
  5. **过滤（双保险）**：固定池本身已剔除所有会与真实姓名互为子串的常见名；运行时仍会对每个候选再做一次检查——候选假名若与任意真实姓名（长度 ≥2）互为子串（忽略大小写）则跳过，避免将来改用其他源文件时假名暗含真实姓名；实际生效的池顺序以过滤后的顺序为准；
  6. 真实→假名映射表只写到 `%TEMP%/class-pets-fixture-mapping/mapping-{haoxue,jingxue,ruixue}.json`（**含真实姓名，禁止提交、禁止复制到仓库**）；脚本源码和 fixture 内均不含真实姓名。
- 映射只保证“同一份真实源文件”下可复现；真实源文件更新（名单顺序变化）后需重新生成 fixture + golden，不要手改。
- 各 fixture 中仅出现假名：好学三类目标 sheet 的姓名按上表列（`Ava/Ben/Cara/…`）；跨班同一假名可能对应不同真实学生（按班独立映射）。

## 4. 图标/媒体策略

- `haoxue-multi.xlsx`、`haoxue-l16.xlsx`、`jingxue-l16.xlsx`、`ruixue-l16.xlsx`：保留原始 `xl/cellimages.xml`、`xl/drawings/*`、`xl/media/*` 与第 3 行 `DISPIMG` 公式及缓存值（共 4 个含图标 fixture）。
- 其余 5 个（`haoxue-l15`、`haoxue-l1`、`ruixue-l16-single`、两个 edge）：为控制仓库体积，第 3 行 `DISPIMG` 单元格被清空为**保留原样式**的空单元格，移除 `drawing`、`cellimages` 与 `media`；标题/合并/隐藏行/条件格式与 dxf/静态填充/数据有效性/公式与缓存值/右侧重复英文名列/COUNTIF 列全部保留。`ruixue-l16-single.xlsx` 即模拟“复制到新工作簿后丢图标”的单课表。
- 所有 fixture 均用 WPS 表格 COM 只读打开验证通过；`scripts/probe_fixtures.py` 还会校验 zip 完整性、XML well-formed、rel 目标存在、cellimages→rels→media 可解析。

## 5. 黄金 JSON 说明

### 5.1 `<fixture>.json`（清单 6.3 / 13.2）

| 字段 | 说明 |
| --- | --- |
| `file` / `sheet` / `lessonNo` / `title` | fixture 文件名、sheet 名、解析出的课次（标题优先，其次纯数字 sheet 名）、B1 标题原文（保留换行） |
| `lessonNoSource` / `titleLessonNo` / `sheetNameLessonNo` / `lessonNoConflict` | 课次来源与冲突标记（好学 sheet `11` 标题 Lesson10 → `lessonNo=10, conflict=true`，见 `expected-summary.json`） |
| `headerRow` / `projectRow` / `dataStartRow` / `nameColumn` / `rightNameColumns` / `chineseNameColumn` | 表头定位结果 |
| `columns` | 项目列 `{letter, header, policy}`，`policy ∈ attendance / classroom_record / dictation_word / dictation_irregular / recitation / copy / practice / oral_days`；右侧重复英文名列与 COUNTIF 列不在其中 |
| `visibleRows` | 可见学生行：`{row, student, chineseName, effectsSummary, ruleTotals, requestedDelta}` |
| `hiddenSkipped` / `hiddenRows` | 被跳过的隐藏行假名列表 / 行号列表（默认 `include_hidden=false`） |
| `visibleCount` / `hiddenCount` / `visibleTotal` | 可见人数 / 隐藏人数 / 可见学生 `requestedDelta` 之和 |
| `warnings` | 颜色与天数冲突、课次冲突等警告（目标 5 个基础 fixture 均为 `[]`） |

### 5.2 `corrections.json`

- `reading100`：以 `ruixue-l16-single.xlsx` 为基线，`ruixue-l16-edge-reading-100.xlsx` 把 `Ben`（第 7 行，Reading 列 R）从 `未完成` 改为 `100`。
  `HOMEWORK_MISSING` −1→0（差值 +1）、`PRACTICE_FULL` +3→+4（差值 +1），该生 `requestedDelta` 0→+2，**差值 +2**；全班合计 19→21（+2）；其余学生不变。
- `oralRed5`：`ruixue-l16-edge-oral-red.xlsx` 把 `Jade`（第 14 行，口语列 S）从 6 天改为 5 天并加静态红填充 `FFFFC7CE`（CF 未动）。
  颜色优先：`ORAL_PASS` +1→0（差值 −1）、`ORAL_MISS` 0→−1（差值 −1），该生 `requestedDelta` +3→+1，**差值 −2**；全班 19→17（−2）；并产生“颜色与天数不一致”警告。
- `delta.effectsSummary` / `delta.ruleTotals` 即清单 9.6 的“每规则差值”；`delta.requestedDelta = Σ`。

### 5.3 `expected-summary.json`

- `expectedAnchors`：清单 6.3 / 13.2 的期望数（人数、隐藏行、每行 `requestedDelta`，只含数字与行号，不含真实姓名）。
- `fixtures`：实际计算出的摘要（含假名 `rowStudents`）。
- `checks`：158 条断言（`{id, expected, actual, passed}`），`allPassed` 必须为 `true`。
  关键黄金数：好学 L16 `+27`（16 人）、精学 L16 `+13`（9 人，隐藏 2）、睿学 L16 `+19`（11 人，隐藏 2）、好学 L1 `−2`（19 人）、好学 L15 `−1`（15 人，隐藏 1；勾选包含隐藏行时隐藏生 −2、合计 −3）。
- `sheetChecks`：`haoxue-multi.xlsx` 的 16 个 sheet 名单、`模板` 非候选、sheet `11` 标题 Lesson10 冲突（以标题为准 `lessonNo=10`）、sheet `14` 标题仅 `Lesson` 按 sheet 名兜底 `14`；以及 `ruixue-l16-single` 与 `ruixue-l16` 结果一致。

## 6. 重新生成与自检

```bash
# 1) 生成 fixture（读取本机真实 xlsx，只读；需要系统 Python + openpyxl 3.1.5）
python scripts/anonymize_fixtures.py
#    可选：--haoxue/--jingxue/--ruixue 指定真实文件；--skip-golden 只出 xlsx；--source-dir 指定上级目录

# 2) 单独重算黄金 JSON 并断言（读取 fixtures/feedback/*.xlsx，不需真实文件）
python scripts/generate_golden.py

# 3) 自检（557 条断言；不依赖 Node 包）
python scripts/probe_fixtures.py            # 可加 --verbose 查看每条 PASS
```

脚本职责：

| 文件 | 职责 |
| --- | --- |
| `scripts/feedback_rules.py` | Python 版计分 oracle：表头/策略识别、值归一化、CF+dxf 与静态填充读取、颜色归类、逐生 effects 汇总；也被 `generate_golden.py` 与 `probe_fixtures.py` 复用 |
| `scripts/anonymize_fixtures.py` | 读取真实工作簿 → 假名映射 → XML 层脱敏 → 派生 7 个基础 fixture + 2 个合成 edge fixture |
| `scripts/generate_golden.py` | 从脱敏 xlsx 现算 5 个 golden JSON、`corrections.json`、`expected-summary.json` 并断言 |
| `scripts/probe_fixtures.py` | 校验隐藏行、CF（<4 红 / ≥7 绿）、静态填充、重复英文名列、COUNTIF、DISPIMG/cellimages、假名池、edge、黄金一致性等 |
