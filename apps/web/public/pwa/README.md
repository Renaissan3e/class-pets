# PWA 图标资源

本目录是「班级宠物」的应用图标（PWA manifest 图标、maskable 图标与 iOS 主屏图标）。
全部为本地生成的 PNG，**不使用任何外部图片 / 字体 / 网络资源**。

| 文件 | 尺寸 | 用途 | 说明 |
| --- | --- | --- | --- |
| `icon-192.png` | 192×192 | manifest `purpose: any` | 紫色渐变圆角方形 + 奶油色蛋 + 紫色爪印 + 粉色爱心 |
| `icon-512.png` | 512×512 | manifest `purpose: any` | 同上（高清） |
| `icon-maskable-192.png` | 192×192 | manifest `purpose: maskable` | 全出血方形背景（无透明圆角），主体位于中心安全区内 |
| `icon-maskable-512.png` | 512×512 | manifest `purpose: maskable` | 同上（高清） |
| `apple-touch-icon.png` | 180×180 | iOS 主屏（`index.html` 引用） | 全出血方形，由系统自动裁圆角 |

- 主题色：`#7C5CFC`（主紫）；背景色：`#FFF9F2`（暖白）；点缀粉 `#FF7AB6`。
- 图标由 Pillow 以 4× 超采样离线绘制后缩放输出（无外部素材）；如后续需要品牌升级，按同一配色重新导出并保持文件名不变即可，manifest 与 `index.html` 无需改动。
- 这些图标由 `vite-plugin-pwa` 自动加入 Service Worker 预缓存（`manifest.icons` + `includeAssets`），保证离线时安装图标也可用。
- 标签页 favicon 位于 `public/` 根目录：`favicon-32x32.png`、`favicon-16x16.png`、`favicon.ico`（由 `pwa/icon-512.png` 以 Lanczos 缩放生成，同一套新品牌标），`index.html` 以 `./` 相对路径引用；`pwa/apple-touch-icon.png`（180×180）继续作为 apple-touch-icon 复用。构建产物中这些相对路径随 `base: './'` 可用于 GitHub Pages 子路径 `/class-pets/`。
- `public/pets/` 是宠物素材包（47 只 × 8 阶段），**不在**预缓存范围内，由运行时 `CacheFirst` 按需缓存。
