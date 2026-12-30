# 真实反馈表结构分析与脱敏 Fixture（T0.4 / T0.6）

> 范围：工程清单 6.3、9、13.2、13.3、13.4；产物为 `fixtures/feedback/*.xlsx`、`fixtures/golden/*.json`、`scripts/*` 与本文档。
> 隐私：**本文档、脚本、fixture、golden 均不含任何真实学生姓名**；真实工作簿只在本机临时目录被以只读方式读取，未复制进仓库。下文学生一律使用脱敏后的假名，或只用行号/数值描述。
> 实测环境：Windows，Python 3.14 + openpyxl 3.1.5，WPS 表格（COM 只读打开全部 9 个 fixture 通过）；Excel 桌面端 COM 类型库在本机未注册，未做自动化打开，建议真机验收时用 Excel 再打开一次（文件为标准 OOXML）。

## 0. 结论速览

- 三份真实工作簿（好学 WX5 / 精学 WX86 / 睿学 WX7）结构一致：第 1 行标题、第 2 行分组表头、第 3 行 `DISPIMG` 图标、第 4 行项目名、第 5 行提示、第 6 行起学生数据；右侧有重复 `英文名` 列和 `=COUNTIF(...)` 统计列（早期部分 sheet 没有）。
- 真实文件里学生姓名只出现在 3 类位置：`sharedStrings.xml` 的 `<si>`（精确等于姓名，含“姓名包含另一姓名”的情况，如一个英文名是另一个英文名的前缀）、工作表 `autoFilter` 的 `<filter val="...">` 缓存、跟补行外侧边列（S/T/V 列）的纯拉丁短字符串。脱敏脚本必须精确替换而不是全局子串替换。
- **数据行（行 ≥6）没有任何静态填充**；口语打卡颜色全部来自条件格式（`<4` 红 / `≥7` 绿，dxf 实心填充写在 `bgColor`）；而且**睿学的 dxf 顺序与好学/精学相反**（好学/精学 dxf0=绿、dxf1=红；睿学 dxf0=红、dxf1=绿），不能按 dxfId 硬编码红绿。
- 好学 `模板` sheet 并非空表：含 15 个英文名 + 1 个仅中文名的跟补行和占位值；三个工作簿的模板都带名单行。必须按 sheet 名/无课次排除，不能只靠“是否有学生数据行”筛候选。
- 好学 sheet `11` 标题是 `Lesson10`（以标题为准，课次冲突告警）；好学 sheet `14` 标题只写 `Lesson`（无数字），按纯数字 sheet 名兜底为 14。清单 9.1 只笼统提到“部分 sheet 只写 Lesson”，未点名 14。
- 黄金数复核全部通过：好学 L16 **+27**（16 人）、精学 L16 **+13**（9 人，隐藏 2）、睿学 L16 **+19**（11 人，隐藏 2）、好学 L1 **−2**（19 人）、好学 L15 **−1**（15 人，隐藏 1；勾选包含隐藏行时隐藏生 −2、合计 −3）。逐生结果与清单 6.3 量化校验表完全一致（脚本 158 条断言 + 自检 557 条断言全过）。
- 更正场景：睿学 L16 `Ben`（第 7 行）Reading `未完成`→`100`，该生差值 **+2**（`HOMEWORK_MISSING` +1、`PRACTICE_FULL` +1）；口语 6 天→5 天 + 红色实心覆盖（`Jade`，第 14 行），该生差值 **−2**（`ORAL_PASS` −1、`ORAL_MISS` −1，颜色优先并告警）。
- 9 个 xlsx 合计 5,376,517 bytes（5.13 MB），单个最大 1,388,966 bytes（<1.5 MB）；其中 4 个保留 `cellimages`/表头图标/媒体。全部可被 WPS 正常打开，openpyxl 读回与原始文件逐单元格核对：非姓名单元格、隐藏行、合并、CF 规则数、样式/主题/cellimages/media 完全一致（去图标 fixture 仅第 3 行图标单元格按设计清空且保留样式）。

## 1. 真实工作簿清单

| 键 | 班级 | sheet 数 | sheet 顺序 | 说明 |
| --- | --- | --- | --- | --- |
| haoxue | 好学 WX5（标题 `E4好学WX5`） | 16 | `模板, 16, 15, 14, 13, 12, 11, 9, 8, 7, 6, 5, 4, 3, 2, 1` | 没有名为 10 的 sheet；sheet `11` 标题 `Lesson10`；sheet `14` 标题只写 `Lesson` |
| jingxue | 精学 WX86（标题 `E4精学WX86`） | 16 | 同上 | 没有名为 10 的 sheet；sheet `11` 标题 `Lesson11`、`5–20` 行全部隐藏 |
| ruixue | 睿学 WX7（标题 `E4睿学WX7`） | 5 | `模板, 16, 15, 14, 13` | 只有 4 课数据 |

所有工作簿：`docProps/app.xml` 的 `Application=Kingsoft Office`，`calcPr calcId="191029"`，每张 sheet 配一条隐藏的 `_xlnm._FilterDatabase` 定义名（`模板!$A$2:$Q$25` 之类）与 `autoFilter`/`sortState`。

## 2. 真实文件结构结论

### 2.1 标题与课次解析

- 标题在合并单元格 `B1`（`B1:Q1` / `B1:R1` / `B1:T1`），格式 `Leon老师秋季 E4xxx 学情反馈表\nLessonN`（`\n` 是单元格内换行）。
- 解析结果（标题 `Lesson\s*(\d+)` 优先 → 否则纯数字 sheet 名）：
  - 好学 `16…11`、`9…1`：标题课次 = sheet 名（sheet `11` 除外，标题是 `Lesson10`）。
  - 好学 `14`：标题 `…\nLesson` 无数字 → 课次 14 来自 sheet 名；`titleLessonNo=null`、`lessonNoSource="sheetName"`、无冲突。
  - `模板`（三本）标题同样只写 `Lesson`，sheet 名非数字 → `lessonNo=null`，需手动填课次；且 `模板` 不作为默认候选。
  - 精学/睿学所有课次 sheet 标题都带正确 `LessonN`（目标 L16 为 `Lesson16`）。

### 2.2 表头区与列布局

- 表头区固定在第 2–5 行：
  - 第 2 行：分组表头（合并，如 `B1:Q1` 标题、`A2:A5` 中文名、`B2:B5` 英文名、`C2:H2` 课堂表现、`I2:J2` 课前检测、`K2:O2` 习题练习、`Q2:Q5` 右侧重复英文名；合并区左上角有值，其余单元格为空）。
  - 第 3 行：每项目列一个 `=_xlfn.DISPIMG("ID_…",1)` 图标（`J` 列无图标，`I3:J3` 合并）；行高 88.9。
  - 第 4 行：项目名（含换行，如 `课文背诵\n（录像发群）`、`IP\n小猴子练习册`、`每日口语打卡（4天达标，7天全勤）`）。
  - 第 5 行：提示（`✅`、`100分`、`满分100\n错1扣5分`、`天数` 等），不参与计分。
  - 第 6 行起：学生行；末尾有 `【课堂表现】…【奖励】…【惩罚】…` 备注合并行（好学 sheet 4/5 在 `B26:Q26` 或 `B26` 区域；好学 L1 在 `B26:Q26`）。

目标 layout（由 `scripts/feedback_rules.detect_sheet_layout` 定位）：

| 工作簿/sheet | 名称表头行 | 中文名列 | 序号列 | 主英文名列 | 右侧重复英文名列 | 项目列范围 | COUNTIF 列 | 合并示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 好学 L16 / L15 | 2 | A | — | B | Q | C–P（14 列） | R | `B1:Q1, A2:A5, B2:B5, Q2:Q5, C2:H2, I2:J2, K2:O2, I3:J3` |
| 好学 L1 | 2 | A | B | C | —（无） | D–P（13 列） | —（无） | `B1:P1, A2:A5, B2:B5, C2:C5, D2:I2, K2:P2, B26:Q26` |
| 精学 L16 | 2 | A | — | B | R | C–Q（15 列） | S | `B1:R1, A2:A5, B2:B5, R2:R5, C2:H2, I2:J2, K2:P2, I3:J3` |
| 睿学 L16 | 2 | A | — | B | T | C–S（17 列） | U | `B1:T1, A2:A5, B2:B5, T2:T5, C2:H2, I2:J2, K2:R2, I3:J3` |

各列策略：

| 列（好学 L16） | 表头 | 策略 |
| --- | --- | --- |
| C | 出勤 | `attendance` |
| D–H | 专注力 / 互动 / 坐姿 / 纪律 / 卫生 | `classroom_record`（5 列，任何值 0） |
| I | 单词默写 | `dictation_word` |
| J | 不规则默写 | `dictation_irregular` |
| K | 课文背诵（录像发群） | `recitation` |
| L | 词汇抄写 4英1中 | `copy` |
| M / N / O | IP 小猴子练习册 / Listening 听力练习册 / Grammar 语法练习册 | `practice` |
| P | 每日口语打卡（4天达标，7天全勤） | `oral_days` |
| Q / R | 英文名（重复）/ COUNTIF | 忽略 |

其它变体：精学 L16 多 `M=LIU 综合练习册`（其余 N=IP、O=Listening、P=Grammar、Q=口语、R=重复英文名、S=COUNTIF）；睿学 L16 为 `M=Writing Booster、N=Read Better、O=Workbook、P=Listening、Q=Grammar、R=Reading` 六本练习册，`S=口语`、`T=重复英文名`、`U=COUNTIF`；早期好学 L1–L3 无右侧重复列，J=单词默写（无“不规则默写”列）；好学 L4/L5/L9 有右侧重复列 + COUNTIF；好学 L6–L8 有重复英文名列但没有 COUNTIF；部分早期 sheet 用 `GB\n听力部分 / GB\n语法部分 / GB\n阅读部分`（也是 practice，表头为 `GB…`，靠“位于词汇抄写与口语之间 + 非特殊列 → practice”识别）。口语列在早期 sheet（如 L3 之后的某些课）表头是 `每日口语打卡（9.19-9.25）`，必须用“包含 `口语打卡`”识别。

### 2.3 数据行、名单变化、隐藏行、跟补行、模板

- 数据区从第 6 行开始，目标 sheet 的数据行范围：
  - 好学 L16：6–21 行（16 人，无隐藏）；L15：6–21 行（16 行，其中 **14 行隐藏** → 15 可见 + 1 隐藏）；L1：6–24 行（19 人，无隐藏，25 行为空序号）。
  - 精学 L16：6–16 行（11 行，其中 **11、13 行隐藏** → 9 可见 + 2 隐藏；第 17 行是跟补行，无主英文名）。
  - 睿学 L16：6–18 行（13 行，其中 **12、16 行隐藏** → 11 可见 + 2 隐藏；第 19 行是跟补行，无主英文名）。
- 整本隐藏行（行号）：
  - 好学：`16:[]`、`15:[14]`、`14:[13,17]`、`13:[17,18]`、`12:[]`、`11:[]`、`9:[]`、`8:[6,12,20,22]`、`7:[17,20,21,26,27]`、`6:[12,15,19,20,23]`、`5..1:[]`、`模板:[]`。
  - 精学：L16 `[11,13]`；L15/L14 `[11]`；L11 `[6..20]`（几乎整表隐藏）；L8 `[16]`；L6 `[13]`；其余无。
  - 睿学：L16 `[12,16]`；L15 `[12]`；其余无。
- 隐藏行里仍有部分值（如精学 L16 隐藏行只有课文背诵 `未完成` + 口语 0；睿学 L16 隐藏行 1 个是请假+课文✅+口语1，另 1 个是调课+课文未完成+口语0），跳过时不能把这些行的值算给任何人，也不能把其姓名带入可见行。
- **跟补行**：主英文名为空、中文名列有名字、出勤列= `跟补`、仍有课堂表现/默写等成绩；表外侧边列写着其英文名或首字母（好学 15 课 `S22`、14 课 `S22`；精学 15 课 `T17`、`T18`；睿学 15 课 `V19` 只有一个字母）。这些行**不是学生行**（主英文名为空即止/跳过），不计分；但脱敏必须处理这些中文名 + 侧边英文名/首字母。
- **模板 sheet 带名单**：好学 `模板` 有 15 个英文名 + 1 个仅中文名的跟补行（`A21` 有名字、`B21` 空、`C21='✅'`，各成绩全空、课文背诵均为 `未完成` 占位）；精学 `模板` 11 行、睿学 `模板` 13 行。按规则直接算会得到“每人 −1”之类的假数据，因此候选筛选必须排除 `模板`/`说明`（脚本条件：结构完整且 sheet 名不等于模板类名称；`模板` 的 `isCandidate=false`）。
- 名单变化明显：早期课与后期课学生集合不同（如 L1 有 19 人而 L16 有 16 人；同一英文名可跨课复用）。
- **主名称列判定要小心**：好学 sheet 6 的右侧重复英文名列 `Q23` 写了一条隐藏的跟补英文名（主列 `C` 同行是空的），使 Q 列非空字符串计数（19）反超主列 C（18）。因此主名称列应取“最左侧有数据的 `英文名` 表头候选列”，其右侧同名候选列才是重复英文名列（脚本已按此实现，否则 sheet 6 会把 Q 当主列、把 C 的名字当“表外散落姓名”）。

### 2.4 值词表（三本工作簿全量扫描，行 ≥6）

| 逻辑列 | 实际出现的值（规范化前原文） |
| --- | --- |
| 出勤 | `✅`、`√`、`跟补`、`调课`、`迟到`（数据中仅睿学出现；三本 DV 列表都含 `迟到`）、`请假`、`缺勤`、`网课` |
| 课堂表现五列 | `100`、`95`、`90`、空白 |
| 单词默写 | 数值 `25,30,35,45,50,55,60,65,70,75,80,85,90,95,97.5,100`；`/`、`未完成`、`加油`、`迟到`、`迟到未完成`、`订正`、空白 |
| 不规则默写 | 数值 `0,60,65,70,75,80,85,90,95,100`；`/`、`未完成`、`加油`、`迟到`、`迟到未完成`、`补`、空白 |
| 课文背诵 | `✅`、`未完成`、`未按时完成`、空白（规则同时接受 `√/✓/☑`） |
| 词汇抄写 | `100`、`免抄`、`需要订正`、`未写中文`、`书写潦草`、`未完成`、空白 |
| 练习册（IP/Listening/Grammar/LIU/Writing Booster/Read Better/Workbook/Reading/GB 三部分） | 数值 `0,25,35,45,55,60,65,70,75,80,85,87.5,90,92.5,95,97.5,100`；`/`、`未完成`、`没带`、`未带`、`未带教材`、`忘带`、`订正`、`需订正`、`已订正`、`写错了`、`补`、`已完成`、`加油`、空白（规则还兼容 `未带学具` 等见 9.3 词表） |
| 每日口语打卡 | 数值 `0–8`、`/`、空白（8 天只在精学非目标课出现；目标 L16 最大 7 天，睿学 L16 最大 6 天） |

说明：`迟到未完成` 在真实样本只出现在单词/不规则默写（未在练习列出现）；`未按时完成` 只出现在课文背诵；`√` 只出现在早期好学 L1–L3 的出勤/课文提示；`迟到` 在默写里是单独值，需触发迟到但不触发不合格。

### 2.5 条件格式、dxf 与静态填充

- 三本工作簿的 `styles.xml`：`fills` 37 项（0 none、1 gray125、2–12 为表头用实心 RGB、10/11 为口语红绿、13–36 为 theme 色系）、`dxfs` 分别为 22 / 22 / 19 条。
- **dxf 颜色（只列与口语/背诵有关的）**：

| 工作簿 | dxf0 | dxf1 | 斑马纹 dxf | 其它 |
| --- | --- | --- | --- | --- |
| 好学 | 绿：`bgColor FFC6EFCE`、字体 `006100` | 红：`bgColor FFFFC7CE`、字体 `9C0006` | dxf3 `bgColor D9E1F4` | dxf2/dxf4 仅字体绿（无填充），用于 `=100` |
| 精学 | 同好学（0=绿，1=红） | 同好学 | dxf2 `D9E1F4` | 同好学 |
| 睿学 | **红：`bgColor FFFFC7CE`**、字体 `9C0006` | **绿：`bgColor FFC6EFCE`**、字体 `006100` | dxf2/3 `D9E1F4` | — |

  dxf 的实心填充把颜色放在 **`bgColor`**（`<patternFill patternType="solid"><bgColor rgb="FFFFC7CE"/></patternFill>`，没有 `fgColor`）——解析 dxf 时必须同时接受 `bgColor`/`fgColor`。红绿判断不能按 dxfId 写死。
- 目标 sheet 的条件格式规则（原始 XML）：

| sheet | 口语列规则 | 背诵列规则 | dataBar | 斑马纹 |
| --- | --- | --- | --- | --- |
| 好学 L16 / L15 | `P6:P25`: `cellIs lessThan 4 → dxf1(红)`（prio 1）、`greaterThanOrEqual 7 → dxf0(绿)`（prio 2） | `K6:K25`: `equal "未完成" → dxf1(红)`（prio 4）、`equal "✅" → dxf0(绿)`（prio 3） | 5 条（`M,N,O,I:J,M:O`） | 无 |
| 精学 L16 | `Q6:Q25`: `<4 → dxf1(红)`、`≥7 → dxf0(绿)` | `K6:K25`: 同好学 | 6 条（`N,O,P,Q,I:J,M`） | 无 |
| 睿学 L16 | `S6:S25`: `<4 → dxf0(红)`（prio 2）、`≥7 → dxf1(绿)`（prio 3） | `K6:K25`: `equal "未完成" → dxf0(红)`、`equal "✅" → dxf1(绿)` | 多条（M,N,O,P,Q,R,I:J 及个别单格/短区，共 9 条左右） | 无 |
| 好学 L1 | **没有** `<4`/`≥7` 规则；`P6:P25` 只有 `equal 100 → dxf2`（仅字体绿）、dataBar、斑马纹 | 无背诵规则 | 多条 | 有：`MOD(ROW(),2) → dxf3(蓝 D9E1F4)`，`sqref` 为多段空格分隔（如 `A6:K6 A7:K13 A14:K14 …`） |

  好学 L1 还有 `J6:J25 equal 100 → dxf2`、`M6:M25 equal 100 → dxf4`、`N/O/P6:P25 equal 100 → dxf2/dxf4` 等“字体变绿”规则（无填充色，对口语颜色无语义）。整本共 20 条规则。精学/睿学的“口语列无数据行命中绿色”在目标 L16 中成立（睿学 L16 没有 ≥7 天的学生，所以可见行只命中红规则；CF 绿色规则本身仍在）。
- **x14 扩展**：sheet XML 末尾 `extLst` 里还有 WPS/Excel 的 `x14:conditionalFormatting`（dataBar 扩展等）；openpyxl 加载时会报 `Unknown extension is not supported` / `Conditional Formatting extension is not supported`，只读解析不受影响。**不要用 openpyxl 重存原始文件**（会丢 x14 扩展、cellimages、公式缓存值）。
- **静态填充**：
  - 表头行：`B1=E0F3FF`（标题淡蓝）、`B2=E3F2D9`、`C2=D2F4F2`、`I2=FFF3CA`、`K2=E3F2D9`、`Q2/T2/R2` 等（课堂表现淡青、默写淡黄、课文/抄写/练习淡绿）。
  - **数据区（行 ≥6，三个工作簿全部 sheet）静态实心填充数为 0**（全表扫描确认）。因此真实文件的口语颜色 100% 由条件格式产生；要测“静态色优先 / 颜色与天数冲突”只能靠合成 edge fixture（`ruixue-l16-edge-oral-red.xlsx`，在 `S14` 写入 5 并给单元格套红色实心 fill `FFFFC7CE`）。
- 数据有效性（`<dataValidation>`）：
  - 好学 L16/L15：3 条 list —— `C6:C25` 出勤 `"✅,跟补,调课,迟到,请假,缺勤,网课"`、`K6:K25` 背诵 `"✅,未按时完成,未完成"`、`L6:L25` 抄写 `"100,免抄,书写潦草,需要订正,未写中文,未完成"`。
  - 好学 L1：出勤 `D6:D25` 用 `√` 开头；背诵 `K6:K25` 的列表只有 `"√"`；抄写同上。
  - 精学 L16 / 睿学 L16：在 3 条 list 之外各有 1 条 **没有 `type`/`formula1` 的 `<dataValidation>`**（WPS 扩展下拉，`sqref="M12 M6:M10 M13:M25"` / `"M11:N11 M6:M10 M12:M25"`）；解析时不能假设每条 DV 都有 type。

### 2.6 右侧重复英文名列与 COUNTIF 列

- 右侧重复 `英文名` 列：分组表头合并（如 `Q2:Q5`），第 2 行有值 `英文名`，学生行逐行重复主英文名（隐藏行也重复）；跟补行（主英文名空）该列也为空（个别跟补生名字写在更右侧，见 2.3）。
- COUNTIF 列紧挨右侧重复英文名列的右边一列；`R6:R25` / `S6:S25` / `U6:U25` 共 20 行，**共享公式**：首行是 master（`<f t="shared" ref="R6:R25" si="0">公式</f><v>缓存值</v>`），其余行是 `<f t="shared" si="0"/><v>缓存值</v>`。公式原文（以第 6 行为例）：
  - 好学 L16：`=COUNTIF(I6:J6,100)+COUNTIF(K6,"✅")+COUNTIF(M6:O6,100)+COUNTIF(P6,">=7")+COUNTIF(P6,">=4")`（R6 缓存 6）
  - 精学 L16：`=COUNTIF(I6:J6,100)+COUNTIF(K6,"✅")+COUNTIF(M6:P6,100)+COUNTIF(Q6,">=7")+COUNTIF(Q6,">=4")`（S6 缓存 4）
  - 睿学 L16：`=COUNTIF(I6:J6,100)+COUNTIF(K6,"✅")+COUNTIF(M6:R6,100)+COUNTIF(S6,">=7")+COUNTIF(S6,">=4")`（U6 缓存 3）
- 这正对应“每个默写/练习满分 +1、背诵 ✅ +1、口语 ≥7 计 2、≥4 计 1”的原始口径；但它**不包含**迟到、未完成、不合格、词汇抄写等扣分项，也不能替代最终规则库，只能全部忽略。COUNTIF 列右侧再无有效数据列（但 `template` 外存在上述跟补生名字散落在 `S/T/V` 列的情况，定位项目列时必须到右侧重复英文名列前一列为止）。
- 解析定位建议：项目列 = 出勤列 …（右侧重复英文名列 - 1）；若没有右侧重复英文名列（好学 L1–L3），项目列 = 出勤列 … 项目名行最后一个非空表头列。

### 2.7 DISPIMG / cellimages / 媒体

- 表头图标公式：`<c r="C3" s="18" t="str"><f>_xlfn.DISPIMG(&quot;ID_E8AB…&quot;,1)</f><v>=DISPIMG("ID_E8AB…",1)</v></c>`（公式 + 缓存字符串各出现一次 ID）。数据行没有 `DISPIMG`，也没有嵌入图片。
- `xl/workbook.xml.rels` 用 WPS 自定义关系类型 `http://www.wps.cn/officeDocument/2020/cellImage` 指向 `cellimages.xml`；`[Content_Types].xml` 有 `<Override PartName="/xl/cellimages.xml" ContentType="application/vnd.wps-officedocument.cellimage+xml"/>`。
- `xl/cellimages.xml` 结构：`<etc:cellImages><etc:cellImage><xdr:pic><xdr:nvPicPr><xdr:cNvPr id=".." name="ID_…" descr="图片N"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdN"/>…`。`xl/_rels/cellimages.xml.rels` 把 `rIdN → media/imageK.png`（相对 `xl/`）。
- 规模：好学 19 个 `cellImage` 条目 / 18 条 rels（两条 ID 共用 `rId2`）/ 16 个 sheet 各 1 个 `drawing*.xml`（指向 `image1.jpeg`，108 KB，logo/装饰，全部 sheet 复用）+ 18 个图标 png，`media` 共 19 个文件（~1.25 MB）；精学 20 条 / 19 rels / 16 drawings / media 20 个；睿学 16 条 / 16 rels / 5 drawings / media 17 个。
- 每张 sheet 的 `xl/worksheets/_rels/sheetN.xml.rels` 只有 1 条关系：`drawing → ../drawings/drawingK.xml`；`drawingK.xml.rels` → `../media/image1.jpeg`。
- 表头第 3 行实际带图标的单元格数：好学 L16 13 个（C,D,E,F,G,H,I,K,L,M,N,O,P），精学 L16 14 个、睿学 L16 16 个。
- 注意：`autoFilter` 的缓存筛选条件里也有一条把 `=DISPIMG("ID_…",1)` 当字符串的 `<filter val="…">`（WPS 把图标单元格的公式缓存进了筛选列表），它不是单元格图片，解析时只处理 `<c>` 单元格，不要扫描整段 XML 找 DISPIMG。
- 其它 XML：`xl/workbook.xml` 里有 `<mc:AlternateContent>…<x15ac:absPath url="C:\Users\…\桌面\26秋\"/></mc:AlternateContent>`（本地绝对路径，脱敏时删除）；`docProps/core.xml` 有 `dc:creator`、`cp:lastModifiedBy`、`created/modified`；`docProps/custom.xml` 有 `CalculationRule`、`KSOReadingLayout` 等 WPS 属性。

### 2.8 与清单 9.1 / 13.2 的出入与补充发现

1. **模板 sheet 有名单和占位值**：好学模板 15 英文名 + 1 个仅中文名的跟补行（第 21 行）；直接按规则计算会得到 15 人各 −1。清单 9.1 说“`模板` + 15 个 lesson sheet”但没说模板里有姓名；脱敏必须覆盖模板，候选筛选必须排除模板（按 sheet 名/课次，不是看有没有数据行）。
2. **好学 sheet 14 标题无数字**：标题为 `…\nLesson`，来自清单未点名的第 4 种情况；需按 sheet 名兜底 `lessonNo=14`，不产生冲突告警。好学 L16 正常为 `Lesson16`。
3. **好学 L1 是“旧模板”**：无右侧重复英文名、无 COUNTIF、口语列没有 `<4`/`≥7` 条件格式、背诵列 DV 列表只有 `"√"`、出勤 DV 用 `√` 开头、有斑马纹；同日期的 L2/L3 同属早期布局，L4 以后逐步加入右侧列。解析器不能假设每个 sheet 都有重复列/COUNTIF/口语红绿 CF。
4. **好学 L6–L8 有重复英文名列但没有 COUNTIF**；L9 主列 C、重复列 R、COUNTIF 列 S。列定位不能假设“重复列右一列一定是公式列”。
5. **睿学 dxf 红绿顺序与好学/精学相反**，必须按实际颜色判断；dxf 颜色在 `bgColor` 不是 `fgColor`。
6. **真实数据没有静态填充**：三本工作簿数据区（行 ≥6）全部无 solid fill；口语的“静态色优先”在真实文件上不会触发，只能由合成 edge fixture 测。
7. **跟补行与表外姓名列**：主英文名为空但有中文名/`跟补`/成绩；好学 `S22`、精学 `T17/T18`、睿学 `V19` 等列还有跟补生英文名/单字母。它们不是学生行，但脱敏要处理（否则泄漏真实姓名，睿学 `V19` 只有单字母 `T`，脚本按姓名键精确处理 sharedStrings）。
8. **好学 sheet 6 的重复英文名列多一条隐藏姓名**（`Q23`），按“数据最多”选主名称列会选错，需取最左侧有数据的候选。
9. **跟补生可能在主名称列为空但模板/隐藏行有值**：hidden row 判定用 `<row hidden="1">`（openpyxl `row_dimensions[r].hidden`），数据区止于主名称列连续空（脚本用连续 2 行空 / 备注 `【` / 合计等停止）。
10. **精学/睿学有 1 条无 type 的 `<dataValidation>`**（WPS 扩展下拉），openpyxl 读为 `type=None`，解析时要容错。
11. **8 天与 `迟到未完成`**：目标 L16 没有 8 天（8 天在精学其它课）；`迟到未完成` 只在样本的默写列出现。规则按 6.3 已覆盖，黄金数据未直接命中。
12. **13.2 的“逐人姓名”与假名**：原始截图/清单里的学生姓名不入库；黄金 JSON 中为假名。逐行 `requestedDelta` 与清单 13.2 表中数值逐项一致（`expected-summary.json` 以行号→差值的形式固化，共 16+15+9+11+19 行全部核对）。
13. **更正期望**：清单提示“期望 +4？”是笔误；代码现算 Reading `未完成`→`100` 的差值是 **+2**（−1 未完成取消 + 1 满分），与 13.2 的 +2 一致。

## 3. 脱敏方案与假名映射

### 3.1 流程（`scripts/anonymize_fixtures.py`）

1. 以只读方式打开三份真实 xlsx；用 openpyxl 网格 + 自研 layout 扫描每个 sheet 的名称列（主英文名、右侧重复英文名、中文名）在数据起始行之后的所有字符串，并额外扫描数据区内、名称列之外的纯拉丁短字符串（跟补生外侧名字，正则 `^[A-Za-z][A-Za-z .'\-]{0,19}$`）。
2. 按班建立映射（见 3.2），生成假名。
3. 在 zip/XML 层做精确替换（不改其它字节）：
   - `xl/sharedStrings.xml`：对文本**精确等于**某个真实姓名的 `<si>` 整条改写为 `<si><t>假名</t></si>`；不改变索引，不改其它 si；若引用被改写 si 的单元格不在姓名单元格集合中则直接报错（本次全部在集合内）。
   - 各 sheet XML：`<filter val="…">`（autoFilter 缓存）中精确等于真实姓名的值同步替换；`t="inlineStr"` 单元格文本若为真实姓名则替换（本次真实文件未出现 inlineStr 姓名，代码保留支持）。
   - `xl/workbook.xml`：删除含 `absPath` 本地路径的 `<mc:AlternateContent>` 块。
   - `docProps/core.xml`：`creator`/`lastModifiedBy` 改为 `class-pets fixtures`，`created/modified` 固定 `2026-01-01T00:00:00Z`；`docProps/app.xml` 按实际 sheet 列表重写；`custom.xml` 保留。
4. 泄漏自检（任何一条不满足即抛错中止）：脱敏后全部 xml/rels 文本中不得出现任何长度 ≥2 的真实姓名子串；单字符姓名不得仍作为 sharedStrings 整条文本存在；不得出现 `absPath` / `C:\Users`。统计本次改写：好学 `persons=37, en=30, cn=33, strayCells=2, siRewritten=63`；精学 `25 / 20 / 23 / 2 / 43`；睿学 `16 / 14 / 15 / 1 / 29`。
5. 由脱敏后的整本 zip 在内存中派生 fixture（3.3），再写盘；映射表只写 `%TEMP%/class-pets-fixture-mapping/mapping-*.json`，脚本拒绝把映射目录设在仓库内。
6. 生成完毕后调用 `generate_golden.py`（黄金 JSON + 断言），最后可跑 `probe_fixtures.py`。

### 3.2 假名映射规则

- **每班独立**：好学、精学、睿学各自从池头开始分配；不同班同一假名不代表同一真实学生。
- **分配顺序**：工作簿 sheet 顺序（`模板 → 16 → … → 1`）→ 行号升序（数据起始行起）→ 名称列序（主英文名、右侧重复英文名、中文名）→ 该 sheet 的散落英文名。英文名 key = 去首尾空白、压缩连续空白、casefold；中文名同理。
- **同行配对**：一行里先给英文名分配/复用 index；中文名若未映射过，优先挂到同行的第一个英文 index 的槽位；该槽位已有中文名则新开 index。只出现在中文名列的名字（跟补行/仅中文名行）也会分到自己的 index 与假名。英文列里混入的中文名（如精学 sheet 11 的 `B21`）按“英文列”规则替换为假名英文名。
- **固定假名池**（按序；实际生效会跳过被过滤的候选）：
  - 英文池：`Ava, Ben, Cara, Drew, Fay, Gus, Hana, Ivan, Jade, Kai, Lena, Milo, Nora, Owen, Pia, Quin, Remy, Sara, Theo, Uma, Vic, Wren, Xena, Yuri, Zane, Aiden, Bella, Coco, Dylan, Emma, Finn, Gina, Hugo, Iona, Jace, Kira, Maya, Noah, Opal, Pete, Quinn, Rosa, Sam, Tara, Ula, Vera, Xyla, Yara, Zack, Abel, Blair, Cleo, Dean, Etta, Fred, Gala, Hank, Ines, Joel, Koby, Lucy, Mark, Nina, Oren, Pearl, Rory, Seth, Tess, Ugo, Vito, Addie, Bobo, Cato, Dina, Fifi, Gwen`（76 个；耗尽回退 `ZedNNN`）。
  - 中文池：`安然, 贝宁, 晨星, 丁一, 恩泽, 方舟, 谷雨, 涵月, 嘉木, 可心, 乐言, 明轩, 宁远, 平川, 青禾, 若水, 天朗, 望舒, 心怡, 知夏, 子墨, 云舒, 星野, 书瑶, 景行, 清和, 南乔, 北辰, 知远, 沐阳, 初晴, 予安, 念慈, 嘉言, 画意, 诗涵, 语桐, 梓涵, 浩然, 宇轩, 欣怡, 雨桐, 佳宁, 博文, 思远, 晓彤, 天佑, 梦瑶, 俊熙, 诗琪, 一鸣, 明哲, 雅静, 书豪, 静怡, 文博, 小满, 立夏, 白露, 秋分, 冬至, 春晓, 夏至, 霜降, 惊蛰, 谷风`（66 个；耗尽回退 `匿名NNN`）。
- **子串过滤（双保险）**：固定池在入库前已剔除所有会与真实姓名互为子串的常见名（因此脚本/文档字面量本身也不含任何真实姓名或其子串）；运行时仍会对每个候选再做一次检查——若与任意真实姓名（长度 ≥2，英文忽略大小写）互为子串则跳过，以便改用其他源文件时同样安全。因此好学实际映射从 `Ava, Ben, Cara, Drew, Fay, Gus, Hana, Ivan, …` 起步，输出中不会出现任何真实姓名子串。
- 例（好学目标课，与清单顺序一致）：L16 行 6…21 对应假名 `Ava, Ben, Cara, Remy, Drew, Fay, Gus, Hana, Ivan, Jade, Kai, Lena, Milo, Nora, Owen, Pia`；L15 第 14 行隐藏生为 `Ivan`；精学 L16 隐藏生 `Gus, Ivan`；睿学 L16 隐藏生 `Hana, Lena`，Reading 更正对象 `Ben`（第 7 行），口语红覆盖对象 `Jade`（第 14 行）。**本文件不提供真实→假名对照**；对照表只在 `%TEMP%/class-pets-fixture-mapping/`。

### 3.3 子集派生与图标策略

- `haoxue-multi.xlsx`：整本脱敏副本（16 sheet 全保留，含 `definedNames`/全部 drawings/cellimages/media），仅重写 `app.xml`、`workbook.xml` 去 `AlternateContent` 并给 `calcPr` 加 `fullCalcOnLoad="1"`。与真实文件相比 part 数相同（95），`styles.xml`、`theme1.xml`、`cellimages.xml`、全部 `drawings/*`、`media/*` 字节级一致。
- 单 sheet 提取（`haoxue-l16/l15/l1`、`jingxue-l16`、`ruixue-l16`、`ruixue-l16-single`）：重写 `xl/workbook.xml`（只留选中 sheet，保留原 sheet 名/sheetId/r:id；`bookViews` 重写为 `activeTab=0 firstSheet=0`；移除 `definedNames`；`calcPr` 加 `fullCalcOnLoad="1"`）、`xl/_rels/workbook.xml.rels`（只留选中 sheet + styles/sharedStrings/theme + 可选 cellImage 关系）、`docProps/app.xml`、`[Content_Types].xml`（按实际保留 part 过滤 Override）、`sharedStrings.xml`（保留全部 si，`count` 改为子集实际引用数，`uniqueCount=si 数`）。样式/主题/字体/列宽/隐藏列/合并/CF/静态填充/公式缓存/数据有效性原样。
- **保留图标**：`sheet.xml` 原样；一并复制该 sheet 的 `_rels`、`drawingK.xml`、`drawingK.xml.rels`、`image1.jpeg`、`cellimages.xml` 及其 rels 与全部 16–19 个图标 png。用于 `haoxue-multi`、`haoxue-l16`、`jingxue-l16`、`ruixue-l16`。
- **去图标（为体积）**：`haoxue-l15`、`haoxue-l1`、`ruixue-l16-single`、两个 edge fixture。把 `<c …><f>DISPIMG(…)</f><v>…</v></c>` 替换为 `<c r="…" s="原样式"/>`（保留原样式，如 C3 仍为 D2F4F2 淡青、I3 仍为 FFF3CA 淡黄），删除 `<drawing …/>`，不打包 sheet rels/drawing/cellimages/media；文件 ~13–14 KB。`ruixue-l16-single.xlsx` 即模拟“复制到新工作簿只保留单课表且丢图标”的场景（标题、合并、隐藏行、CF+dxf、静态表头填充、右侧重复列、COUNTIF 公式+缓存、DV 全保留）。
- 所有单 sheet 子集的 sharedStrings 仍包含整本的所有假名（未使用的假名条目只是冗余文本，5 KB 左右，无真实姓名）；每份 sheet 的 `[Content_Types].xml`、rels 已通过悬空关系检查。

### 3.4 隐私泄漏面清单（脱敏必须覆盖）

| 位置 | 说明 | 处理 |
| --- | --- | --- |
| `sharedStrings.xml` | 学生英文名/中文名各占一条 `<si>`；存在“某个真实英文名是另一个真实英文名前缀”的情况（同班同时有这两个学生） | 按 si 精确匹配改写，**禁止全局子串替换** |
| sheet XML `autoFilter` → `<filter val="…">` | 缓存了该列出现过的姓名（如某旧 sheet 的筛选列表），扫描整包文本会发现姓名 | 正则精确替换 `val` 值 |
| 模板 sheet | 含整班名单 + 占位值 | 与普通 sheet 一样全量脱敏（模板也在 `haoxue-multi` 里） |
| 跟补行中文名（A 列）与表外侧边英文名（S/T/V 列） | 主英文名列为空，不在常规名单；睿学出现单字母 `T` | 名称列全行扫描 + 表外纯拉丁短串扫描；单字符姓名按 sharedStrings 精确匹配处理并做整条泄漏检查 |
| `xl/workbook.xml` → `absPath` | 含本机用户名/桌面路径 | 删除 `mc:AlternateContent` 块 |
| `docProps/core.xml` | 作者/最后修改者/时间 | 统一替换为 `class-pets fixtures` 与固定时间 |
| `docProps/app.xml` | 工作表清单（含 sheet 名，无学生名） | 子集/整本都按实际 sheet 重写 |
| `inlineStr` | 本次真实文件未出现，但保留处理路径 | 若单元格文本精确为姓名则替换 |

映射表（`%TEMP%/class-pets-fixture-mapping/mapping-*.json` 与 `edge-targets.json`）含真实姓名，只供本机排查，**不得提交**；`.gitignore` 建议忽略 `*.mapping.json` 之类（由仓库配置负责人处理，本脚本不写仓库外文件）。

### 3.5 合成 edge fixture

以 `ruixue-l16-single.xlsx` 为基线，纯 XML 层小改动（保留 CF、公式、缓存值、隐藏行）：

1. `ruixue-l16-edge-reading-100.xlsx`：定位条件“可见学生中 Reading 列 = `未完成` 且不规则默写数值 < 100 的第一行”（唯一命中 `Ben`，第 7 行），把 `R7` 改为数值 `100`（共享字符串 cell 改为纯数值 cell，保留原样式 s=33）。该生 `requestedDelta` 0 → +2，全班 19 → 21。
2. `ruixue-l16-edge-oral-red.xlsx`：定位“可见学生中口语天数 = 6”的唯一行（`Jade`，第 14 行），把 `S14` 改为数值 `5`，并在 `styles.xml` 的 `fills` 追加/查找红色实心填充 `FFFFC7CE`，复制该单元格原 `xf` 生成一个新 `xf`（`fillId=红, applyFill=1`）挂到 `S14`（新 `cellXfs` 索引），不动 CF。结果：静态红优先于数值（5 天本应 +1）→ `打卡未达标 −1`；该生 +3 → +1（差值 −2），全班 19 → 17，并产生“口语颜色与天数不一致：5 天被标红，按颜色计 打卡未达标 −1”警告。

## 4. xlsx XML 解析要点（给 `apps/web/src/lib/xlsx` 的实现提示）

1. **读包**：`ArrayBuffer → JSZip`；先读 `xl/workbook.xml` + `xl/_rels/workbook.xml.rels` 得 sheet 名→part 路径与 `sheetId`/`r:id`；注意 rels 中同时有 worksheet、styles、sharedStrings、theme、WPS cellImage 自定义类型。
2. **单元格读取**：`<c r s t>`；`t="s"` → sharedStrings 索引；`t="inlineStr"` → `<is><t>`（可含多个 `<r><t>` rich text run）；`t="str"` → 公式的缓存字符串（如 DISPIMG、COUNTIF）；无 `t` 或 `t="n"` → 数值；`t="b"`/`t="e"`/`t="d"` 按 invalid/文本处理。空 cell 无 `<v>`。共享公式的从属 `<f t="shared" si="0"/>` 没有公式文本，但数据区单元格都是字面量，计分列不依赖公式展开；COUNTIF 整列忽略（不要解析成学生数据或项目列）。
3. **sharedStrings**：`<si>` 可能是 `<t>` 或 rich text `<r><t>` 拼接；用 `xml:space="preserve"` 保留前后空格；`count` 是引用总数、`uniqueCount` 是 si 数，不必信任（子集已重算）。
4. **表头/名称列定位**（见 2.2/2.3）：规范化表头（NFKC → 去所有空白/换行 → 小写；保留括号文本）后在 1–10 行找 `英文名/姓名/学生/name/englishname` 得名称表头行；候选中取**最左侧且有非空数据**的为主名称列，其余在右侧的同名候选列为重复列；`中文名` 开头为中文名列、`序号` 为序号列。项目名行 = 名称表头行之后首个含 `出勤`/`专注力`/`互动`/`坐姿`/`纪律`/`卫生`/`口语打卡` 的行（真实为第 4 行）；数据起始行 = 项目行 + 2；合并单元格取值需按合并区左上角填充（分组表头在第 2 行）。
5. **数据区结束**：不要信 `dimension`；从起始行扫描到 `max_row`：主英文名为空连续 2 行 / 行首 `【` / `合计|统计|平均|备注` 即止。主英文名为空的行（跟补行/备注/空行）不是学生行；即使行内有成绩也不计入。数据行 = 主英文名非空的行（隐藏行也先读出来，再按 `hidden` 分流）。
6. **列策略识别**：对每个项目列（出勤列 … 右侧重复英文名列前一列；没有重复列则到项目名行最后一个非空表头）按 6.3 顺序：`出勤*`→attendance；以 `专注力/互动/坐姿/纪律/卫生` 开头→classroom_record；`单词默写*`→dictation_word；`不规则默写*`→dictation_irregular；`课文背诵*`→recitation；`词汇抄写*`→copy；含 `口语打卡`→oral_days；其余→practice（真实文件里全部项目列都可被这 8 类覆盖；将来未知列需向导确认）。`中文名/序号/左侧英文名/右侧重复列及其右侧所有列/空列/提示行` = ignore。
7. **隐藏行**：`<row r="14" hidden="1" …>`（或 `"true"`）；还有列隐藏 `col hidden`、`sheetFormatPr zeroHeight`；真实隐藏行整行隐藏且仍带值，默认跳过并把姓名列入 `hiddenSkipped`；`includeHidden=true` 时照常计算并 `hiddenSkipped=[]`。
8. **静态填充**：`<c s="n">` → `cellXfs[n].fillId` → `fills[fillId]`；只有 `patternFill patternType="solid"` 才算；`fgColor` 可能是 `rgb`（ARGB）、`theme`+`tint`、`indexed`（64=自动/无填充）； theme 色需查 `theme1.xml` 的 `clrScheme` 并做 tint 计算（真实数据区无静态填充；edge fixture 直接用 rgb）。仅当静态颜色分类为红/绿时优先于 CF。
9. **条件格式**：
   - sheet XML 的 `<conditionalFormatting sqref="...">` 可有多段（空格分隔、可含单格、可带 `$` 绝对引用）；`<cfRule type="cellIs" operator="lessThan|greaterThanOrEqual|equal|…" dxfId priority><formula>4</formula>`；formula 中 `&quot;✅&quot;` 等需解码；
   - `dxfId` → `styles.xml` 的 `<dxfs><dxf>`：口语/背诵的填充在 `<fill><patternFill patternType="solid"><bgColor rgb="…"/>`（注意是 bgColor；`fgColor` 也要兼容）；仅字体色的 dxf（`<font><color …/>` 无 fill，如好学/精学的 `=100` 规则）**不是**口语颜色；
   - 命中判断：`priority` 小者优先（Excel 规则）；只取 `cellIs` 数值规则并按单元格数值比较（`<4`、`>=7` 等）；忽略 `expression` 斑马纹（`MOD(ROW(),2)`，蓝 `D9E1F4`）、`dataBar`、`extLst/x14` 扩展规则；同一列可能先命中蓝色/无色 dxf（如字体色规则），应跳过非红/绿继续找红/绿语义规则；
   - 颜色归类：已知红 `{FFC7CE, FF0000, C00000}`、绿 `{C6EFCE, 00B050, 92D050}`，否则 RGB 启发式（红 R≥150 且 R≥1.25G 且 R≥1.25B；绿 G≥130 且 G≥1.15R 且 G≥1.15B），其余（含蓝斑马纹）→ other（当无色计）。
10. **口语颜色/天数口径**：`/`、空白、`—`→ 0 且不告警；静态红/绿 → CF 红/绿 → 无色：红 `-1`、绿 `+2`、无色 4–6 天或 `合格` `+1`、无色 ≥7 天（含 8）`+2`、无色 0–3 天 `-1`；颜色与数值冲突仍以颜色为准并在预览告警（红但 ≥4 天、绿但 <7 天）。真实文件颜色=CF，所以数值兜底与颜色一致；静态色覆盖只在 edge fixture。
11. **DISPIMG/cellimages**：只在 `<c>` 中匹配 `DISPIMG\(\s*"?(ID_[^",)]+)"?`；在 `xl/cellimages.xml` 找 `<xdr:cNvPr name="ID_…">` 所在 `etc:cellImage` 的 `<a:blip r:embed="rIdN">` → `xl/_rels/cellimages.xml.rels` → `media/…` 字节 → SHA-256 前 16 hex；文件名大小写 `cellimages.xml`/`cellImages.xml` 都兼容。表头行（项目行之上）的图片只当图标忽略；数据行出现图片再走 imageLibrary 哈希标注。忽略 `autoFilter` 的 filter val 中的 DISPIMG 字符串。缺映射 → invalid + 告警。
12. **值归一化**：NFKC → 去首尾空白 → 压缩连续空白；比较时去全部空白（脚本用 `去全部空白`）；数值字符串支持 `100分`、小数 `97.5`；`／`→`/`、`（`→`(`（NFKC）；`✅/√/✓/☑` 为完成标记（口语列文本 `合格` 也算达标，且 `合格` 只在口语列有语义）。未识别值 → unknown（向导阻断），不要静默 0。
13. **sourceHash**：只纳入参与计分的内容（sheet / 可见学生行 + 姓名 + 每列规范化表头与值 + 口语颜色标签）；忽略公式/样式/隐藏行/空白/图标；隐藏行选项或颜色标签变化必须改变哈希（清单 9.6）。合并单元格不影响数据行；学生单元格不应合并。
14. **实现语言独立**：`scripts/feedback_rules.py` 是 Python oracle，前端 TS 实现可用它生成的 golden JSON 做逐生 `effectsSummary`/`requestedDelta` 断言；解析耗时主要在读 styles/dxfs 与遍历单元格，fixture 1.3 MB、16 sheet 应在浏览器可接受范围内（建议只 XML 解析原始 sheet，不用重型库整本转 JSON）。

## 5. 黄金数字复核

全部由 `scripts/feedback_rules.py` 从脱敏 fixture 现算（不硬编码逐人结果），`scripts/generate_golden.py` 用行号→差值锚点断言（158 条），`scripts/probe_fixtures.py` 复核 fixture 结构与 golden 一致性（557 条）。

### 5.1 汇总

| fixture | sheet / lessonNo | 可见 | 隐藏（行号：跳过假名） | 可见合计 | 清单 13.2 期望 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| `haoxue-l16.xlsx` | `16` / 16 | 16 | 0 | **+27** | +27 | ✅ |
| `haoxue-l15.xlsx` | `15` / 15 | 15 | 1（14：`Ivan`） | **−1** | −1，隐藏生跳过 | ✅（勾选包含隐藏行：`Ivan` −2，合计 −3） |
| `jingxue-l16.xlsx` | `16` / 16 | 9 | 2（11：`Gus`，13：`Ivan`） | **+13** | +13 | ✅ |
| `ruixue-l16.xlsx` | `16` / 16 | 11 | 2（12：`Hana`，16：`Lena`） | **+19** | +19 | ✅ |
| `haoxue-l1.xlsx` | `1` / 1 | 19 | 0 | **−2** | −2 | ✅ |
| `ruixue-l16-single.xlsx` | `16` / 16 | 11 | 2（同上） | **+19** | 与 `ruixue-l16` 逐人一致 | ✅ |
| `haoxue-multi.xlsx` | 16 sheet | — | 各课见 2.3 | — | `模板` 非候选；sheet `11` → Lesson10 冲突；sheet `14` → 14（sheetName 兜底） | ✅ |

### 5.2 逐生明细（假名；格式：行号 假名 `requestedDelta`）

**好学 L16（16 人，合计 +27）**

| 行 | 假名 | 差值 | effectsSummary |
| --- | --- | --- | --- |
| 6 | Ava | +6 | PRACTICE_FULL 4, ORAL_PASS 1, RECITE_DONE 1 |
| 7 | Ben | +1 | PRACTICE_FULL 1, HOMEWORK_MISSING −2, ORAL_FULL 2 |
| 8 | Cara | −3 | PRACTICE_FULL 1, IRREGULAR_FAIL −1, HOMEWORK_MISSING −2, ORAL_MISS −1 |
| 9 | Remy | +1 | PRACTICE_FULL 1, ORAL_MISS −1, RECITE_DONE 1 |
| 10 | Drew | +2 | ORAL_PASS 1, RECITE_DONE 1 |
| 11 | Fay | +2 | ORAL_PASS 1, RECITE_DONE 1 |
| 12 | Gus | −2 | HOMEWORK_MISSING −1, ORAL_MISS −1 |
| 13 | Hana | +2 | ORAL_PASS 1, RECITE_DONE 1 |
| 14 | Ivan | −1 | PRACTICE_FULL 1, HOMEWORK_MISSING −1, ORAL_MISS −1 |
| 15 | Jade | −2 | PRACTICE_FULL 1, HOMEWORK_MISSING −2, ORAL_MISS −1 |
| 16 | Kai | +3 | PRACTICE_FULL 3, HOMEWORK_MISSING −1, ORAL_PASS 1 |
| 17 | Lena | +4 | PRACTICE_FULL 2, ORAL_PASS 1, RECITE_DONE 1 |
| 18 | Milo | +5 | PRACTICE_FULL 3, ORAL_PASS 1, RECITE_DONE 1 |
| 19 | Nora | +5 | PRACTICE_FULL 3, ORAL_PASS 1, RECITE_DONE 1 |
| 20 | Owen | −2 | IRREGULAR_FAIL −1, HOMEWORK_MISSING −1, ORAL_MISS −1, RECITE_DONE 1 |
| 21 | Pia | +6 | PRACTICE_FULL 4, ORAL_PASS 1, RECITE_DONE 1 |

**好学 L15（15 可见，合计 −1；隐藏行 14 = Ivan，含隐藏行时 −2、合计 −3）**：r6 Ava +2（PRACTICE 2, ORAL_MISS −1, RECITE 1）、r7 Ben 0（MISSING −1, ORAL_PASS 1）、r8 Cara −4、r9 Remy −1、r10 Drew −1、r11 Fay 0、r12 Gus −6、r13 Hana 0、r15 Jade −3、r16 Kai −1、r17 Lena +5、r18 Milo +3（含 ORAL_FULL 2）、r19 Nora +5、r20 Owen −4、r21 Pia +4。

**精学 L16（9 可见，合计 +13；隐藏 11 Gus、13 Ivan）**：r6 Ava +3（PRACTICE 3, ORAL_MISS −1, RECITE 1）、r7 Ben +4、r8 Cara +4、r9 Drew −1、r10 Fay −5（PRACTICE 1, WORD_FAIL −1, IRREGULAR_FAIL −1, HOMEWORK_MISSING −3, ORAL_MISS −1）、r12 Hana +1、r14 Jade +3、r15 Kai +3（ORAL_FULL 2, RECITE 1）、r16 Lena +1。

**睿学 L16（11 可见，合计 +19；隐藏 12 Hana、16 Lena）**：r6 Ava +2（PRACTICE 2, ORAL_MISS −1, RECITE 1）、r7 Ben 0（PRACTICE 3, MISSING −2, ORAL_MISS −1）、r8 Cara +1、r9 Drew +1、r10 Fay −2（MISSING −1, ORAL_MISS −1）、r11 Gus +3、r13 Ivan +2、r14 Jade +3（PRACTICE 1, ORAL_PASS 1, RECITE 1）、r15 Kai +4、r17 Milo +4、r18 Nora +1。

**好学 L1（19 可见，合计 −2）**：r6 Ava 0、r7 Gina 0、r8 Drew 0、r9 Fay 0、r10 Gus −1（HOMEWORK_MISSING −1）、r11 Maya 0、r12 Kira 0、r13 Ivan 0、r14 Jade −1（HOMEWORK_MISSING −1）、r15 Yuri +1（PRACTICE_FULL 1）、r16 Kai −1、r17 Lena 0、r18 Hugo +1（PRACTICE_FULL 1）、r19 Uma 0、r20 Bella 0、r21 Milo 0、r22 Nora 0、r23 Finn 0、r24 Owen −1（HOMEWORK_MISSING −1）。

> 假名对照说明：同一假名在不同课/不同班可能对应不同真实学生（按班独立映射；如 L1 的 r7 与 L16 的 r7 假名不同）。清单 13.2 表格里的真实姓名逐人核对在生成时通过“行号→差值”锚点完成，未将真实姓名写入脚本/仓库。

### 5.3 隐藏行、包含隐藏行、课次冲突

- 默认 `hiddenSkipped`：`haoxue-l15` = `["Ivan"]`（行 14，值：出勤调课 0、课文未完成 −1、口语 1 天红 −1 → −2）；`jingxue-l16` = `["Gus","Ivan"]`；`ruixue-l16` = `["Hana","Lena"]`；其余目标为空。
- `haoxue-l15` 勾选“包含隐藏行”（`include_hidden=true`）：参与行 16 行、隐藏行 14 `Ivan` `requestedDelta=−2`、`hiddenSkipped=[]`、`totalWithHidden=−3`（可见 −1 + 隐藏 −2）。
- `haoxue-multi`：16 个 sheet，候选 sheet 15 个（`模板` 被排除，`lessonNo=null`）；sheet `11` 标题 `Lesson10`、`titleLessonNo=10`、`sheetNameLessonNo=11`、`lessonNo=10`、`lessonNoConflict=true`、警告“标题解析为 Lesson10，与 sheet 名 11 不一致，以标题为准”；sheet `14` `titleLessonNo=null`、`lessonNo=14`、`lessonNoSource="sheetName"`、无冲突告警。
- 多 sheet 内 sheet `16/15/1` 的逐生结果与单 sheet fixture 完全一致。

### 5.4 更正差值（`fixtures/golden/corrections.json`）

| 场景 | baseline（fixture） | 对象 | 改前 | 改后 | 差值 | 规则差值（9.6） | 全班合计 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Reading `未完成`→`100` | `ruixue-l16-single.xlsx` | `Ben`（行 7，R 列） | 0（PRACTICE_FULL 3, HOMEWORK_MISSING −2, ORAL_MISS −1） | +2（PRACTICE_FULL 4, HOMEWORK_MISSING −1, ORAL_MISS −1） | **+2** | `PRACTICE_FULL +1`、`HOMEWORK_MISSING +1` | 19 → 21（+2） |
| 口语 6→5 天 + 静态红 `FFFFC7CE` | `ruixue-l16-single.xlsx` | `Jade`（行 14，S 列） | +3（PRACTICE_FULL 1, ORAL_PASS 1, RECITE_DONE 1；6 天无色） | +1（PRACTICE_FULL 1, ORAL_MISS −1, RECITE_DONE 1；5 天红色，颜色优先） | **−2** | `ORAL_PASS −1`、`ORAL_MISS −1` | 19 → 17（−2） |

- 两个 edge 都只有 1 名学生 1 个单元格变化，其余 10 名学生逐字段不变；`oralRed5` 还断言了静态红来源 `source="static"`、hex `FFC7CE` 与冲突告警文案。

### 5.5 断言与自检

- `python scripts/generate_golden.py`：`golden checks: 158/158 passed; failures=0`（含 5 个 fixture 逐行差值、每生 `ruleTotals` 一致性、包含隐藏行、sheet 11/14/模板、单表与多表一致、两个更正场景）。
- `python scripts/probe_fixtures.py`：`probe_fixtures: 557/557 checks passed, 0 failed`（9 个 xlsx 的 zip/XML 完整性、体积、隐藏行、标题、合并、静态填充、DV、CF 红绿方向与 dxf、斑马纹、dataBar、右侧重复英文名列、COUNTIF 公式+缓存值、DISPIMG/cellimages 解析、去图标后的样式保留、名称全部 ∈ 假名池、edge 断言、golden 一致性与 expected-summary 断言）。
- 幂等性：连续重跑 `anonymize_fixtures.py` + `generate_golden.py`，9 个 xlsx 与 7 个 golden JSON 的 SHA-256 全部一致（zip 条目使用固定时间戳 `2026-01-01 00:00:00`）。

## 6. Fixture 清单与用途

| 文件 | 大小 (bytes) | sheet | 图标/媒体 | 隐藏行 | 口语红绿 CF | 重复列/COUNTIF | 主要用途 |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| `haoxue-l16.xlsx` | 1,295,395 | `16` | ✅ 13 个 DISPIMG + cellimages + logo | 无 | ✅ 红 dxf1 / 绿 dxf0 | Q / R | 后期模板基线；DISPIMG/图标提取；黄金 +27；多列 practice/迟到/口语分级 |
| `haoxue-l15.xlsx` | 13,973 | `15` | 已清空图标（样式保留） | 行 14 | ✅ 红 dxf1 / 绿 dxf0 | Q / R | 隐藏行跳过（−1）与“包含隐藏行”（隐藏生 −2）；小体积 |
| `haoxue-l1.xlsx` | 14,066 | `1` | 已清空图标（样式保留） | 无 | ❌ 无 <4/≥7（旧模板） | 无 / 无 | 早期布局：有 序号 列 B、主名 C、无右列/COUNTIF、斑马纹/多段 sqref；黄金 −2 |
| `jingxue-l16.xlsx` | 1,304,627 | `16` | ✅ 14 个 DISPIMG + cellimages + logo | 11、13 | ✅ 红 dxf1 / 绿 dxf0 | R / S | 多 LIU 练习列；隐藏 2 人；黄金 +13；无 type 的 DV |
| `ruixue-l16.xlsx` | 1,319,424 | `16` | ✅ 16 个 DISPIMG + cellimages + logo | 12、16 | ✅ **红 dxf0 / 绿 dxf1**（反序） | T / U | 六本练习册；dxf 红绿反序；隐藏 2 人；黄金 +19 |
| `ruixue-l16-single.xlsx` | 13,350 | `16` | 无（复制表） | 12、16 | ✅ 红 dxf0 / 绿 dxf1 | T / U | “复制到新工作簿”单课表（丢图标）；E2E-04 上传基线 |
| `ruixue-l16-edge-reading-100.xlsx` | 13,350 | `16` | 无 | 12、16 | 同 single | T / U | E2E-05 更正：`Ben` R7=100，差值 +2；与 single 对比 |
| `ruixue-l16-edge-oral-red.xlsx` | 13,366 | `16` | 无 | 12、16 | 同 single + S14 静态红 | T / U | E2E-07 / 颜色优先：`Jade` S14=5 + 静态红，差值 −2 + 告警 |
| `haoxue-multi.xlsx` | 1,388,966 | 16 个（模板 + 15 课） | ✅ 全量（16 drawings + 19 cellimages） | 全量见 2.3 | 各课不同（模板同后期） | 各课不同（L1–3 无，L6–8 无 COUNTIF） | 多 sheet 选择、模板排除、sheet 11 Lesson10 冲突（E2E-17）、sheet 14 兜底、整本回归 |

（大小含 zip 头部；合计 5,376,517 bytes = 5.13 MB。体积余量约 2.8 MB：后续若新增带媒体 fixture 需注意 Pages 体积与 8 MB 上限，优先基于 `ruixue-l16-single.xlsx` 派生后续 edge。）

## 7. 风险与建议

1. **Excel 桌面端未实测**：WPS 表格已通过 COM 只读打开全部 9 个 fixture（含 `haoxue-multi` 16 sheet、DISPIMG 公式、CF、缓存值、静态红填充），openpyxl 读回与 XML 校验全过；本机 Excel COM 类型库未注册无法自动化，真机验收时人工用 Excel 打开一次确认无“修复”提示。
2. **不要用 openpyxl / SheetJS 重存原始文件或 fixture**：会丢 x14 扩展、WPS cellimage 关系、公式缓存值、`mc:AlternateContent` 之外的样式细节；解析只读，若要生成 fixture 请走 `scripts/anonymize_fixtures.py` 的 XML 层流程。
3. **映射与黄金强绑定真实源文件**：假名顺序取决于真实工作簿的 sheet/行顺序；真实文件若更新（换学期、名单顺序调整），必须重跑 `anonymize_fixtures.py`（映射表随之更新）再生成 golden，不能只换 xlsx。历史提交的 fixture/golden 仍保持当时映射，测试不要依赖“真实姓名→假名”的固定关系，只依赖 fixture 内假名与 golden。
4. **假名池的坑**：固定池已剔除与真实姓名冲突的条目，运行时仍会做子串过滤（第二道防线），所以不要用“第 N 个池元素”手算假名；测试请直接引用 golden JSON 或假名常量。若后续需要新 fixture，请调用 `build_subset`/`make_edge_fixtures` 复用一个已脱敏源，避免复制真实文件。
5. **好学 L1 旧模板差异**：无右列/COUNTIF、口语列无红绿 CF、背诵 DV 仅 `√`、出勤用 `√`；解析器实现必须容错（缺 CF → 数值兜底；所有 L1 口语值为 `/`，不影响 −2）。测试不要断言“每个 sheet 必有重复列/COUNTIF/红绿 CF”。
6. **`模板` 的排除优先级**：模板里带真实名单和占位值；先按 sheet 名（`模板/说明/说明页`，忽略大小写/空白）和“标题/ sheet 名均无课次”降级，再看数据行。仅用“有学生行”筛候选会把模板当课次数据。若将来老师把模板改名，需要课次缺失阻断来兜底。
7. **隐藏行/跟补行/整表隐藏**：精学 L11 整表 15 行全隐藏；跟补行没有主英文名但有成绩，且表外 S/T/V 有侧边名字。解析器应按主名称列是否有值判学生行，不可把跟补行、右列、COUNTIF 列当学生或项目列；`hiddenSkipped` 只列真正学生行中的隐藏者。
8. **dxf 颜色不能按索引硬编码**：三本工作簿 dxf 顺序不同（睿学反序），且 `dxf` 填充色在 `bgColor`；有仅字体色的 dxf 不能当口语颜色。建议单元测试同时覆盖 `haoxue-l16`（dxf0 绿）与 `ruixue-l16`（dxf0 红），并断言 `classifyColor` 已知色表 + 启发式。
9. **颜色优先级只在合成 fixture 命中**：真实数据区无静态填充、CF 与数值一致，所以“静态色优先 / 冲突告警”只能靠 `ruixue-l16-edge-oral-red.xlsx` 测；同时建议给颜色启发式（蓝斑马纹 D9E1F4 忽略、字体色忽略）补单测。
10. **体积**：带媒体 fixture 每个 ~1.3 MB（媒体占 ~1.2 MB）；4 个图标 fixture 合计 ~5.3 MB。后续如需更多带图标场景，建议只保留 `haoxue-l16.xlsx` 一个带图标样本或基于 `ruixue-l16-single.xlsx`（13 KB）派生无图标 edge；总目录控制在 8 MB 内。
11. **发布与隐私**：`fixtures/` 位于仓库中（若 Pages 发布包含 `fixtures/` 也不含真实姓名）；真实工作簿与 `%TEMP%/class-pets-fixture-mapping/` 映射表不得提交、不得复制到 `public/`。提交前可用本机映射表对所有仓库文本/XML 做一次真实姓名子串扫描（本次已验证为 0 命中）。
12. **给老师制作规范的补充**（对应清单 9.8）：复制单课表时建议只带第 1–5 行表头 + 可见学生行 + 口语列（带条件格式/填充）；标题务必含 `LessonN`（好学 14 课标题缺数字、11 课标题与 sheet 名不一致说明原表标题会写错）；不要保留 `模板` 页签；跟补/请假学生优先整行隐藏或删除；若手工给口语格填色，请同时确认天数以免颜色与天数冲突告警。
