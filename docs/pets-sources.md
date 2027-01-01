# 宠物素材抓取与核对记录（pets-sources）

> 注：全部宠物阶段图已于 2027-01 统一归一化（主体最长边占比 82%→88%，统一 512 透明画布），旧统计/字节数不再准确，详见 `scripts/normalize_pets.py`。

- 负责人：宠物素材负责人 C
- 抓取日期：2026-12-30（参考站资源 `Last-Modified` 为 2026-03-20）
- 参考站：酷课堂™ 班级宠物园 — <https://kuketang.cn/pet-garden/pet-show.html>
- 产出：`apps/web/public/pets/**`（阶段图、`egg.webp`、`pets.json`、`LICENSE.md`）与本文件
- 授权：参考站作者已授权本项目使用其宠物素材（2026-12-30 用户确认），详见 `apps/web/public/pets/LICENSE.md`

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| 宠物数量 | **47** 只（站点 `pre-dat` 宠物清单逐项核对） |
| 阶段数 | 每只 **8** 个阶段（Lv.1–Lv.8，对应站点 8 张不同图片），共 **376** 张 |
| 下载结果 | 377/377 个 URL 返回 `HTTP 200`、`Content-Type: image/webp`（376 张阶段图 + `egg.webp`）；其中 2 个 URL 首次失败后自动重试成功，最终失败 0 |
| 缺口 | **无**。47 只宠物 × 8 阶段全部找全；没有缺阶段、没有占位图、没有重复图 |
| 输出格式 | 376 张全部为 `WEBP`、`RGBA`、`512×512`（透明画布等比适配），文件头 `RIFF....WEBP` 校验通过；全库 376 个 SHA-256 两两不同 |
| 阶段图体积 | 输出 9,393,414 B（8.96 MiB）；源图 7,824,860 B（7.46 MiB） |
| 单张大小 | 最大 88,966 B（`koel-duck/level-6.webp`）≤150 KB；最小 7,142 B（`horse/level-1.webp`）；平均 24,982 B；超过 150 KB 的 0 张 |
| 蛋图 | `apps/web/public/pets/egg.webp`，16,562 B，500×500 RGBA WebP，站点原图原样复制（与源文件逐字节一致） |
| pets.json | 51,147 B；`version: 1`；47 只宠物；每只 `stages` 长度 8、`level` 1..8、`label` `Lv.1`..`Lv.8`、`image` 为 `pets/<id>/level-<n>.webp`（相对站点 base，无前导斜杠、无 base 名） |
| `apps/web/public/pets/` 全目录 | 379 个文件、9,466,024 B（9.03 MiB），含 `LICENSE.md`、`pets.json`、`egg.webp`、376 张阶段图 |

## 2. 调研来源 URL 与文件指纹

以下为解析线索时实际抓取的站点文件（2026-12-30，普通浏览器 User-Agent）：

| 文件 | URL | HTTP | 字节数 | SHA-256（前 16 位） | 用途 |
| --- | --- | --- | ---: | --- | --- |
| `pet-show.html` | <https://kuketang.cn/pet-garden/pet-show.html> | 200 | 12,044 | `b41dd5f78c4fd2e6` | 宠物图谱预览页（8 阶段弹窗结构） |
| `pet-show.js` | <https://kuketang.cn/pet-garden/assets/pet-show-CJcl9XwM.js> | 200 | 4,337 | `5d5182aeb72d3dc4` | 图谱页逻辑：8 个小图、`Lv.${d}`、分组排序 |
| `pre-dat-4nnyh8k0.js（图谱用）` | <https://kuketang.cn/pet-garden/assets/pre-dat-4nnyh8k0.js> | 200 | 8,398 | `af2f71e53bff68c7` | 图谱页 bundle：47 只宠物清单、分组、`h(i,o=8)` 阶段生成规则 |
| `assets/pre-dat.js（主应用用）` | <https://kuketang.cn/pet-garden/assets/pre-dat.js> | 200 | 10,396 | `a7ef6d2986262bab` | 主应用实际 `import` 的 `Pets` 模块（请求带 `?_163660`）：同样是 47 只、8 阶段、`./avatar/<id>/<n>.webp` |
| `pet-garden/index.html` | <https://kuketang.cn/pet-garden/> | 200 | 3,697 | `fbf184bb0c9f9a37` | 主应用入口、meta 描述（品牌声明摘录） |
| `index-*.js（loader）` | <https://kuketang.cn/pet-garden/assets/index-tTij_sWh.js> | 200 | 280,967 | `29b0bd2e25eca066` | 发现动态加载 `./index-eevGCusX.js` |
| `index-eevGCusX.js（app）` | <https://kuketang.cn/pet-garden/assets/index-eevGCusX.js> | 200 | 269,226 | `f6a441d22935e1bc` | 主应用：`./avatar/egg.webp`、8 级默认等级配置、关于页 |
| `index.css` | <https://kuketang.cn/pet-garden/assets/index.css> | 200 | 70,138 | `0e0834f360ae74fe` | 检查是否引用图片资源（无） |
| `data_manager.js` | <https://kuketang.cn/pet-garden/assets/data_manager.js> | 200 | 9,097 | `62cf50aeecbe999e` | 检查是否含宠物资源路径（无） |
| `screensaver.js` | <https://kuketang.cn/pet-garden/assets/screensaver.js> | 200 | 13,199 | `aa80dbace71fb70d` | 仅引用 `./icons/icon-192.png`；含“酷课堂™ 班级宠物园”标题 |
| `checkupdate.js` | <https://kuketang.cn/pet-garden/assets/checkupdate.js> | 200 | 2,192 | `c01240f6a8b3a9b9` | 检查资源线索（无） |
| `version.json` | <https://kuketang.cn/pet-garden/version.json> | 200 | 47 | `063b4a555092021a` | 版本信息 |
| `kuketang.cn/（根）` | <https://kuketang.cn/> | 200 | 25,104 | `ac5f56d3ea308f81` | 检查站点版权/备案声明（无 ©/版权/ICP 字样） |

补充探测（未采用）：

- `assets/float.js`、`assets/electron-patch.js` 在 `/pet-garden/` 下返回 404（属本地 Electron 版脚本，与宠物素材无关）。
- 路径探测：`/pet-garden/avatar/llama/1.webp` → 200 `image/webp`；`/avatar/llama/1.webp` → 200 且与前者**字节完全相同**（同为 29,360 B）；`/pet-garden/avatar/llama/1.png`、`/pet-garden/avatars/llama/1.webp`、`/pet-garden/pets/llama/1.webp` 均 404。
- 图片响应头示例（`avatar/llama/1.webp`）：`Content-Type: image/webp`、`Content-Length: 29360`、`Last-Modified: Fri, 20 Mar 2026 22:27:04 GMT`。

## 3. 站点数据与 8 阶段结论

### 3.1 清单、阶段与分组（`assets/pre-dat-4nnyh8k0.js`）

```js
// 47 只宠物，字段 {name, id, description}（节选首尾）
const s=[{name:"羊驼",id:"llama",description:"羊驼"},{name:"柯尔鸭",id:"koel-duck",description:"柯尔鸭"}, ... ,{name:"安哥拉兔",id:"angora-rabbit",description:"安哥拉兔"}];
// 每只宠物固定生成 8 个阶段：level 1..8 -> /avatar/<petId>/<level>.webp
function h(i,o=8){return Array.from({length:o},(d,n)=>({level:n+1,image:`/avatar/${i}/${n+1}.webp`}))}
const v=s.map(i=>({id:i.id,name:i.name,description:i.description,stages:h(i.id)}));
// 分组：精灵系(2) / 山海系(6) / 动画系(1) / 萌宠系(其余 38 只)
const a=["nine-tail-fox","pixiu","suanni","azure-dragon","white-tiger","vermilion-bird"]; // 山海系
const c=["garfield"];                          // 动画系
const p=["succulent-spirit","unicorn"];        // 精灵系
const b=g.filter(i=>!f.has(i));                 // 萌宠系 = 未列入前三组的全部宠物
const T=[{id:"fairy",name:"精灵系",...,petIds:p,order:1},{id:"shanhai",name:"山海系",...,petIds:a,order:2},{id:"anime",name:"动画系",...,petIds:c,order:3},{id:"cute",name:"萌宠系",...,petIds:b,order:4}];
```

- 主应用实际加载的是 `assets/pre-dat.js`（`index-eevGCusX.js` 顶部 `import{Rls as Zr,Pets as oa}from"./pre-dat.js?_163660"`）。该文件导出 47 只宠物的 `Pets` 数组，**id、中文名、description、顺序与图谱用的 `pre-dat-4nnyh8k0.js` 完全一致**（逐项比对通过），阶段生成写法为 `` Array.from({length:8},(a,t)=>({level:t+1,image:`./avatar/${i.id}/${t+1}.webp`})) ``——再次印证“每只 8 阶段、每级一张图”，且生产路径是相对页面 base 的 `./avatar/<id>/<n>.webp`。

### 3.2 图谱页逻辑（`assets/pet-show-CJcl9XwM.js`）

- 弹窗固定生成 8 个缩略图按钮：`Array.from({length:8},(d,h)=>h+1)`，`img.alt` 为 `` `${e.name} Lv.${d}` ``，角标数字 1–8，弹窗标题 `` `${e.name} · Lv.${d}` ``，元信息写 `阶段：1-8（点击右侧小图切换）`。
- 取图函数 `w(pet, level)`：优先 `stages.find(l => l.level === level)`，找不到时退回 `level` 最大的 stage；即 8 级一一对应 8 张图。
- 底部导航分组按 `order` 排序：`全部` → `精灵系`(1) → `山海系`(2) → `动画系`(3) → `萌宠系`(4)。
- **默认“全部”视图**：`r = X`（宠物数组原序）经 `r.filter(J)` 后直接渲染，因此页面顺序 = `pre-dat` 中 47 只宠物的原始数组顺序（`llama` 起、`angora-rabbit` 止）；分组标签页仅做过滤并保持同一相对顺序。`pets.json` 采用这一顺序（即参考站默认展示顺序）。

### 3.3 主应用（`assets/index-eevGCusX.js`）

- 蛋图：`<img src:"./avatar/egg.webp">` 用于未领养/无阶段图时占位（无法取到蛋图时再退回 `🥚`）。
- 默认等级配置：`levelConfigs:Array.from({length:8},(c,h)=>({level:h+1,expRequired:20*(h+1)})),maxLevel:8`，与 8 阶段一致；`Lv.1 ➔ Lv.2` 等文案说明每级所需积分。
- 主应用与图谱页共用同一份宠物数据模块（`pre-dat`），宠物清单一致。

### 3.4 站点上的阶段命名

站点未给每个阶段单独起名（没有“幼崽/成年”等别名），仅按等级序号命名：

| 阶段 | 站点显示 | pets.json 的 `label` | 图片路径（站点） | 本地文件名 |
| --- | --- | --- | --- | --- |
| 1 | `Lv.1`（缩略图角标 `1`；`阶段：1-8`） | `Lv.1` | `/avatar/<petId>/1.webp`（部署路径 `/pet-garden/avatar/<petId>/1.webp`） | `level-1.webp` |
| 2 | `Lv.2`（缩略图角标 `2`；`阶段：1-8`） | `Lv.2` | `/avatar/<petId>/2.webp`（部署路径 `/pet-garden/avatar/<petId>/2.webp`） | `level-2.webp` |
| 3 | `Lv.3`（缩略图角标 `3`；`阶段：1-8`） | `Lv.3` | `/avatar/<petId>/3.webp`（部署路径 `/pet-garden/avatar/<petId>/3.webp`） | `level-3.webp` |
| 4 | `Lv.4`（缩略图角标 `4`；`阶段：1-8`） | `Lv.4` | `/avatar/<petId>/4.webp`（部署路径 `/pet-garden/avatar/<petId>/4.webp`） | `level-4.webp` |
| 5 | `Lv.5`（缩略图角标 `5`；`阶段：1-8`） | `Lv.5` | `/avatar/<petId>/5.webp`（部署路径 `/pet-garden/avatar/<petId>/5.webp`） | `level-5.webp` |
| 6 | `Lv.6`（缩略图角标 `6`；`阶段：1-8`） | `Lv.6` | `/avatar/<petId>/6.webp`（部署路径 `/pet-garden/avatar/<petId>/6.webp`） | `level-6.webp` |
| 7 | `Lv.7`（缩略图角标 `7`；`阶段：1-8`） | `Lv.7` | `/avatar/<petId>/7.webp`（部署路径 `/pet-garden/avatar/<petId>/7.webp`） | `level-7.webp` |
| 8 | `Lv.8`（缩略图角标 `8`；`阶段：1-8`） | `Lv.8` | `/avatar/<petId>/8.webp`（部署路径 `/pet-garden/avatar/<petId>/8.webp`） | `level-8.webp` |

## 4. 站点分组（仅记录，不写入 pets.json）

| 分组 id | 名称 | 站点说明 | order | 成员（按站点原序） | 数量 |
| --- | --- | --- | ---: | --- | ---: |
| `fairy` | 精灵系 | 自然与魔法的伙伴 | 1 | `unicorn`、`succulent-spirit` | 2 |
| `shanhai` | 山海系 | 神话异兽与灵兽 | 2 | `nine-tail-fox`、`white-tiger`、`vermilion-bird`、`suanni`、`pixiu`、`azure-dragon` | 6 |
| `anime` | 动画系 | 经典动画角色 | 3 | `garfield` | 1 |
| `cute` | 萌宠系 | 软萌治愈的日常伙伴 | 4 | `llama`、`koel-duck`、`border-collie`、`westie`、`parrot`、`silver-cat`、`schnauzer`、`panda`、`pig`、`lamb`、`rabbit`、`chick`、`poodle`、`calico-cat`、`horse`、`tiger`、`blue-cat`、`labrador`、`corgi`、`capybara`、`golden-cat`、`tabby-cat`、`monkey`、`black-cat`、`french-bulldog`、`polar-bear`、`bichon`、`leopard`、`tiger-striped-cat`、`shiba`、`samoyed`、`red-panda`、`ragdoll-cat`、`orange-cat`、`husky`、`golden-retriever`、`curl-ear-rabbit`、`angora-rabbit` | 38 |

> 说明：`pets.json` 为保持既定 schema 未写入分组字段；如需分组筛选，可按上表在前端或 core 中扩展。站点中 `cat`、`calico-cat`、`golden-cat`、`orange-cat` 等分组归属以 `pre-dat` 的 `b` 数组为准。

## 5. 每只宠物概要（按 pets.json 顺序 = 站点默认“全部”顺序）

| # | id | 中文名 | 分组 | emoji | color | 阶段 | 输出字节 | 源字节 | 状态 |
| ---: | --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| 1 | `llama` | 羊驼 | 萌宠系 | 🦙 | `#FDE8C8` | 8/8 | 352,756 | 267,518 | ✅ 齐全 |
| 2 | `koel-duck` | 柯尔鸭 | 萌宠系 | 🦆 | `#FFF4C2` | 8/8 | 658,448 | 571,382 | ✅ 齐全 |
| 3 | `border-collie` | 边牧 | 萌宠系 | 🐕 | `#DCE8F8` | 8/8 | 255,582 | 217,758 | ✅ 齐全 |
| 4 | `westie` | 西高地犬 | 萌宠系 | 🐶 | `#EEF2F6` | 8/8 | 266,550 | 264,106 | ✅ 齐全 |
| 5 | `parrot` | 虎皮鹦鹉 | 萌宠系 | 🦜 | `#D6F7E3` | 8/8 | 184,776 | 157,292 | ✅ 齐全 |
| 6 | `silver-cat` | 银渐层 | 萌宠系 | 🐈 | `#E2E8F0` | 8/8 | 189,634 | 155,862 | ✅ 齐全 |
| 7 | `schnauzer` | 雪纳瑞 | 萌宠系 | 🐕 | `#E8E2DC` | 8/8 | 170,520 | 145,432 | ✅ 齐全 |
| 8 | `panda` | 熊猫 | 萌宠系 | 🐼 | `#DDF2E4` | 8/8 | 181,724 | 156,186 | ✅ 齐全 |
| 9 | `pig` | 小猪猪 | 萌宠系 | 🐷 | `#FFD9E6` | 8/8 | 160,614 | 134,512 | ✅ 齐全 |
| 10 | `lamb` | 小羊仔 | 萌宠系 | 🐑 | `#F3EEFF` | 8/8 | 147,290 | 123,796 | ✅ 齐全 |
| 11 | `rabbit` | 小白兔 | 萌宠系 | 🐰 | `#FFE4EC` | 8/8 | 152,176 | 130,170 | ✅ 齐全 |
| 12 | `chick` | 小鸡仔 | 萌宠系 | 🐤 | `#FFF1A8` | 8/8 | 153,526 | 128,032 | ✅ 齐全 |
| 13 | `poodle` | 泰迪 | 萌宠系 | 🐩 | `#F7DFCB` | 8/8 | 221,662 | 183,154 | ✅ 齐全 |
| 14 | `calico-cat` | 三花猫 | 萌宠系 | 🐈 | `#FFE8D4` | 8/8 | 196,018 | 164,096 | ✅ 齐全 |
| 15 | `horse` | 小马驹 | 萌宠系 | 🐴 | `#F0E0C8` | 8/8 | 162,314 | 141,644 | ✅ 齐全 |
| 16 | `tiger` | 老虎 | 萌宠系 | 🐯 | `#FFDFB0` | 8/8 | 185,258 | 153,532 | ✅ 齐全 |
| 17 | `blue-cat` | 蓝猫 | 萌宠系 | 🐱 | `#D6E2FC` | 8/8 | 201,990 | 169,126 | ✅ 齐全 |
| 18 | `labrador` | 拉布拉多 | 萌宠系 | 🐕 | `#FBE6C0` | 8/8 | 151,266 | 127,668 | ✅ 齐全 |
| 19 | `corgi` | 柯基 | 萌宠系 | 🐶 | `#FFE0BE` | 8/8 | 149,088 | 122,648 | ✅ 齐全 |
| 20 | `capybara` | 卡皮巴拉 | 萌宠系 | 🦫 | `#E6D5C3` | 8/8 | 194,760 | 162,842 | ✅ 齐全 |
| 21 | `nine-tail-fox` | 九尾狐 | 山海系 | 🦊 | `#FFDDC8` | 8/8 | 157,450 | 136,216 | ✅ 齐全 |
| 22 | `golden-cat` | 金渐层 | 萌宠系 | 🐈 | `#FCE4A6` | 8/8 | 184,424 | 155,230 | ✅ 齐全 |
| 23 | `tabby-cat` | 虎斑猫 | 萌宠系 | 🐱 | `#E6D8C4` | 8/8 | 202,716 | 167,004 | ✅ 齐全 |
| 24 | `monkey` | 猴子 | 萌宠系 | 🐵 | `#F2D6BC` | 8/8 | 239,002 | 203,274 | ✅ 齐全 |
| 25 | `black-cat` | 小黑猫 | 萌宠系 | 🐈‍⬛ | `#D9D6F0` | 8/8 | 158,422 | 134,426 | ✅ 齐全 |
| 26 | `french-bulldog` | 法斗 | 萌宠系 | 🐶 | `#E4E0DB` | 8/8 | 167,124 | 139,998 | ✅ 齐全 |
| 27 | `polar-bear` | 大白熊 | 萌宠系 | 🐻‍❄️ | `#D8EEFA` | 8/8 | 139,704 | 117,124 | ✅ 齐全 |
| 28 | `bichon` | 比熊 | 萌宠系 | 🐩 | `#FDEFE2` | 8/8 | 271,626 | 207,084 | ✅ 齐全 |
| 29 | `leopard` | 小花豹 | 萌宠系 | 🐆 | `#FBE0B4` | 8/8 | 197,168 | 166,440 | ✅ 齐全 |
| 30 | `white-tiger` | 白虎 | 山海系 | 🐯 | `#E6EDF8` | 8/8 | 105,312 | 92,504 | ✅ 齐全 |
| 31 | `vermilion-bird` | 朱雀 | 山海系 | 🔥 | `#FFD0C0` | 8/8 | 117,216 | 103,034 | ✅ 齐全 |
| 32 | `unicorn` | 独角兽 | 精灵系 | 🦄 | `#EBD9FF` | 8/8 | 105,600 | 94,232 | ✅ 齐全 |
| 33 | `tiger-striped-cat` | 虎斑猫 | 萌宠系 | 🐈 | `#EFDCC0` | 8/8 | 278,866 | 233,898 | ✅ 齐全 |
| 34 | `succulent-spirit` | 多肉精灵 | 精灵系 | 🪴 | `#D4F5E0` | 8/8 | 101,098 | 88,814 | ✅ 齐全 |
| 35 | `suanni` | 狻猊 | 山海系 | 🦁 | `#FDE2C4` | 8/8 | 124,762 | 110,806 | ✅ 齐全 |
| 36 | `shiba` | 柴犬 | 萌宠系 | 🐕 | `#FBD6B2` | 8/8 | 208,948 | 173,950 | ✅ 齐全 |
| 37 | `samoyed` | 萨摩耶 | 萌宠系 | 🐕 | `#E4F3FC` | 8/8 | 236,614 | 199,510 | ✅ 齐全 |
| 38 | `red-panda` | 小熊猫 | 萌宠系 | 🦝 | `#FBD3BE` | 8/8 | 97,514 | 85,446 | ✅ 齐全 |
| 39 | `ragdoll-cat` | 布偶猫 | 萌宠系 | 🐱 | `#E6E2FB` | 8/8 | 86,264 | 75,538 | ✅ 齐全 |
| 40 | `pixiu` | 貔貅 | 山海系 | 🪙 | `#FFE7B0` | 8/8 | 111,828 | 98,136 | ✅ 齐全 |
| 41 | `orange-cat` | 橘猫 | 萌宠系 | 🐈 | `#FFD3A0` | 8/8 | 91,748 | 80,476 | ✅ 齐全 |
| 42 | `husky` | 哈士奇 | 萌宠系 | 🐺 | `#D4EAF6` | 8/8 | 95,032 | 83,946 | ✅ 齐全 |
| 43 | `golden-retriever` | 金毛 | 萌宠系 | 🦮 | `#F9DCA4` | 8/8 | 252,910 | 207,338 | ✅ 齐全 |
| 44 | `garfield` | 加菲猫 | 动画系 | 🐱 | `#FFDCC0` | 8/8 | 260,630 | 215,730 | ✅ 齐全 |
| 45 | `curl-ear-rabbit` | 垂耳兔 | 萌宠系 | 🐰 | `#FBE0EA` | 8/8 | 482,476 | 340,592 | ✅ 齐全 |
| 46 | `azure-dragon` | 青龙 | 山海系 | 🐉 | `#C8F2E8` | 8/8 | 127,858 | 113,026 | ✅ 齐全 |
| 47 | `angora-rabbit` | 安哥拉兔 | 萌宠系 | 🐇 | `#EFE6FF` | 8/8 | 455,150 | 324,332 | ✅ 齐全 |

## 6. 每只宠物 8 阶段核对表

校验列说明：`✅` = 文件存在、非空、`RIFF....WEBP` 文件头正确、Pillow 可完整解码、格式 `WEBP`、尺寸 `512×512`、模式 `RGBA`、含可见像素。每只宠物标题下方的小计行给出本宠输出/源字节数；末列给出输出文件 SHA-256 前 12 位（同一宠物 8 行互不相同，全库 376 个哈希亦两两不同）。

### 6.1 `llama` · 羊驼（萌宠系，🦙，`#FDE8C8`）

- 输出目录：`apps/web/public/pets/llama/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 352,756 B，源图 267,518 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/llama/level-1.webp` | ✅ WEBP 512×512 RGBA | 37,026 | 375×500 | 29,360 | `13c15fe6328b` |
| 2 | Lv.2 | `pets/llama/level-2.webp` | ✅ WEBP 512×512 RGBA | 50,854 | 375×500 | 39,282 | `746b16c4c9a0` |
| 3 | Lv.3 | `pets/llama/level-3.webp` | ✅ WEBP 512×512 RGBA | 49,886 | 375×500 | 36,508 | `3a172d4e8bf6` |
| 4 | Lv.4 | `pets/llama/level-4.webp` | ✅ WEBP 512×512 RGBA | 45,724 | 375×500 | 33,684 | `e7f30a6e2bc1` |
| 5 | Lv.5 | `pets/llama/level-5.webp` | ✅ WEBP 512×512 RGBA | 44,934 | 375×500 | 33,308 | `420339668f1e` |
| 6 | Lv.6 | `pets/llama/level-6.webp` | ✅ WEBP 512×512 RGBA | 41,440 | 375×500 | 32,466 | `0304944b2217` |
| 7 | Lv.7 | `pets/llama/level-7.webp` | ✅ WEBP 512×512 RGBA | 35,994 | 375×500 | 27,680 | `e6945a82b744` |
| 8 | Lv.8 | `pets/llama/level-8.webp` | ✅ WEBP 512×512 RGBA | 46,898 | 375×500 | 35,230 | `64652e506c5b` |

### 6.2 `koel-duck` · 柯尔鸭（萌宠系，🦆，`#FFF4C2`）

- 输出目录：`apps/web/public/pets/koel-duck/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 658,448 B，源图 571,382 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/koel-duck/level-1.webp` | ✅ WEBP 512×512 RGBA | 75,850 | 375×500 | 66,420 | `8f26d165e254` |
| 2 | Lv.2 | `pets/koel-duck/level-2.webp` | ✅ WEBP 512×512 RGBA | 86,264 | 375×500 | 75,376 | `c605c9d37537` |
| 3 | Lv.3 | `pets/koel-duck/level-3.webp` | ✅ WEBP 512×512 RGBA | 82,832 | 375×500 | 71,792 | `d4295d843fde` |
| 4 | Lv.4 | `pets/koel-duck/level-4.webp` | ✅ WEBP 512×512 RGBA | 86,444 | 375×500 | 74,784 | `30ce05c206c2` |
| 5 | Lv.5 | `pets/koel-duck/level-5.webp` | ✅ WEBP 512×512 RGBA | 78,240 | 375×500 | 66,674 | `86d61224b150` |
| 6 | Lv.6 | `pets/koel-duck/level-6.webp` | ✅ WEBP 512×512 RGBA | 88,966 | 375×500 | 76,876 | `a2c99c7113b9` |
| 7 | Lv.7 | `pets/koel-duck/level-7.webp` | ✅ WEBP 512×512 RGBA | 84,234 | 375×500 | 73,176 | `f8d8c84d00e4` |
| 8 | Lv.8 | `pets/koel-duck/level-8.webp` | ✅ WEBP 512×512 RGBA | 75,618 | 375×500 | 66,284 | `44ee8347fc31` |

### 6.3 `border-collie` · 边牧（萌宠系，🐕，`#DCE8F8`）

- 输出目录：`apps/web/public/pets/border-collie/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 255,582 B，源图 217,758 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/border-collie/level-1.webp` | ✅ WEBP 512×512 RGBA | 26,800 | 500×500 | 21,790 | `c364d540aab0` |
| 2 | Lv.2 | `pets/border-collie/level-2.webp` | ✅ WEBP 512×512 RGBA | 18,254 | 300×264 | 15,052 | `8199a46ae876` |
| 3 | Lv.3 | `pets/border-collie/level-3.webp` | ✅ WEBP 512×512 RGBA | 21,856 | 300×310 | 18,786 | `d64dd4ad47f7` |
| 4 | Lv.4 | `pets/border-collie/level-4.webp` | ✅ WEBP 512×512 RGBA | 33,402 | 500×500 | 27,230 | `8a15d9e3a895` |
| 5 | Lv.5 | `pets/border-collie/level-5.webp` | ✅ WEBP 512×512 RGBA | 29,240 | 500×500 | 25,390 | `0d963b19b5c3` |
| 6 | Lv.6 | `pets/border-collie/level-6.webp` | ✅ WEBP 512×512 RGBA | 38,816 | 500×500 | 31,594 | `73da011c23d9` |
| 7 | Lv.7 | `pets/border-collie/level-7.webp` | ✅ WEBP 512×512 RGBA | 41,618 | 428×500 | 37,170 | `c7e42794e97c` |
| 8 | Lv.8 | `pets/border-collie/level-8.webp` | ✅ WEBP 512×512 RGBA | 45,596 | 500×455 | 40,746 | `b9136a1f4147` |

### 6.4 `westie` · 西高地犬（萌宠系，🐶，`#EEF2F6`）

- 输出目录：`apps/web/public/pets/westie/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 266,550 B，源图 264,106 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/westie/level-1.webp` | ✅ WEBP 512×512 RGBA | 28,010 | 500×304 | 23,704 | `42020ae96b01` |
| 2 | Lv.2 | `pets/westie/level-2.webp` | ✅ WEBP 512×512 RGBA | 29,998 | 500×631 | 32,948 | `fcf6111f3629` |
| 3 | Lv.3 | `pets/westie/level-3.webp` | ✅ WEBP 512×512 RGBA | 28,604 | 481×768 | 37,262 | `10fb32fdf371` |
| 4 | Lv.4 | `pets/westie/level-4.webp` | ✅ WEBP 512×512 RGBA | 35,292 | 500×584 | 34,256 | `1b9c68a7fd72` |
| 5 | Lv.5 | `pets/westie/level-5.webp` | ✅ WEBP 512×512 RGBA | 30,810 | 500×730 | 41,426 | `401f9509eda4` |
| 6 | Lv.6 | `pets/westie/level-6.webp` | ✅ WEBP 512×512 RGBA | 48,250 | 500×436 | 37,360 | `0e77cbded2e3` |
| 7 | Lv.7 | `pets/westie/level-7.webp` | ✅ WEBP 512×512 RGBA | 30,208 | 500×576 | 28,288 | `356fcad79848` |
| 8 | Lv.8 | `pets/westie/level-8.webp` | ✅ WEBP 512×512 RGBA | 35,378 | 500×332 | 28,862 | `915dfd85a6c1` |

### 6.5 `parrot` · 虎皮鹦鹉（萌宠系，🦜，`#D6F7E3`）

- 输出目录：`apps/web/public/pets/parrot/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 184,776 B，源图 157,292 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/parrot/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,358 | 300×352 | 15,226 | `b9ec5dbd1f69` |
| 2 | Lv.2 | `pets/parrot/level-2.webp` | ✅ WEBP 512×512 RGBA | 20,604 | 300×289 | 17,816 | `63bc2db5f427` |
| 3 | Lv.3 | `pets/parrot/level-3.webp` | ✅ WEBP 512×512 RGBA | 21,420 | 300×285 | 18,016 | `b75a162fcae7` |
| 4 | Lv.4 | `pets/parrot/level-4.webp` | ✅ WEBP 512×512 RGBA | 22,392 | 300×292 | 19,008 | `a1150c2c24c5` |
| 5 | Lv.5 | `pets/parrot/level-5.webp` | ✅ WEBP 512×512 RGBA | 26,258 | 300×303 | 22,650 | `1dbb58e64a22` |
| 6 | Lv.6 | `pets/parrot/level-6.webp` | ✅ WEBP 512×512 RGBA | 28,372 | 300×315 | 24,704 | `159db04f07a1` |
| 7 | Lv.7 | `pets/parrot/level-7.webp` | ✅ WEBP 512×512 RGBA | 21,854 | 300×308 | 18,344 | `4f0106b9e87f` |
| 8 | Lv.8 | `pets/parrot/level-8.webp` | ✅ WEBP 512×512 RGBA | 25,518 | 300×307 | 21,528 | `975d87e00895` |

### 6.6 `silver-cat` · 银渐层（萌宠系，🐈，`#E2E8F0`）

- 输出目录：`apps/web/public/pets/silver-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 189,634 B，源图 155,862 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/silver-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 17,616 | 300×279 | 14,444 | `a773ad0a478e` |
| 2 | Lv.2 | `pets/silver-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 28,146 | 300×328 | 23,004 | `e0f1c471c903` |
| 3 | Lv.3 | `pets/silver-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 23,826 | 300×302 | 20,484 | `b120ff7ce792` |
| 4 | Lv.4 | `pets/silver-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 29,356 | 300×424 | 23,884 | `7e93cfbc4b73` |
| 5 | Lv.5 | `pets/silver-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 16,122 | 300×247 | 13,400 | `8a87c44384ee` |
| 6 | Lv.6 | `pets/silver-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 28,860 | 300×407 | 23,036 | `a44aa34e1d0c` |
| 7 | Lv.7 | `pets/silver-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 20,348 | 300×272 | 16,520 | `8c11e2a054d7` |
| 8 | Lv.8 | `pets/silver-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 25,360 | 300×414 | 21,090 | `deaa380575f9` |

### 6.7 `schnauzer` · 雪纳瑞（萌宠系，🐕，`#E8E2DC`）

- 输出目录：`apps/web/public/pets/schnauzer/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 170,520 B，源图 145,432 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/schnauzer/level-1.webp` | ✅ WEBP 512×512 RGBA | 13,996 | 300×240 | 11,556 | `910127961ab2` |
| 2 | Lv.2 | `pets/schnauzer/level-2.webp` | ✅ WEBP 512×512 RGBA | 13,696 | 300×201 | 12,236 | `5ea1d919386d` |
| 3 | Lv.3 | `pets/schnauzer/level-3.webp` | ✅ WEBP 512×512 RGBA | 24,722 | 300×390 | 20,980 | `4b83c4f6b93d` |
| 4 | Lv.4 | `pets/schnauzer/level-4.webp` | ✅ WEBP 512×512 RGBA | 27,706 | 300×376 | 23,874 | `2fe6a75d67c2` |
| 5 | Lv.5 | `pets/schnauzer/level-5.webp` | ✅ WEBP 512×512 RGBA | 21,826 | 300×291 | 18,656 | `482314e07798` |
| 6 | Lv.6 | `pets/schnauzer/level-6.webp` | ✅ WEBP 512×512 RGBA | 28,520 | 300×437 | 24,462 | `5fef87de7d95` |
| 7 | Lv.7 | `pets/schnauzer/level-7.webp` | ✅ WEBP 512×512 RGBA | 21,698 | 300×307 | 18,166 | `e2c9ab0a739b` |
| 8 | Lv.8 | `pets/schnauzer/level-8.webp` | ✅ WEBP 512×512 RGBA | 18,356 | 300×279 | 15,502 | `c0c4d9a1b71d` |

### 6.8 `panda` · 熊猫（萌宠系，🐼，`#DDF2E4`）

- 输出目录：`apps/web/public/pets/panda/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 181,724 B，源图 156,186 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/panda/level-1.webp` | ✅ WEBP 512×512 RGBA | 26,512 | 300×312 | 22,554 | `342e94a63f8e` |
| 2 | Lv.2 | `pets/panda/level-2.webp` | ✅ WEBP 512×512 RGBA | 19,764 | 300×304 | 17,124 | `ef0e229e4357` |
| 3 | Lv.3 | `pets/panda/level-3.webp` | ✅ WEBP 512×512 RGBA | 19,324 | 300×358 | 16,392 | `4f9691a54140` |
| 4 | Lv.4 | `pets/panda/level-4.webp` | ✅ WEBP 512×512 RGBA | 21,378 | 300×298 | 18,808 | `83b3ee4bacd1` |
| 5 | Lv.5 | `pets/panda/level-5.webp` | ✅ WEBP 512×512 RGBA | 34,346 | 300×293 | 30,266 | `ede07878ed25` |
| 6 | Lv.6 | `pets/panda/level-6.webp` | ✅ WEBP 512×512 RGBA | 21,312 | 300×338 | 18,104 | `489e1500586a` |
| 7 | Lv.7 | `pets/panda/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,532 | 300×357 | 14,504 | `78cd3d75d605` |
| 8 | Lv.8 | `pets/panda/level-8.webp` | ✅ WEBP 512×512 RGBA | 21,556 | 300×421 | 18,434 | `62f2805e2db6` |

### 6.9 `pig` · 小猪猪（萌宠系，🐷，`#FFD9E6`）

- 输出目录：`apps/web/public/pets/pig/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 160,614 B，源图 134,512 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/pig/level-1.webp` | ✅ WEBP 512×512 RGBA | 14,678 | 300×228 | 11,984 | `ec81227cc80d` |
| 2 | Lv.2 | `pets/pig/level-2.webp` | ✅ WEBP 512×512 RGBA | 17,706 | 300×348 | 14,548 | `5d345b115786` |
| 3 | Lv.3 | `pets/pig/level-3.webp` | ✅ WEBP 512×512 RGBA | 19,862 | 300×328 | 16,452 | `490ddf109df5` |
| 4 | Lv.4 | `pets/pig/level-4.webp` | ✅ WEBP 512×512 RGBA | 25,104 | 300×247 | 22,084 | `c7991f93ca42` |
| 5 | Lv.5 | `pets/pig/level-5.webp` | ✅ WEBP 512×512 RGBA | 21,272 | 300×199 | 18,148 | `bc80a019577f` |
| 6 | Lv.6 | `pets/pig/level-6.webp` | ✅ WEBP 512×512 RGBA | 23,120 | 300×394 | 18,760 | `85d2a78b00da` |
| 7 | Lv.7 | `pets/pig/level-7.webp` | ✅ WEBP 512×512 RGBA | 18,284 | 300×392 | 15,258 | `019a98860d4c` |
| 8 | Lv.8 | `pets/pig/level-8.webp` | ✅ WEBP 512×512 RGBA | 20,588 | 300×332 | 17,278 | `64a053f67e7d` |

### 6.10 `lamb` · 小羊仔（萌宠系，🐑，`#F3EEFF`）

- 输出目录：`apps/web/public/pets/lamb/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 147,290 B，源图 123,796 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/lamb/level-1.webp` | ✅ WEBP 512×512 RGBA | 9,280 | 300×172 | 7,824 | `e9977ed87517` |
| 2 | Lv.2 | `pets/lamb/level-2.webp` | ✅ WEBP 512×512 RGBA | 15,220 | 300×318 | 12,612 | `1023ebb5b49f` |
| 3 | Lv.3 | `pets/lamb/level-3.webp` | ✅ WEBP 512×512 RGBA | 24,746 | 300×299 | 21,346 | `ce9dcb357b8c` |
| 4 | Lv.4 | `pets/lamb/level-4.webp` | ✅ WEBP 512×512 RGBA | 17,622 | 300×269 | 14,760 | `5ce93273cd72` |
| 5 | Lv.5 | `pets/lamb/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,424 | 300×263 | 14,682 | `d606f7208b5d` |
| 6 | Lv.6 | `pets/lamb/level-6.webp` | ✅ WEBP 512×512 RGBA | 17,962 | 300×294 | 14,776 | `84eafc516ef1` |
| 7 | Lv.7 | `pets/lamb/level-7.webp` | ✅ WEBP 512×512 RGBA | 21,494 | 300×389 | 17,832 | `8c4c5d7e82ee` |
| 8 | Lv.8 | `pets/lamb/level-8.webp` | ✅ WEBP 512×512 RGBA | 23,542 | 300×287 | 19,964 | `ac8cc14b751b` |

### 6.11 `rabbit` · 小白兔（萌宠系，🐰，`#FFE4EC`）

- 输出目录：`apps/web/public/pets/rabbit/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 152,176 B，源图 130,170 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/rabbit/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,776 | 300×588 | 17,598 | `a4fa96e3cfe2` |
| 2 | Lv.2 | `pets/rabbit/level-2.webp` | ✅ WEBP 512×512 RGBA | 16,776 | 300×381 | 14,378 | `db823302a600` |
| 3 | Lv.3 | `pets/rabbit/level-3.webp` | ✅ WEBP 512×512 RGBA | 19,526 | 300×407 | 16,448 | `524c5bab3cb8` |
| 4 | Lv.4 | `pets/rabbit/level-4.webp` | ✅ WEBP 512×512 RGBA | 20,426 | 300×289 | 17,498 | `6c19514bde1c` |
| 5 | Lv.5 | `pets/rabbit/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,754 | 300×305 | 14,806 | `757f9ad15a31` |
| 6 | Lv.6 | `pets/rabbit/level-6.webp` | ✅ WEBP 512×512 RGBA | 15,220 | 300×300 | 12,540 | `e83ee16ff03e` |
| 7 | Lv.7 | `pets/rabbit/level-7.webp` | ✅ WEBP 512×512 RGBA | 22,180 | 300×453 | 18,714 | `2ddd754b5621` |
| 8 | Lv.8 | `pets/rabbit/level-8.webp` | ✅ WEBP 512×512 RGBA | 21,518 | 300×447 | 18,188 | `6ad37dd5fcc6` |

### 6.12 `chick` · 小鸡仔（萌宠系，🐤，`#FFF1A8`）

- 输出目录：`apps/web/public/pets/chick/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 153,526 B，源图 128,032 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/chick/level-1.webp` | ✅ WEBP 512×512 RGBA | 19,204 | 300×296 | 15,902 | `3b4e5b2f625a` |
| 2 | Lv.2 | `pets/chick/level-2.webp` | ✅ WEBP 512×512 RGBA | 21,876 | 300×392 | 18,358 | `82ad5a0d25d7` |
| 3 | Lv.3 | `pets/chick/level-3.webp` | ✅ WEBP 512×512 RGBA | 19,574 | 300×316 | 16,110 | `c3b13dfb76d2` |
| 4 | Lv.4 | `pets/chick/level-4.webp` | ✅ WEBP 512×512 RGBA | 22,966 | 300×401 | 19,494 | `5ebcbbc698f9` |
| 5 | Lv.5 | `pets/chick/level-5.webp` | ✅ WEBP 512×512 RGBA | 16,252 | 300×370 | 13,132 | `5fdd3937c57a` |
| 6 | Lv.6 | `pets/chick/level-6.webp` | ✅ WEBP 512×512 RGBA | 13,682 | 300×200 | 11,388 | `88fdc1ff4fce` |
| 7 | Lv.7 | `pets/chick/level-7.webp` | ✅ WEBP 512×512 RGBA | 19,852 | 300×293 | 16,758 | `9a07bed301f0` |
| 8 | Lv.8 | `pets/chick/level-8.webp` | ✅ WEBP 512×512 RGBA | 20,120 | 300×336 | 16,890 | `b115de8f1bc3` |

### 6.13 `poodle` · 泰迪（萌宠系，🐩，`#F7DFCB`）

- 输出目录：`apps/web/public/pets/poodle/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 221,662 B，源图 183,154 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/poodle/level-1.webp` | ✅ WEBP 512×512 RGBA | 15,776 | 300×170 | 12,960 | `508019b114e2` |
| 2 | Lv.2 | `pets/poodle/level-2.webp` | ✅ WEBP 512×512 RGBA | 19,362 | 300×269 | 15,756 | `431a8c034aba` |
| 3 | Lv.3 | `pets/poodle/level-3.webp` | ✅ WEBP 512×512 RGBA | 28,858 | 300×338 | 24,150 | `dbb8aba0a1e8` |
| 4 | Lv.4 | `pets/poodle/level-4.webp` | ✅ WEBP 512×512 RGBA | 36,492 | 300×359 | 30,838 | `2e2a2429eb29` |
| 5 | Lv.5 | `pets/poodle/level-5.webp` | ✅ WEBP 512×512 RGBA | 20,602 | 300×299 | 17,194 | `ef9cbbc38a36` |
| 6 | Lv.6 | `pets/poodle/level-6.webp` | ✅ WEBP 512×512 RGBA | 31,530 | 300×448 | 25,702 | `f5d19a885048` |
| 7 | Lv.7 | `pets/poodle/level-7.webp` | ✅ WEBP 512×512 RGBA | 35,596 | 300×427 | 29,188 | `dd07890f053a` |
| 8 | Lv.8 | `pets/poodle/level-8.webp` | ✅ WEBP 512×512 RGBA | 33,446 | 300×485 | 27,366 | `ac2b9a4ad43b` |

### 6.14 `calico-cat` · 三花猫（萌宠系，🐈，`#FFE8D4`）

- 输出目录：`apps/web/public/pets/calico-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 196,018 B，源图 164,096 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/calico-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,292 | 300×242 | 15,004 | `aa44a4244b27` |
| 2 | Lv.2 | `pets/calico-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 21,882 | 300×296 | 18,432 | `f3f8ca94d627` |
| 3 | Lv.3 | `pets/calico-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 20,928 | 300×280 | 17,686 | `f5eced644c02` |
| 4 | Lv.4 | `pets/calico-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 23,876 | 300×301 | 20,158 | `75811aadf642` |
| 5 | Lv.5 | `pets/calico-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 32,248 | 300×375 | 26,906 | `917090031228` |
| 6 | Lv.6 | `pets/calico-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 24,248 | 300×360 | 20,184 | `98596d9d4df7` |
| 7 | Lv.7 | `pets/calico-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 21,620 | 300×378 | 18,172 | `b79c9899b5f4` |
| 8 | Lv.8 | `pets/calico-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 32,924 | 300×368 | 27,554 | `db03ee6a89f1` |

### 6.15 `horse` · 小马驹（萌宠系，🐴，`#F0E0C8`）

- 输出目录：`apps/web/public/pets/horse/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 162,314 B，源图 141,644 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/horse/level-1.webp` | ✅ WEBP 512×512 RGBA | 7,142 | 300×300 | 5,466 | `1b8ae5de15d0` |
| 2 | Lv.2 | `pets/horse/level-2.webp` | ✅ WEBP 512×512 RGBA | 12,886 | 300×300 | 10,948 | `b84477dc515b` |
| 3 | Lv.3 | `pets/horse/level-3.webp` | ✅ WEBP 512×512 RGBA | 20,222 | 300×300 | 17,272 | `2108c6f687f4` |
| 4 | Lv.4 | `pets/horse/level-4.webp` | ✅ WEBP 512×512 RGBA | 18,898 | 300×300 | 16,396 | `c1c20f8ec63d` |
| 5 | Lv.5 | `pets/horse/level-5.webp` | ✅ WEBP 512×512 RGBA | 19,128 | 300×300 | 16,584 | `579290151c3d` |
| 6 | Lv.6 | `pets/horse/level-6.webp` | ✅ WEBP 512×512 RGBA | 27,214 | 300×351 | 24,672 | `e43ca9ca3ff9` |
| 7 | Lv.7 | `pets/horse/level-7.webp` | ✅ WEBP 512×512 RGBA | 24,026 | 300×300 | 20,938 | `f52361492637` |
| 8 | Lv.8 | `pets/horse/level-8.webp` | ✅ WEBP 512×512 RGBA | 32,798 | 300×300 | 29,368 | `a0f0013d8b4f` |

### 6.16 `tiger` · 老虎（萌宠系，🐯，`#FFDFB0`）

- 输出目录：`apps/web/public/pets/tiger/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 185,258 B，源图 153,532 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/tiger/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,778 | 300×213 | 15,814 | `2cfcff95369b` |
| 2 | Lv.2 | `pets/tiger/level-2.webp` | ✅ WEBP 512×512 RGBA | 23,374 | 300×335 | 18,866 | `c4e44fd63582` |
| 3 | Lv.3 | `pets/tiger/level-3.webp` | ✅ WEBP 512×512 RGBA | 23,368 | 300×329 | 18,946 | `c88df6c61312` |
| 4 | Lv.4 | `pets/tiger/level-4.webp` | ✅ WEBP 512×512 RGBA | 24,008 | 300×343 | 19,686 | `4ebe777a9f05` |
| 5 | Lv.5 | `pets/tiger/level-5.webp` | ✅ WEBP 512×512 RGBA | 16,332 | 300×201 | 13,248 | `7354221a3e7a` |
| 6 | Lv.6 | `pets/tiger/level-6.webp` | ✅ WEBP 512×512 RGBA | 31,386 | 300×287 | 27,168 | `e889cfa547a6` |
| 7 | Lv.7 | `pets/tiger/level-7.webp` | ✅ WEBP 512×512 RGBA | 22,230 | 300×265 | 18,248 | `cdb98de73791` |
| 8 | Lv.8 | `pets/tiger/level-8.webp` | ✅ WEBP 512×512 RGBA | 25,782 | 300×307 | 21,556 | `ba1cfa558063` |

### 6.17 `blue-cat` · 蓝猫（萌宠系，🐱，`#D6E2FC`）

- 输出目录：`apps/web/public/pets/blue-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 201,990 B，源图 169,126 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/blue-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 22,642 | 300×354 | 18,914 | `4f508f6c6ddd` |
| 2 | Lv.2 | `pets/blue-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 23,970 | 300×305 | 20,230 | `3eb3ac7d9d05` |
| 3 | Lv.3 | `pets/blue-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 27,266 | 300×391 | 22,344 | `0c34123b4e64` |
| 4 | Lv.4 | `pets/blue-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 24,704 | 300×385 | 20,504 | `1cbe18843573` |
| 5 | Lv.5 | `pets/blue-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 24,580 | 300×453 | 20,732 | `4e10cb5b9c94` |
| 6 | Lv.6 | `pets/blue-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 29,214 | 300×341 | 24,798 | `5bf3049b6263` |
| 7 | Lv.7 | `pets/blue-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 24,804 | 300×349 | 20,874 | `fd63539c8d1d` |
| 8 | Lv.8 | `pets/blue-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 24,810 | 300×317 | 20,730 | `c53b20d79373` |

### 6.18 `labrador` · 拉布拉多（萌宠系，🐕，`#FBE6C0`）

- 输出目录：`apps/web/public/pets/labrador/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 151,266 B，源图 127,668 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/labrador/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,000 | 300×305 | 15,124 | `2ba70998d3db` |
| 2 | Lv.2 | `pets/labrador/level-2.webp` | ✅ WEBP 512×512 RGBA | 18,974 | 300×309 | 15,792 | `528c22783a79` |
| 3 | Lv.3 | `pets/labrador/level-3.webp` | ✅ WEBP 512×512 RGBA | 20,878 | 300×279 | 17,724 | `eefb0d39742c` |
| 4 | Lv.4 | `pets/labrador/level-4.webp` | ✅ WEBP 512×512 RGBA | 18,426 | 300×260 | 14,972 | `ff1c5bf1a7a2` |
| 5 | Lv.5 | `pets/labrador/level-5.webp` | ✅ WEBP 512×512 RGBA | 18,924 | 300×392 | 16,812 | `529c069db02c` |
| 6 | Lv.6 | `pets/labrador/level-6.webp` | ✅ WEBP 512×512 RGBA | 21,614 | 300×276 | 18,494 | `db394d1f16dc` |
| 7 | Lv.7 | `pets/labrador/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,136 | 300×207 | 14,642 | `92d82af387fd` |
| 8 | Lv.8 | `pets/labrador/level-8.webp` | ✅ WEBP 512×512 RGBA | 17,314 | 300×282 | 14,108 | `399bf43475ea` |

### 6.19 `corgi` · 柯基（萌宠系，🐶，`#FFE0BE`）

- 输出目录：`apps/web/public/pets/corgi/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 149,088 B，源图 122,648 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/corgi/level-1.webp` | ✅ WEBP 512×512 RGBA | 17,678 | 300×295 | 14,160 | `a17887e78b05` |
| 2 | Lv.2 | `pets/corgi/level-2.webp` | ✅ WEBP 512×512 RGBA | 17,446 | 300×295 | 14,096 | `88b208edcbb2` |
| 3 | Lv.3 | `pets/corgi/level-3.webp` | ✅ WEBP 512×512 RGBA | 16,830 | 300×246 | 14,060 | `b9e4273c5590` |
| 4 | Lv.4 | `pets/corgi/level-4.webp` | ✅ WEBP 512×512 RGBA | 17,422 | 300×291 | 13,970 | `ca3d1488a19d` |
| 5 | Lv.5 | `pets/corgi/level-5.webp` | ✅ WEBP 512×512 RGBA | 25,918 | 300×376 | 21,690 | `05da70ab7c9c` |
| 6 | Lv.6 | `pets/corgi/level-6.webp` | ✅ WEBP 512×512 RGBA | 20,480 | 300×332 | 17,072 | `d8b2abbb7e89` |
| 7 | Lv.7 | `pets/corgi/level-7.webp` | ✅ WEBP 512×512 RGBA | 15,978 | 300×173 | 13,614 | `a0e4bc4a2820` |
| 8 | Lv.8 | `pets/corgi/level-8.webp` | ✅ WEBP 512×512 RGBA | 17,336 | 300×301 | 13,986 | `bafcb9dd647a` |

### 6.20 `capybara` · 卡皮巴拉（萌宠系，🦫，`#E6D5C3`）

- 输出目录：`apps/web/public/pets/capybara/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 194,760 B，源图 162,842 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/capybara/level-1.webp` | ✅ WEBP 512×512 RGBA | 17,730 | 300×188 | 15,520 | `24df7e114b7f` |
| 2 | Lv.2 | `pets/capybara/level-2.webp` | ✅ WEBP 512×512 RGBA | 22,076 | 300×299 | 18,140 | `fc05d1e698f8` |
| 3 | Lv.3 | `pets/capybara/level-3.webp` | ✅ WEBP 512×512 RGBA | 28,280 | 300×320 | 24,532 | `cafacc24ae51` |
| 4 | Lv.4 | `pets/capybara/level-4.webp` | ✅ WEBP 512×512 RGBA | 31,260 | 300×466 | 25,572 | `5ffd1fc5da07` |
| 5 | Lv.5 | `pets/capybara/level-5.webp` | ✅ WEBP 512×512 RGBA | 19,490 | 300×300 | 16,008 | `05bef6340786` |
| 6 | Lv.6 | `pets/capybara/level-6.webp` | ✅ WEBP 512×512 RGBA | 39,308 | 300×470 | 32,690 | `11a623f509e4` |
| 7 | Lv.7 | `pets/capybara/level-7.webp` | ✅ WEBP 512×512 RGBA | 23,202 | 300×308 | 19,494 | `6c3324a4308e` |
| 8 | Lv.8 | `pets/capybara/level-8.webp` | ✅ WEBP 512×512 RGBA | 13,414 | 300×300 | 10,886 | `a8b1b7192edf` |

### 6.21 `nine-tail-fox` · 九尾狐（山海系，🦊，`#FFDDC8`）

- 输出目录：`apps/web/public/pets/nine-tail-fox/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 157,450 B，源图 136,216 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/nine-tail-fox/level-1.webp` | ✅ WEBP 512×512 RGBA | 13,820 | 300×242 | 11,776 | `f9b3ecb167d8` |
| 2 | Lv.2 | `pets/nine-tail-fox/level-2.webp` | ✅ WEBP 512×512 RGBA | 20,826 | 300×310 | 18,118 | `26e4bbe07785` |
| 3 | Lv.3 | `pets/nine-tail-fox/level-3.webp` | ✅ WEBP 512×512 RGBA | 18,354 | 300×305 | 15,836 | `087b19543123` |
| 4 | Lv.4 | `pets/nine-tail-fox/level-4.webp` | ✅ WEBP 512×512 RGBA | 16,606 | 300×303 | 13,820 | `23ed475a9994` |
| 5 | Lv.5 | `pets/nine-tail-fox/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,880 | 300×298 | 15,868 | `da10884055b8` |
| 6 | Lv.6 | `pets/nine-tail-fox/level-6.webp` | ✅ WEBP 512×512 RGBA | 20,194 | 300×297 | 17,322 | `3a0454911cc2` |
| 7 | Lv.7 | `pets/nine-tail-fox/level-7.webp` | ✅ WEBP 512×512 RGBA | 19,002 | 300×267 | 16,384 | `5ef6949c7964` |
| 8 | Lv.8 | `pets/nine-tail-fox/level-8.webp` | ✅ WEBP 512×512 RGBA | 30,768 | 300×276 | 27,092 | `8d199c30ac4f` |

### 6.22 `golden-cat` · 金渐层（萌宠系，🐈，`#FCE4A6`）

- 输出目录：`apps/web/public/pets/golden-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 184,424 B，源图 155,230 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/golden-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 13,450 | 300×180 | 11,108 | `5c09084a0919` |
| 2 | Lv.2 | `pets/golden-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 29,928 | 300×355 | 25,188 | `8c7052704b95` |
| 3 | Lv.3 | `pets/golden-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 23,446 | 300×247 | 20,538 | `f53bd7dc9639` |
| 4 | Lv.4 | `pets/golden-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 19,222 | 300×240 | 16,382 | `c35050794c36` |
| 5 | Lv.5 | `pets/golden-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 23,502 | 300×327 | 19,572 | `774efce724d1` |
| 6 | Lv.6 | `pets/golden-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 29,302 | 300×495 | 24,868 | `3f071c9ef18b` |
| 7 | Lv.7 | `pets/golden-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 24,698 | 300×397 | 20,082 | `3d6831b24dac` |
| 8 | Lv.8 | `pets/golden-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 20,876 | 300×398 | 17,492 | `d57dd08ff17a` |

### 6.23 `tabby-cat` · 虎斑猫（萌宠系，🐱，`#E6D8C4`）

- 输出目录：`apps/web/public/pets/tabby-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 202,716 B，源图 167,004 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/tabby-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,262 | 300×167 | 15,192 | `6631137a7c6f` |
| 2 | Lv.2 | `pets/tabby-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 22,026 | 300×267 | 18,126 | `4c9b5fbd6fd6` |
| 3 | Lv.3 | `pets/tabby-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 20,890 | 300×250 | 17,628 | `b88e5b89990b` |
| 4 | Lv.4 | `pets/tabby-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 27,178 | 300×425 | 22,318 | `2a9a892e8bcd` |
| 5 | Lv.5 | `pets/tabby-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 26,748 | 300×425 | 22,718 | `b597f9357819` |
| 6 | Lv.6 | `pets/tabby-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 29,164 | 300×466 | 24,210 | `3c297a193193` |
| 7 | Lv.7 | `pets/tabby-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 31,988 | 300×436 | 25,604 | `c999b8a6fdb7` |
| 8 | Lv.8 | `pets/tabby-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 26,460 | 300×457 | 21,208 | `f34485556377` |

### 6.24 `monkey` · 猴子（萌宠系，🐵，`#F2D6BC`）

- 输出目录：`apps/web/public/pets/monkey/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 239,002 B，源图 203,274 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/monkey/level-1.webp` | ✅ WEBP 512×512 RGBA | 30,648 | 300×498 | 26,152 | `14a47bcae02a` |
| 2 | Lv.2 | `pets/monkey/level-2.webp` | ✅ WEBP 512×512 RGBA | 27,614 | 300×372 | 23,714 | `7de6b697de2b` |
| 3 | Lv.3 | `pets/monkey/level-3.webp` | ✅ WEBP 512×512 RGBA | 26,926 | 300×437 | 22,820 | `47c763fa0282` |
| 4 | Lv.4 | `pets/monkey/level-4.webp` | ✅ WEBP 512×512 RGBA | 27,408 | 300×288 | 23,400 | `07ea3663a237` |
| 5 | Lv.5 | `pets/monkey/level-5.webp` | ✅ WEBP 512×512 RGBA | 29,286 | 300×390 | 25,078 | `e03483d4dcfe` |
| 6 | Lv.6 | `pets/monkey/level-6.webp` | ✅ WEBP 512×512 RGBA | 29,330 | 300×356 | 24,576 | `a533c37a38fe` |
| 7 | Lv.7 | `pets/monkey/level-7.webp` | ✅ WEBP 512×512 RGBA | 26,698 | 300×314 | 22,194 | `c27f01e8378c` |
| 8 | Lv.8 | `pets/monkey/level-8.webp` | ✅ WEBP 512×512 RGBA | 41,092 | 300×423 | 35,340 | `04581c6e9eb9` |

### 6.25 `black-cat` · 小黑猫（萌宠系，🐈‍⬛，`#D9D6F0`）

- 输出目录：`apps/web/public/pets/black-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 158,422 B，源图 134,426 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/black-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 22,030 | 300×352 | 18,246 | `af45c588dbad` |
| 2 | Lv.2 | `pets/black-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 19,146 | 300×309 | 16,480 | `3d9f7057b50a` |
| 3 | Lv.3 | `pets/black-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 22,348 | 300×339 | 19,246 | `a8c0eb7d7859` |
| 4 | Lv.4 | `pets/black-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 22,222 | 300×313 | 18,964 | `32c52691dc8f` |
| 5 | Lv.5 | `pets/black-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,742 | 300×303 | 15,098 | `e69eb986e492` |
| 6 | Lv.6 | `pets/black-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 17,410 | 300×338 | 14,680 | `eaa448b667b9` |
| 7 | Lv.7 | `pets/black-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 20,120 | 300×322 | 17,210 | `47184bdd01db` |
| 8 | Lv.8 | `pets/black-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 17,404 | 300×321 | 14,502 | `5f3444ce586a` |

### 6.26 `french-bulldog` · 法斗（萌宠系，🐶，`#E4E0DB`）

- 输出目录：`apps/web/public/pets/french-bulldog/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 167,124 B，源图 139,998 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/french-bulldog/level-1.webp` | ✅ WEBP 512×512 RGBA | 13,858 | 300×175 | 11,444 | `87c8dd7cff06` |
| 2 | Lv.2 | `pets/french-bulldog/level-2.webp` | ✅ WEBP 512×512 RGBA | 19,574 | 300×318 | 16,296 | `886964145809` |
| 3 | Lv.3 | `pets/french-bulldog/level-3.webp` | ✅ WEBP 512×512 RGBA | 21,212 | 300×368 | 17,588 | `4883b1efb2a5` |
| 4 | Lv.4 | `pets/french-bulldog/level-4.webp` | ✅ WEBP 512×512 RGBA | 23,622 | 300×274 | 20,626 | `33e2f18a7720` |
| 5 | Lv.5 | `pets/french-bulldog/level-5.webp` | ✅ WEBP 512×512 RGBA | 18,874 | 300×234 | 15,660 | `732bfa3f918f` |
| 6 | Lv.6 | `pets/french-bulldog/level-6.webp` | ✅ WEBP 512×512 RGBA | 22,270 | 300×391 | 18,946 | `6f3b4802d962` |
| 7 | Lv.7 | `pets/french-bulldog/level-7.webp` | ✅ WEBP 512×512 RGBA | 24,892 | 300×367 | 20,408 | `62a58f352612` |
| 8 | Lv.8 | `pets/french-bulldog/level-8.webp` | ✅ WEBP 512×512 RGBA | 22,822 | 300×365 | 19,030 | `984546e6dffc` |

### 6.27 `polar-bear` · 大白熊（萌宠系，🐻‍❄️，`#D8EEFA`）

- 输出目录：`apps/web/public/pets/polar-bear/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 139,704 B，源图 117,124 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/polar-bear/level-1.webp` | ✅ WEBP 512×512 RGBA | 15,570 | 300×358 | 13,472 | `553b8ab018a4` |
| 2 | Lv.2 | `pets/polar-bear/level-2.webp` | ✅ WEBP 512×512 RGBA | 15,930 | 300×300 | 13,672 | `a5bf08808314` |
| 3 | Lv.3 | `pets/polar-bear/level-3.webp` | ✅ WEBP 512×512 RGBA | 18,538 | 300×361 | 15,260 | `a942243c2338` |
| 4 | Lv.4 | `pets/polar-bear/level-4.webp` | ✅ WEBP 512×512 RGBA | 15,488 | 300×258 | 12,988 | `42260cb75337` |
| 5 | Lv.5 | `pets/polar-bear/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,576 | 300×334 | 14,464 | `8bf71b397bab` |
| 6 | Lv.6 | `pets/polar-bear/level-6.webp` | ✅ WEBP 512×512 RGBA | 23,484 | 300×314 | 19,906 | `7e48858142ef` |
| 7 | Lv.7 | `pets/polar-bear/level-7.webp` | ✅ WEBP 512×512 RGBA | 19,858 | 300×368 | 16,612 | `3ebee0fdfaf8` |
| 8 | Lv.8 | `pets/polar-bear/level-8.webp` | ✅ WEBP 512×512 RGBA | 13,260 | 300×283 | 10,750 | `2a3c232bb970` |

### 6.28 `bichon` · 比熊（萌宠系，🐩，`#FDEFE2`）

- 输出目录：`apps/web/public/pets/bichon/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 271,626 B，源图 207,084 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/bichon/level-1.webp` | ✅ WEBP 512×512 RGBA | 16,228 | 300×287 | 13,550 | `8a4c9e605f9c` |
| 2 | Lv.2 | `pets/bichon/level-2.webp` | ✅ WEBP 512×512 RGBA | 16,340 | 300×302 | 13,380 | `403df68c89e7` |
| 3 | Lv.3 | `pets/bichon/level-3.webp` | ✅ WEBP 512×512 RGBA | 17,944 | 300×288 | 14,994 | `df9eede67567` |
| 4 | Lv.4 | `pets/bichon/level-4.webp` | ✅ WEBP 512×512 RGBA | 19,596 | 300×362 | 16,550 | `2d4cf2141430` |
| 5 | Lv.5 | `pets/bichon/level-5.webp` | ✅ WEBP 512×512 RGBA | 45,092 | 300×365 | 39,788 | `f91bb9743b60` |
| 6 | Lv.6 | `pets/bichon/level-6.webp` | ✅ WEBP 512×512 RGBA | 22,924 | 300×330 | 19,294 | `3a1f2f48389c` |
| 7 | Lv.7 | `pets/bichon/level-7.webp` | ✅ WEBP 512×512 RGBA | 73,296 | 433×577 | 51,584 | `6fc029b19e19` |
| 8 | Lv.8 | `pets/bichon/level-8.webp` | ✅ WEBP 512×512 RGBA | 60,206 | 433×577 | 37,944 | `19fc9bc3fc54` |

### 6.29 `leopard` · 小花豹（萌宠系，🐆，`#FBE0B4`）

- 输出目录：`apps/web/public/pets/leopard/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 197,168 B，源图 166,440 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/leopard/level-1.webp` | ✅ WEBP 512×512 RGBA | 30,972 | 300×328 | 26,788 | `a37eff43b78e` |
| 2 | Lv.2 | `pets/leopard/level-2.webp` | ✅ WEBP 512×512 RGBA | 27,402 | 300×361 | 22,624 | `fa2d842f1565` |
| 3 | Lv.3 | `pets/leopard/level-3.webp` | ✅ WEBP 512×512 RGBA | 24,872 | 300×295 | 21,228 | `552d940471e4` |
| 4 | Lv.4 | `pets/leopard/level-4.webp` | ✅ WEBP 512×512 RGBA | 28,956 | 300×320 | 24,644 | `719e0687eb47` |
| 5 | Lv.5 | `pets/leopard/level-5.webp` | ✅ WEBP 512×512 RGBA | 21,976 | 300×287 | 18,368 | `8bbcd674be7b` |
| 6 | Lv.6 | `pets/leopard/level-6.webp` | ✅ WEBP 512×512 RGBA | 26,534 | 300×285 | 22,424 | `b20c0bc55277` |
| 7 | Lv.7 | `pets/leopard/level-7.webp` | ✅ WEBP 512×512 RGBA | 18,800 | 300×183 | 16,118 | `09b823318f54` |
| 8 | Lv.8 | `pets/leopard/level-8.webp` | ✅ WEBP 512×512 RGBA | 17,656 | 300×220 | 14,246 | `700c51e87d34` |

### 6.30 `white-tiger` · 白虎（山海系，🐯，`#E6EDF8`）

- 输出目录：`apps/web/public/pets/white-tiger/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 105,312 B，源图 92,504 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/white-tiger/level-1.webp` | ✅ WEBP 512×512 RGBA | 8,906 | 320×320 | 7,556 | `001a492e296b` |
| 2 | Lv.2 | `pets/white-tiger/level-2.webp` | ✅ WEBP 512×512 RGBA | 10,178 | 320×320 | 8,898 | `72c6246e0701` |
| 3 | Lv.3 | `pets/white-tiger/level-3.webp` | ✅ WEBP 512×512 RGBA | 11,850 | 320×320 | 10,372 | `593fdf0b555f` |
| 4 | Lv.4 | `pets/white-tiger/level-4.webp` | ✅ WEBP 512×512 RGBA | 16,950 | 320×320 | 15,196 | `d01dd370ceb1` |
| 5 | Lv.5 | `pets/white-tiger/level-5.webp` | ✅ WEBP 512×512 RGBA | 13,886 | 320×320 | 12,230 | `5952bc5a654a` |
| 6 | Lv.6 | `pets/white-tiger/level-6.webp` | ✅ WEBP 512×512 RGBA | 14,028 | 320×320 | 12,514 | `a98fe584c9e7` |
| 7 | Lv.7 | `pets/white-tiger/level-7.webp` | ✅ WEBP 512×512 RGBA | 14,052 | 320×320 | 12,100 | `f6558722be52` |
| 8 | Lv.8 | `pets/white-tiger/level-8.webp` | ✅ WEBP 512×512 RGBA | 15,462 | 320×320 | 13,638 | `1331cc3b4cd9` |

### 6.31 `vermilion-bird` · 朱雀（山海系，🔥，`#FFD0C0`）

- 输出目录：`apps/web/public/pets/vermilion-bird/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 117,216 B，源图 103,034 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/vermilion-bird/level-1.webp` | ✅ WEBP 512×512 RGBA | 8,832 | 320×320 | 7,630 | `08fa7d9d6155` |
| 2 | Lv.2 | `pets/vermilion-bird/level-2.webp` | ✅ WEBP 512×512 RGBA | 12,750 | 320×320 | 11,148 | `31fef8d8bac7` |
| 3 | Lv.3 | `pets/vermilion-bird/level-3.webp` | ✅ WEBP 512×512 RGBA | 8,886 | 320×320 | 7,688 | `5ad840303507` |
| 4 | Lv.4 | `pets/vermilion-bird/level-4.webp` | ✅ WEBP 512×512 RGBA | 16,420 | 320×320 | 14,518 | `b6ff1346bef4` |
| 5 | Lv.5 | `pets/vermilion-bird/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,514 | 320×320 | 15,478 | `0a2d8d843f1e` |
| 6 | Lv.6 | `pets/vermilion-bird/level-6.webp` | ✅ WEBP 512×512 RGBA | 15,888 | 320×320 | 13,862 | `6b40165d574d` |
| 7 | Lv.7 | `pets/vermilion-bird/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,568 | 320×320 | 15,502 | `e47aa280e95a` |
| 8 | Lv.8 | `pets/vermilion-bird/level-8.webp` | ✅ WEBP 512×512 RGBA | 19,358 | 320×320 | 17,208 | `9344d47f2f48` |

### 6.32 `unicorn` · 独角兽（精灵系，🦄，`#EBD9FF`）

- 输出目录：`apps/web/public/pets/unicorn/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 105,600 B，源图 94,232 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/unicorn/level-1.webp` | ✅ WEBP 512×512 RGBA | 10,258 | 320×320 | 9,000 | `c31bdc8459cc` |
| 2 | Lv.2 | `pets/unicorn/level-2.webp` | ✅ WEBP 512×512 RGBA | 9,992 | 320×320 | 8,710 | `932487be6bdb` |
| 3 | Lv.3 | `pets/unicorn/level-3.webp` | ✅ WEBP 512×512 RGBA | 11,910 | 320×320 | 10,442 | `d554fda47a2a` |
| 4 | Lv.4 | `pets/unicorn/level-4.webp` | ✅ WEBP 512×512 RGBA | 13,296 | 320×320 | 11,858 | `66652a7539f0` |
| 5 | Lv.5 | `pets/unicorn/level-5.webp` | ✅ WEBP 512×512 RGBA | 14,110 | 320×320 | 12,636 | `9d8e9f2e6f71` |
| 6 | Lv.6 | `pets/unicorn/level-6.webp` | ✅ WEBP 512×512 RGBA | 13,678 | 320×320 | 12,338 | `54f99825a9f3` |
| 7 | Lv.7 | `pets/unicorn/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,780 | 240×320 | 16,148 | `705beabc4567` |
| 8 | Lv.8 | `pets/unicorn/level-8.webp` | ✅ WEBP 512×512 RGBA | 14,576 | 320×320 | 13,100 | `44c14bdbef46` |

### 6.33 `tiger-striped-cat` · 虎斑猫（萌宠系，🐈，`#EFDCC0`）

- 输出目录：`apps/web/public/pets/tiger-striped-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 278,866 B，源图 233,898 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/tiger-striped-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 36,586 | 500×500 | 27,440 | `4c4f095956ba` |
| 2 | Lv.2 | `pets/tiger-striped-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 37,088 | 500×500 | 29,386 | `077e37df1e59` |
| 3 | Lv.3 | `pets/tiger-striped-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 27,572 | 500×500 | 22,702 | `ed0ed47d40fa` |
| 4 | Lv.4 | `pets/tiger-striped-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 36,194 | 500×500 | 29,316 | `7e8ec48341ba` |
| 5 | Lv.5 | `pets/tiger-striped-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 40,748 | 433×577 | 35,762 | `748b2269df2c` |
| 6 | Lv.6 | `pets/tiger-striped-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 41,028 | 433×577 | 32,444 | `6d6f3eb0cfff` |
| 7 | Lv.7 | `pets/tiger-striped-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 20,214 | 666×374 | 20,812 | `a1d920872ce4` |
| 8 | Lv.8 | `pets/tiger-striped-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 39,436 | 433×577 | 36,036 | `810e6294af18` |

### 6.34 `succulent-spirit` · 多肉精灵（精灵系，🪴，`#D4F5E0`）

- 输出目录：`apps/web/public/pets/succulent-spirit/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 101,098 B，源图 88,814 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/succulent-spirit/level-1.webp` | ✅ WEBP 512×512 RGBA | 9,740 | 320×320 | 8,378 | `181846163266` |
| 2 | Lv.2 | `pets/succulent-spirit/level-2.webp` | ✅ WEBP 512×512 RGBA | 9,650 | 320×320 | 8,376 | `50494165b331` |
| 3 | Lv.3 | `pets/succulent-spirit/level-3.webp` | ✅ WEBP 512×512 RGBA | 9,692 | 320×320 | 8,526 | `f777259af493` |
| 4 | Lv.4 | `pets/succulent-spirit/level-4.webp` | ✅ WEBP 512×512 RGBA | 11,774 | 320×320 | 10,238 | `c0ce3874cf78` |
| 5 | Lv.5 | `pets/succulent-spirit/level-5.webp` | ✅ WEBP 512×512 RGBA | 11,682 | 320×320 | 10,148 | `5bff1bbef4b9` |
| 6 | Lv.6 | `pets/succulent-spirit/level-6.webp` | ✅ WEBP 512×512 RGBA | 15,388 | 320×320 | 13,742 | `50c563414d6d` |
| 7 | Lv.7 | `pets/succulent-spirit/level-7.webp` | ✅ WEBP 512×512 RGBA | 14,098 | 320×320 | 12,458 | `0644d6fb9ec5` |
| 8 | Lv.8 | `pets/succulent-spirit/level-8.webp` | ✅ WEBP 512×512 RGBA | 19,074 | 320×320 | 16,948 | `185d46b1cfde` |

### 6.35 `suanni` · 狻猊（山海系，🦁，`#FDE2C4`）

- 输出目录：`apps/web/public/pets/suanni/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 124,762 B，源图 110,806 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/suanni/level-1.webp` | ✅ WEBP 512×512 RGBA | 14,592 | 320×320 | 12,970 | `eb2c39509a41` |
| 2 | Lv.2 | `pets/suanni/level-2.webp` | ✅ WEBP 512×512 RGBA | 13,682 | 320×320 | 12,202 | `346a564217c8` |
| 3 | Lv.3 | `pets/suanni/level-3.webp` | ✅ WEBP 512×512 RGBA | 15,492 | 320×320 | 13,800 | `5033736b0627` |
| 4 | Lv.4 | `pets/suanni/level-4.webp` | ✅ WEBP 512×512 RGBA | 13,188 | 320×320 | 11,576 | `c842009cf2c6` |
| 5 | Lv.5 | `pets/suanni/level-5.webp` | ✅ WEBP 512×512 RGBA | 17,480 | 320×320 | 15,806 | `81b505c04870` |
| 6 | Lv.6 | `pets/suanni/level-6.webp` | ✅ WEBP 512×512 RGBA | 14,030 | 320×320 | 12,486 | `8192cb0eed1f` |
| 7 | Lv.7 | `pets/suanni/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,086 | 320×320 | 15,048 | `6ee9af48bc5d` |
| 8 | Lv.8 | `pets/suanni/level-8.webp` | ✅ WEBP 512×512 RGBA | 19,212 | 320×320 | 16,918 | `254ecdf7e1e1` |

### 6.36 `shiba` · 柴犬（萌宠系，🐕，`#FBD6B2`）

- 输出目录：`apps/web/public/pets/shiba/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 208,948 B，源图 173,950 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/shiba/level-1.webp` | ✅ WEBP 512×512 RGBA | 18,526 | 500×500 | 14,798 | `eec3726f5d5a` |
| 2 | Lv.2 | `pets/shiba/level-2.webp` | ✅ WEBP 512×512 RGBA | 26,038 | 500×500 | 21,602 | `813984aeaf3e` |
| 3 | Lv.3 | `pets/shiba/level-3.webp` | ✅ WEBP 512×512 RGBA | 29,116 | 500×500 | 23,410 | `750ef2f6905f` |
| 4 | Lv.4 | `pets/shiba/level-4.webp` | ✅ WEBP 512×512 RGBA | 30,392 | 500×500 | 26,366 | `1afe12faf744` |
| 5 | Lv.5 | `pets/shiba/level-5.webp` | ✅ WEBP 512×512 RGBA | 27,222 | 500×500 | 23,454 | `93d0f3032bb4` |
| 6 | Lv.6 | `pets/shiba/level-6.webp` | ✅ WEBP 512×512 RGBA | 23,642 | 500×500 | 18,872 | `5370ab9017e2` |
| 7 | Lv.7 | `pets/shiba/level-7.webp` | ✅ WEBP 512×512 RGBA | 24,452 | 500×500 | 20,334 | `3f3fba9f7b99` |
| 8 | Lv.8 | `pets/shiba/level-8.webp` | ✅ WEBP 512×512 RGBA | 29,560 | 500×500 | 25,114 | `47b91e23bbda` |

### 6.37 `samoyed` · 萨摩耶（萌宠系，🐕，`#E4F3FC`）

- 输出目录：`apps/web/public/pets/samoyed/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 236,614 B，源图 199,510 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/samoyed/level-1.webp` | ✅ WEBP 512×512 RGBA | 25,950 | 500×500 | 22,554 | `3c5c46e3d0f8` |
| 2 | Lv.2 | `pets/samoyed/level-2.webp` | ✅ WEBP 512×512 RGBA | 23,608 | 500×500 | 19,670 | `2a52ba74d1e5` |
| 3 | Lv.3 | `pets/samoyed/level-3.webp` | ✅ WEBP 512×512 RGBA | 27,282 | 500×500 | 23,564 | `f4ea43075121` |
| 4 | Lv.4 | `pets/samoyed/level-4.webp` | ✅ WEBP 512×512 RGBA | 25,140 | 500×500 | 21,682 | `a1989fcc3d85` |
| 5 | Lv.5 | `pets/samoyed/level-5.webp` | ✅ WEBP 512×512 RGBA | 32,954 | 500×500 | 26,218 | `03b8ff7a508c` |
| 6 | Lv.6 | `pets/samoyed/level-6.webp` | ✅ WEBP 512×512 RGBA | 38,250 | 500×500 | 33,046 | `4a58e01b7272` |
| 7 | Lv.7 | `pets/samoyed/level-7.webp` | ✅ WEBP 512×512 RGBA | 41,452 | 500×500 | 34,804 | `3213f16f849f` |
| 8 | Lv.8 | `pets/samoyed/level-8.webp` | ✅ WEBP 512×512 RGBA | 21,978 | 500×500 | 17,972 | `21e5c84cbfc3` |

### 6.38 `red-panda` · 小熊猫（萌宠系，🦝，`#FBD3BE`）

- 输出目录：`apps/web/public/pets/red-panda/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 97,514 B，源图 85,446 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/red-panda/level-1.webp` | ✅ WEBP 512×512 RGBA | 10,908 | 320×320 | 9,524 | `d3ef0d9dbe15` |
| 2 | Lv.2 | `pets/red-panda/level-2.webp` | ✅ WEBP 512×512 RGBA | 12,148 | 320×320 | 10,646 | `a53cc784f181` |
| 3 | Lv.3 | `pets/red-panda/level-3.webp` | ✅ WEBP 512×512 RGBA | 12,578 | 320×320 | 11,032 | `82d690eba7a6` |
| 4 | Lv.4 | `pets/red-panda/level-4.webp` | ✅ WEBP 512×512 RGBA | 11,444 | 320×320 | 10,010 | `a41e4e11b116` |
| 5 | Lv.5 | `pets/red-panda/level-5.webp` | ✅ WEBP 512×512 RGBA | 13,868 | 320×320 | 12,234 | `2208adc013e7` |
| 6 | Lv.6 | `pets/red-panda/level-6.webp` | ✅ WEBP 512×512 RGBA | 10,628 | 320×320 | 9,192 | `09be5a4f357b` |
| 7 | Lv.7 | `pets/red-panda/level-7.webp` | ✅ WEBP 512×512 RGBA | 13,434 | 320×320 | 11,776 | `ae5066c844a5` |
| 8 | Lv.8 | `pets/red-panda/level-8.webp` | ✅ WEBP 512×512 RGBA | 12,506 | 320×320 | 11,032 | `1655cd63c71d` |

### 6.39 `ragdoll-cat` · 布偶猫（萌宠系，🐱，`#E6E2FB`）

- 输出目录：`apps/web/public/pets/ragdoll-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 86,264 B，源图 75,538 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/ragdoll-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 10,442 | 320×320 | 9,180 | `71ea1028e68d` |
| 2 | Lv.2 | `pets/ragdoll-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 10,660 | 320×320 | 9,334 | `e48f39a28a49` |
| 3 | Lv.3 | `pets/ragdoll-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 11,556 | 320×320 | 10,032 | `0b89679141b4` |
| 4 | Lv.4 | `pets/ragdoll-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 9,982 | 320×320 | 8,734 | `de9034bf16a4` |
| 5 | Lv.5 | `pets/ragdoll-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 10,208 | 320×320 | 8,988 | `df5944afd73e` |
| 6 | Lv.6 | `pets/ragdoll-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 9,446 | 240×320 | 8,106 | `f49f728a7bd1` |
| 7 | Lv.7 | `pets/ragdoll-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 11,914 | 320×320 | 10,456 | `fee9d5775758` |
| 8 | Lv.8 | `pets/ragdoll-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 12,056 | 320×320 | 10,708 | `1c152c1bb6b0` |

### 6.40 `pixiu` · 貔貅（山海系，🪙，`#FFE7B0`）

- 输出目录：`apps/web/public/pets/pixiu/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 111,828 B，源图 98,136 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/pixiu/level-1.webp` | ✅ WEBP 512×512 RGBA | 7,764 | 320×320 | 6,768 | `06ddfe2eeede` |
| 2 | Lv.2 | `pets/pixiu/level-2.webp` | ✅ WEBP 512×512 RGBA | 13,016 | 240×320 | 11,242 | `48f8000aac9b` |
| 3 | Lv.3 | `pets/pixiu/level-3.webp` | ✅ WEBP 512×512 RGBA | 12,930 | 320×320 | 11,480 | `eab29eb00297` |
| 4 | Lv.4 | `pets/pixiu/level-4.webp` | ✅ WEBP 512×512 RGBA | 11,990 | 320×320 | 10,488 | `cc7c45f46cb3` |
| 5 | Lv.5 | `pets/pixiu/level-5.webp` | ✅ WEBP 512×512 RGBA | 14,090 | 320×320 | 12,524 | `ac8d477d1953` |
| 6 | Lv.6 | `pets/pixiu/level-6.webp` | ✅ WEBP 512×512 RGBA | 15,618 | 320×320 | 13,646 | `0bbbe6e79662` |
| 7 | Lv.7 | `pets/pixiu/level-7.webp` | ✅ WEBP 512×512 RGBA | 20,672 | 320×320 | 18,178 | `3fa1993590ba` |
| 8 | Lv.8 | `pets/pixiu/level-8.webp` | ✅ WEBP 512×512 RGBA | 15,748 | 320×320 | 13,810 | `af44c8b93afb` |

### 6.41 `orange-cat` · 橘猫（萌宠系，🐈，`#FFD3A0`）

- 输出目录：`apps/web/public/pets/orange-cat/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 91,748 B，源图 80,476 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/orange-cat/level-1.webp` | ✅ WEBP 512×512 RGBA | 10,494 | 320×320 | 9,174 | `4e1243c31c8b` |
| 2 | Lv.2 | `pets/orange-cat/level-2.webp` | ✅ WEBP 512×512 RGBA | 12,720 | 320×320 | 11,128 | `2b746a186f86` |
| 3 | Lv.3 | `pets/orange-cat/level-3.webp` | ✅ WEBP 512×512 RGBA | 12,062 | 320×320 | 10,588 | `5b521beb9849` |
| 4 | Lv.4 | `pets/orange-cat/level-4.webp` | ✅ WEBP 512×512 RGBA | 12,270 | 320×320 | 10,896 | `6bda7664092c` |
| 5 | Lv.5 | `pets/orange-cat/level-5.webp` | ✅ WEBP 512×512 RGBA | 12,058 | 320×320 | 10,588 | `210e1c6ba2a2` |
| 6 | Lv.6 | `pets/orange-cat/level-6.webp` | ✅ WEBP 512×512 RGBA | 8,824 | 320×320 | 7,654 | `da684250849b` |
| 7 | Lv.7 | `pets/orange-cat/level-7.webp` | ✅ WEBP 512×512 RGBA | 13,276 | 320×320 | 11,716 | `ed5ddaf18cd7` |
| 8 | Lv.8 | `pets/orange-cat/level-8.webp` | ✅ WEBP 512×512 RGBA | 10,044 | 320×320 | 8,732 | `98b95554a87a` |

### 6.42 `husky` · 哈士奇（萌宠系，🐺，`#D4EAF6`）

- 输出目录：`apps/web/public/pets/husky/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 95,032 B，源图 83,946 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/husky/level-1.webp` | ✅ WEBP 512×512 RGBA | 10,632 | 320×320 | 9,328 | `83716f269687` |
| 2 | Lv.2 | `pets/husky/level-2.webp` | ✅ WEBP 512×512 RGBA | 10,338 | 320×320 | 9,016 | `2ff94d778af5` |
| 3 | Lv.3 | `pets/husky/level-3.webp` | ✅ WEBP 512×512 RGBA | 10,494 | 320×320 | 9,190 | `ac0937c6da3b` |
| 4 | Lv.4 | `pets/husky/level-4.webp` | ✅ WEBP 512×512 RGBA | 12,122 | 320×320 | 10,778 | `aff68b56fd96` |
| 5 | Lv.5 | `pets/husky/level-5.webp` | ✅ WEBP 512×512 RGBA | 11,332 | 320×320 | 9,942 | `bd6ee9d32c5f` |
| 6 | Lv.6 | `pets/husky/level-6.webp` | ✅ WEBP 512×512 RGBA | 13,910 | 320×320 | 12,494 | `a33d1a9a4f6f` |
| 7 | Lv.7 | `pets/husky/level-7.webp` | ✅ WEBP 512×512 RGBA | 11,604 | 320×320 | 10,142 | `a162049f2992` |
| 8 | Lv.8 | `pets/husky/level-8.webp` | ✅ WEBP 512×512 RGBA | 14,600 | 320×320 | 13,056 | `c85a38289040` |

### 6.43 `golden-retriever` · 金毛（萌宠系，🦮，`#F9DCA4`）

- 输出目录：`apps/web/public/pets/golden-retriever/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 252,910 B，源图 207,338 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/golden-retriever/level-1.webp` | ✅ WEBP 512×512 RGBA | 23,020 | 500×500 | 19,028 | `304cc61f067a` |
| 2 | Lv.2 | `pets/golden-retriever/level-2.webp` | ✅ WEBP 512×512 RGBA | 40,412 | 500×500 | 32,288 | `1991a0d62b16` |
| 3 | Lv.3 | `pets/golden-retriever/level-3.webp` | ✅ WEBP 512×512 RGBA | 30,746 | 500×500 | 25,312 | `c7b03aceba68` |
| 4 | Lv.4 | `pets/golden-retriever/level-4.webp` | ✅ WEBP 512×512 RGBA | 34,558 | 500×500 | 29,650 | `3cc78cec07bb` |
| 5 | Lv.5 | `pets/golden-retriever/level-5.webp` | ✅ WEBP 512×512 RGBA | 33,366 | 500×500 | 26,966 | `ad49176c8c83` |
| 6 | Lv.6 | `pets/golden-retriever/level-6.webp` | ✅ WEBP 512×512 RGBA | 34,810 | 500×500 | 28,434 | `41e14565a805` |
| 7 | Lv.7 | `pets/golden-retriever/level-7.webp` | ✅ WEBP 512×512 RGBA | 32,356 | 500×500 | 26,998 | `b6f2335dbf96` |
| 8 | Lv.8 | `pets/golden-retriever/level-8.webp` | ✅ WEBP 512×512 RGBA | 23,642 | 500×500 | 18,662 | `be78266e7d64` |

### 6.44 `garfield` · 加菲猫（动画系，🐱，`#FFDCC0`）

- 输出目录：`apps/web/public/pets/garfield/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 260,630 B，源图 215,730 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/garfield/level-1.webp` | ✅ WEBP 512×512 RGBA | 21,612 | 500×500 | 18,104 | `43d9374c8c2e` |
| 2 | Lv.2 | `pets/garfield/level-2.webp` | ✅ WEBP 512×512 RGBA | 18,926 | 320×320 | 17,316 | `04ef924ceb6a` |
| 3 | Lv.3 | `pets/garfield/level-3.webp` | ✅ WEBP 512×512 RGBA | 49,570 | 500×500 | 39,864 | `45236d946252` |
| 4 | Lv.4 | `pets/garfield/level-4.webp` | ✅ WEBP 512×512 RGBA | 33,466 | 500×500 | 27,284 | `850d322dbf6d` |
| 5 | Lv.5 | `pets/garfield/level-5.webp` | ✅ WEBP 512×512 RGBA | 35,046 | 500×500 | 29,596 | `7ee154e85d89` |
| 6 | Lv.6 | `pets/garfield/level-6.webp` | ✅ WEBP 512×512 RGBA | 37,366 | 500×500 | 31,518 | `a2ebb2909863` |
| 7 | Lv.7 | `pets/garfield/level-7.webp` | ✅ WEBP 512×512 RGBA | 32,168 | 500×500 | 25,706 | `60e82a3944db` |
| 8 | Lv.8 | `pets/garfield/level-8.webp` | ✅ WEBP 512×512 RGBA | 32,476 | 500×500 | 26,342 | `878a90426a45` |

### 6.45 `curl-ear-rabbit` · 垂耳兔（萌宠系，🐰，`#FBE0EA`）

- 输出目录：`apps/web/public/pets/curl-ear-rabbit/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 482,476 B，源图 340,592 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/curl-ear-rabbit/level-1.webp` | ✅ WEBP 512×512 RGBA | 48,176 | 433×577 | 33,006 | `0337d98b9b3e` |
| 2 | Lv.2 | `pets/curl-ear-rabbit/level-2.webp` | ✅ WEBP 512×512 RGBA | 68,614 | 433×577 | 49,474 | `2a5cb25cabfa` |
| 3 | Lv.3 | `pets/curl-ear-rabbit/level-3.webp` | ✅ WEBP 512×512 RGBA | 51,018 | 433×577 | 35,126 | `d3b33da32ea2` |
| 4 | Lv.4 | `pets/curl-ear-rabbit/level-4.webp` | ✅ WEBP 512×512 RGBA | 69,442 | 433×577 | 50,500 | `3ecf018e0870` |
| 5 | Lv.5 | `pets/curl-ear-rabbit/level-5.webp` | ✅ WEBP 512×512 RGBA | 61,596 | 433×577 | 42,594 | `8392ddcbf82e` |
| 6 | Lv.6 | `pets/curl-ear-rabbit/level-6.webp` | ✅ WEBP 512×512 RGBA | 49,220 | 433×577 | 28,132 | `2b5cf969fe0b` |
| 7 | Lv.7 | `pets/curl-ear-rabbit/level-7.webp` | ✅ WEBP 512×512 RGBA | 55,838 | 433×577 | 39,920 | `6c84023f5dc4` |
| 8 | Lv.8 | `pets/curl-ear-rabbit/level-8.webp` | ✅ WEBP 512×512 RGBA | 78,572 | 433×577 | 61,840 | `fa47d66fbc3f` |

### 6.46 `azure-dragon` · 青龙（山海系，🐉，`#C8F2E8`）

- 输出目录：`apps/web/public/pets/azure-dragon/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 127,858 B，源图 113,026 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/azure-dragon/level-1.webp` | ✅ WEBP 512×512 RGBA | 12,220 | 320×320 | 10,554 | `cc44dfed5d37` |
| 2 | Lv.2 | `pets/azure-dragon/level-2.webp` | ✅ WEBP 512×512 RGBA | 14,658 | 320×320 | 12,682 | `a3d908537f5e` |
| 3 | Lv.3 | `pets/azure-dragon/level-3.webp` | ✅ WEBP 512×512 RGBA | 15,678 | 320×320 | 13,946 | `b477c533a53e` |
| 4 | Lv.4 | `pets/azure-dragon/level-4.webp` | ✅ WEBP 512×512 RGBA | 14,672 | 320×320 | 13,046 | `504d766071db` |
| 5 | Lv.5 | `pets/azure-dragon/level-5.webp` | ✅ WEBP 512×512 RGBA | 14,668 | 320×320 | 12,976 | `35025e56f2ff` |
| 6 | Lv.6 | `pets/azure-dragon/level-6.webp` | ✅ WEBP 512×512 RGBA | 18,090 | 320×320 | 16,032 | `0bedbf1cce71` |
| 7 | Lv.7 | `pets/azure-dragon/level-7.webp` | ✅ WEBP 512×512 RGBA | 17,174 | 320×320 | 15,420 | `b74b8cb815b7` |
| 8 | Lv.8 | `pets/azure-dragon/level-8.webp` | ✅ WEBP 512×512 RGBA | 20,698 | 320×320 | 18,370 | `0a0c57faeace` |

### 6.47 `angora-rabbit` · 安哥拉兔（萌宠系，🐇，`#EFE6FF`）

- 输出目录：`apps/web/public/pets/angora-rabbit/`（`level-1.webp` … `level-8.webp`）
- 阶段：8/8 齐全；本宠输出 455,150 B，源图 324,332 B；8 个阶段输出哈希互不相同

| 阶段 | 标签 | 输出文件（相对 `public/`） | 校验 | 输出字节 | 源图尺寸 | 源图字节 | 输出 SHA-256 前 12 位 |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 1 | Lv.1 | `pets/angora-rabbit/level-1.webp` | ✅ WEBP 512×512 RGBA | 53,004 | 433×577 | 37,166 | `78ad7b38a08c` |
| 2 | Lv.2 | `pets/angora-rabbit/level-2.webp` | ✅ WEBP 512×512 RGBA | 61,784 | 433×577 | 44,546 | `4cfc3088f9fb` |
| 3 | Lv.3 | `pets/angora-rabbit/level-3.webp` | ✅ WEBP 512×512 RGBA | 51,604 | 433×577 | 37,116 | `53d685d2f8ae` |
| 4 | Lv.4 | `pets/angora-rabbit/level-4.webp` | ✅ WEBP 512×512 RGBA | 65,964 | 433×577 | 51,862 | `d86b8c593eaa` |
| 5 | Lv.5 | `pets/angora-rabbit/level-5.webp` | ✅ WEBP 512×512 RGBA | 48,870 | 433×577 | 33,368 | `4041a4221576` |
| 6 | Lv.6 | `pets/angora-rabbit/level-6.webp` | ✅ WEBP 512×512 RGBA | 57,084 | 433×577 | 39,970 | `f3802f7bf310` |
| 7 | Lv.7 | `pets/angora-rabbit/level-7.webp` | ✅ WEBP 512×512 RGBA | 60,608 | 433×577 | 42,128 | `92e09dc45e70` |
| 8 | Lv.8 | `pets/angora-rabbit/level-8.webp` | ✅ WEBP 512×512 RGBA | 56,232 | 433×577 | 38,176 | `0bc17d991133` |

## 7. 体积、格式与保真校验

### 7.1 转换方法

- 工具：Python 3.14.8 + Pillow 13.0.0（系统 Python，WebP 支持可用）。
- 流程：打开站点原始 WebP → 转 `RGBA` → 若最长边 >512 则用 LANCZOS 等比缩小到最长边 512（**不放大**）→ 居中放入 512×512 透明画布（四周保留透明留白）→ `save(..., "WEBP", quality=88, method=4)`。
- 原始图像尺寸不统一（最小 300×170，最宽 666×374，最高 481×768；多数为 320×320、500×500、433×577、375×500、300×N）。因不放大，300×300 等小图在 512 画布中有效像素仍为 300×300 居中，其余为透明区域；所有图在 `object-fit: contain` 下观感与源站一致，且不引入放大模糊。
- `egg.webp` 不转换：直接复制站点 `https://kuketang.cn/pet-garden/avatar/egg.webp` 的原始字节（500×500 RGBA WebP）。

### 7.2 体积控制核对

| 指标 | 数值 | 限制 | 是否满足 |
| --- | ---: | ---: | --- |
| 单张最大 | 88,966 B | ≤150 KB（153,600 B） | ✅ |
| 单张平均 | 24,982 B | — | — |
| 阶段图总计 | 9,393,414 B（8.96 MiB） | — | — |
| `public/pets/` 全目录 | 9,466,024 B（9.03 MiB） | ≤20 MB（建议） | ✅ |
| 超过 150 KB 的文件数 | 0 | 0 | ✅ |

> 输出阶段图比源图（7.46 MiB）略大，原因是统一补成 512×512 画布并以质量 88 重新编码；全目录仍远低于 20 MB 上限。

### 7.3 保真度与完整性校验

- 文件头：全部 376 张以 `RIFF` 开头且第 8–12 字节为 `WEBP`；Pillow `verify()`/`load()` 全部通过。
- 尺寸/模式：全部 `WEBP`、`(512, 512)`、`RGBA`；alpha 通道最大值均为 255（非全透明空图）。
- 唯一性：每只宠物 8 个阶段 SHA-256 互不相同；全库 376 个 SHA-256 无任何重复（未用同一张图冒充多个阶段）。
- 保真度：将输出图与源图同位置等比适配（不放大、透明画布）后合成到白底，计算 512×512 RGBA/RGB 平均绝对差（MAD，0–255 标度）：**平均 0.461，最大 1.063**（`garfield/level-3.webp`），肉眼无可辨差异。
- `pets.json` 校验：`version=1`；47 只；`id` 全为 ASCII 小写短横线格式且唯一；每只字段严格为 `id/name/emoji/color/stages`；`stages` 长度 8、`level` 依次 1..8、`label` `Lv.1`..`Lv.8`、`image` 为 `pets/<id>/level-<n>.webp`（无前导 `/`、无重复 base 名）；`color` 均为 `#RRGGBB`；所引用文件全部存在。
- `egg.webp`：与站点原始字节逐字节一致（SHA-256 相同）。
- 目录无多余/临时文件（全部文件 = 376 阶段图 + `egg.webp` + `pets.json` + `LICENSE.md`）。

## 8. 异常、缺口与风险

### 8.1 缺口与异常

- **缺口：无**。47 只 × 8 阶段 = 376 个 URL 全部 200 且为有效 WebP；`egg.webp` 同样 200。
- 下载重试：并发下载时共 2 个 URL 首次尝试失败、自动重试后成功（`succulent-spirit/8, ragdoll-cat/6`），最终失败 0；未出现 403/防盗链拦截。
- 站点路径差异：图谱脚本中阶段图写作根路径 `/avatar/<id>/<n>.webp`，蛋图写作 `./avatar/egg.webp`；部署目录 `/pet-garden/avatar/...` 同样可用且与根路径返回相同字节（已核对 `llama/1.webp` 的 SHA-256 一致）。本地已统一为 `pets/<id>/level-<n>.webp` 相对路径，避免依赖站点 base。
- 源图宽高比不统一（多数为竖版 375×500 / 433×577，也有横版 666×374，如 `tiger-striped-cat/7.webp`）；本地用“等比适配 + 透明留白”统一为正方形，不裁切。
- 404 探测：`assets/float.js`、`assets/electron-patch.js`（本地客户端脚本，与本任务无关）以及 `avatar/llama/1.png`、`avatars/llama/1.webp`、`pets/llama/1.webp`（猜测路径）均为 404，不影响素材完整性。

### 8.2 数据注意点

- **重名**：站点中 `tabby-cat` 与 `tiger-striped-cat` 的中文名均为“虎斑猫”（`description` 亦同）；按“使用参考站中文名”保留原文，不做擅自改名。前端请以 `id` 作为 key。
- **emoji 兜底为本项目补充**（非站点数据；部分为语义近似）：`vermilion-bird` 用 🔥（朱雀/火鸟，避免 🐦‍🔥 在旧系统缺字）、`red-panda` 用 🦝、`pixiu` 用 🪙（招财瑞兽）、`suanni` 用 🦁；`succulent-spirit` 用 🪴 属直接对应，`capybara` 用 🦫 为近似。`black-cat`（🐈‍⬛）与 `polar-bear`（🐻‍❄️）为 ZWJ 组合 emoji，在较旧系统上可能显示为两个符号，此时仍有 `name` 与 `color` 兜底。
- **color**：47 个 `#RRGGBB` 均为低饱和粉彩色，按宠物主色/气质挑选，互不重复；属本项目 UI 元数据，可按设计需要调整。
- **阶段命名**：站点没有 Lv 之外的专名，`label` 统一为 `Lv.1`–`Lv.8`；`pet-show.html` 的按钮角标只显示数字 1–8。
- **排序**：`pets.json` 使用 `pre-dat` 原始宠物数组顺序（即图谱页“全部”默认顺序）。图谱页底部分组顺序为 精灵系→山海系→动画系→萌宠系，分组筛选后仍保持原始数组相对顺序；如需按分组重排，可按第 4 节映射处理。

### 8.3 风险与后续建议

- **授权凭证**：当前授权事实来自用户 2026-12-30 的确认；本目录不包含授权聊天记录。建议用户将作者授权记录（截图/导出）与 `LICENSE.md` 一并归档；若授权范围仅覆盖“宠物阶段图”而不含蛋图，请与作者确认 `egg.webp` 或移除之（前端已有 emoji/颜色兜底）。
- **站点页面无正式版权行**：`pet-garden` 及相关脚本、根域首页中均未检索到 `©`、`版权`、`Copyright`、`ICP`、`备案` 字样；仅在 meta、关于页、锁屏页出现“酷课堂™ / 班级宠物园 / ClassPetGarden”品牌声明（原文已摘录进 `LICENSE.md`）。如作者提供正式书面许可或版权声明，应以其为准更新 `LICENSE.md`。
- **热链**：运行时全部使用本地 `pets/` 资源，不请求 `kuketang.cn`。后续请勿把 `pets.json` 的 `image` 改回站点 URL。
- **站点变更**：参考站可能更新宠物清单、替换图片或调整授权；本目录只反映 2026-12-30 抓取结果。若将来升级素材，应递增 `pets.json` 的 `version` 并重跑本核对表。
- **部署 base**：`image` 为 `pets/...` 相对路径（无前导 `/`）。Vite 下请用 `import.meta.env.BASE_URL + stage.image`（或等价工具）拼接；若把 `pets.json` 与图片部署在子路径下，`BASE_URL` 需包含该子路径且不带重复 `pets/`。

## 9. 复现方法

### 9.1 线索抓取（curl，Windows Git Bash / bash 可用）

```bash
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
mkdir -p /tmp/pets-work && cd /tmp/pets-work
BASE=https://kuketang.cn/pet-garden
curl -sSL -A "$UA" -o pet-show.html "$BASE/pet-show.html"
curl -sSL -A "$UA" -o pet-index.html "$BASE/"
# 从 pet-show.html 找到 ./assets/pet-show-CJcl9XwM.js 与 ./assets/pre-dat-4nnyh8k0.js；从 index.html 找到 ./assets/index-tTij_sWh.js
curl -sSL -A "$UA" -o pre-dat.js "$BASE/assets/pre-dat-4nnyh8k0.js"        # 图谱用 bundle
curl -sSL -A "$UA" -o pre-dat.prod.js "$BASE/assets/pre-dat.js"           # 主应用实际加载的 Pets 模块（?_163660 仅为缓存参数）
curl -sSL -A "$UA" -o pet-show.js "$BASE/assets/pet-show-CJcl9XwM.js"
curl -sSL -A "$UA" -o loader.js "$BASE/assets/index-tTij_sWh.js"
# loader 中动态 import("./index-eevGCusX.js")（主应用），其中可见 ./avatar/egg.webp
curl -sSL -A "$UA" -o app.js "$BASE/assets/index-eevGCusX.js"
curl -sSL -A "$UA" -o egg.webp "$BASE/avatar/egg.webp"
```

### 9.2 下载 + 转换 + 校验脚本片段（Python 3 + Pillow）

> 以下片段与本次实际使用的脚本逻辑一致（本次实际脚本放在系统临时目录，未写入仓库 `scripts/`，以免与 B 的工作冲突）。运行前退出码应为 0，并输出 `checked 47 pets / 376 stages / 0 problems`。

```python
# save as fetch_pets.py; run: python fetch_pets.py <work_dir> <output_pets_dir>
import os, re, sys, json, time, hashlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

BASE = "https://kuketang.cn/pet-garden"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
CAN, QUALITY, METHOD = 512, 88, 4

def get(url, referer=BASE + "/pet-show.html", tries=4):
    for n in range(1, tries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": referer,
                                                       "Accept": "image/webp,image/*,*/*;q=0.8"})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
                if r.status == 200 and data:
                    return data
        except Exception as e:
            if n == tries: raise
            time.sleep(1.5 * n)

def main(work, out):
    os.makedirs(work, exist_ok=True); os.makedirs(out, exist_ok=True)
    # 1) 宠物清单与分组：来自 pre-dat-4nnyh8k0.js（哈希见 docs 第 2 节）
    pre = get(BASE + "/assets/pre-dat-4nnyh8k0.js", BASE + "/").decode("utf-8")
    m = re.search(r"const s=(\[\{name:.*?\}\])", pre)
    pets = json.loads(m.group(1).replace("name:", '"name":').replace("id:", '"id":').replace("description:", '"description":'))
    assert len(pets) == 47
    # 2) 蛋图（原样保存）
    egg = get(BASE + "/avatar/egg.webp")
    assert egg[:4] == b"RIFF" and egg[8:12] == b"WEBP"
    open(os.path.join(out, "egg.webp"), "wb").write(egg)
    # 3) 下载 47x8 张阶段图到 work/raw/<id>/<n>.webp
    def grab(pid, lv):
        p = os.path.join(work, "raw", pid, f"{lv}.webp")
        if not os.path.isfile(p):
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, "wb").write(get(f"{BASE}/avatar/{pid}/{lv}.webp"))
        return p
    with ThreadPoolExecutor(max_workers=8) as ex:
        raw = {(p["id"], lv): ex.submit(grab, p["id"], lv) for p in pets for lv in range(1, 9)}
    raw = {k: f.result() for k, f in raw.items()}
    # 4) 统一为 512x512 透明画布 WebP（最长边 >512 才等比缩小，不放大）
    def convert(pid, lv):
        im = Image.open(raw[(pid, lv)]).convert("RGBA")
        w, h = im.size; s = min(1.0, CAN / max(w, h))
        nw, nh = max(1, round(w * s)), max(1, round(h * s))
        if (nw, nh) != (w, h): im = im.resize((nw, nh), Image.LANCZOS)
        canvas = Image.new("RGBA", (CAN, CAN), (0, 0, 0, 0))
        canvas.paste(im, ((CAN - nw) // 2, (CAN - nh) // 2))  # RGBA 直接覆盖，避免 alpha 二次相乘
        d = os.path.join(out, pid); os.makedirs(d, exist_ok=True)
        dst = os.path.join(d, f"level-{lv}.webp")
        canvas.save(dst, "WEBP", quality=QUALITY, method=METHOD)
        return dst
    with ThreadPoolExecutor(max_workers=8) as ex:
        done = list(ex.map(lambda k: convert(*k), raw))
    # 5) 校验：文件头/Pillow/尺寸/模式/每宠 8 阶段互异
    problems, all_hex = [], set()
    for p in pets:
        seen = set()
        for lv in range(1, 9):
            fp = os.path.join(out, p["id"], f"level-{lv}.webp")
            b = open(fp, "rb").read()
            if not b or b[:4] != b"RIFF" or b[8:12] != b"WEBP": problems.append(fp)
            im = Image.open(fp); im.load()
            if (im.format, im.size, im.mode) != ("WEBP", (CAN, CAN), "RGBA"): problems.append(fp)
            seen.add(hashlib.sha256(b).hexdigest())
        if len(seen) != 8: problems.append(p["id"] + ": duplicate stage")
        all_hex |= seen
    print(f"checked {len(pets)} pets / {len(pets) * 8} stages / {len(problems)} problems / unique {len(all_hex)}")
    assert not problems and len(all_hex) == 376

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
```

> **复现验证（2026-12-30）**：按上述片段在临时目录完整重跑，输出 `checked 47 pets / 376 stages / 0 problems / unique 376`；376 张阶段图与 `egg.webp` 均与本仓库产物**逐字节一致**（SHA-256 全部相同）。环境：Python 3.14.8 + Pillow 13.0.0；转换使用多线程 `ThreadPoolExecutor(8)`，约 1 分钟完成（含重新下载）。

`pets.json` 由上面的 `pets` 清单按原序生成（`level` 1..8、`label` `Lv.N`、`image` `pets/<id>/level-<n>.webp`），`emoji`/`color` 取 `apps/web/public/pets/pets.json` 中现有值或第 5 节表格。
