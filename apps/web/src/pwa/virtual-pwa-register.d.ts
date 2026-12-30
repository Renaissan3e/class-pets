/**
 * vite-plugin-pwa 虚拟模块 `virtual:pwa-register` 的最小类型声明。
 * （production 构建时为真实注册代码；dev 下由插件提供 no-op 存根。）
 */
declare module 'virtual:pwa-register' {
  export interface RegisterSWOptions {
    /** 立即注册（默认 false） */
    immediate?: boolean;
    /** 收到新版本（waiting）时回调；registerType: 'prompt' 下不自动刷新 */
    onNeedRefresh?: () => void;
    /** 首次安装完成、离线壳就绪时回调 */
    onOfflineReady?: () => void;
    /** 注册成功回调 */
    onRegistered?: (registration: ServiceWorkerRegistration | undefined) => void;
    onRegisteredSW?: (swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) => void;
    /** 注册/加载 workbox-window 失败回调 */
    onRegisterError?: (error: unknown) => void;
  }

  /**
   * 注册 Service Worker；返回 `updateSW(reloadPage?)`。
   * 在 prompt 模式下调用 `updateSW(true)` 会向 waiting SW 发送 SKIP_WAITING，
   * 新 SW 接管（controlling 事件）后页面会 reload。
   */
  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void>;
}
