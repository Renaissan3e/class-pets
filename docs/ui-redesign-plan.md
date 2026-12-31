# 班级宠物 · 界面视觉审计与优化修改计划

> 文档性质：设计审计 + 实施规格（只指导编码，不含本轮代码改动）
> 适用版本：本地版（已移除云同步；设置页为 5 标签：加减分规则 / 成长曲线 / 大屏与显示 / 数据与备份 / 关于）
> 读者：Phase 0 负责人 A、页面改造代理 B / D1 / D2 / D3、验收人
> 日期：2026-12-31　审计视口：1440×900、1920×1080、1366×768、768×1024、430×932（DPR 2）

---

## 0. 摘要（先读这一页）

**设计方向：「点名册的秩序 + 成长阶梯的童趣」**。界面 90% 是英语老师每天高频使用的桌面教学工具——要像一本排版干净的点名册：暖纸底、白卡片、发丝线、清楚的姓名与数字；剩下的 10% 留给宠物素材与全站统一的「8 级成长阶梯」。不再用紫色渐变 Hero、粉紫光晕、糖果底卡片和胶囊按钮堆出“可爱”，因为宠物图本身已经足够可爱、足够有颜色。

**审计发现（按严重度）**

| 级别 | 问题 | 证据 |
| --- | --- | --- |
| P0 | **批量导入页整页未加载样式**：`import.css` 从未被任何 TS/TSX 引入，页面只有全局基础样式，textarea 仅约 160px 宽、输入框/按钮/摘要/表格/问题行全部裸奔 | `features/import/ImportPage.tsx`、`PasteImportPanel.tsx` 均无 `import './import.css'`；全仓 grep `import '.*\.css'` 无 import.css；截图 `demo-import.png`、`import-preview-bottom.png`（1440×900） |
| P0 | **共享组件样式寄生在 `features/pets/pets.css`**：`.cp-input/.cp-field/.cp-dialog/.cp-btn-danger/.cp-form-error/.cp-name-chip/.cp-search-*` 定义在宠物样式里，只因 classes/scoring 间接加载 pets.css 才生效；谁先 import 谁生效，import 页不受益 | `pets.css:154-478, 709-748` |
| P1 | 5 套弹窗、5 套表单控件、2 套标签页各自为政 | `.cp-dialog*`(pets.css)、`.cph-modal-*`(history.css)、`.cp-term-modal-*`(term.css)、`.cp-set-modal-*`(settings.css)、`.cpb-modal-*`(board.css)；`.cp-input` `.qi-input` `.cph-input` `.cp-set-input` `.cp-term-input` |
| P1 | 模板化“可爱 SaaS”视觉：每页全大写英文 eyebrow + 中文标题、紫色渐变 Hero、胶囊按钮、每卡 `translateY(-2px)` 上浮 + 紫色投影、卡片套卡片 | `.cp-eyebrow` 出现在 8 个页面；`.cp-hero`(global.css:456)、`.cp-term-hero`(term.css)、`.cp-btn`(radius-pill)、`.cp-ov-class-card:hover`、`.cp-pets-card:hover`、`.cp-quick:hover` |
| P1 | 低对比度：`--cp-text-muted #9ca3af` 对白仅 **2.54:1**、对暖底 **2.43:1**；白字压 `#22c55e` 仅 **2.28:1**、压 `#ef4444` **3.76:1**；`#7c5cfc` 白底文字 4.38:1 不满足 4.5:1 | `tokens.css:36`；`.cp-rule-btn.is-add .cp-rule-points`(scoring.css:473)、`.is-deduct`(479) |
| P1 | 信息重复与噪音：顶栏标题 + 页内标题 + eyebrow 三重标题；`点击更换` 每行重复 11 次；“当前班”在同卡出现 3 次；图鉴 47 张卡每张都有“8 阶段”徽章；设置规则行露出 `rule.practice_full` | 见 A.3 各页 |
| P1 | 移动端：导航横向滚动、品牌名在 430px 被压成竖排单字；学生卡每条约 250px 高（11 人页高 3330px）；大屏文字被 `…` 截断；归档 Hero 文本右侧被裁切 | 截图 `m430-classes.png`、`m430-archives.png`、`m430-board.png`；`global.css:974-1027` |
| P2 | 23 种字号（10–68px，大量 11.5/12.5/13.5/14.5 半像素）、40+ 处 `radius-pill`、z-index 6 套散落 | 见 A.5 |

**8 条最重要的改造动作**

1. **B 第一件事**：`PasteImportPanel.tsx` 顶部加 `import './import.css'`，再按 E.5 重排导入页（左参考清单 + 右粘贴/预览，三张卡统一间距与组件规范，错误行分组可读）。
2. **Phase 0 建设计系统**：重写 `tokens.css` 数值并新增 ink/control/border/focus/z-index/动效令牌；新建 `styles/components.css`；把 `.cp-input/.cp-field/.cp-dialog/.cp-btn-danger/.cp-tabs/.cp-search-*/.cp-name-chip*` 从 `pets.css`、`classes.css` 迁到全局；统一 5 套弹窗到 `components/Dialog.tsx`。
3. **去掉三层标题与英文 eyebrow**：顶栏改为“当前位置面包屑 + 本机保存状态”细条（保留原 label 文本，不再用大标题），页内 `h2` 成为唯一主标题；全部删除 `cp-eyebrow`。
4. **Overview / Archives 去渐变 Hero**：换成白底“当前学期/当前班”简报卡；空态收敛为“三步开始 + 演示数据”一屏，不再同时显示 0 统计、5 快捷入口、最近批次空态。
5. **成长阶梯（GrowthLadder）成为唯一成长可视化**：8 段刻度替换所有渐变进度条（学生行、加减分卡、大屏卡、总览班级卡、确认弹窗），并保证“再 +N 升级”永不被截断。
6. **加减分规则按钮降饱和**：绿/红实心数字胶囊 → 白底 + 语义色左条 + 浅色分值 chip（`+1` / `−1` 同时用符号和颜色编码），保留“一眼分辨加减”的效率。
7. **Classes 学生表与 Scoring 卡片减信息**：删除逐行“点击更换 / 学号 — / 本级 0/3 · 差 3 升级”的重复文案；行高 56px，名称/宠物/阶梯/操作四段清晰；触控目标 ≥44px。
8. **Board 一屏固定密度 + 移动端重做**：按人数分档（≤6、7–12、13–18、19–24、25–32、33–40、41–50）设置列×行撑满一屏，1920×1080 对 11 人无滚动（现状已验证可通过，须保持）；≤767 改为“品牌 + 菜单”抽屉导航，替代横滚导航条。

**本轮交付边界**：只新增 `docs/ui-redesign-plan.md`；未改任何 `apps/**`、`packages/**`、`fixtures/**`、`README.md`、`docs/user-guide.md`；未提交 git；审计截图与临时脚本仅在系统临时目录。

---

## A. 现状诊断

### A.1 审计方法与证据

- 加载 `frontend-design`、`web-design-guidelines` 两个 skill；对照 `references/command.md` 191 条规则逐项扫描。
- `npm run dev -w @class-pets/web -- --port 5199 --strictPort` 启动，无头 Edge 159 + CDP（Node 24 内置 WebSocket，脚本在 `C:\Users\Yong Liu\AppData\Local\Temp\opencode\design-audit\`）实际操作并截图；审计后已关闭 dev server、Edge、Node 进程。
- **实际查看过的状态**（截图为 PNG，存临时目录 `shots/`）：
  - 9 路由空态（1440×900）：总览、班级、加减分、大屏、批量导入、评价历史、学期归档、宠物图鉴、设置；
  - 点「载入演示数据」后：总览（含 Toast）、班级（列表/侧栏）、加减分、批量导入、历史、归档、设置 5 标签；
  - 批量导入：粘贴 10 行混合样例（重复/名单外/无效/截断/正常）触发预览、截图顶部/中部/底部、提交后完成态与 Toast；随后历史页 1 条批次、全部展开、撤回确认弹窗；
  - 加减分：单人选中→点规则→撤销 Toast；两人选中→规则→确认预览弹窗→Esc；自定义分值弹窗；
  - 班级：批量粘贴弹窗、添加学生弹窗、编辑学生弹窗、更换宠物选择器、删除确认弹窗（无批次时提示彻底删除）；
  - 大屏：1920×1080（11 张卡，`grid.scrollHeight = clientHeight = 927`，无滚动）、1366×768（657=657）、退出确认弹窗、430 宽；
  - 学期：开启新学期两步向导（第 1 步 / 第 2 步）、归档空态；
  - 设置：加减分规则（15 条列表 + 编辑规则弹窗）、成长曲线表、大屏与显示、数据与备份、关于；
  - 宠物图鉴：47 张卡 / 8 阶段网格（懒加载、页面 4742px 高、430 宽 15383px）；
  - 窄屏 430×932：总览、班级、加减分、导入、历史、归档、图鉴、设置、大屏；768×1024：总览、班级、加减分、设置；
  - 所有页面 `document.documentElement.scrollWidth === innerWidth`（430 无页面级横向溢出），但导航条内部横向溢出 962px。
- 未改源码；“云同步”标签已不在当前代码中（`SettingsPage.tsx` 仅 5 个 tab），本计划按 5 标签编写。

### A.2 全局与跨页问题

**A2-1 样式架构（P0/P1）**
- `import.css` 未被引入（P0，见 E.5）。该文件内 `.qi-*` 规则完整，但运行时全部失效；`import.css` 也无 `@import`。
- 共享原语散落：`pets.css` 同时承担宠物图、表单（`.cp-input/.cp-field/.cp-form-grid/.cp-form-error/.cp-name-chip*`）、弹窗（`.cp-dialog*`）、按钮（`.cp-btn-danger`）、搜索框（`.cp-search-*`）；`classes.css` 承担 `.cp-tabs/.cp-tab`（仅班级弹窗用）；`scoring.css` 承担加减分预览；真正共享的只有 `global.css` 的 `.cp-btn/.cp-card/.cp-badge/.cp-banner/.cp-progress/.cp-empty`。后果：加载顺序敏感、import 页拿不到输入样式、同名规则易被覆盖。
- 5 套弹窗：`Dialog.tsx`（pets，已做焦点圈闭与 `aria-labelledby`，最完整）、`settings/Modal.tsx`、`term/Modal.tsx`（二者几乎复制粘贴，`aria-label` 而非 labelledby）、历史 `.cph-modal-*`（内联在 HistoryPage）、大屏 `.cpb-modal-*`（内联在 BoardPage）。遮罩透明度、圆角、宽度、按钮顺序各不相同。
- 表单控件 5 套：`.cp-input`(pets.css)、`.qi-input`(import.css)、`.cph-input/.cph-select`(history.css)、`.cp-set-input/.cp-set-select`(settings.css)、`.cp-term-input`(term.css)。高度 40/42 不等，边框 1px/1.5px 不等，focus 环 3px 紫/无。
- `tokens.css` 数值问题：`--cp-radius-pill` 被用于按钮；阴影全部带紫色调（`rgba(124,92,252,.09~.16)`）；`--cp-transition: 300ms ease` 偏慢；`--cp-text-muted` 对比度不足；无 z-index、无控制边框色、无语义 ink 色、无动效缓动曲线、无数字字体与字号阶梯。
- 代码扫描：全仓 23 种 `font-size` 值（10/10.5/11/11.5/12/12.5/13/13.5/14/14.5/15/16/16.5/17/18/19/20/21/26/28/30/46/68px），`radius-pill` 40 处，页内硬编码 hex 大量（`#d9ccff`、`#e2d8ff`、`#fde3b5`、`#fff7f7`、`#15803d` 等在 6 个 feature 中重复）；`transition: all` 为 0（良好）；6 处 `prefers-reduced-motion`；7 层 z-index（topbar 20、移动 nav 30、board 100、弹窗 900/1000/1200、toast 1000、PWA 1100）。

**A2-2 视觉语言（P1）**
- 模板化痕迹集中：① 每页 `cp-eyebrow` 全大写英文（`CLASSES & STUDENTS · 班级与学生`、`SCORING · 加减分操作台`、`HISTORY · 评价历史`、`SETTINGS · 设置`、`QUICK IMPORT · 批量导入`、`PET GALLERY · 宠物图鉴`、`CURRENT TERM · 当前学期`、`LOCAL-FIRST · 本地版 v0.1.0`）；② 总览与归档两块大面积紫色渐变 Hero + 半透明玻璃面板；③ 主按钮渐变 + 紫色投影、全站胶囊按钮；④ 每张卡 hover 上浮 2px + 紫色边；⑤ 标题 700/800、字重偏重。
- 颜色角色混乱：主色 `#7C5CFC` 既做装饰又做文字（4.38:1）；语义绿 `#22c55e`、红 `#ef4444` 直接做白字底；分类色用 `#f59e0b` 等；每张宠物卡/大屏卡另取素材色当整卡底色。
- 背景：`body` 上两层粉/紫径向渐变且 `background-attachment: fixed`（移动端开销），内容卡片再叠加自身渐变。

**A2-3 信息与标题层级（P1）**
- 顶栏 `.cp-topbar-title`（`h1` 18px + 描述 13px）与页内 `.cp-page-header h2`（26px + 描述）或专用 header 重复同一页面名；总览没有页内标题、归档用 Hero h2 替代，结构不统一。
- 页面命名不统一：导航“宠物图鉴” vs 页内“授权宠物图鉴”；导航“加减分” vs 页内“加减分操作台”；导航“学期归档” vs 页内“当前学期”。
- 页内描述多为 2–3 行机制说明（如班级页 4 行、历史页 3 行、导入页 2 行），占据首屏却不帮助当前操作。

**A2-4 对比度与字号（P1，实测值）**

| 组合 | 对比度 | 结论 |
| --- | --- | --- |
| `--cp-text-muted #9ca3af` on `#fff` / on `#fff9f2` | 2.54 / 2.43 | 不满足 4.5:1；全站 11–12.5px 辅助文字大量使用 |
| `--cp-text-secondary #5b6472` on `#fff` | 5.98 | 通过 |
| `#fff` on `.cp-rule-btn.is-add .cp-rule-points` `#22c55e` | 2.28 | 不通过（14px 白字） |
| `#fff` on `.cp-rule-btn.is-deduct .cp-rule-points` `#ef4444` | 3.76 | 不通过（13px 白字） |
| `--cp-primary #7c5cfc` on `#fff` | 4.38 | 不满足正文 4.5，仅够大字/UI 3:1 |
| `#fff` on 主按钮渐变 `#7c5cfc→#6544e8` 且带投影 | 4.38→5.92 | 渐变左端不足 |
| Hero 面板白色 0.78–0.88 透明小字 on 紫渐变 | 约 3–4 | 12px 小字不稳 |
| 10–11.5px 字号（`.cp-score-card-hint` 10.5、`.cp-pets-stage figcaption` 11、`.cph-*` 多处 11–11.5） | — | 投影/后排不可读 |

### A.3 逐页诊断（引用文件与类名）

**A3-1 AppLayout / 全局壳（`components/AppLayout.tsx`、`styles/global.css`、`routes.tsx`）**

| 问题 | 类名/位置 | 级别 |
| --- | --- | --- |
| 顶栏与页内标题重复（顶栏 h1 18px + 描述；页内 h2 26px + 同义描述） | `.cp-topbar-title`(global.css:222) 与各页 `.cp-page-header` / `.cp-set-header` | P1 |
| 手机端侧栏变横向滚动条：品牌名被压成“班/级/宠/物”竖排；7+2 个导航项藏在横向滚动里，分组标签被隐藏；导航高约 56–64px 常驻占位 | `.cp-sidebar` 860 断点规则(global.css:974-1027)；截图 `m430-*.png` | P0（移动） |
| 移动端顶栏 `position: static`，与 sticky 导航叠加，滚动后上下文丢失 | `.cp-topbar`(global.css:1011) | P1 |
| 侧栏底部说明盒字多（3 行小字）像免责声明 | `.cp-sidebar-footer`(global.css:188) | P2 |
| 导航激活态依赖浅紫底，无位置指示条；hover 文字变紫 | `.cp-nav-link.is-active` | P2 |
| 主内容 `max-width 1200px`，左右 32px；背景两层径向渐变 + fixed | `.cp-content`、`body`(global.css:15-28) | P2 |
| 无“跳到主内容”跳转链接；无 `aria-current` 以外的页面位置提示 | `AppLayout.tsx` | P2 |

**A3-2 总览（`features/overview/OverviewPage.tsx`、`overview.css`）**
- 空态与有数据都先渲染一整块紫色渐变 `.cp-hero`（约 330px 高）+ 右侧“当前运行状态”玻璃面板 5 条说明（IndexedDB、纯本地、成长曲线、规则库），营销文案占据首屏；`LOCAL-FIRST · 本地版 v0.1.0` eyebrow 属模板话术（P1）。
- 空态信息过载：Hero + 4 张全 0 的 `.cp-stat` + `.cp-ov-onboarding`（3 步 + 虚线演示数据盒）+ 5 张 `.cp-ov-quick` + 最近批次空态同屏，1440×900 下页面高 1542px；用户只需“建班/载入演示”两个动作（P1）。
- 有数据后“当前班”出现 3 次：`.cp-ov-class-head` 的 `当前班` 徽章、`.cp-ov-class-actions` 的 `.cp-ov-current-tag`、统计卡 hint 里的“当前班：…”（P1）。
- `.cp-stat` 4 列中第一张值用 `.cp-ov-stat-text` 20px 长学期名，其余 28px/800 数字，基线不齐；提示文案在 1440 折成 3 行（P1）。
- `.cp-ov-class-card` 用 2px 紫边 + 径向渐变 + 4 个米色 `.cp-ov-class-stats > div` 小盒 + 渐变进度条 + hover 上浮；列表只有 1 个班时卡片仅 360px 宽孤悬（P2）。
- `.cp-ov-quick-grid` 5 张卡在 1440 排成一行，描述折 2–3 行；且与 Hero 按钮（去加减分/打开大屏/批量导入）功能重复（P1）。
- `.cp-ov-recent-row` 是可换行的 flex，窄屏下徽章/差值/状态折成多行；已撤回行 `.is-inactive` 只是浅灰底，状态识别弱（P2）。
- 需要保留：演示数据入口、当前班切换、去加减分、最近 5 条批次、统计口径。

**A3-3 班级与学生（`features/classes/ClassesPage.tsx`、`dialogs.tsx`、`classes.css`）**
- 页头描述 4 行机制说明（英文名唯一、软删恢复、拖拽排序、跨班移动全写进段落），挤压首屏；右上是唯一“新建班级”，但左侧栏也有“+ 新建”，两处主按钮竞争（P1）。
- 学生行 6 列网格 `30/116/112/104/144/104`：每行宠物列都写“点击更换”（11 行重复 11 次）；姓名下空学号显示“学号 —”；成长列同时出现 `Lv.1` 徽章、独立成长值胶囊、渐变进度条、`本级 0/3 · 差 3 升级` 四层信息（P1）。
- 行内操作 3 个 28px 图标按钮（`.cp-icon-btn-sm`），排序另有上/下箭头（`.cp-icon-btn`/`xs` 26–28px）与拖拽手柄，触控目标远低于 40px；新增、移动、删除图标全为无底色细线，辨识弱（P1）。
- 侧栏 `.cp-class-item` 208px 固定宽（<1180），班名 `E4 睿学WX7（演…` 被截断；说明文字“拖动学生左侧的手柄到其它班级…”占 3 行（P2）。
- 弹窗：`添加学生` 的 `单个添加/批量粘贴` 用 `.cp-tabs` 胶囊 tab；批量预览 `.cp-bulk-row` 5 列在 520px 弹窗内偏挤；`.cp-pet-pick-preview` 是米色盒套按钮；`.cp-confirm-note` 多色块。弹窗整体尚可但视觉与全站其它弹窗不同源（P1）。
- 删除确认：无批次学生提示“彻底删除且无法恢复”（不可恢复），危险按钮为亮红实心 + 投影；无批次与有批次（软删）文案分支不一致但可理解；恢复入口 `.cp-deleted-panel` 折叠面板样式平淡（P2）。
- 手机 430：每名学生卡约 250px 高（checkbox/姓名/操作一行 → 宠物 → 成长 → 排序箭头独占一行），11 人列表 3330px；搜索框 40px，存在“点击更换”与 4 个排序控件（P0 移动）。
- 需保留：软删/恢复/彻底删除、拖拽与上下移、跨班移动、英文名唯一校验、批量粘贴解析、宠物随机与选择。

**A3-4 加减分（`features/scoring/ScoringPage.tsx`、`ScorePreviewList.tsx`、`CustomScoreDialog.tsx`、`scoring.css`）**
- 规则按钮是页面最吵的元素：`.cp-rule-btn.is-add` 浅绿底 + 绿边，分值胶囊实心 `#22c55e` 白字（2.28:1）；`.is-deduct` 浅红底 + 实心 `#ef4444` 白字（3.76:1）；hover 再上浮 + 彩色投影。规则一多整列高饱和（P1）。
- 规则分组标题配 24px 彩色图标块 `.cp-score-rule-cat-icon`，与分类色点、计数徽章三重装饰（P2）。右侧面板 `.cp-score-rules` 顶部“规则面板/未选择学生：请先在左侧勾选学生”+ 底部提示重复解释交互（P2）。
- 学生卡 5 层：82px 宠物图、姓名、中文名、`Lv.N` + 成长值胶囊、进度条、`本级 0/3 · 差 3 升级`；10.5px `.cp-score-card-hint` 对比度低；选中态 `.is-selected` 只变浅紫底 + 紫边，整卡可点但无 hover/选中层次（P1）。
- 工具栏三行：班级下拉（胶囊 input）与搜索一行、已选计数与全选/清空一行；`.cp-score-class-select` 内 select 被裁成“E4 睿学WX7（演示）（11 人”）看不到完整值（P2）。
- 确认弹窗（`ScorePreviewList`）结构与信息不错（名单 + 变化 + 截断说明），但列表行 3 列在 520px 下折行，截断行单独变色靠橙字；确认按钮对“扣分”用亮红实心（可撤销操作却按不可逆样式），未满级/满级展示缺阶梯（P1）。
- 自定义分值弹窗：`.cp-custom-quick` 6 个 36px 快捷按钮（触控偏小），分值输入 18px 尚可；弹窗来源为 pets `Dialog`（P2）。
- 单人计分 Toast 出现在右下角并压住规则面板底部的“自定义分值”按钮（截图 `scoring-toast-undo.png`）；`.cp-toast-action` 高 28px、关闭按钮 24px（P1）。
- 手机 430：学生卡 2 列尚可（约 148px），规则面板落到下方，页面 2692px；规则按钮 2 列换行正常（P2）。
- 需保留：1 人即点即生效、多人/全班先确认、0 下限截断提示、升降级展示、Toast 撤销 10s、自定义分值 -50..50 非 0、规则禁用（手动不可用）过滤、全部逻辑与批量写入。

**A3-5 课堂大屏（`features/board/BoardPage.tsx`、`board.css`）**
- 1920×1080、11 人：`cpb-grid` 6+5 两行满屏不滚动（已验证 `scrollHeight 927 = clientHeight 927`），卡片质量是当前全站最高的一屏；但每张卡用 `--cpb-pet`（素材主色）做整卡渐变底 + 2px 彩边，11 张卡 11 种底色，像糖果拼盘，宠物主体反而被底色抢走（P1）。
- 网格 `repeat(auto-fill, minmax(clamp(190px,15vw,620px),1fr))` + `grid-auto-rows` + `overflow-y:auto`：13 人以上必然出现滚动条；人数增多时字号仍用 `clamp(…vw)` 不会自适应缩小，3 行时可能溢出（P1，需密度分档）。
- 工具栏控件 clamp 上限过大（按钮高至 84px、班级名至 68px）；1920 下整体协调，1366×768 下两行换行正常，但 430 下工具栏折两行、班级下拉右侧被裁、卡片说明“成长值 0 / 距下…”被省略号截断（P0 移动）。
- 卡片信息：`Lv.1` 左上、姓名、进度条、`成长值 0 / 距下一级 3`；进度条是渐变细条，没有 8 级阶梯语义（成长阈值是 8 级离散曲线，学生看到的是连续条）；同名不同级时满级仅靠金色边与金色进度区分（缺“满级”文字标签，颜色单一编码）（P2）。
- 空态（未选班）居中大图标 + 标题 + 说明，尚可；缺主操作“返回总览/去建班”按钮，只能靠顶部自动隐藏工具栏的“退出大屏”（P2）。
- 弹窗 `.cpb-modal-*` 自成一套（圆角/图标底/按钮），提示“按 Esc 取消” 11px 靠右小字；PIN 输入 `letter-spacing:.42em` 居中，良好（P2）。
- 需保留：只读展示、轮询自动刷新（默认 45s，隐藏暂停）、手动刷新与上次刷新时间、时钟、全屏、PIN 退出校验、工具栏 3s 自动淡出/鼠标键盘唤出、成长变化气泡、素材懒加载降级、1920×1080 无滚动。

**A3-6 批量导入（`features/import/ImportPage.tsx`、`PasteImportPanel.tsx`、`import.css`、`pasteImport.ts`）**
- **P0：`import.css` 未引入**。运行时表现：页头下三张 `.cp-card.qi-card` 里所有 `.qi-*` 规则失效——班级下拉是原生样式、textarea 仅约 160×170px 且 `resize` 默认、`目标班级 / 当前学期` 徽章无样式、预览摘要变成“匹配可导入 4 人 / 合计请求 −10 / 实际生效 +3 / 跳过 0 分 0 人 / 名单外 / 无效 6 行名单外 1 · 无效 3 · 重复 2 / 被 0 截断 2 人 / 预计 2 人…”纯文本堆叠、表格无表头底色与对齐、问题行无分组卡片、确认按钮变成普通按钮（截图 `import-preview-bottom.png`）。
- 结构问题（即使样式生效也存在）：步骤 1“英文名参考清单”默认展开占 ~400px，把粘贴框推到首屏以下；参考清单是普通圆点列表（`ul.qi-roster-list` 的 `columns` 样式因 CSS 失效未见，但设计上是每行一名，11 人时较长），应改为多列网格并支持收起；10 人 → 200 人时清单需要最大高度滚动（CSS 有 `max-height:190px`，但当前无效）。
- 粘贴解析支持 Tab/逗号/中文逗号/2+空格、跳过表头、0 分跳过、重复整组作废、名单外、无效、0 下限截断——功能完整，问题在呈现。
- 文案密度高：步骤 2 说明 ~120 字 + textarea 下 hint ~60 字 + 课次 hint 30 字 + 日期 hint 25 字；步骤 3 空态 2 行说明。应保留规则但拆成“字段 hint 1 行 + 详情折叠/说明文字”。
- 完成态 `.qi-done` 结构好（图标 + 结果句 + 3 按钮），缺样式后仅剩文字；成功/警告/错误语义应统一到新 tokens。
- 需保留：解析与预览口径（`pasteImport.ts` 一行不改）、班级范围、课次/日期校验、0 分跳过、重复整组不导入、截断按 0 下限、写入为单个批次、可撤销、完成态按钮、演示入口、`aria-live`。

**A3-7 评价历史（`features/history/HistoryPage.tsx`、`history.css`、`historyModel.ts`）**
- 筛选卡一行 6 个字段（班级/类型/状态/搜索/开始/结束），1440 下搜索框约 220px、日期 150px，标签 11.5px 偏小；窄屏折行无明确分组（P1）。
- 批次卡头部：5 个徽章（手动/批量加分/有效/2 人被 0 截断/chevron）+ 标题 + 5 个 meta 图标项 + 右侧“撤回整批”，信息清楚但徽章胶囊/图标偏多；展开后 `.cph-student` 每行规则出现两次（紫色规则胶囊一次，下方“自定义分值 · 粘贴导入 [批量加分 −3]”又一次），来源信息冗余（P1）。
- `.cph-trim-badge`“已按 0 截断为 0”直接贴在“实际变化”数字旁，尚可；被撤回批次 `.cph-batch.is-undone` 只变灰，缺醒目状态说明（P2）。
- 空态：无任何批次时仍显示整块筛选卡 + 大空态卡（“导出 XLSX”按钮在 0 条时仍显示），首屏有效信息少（P1）。
- 撤回确认弹窗 `.cph-modal-*` 为独立实现，标题、图标底、列表、提示、按钮风格与其它弹窗不一致；`.cph-undo-btn` 为描边按钮，无危险语义提示（P2）。
- 旧导入批次（`feedback_import` / 更正记录）有专门 `.cph-source*`、`.cph-name-list`、`.cph-relation*` 区块与“查看历史”关联批次按钮——**改造必须保留这些分支的 DOM 与数据渲染**（P0 约束）。
- 需保留：筛选逻辑（仅作用当前页）、搜索、日期范围、导出 XLSX、展开/收起（含全部展开）、撤回整批（按 appliedDelta 反向恢复）、已撤回/已更正状态与关联批次、URL 无状态要求、旧导入批次兼容。

**A3-8 学期归档（`features/term/ArchivesPage.tsx`、`ArchiveCard.tsx`、`NewTermWizard.tsx`、`term.css`）**
- 页首 `.cp-term-hero` 紫色渐变大块（约 700px 宽）：左侧学期名 + 4 个玻璃统计块，右侧白色长条按钮 + 3 条说明；与总览 Hero 重复同一套模板语言（P1）。430 下 Hero 文本“数据仅保存在本机浏…”被容器裁切（截图 `m430-archives.png`）（P1）。
- “历史归档”为空时是大居中空态卡（约 340px 高），一句话说明 + 2 个按钮；有归档后卡片与展开表（`.cp-term-archive`、`.cp-term-table`）样式仅浅色描边，表头与行分隔未统一（P2）。
- 新学期向导：步骤 1 有 6 个米色摘要块 + 3 张说明卡（保留/清零/归档）+ 紫色提示条；信息完整但每块都在“描边盒子里再套彩色盒子”，高度 560px；步骤 2 禁用态主按钮呈粉色（danger 按钮 + opacity），看起来像错误态；勾选框 `.cp-term-ack` 是整行大盒且未表示可点区域（P2）。
- 弹窗 `.cp-term-modal-*` 第三套实现（P2）。
- 需保留：两步向导、所有保留/清零/归档规则与文案关键信息、开学前自动备份提示、勾选确认、归档卡展开/导出 JSON/导出 XLSX/删除（含自动备份）、空态按钮。

**A3-9 宠物图鉴（`features/pets/PetsPage.tsx`、`pets.css`、`PetImage.tsx`、`usePetPack.ts`）**
- 47 张卡 × 8 阶段 = 376 图：每张卡都有“8 阶段”徽章（`.cp-pets-card-count`，重复 47 次）、emoji 底块 40px、中文名 + 等宽 id、8 个带 `Lv.N` 的图块；卡片最小宽 440px → 1440 下 2 列，页面 4742px；430 下 4 列图块、页面 15383px（P1）。
- 页面头部 badge 三个（47 只 / 376 张 / 已授权）与描述里的数字重复；工具条是一整张卡包搜索框 + 计数 + “清空筛选”，与空态“清空搜索”重复（P2）。
- 卡片 hover 上浮 + 阴影、图块 hover 上浮，静态展示页不需要（P2）。
- 头图懒加载在首屏以下正常；载入前首屏卡片是骨架（截图初版整页白块即未滚动触发懒加载）；加载骨架/错误态/无结果态结构齐全（P2）。
- 底部授权说明 `.cp-pets-license` 长段落 + 按钮，信息必要但可收紧（P2）。
- 需保留：47 只素材、`loading="lazy"` 与 `decoding="async"`、加载失败降级 emoji/蛋图、搜索（名称/id/emoji）、计数 `aria-live`、骨架/错误重试、LICENSE 链接、`joinAssetUrl` 相对路径（base './'）。

**A3-10 设置（`features/settings/SettingsPage.tsx` 及 5 个 Section、`Modal.tsx`、`RuleEditorModal.tsx`、`settings.css`）**
- 5 标签（加减分规则 15/15、成长曲线、大屏与显示、数据与备份、关于）功能结构正确；`.cp-set-tabs` 为白卡里的胶囊 tab，激活态浅紫底 + 紫边（P2）。
- **加减分规则**是设置页最大问题：15 条规则每条一张 106px 高的白卡（页面 1978px），行内显示“范围：全部班级 排序：n `rule.practice_full`”（把给开发看的规则 id 直接暴露，等宽字体最低 11.5px）；右侧 4 个操作（上移/下移/编辑/停用）为 28–34px 图标 + 文字按钮；分类用 6px 彩色圆点 + 文字，尚可（P1）。顶部说明横幅（“停用后规则不再出现在加减分面板…”）是整条紫色提示盒，喧宾夺主（P1）。
- 编辑规则弹窗：字段完整，`.cp-set-fieldset` 计分设置区独立米色盒，表单有 `fixed id` 小字（可保留为次要信息）；保存按钮主色（P2）。
- 成长曲线表：表头 14 行高 ~52px 尚可，但“累计成长值下限”输入框宽 130px 浮在行中，视觉重心偏左；“本级所需增量”紫色小胶囊每行重复；“说明”列是第三段重复解释（如“从 Lv.2 升到 Lv.3 需要 5 成长值”与增量 +5 重复），页面 1358px；口径说明 + 5 个统计块堆在底部（P1）。Lv.8 徽章用金色渐变（`.cp-set-level-pill.is-lv8`）与新增阶梯语言不统一（P2）。
- 大屏与显示：三张 300px+ 卡片，表单控件宽度不一（轮询 40px 宽 select 样式的 input 130px、“秒”字跟在旁边、保存按钮几乎灰掉的浅紫），PIN 状态 `.cp-set-pin-status` 为整条紫底提示；显示名模式 3 个无线电卡（`.cp-set-radio-card`）占满宽度，选中紫边 + 浅紫底良好，但标题 14px、说明 12.5px 对比度偏低（P1/P2）。
- 数据与备份：导出 JSON / Excel 两个导出卡、备份空态条、危险清除卡，结构清晰；`.cp-set-export-row` 是米色盒内嵌按钮，区块偏重；按钮“导出完整 JSON”为紫色主按钮，“立即备份”也是主按钮，同级主按钮过多（P2）。危险清除按钮 `.cp-set-btn-danger-solid` 红底 + 投影，语义明确（保留）。
- 关于：`.cp-set-kv` 键值表 + 素材授权列表 + 深色代码块（`npm install` 两块紫黑底）+ 若干说明条，深色块是全页最重元素，失效信息含量低（P2）。
- 弹窗 `.cp-set-modal-*` 第四套实现（P2）。需保留：全部规则 CRUD/排序/停用/恢复默认、成长曲线校验与保存、轮询间隔、PIN 设置/清除、显示名模式、JSON 导入导出与 schemaVersion 校验、XLSX 导出、备份/恢复、清除数据、关于信息。

**A3-11 Toast（`components/ToastProvider.tsx` + `global.css:857-956`）**
- 深紫黑 `#231f3d` 卡片，圆角 14px，右下角 380px；图标语义色尚可，但文字 13.5px 与操作按钮挤在一行（撤销场景截图里消息折两行）；`cp-toast-action` 28px 高、`cp-toast-close` 24px，触控不达标；同一时刻最多 4 条会遮住页面右下操作区；消息里“成长值已为 0，实际扣减 0”字号偏小（P1）。无 hover/focus 暂停计时（P2 可达性）。

### A.4 可达性与交互问题清单（汇总）

- 触控目标不足 40px：`.cp-icon-btn` 34、`.cp-icon-btn-sm` 28、`.cp-icon-btn-xs` 26、`.cp-toast-action` 28、`.cp-toast-close` 24、`.cp-search-clear` 28、`.cp-custom-quick-btn` 36、`.cp-tab` 34、移动 `.cp-nav-link` 38（`classes.css:193-233`、`global.css:912-945`、`pets.css:529-546,731-748`、`scoring.css:746-758`、`global.css:1005`）。
- 对比度不足：见 A2-4（`--cp-text-muted`、规则按钮实心胶囊、主色文字、Hero 小字、10–11px 说明）。
- 焦点：全局 `:focus-visible` 3px 浅紫（`rgba(124,92,252,.45)`）在暖底上对比约 2.2:1，弱于 3:1 建议；输入框 `outline:none` 后改用 3px 0.15–0.16 透明紫阴影（`pets.css:181-185`、`history.css`、`settings.css`、`import.css` 各自一套），需统一为 2px 实线 + 3px 光晕。弹窗焦点圈闭/还原在 pets `Dialog`、settings `Modal`、term `Modal` 均有；history 与 board 弹窗为内联实现，需复核（Phase 1 迁移后用同一 `Dialog` 保证）。
- 语义：settings tabs 已用 `role=tablist/tab/tabpanel` + 方向键 + 漫游 tabindex（良好，保留）；班级弹窗 `.cp-tabs` 只有视觉 tab，缺 `role=tablist`/`aria-selected`；`aria-live` 已用于 toast、导入预览、计数（良好）；图标按钮基本都有 `aria-label`（保留）。
- 大屏 toolbar 3s 自动隐藏：键盘 Tab 聚焦工具栏会强制显示（`.cpb-toolbar.is-hidden:focus-within`），但隐藏态下首次 Tab 需先落到仍可聚焦的元素——保留该规则并确保隐藏时 `pointer-events:none` 不阻止焦点。
- 空态/错误态：大多数页面有；导入页完成态/错误态因 CSS 缺失而不可读；总览无“错误重试”仅 banner，可接受。
- 文案：多数使用 `…`，个别提示“点规则 / 自定义分值”箭头 `→` 属正常流程表达（不是营销箭头），保留；全角引号与中文标点混用不统一（P2，仅改提示文本时顺带）。
- 表单：`label` 包裹基本齐全；textarea 无 `spellCheck={false}`（粘贴英文名）可加；输入框普遍缺 `name`/`autocomplete="off"`（P2）。

### A.5 问题优先级汇总（给验收当 checklist）

| 级别 | 条目 | 责任 Phase/人 |
| --- | --- | --- |
| P0 | import.css 未被引入、导入页裸样式 | Phase 1 · B（首个提交） |
| P0 | 共享样式寄生 pets.css/classes.css，跨 feature 依赖 | Phase 0 · A |
| P0 | 移动端导航 430px 品牌竖排 + 横向 962px 滚动条 + 学生卡 250px/人 + 大屏文字截断 + 归档 Hero 裁切 | Phase 0（AppLayout）/ D1 / D2 / D3 |
| P1 | 标题/eyebrow 重复、紫色渐变 Hero、胶囊按钮、hover 上浮、紫色投影 | Phase 0 + 各页 |
| P1 | 低对比度文字与规则按钮 | Phase 0 tokens + D1 |
| P1 | 5 套弹窗 / 5 套表单 / 2 套 tab | Phase 0 建原语；Phase 1 各页迁移 |
| P1 | 总览空态过载、信息重复；班级行冗余与 28px 图标；加减分卡片 5 层信息；历史筛选挤 6 列与规则重复；设置规则卡 106px/行；大屏 13 人滚动/彩虹底；图鉴 47×“8 阶段” | Phase 1 各页 |
| P1 | 触控目标与 Toast 尺寸/遮挡 | Phase 0（Toast/按钮）+ Phase 1 |
| P2 | 23 种字号、半像素字号、硬编码 hex、z-index 散落、关于页深色代码块、滚动条样式不统一 | Phase 0 + 各页 |

---

## B. 设计方向与原则

### B.1 视觉概念：「点名册的秩序 + 成长阶梯的童趣」

- **主体**：英语老师自用的本地加分工具。最高频的三件事是：课上点规则加分（加减分页）、投到大屏给学生看（大屏页）、课后把 Excel 两列分数粘进来（导入页）。次高频是管名单、查历史。因此界面第一身份是**教学工具**，第二身份才是**宠物养成**。
- **隐喻**：一本排版讲究的点名册/成绩簿——暖纸底、纯白页、发丝线、对齐的数字列、克制的强调色；学生的宠物与“8 级阶梯”是页边唯一的彩色插图。
- **三个关键词**：**纸面秩序**（flat、hairline、对齐、留白一致）、**一处童趣**（宠物素材 + 成长阶梯 + 升级气泡，别处一律克制）、**一眼可读**（姓名、成长值、距下一级差额、+/- 分值在正常坐姿与投影距离都能一眼读到）。
- **为什么不是“更可爱的卡通 UI”**：宠物素材本身已是高细节、高饱和的 3D 可爱风，UI 再叠加粉紫渐变、糖果底、圆滚滚胶囊，只会互相抢戏并显廉价；让 UI 退成安静的纸面，宠物才显得精致。
- **为什么不是深色/极简性冷淡**：使用者是小学/初中英语老师，白天在教室投影、晚上备课，暖纸底比纯白不刺眼、比深色更适合打印感与投影环境；保留 `#FFF9F2 → #F7F4EF` 与 `#7C5CFC` 的延续性，老师不会觉得“换了个软件”。
- **唯一的“大胆”留给成长阶梯**：8 段刻度条（`GrowthLadder`）贯穿学生行、加减分卡、确认弹窗、大屏卡片、成长曲线表格首列。它同时是品牌记号、信息图表与动效载体（升级时阶梯点亮），来自核心业务“8 级成长曲线”，不是通用进度条。

**现在 → 之后 对照**

| 维度 | 现在 | 之后 |
| --- | --- | --- |
| 背景 | 暖白 + 两层粉紫径向渐变 + 固定背景 | 纯暖纸 `#F7F4EF`，无渐变；阴影只给浮层 |
| 卡片 | 白底 + 紫调投影 + hover 上浮 + 圆角 16 | 白底 + 1px 发丝线 + 圆角 14，无投影；仅可点卡片 hover 变边色 |
| 主色 | `#7C5CFC` 渐变铺满 Hero/按钮/徽章，文字也用 | `#5B3FD6` 作“墨色”主操作/链接；`#7C5CFC` 只留作品牌标记、选中描边、阶梯/图标等非文本图形 |
| 按钮 | 全是胶囊，主按钮渐变 + 紫影，次按钮圆角 | 圆角 10px，主按钮纯色，次按钮白底描边，幽灵按钮无底，危险按钮仅用于不可逆操作；同屏主按钮 ≤1 |
| 标题 | 顶栏标题 + 英文 eyebrow + 页内大标题 | 顶栏面包屑细条 + 页内唯一主标题；无英文 eyebrow |
| 大块面 | 总览与归档各一块紫色渐变 Hero | 白底“当前学期/当前班简报卡”，数字用数字字体，主操作 1–3 个 |
| 学生成长 | 渐变长条 + `本级 0/3 · 差 3 升级` + 两个胶囊 | `Lv.N` 徽章 + 8 段阶梯 + `成长值 12 · 再 +5 升级`（一行，不截断） |
| 大屏卡 | 每宠一色整卡渐变 + 2px 彩边 | 白卡 + 宠物身后一团素材色柔光 + 阶梯 + 大号姓名；满级金线 + “满级”字样 |
| 图鉴 | 2 列大卡，每卡“8 阶段”徽章 | 3 列紧凑卡，去重复徽章，阶段图 64px，懒加载不变 |
| 弹窗 | 5 套实现 | 1 套 `Dialog` + tokens |

### B.2 设计原则（编码时遇到取舍按此判断）

1. **纸面靠线与留白分层，不靠阴影与渐变**：内容卡片 `border: 1px solid var(--cp-border)`、零阴影；阴影只用于真正浮起的元素（Dialog、Toast、下拉、移动抽屉）。页面里禁止新增 `linear-gradient` 背景（宠物光晕、满级金线、阶梯填充除外），禁止 `box-shadow` 紫色光晕。
2. **一屏一个主操作**：每个页面/每个弹窗最多一个 `.cp-btn-primary`；其余为 secondary/ghost/link。导出、打开大屏、批量粘贴等不是主操作的按钮一律 secondary/ghost。不可逆操作（彻底删除、撤回整批、清除本机数据、开启新学期确认）用 `.cp-btn-danger`；可撤销的加减分确认用 `.cp-btn-primary`，不滥用红色（红=不可逆/危险）。
3. **颜色有职务**：紫=品牌与主操作；绿=加分/成功；红=扣分/危险；琥珀=截断/警告/满级；蓝=信息/导入/学习类；中性色=结构与正文。**颜色永远不是唯一编码**：+/− 号同时出现，满级有文字，状态有文字，截断有图标+文字，阶梯有 `Lv.N` 文本。
4. **数字是一等公民**：所有会变化或需要比较的数字（成长值、分值、人数、日期、时长、时钟、统计）用 `--cp-font-num`（Bahnschrift→Segoe UI 回退）+ `font-variant-numeric: tabular-nums`；右对齐或等宽对齐；单位字号小一号、用次要色。
5. **结构装置必须编码信息**：编号只用于真实顺序（导入 3 步、新学期 2 步、空态 3 步）；分组标题/彩点/左色条表达分类；不再出现纯装饰的全大写英文 eyebrow、渐变 Hero、装饰性插画块。没有信息量的徽章（每卡“8 阶段”）删除。
6. **文案从老师视角、短句、动词开头**：页面描述压到 1 行（≤46 字），机制细节下沉为字段 hint 或折叠说明；按钮文案写清结果（“确认导入 4 人”“彻底删除”“撤销”）；加载文案以 `…` 结尾；沿用教师熟悉用语（班级 / 学生 / 加减分 / 批量导入 / 课次 / 学期归档 / 长大屏），不引入“实体/记录/提交”等工程词。
7. **动效只回应动作**：删除所有卡片 hover 上浮与页面入场动画；保留并统一：Dialog 180ms 淡入+缩放、Toast 180ms 上移、移动抽屉 220ms、大屏成长气泡、确认/保存后的状态反馈、骨架屏 shimmer。只过渡 `background-color / border-color / color / box-shadow / opacity / transform`，不用 `transition: all`；`prefers-reduced-motion` 下一律关闭位移/缩放，只保留瞬时显隐。
8. **可读性优先于密度，密度优先于留白**：正文 14px/1.55，辅助 ≥12px，禁止 10–11px 正文；触控目标 ≥44px（窄屏/粗指针）、桌面可点控件 ≥40px（密集图标按钮最小 36px 且行高补足）；正文对比度 ≥4.5:1，大字与控件边界 ≥3:1。

### B.3 两个前端 skill 的落地对照

| 来源原则 | 在本计划中的具体落地 | 验收方式 |
| --- | --- | --- |
| frontend-design：从主题出发，不做通用模板 | “点名册 + 成长阶梯”概念；保留暖纸与紫但降噪；删除渐变 Hero 与 eye brow 等 AI 模板痕迹 | 全站 grep：`cp-eyebrow` 0 处；Hero 渐变 0 处（board 氛围光除外）；新增渐变仅限阶梯/光晕 |
| frontend-design：一个记忆点，其余克制 | `GrowthLadder` 贯穿 5 处；其余组件扁平中性 | 截图走查：每页只有宠物/阶梯/分值带明显色彩 |
| frontend-design：排版承载个性 | 系统字体分工：正文 Segoe UI/PingFang/YaHei，数字 Bahnschrift，代码/粘贴文本 Cascadia/Consolas；8 级字号阶梯；标题 700、不用 800 | `tokens.css` 字号 token 唯一来源；抽查 `font-size` 非 token 值只允许大屏 clamp 与文档级特例 |
| frontend-design：动效回应动作；文案为用户服务 | 动效白名单；按钮/提示统一动词与结果；错误提示给下一步 | D.15 动效清单；弹窗/Toast 文案抽查 |
| web-design-guidelines：可访问性 | 触控 ≥40/44、focus-visible 全站统一、skip link、Dialog 焦点圈闭/Esc/还原、aria-live、标签关联、图标按钮 aria-label | F 节可达性验收脚本 + 键盘走查 |
| web-design-guidelines：Forms | `.cp-field` 统一标签/提示/错误；`aria-invalid` + `aria-describedby`；错误就近显示；不拦粘贴；`autocomplete="off"`、`name` | D.5；导入/班级/设置表单走查 |
| web-design-guidelines：Animation | 禁 `transition: all`、`prefers-reduced-motion` 覆盖新组件 | grep `transition: all` 为 0 |
| web-design-guidelines：Typography / Content | `tabular-nums`、`…`、长文本 `min-width:0` + 截断或换行、空态不崩、加载态带省略号 | E 节各页“不可破坏”与 G 节验收 |
| web-design-guidelines：Navigation & State / Touch | 导航 `NavLink`、弹窗/抽屉 `overscroll-behavior: contain`、破坏性操作确认或撤销窗口、`touch-action: manipulation` | D.2 / D.11 / F |

### B.4 明确不做（Anti-goals）

- 不引入 Tailwind、shadcn、Radix、Framer Motion、CSS-in-JS 或任何 UI 库；仍是纯手写 CSS + 现有 React/TS。
- 不引外链字体、图标字体、外部图片或 CDN；数字字体只用系统自带的 Bahnschrift/Segoe UI（随 Windows 10/11 分发），macOS 回退到系统字体，外观允许略有差异。
- 不改成深色主题，不做主题切换（保持单一浅色，`color-scheme: light` 写死在 tokens）。
- 不改信息架构：路由路径、导航 9 项顺序与名称、设置 5 标签名称与顺序全部不变。
- 不改业务口径、不增删功能入口、不重写文案体系（仅按 E 节列出的少量精简/统一）。
- 不重做宠物素材，不调素材色彩/裁切；图鉴仍懒加载 376 张。
- 不引入需要联网的在线字体/图标/遥测。

---

## C. Design Tokens（`apps/web/src/styles/tokens.css`）

### C.1 文件组织（核实后的现状与目标）

当前只有 `styles/tokens.css`（81 行）与 `styles/global.css`（1055 行），在 `main.tsx` 中按 tokens → global 引入；页面样式各自 `import './xxx.css'`。**目标拆分为三层，顺序固定：**

1. `styles/tokens.css`：只放 `:root` 变量（颜色、字体、字号、间距、圆角、阴影、动效、层级、布局尺寸），不写选择器规则。
2. `styles/global.css`：reset/base、排版、焦点、选中、滚动条、`.cp-shell` 外壳与基础工具类（`.cp-num/.cp-sr-only/.cp-skip-link`）、响应式外壳、`prefers-reduced-motion`。
3. `styles/components.css`（新）：`main.tsx` 在 global 之后引入；承载全部共享组件：`.cp-page-header/.cp-section-head/.cp-btn*/.cp-icon-btn/.cp-input/.cp-select/.cp-textarea/.cp-field*/.cp-search-*/.cp-tabs/.cp-tab/.cp-card*/.cp-badge*/.cp-banner*/.cp-table*/.cp-progress/.cp-ladder*/.cp-dialog*/.cp-empty*/.cp-skeleton/.cp-toast*/.cp-check` 等。`pets.css`、`classes.css` 中已迁走的同名块必须删除，**全仓只保留一份定义**。

旧变量名一律保留（值更新 + 新别名），使未改造页面在 Phase 0 合入后立即获得新色调而不崩：

| 旧变量 | 新值/处理 |
| --- | --- |
| `--cp-primary` | 保持 `#7C5CFC`（品牌/图形专用）；页面里所有 `color: var(--cp-primary)` 文字须在 Phase 1 改 `--cp-primary-ink` |
| `--cp-primary-strong` | 设为 `var(--cp-primary-ink)`（`#5B3FD6`） |
| `--cp-primary-soft / softer` | `#F1EDFF / #F8F6FF` |
| `--cp-accent / accent-soft` | `#FF7AB6 / #FFEAF3`（不承载文字） |
| `--cp-success / warning / danger / info` | 仅作图形/填充色：`#1F9254 / #D98A0B / #B3261E / #2F6FEB`；文字一律用新 `*-ink` |
| `--cp-bg` | `#F7F4EF`；新增 `--cp-bg-warm: #FFF9F2` 保留旧暖白 |
| `--cp-surface-muted` | `#F3EFE8`；新增 `--cp-surface-sunken: #ECE6DC` |
| `--cp-border / border-strong` | `#E6DED2 / #CFC4B5`；新增 `--cp-border-control: #8C8275`（表单边界 3.4–3.8:1） |
| `--cp-text / secondary / muted` | `#1E1B2E / #57526A / #6E6880`；新增 `--cp-text-placeholder: #8B8497` |
| `--cp-overlay` | `rgba(24, 20, 42, 0.48)` |
| `--cp-radius-*` | xs 6 / sm 8 / md 10 / lg 14 / xl 20 / pill 999 |
| `--cp-shadow-xs..lg` | 改为中性墨色阴影（见 C.2），新增 `--cp-shadow-pop` |
| `--cp-space-1..9` | 保持 4/8/12/16/20/24/32/40/56 |
| `--cp-transition-fast / transition` | `120ms / 180ms` + `--cp-ease-out`（原 150/300ms ease） |
| `--cp-control-height / -sm` | 40 / 32；新增 `--cp-control-height-lg: 44px`、`--cp-hit-min: 40px`、`--cp-hit-touch: 44px` |
| 布局 | `--cp-sidebar-width: 232px`、新增 `--cp-sidebar-rail: 64px`、`--cp-topbar-height: 52px`、`--cp-mobile-bar: 56px`、`--cp-content-max: 1240px`、`--cp-content-pad-x: 32px` |

### C.2 `tokens.css` 目标内容（直接照此实现）

```css
/* 班级宠物 · 设计令牌 v2（暖纸 + 墨紫；系统字体，不加载外网资源） */
:root {
  color-scheme: light;

  /* 品牌：primary 只做品牌/图形；文字与主操作一律用 ink */
  --cp-primary: #7C5CFC;
  --cp-primary-ink: #5B3FD6;          /* 白底文字 6.72:1；白字压在其上 6.72:1 */
  --cp-primary-ink-hover: #4F35C8;    /* 7.85:1 */
  --cp-primary-ink-active: #442DB4;
  --cp-primary-soft: #F1EDFF;         /* ink 文字 5.85:1 */
  --cp-primary-softer: #F8F6FF;       /* ink 文字 6.27:1 */
  --cp-primary-border: #D6C9FF;
  --cp-accent: #FF7AB6;               /* 只用于宠物光晕/庆祝/图表点缀，不承载文字 */
  --cp-accent-soft: #FFEAF3;
  --cp-primary-strong: var(--cp-primary-ink); /* 旧名兼容 */

  /* 中性：暖纸与墨色 */
  --cp-bg: #F7F4EF;
  --cp-bg-warm: #FFF9F2;              /* 保留原暖白，用于大屏/局部纸面 */
  --cp-surface: #FFFFFF;
  --cp-surface-muted: #F3EFE8;
  --cp-surface-sunken: #ECE6DC;
  --cp-border: #E6DED2;               /* 发丝线（装饰性分隔） */
  --cp-border-strong: #CFC4B5;        /* 次按钮/分隔加重 */
  --cp-border-control: #8C8275;       /* 输入/下拉/文本域边界：对白 3.77:1、对暖底 3.44:1 */
  --cp-border-control-hover: #6F665B;
  --cp-text: #1E1B2E;                 /* 对白 16.8:1、对暖底 15.3:1 */
  --cp-text-secondary: #57526A;       /* 对白 7.45:1 */
  --cp-text-muted: #6E6880;           /* 对白 5.31:1、对暖底 4.84:1、对 muted 面 4.63:1 */
  --cp-text-placeholder: #8B8497;     /* 仅占位符 3.59:1（不用于正文） */
  --cp-text-inverse: #FFFFFF;
  --cp-overlay: rgba(24, 20, 42, 0.48);

  /* 语义：solid 用于图形/填充，ink 用于文字，soft 用于底，border 用于描边 */
  --cp-success: #1F9254;
  --cp-success-ink: #136B41;          /* 对白 6.55:1，对 soft 5.81:1 */
  --cp-success-soft: #E6F5EC;
  --cp-success-border: #B7E2C8;
  --cp-warning: #D98A0B;
  --cp-warning-ink: #8A4B06;          /* 对白 6.80:1，对 soft 6.08:1 */
  --cp-warning-soft: #FDF1DC;
  --cp-warning-border: #F0D29B;
  --cp-danger: #B3261E;
  --cp-danger-hover: #991B18;
  --cp-danger-ink: #B3261E;           /* 对白 6.54:1，对 soft 5.72:1；白字压其上 6.54:1 */
  --cp-danger-soft: #FDECEA;
  --cp-danger-border: #F3C0BB;
  --cp-info: #2F6FEB;
  --cp-info-ink: #1A5FBF;             /* 对白 6.12:1，对 soft 5.38:1 */
  --cp-info-soft: #E9F1FD;
  --cp-info-border: #BBD5F8;

  /* 规则分类色（点/图标/左条；文字用 ink） */
  --cp-cat-learning: #1A5FBF; --cp-cat-learning-soft: #E9F1FD;
  --cp-cat-behavior: #9A5B06; --cp-cat-behavior-soft: #FDF1DC;  /* 9A5B06 on soft 4.85:1 */
  --cp-cat-health: #136B41;   --cp-cat-health-soft: #E6F5EC;
  --cp-cat-custom: #57526A;   --cp-cat-custom-soft: #F3EFE8;

  /* 满级/金 */
  --cp-gold: #B7791F; --cp-gold-ink: #8A5A0B; --cp-gold-soft: #FFF4DA; --cp-gold-border: #EFD08E;

  /* 焦点 */
  --cp-focus: #5B3FD6;
  --cp-focus-ring: 0 0 0 3px rgba(91, 63, 214, 0.24);
  --cp-focus-ring-danger: 0 0 0 3px rgba(179, 38, 30, 0.20);

  /* 圆角 */
  --cp-radius-xs: 6px; --cp-radius-sm: 8px; --cp-radius-md: 10px;
  --cp-radius-lg: 14px; --cp-radius-xl: 20px; --cp-radius-pill: 999px;

  /* 阴影（中性墨色，只给浮层与少量选中） */
  --cp-shadow-xs: 0 1px 2px rgba(30, 27, 46, 0.06);
  --cp-shadow-sm: 0 1px 2px rgba(30, 27, 46, 0.05), 0 1px 3px rgba(30, 27, 46, 0.05);
  --cp-shadow-md: 0 1px 2px rgba(30, 27, 46, 0.05), 0 10px 24px -12px rgba(30, 27, 46, 0.16);
  --cp-shadow-lg: 0 2px 4px rgba(30, 27, 46, 0.06), 0 24px 56px -16px rgba(30, 27, 46, 0.24);
  --cp-shadow-pop: 0 12px 32px -8px rgba(30, 27, 46, 0.22);

  /* 间距（4 基数） */
  --cp-space-1: 4px; --cp-space-2: 8px; --cp-space-3: 12px; --cp-space-4: 16px; --cp-space-5: 20px;
  --cp-space-6: 24px; --cp-space-7: 32px; --cp-space-8: 40px; --cp-space-9: 56px;

  /* 字体：拉丁 → 中文回退；离线可用 */
  --cp-font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", "PingFang SC",
    "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", "Source Han Sans SC", sans-serif;
  --cp-font-num: "Bahnschrift", "DIN Alternate", "Segoe UI Variable Display", "Segoe UI", "PingFang SC",
    "Microsoft YaHei UI", sans-serif;
  --cp-font-mono: ui-monospace, "Cascadia Mono", "SFMono-Regular", Menlo, Consolas, "Liberation Mono", "Courier New", monospace;

  /* 字号 / 行高 / 字重 */
  --cp-text-xs: 12px; --cp-text-sm: 13px; --cp-text-md: 14px; --cp-text-lg: 16px;
  --cp-text-xl: 18px; --cp-text-2xl: 22px; --cp-text-3xl: 28px; --cp-text-4xl: 34px;
  --cp-lh-tight: 1.25; --cp-lh-snug: 1.4; --cp-lh-normal: 1.55; --cp-lh-relaxed: 1.7;
  --cp-font-regular: 400; --cp-font-medium: 500; --cp-font-semibold: 600; --cp-font-bold: 700;

  /* 布局 / 控件 */
  --cp-sidebar-width: 232px; --cp-sidebar-rail: 64px;
  --cp-topbar-height: 52px; --cp-mobile-bar: 56px;
  --cp-content-max: 1240px; --cp-content-pad-x: 32px;
  --cp-control-height: 40px; --cp-control-height-sm: 32px; --cp-control-height-lg: 44px;
  --cp-hit-min: 40px; --cp-hit-touch: 44px;

  /* 动效 */
  --cp-dur-1: 120ms; --cp-dur-2: 180ms; --cp-dur-3: 240ms;
  --cp-ease-out: cubic-bezier(0.2, 0, 0, 1);
  --cp-ease-in-out: cubic-bezier(0.4, 0, 0, 1);
  --cp-ease-spring: cubic-bezier(0.2, 1.2, 0.4, 1);   /* 只给升级气泡/满级点亮 */
  --cp-transition-fast: var(--cp-dur-1) var(--cp-ease-out);
  --cp-transition: var(--cp-dur-2) var(--cp-ease-out);

  /* 层级 */
  --cp-z-sticky: 20; --cp-z-nav-mobile: 60; --cp-z-drawer: 500;
  --cp-z-backdrop: 900; --cp-z-dialog: 1000; --cp-z-toast: 1100;
  --cp-z-board: 100; --cp-z-board-modal: 1150; --cp-z-pwa: 1200;
}
```

### C.3 对比度与字体策略说明

- 正文/辅助文字只用 `--cp-text`、`--cp-text-secondary`、`--cp-text-muted`；`--cp-text-placeholder` 只做 placeholder，不用于任何说明文字。`--cp-primary` `#7C5CFC` 在白底仅 4.38:1，**禁止用作正文/小号文字颜色**，仅用于品牌标志、图标、选中描边、阶梯/图表、`background`（配白字时须用 `--cp-primary-ink`）。
- 旧代码里直接写死的语义色（`#15803d #b45309 #b91c1c #92400e #166534 #991b1b #1d4ed8 #14532d` 等）在 Phase 1 全部替换为 `--cp-*-ink / --cp-*-soft / --cp-*-border`；grep 验收：`features/**/*.css` 不再出现裸 hex（素材色变量与 `#fff` 除外，白可写 `#fff`）。
- 字体不引外链。Bahnschrift 为 Windows 10/11 自带 DIN 风可变字体，用于数字/时钟有“点名册印刷数字”的个性；缺失时回退 Segoe UI，仍保持 `tabular-nums`。中文走 PingFang / 雅黑 UI / Noto Sans SC 回退，不加粗到 800。标题 `text-wrap: balance`（支持时），正文段落 `text-wrap: pretty`（可选）。
- PWA/主题色同步（只改色值，不动结构）：`index.html` 的 `theme-color` 与 `vite.config.ts` manifest 的 `theme_color` 改为 `#5B3FD6`（或保留 `#7C5CFC` 作图标底色也可以，二选一由 A 定，必须与 tokens 一致）；`background_color` 改 `#F7F4EF`。

---

## D. 全局框架与通用组件规格（Phase 0 产物）

> 所有类名沿用现有 `.cp-*`；新增类以 `.cp-` 开头放 `components.css`。除特别注明外，颜色/圆角/时长都用 C 节 token。

### D.1 `AppLayout`（`components/AppLayout.tsx` + `global.css`）

**桌面 ≥1024px**
- `.cp-shell`：`grid-template-columns: var(--cp-sidebar-width) minmax(0, 1fr)`；1024–1199 用 216px 侧栏（加 `@media (max-width:1199px)` 覆盖 `--cp-sidebar-width: 216px` 或规则内写 `216px`）。
- `.cp-sidebar`：`position: sticky; top: 0; height: 100vh; padding: 16px 12px 14px; background: var(--cp-surface); border-right: 1px solid var(--cp-border); overflow-y: auto;` 去掉 `backdrop-filter` 与半透明。
- `.cp-brand`：`padding: 4px 8px 14px; gap: 10px;` `.cp-brand-mark` 32×32、`border-radius: 9px`、`background: var(--cp-primary-ink)`、无渐变无投影、图标 18px；`.cp-brand-name` 15px/700 `--cp-text`；`.cp-brand-sub` 11.5px `--cp-text-muted`，文案改为“Class Pets · 本地版”（保持原意）。
- `.cp-nav`：`gap: 2px`；`.cp-nav-group-label`：11px/600、`color: var(--cp-text-muted)`、`letter-spacing: .04em`、`padding: 14px 10px 4px`；文案“教学 / 系统”保留。
- `.cp-nav-link`：`min-height: 40px; padding: 8px 10px; gap: 10px; border-radius: var(--cp-radius-sm); font-size: 14px; font-weight: 500; color: var(--cp-text-secondary); position: relative;` 图标 18px `--cp-text-muted`。
  - hover：`background: var(--cp-surface-muted); color: var(--cp-text)`（不再变紫、不再 `transform`）。
  - `.is-active`：`background: var(--cp-primary-soft); color: var(--cp-primary-ink); font-weight: 600;` 加左侧 3px 指示条（`::before` 绝对定位 left:-12px? 用 `box-shadow: inset 3px 0 0 var(--cp-primary-ink)` 或伪元素，`border-radius: 0 3px 3px 0`）；图标变 `currentColor`；不加阴影。
  - focus-visible：全局 2px `--cp-primary-ink` 轮廓 + 2px 偏移。
- `.cp-sidebar-footer`：去掉卡片盒；改为两行静默状态：`<span class="cp-sidebar-status"><span class="cp-dot is-success"/>仅保存在本机</span><span class="cp-sidebar-note">已开启离线 · 最近备份自动保留 10 份</span>`，11.5–12px `--cp-text-muted`，`padding: 10px 10px 0; border-top: 1px solid var(--cp-border)`。不要长段落。
- `.cp-topbar`：高 `52px`；`padding: 0 var(--cp-content-pad-x)`；`background: rgba(247, 244, 239, 0.88); backdrop-filter: blur(8px); border-bottom: 1px solid var(--cp-border);` sticky top，z-index `var(--cp-z-sticky)`（不再用半透明白条）。左侧 `<p class="cp-topbar-crumb">`（由原 `h1.cp-topbar-title h1` 降级而来，文本仍是路由 label）：13px/600 `--cp-text-secondary`，前加面包屑前缀 `::before { content: "班级宠物 /"; color: var(--cp-text-muted); font-weight: 500 }`；原描述 `span` 隐藏（`display:none`）。右侧 `.cp-topbar-meta`（新增）：绿色 8px 圆点 + “已保存到本机”，12px `--cp-text-muted`，`persistence === 'memory'` 时改为琥珀点 + “仅内存模式”；不放任何云同步徽标。**不改路由标题文本**，避免影响测试与教师习惯。
- `.cp-content`：`max-width: var(--cp-content-max); padding: 24px var(--cp-content-pad-x) 48px; gap: 24px; width: 100%; margin: 0 auto;`（`--cp-content-pad-x` 随断点 32/24/16）。
- 背景：`body { background: var(--cp-bg); }` 删除两层 radial-gradient 与 `background-attachment: fixed`；`html { scroll-padding-top: 72px; }`。
- Skip link：`<a class="cp-skip-link" href="#cp-main">跳到主要内容</a>`，聚焦时左上 8px 出现（白底 + 描边 + 圆角 8，z `--cp-z-toast`）；`<main id="cp-main" tabIndex={-1} class="cp-content">`。

**平板 768–1023px（图标轨道）**
- `.cp-shell { grid-template-columns: var(--cp-sidebar-rail) minmax(0, 1fr); }`；侧栏宽 64px；隐藏 `.cp-brand-name/.cp-brand-sub/.cp-nav-group-label/.cp-sidebar-footer/.cp-nav-link span`；品牌 mark 居中；导航项 `justify-content:center; padding: 10px 0; min-height: 44px`；激活指示条改 `box-shadow: inset 3px 0 0` 仍可。保留 `title` 属性提示（已有）。
- 内容左右 padding 24px。

**移动 ≤767px（顶栏 + 抽屉）**
- `.cp-shell` 单列；`.cp-sidebar` 不再作为横向条：改为仅在桌面/平板显示的 `aside`；移动端新增 `.cp-mobile-bar`（`position: sticky; top: 0; z-index: var(--cp-z-nav-mobile); height: var(--cp-mobile-bar); display:flex; align-items:center; gap:10px; padding: 0 16px; background: rgba(255,255,255,.94); backdrop-filter: blur(8px); border-bottom: 1px solid var(--cp-border)`）：[品牌 mark 28px + “班级宠物” 15px/700] + 右侧 40×40 `.cp-icon-btn` 菜单按钮（`Menu` 图标，`aria-label="打开导航菜单"`，`aria-expanded`，`aria-controls="cp-mobile-drawer"`）。
- 抽屉：`.cp-drawer-backdrop`（fixed inset 0，`background: var(--cp-overlay)`，z `--cp-z-backdrop`）+ `.cp-drawer`（右侧/左侧滑出，宽 `min(300px, 84vw)`，高 100dvh，白底，`padding: 16px 12px calc(16px + env(safe-area-inset-bottom))`，z `--cp-z-drawer`，`overscroll-behavior: contain`，`animation: cp-drawer-in 220ms var(--cp-ease-out)`）。抽屉内复用品牌头 + 9 项导航（44px 行高）+ 关闭按钮（44px，`aria-label="关闭导航菜单"`）；打开时锁 body 滚动、Esc 关闭、焦点移入抽屉并在关闭后还原到菜单按钮、Tab 圈闭；点击导航后关闭；给 `<aside>` 加 `aria-label="主导航"`，抽屉 `role="dialog" aria-modal="true" aria-label="导航菜单"`。这样不再出现“品牌竖排”与 962px 横滚。
- `.cp-topbar` 在 ≤767：改为 `position: static`（不再是第二层 sticky；只显示面包屑行，`min-height: 40px; padding: 8px 16px; background: transparent; border-bottom: none; backdrop-filter: none`），`.cp-topbar-meta` 允许显示；`.cp-content` padding `12px 16px 40px; gap: 16px`。可滚动区域只有内容一列。
- 不新增手势（无左滑开抽屉），全部点按 + 键盘可达。

### D.2 页头与区块标题

- `.cp-page-header`（保留类名）：`display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:12px 16px; margin:0;`
  - 左侧 `h2`：22px/700、`line-height:1.3`、`letter-spacing:-0.01em`、`color: var(--cp-text)`、`text-wrap: balance`；不再有 `.cp-eyebrow`（TSX 中删除所有 eyebrow 节点与图标）。
  - 描述 `p`：13.5px/1.55、`color: var(--cp-text-secondary)`、`max-width: 62ch`、`margin-top: 4px`；每页 ≤1 行（≤46 汉字，见 E 节文案）。
  - 右侧操作组 `.cp-page-header-actions`（各页原有动作容器沿用，如 `.cp-classes-head-actions`、`.cp-score-head-actions`、`.cph-header-actions`）：`display:flex; flex-wrap:wrap; gap:8px; align-items:center`。
- ≤640：头部 `align-items:flex-start; flex-direction:column`；操作组保持横向 wrap。
- `.cp-section-head`：`display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom: 10px`；`h3` 16px/600（不是 18/700）；右侧文字操作 13px `cp-btn-ghost cp-btn-sm`。
- 新增可选 `.cp-helper`（12.5px muted）与 `.cp-section-desc`（13px secondary），统一说明文字。

### D.3 按钮 `.cp-btn`（`components.css`）

基类：`display:inline-flex; align-items:center; justify-content:center; gap:8px; height:var(--cp-control-height); padding:0 16px; border-radius:var(--cp-radius-md); border:1px solid transparent; font-size:14px; font-weight:600; line-height:1; white-space:nowrap; text-decoration:none; cursor:pointer; user-select:none; touch-action:manipulation; transition: background-color var(--cp-transition-fast), border-color var(--cp-transition-fast), color var(--cp-transition-fast), box-shadow var(--cp-transition-fast), transform var(--cp-transition-fast);` SVG 16px、`flex:0 0 auto`。

| 变体 | 默认 | hover | active | 备注 |
| --- | --- | --- | --- | --- |
| `.cp-btn-primary` | `background: var(--cp-primary-ink); color:#fff;` 无渐变无投影 | `background: var(--cp-primary-ink-hover)` | `background: var(--cp-primary-ink-active); transform: translateY(1px)` | 每屏 ≤1 个 |
| `.cp-btn-secondary` | `background: var(--cp-surface); border-color: var(--cp-border-strong); color: var(--cp-text)` | `background: var(--cp-surface-muted); border-color: var(--cp-border-control)` | `background: var(--cp-surface-sunken); transform: translateY(1px)` | |
| `.cp-btn-ghost` | `background: transparent; color: var(--cp-text-secondary); padding: 0 12px` | `background: var(--cp-surface-muted); color: var(--cp-text)` | 同上 | 新增 `.cp-btn-ghost.is-accent`（链接型“管理规则/查看全部”：`color: var(--cp-primary-ink)`，hover `background: var(--cp-primary-soft)`） |
| `.cp-btn-danger` | `background: var(--cp-danger); color:#fff` | `background: var(--cp-danger-hover)` | `background:#7F1512` | 仅不可逆操作（现定义在 pets.css，迁入全局） |
| `.cp-btn-danger-ghost` | `background: transparent; color: var(--cp-danger-ink)` | `background: var(--cp-danger-soft)` | — | 行内删除等 |
| `.cp-btn-link` | `height:auto; padding:0; background:none; color: var(--cp-primary-ink); font-weight:600; text-decoration:underline; text-underline-offset:2px` | `color: var(--cp-primary-ink-hover)` | — | 正文内链接 |
| 尺寸 `.cp-btn-sm` | `height: 32px; padding: 0 12px; font-size: 13px` | — | — | `@media (pointer: coarse)` 下 `min-height: 44px`；弹窗/页头移动操作也用它 + coarse 提升 |
| `.cp-btn-lg` | `height: 44px; padding: 0 20px; font-size: 15px` | — | — | 导入确认、向导主按钮 |
| `.cp-btn-icon-only` | `width: 40px; padding: 0`（sm 36） | — | — | 只放图标时必须有 `aria-label` |

- 状态：`:focus-visible { outline: 2px solid var(--cp-focus); outline-offset: 2px; }`；`:disabled, [aria-disabled="true"] { opacity: .5; cursor: not-allowed; box-shadow: none; transform: none; }`；`[aria-busy="true"]` 保留文字并换成 14px 旋转 spinner（`.cp-spinner`，2px 边框）。
- `.cp-icon-btn`（全局统一，删除 classes.css 旧尺寸）：`width: 36px; height: 36px; border-radius: var(--cp-radius-sm); color: var(--cp-text-secondary)`；hover `background: var(--cp-surface-muted); color: var(--cp-text)`；`.is-danger:hover` 用 `--cp-danger-soft / --cp-danger-ink`；coarse 指针 44×44；`cp-icon-btn-sm` 32（仅桌面紧凑行），`cp-icon-btn-xs` 删除不再使用。

### D.4 输入、选择、表单 `.cp-input / .cp-select / .cp-textarea / .cp-field`

- `.cp-input, .cp-select, .cp-textarea`：`width:100%; min-height:40px; padding: 0 12px; border:1px solid var(--cp-border-control); border-radius:var(--cp-radius-md); background: var(--cp-surface); color: var(--cp-text); font: inherit; font-size:14px; line-height:1.5; transition: border-color var(--cp-transition-fast), box-shadow var(--cp-transition-fast), background-color var(--cp-transition-fast);`
  - hover：`border-color: var(--cp-border-control-hover)`；focus：`outline:none; border-color: var(--cp-primary-ink); box-shadow: var(--cp-focus-ring)`；`[aria-invalid="true"], .is-invalid`：`border-color: var(--cp-danger); background:#FFFAFA`，focus 用 `--cp-focus-ring-danger`；disabled：`background: var(--cp-surface-muted); border-color: #D8CEBF; color: var(--cp-text-muted); cursor:not-allowed`。
  - `.cp-select`：`appearance:none; padding-right:36px; background-image:url("data:image/svg+xml,...chevron 16px stroke %2357526A..."); background-repeat:no-repeat; background-position:right 12px center; cursor:pointer;`（内联 data URI，离线可用；不要用外部图标文件）。
  - `.cp-textarea`：`padding: 10px 12px; line-height:1.6; min-height:96px; resize:vertical;`；`.cp-textarea.is-code`：`font-family: var(--cp-font-mono); font-size:13px; line-height:1.65; white-space:pre; overflow:auto`。
  - `.cp-input-sm`：`min-height:32px; padding: 0 10px; font-size:13px`（coarse 恢复 44）。
- `.cp-field`：`display:flex; flex-direction:column; gap:6px; min-width:0`；`.cp-field-label`（保留别名 `.cp-set-field > label` 等由页面映射）：`font-size:12.5px; font-weight:600; color: var(--cp-text-secondary)`，必填星号 `.cp-required` 用 `--cp-danger-ink` 且 `aria-hidden` + 输入 `required`/`aria-required`；`.cp-field-hint`：12px/1.5 `--cp-text-muted`；`.cp-field-error`：12px `--cp-danger-ink` + `AlertCircle` 14px，输入加 `aria-invalid="true" aria-describedby="<id>"`；提交失败聚焦第一个错误字段。
- 表单栅格 `.cp-form-grid`：2 列 `gap: 12px`；`.is-full` 跨两列；≤480 单列。
- `.cp-check`（新）：checkbox/radio 行最小高 40（触控 44），`input { width:16px; height:16px; accent-color: var(--cp-primary-ink); margin:0 }`，整行可点，`gap:8px`。
- `.cp-search-box`（从 pets.css 迁入全局）：相对定位；`.cp-search-icon` 绝对 left 12，17px，`--cp-text-muted`；`.cp-input.cp-search-input` `padding: 0 36px 0 36px`（不要胶囊；radius 10、高 40）；`.cp-search-clear` 32×32（coarse 44）居中于 right 4px，hover 圆角 8 背景 `--cp-surface-muted`。

### D.5 标签页

- **分段控件 `.cp-tabs / .cp-tab`**（班级弹窗“单个添加/批量粘贴”）：容器 `display:inline-flex; padding:3px; gap:2px; background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: var(--cp-radius-md);`；`.cp-tab` 高 32（coarse 44）、`padding: 0 12px; border-radius: 8px; font-size:13px; font-weight:600; color: var(--cp-text-secondary)`；hover `color: var(--cp-text)`；`.is-active` `background:#fff; color: var(--cp-primary-ink); box-shadow: var(--cp-shadow-xs); border:1px solid rgba(30,27,46,.06)`；补齐 `role=tablist/tab`、`aria-selected`、`tabIndex` 漫游（D1）。
- **设置标签 `.cp-set-tabs / .cp-set-tab`**：通栏轨道 `display:flex; gap:2px; padding:4px; background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: var(--cp-radius-lg); overflow-x:auto; scrollbar-width:none;`（隐藏滚动条但可滚，两侧可加渐变淡出遮罩或保持简单）；`.cp-set-tab`：`min-height:36px; padding: 0 14px; border-radius: 8px; font-size:14px; font-weight:600; color: var(--cp-text-secondary); gap:6px`；hover `color: var(--cp-text)`；`.is-active { background:#fff; color: var(--cp-text); box-shadow: var(--cp-shadow-xs); }` 图标变 `--cp-primary-ink`；`.cp-set-tab-badge`：`height:20px; padding:0 6px; border-radius:6px; background: rgba(30,27,46,.06); color: var(--cp-text-secondary); font-size:11.5px; font-weight:600; font-variant-numeric: tabular-nums;`，激活 tab 内用 `--cp-primary-soft / --cp-primary-ink`；coarse 下 `min-height:44px`。≤900 允许横向滚动（容器 `max-width:100%`），不换行。

### D.6 卡片、徽章、提示条

- `.cp-card`：`background: var(--cp-surface); border:1px solid var(--cp-border); border-radius: var(--cp-radius-lg); box-shadow: none; padding: var(--cp-space-6);`；`.cp-card-compact { padding: 16px 20px; }`；新增 `.cp-card-flush { padding: 0; overflow: hidden; }`（列表/表格卡）。可点卡片（`.cp-ov-class-card`、`.cp-pets-card` 已不点、`.cp-quick`）hover 仅 `border-color: var(--cp-border-strong); background: #FFFDFB`（可点卡才可加 `box-shadow: var(--cp-shadow-xs)`），**不再 translateY、不再紫色边/投影**。
- 禁止“卡套卡”超过一层：卡内分区用背景 `--cp-surface-muted` 的平面块或水平分隔线，不再 `border + 背景 + 阴影` 三重。
- `.cp-badge`：`height:22px; padding: 0 8px; gap:4px; border-radius: var(--cp-radius-xs); border:1px solid transparent; font-size:12px; font-weight:600; line-height:1; white-space:nowrap;` 变体：neutral（`--cp-surface-muted` / `--cp-text-secondary`）、primary（`--cp-primary-soft` / `--cp-primary-ink`）、success（`--cp-success-soft` / `--cp-success-ink`）、warning（`--cp-warning-soft` / `--cp-warning-ink`）、danger（`--cp-danger-soft` / `--cp-danger-ink`）、info（`--cp-info-soft` / `--cp-info-ink`）。只有“当前班/满级”等强调徽章可用 pill（加 `.is-pill`）。新增 `.cp-dot`（8×8 圆点，`background: currentColor`）；计数用 `.cp-count`（`min-width:20px; height:20px; padding:0 6px; border-radius:6px; background: var(--cp-surface-muted); color: var(--cp-text-secondary); font-size:11.5px; font-weight:600; font-variant-numeric: tabular-nums`）。
- `.cp-banner`：`padding:10px 14px; border-radius: var(--cp-radius-md); gap:10px; font-size:13.5px; line-height:1.55; border:1px solid`；warning：`--cp-warning-soft / --cp-warning-border / --cp-warning-ink`；danger：`--cp-danger-soft / --cp-danger-border / --cp-danger-ink`；info：`--cp-info-soft / --cp-info-border / --cp-info-ink`。保留 `role="alert"/"status"`。

### D.7 表格 `.cp-table*`

- `.cp-table-wrap { overflow-x:auto; border:1px solid var(--cp-border); border-radius: var(--cp-radius-md); background:#fff; overscroll-behavior-x: contain; }`
- `.cp-table { width:100%; border-collapse:collapse; font-size:13px; line-height:1.5; }` `th { text-align:left; padding: 9px 12px; background: var(--cp-surface-muted); color: var(--cp-text-secondary); font-size:12px; font-weight:600; border-bottom:1px solid var(--cp-border); white-space:nowrap; }` `td { padding: 10px 12px; border-bottom:1px solid var(--cp-border); vertical-align:middle; }` `tbody tr:last-child td { border-bottom:none; }` `tfoot td { background: var(--cp-bg-warm); font-weight:600; border-top:1px solid var(--cp-border); }` `.is-num { text-align:right; font-family: var(--cp-font-num); font-variant-numeric: tabular-nums; white-space:nowrap; }` `tr.is-trimmed td { background: color-mix(in srgb, var(--cp-warning-soft) 60%, #fff); }` `tr.is-muted td { color: var(--cp-text-muted); }`。行高 40–44px；不做斑马纹，交互行 hover `background: #FBF9F6`。

### D.8 成长阶梯 `.cp-ladder` 与进度条 `.cp-progress`

- 新组件 `apps/web/src/components/GrowthLadder.tsx`（Phase 0 · A）：

```tsx
interface GrowthLadderProps {
  level: number;          // 1..maxLevel
  maxLevel?: number;      // 默认 8
  progress?: number;      // 0..1：当前等级内进度（成长值在本级阈值区间的位置）
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'max'; // max：满级金色
  className?: string;
}
// 渲染：<span class="cp-ladder cp-ladder--md" aria-hidden="true"> {Array.from({length:maxLevel}).map((_,i) => <i class={i+1<level?'is-done':i+1===level?'is-current':''} style={{'--fill': i+1===level ? progress : undefined}} />)} </span>
```

- CSS：`.cp-ladder { display:grid; grid-template-columns: repeat(8, minmax(0,1fr)); gap:2px; width:100%; }` `.cp-ladder i { position:relative; height:4px; border-radius:2px; background: var(--cp-surface-sunken); overflow:hidden; }`（`--md` 6px，`--lg` 8px，`gap` 3px）；`.is-done { background: var(--cp-primary-ink); }`；`.is-current::after { content:''; position:absolute; inset:0; width: calc(var(--fill, 0) * 100%); background: var(--cp-primary-ink); border-radius:2px; transition: width var(--cp-dur-3) var(--cp-ease-out); }`；`.cp-ladder--max i, .cp-ladder.tone-max i.is-done, .cp-ladder.tone-max i.is-current::after { background: var(--cp-gold); }`。选中/深色背景上统一用 `--cp-primary-ink` 即可（在 primary-soft 上对比 5.85:1）。阶梯永远与文字 `Lv.N` 同时出现，本身 `aria-hidden`。
- 语义文案模板（统一，不再出现“本级 0/3 · 差 3 升级”两种写法）：
  - 学生行 / 加减分卡 / 确认弹窗：`Lv.{level}` 徽章 + 阶梯 + `成长值 {growth} · 再 +{remain} 升级`；满级：`成长值 {growth} · 已满级`；不可再降时扣分预览显示 `已为 0，实际扣减 0`。
  - 大屏：`成长值 {growth} · 距 Lv.{level+1} 还差 {remain}`（密度高时允许换行两行，禁止 `text-overflow: ellipsis`）；满级：`成长值 {growth} · 已满级`。
  - 总览班级卡：`平均 {avg} · 满级线 {maxThreshold}` + 阶梯（或等比平均进度条，二选一，推荐阶梯以统一语言）。
  - 图鉴/导入/归档：保留普通 `.cp-progress` 或数值，无需阶梯。
- `progress` 计算由展示层完成：`thresholds[level-1]..thresholds[level]`（满级为 1），不改 core。
- `.cp-progress` 保留作通用细进度：高 6px、圆角 4px（不是 pill）、底 `--cp-surface-sunken`、填充 `--cp-primary-ink`（去掉渐变），宽度过渡 240ms。

### D.9 弹窗统一 `Dialog`（`components/Dialog.tsx` + `components.css`）

- 将 `features/pets/Dialog.tsx` 迁至 `components/Dialog.tsx`（API 不变：`open/title/description/onClose/children/footer/size/busy/className`），`features/pets/Dialog.tsx` 改为 `export * from '../../components/Dialog'; export type * from '../../components/Dialog';` 兼容旧 import；Phase 0 同时把 classes/scoring/pets 的 import 指向新路径。
- 样式（`.cp-dialog-overlay/.cp-dialog/.cp-dialog--sm|md|lg|xl/.cp-dialog-head/.cp-dialog-heading/.cp-dialog-desc/.cp-dialog-close/.cp-dialog-body/.cp-dialog-foot`）：
  - overlay：`position:fixed; inset:0; z-index: var(--cp-z-dialog); display:flex; align-items:center; justify-content:center; padding:24px; background: var(--cp-overlay); backdrop-filter: blur(2px); overflow-y:auto; overscroll-behavior:contain;`
  - dialog：`width:100%; max-width: 520px; max-height: calc(100dvh - 48px); display:flex; flex-direction:column; background:#fff; border:1px solid var(--cp-border); border-radius: var(--cp-radius-xl); box-shadow: var(--cp-shadow-lg);` 尺寸 sm 400 / md 520 / lg 720 / xl 920；动画 `cp-dialog-in 180ms var(--cp-ease-out)`（opacity 0→1，translateY(8px) scale(.985)→1）。
  - head：`padding: 20px 24px 8px; gap:12px`；标题 `18px/700; line-height:1.35; color: var(--cp-text)`；desc `13.5px/1.6; color: var(--cp-text-secondary); margin-top:4px`；close 36×36（coarse 44）圆角 8，hover `--cp-surface-muted`。
  - body：`padding: 8px 24px 16px; gap:12px; overflow-y:auto; overscroll-behavior:contain;` footer：`padding: 14px 24px 18px; border-top:1px solid var(--cp-border); gap:8px; display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end;`（左侧备注用 `.cp-dialog-foot-note`：`margin-right:auto; font-size:12.5px; color: var(--cp-text-muted)`）。
  - 危险确认：标题左侧可选 32px 语义图标底（`.cp-dialog-icon.is-danger/.is-warning`，`border-radius: 9px`）；默认聚焦“取消”（在取消按钮加 `data-autofocus`）；确认按钮文案写清动作（“彻底删除”“撤回整批”“清除本机数据”）。
  - ≤560：overlay `align-items:flex-end; padding:0`；dialog `max-width:none; border-radius: 16px 16px 0 0; max-height: 90dvh; padding-bottom: env(safe-area-inset-bottom);` head/body/foot padding 16；入场改 `translateY(12px)→0`。保留焦点圈闭、Esc、遮罩点击（busy 禁用）、滚动锁、关闭后还原焦点、`aria-labelledby`。
- 迁移映射：历史撤回弹窗（HistoryPage 内联 `.cph-modal*`）、新学期向导（`TermModal` 保留 API、内部改渲染 `Dialog` 或整体替换为 `Dialog size="lg"`）、设置/数据弹窗（`settings/Modal.tsx` 同样包一层 `Dialog`）、大屏退出/PIN（保留 `.cpb-modal*` 类名以隔离大屏 z-index，但数值对齐 D.9：radii 20、shadow-lg、overlay 同色、按钮复用 `.cp-btn` 视觉）。迁移时保留所有原有 `role="dialog"`、标题文本、按钮文案与测试选择器。

### D.10 Toast（`components/ToastProvider.tsx` + `components.css`）

- `.cp-toast-viewport`：桌面 `right:24px; bottom:24px; z-index: var(--cp-z-toast); width:min(400px, calc(100vw - 32px)); gap:8px;`；≤767 `left:16px; right:16px; bottom: calc(16px + env(safe-area-inset-bottom)); width:auto; align-items:stretch;`（不再固定 380 压住右侧面板一半）。
- `.cp-toast`：`display:flex; align-items:flex-start; gap:10px; padding: 12px 12px 12px 14px; border-radius: var(--cp-radius-md); background: #1E1B2E; color:#fff; box-shadow: var(--cp-shadow-pop); border:1px solid rgba(255,255,255,.08); animation: cp-toast-in 180ms var(--cp-ease-out);`（`@keyframes`：opacity + translateY(8px)）。
- 图标 18px：success `#7CE0A6`、warning `#F8CE73`、error `#FF9B93`、info `#B9A8FF`（对深底均 ≥4.5）；`.cp-toast-body` `flex:1; min-width:0; font-size:13.5px; line-height:1.5; word-break:break-word;`；`.cp-toast-action`：`height:32px; padding:0 12px; border-radius:8px; border:1px solid rgba(255,255,255,.4); background: rgba(255,255,255,.1); color:#fff; font-size:13px; font-weight:600;` hover `rgba(255,255,255,.22)`；coarse 44px；`.cp-toast-close` 32×32（coarse 40），`color: rgba(255,255,255,.75)`，hover 白底 14%。
- 行为增强（不改接口）：鼠标 hover 或焦点在 toast 内时暂停自动关闭计时（`onMouseEnter/onMouseLeave/onFocus/onBlur`），离开后重新计时；最多 3 条并保持 10s/3.6s 默认；撤销按钮 `aria-label` 可为“撤销刚才的操作”。

### D.11 骨架、空态、错误、滚动条、选中、动效

- `.cp-skeleton`：`border-radius: var(--cp-radius-sm); background: linear-gradient(100deg, var(--cp-surface-muted) 20%, #FBF9F6 40%, var(--cp-surface-muted) 60%); background-size: 220% 100%; animation: cp-shimmer 1.4s linear infinite;`；pets 骨架/图鉴骨架改用它（旧 `cp-pet-skeleton` 等保留类名改值）；`prefers-reduced-motion` 下 `animation:none`。
- `.cp-empty`：`display:flex; flex-direction:column; align-items:center; text-align:center; gap:10px; padding: 40px 24px;`；`.cp-empty-icon` 44×44、圆角 12px、底 `var(--cp-surface-muted)`、色 `var(--cp-primary-ink)`（不再 64px 浅紫大块、不再阴影）；`h3` 16px/600；`p` 13.5px/1.6 secondary `max-width: 46ch`；`.cp-empty-actions` gap 8，主按钮 ≤1。页面级空态放进 `.cp-card`，列表内空态用虚线 1px `--cp-border-strong` 的平面块（无底色或 `#FBFAF7`）。
- 页面加载态：不要只放一行“正在载入…”；用 `.cp-card` 内 3 行 `.cp-skeleton`（高 16/40/40）或保留现有文字 + `aria-busy`。
- 滚动条：`* { scrollbar-width: thin; scrollbar-color: #D3C8B9 transparent; }` + `::-webkit-scrollbar { width:8px; height:8px } ::-webkit-scrollbar-thumb { background:#D3C8B9; border-radius:8px } :hover thumb #B8AC9C`；不要全局隐藏滚动条。
- `::selection { background: #E4DDFF; color: var(--cp-text); }`；`html { -webkit-tap-highlight-color: transparent; }`；`button, a, input, select, textarea, [role="button"] { touch-action: manipulation; }`。
- 全局焦点（`global.css`）：`:focus-visible { outline: 2px solid var(--cp-focus); outline-offset: 2px; }`；去掉旧的 3px 半透明紫 outline；输入用 `box-shadow: var(--cp-focus-ring)`。`.cp-dialog:focus, .cp-drawer:focus { outline: none; }`（仅容器自身，内部元素仍需 focus-visible）。
- 动效白名单与限制：只允许 `cp-dialog-in`、`cp-toast-in`、`cp-drawer-in`、`cp-shimmer`、`cp-spin`、大屏气泡 `cpb-bubble-pop/fade` 与阶梯填充宽度过渡；时长 ≤240ms（气泡依原 4.5s 生命周期）；禁止 `transition: all`；全局 `prefers-reduced-motion` 规则保留并扩到新组件（`.cp-drawer,.cp-dialog,.cp-toast{animation:none}`，`.cp-ladder i::after{transition:none}`），大屏下工具栏改为 120ms 仅透明。

### D.12 类名/文件迁移映射（Phase 0）

| 现有定义位置 | 现有选择器 | 目标 | 动作 |
| --- | --- | --- | --- |
| `styles/global.css` | `.cp-shell/.cp-sidebar/.cp-brand*/.cp-nav*/.cp-topbar*/.cp-content` | `global.css` | 重写数值 + 新增 `.cp-mobile-bar/.cp-drawer*/.cp-topbar-crumb/.cp-topbar-meta/.cp-skip-link` |
| `styles/global.css` | `.cp-btn*/.cp-card/.cp-badge*/.cp-banner*/.cp-empty*/.cp-progress/.cp-toast*/.cp-page-header/.cp-eyebrow` | `components.css` | `.cp-btn*/.cp-card/.cp-badge*/.cp-banner*/.cp-empty*/.cp-progress/.cp-toast*/.cp-page-header` 迁入 components.css 并改值；`.cp-eyebrow` 保留空壳或删除（页面同步移除）；删除 `.cp-hero*` 与 `.cp-quick*`/`.cp-stat*` 的旧渐变实现（由 D3 改用新类） |
| `features/pets/pets.css:154-478` | `.cp-input*/.cp-field*/.cp-form-grid/.cp-form-error/.cp-btn-danger/.cp-name-chip*/.cp-dialog*` | `components.css` | 整段迁移并改值；`pets.css` 删除；`Dialog.tsx` 迁 `components/` |
| `features/pets/pets.css:709-748` | `.cp-search-box/.cp-search-icon/.cp-search-input/.cp-search-clear` | `components.css` | 迁移改值 |
| `features/classes/classes.css:680-736` | `.cp-tabs/.cp-tab/.cp-tab-count` | `components.css` | 迁移改值（分段控件） |
| `features/classes/classes.css:193-233` | `.cp-icon-btn*` | `components.css` | 迁移改值（40/44 目标） |
| `features/pets/pets.css:281-299` | `.cp-name-chip` | `components.css` | 迁移改值（radius 6、边框 `--cp-border`） |

---

## E. 逐页详细规格

> 通例：每页 `<h2>` 改为 22px/700 标题、描述一行；删除该页 eyebrow 节点；按钮/输入/徽章/弹窗全部使用 D 节规格；下列“文案”仅为建议，可微调但不得改变业务用语；删除未列出的原有功能视为缺陷。每页均需覆盖：空态 / 有数据 / 加载 / 错误 / ≤767 窄屏 / 键盘。

### E.1 总览 Overview（D3 · `features/overview/OverviewPage.tsx`、`overview.css`）

**信息层级**：① 页头（总览）→ ② 空态：新手引导卡（三步 + 演示数据）｜有数据：当前班简报卡 → ③ 4 个统计 → ④ 班级概览 → ⑤ 最近批次 → ⑥ 快捷入口（次要）。
**文案**：页头描述“当前学期一览：班级概况、最近批次与常用入口。”

**空态（`isEmpty`，无班级）**
- 不渲染 `.cp-hero`、`.cp-stat-grid`、班级区、最近批次、快捷入口；只保留页头 + 一张 `.cp-card.cp-ov-onboarding` + 一行 12px 脚注“数据只保存在本机浏览器，可安装为 PWA 离线使用。”
- 新布局 `.cp-ov-onboarding`：`display:grid; grid-template-columns: minmax(0,1.35fr) minmax(260px,.9fr); gap: 20px; padding: 24px;`（≤900 单列）。左列：h3“三步开始使用”18/700 + p 13.5 secondary；`ol.cp-ov-steps` 行式步骤（去掉米色盒）：每行 `display:grid; grid-template-columns: 26px minmax(0,1fr) auto; gap:10px; align-items:center; padding: 10px 0; border-top:1px solid var(--cp-border)`；`.cp-ov-step-num` 26×26 圆角 8、`background: var(--cp-primary-soft); color: var(--cp-primary-ink); font-size:13px; font-weight:700`；步骤正文 strong 14/600 + span 12.5 secondary；按钮：步骤 1 `去创建班级` 用 **primary sm**，步骤 2 `添加学生`、步骤 3 `去加减分` 用 secondary sm。
- 右列 `.cp-ov-demo`：`background: var(--cp-surface-muted); border: 1px solid var(--cp-border); border-radius: var(--cp-radius-lg); padding: 16px;`（去掉虚线紫框与紫字）；strong 14/600 ink“想先看看效果？”；span 12.5 secondary 精简为“创建演示班级「E4 睿学WX7（演示）」和 11 名假学生，不预置分数，可复制英文名去体验批量导入。”；按钮 `载入演示数据` **secondary**（图标 Sparkles），loading 文案保持“正在创建演示班级…”。Toast 保持原消息与 5.2s。
- 空态验收：1440×900 首屏可见“三步 + 演示数据”（页面高 ≤820px）。

**有数据**
- 新简报卡 `.cp-ov-brief`（替代 `.cp-hero`，TSX 重写此 section；删除全局 `.cp-hero*` 旧样式引用）：白卡 hairline 圆角 14、padding 20 24；上行 grid `minmax(0,1fr) auto` gap 20：左侧 [徽章“当前班” primary-soft + 班名 20/700 + 学期 12.5 muted `当前学期「X」· 开始于 YYYY-MM-DD`] / 第二行 13 secondary `11 名学生 · 平均成长值 0.3 · 满级 0 人`；右侧动作 `去加减分` primary、`打开大屏` secondary、`批量导入` secondary（图标 16，coarse/≤640 下换行，主按钮在前）；下行 `border-top:1px solid var(--cp-border); padding-top:10px; margin-top:14px;` 12px muted 事实行：`规则 启用 {n}/{total} 条` · `成长曲线 8 级 · 满分线 {maxThreshold}` · `数据只保存在本机`（去掉“当前运行状态”面板、LOCAL-FIRST、IndexedDB 宣传段）。
- `.cp-stat-grid`：`grid-template-columns: repeat(4, minmax(0,1fr))`；≤1180 两列；≤420 一列。`.cp-stat`：padding 14 16；radius 14；hairline；无阴影；label 12.5/600 muted；value 28px/700 `font-family: var(--cp-font-num)`；`.cp-ov-stat-text` 18/700；hint 12 muted 两行内。hint 精简：当前学期卡去掉长句；班级卡“当前班：X（11 人）”；成长卡“全部班平均 0.3 / 人”；满级卡“全部班 0 / 11 人 · 当前班 0 / 11 人”。
- 班级概览：`.cp-ov-class-grid { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }`；`.cp-ov-class-card { padding: 16px 18px; gap: 10px; border-radius: 14px; background:#fff; }` hover 只变 `border-color: var(--cp-border-strong)`（禁止上浮/紫影）。`.is-current`：`background: var(--cp-primary-softer); border-color: var(--cp-primary-border); box-shadow: inset 3px 0 0 var(--cp-primary-ink);`；头部右侧仅一个 `当前班` 徽章。`.cp-ov-class-stats` 改为 4 列无盒：`display:grid; grid-template-columns: repeat(4,minmax(0,1fr));` 子项 `padding: 2px 10px; border-left:1px solid var(--cp-border); background:none;` 第一个无左边框，span 11.5 muted、strong 17/700 `font-num`；≤420 改为 2×2 无竖线。进度：`.cp-progress` 高 6 + 文案“平均 0.3 / 满级 46” 12 muted。底部：左 `设为当前班` secondary sm（当前班显示 muted 文字“当前班”）；右 `去加减分` primary sm。
- 最近批次：`.cp-ov-recent-card.cp-card-flush`；行 `.cp-ov-recent-row` 改 grid：`grid-template-columns: auto minmax(0,1fr) auto auto; gap: 12px; padding: 10px 16px; border-top:1px solid var(--cp-border); border-radius:0;` 首行无上边框；≤720 改两行（`grid-template-columns: auto minmax(0,1fr);` 差值/状态落第二行右对齐）。`.is-inactive` 背景 `#FBFAF7`，标题 secondary。`.cp-ov-delta` 最小宽 44、高 24、圆角 6、12.5/700 `font-num`；`is-plus` success-soft/success-ink；`is-minus` danger-soft/danger-ink；请求差异 `em` 12px muted。
- 快捷入口：`.cp-ov-quick-grid { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }`；`.cp-quick` 改横向：`display:grid; grid-template-columns: 32px minmax(0,1fr); column-gap:10px; padding: 10px 12px; border-radius: 12px; box-shadow:none;` 图标 `.cp-quick-icon` 32×32 圆角 8；`strong` 14/600，`span` 12.5 secondary 折 2 行内；hover 只变边色，去掉 translateY。5 个入口全部保留、顺序不变，但视觉降级到最后。
- 状态：顶部错误 banner `.cp-banner`（danger）与内存模式 banner（warning）保留并套新样式；加载态用 3 行 `.cp-skeleton`。
- 独占范围：`features/overview/OverviewPage.tsx`、`overview.css`；不改 `features/demo/demoClass.ts`、`store/selectors.ts`、`settings/exporters.ts`（`batchKindLabel/batchStatusLabel` 只读引用）。
- 不可破坏：`ensureDemoClass` 流程与提示、切换当前班、`goScore`、统计口径、最近 5 条批次字段、5 个快捷链接、banner 的 `role`。

### E.2 班级与学生 Classes（D1 · `features/classes/ClassesPage.tsx`、`dialogs.tsx`、`classes.css`）

**布局**：页头（标题“班级与学生”，描述“管理名单、宠物与顺序；拖到其它班级可跨班移动，删除后可在「已删除学生」恢复。”；右 `新建班级` secondary）→ `.cp-classes-layout { grid-template-columns: 236px minmax(0,1fr); gap: 20px; }`（≥1180）→ 主列：工具栏 → 搜索 → 批量条（选中时）→ 学生列表卡 → 已删除面板。

- 侧栏 `.cp-classes-sidebar`：`position: sticky; top: calc(52px + 16px); background:#fff; border:1px solid var(--cp-border); border-radius:14px; padding: 12px; gap: 8px;`。头部只保留 `班级` + `.cp-count-pill`（改 `.cp-count`），去掉重复的“+ 新建”（页面头已有“新建班级”；空态卡里另有“新建班级”按钮，保留）。`.cp-class-list` 竖向列表 gap 4；`.cp-class-item { min-height: 48px; padding: 6px 6px 6px 10px; border-radius: 10px; border:1px solid transparent; }` hover 背景 `--cp-surface-muted`；`.is-active { background: var(--cp-primary-soft); border-color: var(--cp-primary-border); box-shadow: inset 3px 0 0 var(--cp-primary-ink); }`；名称 14/600 ellipsis；meta 11.5 muted（`11 人 · 当前班`）；编辑/删除图标按钮 28px（coarse 40px）常显 opacity .65，hover/focus-within 1；`.cp-class-select` padding 2 0。提示一行 12px muted：“拖到其它班级可跨班移动，成长值随学生保留。” ≤1180 侧栏改静态，列表横向滚动 `.cp-class-list { flex-direction:row; overflow-x:auto; }` `.cp-class-item { flex: 0 0 208px; background:#fff; border-color: var(--cp-border); }`。
- 主工具栏：`.cp-classes-toolbar` 无卡片底，标题 18/700 + sub 12.5 muted；右侧 `添加学生` **primary sm**、`批量粘贴` secondary sm、`去加减分` ghost accent sm（icon 15）。搜索 `.cp-search-box` 通栏高 40。
- 批量条 `.cp-bulk-bar`：`background: var(--cp-primary-softer); border:1px solid var(--cp-primary-border); border-radius:10px; padding: 8px 12px;` 文案/按钮沿用，计数 strong primary-ink。
- 学生列表 `.cp-student-card { padding: 0; overflow: hidden; }`；表头 `.cp-student-list-head`：`grid-template-columns: 32px 56px minmax(140px,1.25fr) minmax(132px,1fr) minmax(200px,1.4fr) 128px; gap: 10px; padding: 8px 14px; background: var(--cp-surface-muted); font-size: 12px; font-weight:600; color: var(--cp-text-secondary); border-bottom:1px solid var(--cp-border);` 列名：`排序`（原“排序”列含复选框? 保留“排序/学生/宠物（点击更换）/等级 / 成长值/操作”语义，复选框列留空）。
- 行 `.cp-student-row`：`padding: 8px 14px; min-height: 56px; border: none; border-top: 1px solid var(--cp-border); border-radius: 0; background: #fff; gap: 10px;` 首行无上边框；hover `background:#FBFAF7`；`.is-checked` `background: var(--cp-primary-softer); box-shadow: inset 3px 0 0 var(--cp-primary-ink);`；`.is-drop-target` 保持 outline 2px dashed primary-ink；`.is-dragging` opacity .45。
  - 复选框：16px，`.cp-student-check-col` 可点区域 32×40。
  - `.cp-student-sort`：拖拽手柄 `.cp-drag-handle` 24×36（coarse 隐藏拖拽，显示上下按钮）+ `.cp-order-index` 20px 12px num muted；上/下移按钮 `.cp-icon-btn cp-icon-btn-sm` 默认 `opacity:0; pointer-events:none`，行 hover/focus-within 显示（coarse 常显 40px）。两按钮保留 `aria-label` 与键盘可达（focus 时即显示）。
  - 姓名：strong 15/600 ink ellipsis；`.cp-student-sub` 12px muted，只渲染存在的字段（中文名、`学号 01`；都没有时显示 `—`，不再写“学号 —”）。
  - 宠物：按钮样式去掉透明 1.5px 边框，`padding: 4px 6px; border-radius: 8px;` hover `background: var(--cp-surface-muted)`；PetImage `size="sm"` 36px；文字仅宠物名 13/600 ellipsis（**删除每行的“点击更换”**；hover 时文字右侧出现 14px `ArrowLeftRight` 图标，coarse 下固定显示 11.5px“更换”）；`aria-label` 保留“XX 的宠物：YY，点击更换”。
  - 成长列：上行 `[Lv.N 徽章 22px] + [GrowthLadder size="md" progress]`（flex:1 min-width 60px）；下行 12px muted `成长值 12 · 再 +5 升级` / `成长值 46 · 已满级`（满级徽章 gold-soft/gold-ink，阶梯 `tone="max"`）；删除独立 `.cp-growth-pill` 与旧进度条。
  - 操作：编辑 / 跨班移动 / 删除 三个 `.cp-icon-btn` 36px（coarse 44），gap 2，`aria-label` 保持原文；删除仅 hover 变 danger。
- 手机 ≤767：隐藏表头；`.cp-student-row` 改为 `display:grid; grid-template-columns: 24px minmax(0,1fr) auto; grid-template-areas: "check name actions" "pet pet growth" "sort sort sort"; row-gap:8px; padding: 10px 12px;` 名字块下方可显示中文名+学号；宠物（avatar 32+名称）与成长块并排；第三行仅排序（order + 上/下按钮 36–40px，无拖拽手柄），行高约 104–116px（现状约 250px）；操作按钮 40px；`.cp-bulk-bar` 按钮换行。验收：430 宽 11 人列表总高 ≤1600px（现状 3330px，含页头后 ≤1700）。
- 弹窗（全部改用 `Dialog`）：
  - 添加学生：`.cp-tabs` 分段（补 `role=tablist/tab` + `aria-selected`）；单加表单 `.cp-form-grid` 2 列（英文名*、中文名 / 学号、宠物行）；宠物行 `.cp-pet-pick-preview` 高 52、背景 surface-muted、radius 10；按钮 `指定宠物` secondary sm。批量粘贴：textarea `.cp-textarea.is-code` 高 136；解析摘要 `.cp-bulk-summary`（`.cp-badge` 计数）；预览 `.cp-bulk-preview` hairline radius 10；`.cp-bulk-row` grid `32px minmax(80px,1.1fr) minmax(64px,.8fr) minmax(52px,.55fr) minmax(140px,1.5fr)`，padding 6 10，13px；行头背景 surface-muted 12px；错误行 `#FFF9F8` + danger 文字 + AlertCircle。底部：左 `.cp-dialog-foot-note` 12.5 muted（“粘贴名单后实时预览”），右 取消 secondary + 确认添加 primary（人数为 0 时 disabled）。
  - 编辑学生：2 列（英文名* / 中文名；学号 / 宠物行）；所在班级 select 全宽 + 改班提示 12 muted；保存修改 primary。
  - 删除：无批次 → 警告 banner“「Nora（宁远）」还没有任何计分批次，删除后会被彻底删除且无法恢复。”，按钮“彻底删除” danger；有批次 → 说明会转入“已删除学生”并可恢复的提示，按钮“移到已删除” danger；默认焦点在“取消”（`data-autofocus`）。
  - 跨班移动/新建班级/编辑班级：保持字段与校验，样式收进 Dialog md/sm；错误 inline `.cp-field-error`。
  - 宠物选择器 `.cp-picker-*`：.search 40px 非胶囊 radius 10；`.cp-picker-grid` minmax(96px,1fr) gap 8；tile 圆角 10、padding 8 4 6；选中 `border-color: var(--cp-primary-ink); background: var(--cp-primary-softer)` + 18px check；id 文本 11px mono muted；底部 `随机选一只` secondary sm、计数 13 secondary、`使用这只宠物` primary。
- 已删除面板 `.cp-deleted-panel`：`.cp-card-flush`；toggle 高 44、padding 8 14；标题“已删除学生（n）”14/600；说明 12 muted；行 padding 8 14、border-top hairline、背景 `#FBFAF7`；恢复 secondary sm、彻底删除 danger-ghost sm。
- 状态：无班级空态（紧凑 `.cp-empty`，2 按钮）；无学生空态（当前班 0 人：提示 + 添加学生/批量粘贴）；无搜索结果空态（清空搜索）；加载 `.cp-skeleton`。
- 微动效：无行 hover 位移；drop target 仅描边高亮；Dialog/Toast 按 D 节。
- 独占文件：`features/classes/*`（ClassesPage.tsx、dialogs.tsx、classes.css；studentParse.ts 不改）。
- 不可破坏：软删/恢复/彻底删除分支、拖拽与上下移、跨班移动（成长值/宠物/历史批次保留）、英文名唯一（忽略大小写与空白）、批量粘贴解析与跳过规则、宠物随机分配与筛选、所有 aria-label、空态入口、`载入演示数据` 不走此页。

### E.3 加减分 Scoring（D1 · `features/scoring/ScoringPage.tsx`、`CustomScoreDialog.tsx`、`ScorePreviewList.tsx`、`scoring.css`）

**布局**：页头（“加减分操作台”，描述“选学生 → 点规则；1 人立即生效可撤销，多人先预览确认。”；右 `打开大屏` secondary sm）→ `.cp-score-layout { grid-template-columns: minmax(0,1fr) 372px; gap: 20px; }`（≥1180；1040–1179 右侧 340px；<1040 单列）→ 左：工具栏卡 + 学生网格；右：粘性规则面板。

- 工具栏 `.cp-score-toolbar`（卡 padding 12 14，gap 10）：行 1 `.cp-score-toolbar-row`：班级选择（`.cp-select` 高 40、宽 200–236px，替换胶囊 input）+ 搜索 `.cp-search-box`（flex 1，min-width 180px）；行 2 `.cp-score-select-row`：`已选 2 / 11 人`（strong 15/700 primary-ink num）+ `全选（11）` secondary sm + `清空` ghost sm；筛选提示 `.cp-score-filter-note` 12px muted（保留）。删除关于点击行为的重复说明（规则面板 hint 已有一处）。
- 学生网格 `.cp-score-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }`；卡 `.cp-score-card`：`padding: 12px 10px 10px; border-radius: 12px; border: 1px solid var(--cp-border); background:#fff; box-shadow:none; gap:4px;` hover（未选）：`border-color: var(--cp-border-control); background:#FFFDFB`，去掉 translateY；`.is-selected { border-color: var(--cp-primary-ink); background: var(--cp-primary-softer); box-shadow: inset 0 0 0 1px var(--cp-primary-ink); }`（不再用外发光）。`.cp-score-card-check` 20×20 右上（top 8 right 8），未选白底 1.5px `--cp-border-strong`；选中 `background: var(--cp-primary-ink); border-color: var(--cp-primary-ink)` + 12px 白色 Check；coarse 下整卡 ≥44 触控无问题。卡片内部：宠物图 72×72；姓名 14/600；中文名 12 muted（缺省时保留占位高度避免错位）；`.cp-score-card-meta`：`Lv.N` 徽章（22px）+ 成长值数字 `12` 15/700 `font-num`（删除原紫色 `.cp-growth-pill` 胶囊）；`GrowthLadder size="sm"`；`.cp-score-card-hint` 12px muted `再 +5 升级` / `已满级`（满级金色徽章）。`.cp-score-card:disabled` opacity .65 cursor progress。
- 规则面板 `.cp-score-rules`：卡 padding 16 14 14；`position: sticky; top: calc(52px + 16px); max-height: calc(100dvh - 68px - 16px); overflow-y:auto; overscroll-behavior:contain; gap: 12px;`。头部：h3 16/600 + 右侧 `管理规则` ghost accent sm（保留）；`.cp-score-rules-sub` 12.5 secondary：`将应用到：Ava`（多选显示前 2 名 + `等 N 人`）或 `先勾选左侧学生`。分组 `.cp-score-rule-group`：标题 `.cp-score-rule-group-title::before` 8px 圆点（`background: var(--cp-cat-color)`）+ 文案 13/600 + 右侧 `.cp-score-rule-group-count`（bg soft、color cat ink、高 20、radius 6、11.5/600）；**删除 `.cp-score-rule-cat-icon` 图标块**（TSX 删除该 span）。分组色映射到新 cat 变量（learning/behavior/health/custom）。
- 规则按钮 `.cp-rule-btn`：`min-height: 44px; padding: 6px 10px 6px 11px; gap: 8px; border-radius: 10px; border: 1px solid var(--cp-border); border-left: 3px solid var(--rule-color); background: #fff; color: var(--cp-text); font-size: 13px; font-weight: 600; justify-content: space-between;`；`.is-add { --rule-color: var(--cp-success); }` `.is-deduct { --rule-color: var(--cp-danger); }`；hover：`background: var(--cp-rule-soft)`（add 用 success-soft，deduct 用 danger-soft）、`border-color: var(--rule-color)`，去 translateY 与彩影，保留 active `translateY(1px)`；`.cp-rule-name` 允许 2 行 `overflow-wrap:anywhere; line-height:1.35`；`.cp-rule-points`：高 24、min-width 36、padding 0 7、radius 6、13px/700 `font-num`：add → `background: var(--cp-success-soft); color: var(--cp-success-ink);`，deduct → `background: var(--cp-danger-soft); color: var(--cp-danger-ink);`；禁用态 opacity .55。
- 面板底部 `.cp-score-rules-foot`：虚线顶线改实线 hairline；`自定义分值` 改为 **secondary** 全宽（高 40，图标 Plus）；提示 12px muted 两行内：“仅显示已启用且可手动加减分的规则；所有加减分都可在历史中整批撤回。”
- 确认预览弹窗（`ScorePreviewList`）：`Dialog size="md"`；列表行高 ≥44，列 `minmax(84px,1.1fr) auto minmax(120px,1fr)`；姓名 14/600；`Lv.N` 徽章 20px；右列 `0 → 0` `font-num`（before muted，arrow muted，after 600 ink；`.is-up/.is-down` 用 success-ink/danger-ink）；截断行 `background: color-mix(in srgb, var(--cp-warning-soft) 55%, #fff)`，下行 `.cp-score-trim-tag`（全宽、11.5px warning-ink）`已为 0，实际扣减 0`；notice 用 `.cp-banner.is-warning`（新增 info 变体 `cp-banner-info` 用 info 色：“成长值最低为 0，共 2 人被截断”）；全选全班提示 `.cp-score-fullclass-note` 改 primary-softer/primary-ink 12.5。Footer：`.cp-dialog-foot-note` 12px muted“成长值最低为 0；扣分不会变负，等级可降。” + 取消 secondary + **确认（primary）** 文案 `确认 −1（2 人）`（不因扣分用红实心；可撤销）。按钮 busy 时 spinner。
- 自定义分值弹窗：`Dialog size="sm"`；分值输入高 44、字号 20/700 `font-num`；快捷按钮 6 列 40px 高（coarse 44）、radius 8：add 选中 `background: var(--cp-success-soft); color: var(--cp-success-ink); border-color: var(--cp-success);`，deduct 选中 danger 对应；未选白底 hairline；原因输入高 40 + 计数 11.5 muted（超出 danger-ink）；已选学生 chips；Footer 取消 + `确认（2 人）` primary。
- 单人 Toast：见 D.10；撤销保留 10 秒、按钮“撤销”。
- 窄屏 ≤767：单列；工具栏：班级 select 全宽一行，搜索一行，已选行动作 wrap；`.cp-score-grid { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }` 卡片 padding 10 8，宠物 64，hint 11.5–12px；规则面板非粘性、`max-height:none`；规则按钮 2 列（`minmax(0,1fr)`）；`自定义分值` 保持可点（不被 Toast 遮挡：Toast 在底部全宽，位于其后仍可关闭）。
- 独占范围：`features/scoring/ScoringPage.tsx`、`ScorePreviewList.tsx`、`CustomScoreDialog.tsx`、`scoring.css`；不改 `scoringUtils.ts` 与 store/core 计分逻辑。
- 不可破坏：所有计分逻辑与 API、单选即时/多选确认分支、截断按 0 下限与提示、升降级计算、Toast 撤销、`管理规则` 跳转、班级切换保持选择行为、禁用规则过滤、自定义分值校验（-50..50 非 0）。

### E.4 课堂大屏 Board（D2 · `features/board/BoardPage.tsx`、`board.css`）

**目标**：1920×1080 一屏无滚动；1366×768 与窄屏不崩；保留全部只读/轮询/PIN/全屏/气泡功能。

- 外层 `.cpb-root`：padding `clamp(12px, 1.1vw, 28px) clamp(16px, 1.4vw, 40px)`；gap `clamp(10px, .8vw, 18px)`；背景保留氛围但收敛：`radial-gradient(900px 520px at 92% -10%, rgba(255,122,182,.12), transparent 62%), radial-gradient(820px 480px at 0% 0%, rgba(124,92,252,.12), transparent 58%), linear-gradient(170deg, #FFFBF6 0%, var(--cp-bg-warm) 55%, #F7F2FA 100%)`。
- 工具栏 `.cpb-toolbar`：高度上限收敛（padding `clamp(8px,.55vw,14px) clamp(12px,.8vw,20px)`，radius `clamp(12px,.8vw,20px)`，背景 `rgba(255,255,255,.86)`，border hairline，shadow `--cp-shadow-sm`）；`.cpb-brand` 尺寸 `clamp(34px, 2.1vw, 44px)`、圆角 10、背景 `var(--cp-primary-ink)` 去渐变去彩影；`.cpb-class-name` `clamp(20px, 1.5vw, 34px)`；`.cpb-subline` `clamp(12px, .8vw, 15px)`；时钟 `.cpb-clock-time` 改 `font-family: var(--cp-font-num)` `clamp(20px, 1.35vw, 30px)`；`.cpb-status/.cpb-select/.cpb-tool` 统一高 `clamp(36px, 2.1vw, 44px)`、字号 `clamp(13px, .8vw, 15px)`、radius 10（工具按钮）；`.cpb-tool-exit` 用 `background: var(--cp-primary-soft); color: var(--cp-primary-ink)` hover 加深；`.cpb-readonly` 保持。
- 密度分档：`BoardPage.tsx` 按学生数计算 `densityOf(n)` 写到 `.cpb-grid[data-density]`（纯展示映射，函数放组件文件顶部并加单测或内联注释）：`1–4 → d-1-4`（单行等分列：`grid-auto-flow: column; grid-auto-columns: minmax(0,1fr); grid-template-rows: minmax(0,1fr)`）；`5–6 → d-5-6`（3×2）；`7–12 → d-7-12`（6×2）；`13–18 → d-13-18`（6×3）；`19–24 → d-19-24`（8×3）；`25–32 → d-25-32`（8×4）；`33–40 → d-33-40`（10×4）；`41–50 → d-41-50`（10×5）；`>50 → d-many`（自动列 + 纵向滚动，唯一允许滚动的情况）。
  - CSS：`.cpb-grid { flex:1 1 auto; min-height:0; display:grid; gap: clamp(8px, .65vw, 16px); padding: 2px; overflow: hidden; align-content: stretch; }`，各档 `grid-template-columns: repeat(X, minmax(0,1fr)); grid-template-rows: repeat(Y, minmax(0,1fr));`；`.cpb-card { height: auto; max-height: none; min-height: 0; overflow: hidden; }`。高密度档（`d-25-32` 起）：`.cpb-card { padding: clamp(6px, .45vw, 10px) clamp(8px, .5vw, 12px); gap: 3px; border-radius: clamp(10px, .7vw, 16px); }`，`.cpb-name { font-size: clamp(15px, 1.05vw, 22px); }`，`.cpb-growth { font-size: clamp(11px, .72vw, 14px); }`，`.cpb-level-badge { font-size: clamp(12px, .78vw, 16px); }`，`.cpb-card-stage { min-height: 0; flex: 1 1 auto; }`。
  - 验收：1920×1080、11 人：`.cpb-grid` `scrollHeight === clientHeight`，2 行 6+5，全部卡片在视口内；24 人（6×? 19–24 档 8×3）与 40 人（10×4）同样无滚动；430 宽允许纵向滚动、不得横向溢出。
- 卡片 `.cpb-card`：`--cpb-pet` 保留但只用于**宠物背后光晕与浅描边**：`border: 1px solid color-mix(in srgb, var(--cpb-pet, #E6DED2) 42%, var(--cp-border)); background: var(--cp-surface); box-shadow: var(--cp-shadow-xs);`；`.cpb-card-stage::before` 光晕（`position:absolute; inset: 8% 16%; border-radius:50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--cpb-pet, #E9E2FF) 60%, #fff), transparent 78%); z-index:0;`），`.cpb-pet-img { position:relative; z-index:1; }`；`.cpb-card.is-max { border-color: var(--cp-gold-border); background: linear-gradient(180deg, #FFFEFB 0%, var(--cp-gold-soft) 130%); box-shadow: 0 0 0 2px rgba(183,121,31,.14), var(--cp-shadow-xs); }`；满级在等级徽章旁新增 `.cpb-max-tag` 徽章文字“满级”（gold-soft/gold-ink），不只靠颜色。`.cpb-level-badge` 左上、白底 92%、hairline、color `--cp-primary-ink`（满级 gold-ink），`clamp(13px, .9vw, 18px)`/700；`.cpb-name` `clamp(20px, 1.45vw, 34px)`/700；进度条替换为 `GrowthLadder size="lg"`（满级 `tone="max"`），容器 `.cpb-progress-wrap` 全宽；`.cpb-growth` `clamp(13px, .82vw, 16px)`/500 secondary：`成长值 {g} · 距 Lv.{n+1} 还差 {r}`（满级 `成长值 {g} · 已满级`）；`.cpb-bubble` 保留（绿底白字文字 ≥16px/800 ok，或改 bubble 用深色文字 on success-soft? 保留白字但确保底为 `#157A45` 以上：用 `--cp-success-ink #136B41` 或渐变 `#1F9254→#136B41`）。
- 空态 `.cpb-empty`：图标 56px 圆角 16 背景 surface-muted；h2 22/700；p 14 secondary；新增 `返回总览` secondary 按钮（`navigate('/')`）+ 保留说明。
- 弹窗（`.cpb-modal-backdrop/.cpb-modal*` 保留类名，数值对齐）：overlay `rgba(24,20,42,.5)`；modal `width: min(420px,100%); padding: 24px; border-radius: var(--cp-radius-xl); box-shadow: var(--cp-shadow-lg); gap: 12px;` 图标 40px 圆角 10；h3 18/700；desc 13.5/1.6 secondary；PIN 输入高 52 圆角 10 边框 `--cp-border-control` focus 用 `--cp-focus-ring`；错误 12.5 danger-ink + 图标；按钮高 40 圆角 10：ghost=secondary 视觉，primary=primary-ink，退出确认的“仍要退出”用 danger；hint 12 muted 右对齐。
- 窄屏 ≤900/≤767：工具栏允许换行（`.cpb-toolbar { flex-wrap: wrap; }`，左右两组 `flex: 1 1 100%` 可折行；隐藏 `.cpb-clock-date/.cpb-last-refresh/.cpb-readonly` 规则保留）；`.cpb-grid` 不再用密度档：`grid-template-columns: repeat(2, minmax(0,1fr)); grid-template-rows: none; grid-auto-rows: minmax(150px, auto); overflow-y: auto; overflow-x: hidden;` 卡片 padding 8、name 18px、growth 13px 允许换行（`white-space: normal; line-height: 1.35;`），`.cpb-select { width: 100%; min-width: 0; }`，工具栏 `.cpb-left/.cpb-right` `min-width: 0; flex-wrap: wrap;`；固定在底部？不需要。验收：430 宽无横向溢出；“成长值 … 还差 …”完整可读（不出现省略号，截图 m430-board 的截断必须消失）。
- 独占范围：`features/board/BoardPage.tsx`、`board.css`；不改 `pets.ts`、`pin.ts`、`README.md` 与 store/core。z-index 统一用令牌：`.cpb-root` 用 `var(--cp-z-board)`，`.cpb-modal-backdrop` 用 `var(--cp-z-board-modal)`，工具栏/徽章/气泡内部层级保持。
- 不可破坏：只读无编辑入口、45s 轮询与 `visibilitychange` 暂停、手动刷新与上次刷新时间、时钟秒级更新、状态点（indexeddb/memory）、班级切换、全屏、退出/PIN/哈希约定、3s 自动隐藏 + `focus-within` 强制显示、成长气泡触发与文案、素材降级 emoji、`prefers-reduced-motion`。
- 独占文件：`features/board/*`（BoardPage.tsx、board.css；pets.ts/pin.ts/README.md 不改）。

### E.5 批量导入 Import（B · `features/import/ImportPage.tsx`、`PasteImportPanel.tsx`、`import.css`；**`pasteImport.ts` 不改**）

1. **P0 修复**：在 `PasteImportPanel.tsx`（或 `ImportPage.tsx`）顶部加 `import './import.css';`。验算：`.qi-textarea` computed `min-height: 200px`、`.qi-input` 有 40px 高与 1px 边框、`qi-preview-table` 表头有 `--cp-surface-muted` 背景。
2. **页头**：h2“批量导入”，描述“把 Excel 里「英文名 + 分数」两列粘贴进来，预览后一次记入当前班。”；删除 eyebrow；`.imp-page` max-width 继承 `--cp-content-max`（去掉 1180 限制）。
3. **三栏/两栏骨架**（改 `PasteImportPanel` 的 JSX 包裹层，不改逻辑）：桌面 ≥1024：`.qi-layout { display:grid; grid-template-columns: 300px minmax(0,1fr); gap: 16px; align-items:start; }`——左 `aside.qi-side` 放步骤 1 卡片（`position: sticky; top: 68px;`），右 `div.qi-main`（flex column gap 16）放步骤 2、3 卡片与完成态；≤1023 单列，步骤 1 回到最上方、roster 列表 `max-height: 156px`。
4. **步骤 1 卡**：`.qi-card { padding: 16px 18px; gap: 12px; border-radius: 14px; box-shadow: none; }`；标题 `.qi-step-chip` 22×22 圆 `background: var(--cp-primary-soft); color: var(--cp-primary-ink); font-size: 12px; font-weight:700`（不是实心紫）+ h3 16/600；描述 12.5 secondary 两行内（“只匹配当前班在读学生，不会跨班写入；没粘贴的学生保持不变。”）；select 用 `.qi-select`（同 `.cp-select` 视觉；保留 `.qi-input` 类名也可，样式统一 40px/radius 10/control 边框）；meta 小徽章（`.qi-pill` 改 radius 6、高 22、12px）；roster `.qi-roster { background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: 10px; padding: 10px; gap: 8px; }`；工具行：`复制英文名列` secondary sm（保留复制成功反馈 `.qi-copy-hint` success-ink 12px）与 1 行 hint 11.5 muted（鼠标悬停 title 放完整说明）；`.qi-roster-list { display:grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; max-height: 168px; overflow-y:auto; padding: 0; list-style:none; }`；`.qi-roster-item { background:#fff; border:1px solid var(--cp-border); border-radius: 6px; padding: 4px 8px; gap: 0; }` strong 13/600、span 11.5 muted ellipsis；去掉圆点列表样式。
5. **步骤 2 卡**：头部 h3；右上 `清空粘贴框` ghost sm（保留禁用条件）。`.qi-field` 用 D.4 标签规格（12.5/600 secondary）；textarea `.cp-textarea.is-code.qi-textarea`：`min-height: 200px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.65; border-color: var(--cp-border-control); resize: vertical; white-space: pre; overflow: auto; tab-size: 4;` placeholder 示例两行（`Ava\t+3` / `Ben\t-2`）与可接受分隔说明放 label hint 一行 12px muted：“每行「英文名 + 分数」，支持 Tab / 逗号 / 中文逗号 / 2 个以上空格；粘贴自 Excel 即可。”；下方 `.qi-grid-2` 改为 `.qi-meta-row { display:grid; grid-template-columns: minmax(0,1fr) 180px; gap: 12px; }`（≤560 单列）：课次/备注（带 `*`、100 字计数保留）与日期；`.qi-input` 40px/radius 10；hint 12px muted 各一行（保留“将作为批次标题显示”等关键含义，其余并入 title 或删重复句）；标题预览 `.qi-title-preview`：`background: var(--cp-surface-muted); border: 1px solid var(--cp-border); border-radius: 10px; padding: 8px 12px;` 标签 12 muted“将写入批次标题”，code 13 mono ink（不用紫色虚线框）。
6. **步骤 3 卡**：空态 `.qi-preview-empty`：`border: 1px dashed var(--cp-border-strong); background: #FBFAF7; border-radius: 10px; padding: 20px 16px; text-align:center; flex-direction: column; gap: 6px;` 图标 24 `--cp-text-muted`，strong 14/600，说明 12.5 secondary 两行内。
   - 有数据：`.qi-summary-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(136px, 1fr)); gap: 8px; }`（摘要块数量以现有 JSX 为准：匹配可导入、合计请求、实际生效、跳过 0 分、名单外/无效，以及有截断时出现的“被 0 截断”，共 5–6 块；不要删减字段）；`.qi-summary-item { background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: 10px; padding: 10px 12px; }` label 12 muted、strong 22/700 `font-num`、em 11.5 muted；`.is-primary { background: var(--cp-primary-soft); border-color: var(--cp-primary-border); }` strong primary-ink；`.is-warn { background: var(--cp-warning-soft); border-color: var(--cp-warning-border); }` strong warning-ink。跳过信息 `.qi-skip-line` 的 chips：高 22、radius 6、12px、bg surface-muted/warning-soft。
   - 预览表：`.qi-table-wrap.cp-table-wrap`；table 采用 D.7 表格规格（`.qi-table` 可直接并入 `.cp-table` 规则或复制 token 值）；数字列 `.is-num` 右对齐 `font-num`；姓名列 strong 13.5/600；`.qi-tag` 高 20、radius 6、11.5/600；截断行底色 warning-soft 55% 混白；`.qi-arrow` muted；tfoot 总结行 bg `--cp-bg-warm`。
   - 明细/问题区：info banner 用 `.cp-banner-info`；`.qi-problems` 三组：grid `repeat(auto-fit, minmax(230px,1fr))` gap 8；`.qi-problem-group { background:#FBFAF7; border:1px solid var(--cp-border); border-radius:10px; padding: 10px 12px; }` 左色条由 `border-left: 3px solid`（warn=warning、error=danger、neutral=border-strong）；h4 12.5/600（含条数）；ul max-height 150 scroll；`.qi-problem-line` 11.5px muted num `width:auto` 小 chip；`.qi-problem-raw` 12px mono ink；`.qi-problem-reason` 12px secondary。
   - 确认栏 `.qi-confirm-bar { border-top:1px solid var(--cp-border); padding-top: 12px; gap: 12px; }`；左侧 `.qi-confirm-info` 13px secondary（保留“将写入…请求…实际…；另有 n 行不会导入”）；右侧主按钮 `cp-btn cp-btn-primary cp-btn-lg qi-submit-btn`（min-width 190；disabled 时 `opacity:.5`，下方/左侧提示 12 muted 保留“粘贴内容并至少匹配到 1 名学生…”）；busy 时显示 `.qi-spinner` + “正在写入…”。
7. **完成态**：`.qi-done` 用 `cp-card` + `background: #F6FBF8; border-color: var(--cp-success-border); border-radius: 14px; padding: 16px 18px; gap: 12px;` 图标 40 圆 bg success-soft color success-ink；h3 16/700 ink（“批量导入成功：4 人，合计 −10，实际生效 +3”保持）；p 13 secondary；`.qi-done-actions` 按钮 sm：查看评价历史 secondary、继续导入下一课 primary、打开大屏 ghost accent。仍由上方的 `aria-live="polite"` 容器承载。
8. **窄屏 ≤640**：单列；`.qi-summary-grid` 2 列；预览表外层横向滚动（`.qi-table-wrap` 已有 overflow-x:auto，表格 min-width 660px 保持列不挤）；textarea min-height 160；`.qi-confirm-bar` 纵向、按钮全宽 44px；选项与提示不截断。
9. **独占范围与不可破坏**：只改 `features/import/ImportPage.tsx`、`PasteImportPanel.tsx`、`import.css`（`pasteImport.ts`、store/core、`PasteImportPanel` 中调用 store 的命令参数不改）。粘贴解析全部规则（Tab/逗号/中文逗号/2+空格/单空格保留英文名内空格/空行忽略/表头跳过/0 分跳过/重复整组作废/名单外/无效/超范围/截断）、只写当前班在读、批次标题与日期规则（空则当天）、单个批次写入与撤销、完成态按钮、演示入口、`aria-live`、按钮禁用/loading 条件、已有错误文案。

### E.6 评价历史 History（D2 · `features/history/HistoryPage.tsx`、`history.css`）

- **页头**：“评价历史”，描述“按批次核对加减分；展开看明细，必要时整批撤回。”；右侧 `导出 XLSX（n）` secondary sm（icon Download）。删除 eyebrow。
- **状态分流**：无任何批次且无筛选 → 只显示页头 + 一张 `.cp-card.cp-empty`（图标 44、标题“暂无记录”、说明 2 行、按钮 `去加减分` primary + `去批量导入` secondary）；有批次或筛选生效 → 筛选卡 + 列表；筛选后 0 条 → 列表位置 `.cp-empty`（“没有符合筛选条件的记录” + `清空筛选` secondary）。
- **筛选卡 `.cph-filters`**：`padding: 14px 16px; border-radius: 14px; gap: 10px;`；桌面两行：`.cph-filter-row` 行 1 `grid-template-columns: minmax(150px,1fr) minmax(128px,.82fr) minmax(128px,.82fr) minmax(220px,1.6fr); gap: 10px;` 行 2 `grid-template-columns: 150px 150px minmax(0,1fr) auto; align-items:end; gap: 10px;`（开始日期、结束日期、计数+展开全部）。标签 `.cph-field > span` 12px/600 secondary、`margin-bottom: 4px`；控件 `.cph-input/.cph-select` 高 40、radius 10、border `--cp-border-control`、bg #fff、focus ring 同 `.cp-input`；搜索 icon muted；日期 `color-scheme: light`；`.cph-filter-count` 12.5 muted，strong primary-ink `font-num`；`全部展开/全部收起` ghost accent sm。≤900 单列：班级/类型/状态/搜索各一行，日期两列并排（`1fr 1fr`），计数与展开一行；≤480 日期仍两列但高度 40（可接受）。
- **批次卡 `.cph-batch`**：`background:#fff; border:1px solid var(--cp-border); border-radius:14px; margin-bottom:10px; overflow:hidden;` 状态左条：active `box-shadow: inset 3px 0 0 var(--cp-success);` undone `inset 3px 0 0 #B8B2A6; background:#FBFAF7;` superseded `inset 3px 0 0 var(--cp-warning);`。头部 `.cph-batch-head`：`display:grid; grid-template-columns: minmax(0,1fr) auto; gap: 12px; padding: 12px 16px;`（≤700 单列，操作行放标题下）。
  - 左侧 `.cph-batch-toggle` 块级按钮，`text-align:left; background:none; border:none; padding:0; cursor:pointer; border-radius:8px;`：第一行徽章组（kind：手动 primary、粘贴导入/批量导入 info、更正 warning、旧反馈表导入 neutral；status：有效 success、已撤回 neutral、已更正 warning；截断数 warning）间距 6；第二行 `.cph-batch-title` 15/600 ink（已撤回仍 ink 但状态徽章+灰左条+灰底表达；superseded 标题 secondary）；第三行 `.cph-batch-meta` 12px muted flex wrap gap 4 10，图标 14 muted，数字 `font-num`，请求合计用 danger-ink/success-ink、实际合计同理；`.cph-meta-undone` 保持。`.cph-toggle-icon` 18px secondary。
  - 右侧 `.cph-batch-actions` 纵向右对齐：`撤回整批` secondary sm（含 RotateCcw 14；hover 变 danger 边框/字），禁用条件不变；`.cph-action-hint` 11.5 muted 右对齐。
- **展开详情 `.cph-batch-detail`**：`padding: 4px 16px 16px; border-top: 1px solid var(--cp-border); margin-top: 2px; gap: 10px;`。提示 `.cph-banner` 采用 banner tokens（warn=warning，muted=surface-muted）。明细标题 13/600 secondary + 图标 15。学生列表：`.cph-student-head`（桌面临时表头）`display:grid; grid-template-columns: minmax(150px,1fr) minmax(0,1.65fr) minmax(168px,auto); gap: 12px; padding: 8px 12px; background: var(--cp-surface-muted); border-radius: 8px; font-size: 12px; font-weight:600; color: var(--cp-text-secondary);`；`.cph-student` 同行网格 `padding: 10px 12px; border-top: 1px solid var(--cp-border); align-items:start;`；`.cph-stu-name strong` 13.5/600 + `.cph-stu-sub` 12 muted（学号/等级）；规则列：`.cph-rule-chips` 每规则一个 `.cph-rule-chip`（高 22、radius 6、bg primary-soft、color primary-ink、12/600、padding 0 8）+ `.cph-rule-pts` 700；**只在来源名与规则名不同时**在下方显示一行 11.5 muted“来源：{raw} · {source}”；原始请求与实际变化列：`.cph-stu-deltas` `font-num`，标签 11.5 muted、`请求 −3` → `实际 0`（实际值 600 ink，零为 muted，正 success-ink，负 danger-ink），`.cph-trim-badge` warning 徽章“已按 0 截断为 0”；`.cph-effect-list` 等原有备用明细保留 DOM（可折叠在 `<details>`，样式收进 12.5 secondary）。`.cph-source`（旧导入来源）`background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius:10px; padding:10px 12px;` dl 2 列，dt 11.5 muted、dd 13 ink；`.cph-name-chip` radius 6。
- **撤回弹窗**：改用 `Dialog size="md"`（标题“确认撤回整批”、warning 图标、说明段、`.cph-undo-list` 行、`.cph-modal-warning` 用 banner danger/warning、按钮 取消 secondary + `确认撤回` danger）。保留所有原句与数据；破坏性确认默认把焦点放在“取消”（调用方给取消按钮加 `data-autofocus`）。删除 `cph-modal-*` 样式。
- **窄屏 ≤767**：头部单列，操作行 `justify-content:flex-start`；`.cph-student-head` 隐藏；`.cph-student` 改两列（name + deltas 同行；规则/来源占满下一行）：`grid-template-columns: minmax(0,1fr) auto;` 规则块 `grid-column: 1 / -1`；批次 meta 保留 2 行内；导出按钮可全宽或保持右对齐。430 验收无横向溢出。
- **独占范围**：`features/history/HistoryPage.tsx`、`history.css`；不改 `historyModel.ts` 的筛选/汇总/撤回计算（如确需展示辅助函数，仅新增纯展示函数并在 PR 说明）；`exporters.ts` 导出结构不改。
- **不可破坏**：筛选逻辑与仅作用当前页、搜索匹配字段、日期范围、导出 XLSX（筛选后条数）、展开/收起与“全部展开/收起”文案、撤回整批按 `appliedDelta` 反向恢复、已更正/关联批次“查看历史”按钮、旧反馈表导入与更正记录的全部 DOM 字段（`.cph-source*/.cph-name-list/.cph-source-empty/.cph-relation*`）、空态按钮。

### E.7 学期归档 Archives（D3 · `features/term/ArchivesPage.tsx`、`ArchiveCard.tsx`、`NewTermWizard.tsx`、`Modal.tsx`、`term.css`）

- **页头**：“学期归档”，描述“管理当前学期与旧学期快照；开启新学期会先自动备份，再清零成长值并归档。”；无眉标。
- **当前学期卡 `.cp-term-current`**（替代 `.cp-term-hero` 渐变）：白卡 hairline 圆角 14 padding 20 24；`display:grid; grid-template-columns: minmax(0,1fr) 300px; gap: 24px;`。左列：徽章“当前学期” primary-soft/primary-ink + h2 学期名 24/700 + meta 13 secondary（开始日期 · 班级数 · 学生数 · 本学期批次数 含有效/全部）；统计行 `.cp-term-hero-stats` 改 4 列平面块（无盒无描边）：label 12 muted / strong 24/700 `font-num`，各列之间 1px 竖线；保留 4 项（在读学生 / 本学期批次 / 成长值合计 / 已归档学期）及各自小字说明（12 muted，两行内）。右列 `.cp-term-current-side`：`background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: 12px; padding: 14px 16px; display:flex; flex-direction:column; gap:10px;` 标题“开启新学期会做什么” 13/600 ink + 3 条 `.cp-term-facts`（12.5 secondary，图标 15 muted）：保留（班级/名单/宠物/规则/图片标注/成长曲线/显示设置）、清零（成长值→0 回 Lv.1）、归档（本学期批次与最终成长值）；主按钮 `开启新学期` primary 全宽（icon CalendarPlus/Rocket）；脚注 11.5 muted“操作前自动备份，可随时回滚”。**禁止紫色渐变、玻璃块、白色长条按钮**。≤900 单列、右列全宽；≤480 统计 2×2（竖线改横线或无）。
- **历史归档**：section head `历史归档` + `.cp-count`（共 n 个 · 按归档时间倒序）。空态：一张虚线平面块（`border:1px dashed var(--cp-border-strong); border-radius: 12px; padding: 20px; text-align:center; background:#FBFAF7;`）含 13 secondary 文案（“还没有学期归档。点击「开启新学期」后，当前学期的批次、最终成长值与规则快照会归档到这里。”改写为 1–2 行）+ `前往设置管理规则与备份` ghost accent sm；不再用 340px 大卡。
- **归档卡 `.cp-term-archive`**：白卡 hairline 圆角 14，无 hover 抬升；头部 padding 12 16；标题行：图标 32×32（surface-muted 圆角 8，primary-ink）+ 学期名 16/600 + 日期范围 12.5 muted；动作：`展开明细/收起` ghost sm、`导出`（保留现有导出按钮/菜单）secondary sm、`删除` danger-ghost sm；摘要行 `.cp-term-archive-summary`：chips（高 24、radius 6、bg surface-muted、12.5px：学生数/批次数/成长值合计 `.is-growth` primary-soft）+ note 11.5 muted。展开体 `border-top:1px solid var(--cp-border); padding: 12px 16px 16px;` 区块标题 13.5/600；`.cp-term-table` 套用 D.7 表格规格（th surface-muted、td padding 8 10、Lv 徽章、进度条 `.cp-progress` 6px 或阶梯）；批次列表 `.cp-term-batch` 行 border-top hairline、展开按钮 40px。≤767 头部换行、动作换行；表格包 `.cp-term-table-wrap`（overflow-x auto）。
- **新学期向导**：`TermModal` 改为内部渲染共享 `Dialog size="lg"`（API `open/title/subtitle/onClose/busy/footer/children` 不变，或 `NewTermWizard` 直接用 `Dialog`）；头部标题“开启新学期”+ 副标题“第 1/2 步 · 确认变更内容 / 第 2/2 步 · 填写新学期信息并确认”（改为 `Dialog description`）。
  - 第 1 步：`.cp-term-wizard-summary` 6 个摘要块 `grid-template-columns: repeat(3,minmax(0,1fr)); gap:8px;`（≤560 两列）：`background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius:10px; padding:10px 12px;` span 11.5 muted，strong 14/600 `font-num`（含“1 / 0”等）。`.cp-term-wizard-grid` 3 列 gap 8（≤768 单列）：`.cp-term-wizard-card` 白底 hairline radius 10 padding 12、顶部 3px 色条（keep success、reset warning、archive info；用 `border-top` 或 `::before`），header 图标 16 同色 ink + h4 13.5/600，ul 12.5/1.65 secondary，li 保留全部事实；code chip 用 surface-muted/ink 12px mono。`.cp-term-note`：info-soft + info-border + info-ink 12.5 radius 10。Footer：取消 secondary + `下一步：填写新学期信息` primary。
  - 第 2 步：表单 2 列（≤560 单列）：label 12.5/600 secondary；input 高 40 用 `.cp-input`；hint 12 muted 一行内；错误 12 danger-ink + 图标（`aria-invalid`）；`.cp-term-wizard-preview` surface-muted radius 10 12.5；`.cp-term-warning` warning banner；`.cp-term-ack` 全宽标签行：`display:flex; gap:10px; align-items:flex-start; padding: 10px 12px; border:1px solid var(--cp-border); border-radius:10px; min-height:44px; cursor:pointer;` checkbox 16 accent primary-ink，strong 13.5/600 “我已知晓成长值将清零，旧学期会归档”，补充说明 12 muted。Footer：上一步 secondary + `确认开启新学期` **danger solid**（仅当有效且勾选；disabled 用 opacity .5 的 danger，不是粉色渐变，不加阴影）；busy 显示 spinner + “正在归档…”。
- **独占范围**：`features/term/ArchivesPage.tsx`、`ArchiveCard.tsx`、`NewTermWizard.tsx`、`Modal.tsx`（薄封装）、`term.css`；不改 store/core 归档逻辑与导出结构。
- **不可破坏**：向导两步全部校验与字段默认值（新学期名、开始日期、勾选）、`before-term-reset` 备份与警告、归档卡导出 JSON/XLSX/删除（自动备份）、成长/批次/规则快照口径、空态按钮、Esc/遮罩/busy 禁用、keyboard 焦点圈闭。

### E.8 宠物图鉴 Pets（D1 · `features/pets/PetsPage.tsx`、`pets.css`、`PetPickerModal.tsx`）

- **页头**：h2 “宠物图鉴”（若担心文案测试，可保留“授权宠物图鉴”，但需与导航统一由 D1 决定并在 PR 说明）；描述一行：“素材包共 47 只宠物，每只 8 个成长阶段（Lv.1–Lv.8），学生等级 N 对应第 N 张图。”；统计徽章保留 3 个（47 只宠物 primary-soft / 376 张阶段图 neutral / 已获授权 · 本地打包 success）。删除 eyebrow。
- **工具条**：去掉整卡包裹；`.cp-pets-toolbar { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }` 搜索 `.cp-search-box { flex: 1 1 320px; max-width: 520px; }` 输入 40px radius 10；计数 13 muted（`aria-live` 保留）；删除重复的“清空筛选”按钮（字段内 X 保留）。
- **网格 `.cp-pets-grid`**：`grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 12px;`（1440 下 3 列）。卡 `.cp-pets-card`：`padding: 12px 14px 10px; gap: 10px; border-radius: 12px; border:1px solid var(--cp-border); box-shadow:none;` hover 仅 `border-color: var(--cp-border-strong)`，删除 translateY 与阴影。头 `.cp-pets-card-head`：emoji 底块 32×32 radius 8 font 18（不再缩放大圆角 40）；`.cp-pets-card-title h3` 15/600；`code` 11px mono muted 行内第二行；**删除 `.cp-pets-card-count`“8 阶段”徽章**（TSX 删除该 span）。阶段 `.cp-pets-stages { grid-template-columns: repeat(8,minmax(0,1fr)); gap: 4px; }`；`.cp-pets-stage .cp-pet { width:100%; aspect-ratio:1/1; max-width:none; border-radius:8px; background: var(--cp-surface-muted); border:1px solid var(--cp-border); }` hover 仅 `border-color: var(--cp-border-strong)`（不位移）；figcaption 11px/600 muted（不低于 11px）；可加 `content-visibility:auto; contain-intrinsic-size: 160px` 于卡片（可选）。
- **加载/错误/无结果**：骨架 6 卡沿用 `.is-skeleton` 结构，占位色改 `.cp-skeleton` 色值（中性暖灰，无紫色调）；错误态中性底；空结果紧凑 `.cp-empty`（图标 44、清空搜索 secondary）。`aria-busy`、`aria-live`、`role=alert` 保留。
- **授权说明 `.cp-pets-license`**：`background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius: 12px; padding: 12px 16px; gap: 10px;` 图标 32×32 radius 8 白底；文本 strong 13.5/600 ink（“素材来源与授权”），p 12.5/1.65 secondary；`LICENSE.md` 链接 secondary sm。
- **窄屏 ≤560**：单列卡；`.cp-pets-stages` 改 4 列（两行）保持图块约 72–84px；页面长度预计由 15383px 降至约 9000px（可接受，素材多）；搜索占满。
- **独占范围**：`features/pets/PetsPage.tsx`、`pets.css`、`PetPickerModal.tsx`（`PetImage.tsx`、`petsPack.ts`、`usePetPack.ts`、`index.ts` 仅在确有必要时小改，不得改缓存策略与降级链；`Dialog.tsx` 已是 Phase 0 再导出薄文件）。
- **不可破坏**：47 只 / 376 张全部展示、`loading="lazy"` + `decoding="async"`、`PetImage` 降级链与骨架、`aria-hidden`/alt、搜索算法（名称/id/emoji）、计数、错误重试、LICENSE 链接与 base 相对路径、`usePetPack` 缓存（不重复加载 376 图）。

### E.9 设置 Settings（D3 · `features/settings/SettingsPage.tsx` + 各 Section + `RuleEditorModal.tsx` + `Modal.tsx` + `settings.css`）

- **页头**：`.cp-set-header` 并入 `.cp-page-header` 规格：h2“设置”，描述一行“规则、成长曲线、大屏与显示、本机备份都即时保存在这台设备。”删除 eyebrow。5 个 tab 名称与顺序不变：加减分规则（badge `启用/总数`）、成长曲线、大屏与显示、数据与备份（badge `n 份备份`）、关于。**不设计任何云同步 UI**。
- **Tabs**：按 D.5 `.cp-set-tabs` 轨道式；保留 `role=tablist`、`aria-selected`、`aria-controls`、漫游 tabindex、方向键/Home/End；窄屏横向滚动。
- **A 加减分规则（`RulesSection`）**：
  - 顶栏：左标题 16/600 + 计数 12.5 muted（`共 15 条 · 启用 15 · 停用 0`）；右 `恢复默认规则库` secondary sm + `新建规则` primary sm。
  - 说明：紫色 banner 改为一行 `.cp-helper`（Info 14 muted）：“停用后规则不再出现在加减分操作台；历史批次仍保留当时的分值与规则名。删除有引用的自定义规则会自动改为停用。”
  - 分组：`.cp-set-rule-group` 间距 12；组头：`.cp-set-cat-dot` 8px 圆点（新 cat 色）+ h4 13/600 ink + `.cp-count`（7）；组体一张 `cp-card cp-card-flush` 列表（替代 7 张独立卡）：`.cp-set-rule { display:grid; grid-template-columns: minmax(0,1fr) auto auto auto; align-items:center; gap: 10px; min-height: 48px; padding: 6px 12px; border-top:1px solid var(--cp-border); border-radius: 0; box-shadow:none; }` 首行无上边框；hover `background:#FBFAF7`；`.is-archived` opacity .72。`.cp-set-rule-main`：名称 strong 14/600 ink（ellipsis 或换行不限，长名允许换行）+ 范围/手动信息移入元信息列。`.cp-set-rule-points`（若现有为徽章则沿用类名）：`+1` success-soft/success-ink、`−1` danger-soft/danger-ink、不可手动 neutral，高 22 radius 6 12/600；`.cp-set-rule-meta` 12px muted（`全部班级 · 排序 5`；**不显示 `rule.practice_full`**，将其放 `title`/详情）；`.cp-set-rule-id` 若需保留 id：11.5px mono muted 且仅在编辑弹窗显示。操作 `.cp-set-rule-actions`：上/下 `.cp-icon-btn cp-icon-btn-sm` 32（coarse 40）+ `编辑` ghost accent sm（icon 14 + 文案）+ `停用` ghost sm（危险悬停）；coarse 下文字按钮高 40。已停用规则单独折叠 `<details class="cp-set-archived">`（summary 13/600 secondary“已停用规则（n）”，行内提供 启用 / 删除）。≤1100 隐藏 meta 列（组头 caption 或省略）；≤767 行改两行：行 1 名称 + 分值徽章；行 2 元信息（12 muted）+ 操作按钮（≥40）。
  - 规则编辑弹窗（`RuleEditorModal` → `Dialog size="md"`）：表单 `.cp-form-grid` 2 列 gap 12；输入统一 `.cp-input/.cp-select`（40px/radius 10）；计分区 `.cp-set-fieldset`：`background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius:10px; padding:12px;` legend 12.5/600 secondary；checkbox `.cp-check` 行 40px；错误 12 danger-ink + 图标；footer 取消 secondary + 保存修改 primary；busy spinner。
- **B 成长曲线（`GrowthSection`）**：单卡 padding 20；卡头 h3 16/600“成长曲线（8 级）” + 12.5 muted 说明（“成长值所在区间决定等级，实时重算，不落库。当前生效：[0, 3, …]”）。表格 `.cp-table.cp-set-growth-table`：th [等级 / 累计成长值下限（阈值） / 本级所需增量 / 说明]，行高 48；`.cp-set-level-pill` 36×24 radius 6 12/700（1–7：primary-soft/primary-ink；Lv.8：gold-soft/gold-ink，不用金色渐变）；阈值 input 宽 96px 高 36（Lv.1 固定 0 文本）；增量 `.cp-badge neutral` `+5`；说明 12.5 muted；“从 Lv.3 需要 5 成长值”等说明保留但可精简为“Lv.2 → Lv.3”；错误行 `background: color-mix(in srgb, var(--cp-danger-soft) 45%, #fff)` + 行内错误 12 danger-ink。表尾操作行：`恢复默认 [0, 3, 8, 14, 21, 29, 37, 46]` secondary sm + `保存成长曲线` primary sm（dirty 才可用）+ 状态 12 muted。口径说明卡：h3 15/600 + 列表 12.5/1.65 secondary 两列（≥900）并保留全部校验规则；底部 `.cp-set-stat-row` 5 个平面块 `background: var(--cp-surface-muted); border-radius:10px; padding:10px 12px;` label 11.5 muted / strong 18/700 `font-num`（无描边盒）。
- **C 大屏与显示（`BoardSection`）**：三张卡 gap 12，padding 20；卡头 h3 15/600（icon 18 primary-ink）+ 12.5 muted 说明一行。轮询：控件行 `input 120px 高 40` + `秒` 13 muted + `保存轮询间隔` secondary sm；hint 12 muted。PIN：`.cp-set-pin-status` 改平面行（surface-muted radius 10 padding 10 12，无紫底）：状态徽章（已设置 success / 未设置 warning）+ 13 secondary 说明；按钮 `设置 PIN` / `修改 PIN` primary sm；`清除 PIN` danger-ghost sm；`PIN 哈希约定` details 保留，summary 13/600 secondary。显示名：`.cp-set-radio-grid` 3 列 gap 8（≤900 单列）：`.cp-set-radio-card { padding: 10px 12px; border:1px solid var(--cp-border); border-radius:10px; min-height: 44px; }` hover border-control；`.is-checked { border-color: var(--cp-primary-ink); background: var(--cp-primary-softer); box-shadow: inset 0 0 0 1px var(--cp-primary-ink); }` radio 16 accent primary-ink；标题 14/600，说明 12.5 muted，预览重命名示例 chip（white hairline radius 6 12.5）；`保存显示名模式` primary sm（禁用规则不变）。
- **D 数据与备份（`DataSection`）**：卡片顺序不变。① 完整快照 JSON：标题 + 12.5 muted 说明（更新为“本机快照，可用于换设备或手工备份”；不要出现云同步字样），按钮 `导出完整 JSON` primary、`导入 JSON…` secondary。② 导出 Excel：两行 `.cp-set-export-row` 改 `background: var(--cp-surface-muted); border:1px solid var(--cp-border); border-radius:10px; padding: 10px 12px;` 标题 14/600 + 说明 12.5 muted（两行内），按钮 secondary sm。③ 本机备份：头部 `刷新` secondary sm + `立即备份` secondary sm（保留禁用/busy）；空态条 `border:1px dashed var(--cp-border-strong); background:#FBFAF7; border-radius:10px; padding:12px 14px; color: var(--cp-text-muted); font-size:12.5px;`（纯文字提示，无紫底）；有备份时行高 44，时间 13/600 `font-num`、原因 12 muted、大小 12 muted、恢复 secondary sm、删除 danger-ghost sm。④ 危险区卡：`border-color: var(--cp-danger-border); background: #FFFAF9;` 标题 15/600 danger-ink（icon AlertTriangle）+ 说明 12.5 secondary + `清除本机数据…` `.cp-btn-danger`（保留确认弹窗，弹窗改用 Dialog）。
- **E 关于（`AboutSection`）**：信息卡（产品名 + version 徽章 + 技术栈 12.5 muted）；`.cp-set-kv` 保留 2 列栅格：dt 12 muted / dd 13.5 ink `font-num` 数字，行分隔 hairline（不使用浮起盒）；授权列表 `.cp-set-list` 12.5–13/1.7 secondary（圆点改小方块或 • 用 muted）；代码块 `.cp-set-code-block { background: var(--cp-surface-muted); color: var(--cp-text); border:1px solid var(--cp-border); border-radius:10px; padding:10px 12px; font-family: var(--cp-font-mono); font-size:12.5px; line-height:1.6; }` 两列并排 ≥900；底部说明改 `.cp-helper` 12px muted（无紫底 banner）；版本说明段保留但缩为 2 行内。
- **窄屏 ≤767**：页头描述两行内；tabs 横向滚动；所有卡片 padding 16；规则行两行式；表格外层横向滚动（成长曲线表 min-width 560px 包 `.cp-term-table-wrap` 类似容器）；数据按钮 wrap、coarse 下最小 40。
- **独占范围**：`features/settings/SettingsPage.tsx` 与各 Section、`RuleEditorModal.tsx`、`Modal.tsx`（薄封装）、`settings.css`；不改 `exporters.ts`、`ruleMeta.ts` 的数据与导出结构、store/core。
- **不可破坏**：规则新建/编辑/排序/停用/恢复默认/删除引用判定；成长曲线 8 项校验与保存/恢复默认；轮询 15–300 秒校验；PIN 设置/修改/清除与哈希；显示名 3 模式；JSON 导出（含 schemaVersion）/导入校验/备份恢复/删除备份/清除数据确认/Excel 两类导出；关于页版本、schema、计数、授权与文档说明；tab 键盘导航与 aria；不改 `exporters.ts` 的导出结构。

---

## F. 响应式与可达性

### F.1 断点与各页变化

统一以 `max-width` 媒体查询实现：`1439px`、`1199px`、`1023px`、`1023→900px`、`767px`、`640px`、`560px`、`480px`、`420px`。主断点五档：

| 档位 | 外壳 | 通用变化 |
| --- | --- | --- |
| ≥1440 | 侧栏 232px；内容 max 1240px 居中；`--cp-content-pad-x: 32px` | 多列网格全开；大屏按密度档满屏 |
| 1024–1439 | 1024–1199 侧栏 216px；内容流式，padding 24px | 总览统计 4 列；班级侧栏 236px（≥1180）否则横向班级条；加减分双列（≥1180 右 372 / 1040–1179 右 340）否则单列；设置规则表隐藏 meta（<1100）；看板宠物 2–3 列 |
| 768–1023 | 侧栏变 64px 图标轨道（隐藏文字、组标题、footer；链接保留 `title` 与 `aria-label`）；内容 padding 24px | 总览统计 2 列、班级卡 1–2 列；班级布局单列 + 班级条横滑；加减分单列、学生网格自动 3–4 列；看板工具条换行，卡片 2–3 列可纵向滚动；导入单列（参考清单限高 156px）；历史筛选两行/两列；设置 tabs 横滑；向导三卡可并排或单列；图鉴 2 列 |
| ≤767 | 顶栏 `.cp-mobile-bar` 56px sticky + 抽屉导航；`.cp-topbar` 静态面包屑行；内容 padding `12px 16px 40px`，gap 16 | 全部单列；按钮组可换行；表单 2 列在 ≤560 变 1 列；Dialog ≤560 变底部抽屉；Toast 底部全宽；表格统一进 `.cp-table-wrap` 横滑；看板 2 列网格纵向滚动；图鉴单列 |
| ≤480（验收 430） | 同上 | 总览统计 2 列（<380 才 1 列）；班级学生行两行式（~104–116px）；加减分学生网格 2 列（minmax(0,1fr)）；大屏卡片 2 列且文字换行；弹窗/padding 16；设置规则行两行式；图鉴阶段 4 列两行 |

**逐页窄屏要点**
- 总览：`.cp-ov-onboarding` 单列，演示数据盒在主按钮下方；`.cp-stat-grid` 430 下 2 列；简报卡动作换行且主按钮在前（全宽可选）；快捷入口 2 列（430：2 列，每卡 ~190px）或 1 列（<380）。
- 班级：班级条横滑（`flex:0 0 208px`）；列表行两行/三行式如上；弹窗全屏底部 sheet；批量粘贴预览表在弹窗内横向滚动（`.cp-bulk-preview { overflow-x:auto }`，`.cp-bulk-row { min-width: 520px }` 在 ≤560）。
- 加减分：学生网格 2 列；工具栏三行；规则面板在下方；Toast 不遮住“自定义分值”（全宽底部，可关闭）。
- 大屏：工具栏两行、下拉全宽；网格 2 列可滚动；文字不截断；退出按钮保持可见（工具栏隐藏时通过移动/触摸唤出）。
- 导入：单列；摘要 2 列；预览表横滑；确认栏纵向、按钮全宽 44px。
- 历史：筛选单列（日期并排 2 列）；批次头单列；学生明细两列式并隐藏表头；动作按钮左对齐。
- 归档：当前学期卡单列、统计 2×2；向导单列；归档卡动作换行、表格横滑。
- 图鉴：单列卡，阶段 4 列×2 行；搜索占满。
- 设置：tabs 横向滚动；规则行两行式；成长曲线表横滑；无线电卡单列；按钮 wrap。

### F.2 430px 无横向溢出的做法与验收

- 所有 flex/grid 子项加 `min-width: 0`（尤其是 `.cp-student-name`、`.cp-student-pet`、`.cph-stu-name`、`.qi-roster-item`、`.cpb-titles`）；长文本用 `overflow-wrap:anywhere` 或 ellipsis + `title`（操作按钮 aria-label 不截断）。不截断核心数字文案（成长值/还差/分值）。
- 表格不直接放在页面流里：必须包 `.cp-table-wrap / .qi-table-wrap / .cp-term-table-wrap`（`overflow-x:auto; max-width:100%`）；弹窗内宽表在弹窗内部横滑，不撑开弹窗。
- 横向滚动只允许出现在：设置 tabs 轨道、班级条、表格/弹窗预览表、代码块（`pre-wrap` 优先）；其他页面级 `scrollWidth > innerWidth` 一律视为缺陷。
- 验收脚本（临时目录，CDP/Playwright 任一，不提交）对 9 路由 × [1440×900, 1024×768, 768×1024, 430×932, 320×640] 断言 `document.documentElement.scrollWidth <= window.innerWidth`；大屏 430 另断言 `.cpb-root` 内无元素 `getBoundingClientRect().right > innerWidth + 1`（工具栏隐藏态除外）。
- 触控与 hover：`@media (hover: none), (pointer: coarse)` 下：`.cp-btn-sm/.cp-tab/.cp-toast-action/.cp-search-clear/.cp-icon-btn` 最小 44px；行内 hover 才出现的编辑/删除/上下移按钮必须常显；拖拽手柄在 coarse 下隐藏但上/下移按钮必须可用。桌面可点控件最小 36–40px，紧凑图标按钮 36px 且行高 ≥48px。
- 安全区：移动顶栏与底部弹窗、Toast 使用 `env(safe-area-inset-*)`。
- 回流测试：浏览器缩放 200%（等效 720px 宽）下的 9 路由不横向溢出、不遮挡；大屏不做 200% 缩放承诺（全屏展示场景）。

### F.3 可达性规格

- **键盘**：全站可 Tab 到达所有操作；顺序与视觉一致；跳转链接“跳到主要内容”首个可聚焦；抽屉/弹窗焦点圈闭、Esc 关闭、关闭后还原触发元素焦点（`Dialog` 已实现，抽屉照此实现）；设置 tabs 方向键/Home/End；班级排序提供上下移按钮（可键盘）；拖拽只是快捷方式；大屏工具栏隐藏时 Tab 聚焦其内元素需恢复可见（`focus-within` 保留，隐藏态不能 `visibility:hidden`）。
- **焦点样式**：统一 `:focus-visible { outline: 2px solid var(--cp-focus); outline-offset: 2px }`；输入类用 `box-shadow: var(--cp-focus-ring)` + 边框变 `--cp-primary-ink`；深色 Toast 内按钮用白色 2px outline；禁止 `outline:none` 无替代；固定顶栏/底部 sheet 不遮挡聚焦元素（`scroll-padding-top: 72px`）。
- **语义与 ARIA**：每页一个可见主标题（页内 `h2`；顶栏面包屑不再是 `h1`，若评审要求严格 h1 则由 D 系列统一把页头 h2 改 h1 并更新测试）；`main`、`nav[aria-label]`、`aside[aria-label]`、抽屉 `role=dialog aria-modal`；`.cp-tabs` 补 `role=tablist/tab/tabpanel` + `aria-selected`；图标按钮必须有 `aria-label`（保留现有），装饰图标 `aria-hidden`；新 `GrowthLadder` `aria-hidden`（文字 `Lv.N` 承载语义）；表单 label 关联、必填 `aria-required`、错误 `aria-invalid` + `aria-describedby`、错误摘要 `role=alert`；动态计数（筛选结果、导入汇总、图鉴匹配）保留 `aria-live="polite"`；不把交互按钮嵌套在 `aria-live` 文案内导致重复播报（Toast 文案与按钮分开即可）。
- **颜色之外**：+/− 同时用符号与绿/红；满级有“满级”文字与金线；截断有图标+“被 0 截断/已为 0”文字；状态徽章有文字；阶梯有 `Lv.N` 文本与“还差 n”；图表/焦点不单靠色相。
- **对比度**：正文 ≥4.5:1（tokens C.3 已核算）；大字/控件边界/图标 ≥3:1；hover/active 对比度高于静止；禁用态可不满足但需仍可辨识；Hero 取消后不再有半透明白字叠加。
- **动效**：`prefers-reduced-motion: reduce` 下禁用位移/缩放/循环动画：全局 `animation-duration:.01ms; animation-iteration-count:1; transition-duration:.01ms` 保留（global.css 末尾已有，扩展覆盖 `.cp-drawer/.cp-dialog/.cp-toast/.cp-ladder i::after`）；大屏气泡改为瞬时显示（`cpb-fade-in` 0.01ms）；spinner 可保留慢速（无障碍允许必要进度指示，但不可闪烁 >3Hz）。
- **文案与本地化**：`lang="zh-CN"` 保持；省略号统一 `…`；代码/ID 用 `translate="no"`（规则 id、命令）；数字与日期沿用现有格式化函数（`lib/format.ts`），不手拼。
- **表单与提示**：不拦截粘贴（导入页核心）；`spellCheck={false}` 于英文名/粘贴框/规则别名等；不自动聚焦移动端弹窗输入（保持 `data-autofocus` 仅桌面主输入或容器）；破坏性确认默认聚焦取消；带撤销的 Toast 停留 10s 且 hover/focus 暂停；`beforeunload`/路由离开提示保持现状不改。
- **可达性验收清单（每 Phase 1 模块自查）**：Tab 走完主流程（加一次分、撤回一次、导入一次、建一次新学期不提交）；Esc 关弹窗/抽屉并还原焦点；VoiceOver/Narrator 读一遍页面主标题与 Toast；Lighthouse Accessibility ≥95（本地 preview 构建）；对比度抽检用脚本或 DevTools；430 触控目标抽检。

---

## G. 实施拆分、文件归属与验收

### G.1 阶段与顺序

```
Phase 0（A，独占）──► Gate 0（typecheck/test/build + 9 路由截图回归）
        │
        ├─► B   : features/import/**                       （可最先并行，先修 P0）
        ├─► D1  : features/classes/** → features/scoring/** → features/pets/**
        ├─► D2  : features/board/**、features/history/**
        └─► D3  : features/overview/**、features/term/**、features/settings/**
Gate 1：各分支自测 + 截图 + 回归清单 → Lead 汇总 → Gate 2 全站走查（1920 大屏、1440、430）
```

- Phase 0 未合入前，Phase 1 不得开工（Phase 1 依赖 tokens、components.css、Dialog、GrowthLadder、AppLayout 外壳类名）。如果排期要求并行，A 先合入 `tokens.css` + `components.css` + `components/Dialog.tsx` + `components/GrowthLadder.tsx` 作为 `Phase 0a`，再改 `AppLayout` 作为 `Phase 0b`。
- 建议 D1 内部顺序：classes（改动最大、依赖全局 Dialog/Tabs）→ scoring → pets；每个子模块一个独立提交，便于回滚与截图对比。
- 各分支只改自己独占目录内的文件；对共享文件（`styles/**`、`components/**`、`routes.tsx`、`vite.config.ts`、`index.html`、`main.tsx`）的需求一律向 A/Lead 提，不自行修改。需要新共享原语（例如 `ConfirmDialog`、`DialogIcon`）由 A 在 `components.css`/`components/Dialog.tsx` 里加，并通知全员。

### G.2 共享文件独占清单

| 文件/目录 | Phase 0 所有者 | Phase 1 规则 |
| --- | --- | --- |
| `apps/web/src/styles/tokens.css` | A | 所有人只读，禁止页面私改 token |
| `apps/web/src/styles/global.css` | A | 只读；页面布局样式放各自 feature css |
| `apps/web/src/styles/components.css`（新） | A | 只读；需要新增变体走 A |
| `apps/web/src/main.tsx` | A（引入 components.css） | 只读 |
| `apps/web/src/components/AppLayout.tsx`、`components/Dialog.tsx`（新）、`components/GrowthLadder.tsx`（新）、`components/ToastProvider.tsx`、`components/LoadingScreen.tsx`、`components/PlaceholderPage.tsx` | A | 只读（`PlaceholderPage` 如无用可不动） |
| `apps/web/src/features/pets/Dialog.tsx` | A（改为再导出） | D1 不再维护 |
| `apps/web/src/features/classes/dialogs.tsx`、`scoring/*.tsx`、`pets/PetPickerModal.tsx` 中指向 Dialog 的 import 行 | A（仅改 import 路径） | 之后归各自 owner（D1） |
| `apps/web/src/features/pets/pets.css` 中共享原语段落（`.cp-input*` 等，见 D.12） | A（Phase 0 删除已迁走段落，仅此一次） | 之后整文件归 D1 |
| `apps/web/src/features/classes/classes.css` 中 `.cp-tabs/.cp-tab/.cp-icon-btn*` 段落 | A（同上） | 之后整文件归 D1 |
| `apps/web/src/app/routes.tsx`、`vite.config.ts`（仅 manifest 颜色 hex）、`index.html`（仅 theme-color / 可选 title 不变） | A | 只读；路由与标题不改 |
| `apps/web/src/features/import/{ImportPage.tsx,PasteImportPanel.tsx,import.css}` | — | B 独占（`pasteImport.ts` 任何人不得改） |
| `apps/web/src/features/classes/**`（除上表 A 的一次性段落） | — | D1 独占 |
| `apps/web/src/features/scoring/**` | — | D1 独占 |
| `apps/web/src/features/pets/**`（除 Dialog.tsx 与 A 删除的段落） | — | D1 独占 |
| `apps/web/src/features/board/**` | — | D2 独占 |
| `apps/web/src/features/history/**` | — | D2 独占（`historyModel.ts` 原则上不改） |
| `apps/web/src/features/overview/**`、`features/term/**`、`features/settings/**` | — | D3 独占（`exporters.ts` 不改） |
| `apps/web/src/store/**`、`db/**`、`lib/**`、`pwa/**`、`features/demo/**`、`features/import/pasteImport.ts`、`features/history/historyModel.ts`、`features/settings/exporters.ts`、`features/board/{pets,pin}.ts`、`features/classes/studentParse.ts` | 禁止修改 | 禁止修改 |
| `packages/core/**`、`fixtures/**`、`apps/web/public/pets/**`、`apps/web/tests/**` 业务断言、`README.md`、`docs/user-guide.md`、`docs/pets-sources.md` | 禁止修改 | 禁止修改（发现文档需更新只写进交付说明交 Lead/A） |
| `docs/ui-redesign-plan.md` | F（本文件） | 只读；执行中若规格需修订，写入 PR 说明并让 Lead 更新本文件 |

### G.3 验收标准

**Gate 0（Phase 0 完成）**
- `npm run typecheck`、`npm run build`（含 core）、`npm run test` 全绿；无新增依赖（`package.json`/lock 不改）。
- `styles/components.css` 被 `main.tsx` 引入且位于 global 之后；`pets.css`/`classes.css` 不再定义 `.cp-input*/.cp-dialog*/.cp-btn-danger/.cp-tabs/.cp-icon-btn*`（grep 为 0）；全仓 `transition: all` 为 0；`cp-eyebrow` 仅剩尚未改的页面（Phase 1 清零）。
- 9 路由在 1440/768/430 下可打开（import 在 B 合入前允许仍无样式，但需在 PR 中标注）；AppLayout 抽屉在 430 可开/关/Esc/焦点还原/滚动锁；`Dialog` 在 classes/scoring 既有弹窗中工作（Esc、遮罩、焦点圈闭）。
- tokens 对比度脚本复核通过（C.3）；`theme-color`/manifest 颜色与新 tokens 一致（若 A 决定改）。
- 产出：改动前后截图（1440×900 全 9 路由 + 430×932 顶栏/抽屉），存临时目录不提交。

**Gate 1（各 Phase 1 模块，逐项勾选）**
- 通用：`typecheck` + `build` + `npm test` 通过；相关 vitest 用例全绿；无外链请求（Network 面板仅 127.0.0.1 资源）；构建产物 preview 下 HashRouter 深链刷新可打开、`base './'` 生效（`dist/index.html` 资源为相对路径）；不上传/不提交截图。
- 通用视觉：该页无 `.cp-eyebrow`、无紫色渐变 Hero、无 hover 上浮的卡片、无紫调投影（grep + 截图）；标题/描述/按钮/输入/弹窗全部符合 D 节；主按钮每屏 ≤1；数字列 `tabular-nums`/`font-num`。
- 通用响应式：1440×900、1024×768、768×1024、430×932、320×640 无页面级横向溢出；430 点击目标抽检 ≥44px；触控下 hover 功能常显。
- 通用可达性：Tab 完成该页主流程；弹窗焦点圈闭/Esc/还原；`aria-live` 正常；对比度抽检通过；200% 缩放不溢出。
- B（导入）：CSS 已引入（computed 校验）；粘贴样例（正常/截断/0 分/重复/名单外/无效/表头/空行/带空格英文名）预览、问题分组、确认、完成态与原有逻辑一致；直接运行 `apps/web/tests/paste-import.test.ts` 通过且 `pasteImport.ts` 未改；1440 三卡布局与 430 单列截图通过。
- D1（classes/scoring/pets）：班级增删改恢复、批量粘贴、拖拽与上下移、跨班移动、宠物更换（含选择器搜索/随机）回归；加减分单人即时/多人确认/截断提示/撤销 Toast/自定义分值/管理规则回归；`classes/scoring` 弹窗全部切到共享 `Dialog`；图鉴 47×8 图可见、Network 中图片懒加载按需出现（首屏不请求全部 376 张）；图鉴搜索 0 结果/错误重试/授权链接可用；`pets.css` 只剩宠物相关规则。
- D2（board/history）：大屏 1920×1080 对 11 人 `scrollHeight === clientHeight` 且无横向溢出；临时造 24 人/40 人数据验证 d-19-24 / d-33-40 档无滚动；1366×768 与 430 可用；PIN/退出/全屏/刷新/自动轮询/气泡回归；历史筛选、展开、导出、撤回、旧导入来源区块回归；撤回弹窗迁移后角色/标题/按钮不变。
- D3（overview/term/settings）：总览空态与有数据两态、演示数据载入、切当前班、最近批次回归；归档当前学期卡、两步向导校验与开启新学期（可先导出备份验证）、归档卡展开/导出/删除（用演示数据在本地验证）回归；设置 5 标签（无云同步）、规则 CRUD/排序/停用/恢复默认、成长曲线校验/保存、轮询/PIN/显示名、JSON 导入导出/备份/清除确认回归；设置 tabs 键盘方向键可用。
- 截图交付：每模块提交 1440×900 有数据页、1920×1080 大屏（D2）、430×932 对应页、关键弹窗与 Toast；文件放 `C:\Users\Yong Liu\AppData\Local\Temp\opencode\design-audit\after\<module>\`，不进仓库。

**Gate 2（全站收尾）**
- 全仓 grep 验收：`cp-eyebrow` 0；`linear-gradient` 仅出现在 tokens 明确允许处（大屏氛围、满级卡、阶梯/光晕可改用纯色优先）；`border-radius: var(--cp-radius-pill)` 仅徽章/圆点/头像；feature css 无裸 hex（白/透明除外）；`transition: all` 0；`outline: none` 仅余有 `box-shadow` 焦点替代的输入/容器；`@media (prefers-reduced-motion` 覆盖新组件。
- 最终走查：9 路由 × 3 视口截图对照本文件 E 节逐项签字；核心 E2E 手测清单（载入演示 → 导入 → 历史撤回 → 加减分撤销 → 大屏 → 开启新学期 → 设置改规则 → 清除数据前取消）通过；性能：图鉴首屏不发 376 图请求，大屏 11 人一屏无滚动，无布局抖动（CLS 视觉检查）。

### G.4 禁止事项（违反即打回）

- 不新增任何依赖/UI 框架/图标库/字体包；不引外链字体、CDN、远程图片、在线统计。
- 不改业务逻辑、数据口径、store/db/core、命令名称与 payload、解析规则、导出字段、成长阈值语义、备份 schema、PIN 哈希、轮询默认值。
- 不改 `packages/**`、`fixtures/**`、`public/pets/**`、`tests/**` 既有断言、`README.md`、`docs/user-guide.md`、`docs/pets-sources.md`；不“顺手”删除或重命名页面导出的测试钩子/aria-label/按钮文案（除 E 节列出的精简）。
- 不破坏：HashRouter 与 `base './'` 相对资源；PWA 离线（不新增运行时外部请求，不改 workbox 预缓存/运行时缓存策略与 `pets/**` 排除规则）；376 张宠物图懒加载与降级链；大屏 1920×1080 一屏无滚动；导入解析与预览；旧导入批次历史兼容；数据只保存在本机（无云同步任何痕迹）。
- 不引入会阻断离线或需网络的 CSS 特性而不给回退：`color-mix()` 在 Chromium 111+/Edge 可用（Electron/现代浏览器范围内可接受），但**不得**让关键信息只在 `color-mix` 生效时可见；background 色同时给纯色回退。不使用未广泛支持的 CSS 新特性做布局骨架（`@scope`、锚点定位等不用）。
- 不提交临时脚本/截图/design-audit 目录；不 `git commit` 除自己范围外的文件；不 force push；发现其他模块文件有冲突或未预期改动，报告 Lead 而不是覆盖。
- 不大改业务用语：沿用“班级 / 学生 / 班级与学生 / 加减分 / 加减分操作台 / 批量导入 / 课堂大屏 / 评价历史 / 学期归档 / 宠物图鉴 / 设置 / 当前班 / 课次 / 撤回整批 / 撤销”；可精简的仅限 E 节点名的解释性长句。
- 不删除现有功能入口（包括总览 5 个快捷入口、弹窗内所有按钮、设置关于页内容），不把按钮隐藏到只有 hover 才可发现（键盘/触控必须可达）。

### G.5 需要 Lead 确认的决策点（不阻塞 Phase 0 先做）

1. **顶栏定位**：推荐改为“面包屑细条 + 本机保存状态”，页面 `h2` 为唯一主标题（保留原顶栏 label 文本与 `.cp-topbar` DOM，避免测试大面积改动）；备选：保留顶栏 `h1` 并删除页头 `h2`（改动更大、影响页面头按钮布局）→ 选前者。
2. **总览快捷入口**：推荐 5 项全部保留但压缩到文末为次要入口；备选：只保留“评价历史 / 新学期·归档”两项（更干净，但可能影响依赖链接文本的测试）。
3. **D1 工作量**：classes + scoring + pets 三个模块较大，建议拆为 D1a（classes + pets）与 D1b（scoring）并行，或明确 D1 串行优先 classes → scoring → pets；需 Lead 定是否增加一个代理。
4. **导入 P0 一行修复**：B 第一个提交必须包含 `import './import.css'`；若 B 未及时启动，是否授权 A 先提这一行 hotfix？推荐 B 处理，避免跨归属。
5. **PWA 主题色**：`index.html` `theme-color` 与 `vite.config.ts` manifest 的 `theme_color` 是否从 `#7C5CFC` 改为 `#5B3FD6`、`background_color` 改为 `#F7F4EF`（只改色值，不动 PWA 结构）→ 推荐改，由 A 在 Phase 0 执行。
6. **名称统一**：导航“宠物图鉴” vs 页内标题“授权宠物图鉴”、导航“加减分” vs 页内“加减分操作台”——推荐页内保留更完整的“加减分操作台”“授权宠物图鉴”或以导航名为主，由 Lead 选一种并同步 E.8/E.3。
7. **History/Term/Settings 弹窗迁移深度**：推荐全部迁移到共享 `Dialog`（保留原 `Modal` 文件为薄封装、保留测试可见标题/按钮）；若控风险，可先只改样式值不动 DOM（不推荐，会留下三套实现）。

---

## H. 附录

### H.1 关键页面线框（ASCII，桌面 1440）

**H.1.1 外壳（≥1024）**
```
┌────────────┬──────────────────────────────────────────────────────────────┐
│ ◉ 班级宠物  │ 班级宠物 / 总览                               ● 已保存到本机 │ 52px
│ 本地版      ├──────────────────────────────────────────────────────────────┤
│ 教学        │  总览                                         [次要动作]      │
│ ▍总览       │  当前学期一览：班级概况、最近批次与常用入口。                  │
│  班级与学生 │                                                              │
│  加减分     │  ┌────────────────────────────────────────────────────────┐  │
│  课堂大屏   │  │ [当前班] E4 睿学WX7（演示）  当前学期「X」·开始于…     │  │
│  批量导入   │  │ 11 名学生 · 平均成长值 0.3 · 满级 0 人  [去加减分][大屏]│  │
│  评价历史   │  │ ────────────────────────────────────────────────────── │  │
│  学期归档   │  │ 规则 15/15 启用 · 成长曲线 8 级 · 满分线 46 · 数据仅本机 │  │
│ 系统        │  └────────────────────────────────────────────────────────┘  │
│  宠物图鉴   │  ┌────────┐┌────────┐┌────────┐┌────────┐                      │
│  设置       │  │当前学期││班级/生 ││成长合计││满级人数│   28px num / 12.5  │
│             │  └────────┘└────────┘└────────┘└────────┘                      │
│ ─────────   │  班级概览                              管理班级与学生 →      │
│ ● 仅保存在本机│  ┌──────────────────┐  ┌──────────────────┐                │
│ 最近备份 10份│  │▍E4 睿学WX7 [当前班]│  │ 其它班           │                │
└────────────┴──┤ 11人 0.3 3 0      │  │ …                │                │
                │ ▁▁▁▁▁▁▁▁ (6px条)  │  └──────────────────┘                │
                │ 平均0.3/满级46 [去加减分]│                                   │
                └──────────────────┘                                       │
                最近批次                                         查看全部 → │
                ┌────────────────────────────────────────────────────────┐ │
                │ [手动][有效] 标题            +3   [有效]                 │ │
                │ 班级 · 时间 · 人数                                       │ │
                └────────────────────────────────────────────────────────┘ │
                快捷入口（次要，紧凑横条，5 项）                               │
```

**H.1.2 班级与学生（学生行解剖，≥1180）**
```
班级 1         ┌ E4 睿学WX7（演示） 11 名在读   [＋ 添加学生][批量粘贴][去加减分] ┐
┌───────────┐  │ 🔍 搜索英文名、中文名、学号或宠物名                              │
│· E4 睿学WX7│  ├────────────────────────────────────────────────────────────────┤
│  11人·当前班│  │ □  排序       学生          宠物(点击更换)  等级/成长值        操作│
│  ✎  🗑     │  │ □ ⠿ 1 ↑↓  Ava             (img) 羊驼      Lv.1 ▮▮▮▮▮▮▮▮  ✎ ⇄ 🗑 │
│           │  │           安然 · 学号 01                成长值 0 · 再 +3 升级     │
│ 拖到其它班级│  │ □ ⠿ 2 ↑↓  Ben             (img) 柯尔鸭    Lv.1 ▮▮▮▮▮▮▮▮  ✎ ⇄ 🗑 │
│ 可跨班移动 │  │           贝宁                          成长值 0 · 再 +3 升级     │
│           │  │ ...（行高 56px，hover 才显示 ↑↓ 与图标底）                       │
└───────────┘  └────────────────────────────────────────────────────────────────┘
```

**H.1.3 加减分（≥1180）**
```
页头：加减分操作台 …                                       [打开大屏]
┌─ 工具栏卡 ─────────────────────────┐   ┌─ 规则（sticky 372px）─────────────┐
│ 班级 [E4 睿学WX7 ▾] [🔍 搜索…     ] │   │ 规则                管理规则 →   │
│ 已选 2 / 11 人  [全选(11)] [清空]  │   │ 将应用到：Ava、Ben               │
└─────────────────────────────────────┘   │ ● 学习类指标                  (6) │
┌学生卡┐┌学生卡┐┌学生卡┐┌学生卡┐          │ ┌──────────────┐┌──────────────┐│
│Lv.1 ○││Lv.1 ✓││Lv.1 ○││Lv.1 ○│          │ │▎单词默写…  +1││▎不规则…   +1││
│(pet) ││(pet) ││(pet) ││(pet) │          │ └──────────────┘└──────────────┘│
│ Ava  ││ Ben  ││ Cara ││ Drew │  每卡:    │   白底 + 左 3px 语义条 + 浅色分值  │
│安然  ││贝宁  ││晨星  ││丁一  │  Lv 徽章  │ ● 行为类指标                  (7) │
│Lv.1 0││Lv.1 0││…     ││…     │  + 阶梯   │ ...                              │
│▮▮▮▮▮││▮▮▮▮▮││      ││      │  + 还差 n │ ─────────────────────────────────│
│再+3  ││再+3  ││      ││      │           │ [＋ 自定义分值]（secondary 全宽）  │
└──────┘└──────┘└──────┘└──────┘          └───────────────────────────────────┘
```

**H.1.4 批量导入（≥1024）**
```
批量导入：把 Excel 里「英文名 + 分数」两列粘贴进来，预览后一次记入当前班。
┌─ ① 班级与名单 (300px, sticky) ─┐  ┌─ ② 粘贴并填写课次 ─────────────────────────┐
│ 班级 [E4 睿学WX7（演示） ▾]    │  │ 粘贴区（每行：姓名 + 分数）      [清空]     │
│ [E4…] [当前学期：当前学期]      │  │ ┌────────────────────────────────────────┐ │
│ [复制英文名列] 复制后可贴到Excel │  │ │ Ava    +3                              │ │
│ ┌ Ava 安然 ┐┌ Ben 贝宁 ┐       │  │ │ Ben    -2                              │ │
│ ┌ Cara 晨星┐┌ Drew 丁一┐  max168 │  │ └────────────────────────────────────────┘ │
│ └ …（网格，滚动）… ────────────┘  │  │ 课次/备注* [批量加分          ] 日期[2026-12-31]│
└────────────────────────────────┘  │ 将写入批次标题  `批量加分（2026-12-31）`        │
                                    └────────────────────────────────────────────┘
                                    ┌─ ③ 预览并确认 ─────────────────────────────┐
                                    │ [匹配可导入4人][合计请求−10][实际生效+3][跳过0分0人][名单外/无效6行][被0截断2人]│
                                    │ 行 英文名 中文名 分数 成长值 前→后 等级 说明   │
                                    │ 2  Ben  贝宁   −3   0→0  Lv.1→Lv.1  ⚠被0截断  │
                                    │ …（表头底色 surface-muted，数字右对齐）        │
                                    │ 问题行：[重复行 2] [名单外 1] [无效行 3]        │
                                    │ 将写入 4 名学生…（请求 −10 / 实际 +3） [确认导入 4 人]│
                                    └────────────────────────────────────────────┘
```

**H.1.5 课堂大屏（1920×1080，11 人 d-7-12）**
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◉ E4 睿学WX7（演示）   23:18:09  ● 本机数据·自动刷新 [班级▾][刷新][全屏][退出] │ 56px 工具栏，3s 自动淡出
│   当前学期 · 只读展示    2026-12-31 周四                                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ ┌───────────────┐┌───────────────┐┌───────────────┐┌───────────────┐ …6 列×2行│
│ │Lv.1       满级││Lv.1          ││Lv.1          ││Lv.1          │ 卡片：       │
│ │   ◯ 柔光      ││              ││              ││              │ 白底 hairline │
│ │   (宠物图)    ││   (pet)      ││   (pet)      ││   (pet)      │ 宠物后光晕    │
│ │     Ava       ││    Ben       ││    Cara      ││    Drew      │ 姓名 700      │
│ │ ▮▮▮▮▮▮▮▮     ││ ▮▮▮▮▮▮▮▮     ││ ▮▮▮▮▮▮▮▮     ││ ▮▮▮▮▮▮▮▮     │ 阶梯 lg       │
│ │成长值 0·距Lv.2││成长值 0·距Lv.2││…             ││…             │ 13–16px 不截断 │
│ └───────────────┘└───────────────┘└───────────────┘└───────────────┘           │
│ （第二行 5 张，grid 6×2 均分剩余高度；无滚动条）                                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

**H.1.6 设置 · 加减分规则（≥1100）**
```
设置
规则、成长曲线、大屏与显示、本机备份都即时保存在这台设备。
┌ 加减分规则 15/15 ┐ 成长曲线 │ 大屏与显示 │ 数据与备份 │ 关于        （轨道式 tabs）
加减分规则  共 15 条 · 启用 15 · 停用 0          [恢复默认规则库][＋ 新建规则]
ⓘ 停用后规则不再出现在加减分操作台；历史批次仍保留当时的分值与规则名。
● 学习类指标 (7)
┌──────────────────────────────────────────────────────────────────────────┐
│ 单词默写不合格        [−1]    全部班级 · 排序 2      ↑ ↓  ✎ 编辑   停用    │ 48px
│ 打卡全勤              [+1]    全部班级 · 排序 6      ↑ ↓  ✎ 编辑   停用    │
│ …（组内一张白卡 + 发丝线，无 15 张独立卡）                                    │
└──────────────────────────────────────────────────────────────────────────┘
● 行为类指标 (7)  …      ● 健康类指标 (1) …      ▸ 已停用规则 (0)
```

**H.1.7 移动端外壳（≤767，430）**
```
┌────────────────────────────────┐
│ ◉ 班级宠物                 ☰  │ 56px sticky mobile bar
├────────────────────────────────┤
│ 班级宠物 / 总览                  │ 静态面包屑（无 sticky）
│ 总览                            │
│ 当前学期一览…                    │
│ ┌ 简报卡（单列） ──────────────┐ │
│ │ [当前班] E4 睿学WX7（演示）  │ │
│ │ 11 名学生 · 平均 0.3        │ │
│ │ [去加减分][打开大屏][批量导入]│ │
│ └─────────────────────────────┘ │
│ ┌ 统计 2×2 ─┐┌──────────────┐  │
└────────────────────────────────┘
☰ 打开 → 右侧抽屉（宽 min(300px,84vw)）：品牌头 + 教学 7 项 + 系统 2 项，44px 行高，遮罩，Esc/焦点圈闭
```

### H.2 Token 速查表（编码时直接查）

| 用途 | 变量 | 值 |
| --- | --- | --- |
| 页面底色 | `--cp-bg` | `#F7F4EF`（旧暖白 `--cp-bg-warm #FFF9F2`） |
| 卡片/表面 | `--cp-surface` / `--cp-surface-muted` / `--cp-surface-sunken` | `#FFFFFF` / `#F3EFE8` / `#ECE6DC` |
| 发丝线 / 控件边界 | `--cp-border` / `--cp-border-strong` / `--cp-border-control` | `#E6DED2` / `#CFC4B5` / `#8C8275` |
| 正文 / 次要 / 辅助 / 占位 | `--cp-text` / `--cp-text-secondary` / `--cp-text-muted` / `--cp-text-placeholder` | `#1E1B2E` / `#57526A` / `#6E6880` / `#8B8497` |
| 品牌 / 主操作墨色 | `--cp-primary` / `--cp-primary-ink` / `--cp-primary-ink-hover` | `#7C5CFC` / `#5B3FD6` / `#4F35C8` |
| 主色浅底 | `--cp-primary-soft` / `--cp-primary-softer` / `--cp-primary-border` | `#F1EDFF` / `#F8F6FF` / `#D6C9FF` |
| 粉点缀（非文字） | `--cp-accent` / `--cp-accent-soft` | `#FF7AB6` / `#FFEAF3` |
| 成功 / 加分 | `--cp-success` / `--cp-success-ink` / `--cp-success-soft` / `--cp-success-border` | `#1F9254` / `#136B41` / `#E6F5EC` / `#B7E2C8` |
| 警告 / 截断 / 满级 | `--cp-warning*` / `--cp-gold*` | `#D98A0B` / `#8A4B06` / `#FDF1DC` / `#F0D29B`；`#B7791F` / `#8A5A0B` / `#FFF4DA` / `#EFD08E` |
| 危险 / 扣分 / 不可逆 | `--cp-danger*` | `#B3261E` / `#B3261E` / `#FDECEA` / `#F3C0BB`；hover `#991B18` |
| 信息 / 导入 / 学习类 | `--cp-info*` | `#2F6FEB` / `#1A5FBF` / `#E9F1FD` / `#BBD5F8` |
| 行为 / 健康 / 自定义类 | `--cp-cat-*` | `#9A5B06` / `#136B41` / `#57526A`（各配 `-soft`） |
| 焦点 | `--cp-focus` / `--cp-focus-ring` | `#5B3FD6` / `0 0 0 3px rgba(91,63,214,.24)` |
| 圆角 | `xs/sm/md/lg/xl/pill` | `6 / 8 / 10 / 14 / 20 / 999 px` |
| 阴影 | `xs/sm/md/lg/pop` | 仅浮层；卡片零阴影；`--cp-shadow-pop: 0 12px 32px -8px rgba(30,27,46,.22)` |
| 间距 | `--cp-space-1..9` | `4 8 12 16 20 24 32 40 56` |
| 字号 | `xs..4xl` | `12 13 14 16 18 22 28 34 px`；行高 `1.25/1.4/1.55/1.7` |
| 字重 | regular/medium/semibold/bold | `400 / 500 / 600 / 700`（不用 800） |
| 字体 | `--cp-font-sans` / `--cp-font-num` / `--cp-font-mono` | 系统栈 / Bahnschrift→Segoe UI / Cascadia Mono→Consolas |
| 尺寸 | 控件 / 触摸 / 侧栏 / 轨 / 顶栏 / 移动栏 / 内容 | `40 / 44 / 232 / 64 / 52 / 56 / 1240 px` |
| 动效 | `--cp-transition-fast` / `--cp-transition` | `120ms` / `180ms` `cubic-bezier(0.2,0,0,1)`；spring 仅庆祝 |
| 层级 | sticky / nav-mobile / drawer / backdrop / dialog / toast / board / board-modal / pwa | `20 / 60 / 500 / 900 / 1000 / 1100 / 100 / 1150 / 1200` |

### H.3 文件映射清单（要改哪些文件、归谁）

| 文件 | 所有者 | 改动摘要 |
| --- | --- | --- |
| `apps/web/src/styles/tokens.css` | A | 按 C.2 重写；保留旧变量名兼容 |
| `apps/web/src/styles/global.css` | A | reset/base、焦点、选中、滚动条、skip link、外壳（桌面/轨道/移动顶栏/抽屉）、动效降级；删除旧 `cp-hero`/`cp-quick`/`cp-stat`/`cp-eyebrow` 旧样式与粉紫径向背景 |
| `apps/web/src/styles/components.css`（新） | A | 按 D 节全部共享组件；`main.tsx` 在 global 后引入 |
| `apps/web/src/main.tsx` | A | 增加 `import './styles/components.css';` |
| `apps/web/src/components/AppLayout.tsx` | A | 顶栏面包屑 + 本机状态；移动顶栏 + 抽屉（状态、焦点、Esc、锁滚动）；skip link；侧栏 footer 精简 |
| `apps/web/src/components/Dialog.tsx`（新，来自 `features/pets/Dialog.tsx`） | A | API 不变；样式迁 components.css；`features/pets/Dialog.tsx` 改再导出 |
| `apps/web/src/components/GrowthLadder.tsx`（新） | A | 8 段阶梯组件（见 D.8） |
| `apps/web/src/components/ToastProvider.tsx` | A | 暂停计时（hover/focus）、最多 3 条、撤销按钮 aria-label（接口不变） |
| `apps/web/src/components/LoadingScreen.tsx` | A | 新品牌样式，去 pulse 或 reduced-motion 关闭 |
| `apps/web/src/features/pets/pets.css` | A（删共享段）→ D1 | A 删除已迁走的 `.cp-input*/.cp-field*/.cp-form-*/.cp-btn-danger/.cp-name-chip*/.cp-search-*/.cp-dialog*` 段落；D1 改宠物图/选择器/图鉴样式 |
| `apps/web/src/features/classes/classes.css` | A（删共享段）→ D1 | A 删除 `.cp-tabs/.cp-tab*/.cp-icon-btn*` 段落；D1 按 E.2 重写页面样式 |
| `apps/web/src/features/classes/ClassesPage.tsx`、`dialogs.tsx` | D1 | E.2：页头、列表行、批量条、删除面板、弹窗改用 Dialog、文案精简 |
| `apps/web/src/features/scoring/ScoringPage.tsx`、`CustomScoreDialog.tsx`、`ScorePreviewList.tsx`、`scoring.css` | D1 | E.3：降饱和规则按钮、卡片信息减层、工具栏两行、确认主按钮、Toast 场景 |
| `apps/web/src/features/pets/PetsPage.tsx`、`PetPickerModal.tsx`、`pets.css` | D1 | E.8 + 选择器样式；删除“8 阶段”徽章、3 列紧凑卡、懒加载不变 |
| `apps/web/src/features/board/BoardPage.tsx`、`board.css` | D2 | E.4：density 分档、卡片白底光晕、阶梯、满级文字、工具栏收敛、弹窗对齐、430 适配 |
| `apps/web/src/features/history/HistoryPage.tsx`、`history.css` | D2 | E.6：筛选两行、批次卡、明细去重、空态分流、撤回弹窗迁移 Dialog、旧导入区块保留 |
| `apps/web/src/features/overview/OverviewPage.tsx`、`overview.css` | D3 | E.1：空态精简、简报卡替 Hero、班级卡/统计/最近批次/快捷入口重排 |
| `apps/web/src/features/term/ArchivesPage.tsx`、`ArchiveCard.tsx`、`NewTermWizard.tsx`、`Modal.tsx`、`term.css` | D3 | E.7：当前学期卡替 Hero、归档卡、向导套 Dialog、空态、窄屏 |
| `apps/web/src/features/settings/SettingsPage.tsx`、`RulesSection.tsx`、`GrowthSection.tsx`、`BoardSection.tsx`、`DataSection.tsx`、`AboutSection.tsx`、`RuleEditorModal.tsx`、`Modal.tsx`、`settings.css` | D3 | E.9：5 标签、规则列表紧凑化、成长表/口径、三卡对齐、数据区、关于去深色块、弹窗迁移 |
| `apps/web/src/features/import/ImportPage.tsx`、`PasteImportPanel.tsx`、`import.css` | B | E.5：**加 import**、两栏布局、参考清单网格、textarea/表单/摘要/表格/问题组/确认栏/完成态 |
| `apps/web/src/app/routes.tsx` | 不改 | 路由、label、description 保持（如需微调 description 由 A 统一提） |
| `apps/web/index.html`（theme-color）、`apps/web/vite.config.ts`（manifest 两处颜色） | A（可选，Lead 决策 5） | 只改颜色 hex，不碰 base/PWA 结构 |
| `packages/core/**`、`apps/web/src/store/**`、`db/**`、`lib/**`、`pwa/**`、`features/demo/**`、`features/import/pasteImport.ts`、`features/history/historyModel.ts`、`features/settings/exporters.ts`、`features/board/{pets,pin}.ts`、`features/classes/studentParse.ts`、`apps/web/public/pets/**`、`fixtures/**`、`tests/**` | 禁止修改 | — |

### H.4 审计截图索引（临时目录，不提交）

`C:\Users\Yong Liu\AppData\Local\Temp\opencode\design-audit\shots\`（脚本同目录 `s1-empty.mjs` … `s9-wizard.mjs`、`lib.mjs`）：`empty-*.png`（9 路由空态 + 总览整页）、`demo-*.png`（演示数据后各页 + 整页）、`import-preview-top/mid/bottom.png`、`import-done*.png`、`history-populated*.png`、`history-expanded-full.png`、`history-undo-confirm.png`、`scoring-selected-1.png`、`scoring-toast-undo.png`、`scoring-confirm-preview.png`、`scoring-custom-dialog.png`、`classes-*.png`、`modal-rule-edit.png`、`modal-newterm-step1.png`、`wizard-step2.png`、`board-1920.png`、`board-1366.png`、`board-exit-confirm.png`、`settings-*.png`（5 标签 + 整页）、`m430-*.png`（9 路由）、`t768-*.png`（4 路由）。Phase 1 完成后按 G.3 在 `after/` 目录输出对照截图。

---

*计划结束。执行中若发现本文件与实际代码不一致（例如 A 的云同步移除改变了某文件行号），以“不改业务逻辑、保留 DOM 语义与文案、按 E 节视觉规格落地”为原则，在 PR 中记录差异并通知 Lead。*

