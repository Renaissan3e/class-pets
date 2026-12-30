# features/board（课堂大屏 `/board`）

- `BoardPage.tsx`：默认导出 `BoardPage`，全屏只读覆盖层（`position: fixed; inset: 0; z-index: 100`）。
- `pets.ts`：加载 `${import.meta.env.BASE_URL}pets/pets.json` 并在模块级缓存；图片地址 `petImageUrl(stage.image)`；加载失败由卡片降级为 emoji + 主题色圆形。
- `board.css`：只作用于 `.cpb-*`，不修改全局样式。

## 大屏 PIN 约定（与设置页 `features/settings/BoardSection.tsx` 对齐）

```ts
pinSalt = 16 字节随机数 → 32 位小写 hex（crypto.getRandomValues）
pinHash = await sha256Hex(`${pinSalt}:${pin}`)   // 64 位小写 hex；pin 为 4–6 位纯数字
```

- 校验：`verifyPin(pin, pinHash, pinSalt)`（`./pin.ts`），只接受上述算法。
- 生成：`createPinCredential(pin, salt?) → { pinSalt, pinHash }`；也可单独用 `generatePinSalt()` 与 `computePinHash(pin, pinSalt)`。
- `settings.board.pinHash` 与 `pinSalt` 必须同时存在或同时为 `null`（core 的 `settings.update` 已校验）。
- 退出流程：点击“退出大屏”或按 Esc → 有 PIN 时弹 PIN 输入（4–6 位数字，错误可重试），通过后 `navigate('/')`；未设置 PIN 时弹二次确认“尚未设置大屏 PIN，仍要退出吗？”。
