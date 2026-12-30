import { PawPrint } from 'lucide-react';

export function LoadingScreen({ message = '正在载入本地数据…' }: { message?: string }) {
  return (
    <div className="cp-loading" role="status" aria-live="polite">
      <div className="cp-loading-mark">
        <PawPrint size={30} strokeWidth={2.4} aria-hidden="true" />
      </div>
      <p>{message}</p>
    </div>
  );
}
