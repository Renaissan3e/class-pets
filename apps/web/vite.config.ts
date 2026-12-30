import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// base: './' → 产物使用相对路径，配合 HashRouter 可部署在 GitHub Pages 任意子路径下
export default defineConfig({
  base: './',
  plugins: [react()],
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
