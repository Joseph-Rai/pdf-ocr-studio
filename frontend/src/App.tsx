import { useEffect } from 'react';
import AppRoutes from './routes/AppRoutes';
import { initPwaInstall } from './store/usePwaInstallStore';

export default function App() {
  // "홈 화면에 추가" 안내용 전역 리스너 — 앱이 열리는 즉시 한 번만 붙인다.
  useEffect(() => {
    initPwaInstall();
  }, []);

  return <AppRoutes />;
}
