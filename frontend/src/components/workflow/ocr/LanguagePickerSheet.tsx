import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Languages, Plus, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../ui/Button';
import { cn } from '../../../utils/cn';
import { useModalHistoryBack } from '../../../hooks/useModalHistoryBack';
import {
  filterLocalOcrLanguages,
  localOcrLangLabel,
  localOcrLangSubtitle,
  type LocalOcrLangCode,
} from '../../../utils/localOcrLanguages';

export interface LanguagePickerSheetProps {
  /** 이미 메인 카드 목록에 있는 언어 — 목록에 `추가됨` 배지로 보여 주고 다시 고를 수 없다. */
  added: readonly LocalOcrLangCode[];
  /** `N개 추가` 확인 — 고른 순서대로 언어 코드를 넘긴다. */
  onAdd: (codes: LocalOcrLangCode[]) => void;
  onClose: () => void;
}

/**
 * 무료 텍스트 인식의 `+ 언어 추가` 하단 시트.
 *
 * - 인식 텍스트 모달(`OcrTextModal`)과 같은 **아래에서 올라오는 시트**(모바일 `items-end` · 데스크톱 가운데 모달).
 * - 위쪽 검색 입력창으로 코드 · 현지어 · 영문 · 한국어 이름을 검색하고, 스크롤되는 전체 언어 목록에서
 *   **개수 제한 없이 여러 개**를 체크한다(이미 카드로 있는 언어는 `추가됨` 배지).
 * - 아래 고정 버튼 `취소` / `N개 추가` — 확인하면 메인 체크카드 목록에 카드가 더해진다.
 *   (한 번에 선택해 인식할 수 있는 언어는 최대 2개라, 자리가 없으면 카드만 추가되고 안내가 뜬다)
 * - 바깥 배경 탭 · `ESC` · 우상단 `×` · 모바일 뒤로가기(`popstate`)로 닫힌다.
 */
export default function LanguagePickerSheet({ added, onAdd, onClose }: LanguagePickerSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<LocalOcrLangCode>>(() => new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  const addedSet = useMemo(() => new Set<LocalOcrLangCode>(added), [added]);
  const results = useMemo(() => filterLocalOcrLanguages(query), [query]);

  // ESC 닫기 + 배경 스크롤 잠금
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // 연 직후 검색 입력창에 초점 — 바로 타이핑해 찾을 수 있게 한다.
  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // 모바일 뒤로가기 → 시트만 닫고 `/ocr`(3단계)에 그대로 머문다.
  useModalHistoryBack(onClose);

  const toggle = (code: LocalOcrLangCode) => {
    if (addedSet.has(code)) return;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleConfirm = () => {
    if (selected.size === 0) return;
    onAdd([...selected]);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="ocr-lang-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={t('ocr.local.sheet.title')}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-testid="ocr-lang-sheet-dialog"
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 sm:max-h-[82vh] sm:max-w-lg sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-slate-200 px-4 py-3 sm:px-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <Languages className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold text-slate-900">{t('ocr.local.sheet.title')}</p>
            <p className="truncate text-[11.5px] font-medium text-slate-500">
              {t('ocr.local.sheet.hint')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('action.close')}
            data-testid="ocr-lang-sheet-close-x"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 active:scale-95"
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {/* 검색 */}
        <div className="shrink-0 px-4 pt-3 pb-2 sm:px-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              ref={searchRef}
              data-testid="ocr-lang-sheet-search"
              type="search"
              inputMode="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('ocr.local.sheet.searchAria')}
              placeholder={t('ocr.local.sheet.searchPlaceholder')}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-9 text-[13px] text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
            {query.length > 0 && (
              <button
                type="button"
                data-testid="ocr-lang-sheet-search-clear"
                aria-label={t('ocr.local.sheet.searchClear')}
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px]">
            <span className="font-medium text-slate-500">{t('ocr.local.sheet.limitNote')}</span>
            <span
              data-testid="ocr-lang-sheet-selected-count"
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums',
                selected.size > 0 ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500',
              )}
            >
              {t('ocr.local.sheet.selectedCount', { 0: selected.size })}
            </span>
          </div>
        </div>

        {/* 전체 언어 목록 (스크롤) */}
        <div
          data-testid="ocr-lang-sheet-list"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100"
        >
          {results.length === 0 ? (
            <div
              data-testid="ocr-lang-sheet-empty"
              className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center"
            >
              <Search className="h-7 w-7 text-slate-300" aria-hidden />
              <p className="break-keep text-[12.5px] font-medium text-slate-500">
                {t('ocr.local.sheet.empty')}
              </p>
            </div>
          ) : (
            <ul role="listbox" aria-multiselectable="true" aria-label={t('ocr.local.sheet.listAria')}>
              {results.map((entry) => {
                const code = entry.code as LocalOcrLangCode;
                const already = addedSet.has(code);
                const checked = already || selected.has(code);
                const primary = localOcrLangLabel(code, t);
                const subtitle = localOcrLangSubtitle(code, t);
                return (
                  <li key={code}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-disabled={already || undefined}
                      disabled={already}
                      data-testid={`ocr-lang-option-${code}`}
                      data-added={already ? 'true' : 'false'}
                      data-checked={checked ? 'true' : 'false'}
                      onClick={() => toggle(code)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors sm:px-5',
                        already
                          ? 'cursor-default bg-slate-50/70'
                          : selected.has(code)
                            ? 'bg-blue-50/70'
                            : 'hover:bg-slate-50 active:bg-slate-100',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                          already
                            ? 'border-slate-200 bg-slate-200 text-slate-500'
                            : selected.has(code)
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white text-transparent',
                        )}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block truncate text-[13.5px] font-semibold',
                            already ? 'text-slate-500' : 'text-slate-800',
                          )}
                        >
                          {primary}
                        </span>
                        {subtitle && (
                          <span className="block truncate text-[11.5px] text-slate-500">
                            {subtitle}
                          </span>
                        )}
                      </span>
                      {already && (
                        <span
                          data-testid={`ocr-lang-added-badge-${code}`}
                          className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-600"
                        >
                          {t('ocr.local.sheet.added')}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 하단 고정 버튼 */}
        <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <Button
            variant="secondary"
            size="md"
            data-testid="ocr-lang-sheet-cancel"
            onClick={onClose}
            className="flex-1"
          >
            {t('action.cancel')}
          </Button>
          <Button
            size="md"
            data-testid="ocr-lang-sheet-confirm"
            disabled={selected.size === 0}
            onClick={handleConfirm}
            icon={<Plus className="h-4 w-4 shrink-0" aria-hidden />}
            className="min-w-0 flex-[1.4]"
          >
            {t('ocr.local.sheet.addCount', { 0: selected.size })}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
