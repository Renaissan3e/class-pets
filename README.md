# 班级宠物 · 成长乐园（Class Pets）

> 给英语老师自用的**班级积分宠物养成网站（纯本地加分统计工具）**：自定义规则加减分、**粘贴「英文名 + 分数」两列快速批量加分**、8 级成长曲线 + 每只 8 阶段宠物、学期一键归档。数据只保存在当前浏览器（无账号、无服务器、无云同步），可安装为 PWA 离线使用。

当前为**纯本地加分统计工具**：核心领域、全部业务页面、批量导入（粘贴「英文名 + 分数」）、PWA 壳均已完成并可离线运行；数据只保存在当前浏览器，换设备通过导出 / 导入 JSON 迁移。旧版本曾提供的反馈表导入入口已移除，旧数据中的历史导入 / 更正批次仍可查看与撤回。

> 教师使用手册见 `docs/user-guide.md`。

| 项目 | 说明 |
| --- | --- |
| 前端 | React 19 + Vite 8 + TypeScript 5.9 + React Router 7（HashRouter）+ Zustand + Dexie（IndexedDB） |
| 领域核心 | `@class-pets/core`：纯 TypeScript 纯函数（命令、通用规则库 + 班级独立规则库模型、批次记账与撤回、zod 校验），无 DOM/IO 依赖 |
| 样式 | plain CSS + 设计令牌 v2（暖纸底 `#F7F4EF`、墨紫主操作 `#5B3FD6`、品牌紫 `#7C5CFC` 仅图形；`styles/components.css` 共享原语；无外链字体/CSS 框架） |
| 批量导入 | 粘贴「英文名 + 分数」（唯一导入入口，纯函数解析 / 匹配 / 预览，`score.batch` 一次原子落账） |
| PWA | vite-plugin-pwa 2（Workbox `generateSW`，`registerType: 'prompt'`：不自动刷新，提示后手动更新） |
| 测试 | Vitest（核心 9 文件 163 用例 + web 4 文件 43 用例） |

---

## 1. 纯本地范围

**已交付并可用**

- 班级与学生：建班/改名/删除（有学生的班级归档并软删学生）、单个添加与批量粘贴、英文名班内唯一、排序/跨班移动、软删/恢复、宠物选择与批量随机分配。
- 加减分与规则库：**通用规则库（默认 15 条，全部可手动加减分，含「练习满分」+1）+ 每班独立规则库**。新建班级自动带入通用库中可手动加减分的规则（默认 15 条）；旧快照 / 旧备份 / 归档加载时自动迁移到规则模型 v4（旧版升级为「通用库 + 班级副本」并启用「练习满分」；上一版 v3 补回被误删的「练习满分」通用规则与在用班级副本，旧班级专属规则、已有编辑与历史批次保留）。加减分页规则面板只显示本班规则库中可手动加减分的规则；右上角「管理规则」打开「管理本班规则」弹窗（共享 Dialog，窄屏底部 sheet）：可从通用规则库勾选加入 / 取消勾选移除、编辑（名称 / 分类 / 方向与分值 / 别名，仅影响本班）、上移下移、移除、恢复规则库默认、前往通用规则库；标「已自定义 / 本班专属」。自定义规则仍可在编辑弹窗取消「允许手动加减分」设为不可手动（不进入规则面板与班级选用列表，但仍保留在规则库中）。自定义分值（−50..+50）、手动批次、Toast 撤销（10 秒）、扣分 0 下限截断与降级提示不变（详见 6.2）。
- **批量导入（`#/import`，唯一导入入口）**：在 Excel 用函数算好每次课后每个孩子的得分，复制「英文名 + 分数」两列粘贴进来 → 实时预览（匹配 / 名单外 / 无效 / 重复 / 0 分跳过 / 0 下限截断 / 等级变化）→ 填写课次与日期 → 确认生成**一个可整批撤回的「批量加分」批次**。英文名忽略大小写/全半角/空格，兼容中文名与「英文名 中文名」组合；重复学生全部拒绝并提示行号；名单外/无效行不阻断其余有效行。桌面为「左侧英文名参考清单 + 右侧粘贴/预览」两栏（窄屏单列），`import.css` 已由面板引入（详见 6.3）。
- 成长与宠物：净成长值（≥0 整数，可降级）；默认 8 级阈值 `[0, 3, 8, 14, 21, 29, 37, 46]`；47 只宠物 × 8 阶段（Lv.1–Lv.8 每级一张图）；缺图/加载失败降级为 emoji 占位。
- 评价历史（`#/history`）：两行筛选（班级 / 类型 / 状态 / 搜索 / 日期区间）、批次明细（规则胶囊 + 来源行 + 完整效果明细）、来源信息、整批撤回（共享 Dialog，含守卫）、导出 XLSX；批量加分批次带「批量加分」徽标，支持按学生、课次/备注、批次标题搜索；旧版本产生的导入 / 更正批次仍可查看与撤回（不再新增）。无批次时显示空态引导，筛选无结果时显示筛选空态。
- 课堂大屏（`#/board`）：只读卡片墙（全屏覆盖布局）、8 段成长阶梯（`GrowthLadder`）、按人数密度分档（1–4 / 5–6 / 7–12 / 13–18 / 19–24 / 25–32 / 33–40 / 41–50；1920×1080 一屏无滚动，超过 50 人纵向滚动；短视口 / 高缩放 / 窄屏时行高保持内容所需高度并改为纵向滚动，不压扁裁切姓名；≤900px 两列、≤380px 单列）、**「导出图片」**（本地 Canvas 生成当前班级宠物 PNG：固定宽 1600px、高度随人数自适应，页头含品牌图标、标题、班级名、日期、学期与人数，每名在读学生的当前等级宠物图（失败用蛋图兜底）/ 显示名 / Lv / 满级徽标 / 8 段进度 / 成长值与距下一级；**底部不绘制说明文字**、仅保留 40px 留白，11 人为 1600×1240；点击后先弹出「导出图片预览」弹窗，可「下载图片」或「复制图片」直接粘贴到班级群，复制失败提示改用下载；文件名 `班级宠物-<班级名>-<日期>.png`，离线可用，只读快照）、自动刷新轮询（15–300 秒，默认 45 秒）、PIN / 退出确认（共享 Dialog）、PIN 退出只读。
- 学期归档（`#/archives`）：白底「当前学期」简报卡 + 一键开启新学期（共享 Dialog 两步向导：成长值清零、旧学期完整归档），归档摘要 / 展开明细 / 导出 JSON / 导出 XLSX / 删除（先备份可取消）。
- 设置（`#/settings`，共 4 个分区）：**加减分规则库**（通用规则库：新建 / 编辑 / 上移下移 / 删除 / 恢复默认 15 条；规则直接删除、不按班级限定范围；通用库编辑不自动覆盖班级副本，删除会同步从已选用班级的规则库移除，历史批次保留可撤回）、**成长曲线**（校验 + 保存 + 恢复默认 + 每级增量展示）、**大屏与显示**（PIN 设置/修改/重设、轮询间隔 15–300 秒、显示名模式对全站生效）、**数据与备份**（导出/导入完整 JSON 并预览确认、本机备份列表与恢复/下载、立即备份、导出评价明细与学期成绩 XLSX、清除本机数据确认）。
- PWA：可安装到桌面/主屏、离线壳（12 条预缓存）、发现新版本时手动刷新提示（不会自动重载）；favicon 为真实静态文件（`favicon.ico` / `favicon-32x32.png` / `favicon-16x16.png`，子路径部署可用）。

**不包含（纯本地工具）**

- 无账号、无服务器、无云同步：数据只保存在当前浏览器，换设备请用「导出完整 JSON / 导入 JSON」迁移。
- 部署：已接入 GitHub Actions 自动部署到 GitHub Pages（`.github/workflows/deploy.yml`，线上地址 <https://renaissan3e.github.io/class-pets/>，详见下文「部署到 GitHub Pages」）；RTL / Playwright E2E 全套仍待补（见第 9 节）；构建产物为纯静态站点，无后端服务。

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
npm run test:web       # web 数据层 / 演示班 / 粘贴导入 / 大屏导出单测
npm run lint           # 目前等价于 typecheck（ESLint 尚未接入）
```

- 指定预览地址/端口：`npm run preview -- --host 127.0.0.1 --port 4173`（或直接 `npx vite preview --host 127.0.0.1 --port 4173`，在 `apps/web` 下执行）。
- 首次 `npm run dev` 后打开 `http://127.0.0.1:5173/` 即可；空数据时到总览页点「载入演示数据」。
- 生产构建产物在 `apps/web/dist/`，资源全部使用相对路径（`base: './'`）+ HashRouter，可直接部署到 GitHub Pages 任意子路径（如 `https://<user>.github.io/<repo>/`）。

---

## 部署到 GitHub Pages

- **线上地址**：<https://renaissan3e.github.io/class-pets/>（仓库 <https://github.com/Renaissan3e/class-pets>，公开；静态站点挂在 `/class-pets/` 子路径）。
- **自动部署**：`.github/workflows/deploy.yml` 在推送到 `main` 或手动触发（Actions → Deploy to GitHub Pages → Run workflow，或 `gh workflow run deploy.yml`）时运行：
  1. `actions/checkout@v4` → `actions/setup-node@v4`（Node 24，`cache: npm`）→ `npm ci`；
  2. `npm run typecheck` → `npm run test`（163 + 43 = 206 用例）→ `npm run build`（产物 `apps/web/dist/`）；
  3. 写入 `apps/web/dist/.nojekyll`，并校验 `index.html` / `manifest.webmanifest` / `sw.js` 存在、`index.html` 无根绝对路径资源、manifest 的 `start_url` / `scope` 保持 `./`；
  4. `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3`（`apps/web/dist`）→ `actions/deploy-pages@v4`（`github-pages` 环境）。
  工作流权限为 `contents: read`、`pages: write`、`id-token: write`；`concurrency.group: pages`（`cancel-in-progress: false`，不打断进行中的发布）。
- **首次开启（只需一次）**：创建公开仓库并推送 `main` 后，在仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**（对应 API：`gh api -X POST repos/Renaissan3e/class-pets/pages -f build_type=workflow`；若 workflow 的 `configure-pages` 报 Pages 未开启，开启后重跑/手动触发一次即可）。
- **子路径原理**：Vite `base: './'` + HashRouter，manifest 的 `start_url` / `scope` 为 `./`（部署在 `/class-pets/` 时解析为 `/class-pets/`），Service Worker 注册在 `/class-pets/sw.js`、scope 为 `/class-pets/`；`assets/`、`pets/`、`pwa/` 全部相对路径，无需服务端重写规则。把 `apps/web/dist/` 挂到本地静态服务器的 `/class-pets/` 下即可复现子路径行为。
- **本地生产预览**：`npm run build && npm run preview`（根路径 `http://127.0.0.1:4173/`；PWA 在 `localhost` 可用）。
- **更新与 PWA 缓存**：重新推送 `main` 即自动重新构建部署。Service Worker 采用 `registerType: 'prompt'`：已打开的旧标签页仍由旧缓存提供，新版本进入 `waiting` 后页面出现「发现新版本」提示，点击后才 `SKIP_WAITING` 并刷新（不自动重载）；受 GitHub Pages CDN 缓存影响，新 `sw.js` 可能需要几分钟到约 10 分钟才被检测到。首次访问需在线以安装 Service Worker；预缓存 12 条（约 1.41 MB），宠物图按需运行时缓存。
- **线上验证记录**：使用无头 Edge（全新 profile）对线上子路径做过验收——首页与 9 条 Hash 路由真实渲染、页面与资源全部来自 `/class-pets/`、manifest（`theme_color` / `background_color`）与 `/class-pets/sw.js`（scope `/class-pets/`）生效、宠物图 376/376 加载成功、xlsx 导出按需加载成功、刷新与离线应用壳可用、0 控制台错误 / 0 个 404 或 5xx / 0 个外链请求。
- **隐私与素材**：站点是纯静态前端，无后端与账号；班级数据只保存在访问者自己的浏览器 IndexedDB，不会上传。仓库与站点公开：不要提交真实学生数据；`fixtures/` 均为脱敏数据。

---

## 4. 本地数据说明（重要）

- **数据在哪里**：浏览器 IndexedDB（Dexie 数据库 `class-pets`）。
  - `kv` 表：`snapshot`（整个应用的唯一快照）、`syncMeta`（旧版本遗留的兼容字段，仅保持数据结构与旧备份兼容，页面不使用）、`devicePrefs`（当前班级、大屏班级、最近路由）。
  - `backups` 表：本机自动/手动备份（`{ id, createdAt, reason, label, snapshot }`），**自动保留最近 10 份**。
- **写路径**：界面 → `store.dispatch(command)` →（Web Locks 可用时互斥）→ Dexie 事务内「读最新快照 → `applyCommand` 纯函数 → 写回快照（同时更新兼容字段 `syncMeta.dirty`）」→ 更新内存 Zustand → 通过 `BroadcastChannel('class-pets:store')` 通知其它标签页重载。先落库再提示成功；失败时状态不变。
- **数据只在当前浏览器里**：换浏览器/设备、清除站点数据、无痕窗口关闭后都看不到原数据。IndexedDB 不可用时会降级为「仅内存模式」并在顶部提示（刷新即丢失）。
- **备份与迁移**：本机备份也存放在同一浏览器的 IndexedDB 中，不能替代导出。请定期使用「设置 → 数据与备份 → 导出完整 JSON」保存文件；换设备时用「导入 JSON」（导入前自动备份本机）。
- **隐私**：无第三方统计、广告、外链字体或脚本；不发起任何业务数据上传。全部数据与设置只保存在当前浏览器的 IndexedDB 与 `localStorage`，不进入任何服务器。
- **体量约定**：单快照 JSON 上限 8 MB（归档内嵌在快照 `archives[]` 中，过大时请导出并清理旧归档）。

---

## 5. 演示数据（总览页与导入页共用同一个演示班级）

- **统一演示班级**：「演示班级」，11 名脱敏假名学生（Ava / Ben / Cara / Drew / Fay / Gus / Ivan / Jade / Kai / Milo / Nora，附中文名与 8 阶段宠物），**不预置分数**。
- **两个入口，同一个班**：
  - 总览页（`#/`）无班级时的「载入演示数据」；
  - 批量导入页（`#/import`）无班级（或当前班无学生）时的「一键载入演示班级」。
  - 两处调用同一个幂等操作（共享实现：`apps/web/src/features/demo/demoClass.ts`）：演示班不存在则创建；已存在则复用并只补缺失学生（不会报「班级已存在」，也不会建出第二个演示班）；若本机旧数据里留有旧名演示班，会自动改名为「演示班级」后复用（不新建重复班），并自动设为当前班。
- **体验路径（粘贴导入）**：总览页或「批量导入」页载入演示班级 → 在「批量导入」点「复制英文名列」粘贴到 Excel 第一列 → 用函数算第二列分数（或直接用 `docs/user-guide.md` 4.5 的示例：`Ava +3`、`Ben -2`、`Cara +1`、`Fay +2`、`Gus +4`、`Drew 0`、`Zoe 5`，自拟分数仅作演示）→ 复制两列粘贴回网站 → 预览并填写课次/日期 → 确认导入 → 在「评价历史 / 课堂大屏」查看与撤回。
- 演示数据只写入本机 IndexedDB，可在「设置 → 数据与备份」中导出、导入或清除本机数据。分步操作说明（含批量导入粘贴示例）见 `docs/user-guide.md`。

---

## 6. 核心功能一览

### 6.1 班级与学生

- 英文名必填（含英文字母），**班内不区分大小写/全半角唯一**，中文名/学号选填；新增追加到末尾，排序为连续整数 1..n。
- 批量粘贴：每行一名学生，支持制表符、英文/中文逗号、两个及以上空格；列顺序 `英文名 [中文名] [学号]`；任一行有误整批不写入并提示行号与原因。
- 跨班移动保留成长值、宠物与历史（历史批次仍记原班级）；删除默认软删（`active=false`），历史仍可读；无任何批次记录的学生彻底删除；已删除学生可恢复（重名或班级已归档时拒绝）。
- 同一宠物可被多名学生选择；宠物选择/批量随机分配只改 `petId`，不影响成长值。

### 6.2 加减分与规则库（通用规则库 + 班级独立规则库）

- **规则模型**：`snapshot.rules` 分两层——`scope='all'` 为**通用规则库**（模板，设置页「加减分规则库」维护），`scope=classId` 为该班**独立规则库**（规则副本，`sourceRuleId` 记录来源通用规则）；模型版本 `ruleModelVersion = 4`（v2 引入两层规则库，v3 曾误删「练习满分」，v4 恢复默认「练习满分」`rule.practice_full` 为可手动加分 +1 并修复旧快照），纯函数选择器与迁移在 `packages/core/src/rule-model.ts`。
- **默认 15 条规则**：`createDefaultRules()` 返回 15 条规则，**全部 `manual.enabled = true`**，含「练习满分」（学习类指标，+1，`direction='add'`，排序值 1，`autoImport: true`）；`DEFAULT_RULE_ID_SET` 含全部 15 条默认 id（含 `rule.practice_full`）。
- **建班与迁移**：新建班级时自动把通用规则库中 `manual.enabled` 的规则复制为本班规则（默认全部 15 条）；旧快照 / 旧备份 / 归档快照在 `validateSnapshot` / `parseSnapshot` / `migrateSnapshot` 时自动升级到 v4：旧版（v1：无 `ruleModelVersion` 或含 `archived` 字段）清理旧 `archived`、为未升级过的在用班级初始化规则副本并保留/启用练习满分；v2 保留现有规则并启用练习满分（通用规则缺失/不可手动时修正为可手动 +1，班级副本保留已有方向/分值仅启用）；v3 在通用库缺失 `rule.practice_full` 时从默认定义补回（追加排序，同名冲突跳过），并为每个在用班级补建缺失副本（确定性 id `cr_<classId>_rule.practice_full`，追加排序；已归档班级与同名冲突跳过）；升级后写入 `ruleModelVersion: 4`，其他规则、班级规则排序、已有编辑与历史批次保持原样，迁移幂等。
- **通用规则库**（设置 →「加减分规则库」，命令 `rule.add / rule.update / rule.delete / rule.reorder / rule.resetDefaults`，均作用于 `scope='all'`）：可编辑名称、别名、分类（学习类指标 / 行为类指标 / 健康类指标 / 自定义）、「允许手动加减分」+ 方向（add/deduct）+ 分值（1–100 整数）、排序；支持新建、编辑、上移 / 下移、删除、恢复默认规则库。**规则不再按班级限定范围，也不需要时直接删除**——删除即物理移除，并同步移除各班中 `sourceRuleId` 指向该规则的副本（历史批次仍保留原规则名与分值快照，可查看与撤回）；恢复默认把通用库重置为 **15 条默认规则**（含可手动「练习满分」），移除自定义通用规则并同步移除对应班级副本，各班已自行修改的默认规则副本与旧班级专属规则保留。通用库编辑**不会**自动覆盖已加入班级的副本。「允许手动加减分」可以取消：自定义规则仍可设为不可手动（`manual.enabled=false` 或 `manual=null`），规则保留在通用库中，但不会出现在加减分面板，也不会出现在班级「从通用规则库选用」列表里。
- **班级独立规则库**（命令 `classRule.add / update / remove / reorder`，加减分页「管理规则」→「管理本班规则」弹窗）：  
  - 「本班规则」按分类列出当前班副本：上移 / 下移（同分类内）、编辑（名称 / 分类 / 允许手动加减分 / 方向与分值 / 别名，仅影响本班，不改通用库或其他班）、移除、恢复规则库默认（按通用库当前可手动规则重建本班规则库）；与通用库不一致的副本标「已自定义」，无 `sourceRuleId` 的旧规则标「本班专属」；  
  - 「从通用规则库选用」只列出通用库中可手动（`manual.enabled`）的规则，勾选即 `classRule.add` 加入、取消勾选即 `classRule.remove` 移除（已自定义副本的修改一并移除）；所有操作即时落库，底部「前往通用规则库」「完成」。
- **加减分页**：规则面板只显示当前班规则库中 `manual.enabled` 的规则（`usableClassRulesOf`）；本班规则库为空时提示从通用规则库选用；多人 / 全班确认弹窗、自定义分值、Toast 撤销等逻辑不变；`score.manual` 使用班级规则 id 记账，历史批次保留当时的规则名与分值快照。
- **计数与导出**：总览「规则库 N 条」、新学期向导「通用规则库 N 条（含分值与各班规则副本）」、JSON 导入预览「规则数（通用规则库）」均按通用规则库口径；学期成绩 XLSX 的规则列按**规则名称**合并（各班同名副本合并为一列，避免重复列）。**粘贴导入直接按输入分数加减，不经过规则库**。
- 默认 15 条规则（全部可手动；固定 id 仅作稳定标识，改名不影响历史）：

| 分类 | 规则 | id | 手动分值 |
| --- | --- | --- | --- |
| 学习类指标 | 练习满分 | `rule.practice_full` | +1 |
| 学习类指标 | 单词默写不合格 | `rule.dict_word_fail` | −1 |
| 学习类指标 | 不规则默写不合格 | `rule.dict_irregular_fail` | −1 |
| 学习类指标 | 未完成作业 | `rule.homework_missing` | −1 |
| 学习类指标 | 打卡达标 | `rule.oral_pass` | +1 |
| 学习类指标 | 打卡全勤 | `rule.oral_full` | +2 |
| 学习类指标 | 打卡未达标 | `rule.oral_miss` | −1 |
| 行为类指标 | 按时完成背诵 | `rule.recite_done` | +1 |
| 行为类指标 | 上课迟到 | `rule.late` | −1 |
| 行为类指标 | 课堂互动获胜小组 | `rule.interact_win` | +1 |
| 行为类指标 | 老师点名表扬 | `rule.praise` | +1 |
| 行为类指标 | 上课去上卫生间 | `rule.restroom` | −1 |
| 行为类指标 | 老师点名批评 | `rule.criticize` | −1 |
| 行为类指标 | 忘带学具/教材 | `rule.no_material` | −1 |
| 健康类指标 | 课后留下垃圾 | `rule.litter` | −1 |

- 「练习满分」（`rule.practice_full`）是默认规则之一：学习类指标、+1、可手动加减分（排序值 1），同时保留 `autoImport: true` 以兼容旧反馈表满分列自动加分；旧版本曾把它设为不可手动、上一版 v3 又曾误删该规则，升级到规则模型 v4 时会自动启用/补回其通用规则与在用班级副本（保留班级已有自定义方向/分值），历史批次仍保留原规则名与分值，可查看与撤回。
- 规则编辑弹窗只有手动计分相关控件（通用规则：名称、分类、排序值、允许手动加减分、方向与分值、别名；本班规则：名称、分类、允许手动加减分、方向与分值、别名，无排序值字段、顺序用上移 / 下移调整），不再有自动导入控件；取消勾选「允许手动加减分」可把规则设为不可手动（仍保留在规则库中，但不出现在加减分面板与班级选用列表里）；编辑既有规则时不会改动旧数据里的 `autoImport` 等字段（旧规则仍可正常保存与计分）。
- 手动批次（`score.manual` / `score.custom`）：单次只针对同一班级的在读学生；每个学生一条 `BatchEffect`；`appliedDelta = max(0, growth + requestedDelta) − growth`。`score.manual` 的 `ruleId` 为当前班的班级规则 id。
- 批次记账：`manual / import / correction` 三类批次；其中 `import / correction` 仅来自旧版本保留的历史数据，新版本不再新建；每个学生记录 `effects`、`ruleTotals`、`requestedDelta`、`appliedDelta`（被 0 下限截断后的实际变化）。
- 撤回（`batch.undo`）：按 `appliedDelta` 精确反向恢复（例：growth=3 扣 5 → appliedDelta=−3 → 撤回 +3 回到 3）；`superseded` 批次禁止直接撤回（旧版本更正链需先撤回对应更正批次）；`undone` 不可重复撤回；撤回不物理删除记录。

### 6.3 批量导入（粘贴「英文名 + 分数」）—— 日常推荐主流程

老师在 Excel 里用函数算好每次课后每个孩子的得分，只把两列（英文名、分数）复制进网站，即可给该次课全班加分；手动加分（6.2）照旧可用，两者互不影响。

**操作步骤**

1. 打开「批量导入」（`#/import`），选择目标班级。英文名参考清单默认展开；点「复制英文名列」可一键把本班英文名复制到剪贴板，粘贴到 Excel 第一列即可开始写函数（已建好班级时可跳过此步）。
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
| 健壮性 | 同一 tick 连点两次确认只会写入 1 个批次（提交锁）；写库失败或学生刚被删除/切班时整单原子拒绝、不产生半截数据，粘贴内容保留可重试 |

**落账与历史展示**

- 命令 `score.batch`（core）：生成一个 `kind='manual'` 批次，标题 **`批量加分 · {课次/备注}（{日期}） · {N} 人`**；当课次/备注为默认「批量加分」时标题简化为 **`批量加分（{日期}） · {N} 人`**（不再重复成「批量加分 · 批量加分…」），页面「写入批次标题预览」与之一致。`ruleRefs = [{ ruleId: 'custom', ruleName: '自定义分值' }]`；每个学生一条效果 `{ ruleId: 'custom', ruleName: '自定义分值', points: 分数, columnName: '粘贴导入', rawText: 课次/备注 }`，`ruleTotals` 同值；`requestedDelta = 分数`，`appliedDelta` 按 0 下限截断。不新增快照字段，旧快照 / JSON 导入 / 备份恢复完全兼容。
- 评价历史：卡片显示「手动」+「**批量加分**」徽标（按来源列 `粘贴导入` 判定，普通手动自定义批次即使原因以「批量加分」开头也不会误标）、标题（课次/日期/人数）、请求合计 / 实际合计与「N 人被 0 截断」；展开后每个学生显示「自定义分值 · 粘贴导入」+ 原因（课次/备注）+ 分值；搜索框支持学生、课次/备注、批次标题（如「第 3 课」「二班测试」）；导出 XLSX 的「学生明细」页写入「生效规则汇总 = 自定义分值 +14」「来源列/原始值与效果 = 来源：粘贴导入，原因：第 3 课」等。
- 整批撤回只影响该批次（`kind='manual'`，`ruleId='custom'`），不会误伤导入 / 更正 / 其他手动批次；多标签页通过 BroadcastChannel 自动刷新（大屏 / 历史无需手动刷新）。

### 6.4 成长曲线与宠物

| 等级 | Lv.1 | Lv.2 | Lv.3 | Lv.4 | Lv.5 | Lv.6 | Lv.7 | Lv.8（满级） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 累计成长值下限 | 0 | 3 | 8 | 14 | 21 | 29 | 37 | 46 |
| 本级所需增量 | — | 3 | 5 | 6 | 7 | 8 | 8 | 9 |

- 单一净成长值，**最低 0、可降级**；满级（46）后继续累计成长值但等级保持 Lv.8。
- 成长曲线可在设置中修改：必须为 8 个严格递增的非负整数且首项为 0；支持「恢复默认」。
- 宠物素材：`apps/web/public/pets/` 共 47 只，每只 **8 阶段**（`level` 1..8，对应 Lv.1–Lv.8 每级一张图）；宠物阶段索引 `petIndex = level − 1`（`levelProgress(...).petIndex`）。图片缺失或加载失败时降级为宠物主题色圆形 + emoji 占位，不崩溃。
- 成长可视化统一使用 `components/GrowthLadder.tsx` 的 8 段阶梯（`level / maxLevel / progress / size=sm|md|lg / tone=max`，满级金色），并始终与 `Lv.N` 和「成长值 / 再 +N 升级 / 已满级」文字同时出现；通用细进度条 `.cp-progress` 仅用于导入/归档/图鉴等位置。

### 6.5 学期归档（开启新学期）

- 入口在「学期归档」页（`#/archives`）的「开启新学期」向导（共享 Dialog 两步向导弹窗：填写新学期名称与开始日期、勾选确认，执行前自动本机备份）。执行 `term.startNew`：当前学期的班级、学生（含最终成长值、`petId`）、**通用规则库与各班规则库**、全部批次（含已撤回及旧版本遗留的已更正批次）、图片标注、成长曲线打包写入 `archives[]` 归档；随后**所有学生成长值清零**、当前学期批次清空、学期名称/开始日期更新。归档快照同样带 `ruleModelVersion`（当前 v4），加载旧归档时自动迁移（启用/补回「练习满分」通用规则与在用班级副本，已有编辑与历史批次保留）。
- 保留：班级、学生名单（中英文名/学号）、宠物选择、通用规则库与各班规则库（含分值与各班自定义副本）、图片标注、成长曲线与显示 / 大屏等设置；旧版本遗留的内部数据字段原样保留在快照中，不影响使用。
- 归档内嵌在快照中（随快照备份 / 导出），可查看、导出、删除（删除前先自动本机备份并二次确认）。

### 6.6 课堂大屏与 PIN

- `#/board` 默认只读，页面内部为全屏覆盖布局（隐藏常规导航）；卡片展示宠物 8 阶段图、显示名、`Lv.N`、8 段成长阶梯与成长值 / 距下一级差；满级卡片有金线与「满级」文字；工具栏状态为「本机数据 · 自动刷新」（仅内存模式为「仅内存模式 · 自动刷新」）。
- 密度分档：按在读学生数写入 `.cpb-grid[data-density]`：1–4（单行等分）/ 5–6（3×2）/ 7–12（6×2）/ 13–18（6×3）/ 19–24（8×3）/ 25–32（8×4）/ 33–40（10×4）/ 41–50（10×5）/ 超过 50（`d-many` 自动列 + 纵向滚动）。
- **响应式 / 缩放适配**：行轨道为 `minmax(min-content, 1fr)`——1920×1080 下 11 人（6×2）、24 人、40 人等分档一屏无滚动；短视口 / 高缩放 / 窄屏（如 900×581、1366×768、800×600、430×932）空间不足时行保持卡片内容所需高度、网格改为纵向滚动，不再压扁或裁切卡片，姓名完整换行、成长文案不截断。≤900px 改为固定 2 列自然流式 + 纵向滚动，≤380px 改为单列。
- **导出图片**（工具栏「导出图片」→ 预览弹窗 → 下载 / 复制；绘制见 `features/board/exportImage.ts`）：纯本地 Canvas 绘制当前班级的宠物 PNG（不请求外网、不写任何数据，只读取当前只读快照），离线可用。固定宽 1600px，高度按人数与行数自适应（1–4 人单行等分、5–6 人 3 列、7–12 人 4 列、13–20 人 5 列、21 人及以上 6 列；行高按列数 380 / 356 / 336 / 304 / 288px）；页头含品牌图标、「班级宠物」、班级名、日期（`YYYY年M月D日 周X`）、学期名与「共 N 名学生」；每名在读学生一张卡片：当前等级宠物图（缺失或加载失败以 `pets/egg.webp` 兜底）、显示名（按显示名模式）、`Lv.N`（满级加「满级」徽标与金色边框）、8 段成长进度、成长值与「距 Lv.N+1 还差 X / 已满级」。**底部不再绘制解释性页脚文字**，只保留 `EXPORT_BOTTOM_PADDING = 40px` 留白：11 人画布 **1600×1240**（4 列×3 行）、24 人 1600×1394（6 列×4 行）、40 人 1600×2312（6 列×7 行）。文件名 `班级宠物-<班级名>-<YYYY-MM-DD>.png`（非法字符替换为 `-`、空名回退「班级」、最长 48 字）。
- **导出预览流程**：点击「导出图片」→ 生成中（按钮显示「导出中…」，禁用防连点）→ 弹出共享 `Dialog`「导出图片预览」（说明「预览当前班级的宠物卡片图片：可下载 PNG，或直接复制图片粘贴到班级群。」，内含按比例缩放的预览图、`宽 × 高 px` 与文件名）；底部按钮 **「关闭」「复制图片」「下载图片」**。  
  - 「下载图片」：触发 PNG 下载并 Toast「已下载图片：文件名」；  
  - 「复制图片」：通过 `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])` 把图片写入剪贴板（复制中显示「复制中…」），成功 Toast「已复制图片，可直接粘贴到班级群」，可直接在班级群里粘贴发送；浏览器不支持或复制失败时错误 Toast「复制图片失败：…。可点击「下载图片」保存后再发送。」并提示改用下载（复制需浏览器支持 `ClipboardItem` 与安全上下文 HTTPS / localhost）；  
  - 每次点击「导出图片」都会基于当前页面快照重新绘制（反映最新成长值 / 显示名），关闭 / 替换 / 卸载预览时回收 ObjectURL；弹窗可点「关闭」/ 右上角 X / Esc / 点遮罩关闭，关闭后焦点回到「导出图片」按钮；预览打开时 Esc 不触发大屏退出流程；班级无在读学生时「导出图片」按钮不可用。
- 退出只读需输入 PIN（4–6 位数字；快照只存 `SHA-256(salt + pin)`，仅用于防误触，不是安全边界）；首次使用在设置页设定或重置；退出确认与 PIN 输入均使用共享 `Dialog`（保留 `.cpb-modal` 类名隔离大屏 z-index）；无 PIN 时的退出确认会提示可在「设置 → 大屏与显示」设置 PIN。
- 轮询间隔取 `settings.board.pollSeconds`（15–300 秒，默认 45）；页面隐藏时暂停；轮询等价于从本机 IndexedDB 重新载入（其它标签页的修改会自动刷新）。

### 6.7 设置

设置页分区（`#/settings`，共 4 个）：**加减分规则库**（通用规则库：新建 / 编辑 / 上移下移 / 删除 / 恢复默认 15 条；规则直接删除、不按班级限定范围；删除同步从已选用班级的规则库移除、历史批次保留；班级规则在加减分页「管理规则」维护）、**成长曲线**（校验 + 恢复默认 + 每级增量展示）、**大屏与显示**（PIN 设置/修改/重置、轮询间隔 15–300 秒、显示名模式：英文名 / 中文名 / 中文名（英文名），对全站生效）、**数据与备份**（导出/导入完整 JSON 并预览确认、本机备份列表与恢复/下载、立即备份、导出评价明细与学期成绩 XLSX、清除本机数据）。

### 6.8 界面与设计系统（视觉重设计）

- **方向**：「点名册的秩序 + 成长阶梯的童趣」：暖纸底 `#F7F4EF`、白卡片 + 1px 发丝线（零投影除非浮层）、墨紫 `#5B3FD6` 作主操作/文字强调、品牌紫 `#7C5CFC` 仅用于图形/选中描边/阶梯；去掉全站英文 eyebrow、紫色渐变 Hero、紫色投影与胶囊按钮；所有数字使用 `--cp-font-num`（Bahnschrift → Segoe UI 回退）+ `tabular-nums`，不加载外链字体/图片/CDN。
- **样式三层与引入顺序**（`apps/web/src/main.tsx`）：`styles/tokens.css`（设计令牌 v2）→ `styles/global.css`（reset/base、焦点、滚动条、`.cp-shell` 外壳、移动抽屉、`prefers-reduced-motion`）→ `styles/components.css`（共享原语）→ `App` 及各 feature CSS（保证共享原语先于页面样式注入）。
- **`styles/components.css` 共享原语**：`.cp-page-header/.cp-section-head`、`.cp-btn*`（primary/secondary/ghost/accent/danger/danger-ghost/link/sm/lg/icon-only/spinner）、`.cp-icon-btn*`、`.cp-input/.cp-select/.cp-textarea/.cp-input-sm`、`.cp-field*`、`.cp-form-grid/.cp-form-error/.cp-check`、`.cp-search-*`、`.cp-tabs/.cp-tab`、`.cp-card/.cp-card-flush`、`.cp-badge*`、`.cp-dot/.cp-count`、`.cp-banner-*`、`.cp-table*`、`.cp-progress`、`.cp-ladder*`、`.cp-dialog*`、`.cp-empty*`、`.cp-skeleton`、`.cp-toast*`、`.cp-name-chip*`。
- **`components/AppLayout.tsx`**：桌面（≥1024）左侧 232px 白色导航（1024–1199 为 216px），平板（768–1023）收为 64px 图标轨道，移动（≤767）改为顶部 56px 品牌栏 + 右侧抽屉导航（`role=dialog aria-modal`、遮罩、Esc、Tab 焦点圈闭、背景滚动锁、关闭后焦点还原到菜单按钮）；首个可聚焦元素为「跳到主要内容」跳转链接；顶栏为「班级宠物 / 当前页面」面包屑 + 本机保存状态（正常「已保存到本机」绿点，IndexedDB 不可用时「仅内存模式」琥珀点），页内 `h2` 为唯一主标题。
- **`components/Dialog.tsx`**：全站统一弹窗（Portal、遮罩、Esc / 点击遮罩关闭、`busy` 锁定、打开聚焦 `[data-autofocus]`、Tab 焦点圈闭与关闭后焦点还原、嵌套弹窗共享滚动锁、`aria-labelledby/aria-describedby`、≤560px 变底部 sheet、可选标题图标）；`features/pets/Dialog.tsx` 为兼容再导出；历史撤回、新学期向导、设置/规则/数据确认、大屏退出/PIN、班级/加减分/宠物选择器等弹窗均已迁移（`settings/Modal.tsx`、`term/Modal.tsx` 为共享 Dialog 薄封装）。
- **`components/GrowthLadder.tsx`**：8 段成长阶梯组件，贯穿班级学生行、加减分卡片与确认弹窗、大屏卡片、总览/归档等（详见 6.4）。
- **`ToastProvider`**：最多同时 3 条；鼠标悬停或焦点进入时暂停自动关闭并按剩余时间继续；带「撤销」的 Toast 约 10 秒，撤销按钮 `aria-label="撤销刚才的操作"`（界面文案仍为「撤销」）；窄屏底部全宽。
- **响应式与可达性**：断点 1199 / 1023 / 900 / 767 / 640 / 560 / 480 / 380；全站统一 `:focus-visible` 2px 焦点环、粗指针（`pointer: coarse`）下按钮/图标按钮/标签页/Toast/搜索清空/弹窗关闭 ≥44px；动效仅限 Dialog/Toast/抽屉/骨架/阶梯等 120–240ms 过渡，`prefers-reduced-motion` 下关闭位移与动画；无 `transition: all`。
- **总览班级卡响应式**：班级概览网格 `repeat(auto-fill, minmax(min(100%, 350px), 1fr))`（最小列宽 350px，`min(100%, …)` 防止 320px 等窄视口横向溢出）；每张班级卡是 `inline-size` 容器（`ov-class-card`），按卡片自身宽度切换 4 项指标布局——宽卡 4 列，卡片内容宽 ≤332px（外宽约 370px 及以下）时改为 **2×2** 并保留分隔线；1440 / 1280 / 1231 / 1024 / 768 / 430 / 320 宽度下不拥挤、不横向溢出。
- **PWA 主题色**：`index.html` 的 `theme-color` 与 manifest 的 `theme_color` 为 `#5B3FD6`，`background_color` 为 `#F7F4EF`。
- **品牌与 favicon**：侧栏 / 图标轨品牌图标居中对齐；品牌副标题「Class Pets · 纯本地工具」，侧栏底部「仅保存在本机 / 离线可用 · 最近备份自动保留 10 份」；favicon 为真实静态文件 `apps/web/public/favicon.ico`、`favicon-32x32.png`、`favicon-16x16.png`（`index.html` 用相对路径 `./favicon*` 引用，apple-touch-icon 复用 `pwa/apple-touch-icon.png`），GitHub Pages 子路径下可用。
- **设计规格文档**：完整视觉审计、设计令牌、组件规格、逐页改造规格与验收清单见 `docs/ui-redesign-plan.md`。

---

## 7. PWA（可安装 / 离线壳 / 更新提示）

- **实现**：`vite-plugin-pwa@2`（Workbox `generateSW`，`registerType: 'prompt'`，`injectRegister: false`），配置在 `apps/web/vite.config.ts`；页面侧仅 `apps/web/src/pwa/UpdatePrompt.tsx`（挂在 `App.tsx`）。**仅 production 构建生成并注册 Service Worker**；`npm run dev` 下不注册、不产生缓存（`devOptions.enabled: false`，代码里还有 `import.meta.env.PROD` 守卫）。
- **Web App Manifest**（`dist/manifest.webmanifest`）：
  - `name`: 班级宠物 · 成长乐园；`short_name`: 班级宠物；`display`: standalone；`theme_color`: `#5B3FD6`；`background_color`: `#F7F4EF`；`lang`: zh-CN；
  - `start_url` / `scope`: `./`（相对 manifest 自身 URL 解析），配合 `base: './'`：部署在根路径时解析为 `/`，部署在 GitHub Pages 子路径时解析为 `/<repo>/`；
  - 图标：`apps/web/public/pwa/` 下的 `icon-192.png`、`icon-512.png`（`purpose: any`）、`icon-maskable-192.png`、`icon-maskable-512.png`（`purpose: maskable`），另有 `apple-touch-icon.png`（180）。全部为本地 Pillow 离线绘制的原创图标（紫底 + 奶油蛋 + 紫色爪印 + 粉色爱心），无外部图片/字体；说明见 `apps/web/public/pwa/README.md`。
- **离线壳（预缓存，共 12 条 ≈ 1.41 MB / 1449.54 KiB）**：`index.html`、打包后的 JS/CSS（含按需加载的 xlsx 导出 chunk 与 workbox-window）、应用图标、`manifest.webmanifest` 与 `pets/pets.json`（宠物清单，便于离线时显示名称/emoji）。**不预缓存** 376 张宠物图片（47 只 × 8 阶段）：这些图片走运行时 `CacheFirst`（`class-pets-pet-images-v1`，最多 160 条 / 30 天），未访问过的图片在离线时自动降级为 emoji 占位；不配置任何后端 / API 缓存规则（本工具无后端请求）。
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
├─ .github/workflows/deploy.yml  GitHub Actions：push main / 手动触发 → 安装、类型检查、单测、构建 → 部署 GitHub Pages
├─ package.json / package-lock.json / tsconfig.base.json / README.md
├─ packages/
│  └─ core/                      @class-pets/core：纯 TS 领域核心（无 DOM/IO）
│     ├─ src/
│     │  ├─ types.ts             类型契约（Snapshot / Student / Rule / ScoringBatch / PetPack 等）
│     │  ├─ constants.ts         默认 15 条规则（全部可手动，含练习满分 +1）、默认阈值与设置、空快照工厂
│     │  ├─ schema.ts            zod 校验 + 不变量检查（I2/I4/I6/I7）
│     │  ├─ levels.ts            levelOf / levelProgress / petStageIndex
│     │  ├─ rule-model.ts        通用规则库 + 班级独立规则库选择器（libraryRules / classRulesOf / usableClassRulesOf 等）与旧快照规则模型迁移（ruleModelVersion = 4；v1/v2 启用练习满分，v3 补回通用规则与在用班级副本）
│     │  ├─ policies.ts          旧版反馈表列策略与计分引擎（仅旧数据兼容与回归测试保留，页面不再使用）
│     │  ├─ commands/            applyCommand 与各命令（班级/学生/通用规则库/班级规则/计分/撤回/设置/学期；旧数据兼容的导入/模板命令保留）
│     │  ├─ hash.ts              canonicalStringify / sha256Hex / snapshotHash
│     │  ├─ sync-decision.ts     旧版同步决策 decideSync / summarizeSnapshot / summarizeDiff（仅旧数据兼容与回归测试保留，页面不使用）
│     │  └─ migrate.ts           schema 版本与规则模型（ruleModelVersion）检查与迁移入口
│     └─ tests/                  Vitest 单测（9 文件 163 用例，含 score-batch.test.ts、rule-library.test.ts 与旧版列策略 policies.test.ts）
├─ apps/
│  └─ web/                       @class-pets/web：Vite + React 前端
│     ├─ index.html / vite.config.ts（含 VitePWA 配置）/ vitest.config.ts / tsconfig.json
│     ├─ public/
│     │  ├─ favicon.ico / favicon-32x32.png / favicon-16x16.png  站点 favicon（index.html 以相对路径 ./favicon* 引用，子路径部署可用）
│     │  ├─ pets/                宠物素材包：pets.json + 47 只 × 8 阶段图（只读，不预缓存）
│     │  └─ pwa/                 PWA 图标（192/512 + maskable + apple-touch-icon）与说明
│     ├─ src/
│     │  ├─ main.tsx / vite-env.d.ts
│     │  ├─ app/                 App.tsx（初始化 + 布局 + UpdatePrompt）与 routes.tsx（HashRouter 路由表）
│     │  ├─ components/          AppLayout（桌面侧栏/平板轨道/移动抽屉 + 顶栏面包屑与本机保存状态）、Dialog（共享弹窗）、GrowthLadder（8 段成长阶梯）、ToastProvider、LoadingScreen
│     │  ├─ db/database.ts       Dexie：kv（snapshot/syncMeta/devicePrefs；后两者含旧版兼容字段）+ backups（保留 10 份）
│     │  ├─ store/               appStore（dispatch 事务写路径、广播、备份、旧版 SyncEngine 注入接口）、noopSyncEngine（旧兼容保留，页面不使用）、selectors
│     │  ├─ pwa/                 UpdatePrompt（新版本提示条）、pwa.css、virtual:pwa-register 类型声明
│     │  ├─ lib/                 context（ctx/ID/本地日期）、format（xlsx 由导出功能按需动态加载 SheetJS）
│     │  ├─ features/            业务页面：overview / classes / scoring / board / import / history / term / settings / pets
│     │  │                       scoring/ 含 ClassRulesDialog.tsx（管理本班规则弹窗）与 ClassRuleEditorModal.tsx（编辑本班规则）；board/ 含 exportImage.ts（Canvas 导出 PNG：底部无说明文字、40px 留白）与 BoardPage 内的「导出图片预览」弹窗（下载 / 复制）；import/ 仅保留粘贴导入（ImportPage.tsx + PasteImportPanel.tsx + pasteImport.ts + import.css，/import 唯一入口）；demo/demoClass.ts 为统一演示班（「演示班级」，兼容旧名自动改名）；settings/ 共 4 个分区（无 AboutSection）；settings/Modal.tsx、term/Modal.tsx 为共享 Dialog 薄封装，pets/Dialog.tsx 为兼容再导出
│     │  ├─ styles/              tokens.css（设计令牌 v2）+ global.css（reset/base、外壳、抽屉、动效降级）+ components.css（共享原语）
│     │  └─ tests/               store / 演示班（demo-class.test.ts）/ 粘贴导入（paste-import.test.ts）/ 大屏导出（board-export.test.ts）单测（Vitest + fake-indexeddb；4 文件 43 用例）
├─ fixtures/                     脱敏反馈表 fixture（9 个 .xlsx）与基准 JSON（fixtures/golden/，仅 core 回归测试与历史验收数据，页面不再使用）；说明见 fixtures/README.md
├─ scripts/                      fixture 脱敏、基准数据生成与自检脚本，以及宠物阶段图归一化脚本（normalize_pets.py；Python，仅开发期使用）
└─ docs/                         教师手册（user-guide.md）、视觉审计与实施规格（ui-redesign-plan.md）、宠物素材来源（pets-sources.md）与真实工作簿解析 Spike（spikes/real-workbooks.md）
```

> 部署 CI 已落在 `.github/workflows/deploy.yml`（见「部署到 GitHub Pages」）；规划中但尚未创建：`e2e/`（Playwright）。

---

## 9. 测试

```bash
npm run test:core   # packages/core/tests（9 文件，163 用例）
npm run test:web    # apps/web/tests（4 文件，43 用例）
npm run test        # 依次执行以上两者（共 206 用例，全部通过）
npm run typecheck   # 严格 TS 检查（core + web）
```

- **核心单测（`packages/core/tests/`，9 文件 163 用例）**：等级边界（0/3/8/14/21/29/37/46/超过满级、扣分降级、growth 下限 0、自定义与非法阈值回退）；旧版反馈表列策略与取值口径回归（`policies.test.ts`，仅旧数据兼容与 core 回归保留，页面不再使用）；**通用规则库 + 班级独立规则库（`rule-library.test.ts`，15 用例）：建班默认复制通用库可手动规则（默认 15 条、含练习满分）、通用库编辑不改变已有班级副本、班级内编辑只影响该班、`classRule.add` 选用 / `classRule.remove` 移除 / 重新加入取通用库当前内容、通用库删除同步移除各班引用副本且历史批次仍可显示与撤回、班级规则排序与班级删除清理、`score.manual` 使用班级规则且后续改动不影响历史、`rule.resetDefaults` 恢复 15 条默认规则并移除自定义规则及其班级副本、`term.startNew` 保留并归档两层规则库、旧快照 / 旧归档自动迁移（v1/v2 启用练习满分、v3 补回通用规则与在用班级副本、同名冲突跳过、幂等）、`DEFAULT_RULE_ID_SET` 15 条且含 practiceFull**；命令与不变量（班级/学生/规则/模板/图片/设置校验、原子批量添加且按输入顺序追加、重排、软删恢复）；批次记账（截断、精确撤回、降级与恢复、superseded/undone 守卫）；**批量自定义分值 `score.batch`（`score-batch.test.ts`：每生不同分值、0 截断、标题「批量加分 · 课次（日期） · N 人」与默认课次简化、±50 边界、0/小数/超范围/重复/跨班/已删除/空 label/超 100 字/非法日期整单拒绝且快照不变、撤回精确恢复、与手动批次共存）**；旧版导入与更正算法回归（同内容跳过、更正差值、漏生不变、连续更正链、更正截断、新增学生/模板/图片标签原子写入——仅旧数据兼容）；新学期归档与归档删除；`decideSync` 12 情形与冲突摘要；稳定序列化与 SHA-256；zod schema、不变量与迁移。
- **web 单测（`apps/web/tests/`，4 文件 43 用例）**：`store.test.ts`（13 用例，fake-indexeddb）：默认快照初始化（15 条默认规则）、dispatch 事务写路径与落库顺序、失败不改状态、扣分截断与撤销、旧版导入 `nochange` 不标脏、规则库 store 写路径（通用库 15 条、新建班级各复制 15 条可手动规则、班级内编辑 / 移除只影响本班、`classRule.add` 重新选用、删除通用规则联动移除各班副本且历史批次可撤回、恢复默认回到 15 条并清除自定义通用规则及其班级副本）、本机备份自动保留最近 10 份、其它标签页写入后 `reloadFromDb`、设备偏好不标脏、`installSnapshot` 校验与整体替换、`registerSyncEngine` 状态订阅；`demo-class.test.ts`（5 用例）：统一演示班（「演示班级」+ 11 名脱敏假名学生、不预置分数、重复调用幂等复用、名单缺失时只补缺失学生、**旧名演示班自动改名复用不产生重复班**、归档后新建）；**`paste-import.test.ts`（19 用例）：粘贴文本拆列（Tab / 英文逗号 / 中文逗号 / 2+ 空格 / NBSP；单空格不拆列）、分数解析（±50 边界、全角与 Unicode 减号、0、小数/非数字/超范围）、表头识别与边界、英文名/中文名/组合/大小写空格匹配、中文名歧义、重复全部拒绝并提示行号、名单外/无效不阻断、0 分跳过、截断与等级升降、历史模型（批量加分徽标识别与防假阳性、搜索标题、导出文本、撤回）**；**`board-export.test.ts`（6 用例）：大屏导出图片的列数分档（小数 / 非法值安全回退、大班最多 6 列）、11 人演示班 1600×1240（已移除页脚预留、底部留白 `EXPORT_BOTTOM_PADDING = 40px`）4 列×3 行、24 人 1600×1394 / 40 人全部排入多行且高度随行数增长、宽度恒为 1600、本地日期戳 `YYYY-MM-DD`、文件名 `班级宠物-<班级名>-<日期>.png` 与非法字符替换 / 空名回退 / 超长截断**。
- **尚未自动化**：RTL 组件测试与 Playwright E2E（清单 13.3 的 17 个场景待补）；整站主链路（9 路由、演示班、粘贴批量导入全流程、历史、大屏、加减分、多标签刷新、班级学生、新学期、设置、备份导出、PIN、PWA 离线）通过无头 Edge + CDP 脚本对生产构建做过端到端验收（脚本未纳入仓库）。
- **fixture 自检**（可选，需 Python + openpyxl）：`python scripts/probe_fixtures.py`、`python scripts/generate_golden.py`，详见 `fixtures/README.md`。

---

## 10. 数据脱敏与 fixtures

- **真实学生数据绝不入库**：真实工作簿与学生真实姓名/成绩只在本机被只读分析，仓库内 `fixtures/` 全部为脱敏副本——学生姓名替换为固定假名池，真实→假名映射表只写入系统临时目录（`%TEMP%/class-pets-fixture-mapping/`，禁止提交）。
- **fixtures 内容**：`fixtures/` 内的脱敏反馈表 `.xlsx` 与 `fixtures/golden/` 基准 JSON（逐生 effects/ruleTotals/requestedDelta、更正差值、断言摘要）**仅保留给 core 回归测试与历史验收数据**，不再有页面入口，新版本也不提供反馈表导入功能。不要手工编辑，改脚本后重新生成；细节见 `fixtures/README.md`，解析与脱敏方案见 `docs/spikes/real-workbooks.md`。
- **宠物素材**：`apps/web/public/pets/` 内为本地打包的宠物图片与 `pets.json`，运行时不请求外部站点；每只 8 阶段，缺图或加载失败时降级为 emoji 占位。
- **密钥与配置**：仓库不含任何密钥或账号配置；纯本地工具不需要账号、令牌或服务器配置。

---

## 11. 已知限制与后续计划

1. **纯本地工具**：不提供账号、服务器、云同步或自动多设备同步；数据只保存在当前浏览器，换设备请用「设置 → 数据与备份」导出 / 导入 JSON。旧版本留下的兼容字段与 core 旧版决策函数仅为旧数据与回归测试保留，页面不提供相关入口。
2. **部署与线上版**：已通过 GitHub Actions 自动部署到 GitHub Pages（`.github/workflows/deploy.yml`，线上地址 <https://renaissan3e.github.io/class-pets/>，子路径 `/class-pets/`）；构建产物是纯静态站点，无后端服务。推送 `main` 即自动重新构建部署；Service Worker 为手动更新提示，旧标签页需点击「发现新版本」后才切换。
3. **首屏体积仍可优化**：`npm run build`（Vite 8）实测产物：主 JS `assets/index-*.js` 829.65 kB（gzip 243.04 kB）、主 CSS `assets/index-*.css` 163.60 kB（gzip 25.68 kB）、按需加载的 SheetJS 导出 chunk `assets/xlsx-*.js` 484.12 kB（gzip 158.97 kB）、`workbox-window` 5.64 kB（gzip 2.20 kB）、`index.html` 1.29 kB（gzip 0.64 kB）；各 chunk 均低于 Vite 的 900 kB 体积提示阈值，构建无警告。PWA 预缓存 12 条（1449.54 KiB）。后续可用 `React.lazy` 按路由拆分页面，进一步减小首屏体积。
4. **自动化测试缺口**：RTL 组件测试、Playwright E2E 待补；PWA 的 manifest/离线/更新提示目前只有手工 + CDP 验证记录，没有常驻回归脚本。
5. **离线首次访问**：Service Worker 需要至少在线打开一次才能安装；未访问过的宠物图片离线时显示 emoji 占位；清除站点数据会同时清除 IndexedDB 中的业务数据与备份（请先导出 JSON）。
6. **浏览器兼容**：大屏与 PWA 以 Chrome / Edge 为主，Safari 16.4+ 尽力；不支持 IE。
7. **批量导入（粘贴）的边界**：单次分数限定 **−50..+50 的整数**（与自定义分值一致，超出会标为无效行；请分批粘贴，或用「加减分 → 自定义分值」分次操作）；只识别「姓名 + 分数」两列（三列及以上只取前两列，多余列忽略）；课次/备注留默认「批量加分」时批次标题为「批量加分（日期） · N 人」（不重复显示，但同一天多节课会不易区分），建议填写「第 N 课」等具体课次，标题即「批量加分 · 第 N 课（日期） · N 人」并便于历史搜索；0 分行不写入批次；粘贴导入直接按输入分数加减，不经过规则库（默认 15 条规则只用于「加减分」操作台的手动计分）。
8. **旧数据兼容**：旧版本生成的「导入 / 更正」批次仍保留在快照中，可在评价历史查看、撤回与导出，但新版本不再提供新建入口；反馈表导入不再属于可用功能。旧快照 / 旧备份 / 归档加载时自动迁移规则模型到 v4：v1/v2 启用「练习满分」（旧不可手动修正为可手动 +1；班级副本保留自定义方向/分值），v3 补回被上一版误删的通用规则与在用班级缺失副本（已归档班级、同名冲突跳过），历史批次、已有编辑与自定义的非手动规则保留。
9. **体量**：快照（含归档）建议 ≤ 8 MB；归档过多时请导出并删除旧归档。
10. **大屏人数与滚动**：密度分档覆盖 1–50 人满屏网格（1920×1080 一屏无滚动）；超过 50 人（`d-many`）、短视口 / 高缩放（如 900×581、1366×768、800×600）或小屏（≤900 两列、≤380 单列）时改为纵向滚动并保持卡片内容完整（不压扁裁切、姓名完整换行），不承诺一屏展示。
11. **界面自动化**：视觉重设计与 Gate 2 全站走查通过临时无头 Edge/CDP 脚本完成（未入库）；仓库内没有常驻 E2E 或视觉回归测试，若后续继续调整样式需重新跑 9 路由 × 多视口验收。
12. **大屏导出图片**：点击「导出图片」先生成并弹出预览弹窗，再选择「下载图片」或「复制图片」；复制图片依赖浏览器支持 `ClipboardItem` 与安全上下文（HTTPS / localhost），不支持或被拒时会提示改用下载（不同浏览器 / 系统对图片剪贴板的支持不一）。PNG 底部不绘制说明文字，仅保留 40px 留白（11 人 1600×1240、24 人 1600×1394、40 人 1600×2312），高度随人数增长。

---

## 12. 许可与依赖

- 开源依赖：React、React Router、Vite、vite-plugin-pwa / Workbox、Zustand、Dexie、zod、lucide-react、SheetJS（xlsx 0.20.3 官方分发，用于 Excel 导出）、Vitest、fake-indexeddb 等，遵循各自许可证。
- PWA 图标、界面与核心代码为本项目原创；界面使用系统中文栈，不加载任何外网字体或第三方脚本。
