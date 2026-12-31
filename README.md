# 班级宠物 · 成长乐园（Class Pets）

> 给英语老师自用的**班级积分宠物养成网站**：自定义规则加减分、**粘贴「英文名 + 分数」两列快速批量加分**（也支持上传单课反馈表精细导入）、8 级成长曲线 + 每只 8 阶段宠物、学期一键归档。数据保存在本机浏览器（local-first），可安装为 PWA 离线使用。

当前为**本地版**：核心领域、全部业务页面、批量导入（粘贴加分 + 高级反馈表）、PWA 壳均已完成并可本地运行；**云同步（Cloudflare Worker + 坚果云 WebDAV）待后续接入**。

> 教师使用手册见 `docs/user-guide.md`；反馈表结构与制作规范见 `docs/feedback-format.md`。

| 项目 | 说明 |
| --- | --- |
| 前端 | React 19 + Vite 8 + TypeScript 5.9 + React Router 7（HashRouter）+ Zustand + Dexie（IndexedDB） |
| 领域核心 | `@class-pets/core`：纯 TypeScript 纯函数（计分策略、命令、批次/撤回/更正、同步决策、zod 校验），无 DOM/IO 依赖 |
| 样式 | plain CSS + 设计令牌（暖白背景 `#FFF9F2`、主色紫 `#7C5CFC`、圆角卡片；无外链字体） |
| 批量导入 | 粘贴「英文名 + 分数」（日常主流程，纯函数解析/匹配/预览）；高级：SheetJS 0.20.3（官方 tarball）+ JSZip + XML 解析反馈表（静态填充色、条件格式、WPS 嵌入图片） |
| PWA | vite-plugin-pwa 2（Workbox `generateSW`，`registerType: 'prompt'`：不自动刷新，提示后手动更新） |
| 测试 | Vitest（核心 8 文件 148 用例 + web 5 文件 57 用例） |

---

## 1. 本地版范围

**已交付并可用**

- 班级与学生：建班/改名/删除（有学生的班级归档并软删学生）、单个添加与批量粘贴、英文名班内唯一、排序/跨班移动、软删/恢复、宠物选择与批量随机分配。
- 加减分：默认 15 条规则库 + 自定义规则、自定义分值（−50..+50）、手动批次、Toast 撤销（10 秒）、扣分 0 下限截断与降级提示。
- **批量导入（`#/import`，日常推荐主流程）**：在 Excel 用函数算好每次课后每个孩子的得分，复制「英文名 + 分数」两列粘贴进来 → 实时预览（匹配 / 名单外 / 无效 / 重复 / 0 分跳过 / 0 下限截断 / 等级变化）→ 填写课次与日期 → 确认生成**一个可整批撤回的「批量加分」批次**。英文名忽略大小写/全半角/空格，兼容中文名与「英文名 中文名」组合；重复学生全部拒绝并提示行号；名单外/无效行不阻断其余有效行（详见 6.3）。
- 高级：反馈表明细导入（`#/import` 页的次级标签「高级：反馈表明细导入」）：上传单课 `.xlsx`，多 sheet 单选、表头/名称列/数据区自动定位与手动修正、8 种列策略自动识别与覆盖记忆、静态色 + 条件格式口语颜色、隐藏行跳过/包含、名单外名字处理、预览矩阵、同内容跳过、不同内容生成更正批次、撤回链（详见 6.5）。
- 成长与宠物：净成长值（≥0 整数，可降级）；默认 8 级阈值 `[0, 3, 8, 14, 21, 29, 37, 46]`；47 只授权宠物 × 8 阶段（Lv.1–Lv.8 每级一张图）；缺图/加载失败降级为 emoji 占位。
- 评价历史（`#/history`）：筛选、批次明细（来源列与原始值）、来源信息、整批撤回（含守卫）、导出 XLSX；批量加分批次带「批量加分」徽标，支持按学生、课次/备注、批次标题搜索。
- 课堂大屏（`#/board`）：只读卡片墙（全屏覆盖布局）、本级进度条、自动刷新轮询（15–300 秒，默认 45 秒）、PIN 退出只读。
- 学期归档（`#/archives`）：一键开启新学期（成长值清零、旧学期完整归档），归档查看 / 导出 / 删除。
- 设置（`#/settings`）：规则库与恢复默认、成长曲线校验、导入计分参数、大屏 PIN 与轮询、显示名模式、数据与本机备份（导出/导入 JSON、最近 10 份本机备份、导出评价明细/学期成绩 XLSX）、关于。
- PWA：可安装到桌面/主屏、离线壳、发现新版本时手动刷新提示（不会自动重载）。

**尚未接入（后续阶段）**

- 云同步：Cloudflare Worker 中转 + 坚果云 WebDAV、自动推送/轮询、冲突弹窗与双备份、云端备份保留 20 份。当前同步徽标显示「本地版 · 未配置云同步」，`SyncEngine` 为 `unconfigured/noop` 占位；设置页的云同步分区为占位说明。
- 部署流水线（GitHub Actions → GitHub Pages / `wrangler deploy`）与 Worker 代码。
- RTL 组件测试与 Playwright E2E 全套（见第 9 节）。

---

## 2. 环境要求

- **Node.js ≥ 20.19**（开发与验证环境：Node 24 / npm 11；仓库使用 npm workspaces，不需要 pnpm）。
- 现代浏览器：Chrome / Edge 最新两个大版本（主），Safari 16.4+ 尽力；不支持 IE。
- 站点运行**不需要** Python；`scripts/` 下的 Python 脚本仅用于开发期重新生成脱敏 fixture 与自检。

---

## 3. 快速开始

```bash
npm install            # 在仓库根目录安装全部 workspace 依赖
npm run dev            # 开发服务器：http://127.0.0.1:5173/（不注册 Service Worker）
npm run build          # 构建：packages/core 类型产物 + apps/web/dist（含 PWA manifest 与 sw.js）
npm run preview        # 预览生产构建：http://127.0.0.1:4173/
npm run typecheck      # 严格类型检查（core + web）
npm run test           # 全部单测（= test:core + test:web）
npm run test:core      # 核心领域单测
npm run test:web       # web 数据层 / 导入解析单测
npm run lint           # 目前等价于 typecheck（ESLint 尚未接入）
```

- 指定预览地址/端口：`npm run preview -- --host 127.0.0.1 --port 4173`（或直接 `npx vite preview --host 127.0.0.1 --port 4173`，在 `apps/web` 下执行）。
- 首次 `npm run dev` 后打开 `http://127.0.0.1:5173/` 即可；空数据时到总览页点「载入演示数据」。
- 生产构建产物在 `apps/web/dist/`，资源全部使用相对路径（`base: './'`）+ HashRouter，可直接部署到 GitHub Pages 任意子路径（如 `https://<user>.github.io/<repo>/`）。

---

## 4. 本地数据说明（重要）

- **数据在哪里**：浏览器 IndexedDB（Dexie 数据库 `class-pets`）。
  - `kv` 表：`snapshot`（整个应用的唯一快照）、`syncMeta`（etag / 云端修订号 / 上次同步哈希 / `dirty` / 待处理冲突 / 最近错误）、`devicePrefs`（当前班级、大屏班级、最近路由）。
  - `backups` 表：本机自动/手动备份（`{ id, createdAt, reason, label, snapshot }`），**自动保留最近 10 份**。
- **写路径**：界面 → `store.dispatch(command)` →（Web Locks 可用时互斥）→ Dexie 事务内「读最新快照 → `applyCommand` 纯函数 → 写回快照并把 `syncMeta.dirty = true`」→ 更新内存 Zustand → 通过 `BroadcastChannel('class-pets:store')` 通知其它标签页重载。先落库再提示成功；失败时状态不变。
- **没有云同步时，数据只在当前浏览器里**：换浏览器/设备、清除站点数据、无痕窗口关闭后都看不到原数据。IndexedDB 不可用时会降级为「仅内存模式」并在顶部提示（刷新即丢失）。
- **备份与迁移**：本机备份也存放在同一浏览器的 IndexedDB 中，不能替代导出。请定期使用「设置 → 数据与备份 → 导出完整 JSON」保存文件；换设备时用「导入 JSON」（导入前自动备份本机）。
- **隐私**：无第三方统计、广告、外链字体或脚本；本地版不发起任何业务数据上传。同步令牌/Worker 地址（未来）只存 `localStorage['class-pets:config']`，不进入快照与导出文件。
- **体量约定**：单快照 JSON 上限 8 MB（归档内嵌在快照 `archives[]` 中，过大时请导出并清理旧归档）。

---

## 5. 演示数据（总览页与导入页共用同一个演示班级）

- **统一演示班级**：`E4 睿学WX7（演示）`，11 名脱敏假名学生（Ava / Ben / Cara / Drew / Fay / Gus / Ivan / Jade / Kai / Milo / Nora，中文名与 `fixtures/golden/ruixue-l16.json` 一致，附 8 阶段宠物）。名单与 `fixtures/feedback/ruixue-l16-single.xlsx` 的 11 个可见行一一对应；**不预置分数**——导入该表后成长值即与黄金数据逐人一致（全班合计 +19，隐藏行 Hana / Lena 不计分）。
- **两个入口，同一个班**：
  - 总览页（`#/`）无班级时的「载入演示数据」；
  - 批量导入页（`#/import`）无班级（或当前班无学生）时的「一键载入演示班级」。
  - 两处调用同一个幂等操作（共享实现：`apps/web/src/features/demo/demoClass.ts`）：演示班不存在则创建，已存在则复用并只补缺失学生（不会报「班级已存在」，也不会建出第二个演示班），并自动设为当前班。
- **推荐体验路径（日常主流程：粘贴导入）**：总览页载入演示数据 → 进入「批量导入」→ 点「复制英文名列」粘贴到 Excel 第一列 → 用函数算第二列分数 → 复制两列粘贴回网站（例如 `Ava +3`、`Ben -2`、`晨星 +5`…）→ 预览并填写课次/日期 → 确认导入 → 在「评价历史 / 课堂大屏」查看与撤回。
- **进阶路径（高级：反馈表明细导入）**：在「批量导入」页切到「高级：反馈表明细导入」标签 → 上传 `fixtures/feedback/ruixue-l16-single.xlsx` → 5 步向导确认 → 评价历史/大屏查看（请求 +19 / 实际生效 +21）；再上传 `fixtures/feedback/ruixue-l16-edge-reading-100.xlsx` 会生成更正批次（该生差值 +2）。
- 演示数据只写入本机 IndexedDB，可在「设置 → 数据与备份」中导出、导入或清除本机数据。分步操作说明（含批量导入粘贴示例）见 `docs/user-guide.md`。

---

## 6. 核心功能一览

### 6.1 班级与学生

- 英文名必填（含英文字母），**班内不区分大小写/全半角唯一**，中文名/学号选填；新增追加到末尾，排序为连续整数 1..n。
- 批量粘贴：每行一名学生，支持制表符、英文/中文逗号、两个及以上空格；列顺序 `英文名 [中文名] [学号]`；任一行有误整批不写入并提示行号与原因。
- 跨班移动保留成长值、宠物与历史（历史批次仍记原班级）；删除默认软删（`active=false`），历史仍可读；无任何批次记录的学生彻底删除；已删除学生可恢复（重名或班级已归档时拒绝）。
- 同一宠物可被多名学生选择；宠物选择/批量随机分配只改 `petId`，不影响成长值。

### 6.2 加减分与默认 15 条规则

- 规则字段：名称、别名、分类（学习类指标 / 行为类指标 / 健康类指标 / 自定义）、范围（全部或某班）、手动可用 + 方向（add/deduct）+ 分值（1–100 整数）、是否自动导入、启停（`archived`）、排序。
- 默认 15 条规则使用**固定 id**，自动导入始终按固定 id 找规则（改名不影响；被停用/删除时向导提示）：

| 分类 | 规则 | id | 分值 | 手动 | 自动导入触发 |
| --- | --- | --- | --- | --- | --- |
| 学习类指标 | 练习满分 | `rule.practice_full` | +1 | 否 | 默写/练习列数值 ≥100（每个满分列各 +1） |
| 学习类指标 | 单词默写不合格 | `rule.dict_word_fail` | −1 | 是 | 单词默写 <60 / `未完成` / `未按时完成` / `加油` / `迟到未完成` |
| 学习类指标 | 不规则默写不合格 | `rule.dict_irregular_fail` | −1 | 是 | 不规则默写同上 |
| 学习类指标 | 未完成作业 | `rule.homework_missing` | −1 | 是 | 课文背诵、词汇抄写、任意练习列 = `未完成`/`未按时完成`（每列各 −1） |
| 学习类指标 | 打卡达标 | `rule.oral_pass` | +1 | 是 | 口语打卡无色（4–6 天）或文本「合格」 |
| 学习类指标 | 打卡全勤 | `rule.oral_full` | +2 | 是 | 口语打卡绿色（≥7 天，8 天按 ≥7） |
| 学习类指标 | 打卡未达标 | `rule.oral_miss` | −1 | 是 | 口语打卡红色（<4 天） |
| 行为类指标 | 按时完成背诵 | `rule.recite_done` | +1 | 是 | 课文背诵 = `✅`/`√`/`✓`/`☑` |
| 行为类指标 | 上课迟到 | `rule.late` | −1 | 是 | 出勤=迟到，或默写/练习列含 `迟到`；**每生每课最多 −1** |
| 行为类指标 | 课堂互动获胜小组 | `rule.interact_win` | +1 | 是 | 仅手动 |
| 行为类指标 | 老师点名表扬 | `rule.praise` | +1 | 是 | 仅手动 |
| 行为类指标 | 上课去上卫生间 | `rule.restroom` | −1 | 是 | 仅手动 |
| 行为类指标 | 老师点名批评 | `rule.criticize` | −1 | 是 | 仅手动 |
| 行为类指标 | 忘带学具/教材 | `rule.no_material` | −1 | 是 | 仅手动（导入不因「没带/忘带」扣分） |
| 健康类指标 | 课后留下垃圾 | `rule.litter` | −1 | 是 | 仅手动 |

- 手动批次（`score.manual` / `score.custom`）：单次只针对同一班级的在读学生；每个学生一条 `BatchEffect`；`appliedDelta = max(0, growth + requestedDelta) − growth`。
- 批次记账：`manual / import / correction` 三类批次；每个学生记录 `effects`、`ruleTotals`、`requestedDelta`、`appliedDelta`（被 0 下限截断后的实际变化）。
- 撤回（`batch.undo`）：按 `appliedDelta` 精确反向恢复（例：growth=3 扣 5 → appliedDelta=−3 → 撤回 +3 回到 3）；`superseded` 批次禁止直接撤回（需先撤回对应更正批次）；`undone` 不可重复撤回；撤回不物理删除记录。

### 6.3 批量导入（粘贴「英文名 + 分数」）—— 日常推荐主流程

老师在 Excel 里用函数算好每次课后每个孩子的得分，只把两列（英文名、分数）复制进网站，即可给该次课全班加分；手动加分（6.2）照旧可用，两者互不影响。

**操作步骤**

1. 打开「批量导入」（`#/import`，默认「粘贴导入（英文名 + 分数）」标签），选择目标班级。英文名参考清单默认展开；点「复制英文名列」可一键把本班英文名复制到剪贴板，粘贴到 Excel 第一列即可开始写函数（已建好班级时可跳过此步）。
2. 在 Excel 中算好第二列分数（如 `=…`），选中「英文名 + 分数」两列并复制。
3. 粘贴到「粘贴区」→ 实时预览：匹配可导入人数、合计请求、实际生效、跳过 0 分、名单外/无效/重复行数与细分、被 0 截断人数；逐生显示成长值前→后、等级前→后（升级/降级标签）及「请求 −2 / 实际 0（0 下限截断）」说明。任何问题行都列在下方分组（重复 / 名单外 / 无效），并标出行号与原因。
4. 填写「课次 / 备注」（必填，≤100 字，如「第 3 课」「第 2 单元测验」）与日期（默认今天，可清空按当天）；页面显示「写入批次标题预览」和确认条（将写入哪个班、多少名学生、请求合计、实际生效、多少行不会导入）。
5. 点「确认导入 N 人」→ 一次原子写入**一个**可撤回批次；完成后显示「批量导入成功：N 人，合计 +X，实际生效 +Y」（有截断时注明人数），粘贴框自动清空（课次/日期保留，方便继续导入下一课），可从完成页去评价历史、打开大屏或继续导入。
6. 需要撤销时，到「评价历史」找到该批次点「撤回整批」→ 确认：所有学生按 `appliedDelta` 精确恢复（含被 0 截断者），批次标记为「已撤回」（不物理删除、不可反撤回；需要恢复请重新导入）。

**粘贴格式与解析规则**

| 项目 | 规则 |
| --- | --- |
| 列 | 第一列姓名、第二列分数（多余列忽略） |
| 分隔符 | Tab（Excel 复制默认）、英文逗号 `,`、中文逗号 `，`、2 个及以上空格（含从网页/Word 复制的 NBSP 不换行空格）。**单个空格不拆列**（英文名可含空格）：`Daniel D` + Tab 或 2 个以上空格 + `-2` 可正常拆列；`Daniel D -2`（单个空格）会提示「未识别到分数列」 |
| 空行 | 自动忽略并计数 |
| 表头 | 自动跳过并提示行号：首列为 `英文名 / 英文名字 / 姓名 / 名字 / 学生 / 学生姓名 / Name / English Name / Student` 等，且第二列不是数字（如 `分数 / 得分 / 加分 / 分值 / 本次得分 / 总分 / Score / Points` 或其他非数字表头）；首行连写「英文名 分数」也可识别。学生英文名恰好叫 `Name` 且分数是数字时不会被误判为表头（数字优先按数据行处理；分数非数字的行本就不会导入，归为表头或无效行均不影响结果） |
| 分数 | **−50 到 +50 的整数**（与自定义分值口径一致）：支持 `+3`、`3`、`-2`、`−1`（Unicode 减号/短横）、全角 `＋4` / `－2`（NFKC 归一，允许符号与数字间有空格）；`+50` / `-50` 合法；小数（`2.5`、`+3.0`）、非数字（`abc`、`3分`）、超范围（`51`、`-51`、`+51`）→ **无效行**（不导入并标原因） |
| 0 分 | 视为「无需变动」跳过：不写入批次、不参与重复判定（同一学生的一行 `0` 与另一行 `+2` 只按 `+2` 导入） |
| 姓名匹配 | 只匹配**当前班级在读（active）**学生，不跨班、不匹配已删除/归档学生：① 英文名优先，忽略大小写、全半角、首尾与多余空格（`ava`、`DANIEL   D`、`ＡＶＡ` 均可）；② 中文名（如 `晨星`）；③ 组合写法 `英文名 中文名`、`中文名 英文名`、`英文名（中文名）`、`中文名（英文名）`、`英文名中文名`（如 `Ava 安然`、`Ava（安然）`、`ava安然`）。班内中文名重复导致歧义时提示改用英文名或英文名+中文名 |
| 重复学生 | 同一学生被多行**有效**（非 0）分数命中（无论英文名、大小写、中文名或组合写法）→ 这些行**全部**标为「重复」不导入，并列出相关行号（如「出现 3 次（第 3、13、14 行）」）；同一文本里其他学生不受影响 |
| 名单外 / 无效 | 仅该行不导入，并在「名单外 / 无效行」分组逐行说明原因，**不阻断**其余有效行；若没有任何有效行，确认按钮禁用 |
| 0 下限截断 | 扣分使成长值低于 0 时按 0 截断：请求变化保留原分值，实际生效按 `max(0, growth + 分数) − growth` 计算（如成长值 0 时 `−2` → 请求 −2 / 实际 0），预览与历史均明确标注 |
| 切换班级 | 切换目标班级后，预览立即**按新班级名单重算**（沿用粘贴文本，不会拿旧班预览提交）；切到没有在读学生的班级会提示先到「班级与学生」添加或一键载入演示班；切回原班同样重算 |
| 课次 / 备注 | 必填（默认「批量加分」），去首尾空白并压缩连续空白，≤100 字；写入批次标题与每条记录的原因（`rawText`），历史可按它搜索；按纯文本转义显示，不解析 HTML |
| 日期 | `YYYY-MM-DD`（默认今天；留空按导入当天本地日期）；写入批次标题与完成页 |
| 健壮性 | 同一 tick 连点两次确认只会写入 1 个批次（同步提交锁）；写库失败或学生刚被删除/切班时整单原子拒绝、不产生半截数据，粘贴内容保留可重试 |

**落账与历史展示**

- 命令 `score.batch`（core）：生成一个 `kind='manual'` 批次，标题 **`批量加分 · {课次/备注}（{日期}） · {N} 人`**；当课次/备注为默认「批量加分」时标题简化为 **`批量加分（{日期}） · {N} 人`**（不再重复成「批量加分 · 批量加分…」），页面「写入批次标题预览」与之一致。`ruleRefs = [{ ruleId: 'custom', ruleName: '自定义分值' }]`；每个学生一条效果 `{ ruleId: 'custom', ruleName: '自定义分值', points: 分数, columnName: '粘贴导入', rawText: 课次/备注 }`，`ruleTotals` 同值；`requestedDelta = 分数`，`appliedDelta` 按 0 下限截断。不新增快照字段，旧快照 / JSON 导入 / 备份恢复完全兼容。
- 评价历史：卡片显示「手动」+「**批量加分**」徽标（按来源列 `粘贴导入` 判定，普通手动自定义批次即使原因以「批量加分」开头也不会误标）、标题（课次/日期/人数）、请求合计 / 实际合计与「N 人被 0 截断」；展开后每个学生显示「自定义分值 · 粘贴导入」+ 原因（课次/备注）+ 分值；搜索框支持学生、课次/备注、批次标题（如「第 3 课」「二班测试」）；导出 XLSX 的「学生明细」页写入「生效规则汇总 = 自定义分值 +14」「来源列/原始值与效果 = 来源：粘贴导入，原因：第 3 课」等。
- 整批撤回只影响该批次（`kind='manual'`，`ruleId='custom'`），不会误伤导入 / 更正 / 其他手动批次；多标签页通过 BroadcastChannel 自动同步（大屏 / 历史无需刷新）。

### 6.4 成长曲线与宠物

| 等级 | Lv.1 | Lv.2 | Lv.3 | Lv.4 | Lv.5 | Lv.6 | Lv.7 | Lv.8（满级） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 累计成长值下限 | 0 | 3 | 8 | 14 | 21 | 29 | 37 | 46 |
| 本级所需增量 | — | 3 | 5 | 6 | 7 | 8 | 8 | 9 |

- 单一净成长值，**最低 0、可降级**；满级（46）后继续累计成长值但等级保持 Lv.8。
- 成长曲线可在设置中修改：必须为 8 个严格递增的非负整数且首项为 0；支持「恢复默认」。
- 宠物素材：`apps/web/public/pets/` 共 47 只，每只 **8 阶段**（`level` 1..8，对应 Lv.1–Lv.8 每级一张图）；宠物阶段索引 `petIndex = level − 1`（`levelProgress(...).petIndex`）。图片缺失或加载失败时降级为宠物主题色圆形 + emoji 占位，不崩溃。

### 6.5 高级：反馈表明细导入（进阶可选）

> 入口：同一 `#/import` 页面的次级标签「高级：反馈表明细导入」（原 5 步向导）。日常「粘贴英文名 + 分数」（6.3）不需要它；当需要上传从工作簿复制出来的完整单课表、自动按列策略与口语颜色计分时使用。以下功能与口径保持不变：

- **粒度**：一个工作表 = 一课（单课复制表）；多 sheet 工作簿时单选一个 sheet，`模板` sheet 默认排除。课次号优先取标题中的 `Lesson N`，其次纯数字 sheet 名，冲突时以标题为准并提示，可手动修改。
- **定位**：自动识别标题、名称列、项目名行、数据区；右侧重复英文名列及之后所有列（含 `COUNTIF` 统计列）忽略；`【…】` 备注行/合计行终止数据区；支持手动调整区域。隐藏行默认跳过（可勾选「包含隐藏行」）；名单外名字逐个选择「新增 / 匹配已有 / 忽略（默认）」；名单内未出现在表中的学生不变。
- **列策略（8 种）**：`attendance` 出勤、`classroom_record` 课堂表现五列（仅记录）、`dictation` 单词/不规则默写、`recitation` 课文背诵、`copy` 词汇抄写、`oral_days` 口语打卡、`practice` 其余练习/默写/测试列、`ignore` 忽略。老师覆盖的列策略可保存为该班列策略记忆。
- **口语打卡颜色优先**：静态红/绿填充 → 条件格式（`<4` 红、`≥7` 绿）→ 无色按数值兜底（`<4` → −1；4–6 → +1；≥7 → +2）；红/绿即使天数不匹配也按颜色计分并产生「颜色与天数不一致」告警；`/`、空白 → 0；整行斑马纹等非红/绿颜色忽略。
- **未知文本/未标注图片**：不擅自计分，进入向导的待处理列表并阻断确认，由老师指定处理方式（忽略 / 按未完成 / 按合格 / 按不合格）。
- **效果去重**：练习满分每个满分列各 +1；未完成作业默认每列各 −1（`notDoneStacksPerItem`）；上课迟到每生每课最多 −1（`latenessOncePerLesson`，默认开）；迟到未完成 = 迟到 + 对应不合格/未完成；默写两列的不合格规则互相独立。
- **导入计分参数**（设置可改）：默写不合格阈值默认 60、迟到每课一次、未完成按项累计。
- **重复导入与更正**：同班同 term 同课次已有 active 的导入/更正批次时——`sourceHash` 相同则「内容未变化，已跳过」；不同则生成 `correction` 批次：原批次转 `superseded`，新批次按「每生每规则：本次全量汇总 − 当前生效累计」求差值（只补差值），未出现在新表中的学生不变。连续多次更正沿 `correctionOf` 链累计生效值；撤回必须从最新更正往回，撤回更正后原批次恢复 `active`。
- **黄金数据（脱敏后，`fixtures/golden/`）**：

| 脱敏 fixture | 可见行 | 隐藏跳过 | 全班成长值合计 |
| --- | --- | --- | --- |
| 好学 L16（`haoxue-l16.xlsx`） | 16 | 0 | +27 |
| 精学 L16（`jingxue-l16.xlsx`） | 9 | 2 | +13 |
| 睿学 L16（`ruixue-l16.xlsx` / `ruixue-l16-single.xlsx`） | 11 | 2 | +19 |
| 好学 L1（`haoxue-l1.xlsx`） | 19 | 0 | −2 |
| 好学 L15（`haoxue-l15.xlsx`） | 15 | 1 | −1（包含隐藏行时 −3） |

  - 更正场景（`fixtures/golden/corrections.json`）：睿学 L16 把某生 Reading 由 `未完成` 改为 `100` → 该生差值 **+2**；某生口语 6 天改为 5 天并标红 → 颜色优先，该生差值 **−2**。
  - 逐人明细、规则 key 与 158 条断言见 `fixtures/README.md` 与 `fixtures/golden/expected-summary.json`；均为假名，不含真实学生。

### 6.6 学期归档（开启新学期）

- 入口在「学期归档」页（`#/archives`）的「开启新学期」向导（填写新学期名称与开始日期、勾选确认，执行前自动本机备份）。执行 `term.startNew`：当前学期的班级、学生（含最终成长值、`petId`）、规则、模板、图片标签、全部批次（含已撤回/已更正）、成长曲线打包写入 `archives[]` 归档；随后**所有学生成长值清零**、当前学期批次清空、学期名称/开始日期更新。
- 保留：班级、学生名单（中英文名/学号）、宠物选择、规则库、列策略记忆、图片标签库、成长曲线与显示/导入计分设置。
- 归档内嵌在快照中（随快照同步/备份），可查看、导出、删除（删除前先自动本机备份并二次确认）。

### 6.7 课堂大屏与 PIN

- `#/board` 默认只读，页面内部为全屏覆盖布局（隐藏常规导航）；卡片展示宠物 8 阶段图、显示名、`Lv.N`、本级进度条与成长值 / 距下一级差。
- 退出只读需输入 PIN（4–6 位数字；快照只存 `SHA-256(salt + pin)`，仅用于防误触，不是安全边界）；首次使用在设置页设定或重置。
- 轮询间隔取 `settings.board.pollSeconds`（15–300 秒，默认 45）；页面隐藏时暂停；本地版轮询等价于从本机 IndexedDB 重新载入（其它标签页的修改会同步刷新）。

### 6.8 设置

设置页分区（`#/settings`）：规则库（增删改、排序、停用、恢复默认 15 条）、成长曲线（校验 + 恢复默认 + 每级增量展示）、导入计分（仅影响高级反馈表明细导入：默写不合格阈值 / 迟到每课一次 / 未完成按项累计）、大屏（PIN 设置/修改/重置、轮询间隔 15–300 秒、显示名模式：英文名 / 中文名 / 中文名（英文名），对全站生效）、云同步（本地版为占位说明，待接入）、数据与备份（导出/导入完整 JSON 并预览确认、本机备份列表与恢复/下载、立即备份、导出评价明细与学期成绩 XLSX、清除本机数据）、关于（版本、schema 版本、素材许可说明）。

---

## 7. PWA（可安装 / 离线壳 / 更新提示）

- **实现**：`vite-plugin-pwa@2`（Workbox `generateSW`，`registerType: 'prompt'`，`injectRegister: false`），配置在 `apps/web/vite.config.ts`；页面侧仅 `apps/web/src/pwa/UpdatePrompt.tsx`（挂在 `App.tsx`）。**仅 production 构建生成并注册 Service Worker**；`npm run dev` 下不注册、不产生缓存（`devOptions.enabled: false`，代码里还有 `import.meta.env.PROD` 守卫）。
- **Web App Manifest**（`dist/manifest.webmanifest`）：
  - `name`: 班级宠物 · 成长乐园；`short_name`: 班级宠物；`display`: standalone；`theme_color`: `#7C5CFC`；`background_color`: `#FFF9F2`；`lang`: zh-CN；
  - `start_url` / `scope`: `./`（相对 manifest 自身 URL 解析），配合 `base: './'`：部署在根路径时解析为 `/`，部署在 GitHub Pages 子路径时解析为 `/<repo>/`；
  - 图标：`apps/web/public/pwa/` 下的 `icon-192.png`、`icon-512.png`（`purpose: any`）、`icon-maskable-192.png`、`icon-maskable-512.png`（`purpose: maskable`），另有 `apple-touch-icon.png`（180）。全部为本地 Pillow 离线绘制的原创图标（紫底 + 奶油蛋 + 紫色爪印 + 粉色爱心），无外部图片/字体；说明见 `apps/web/public/pwa/README.md`。
- **离线壳（预缓存，共 12 条 ≈ 1.68 MB）**：`index.html`、打包后的 JS/CSS、应用图标、`manifest.webmanifest` 与 `pets/pets.json`（宠物清单，便于离线时显示名称/emoji）。**不预缓存** 376 张宠物图片（47 只 × 8 阶段）：这些图片走运行时 `CacheFirst`（`class-pets-pet-images-v1`，最多 160 条 / 30 天），未访问过的图片在离线时自动降级为 emoji 占位；不配置任何 Worker/API 缓存规则，未来同步请求不会被 Service Worker 拦截缓存。
- **更新提示**：新版本部署后，旧标签页里新 SW 进入 `waiting`，页面底部出现「发现新版本 · 点击刷新」提示条（不自动 reload，避免加分/导入中途丢状态）。点击后向 waiting SW 发送 `SKIP_WAITING`，新 SW 接管后页面刷新；点「稍后更新」仅隐藏提示，下次打开会再次提示。首次安装完成、注册失败或环境不支持时均静默，不影响本地功能。
- **安装**：Chrome/Edge 地址栏「安装应用」或浏览器菜单「安装班级宠物」；iOS Safari 分享 → 添加到主屏幕。PWA 安装与 Service Worker 需要 HTTPS 或 `localhost` / `127.0.0.1`（本地 `vite preview` 满足）。
- **部署到子路径**：把 `apps/web/dist/` 整体发布到任意 HTTPS 静态目录即可（无需重写规则，HashRouter + 相对资源）。首次访问需在线以安装 SW，之后可断网打开；发布新版本后，旧客户端首次打开仍由旧缓存启动并显示更新提示。
- **本次验证**（无头 Edge + CDP，针对 `npm run build` 产物）：
  - `vite preview`（`http://127.0.0.1:4173/`）：`/manifest.webmanifest`、`/sw.js`、`/workbox-*.js`、4 个图标与 `apple-touch-icon.png` 均返回 200 且 Content-Type 正确；`navigator.serviceWorker.ready` 后 scope 为 `/`、active 为 `/sw.js`，预缓存 12 条；刷新后页面被 SW 接管；模拟断网后刷新仍能渲染应用并读取缓存中的 `pets.json` 与宠物图；路由 `#/import`、`#/pets`、`#/board` 均渲染真实页面（无占位页）；修改 `sw.js` 模拟新版本后出现更新提示且页面未自动刷新，点击「点击刷新」后页面重载并激活新 SW；控制台 0 警告 / 0 错误 / 0 未捕获异常。
  - 子路径（把 `dist/` 挂在 `http://127.0.0.1:4180/class-pets/`）：manifest 链接、`start_url`/`scope`、图标、SW 的 scope 与脚本地址全部解析到 `/class-pets/`；离线刷新与宠物图缓存同样通过。
  - `npm run dev`（`http://127.0.0.1:5173/`）：页面正常渲染，`serviceWorker.getRegistrations()` 为 0、CacheStorage 为空、无更新提示条。

---

## 8. 目录结构

```
class-pets/
├─ package.json / package-lock.json / tsconfig.base.json / README.md
├─ packages/
│  └─ core/                      @class-pets/core：纯 TS 领域核心（无 DOM/IO）
│     ├─ src/
│     │  ├─ types.ts             类型契约（Snapshot / Student / Rule / ScoringBatch / SyncEngine / PetPack …）
│     │  ├─ constants.ts         默认 15 条规则、默认阈值与设置、空快照工厂
│     │  ├─ schema.ts            zod 校验 + 不变量检查（I2/I4/I6/I7）
│     │  ├─ levels.ts            levelOf / levelProgress / petStageIndex
│     │  ├─ policies.ts          表头规范化、列策略识别、单元格与行级计分引擎
│     │  ├─ commands/            applyCommand 与各命令（班级/学生/规则/计分/撤回/导入/模板/设置/学期）
│     │  ├─ hash.ts              canonicalStringify / sha256Hex / snapshotHash
│     │  ├─ sync-decision.ts     decideSync（12 情形）/ summarizeSnapshot / summarizeDiff
│     │  └─ migrate.ts           schema 版本检查与迁移入口
│     └─ tests/                  Vitest 单测（8 文件 148 用例，含 score-batch.test.ts）
├─ apps/
│  └─ web/                       @class-pets/web：Vite + React 前端
│     ├─ index.html / vite.config.ts（含 VitePWA 配置）/ vitest.config.ts / tsconfig.json
│     ├─ public/
│     │  ├─ pets/                授权宠物素材包：pets.json + 47 只 × 8 阶段图 + LICENSE.md（只读，不预缓存）
│     │  └─ pwa/                 PWA 图标（192/512 + maskable + apple-touch-icon）与说明
│     ├─ src/
│     │  ├─ main.tsx / vite-env.d.ts
│     │  ├─ app/                 App.tsx（初始化 + 布局 + UpdatePrompt）与 routes.tsx（HashRouter 路由表）
│     │  ├─ components/          AppLayout、SyncBadge、ToastProvider、LoadingScreen、PlaceholderPage
│     │  ├─ db/database.ts       Dexie：kv（snapshot/syncMeta/devicePrefs）+ backups（保留 10 份）
│     │  ├─ store/               appStore（dispatch 事务写路径、广播、备份、SyncEngine 注入）、noopSyncEngine、selectors
│     │  ├─ pwa/                 UpdatePrompt（新版本提示条）、pwa.css、virtual:pwa-register 类型声明
│     │  ├─ lib/                 context（ctx/ID/本地日期）、format；lib/xlsx/ 为反馈表解析（SheetJS + JSZip + XML）
│     │  ├─ features/            业务页面：overview / classes / scoring / board / import / history / term / settings / pets
│     │  │                       import/ 含粘贴导入（PasteImportPanel.tsx + pasteImport.ts，/import 默认标签）与高级反馈表向导（ImportPage.tsx 内 5 步向导）；demo/demoClass.ts 为总览页与导入页共用的统一演示班
│     │  ├─ styles/              tokens.css（设计令牌）+ global.css（plain CSS）
│     │  └─ tests/               store / 演示班 / 粘贴导入（paste-import.test.ts）/ 导入计划 / xlsx 解析单测（Vitest + fake-indexeddb）
├─ fixtures/                     脱敏反馈表 fixture（9 个 .xlsx）与黄金 JSON；说明见 fixtures/README.md
├─ scripts/                      fixture 脱敏、黄金生成与自检脚本（Python，仅开发期使用）
└─ docs/                         教师手册（user-guide.md）、反馈表制作规范（feedback-format.md）、素材来源（pets-sources.md）与真实工作簿解析 Spike（spikes/real-workbooks.md）
```

> 规划中但尚未创建：`apps/worker/`（同步中转 Worker）、`.github/workflows/`（部署 CI）、`e2e/`（Playwright）。

---

## 9. 测试

```bash
npm run test:core   # packages/core/tests（8 文件，148 用例）
npm run test:web    # apps/web/tests（5 文件，57 用例）
npm run test        # 依次执行以上两者
npm run typecheck   # 严格 TS 检查（core + web）
```

- **核心单测（`packages/core/tests/`）**：等级边界（0/3/8/14/21/29/37/46/超过满级、扣分降级、growth 下限 0、自定义与非法阈值回退）；列策略识别与全部取值口径（含真实样例的逐人断言、迟到每课一次、未完成按项累计、口语颜色优先全组合、未知文本 invalid）；命令与不变量（班级/学生/规则/模板/图片/设置校验、原子批量添加且按输入顺序追加、重排、软删恢复）；批次记账（截断、精确撤回、降级与恢复、superseded/undone 守卫）；**批量自定义分值 `score.batch`（`score-batch.test.ts`：每生不同分值、0 截断、标题「批量加分 · 课次（日期） · N 人」与原因、±50 边界、0/小数/超范围/重复/跨班/已删除/空 label/超 100 字/非法日期整单拒绝且快照不变、撤回精确恢复、与手动批次共存）**；导入与更正（同内容跳过、更正差值 +2、漏生不变、连续更正链、更正截断、新增学生/模板/图片标签原子写入）；新学期归档与归档删除；`decideSync` 12 情形与冲突摘要；稳定序列化与 SHA-256；zod schema、不变量与迁移。
- **web 单测（`apps/web/tests/`）**：`store.test.ts`（fake-indexeddb）：默认快照初始化、dispatch 事务写路径与落库顺序、失败不改状态、扣分截断与撤销、导入 `nochange` 不标脏、本机备份自动保留最近 10 份、其它标签页写入后 `reloadFromDb`、设备偏好不标脏、`installSnapshot` 校验与整体替换、`registerSyncEngine` 状态订阅；`demo-class.test.ts`：统一演示班（11 名脱敏假名学生与 golden 一致、不预置分数、重复调用幂等复用、名单缺失时只补缺失学生、归档后新建）；**`paste-import.test.ts`（19 用例）：粘贴文本拆列（Tab / 英文逗号 / 中文逗号 / 2+ 空格 / NBSP；单空格不拆列）、分数解析（±50 边界、全角与 Unicode 减号、0、小数/非数字/超范围）、表头识别与边界、英文名/中文名/组合/大小写空格匹配、中文名歧义、重复全部拒绝并提示行号、名单外/无效不阻断、0 分跳过、截断与等级升降、历史模型（批量加分徽标识别与防假阳性、搜索标题、导出文本、撤回）**；`xlsx-parser.test.ts` 与 `import-plan.test.ts`：表头/名称列/数据区定位、隐藏行、静态色与条件格式、DISPIMG/cellimages、重复英文名列与 COUNTIF 列忽略、列策略与计划生成，并与 `fixtures/golden/` 逐人核对。
- **尚未自动化**：RTL 组件测试与 Playwright E2E（清单 13.3 的 17 个场景待补）；整站主链路（9 路由、演示班、粘贴批量导入全流程、高级反馈表导入/更正、历史、大屏、加减分、多标签同步、班级学生、新学期、设置、备份导出、PIN、PWA 离线）目前通过无头 Edge + CDP 脚本对生产构建做过端到端验收（批量导入专项 99 项 + 整站回归 107 项，全部通过；脚本未纳入仓库）。
- **fixture 自检**（可选，需 Python + openpyxl）：`python scripts/probe_fixtures.py`、`python scripts/generate_golden.py`，详见 `fixtures/README.md`。

---

## 10. 数据脱敏、fixtures 与授权素材

- **真实学生数据绝不入库**：真实工作簿与学生真实姓名/成绩只在本机被只读分析，仓库内 `fixtures/` 全部为脱敏副本——学生姓名替换为固定假名池，真实→假名映射表只写入系统临时目录（`%TEMP%/class-pets-fixture-mapping/`，禁止提交）。
- **fixtures 内容**：`fixtures/feedback/` 9 个脱敏 `.xlsx`（好学整本多 sheet、好学 L1/L15/L16、精学 L16、睿学 L16 及复制表单 sheet 版本、两个合成 edge 用例）与 `fixtures/golden/` 黄金 JSON（逐生 effects/ruleTotals/requestedDelta、更正差值、158 条断言摘要）。不要手工编辑，改脚本后重新生成；细节见 `fixtures/README.md`，解析与脱敏方案见 `docs/spikes/real-workbooks.md`。
- **授权宠物素材**：`apps/web/public/pets/` 内的宠物形象与 `pets.json` 来自参考站「酷课堂 · 班级宠物园」（`https://kuketang.cn/pet-garden/`），**用户已获得作者授权在本项目中使用**；来源、授权说明与使用限制见 `apps/web/public/pets/LICENSE.md` 与 `docs/pets-sources.md`。素材全部本地打包（不热链外站），每只 8 阶段；除该素材包外，代码、图标、字体均为本项目原创或开源依赖（无外链字体/图片）。
- **密钥与配置**：仓库不含任何同步令牌、坚果云账号/应用密码或 Worker 密钥；未来部署使用 GitHub Secrets / Wrangler Secrets。

---

## 11. 已知限制与后续计划

1. **云同步未接入**：Worker（`apps/worker`）、坚果云 WebDAV 中转、`SyncEngine` 真实实现、冲突弹窗、自动推送/轮询与云端备份（20 份）尚未实现；当前 `decideSync`、`summarizeDiff`、`installSnapshot`、`setSyncMeta`、`registerSyncEngine` 等接口已就绪供接入。
2. **部署流水线未加入**：GitHub Actions 自动部署 Pages / Worker 与 `wrangler` 配置待补。
3. **首屏体积偏大**：目前所有页面与 xlsx 解析（SheetJS/JSZip）都打进主包，构建产物约 1.51 MB（gzip 约 463 KB），Vite 会给出 >900 kB 的 chunk 体积提示（不影响构建成功与运行）。后续可用 `React.lazy` 按路由拆分，并把 xlsx 读写延迟到导入/导出时再加载，把首屏压回清单 12 的 gzip ≤ 350 KB 目标。
4. **自动化测试缺口**：RTL 组件测试、Playwright E2E（双设备同步/冲突用 mock Worker）、Worker 单测待补；PWA 的 manifest/离线/更新提示目前只有手工 + CDP 验证记录，没有常驻回归脚本。
5. **离线首次访问**：Service Worker 需要至少在线打开一次才能安装；未访问过的宠物图片离线时显示 emoji 占位；清除站点数据会同时清除 IndexedDB 中的业务数据与备份（请先导出 JSON）。
6. **浏览器与文件格式**：高级反馈表明细导入仅支持 `.xlsx`（WPS `.et`、旧 `.xls`、CSV 不支持，需另存为 `.xlsx`）；大屏与 PWA 以 Chrome/Edge 为主，Safari 16.4+ 尽力。
7. **批量导入（粘贴）的边界**：单次分数限定 **−50..+50 的整数**（与自定义分值一致，超出会标为无效行，请分批导入或改用高级反馈表）；只识别「姓名 + 分数」两列（三列及以上只取前两列，多余列忽略）；课次/备注留默认「批量加分」时批次标题为「批量加分（日期） · N 人」（不重复显示，但同一天多节课会不易区分），建议填写「第 N 课」等具体课次，标题即「批量加分 · 第 N 课（日期） · N 人」并便于历史搜索；0 分行不写入批次；粘贴导入按分数直接加减（不套用默认 15 条自动规则），需要按出勤/默写/背诵/口语颜色自动换算时请用高级反馈表导入。
8. **体量**：快照（含归档）建议 ≤ 8 MB；归档过多时请导出并删除旧归档。

---

## 12. 许可与致谢

- 宠物素材：授权使用自「酷课堂 · 班级宠物园」，详见 `apps/web/public/pets/LICENSE.md`。
- 开源依赖：React、React Router、Vite、vite-plugin-pwa / Workbox、Zustand、Dexie、zod、lucide-react、SheetJS（xlsx 0.20.3 官方分发）、JSZip、Vitest、fake-indexeddb 等，遵循各自许可证。
- PWA 图标、界面与核心代码为本项目原创；界面使用系统中文栈，不加载任何外网字体或第三方脚本。
