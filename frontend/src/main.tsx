import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { initI18n } from './i18n';
import './index.css';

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

function renderApp() {
  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>,
  );
}

// 현재 언어(URL 경로 → 쿠키 → ko) 메시지 청크 1개만 먼저 내려받은 뒤 React 를 마운트한다.
// 그동안 index.html 인라인 스플래시가 첫 화면을 지킨다.
// (React Query · 스타터 로그인 화면은 라우트 지연 청크로 빠져 있어 여기서는 쓰지 않는다)
initI18n()
  .catch((error) => {
    console.error('[i18n] 초기 언어를 불러오지 못했습니다', error);
  })
  .finally(renderApp);
