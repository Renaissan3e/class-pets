import { defineConfig } from 'vitest/config';

// web 单元测试（node 环境 + fake-indexeddb）：数据层 / store 写路径 / 备份
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
