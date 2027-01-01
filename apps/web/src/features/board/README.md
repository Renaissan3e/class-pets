# features/board（课堂大屏 `/board`）

- `BoardPage.tsx`：默认导出 `BoardPage`，全屏只读覆盖层（`position: fixed; inset: 0; z-index: 100`）。
- `pets.ts`：加载 `${import.meta.env.BASE_URL}pets/pets.json` 并在模块级缓存；图片地址 `petImageUrl(stage.image)`；加载失败由卡片降级为 emoji + 主题色圆形。
- `board.css`：只作用于 `.cpb-*`，不修改全局样式。
- `exportImage.ts`：大屏「导出图片」本地 Canvas 绘制（宽 1600px、高度随人数自适应、最多 6 列；同源宠物图 `level-N.webp` 按当前成长值取级，加载失败/无宠物定义用 `pets/egg.webp` 兜底；文件名 `班级宠物-<班级名>-<YYYY-MM-DD>.png`）。绘制只读快照，不写数据、不请求外网。

## 响应式 / 缩放规则

- 列×行密度分档仍由 `BoardPage.tsx` 的 `densityOf(count)` 决定（`data-density`）。
- 桌面（>900px）：行轨道为 `minmax(min-content, 1fr)`——空间足够时行等分撑满一屏（1920×1080 的 11/24/40 人均无滚动）；高度不足（短视口 / 高缩放）时行保持内容高度，`.cpb-grid` 纵向滚动，卡片不压扁。
- 窄屏（≤900px）：改为 2 列流式网格，行高 `max-content`（≤380px 单列），始终纵向滚动；工具栏右侧控件自动换行。
- 姓名 `.cpb-name` 不再 `nowrap/ellipsis`，超长自然换行；宠物图绝对定位在舞台内居中，避免图片固有尺寸撑高 min-content。
- 网格 `overflow-x: hidden; overflow-y: auto`，任何比例/缩放下不产生横向溢出。

## 导出图片验证

- 单测：`apps/web/tests/board-export.test.ts`（列数分档、画布高度、文件名/非法字符清洗）。
- 浏览器验收：无头 Edge 点击「导出图片」实际下载 PNG，校验文件名、尺寸、全部学生姓名/Lv/成长值绘制文本、同源图片与 egg 兜底。

## 大屏 PIN 约定（与设置页 `features/settings/BoardSection.tsx` 对齐）

```ts
pinSalt = 16 字节随机数 → 32 位小写 hex（crypto.getRandomValues）
pinHash = await sha256Hex(`${pinSalt}:${pin}`)   // 64 位小写 hex；pin 为 4–6 位纯数字
```

- 校验：`verifyPin(pin, pinHash, pinSalt)`（`./pin.ts`），只接受上述算法。
- 生成：`createPinCredential(pin, salt?) → { pinSalt, pinHash }`；也可单独用 `generatePinSalt()` 与 `computePinHash(pin, pinSalt)`。
- `settings.board.pinHash` 与 `pinSalt` 必须同时存在或同时为 `null`（core 的 `settings.update` 已校验）。
- 退出流程：点击“退出大屏”或按 Esc → 有 PIN 时弹 PIN 输入（4–6 位数字，错误可重试），通过后 `navigate('/')`；未设置 PIN 时弹二次确认“尚未设置大屏 PIN，仍要退出吗？”。
