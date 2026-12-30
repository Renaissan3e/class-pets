/**
 * 应用根组件：初始化本地 store → 载入屏 → ToastProvider + HashRouter + AppLayout + 路由 + PWA 更新提示。
 * HashRouter 用于 GitHub Pages 等无法配置重写的静态托管（刷新不 404）。
 */
import { useEffect } from 'react';
import { HashRouter } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { LoadingScreen } from '../components/LoadingScreen';
import { ToastProvider } from '../components/ToastProvider';
import { UpdatePrompt } from '../pwa';
import { useAppStore } from '../store/appStore';
import { AppRoutes } from './routes';

export default function App() {
  const ready = useAppStore((state) => state.ready);
  const init = useAppStore((state) => state.init);

  useEffect(() => {
    void init();
  }, [init]);

  if (!ready) return <LoadingScreen />;

  return (
    <ToastProvider>
      <HashRouter>
        <AppLayout>
          <AppRoutes />
        </AppLayout>
      </HashRouter>
      <UpdatePrompt />
    </ToastProvider>
  );
}
