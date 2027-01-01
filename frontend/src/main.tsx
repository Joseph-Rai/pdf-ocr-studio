import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './i18n';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

const container = document.getElementById('root')!;

// index.html 에 인라인으로 넣은 로딩 스플래시는 React 첫 커밋이 #root 를 비우면 사라진다.
// 그때 스플래시 전용 인라인 스타일도 함께 정리한다(마운트 전에는 남아 있어야 깜빡임이 없다).
const splashStyle = document.getElementById('app-splash-style');
if (splashStyle && container.querySelector('.app-splash')) {
  const observer = new MutationObserver(() => {
    if (container.querySelector('.app-splash')) return;
    observer.disconnect();
    splashStyle.remove();
  });
  observer.observe(container, { childList: true });
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
