import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * base: './' → 产物使用相对路径，配合 HashRouter 可部署在 GitHub Pages 任意子路径下。
 *
 * PWA（vite-plugin-pwa / Workbox generateSW，仅 production 构建生成，dev 不注册）：
 *  - registerType: 'prompt' → 新版本 Service Worker 进入 waiting 后不自动 skipWaiting / reload，
 *    由 src/pwa/UpdatePrompt.tsx 显示「发现新版本」提示，用户点击后才更新并刷新；
 *  - base './' 时 manifest 的 start_url / scope 与 SW 注册地址均为相对路径（'./'、'./sw.js'），
 *    相对 manifest 自身 URL 解析：本地根路径与 GitHub Pages 子路径（/<repo>/）都可工作；
 *  - 预缓存仅 app shell（index.html、JS/CSS、应用图标、pets.json 清单）；376 张宠物图片不预缓存，
 *    由运行时 CacheFirst 按需缓存（上限 160 条 / 30 天），不匹配 Worker/API 等其他请求。
 */
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      strategies: 'generateSW',
      filename: 'sw.js',
      manifestFilename: 'manifest.webmanifest',
      includeAssets: ['pwa/apple-touch-icon.png', 'pets/pets.json'],
      manifest: {
        name: '班级宠物 · 成长乐园',
        short_name: '班级宠物',
        description:
          '给英语老师自用的班级积分宠物养成网站：自定义规则加减分、单课反馈表导入、8 级成长曲线与 8 阶段宠物、学期归档。数据保存在本机浏览器。',
        lang: 'zh-CN',
        display: 'standalone',
        start_url: './',
        scope: './',
        theme_color: '#7C5CFC',
        background_color: '#FFF9F2',
        categories: ['education', 'productivity'],
        icons: [
          { src: 'pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'pwa/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html}'],
        globIgnores: ['pets/**', 'pwa/**'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: false,
        skipWaiting: false,
        runtimeCaching: [
          {
            // 宠物素材图（public/pets/<petId>/level-N.webp）：按需缓存，不预缓存 376 张
            urlPattern: /\/pets\/.+\.(?:webp|png|jpe?g|svg)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'class-pets-pet-images-v1',
              expiration: { maxEntries: 160, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
