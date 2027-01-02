import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  SUPPORTED_LANGUAGES,
  currentLanguage,
  isLocaleLandingPath,
  languageShort,
  localeLandingPath,
  setLanguage,
  type LanguageCode,
} from '../../i18n';
import { landingFromPathname, landingPath } from '../../landing/landingPaths';
import { cn } from '../../utils/cn';

/**
 * 헤더의 언어 전환기 — 지구본 + 현재 언어 코드 버튼을 누르면 7개 언어 메뉴가 열린다.
 * 고른 언어는 `setLanguage` 로 그 언어 메시지 청크를 내려받아 반영되고 쿠키 `pdf_ocr_lang` 에 저장된다.
 */
export default function LanguageSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = currentLanguage();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectLanguage = (code: LanguageCode) => {
    void setLanguage(code);
    setOpen(false);
    // 검색 유입 전용 랜딩(`/pdf-ocr/` · `/doc-scanner/` …)에서는 그 페이지의 언어별 주소로 옮긴다.
    const landing = landingFromPathname(location.pathname);
    if (landing) {
      const target = landingPath(landing.id, code);
      const currentClean = location.pathname.replace(/\/+$/, '');
      if (currentClean !== target.replace(/\/+$/, '')) navigate(target);
      return;
    }
    // 랜딩 화면에서는 URL 접두사도 함께 바꾼다 (`/` ↔ `/en/` · `/ja/` …). 다른 단계는 URL 그대로 · 쿠키만.
    if (isLocaleLandingPath(location.pathname)) {
      const target = localeLandingPath(code);
      const currentClean = location.pathname.replace(/\/+$/, '') || '/';
      const targetClean = target.replace(/\/+$/, '') || '/';
      if (currentClean !== targetClean) navigate(target);
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0" data-testid="language-switcher-root">
      <button
        type="button"
        data-testid="language-switcher"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('lang.switcherLabel')}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-2 text-[11.5px] font-bold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
      >
        <Globe className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden />
        <span data-testid="language-switcher-code" className="leading-none">
          {languageShort(active)}
        </span>
        <ChevronDown
          className={cn('h-3 w-3 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          role="menu"
          data-testid="language-menu"
          aria-label={t('lang.menuLabel')}
          className="absolute right-0 top-[calc(100%+0.375rem)] z-50 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10"
        >
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isActive = lang.code === active;
            return (
              <li key={lang.code} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-testid={`language-option-${lang.code}`}
                  data-lang={lang.code}
                  onClick={() => selectLanguage(lang.code)}
                  className={cn(
                    'flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] font-semibold transition-colors',
                    isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex h-5 w-7 shrink-0 items-center justify-center rounded-md text-[10px] font-bold',
                      isActive ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {lang.short}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{lang.nativeName}</span>
                  {isActive && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
