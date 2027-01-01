import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/cn';
import {
  filterLocalOcrLanguages,
  localOcrLangLabel,
  localOcrLangSubtitle,
  type LocalOcrLangCode,
} from '../../../utils/localOcrLanguages';

export interface OcrLanguageComboProps {
  lang: LocalOcrLangCode;
  disabled?: boolean;
  onChange: (code: LocalOcrLangCode) => void;
}

/**
 * 무료 AI 텍스트 인식의 **단일 검색 언어 콤보**.
 *
 * - 버튼을 누르면 아래에 검색 입력창 + 전체 지원 언어 목록이 열린다.
 * - 검색은 코드(`spa`) · 현지어(`日本語`) · 영문(`Spanish`) · 한국어(`스페인어`) · 별칭을 모두 훑는다.
 * - 목록에서 언어를 누르면 즉시 선택이 바뀌고 콤보가 닫힌다(한 번에 언어 하나).
 * - 바깥 탭 · `ESC` 로 닫히며, 키보드 `↑/↓/Enter` 로도 고를 수 있다.
 */
export default function OcrLanguageCombo({ lang, disabled = false, onChange }: OcrLanguageComboProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => filterLocalOcrLanguages(query), [query]);
  const currentLabel = localOcrLangLabel(lang, t);

  // 열림/닫힘 시 검색어 초기화 · 활성 항목을 현재 언어로
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(Math.max(0, filterLocalOcrLanguages('').findIndex((entry) => entry.code === lang)));
    const focusTimer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(focusTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // 바깥 탭으로 닫기
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [open]);

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  const select = (code: LocalOcrLangCode) => {
    onChange(code);
    close();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(results.length - 1, index + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === 'Enter') {
      const entry = results[activeIndex];
      if (entry) {
        event.preventDefault();
        select(entry.code as LocalOcrLangCode);
      }
    }
  };

  return (
    <div ref={rootRef} className="relative" data-testid="ocr-lang-combo">
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="ocr-lang-combo-listbox"
        aria-label={t('ocr.local.combo.aria')}
        data-testid="ocr-lang-combo-button"
        data-value={lang}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'flex h-12 w-full items-center gap-2 rounded-xl border bg-white px-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-60',
          open ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-300',
        )}
      >
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-slate-800 md:text-[15px]">
          {currentLabel}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-slate-400 transition-transform',
            open && 'rotate-180 text-blue-500',
          )}
          aria-hidden
        />
      </button>

      {open && (
        <div
          data-testid="ocr-lang-combo-popover"
          className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/15"
          onKeyDown={handleKeyDown}
        >
          {/* 검색 입력 */}
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                ref={searchRef}
                data-testid="ocr-lang-combo-search"
                type="search"
                inputMode="search"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={t('ocr.local.combo.searchAria')}
                aria-controls="ocr-lang-combo-listbox"
                aria-activedescendant={
                  results[activeIndex] ? `ocr-lang-option-${results[activeIndex].code}` : undefined
                }
                placeholder={t('ocr.local.combo.placeholder')}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pr-9 pl-8 text-[13px] text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  data-testid="ocr-lang-combo-clear"
                  aria-label={t('ocr.local.combo.clear')}
                  onClick={() => {
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                  className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </div>

          {/* 언어 목록 */}
          {results.length === 0 ? (
            <p
              data-testid="ocr-lang-combo-empty"
              className="break-keep px-4 py-6 text-center text-[12.5px] font-medium text-slate-500"
            >
              {t('ocr.local.combo.empty')}
            </p>
          ) : (
            <ul
              id="ocr-lang-combo-listbox"
              role="listbox"
              aria-label={t('ocr.local.combo.listAria')}
              data-testid="ocr-lang-combo-list"
              className="max-h-64 overflow-y-auto overscroll-contain py-1"
            >
              {results.map((entry, index) => {
                const code = entry.code as LocalOcrLangCode;
                const selected = code === lang;
                const active = index === activeIndex;
                const primary = localOcrLangLabel(code, t);
                const subtitle = localOcrLangSubtitle(code, t);
                return (
                  <li key={code} role="presentation">
                    <button
                      id={`ocr-lang-option-${code}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-testid={`ocr-lang-option-${code}`}
                      data-selected={selected ? 'true' : 'false'}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => select(code)}
                      className={cn(
                        'flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors',
                        selected
                          ? 'bg-blue-50/80'
                          : active
                            ? 'bg-slate-50'
                            : 'hover:bg-slate-50 active:bg-slate-100',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block truncate text-[13px] font-semibold',
                            selected ? 'text-blue-800' : 'text-slate-800',
                          )}
                        >
                          {primary}
                        </span>
                        {subtitle && (
                          <span className="block truncate text-[11px] text-slate-500">
                            {subtitle}
                          </span>
                        )}
                      </span>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-blue-600"
                          strokeWidth={3}
                          aria-hidden
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
