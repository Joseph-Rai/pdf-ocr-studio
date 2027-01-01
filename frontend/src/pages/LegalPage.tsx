import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import AppHeader from '../components/ui/AppHeader';
import { setDocumentTitleKey } from '../i18n';
import { cn } from '../utils/cn';

export type LegalKind = 'privacy' | 'terms';

const PRIVACY_SECTIONS = [
  'overview',
  'files',
  'local',
  'vision',
  'drive',
  'analytics',
  'retention',
  'changes',
  'contact',
] as const;

const TERMS_SECTIONS = [
  'service',
  'documents',
  'acceptable',
  'ip',
  'thirdparty',
  'disclaimer',
  'changes',
  'contact',
] as const;

/**
 * `/privacy` · `/terms` — 개인정보처리방침 · 이용약관.
 *
 * - `/guide/api-key` 와 같은 결: 상단 앱 헤더 + 밝은 배경 + 흰 카드, 어두운 박스 없음.
 * - 문구는 7개 언어 `messages_*.properties` 의 `legal.*` 키에서 가져오고,
 *   본문의 `\n` 은 문단 · `• ` 로 시작하는 줄은 목록 항목으로 표시한다.
 * - 페이지에 들어오면 문서 제목 키를 바꿔 `<title>` · 메타 설명을 맞춘다(`setDocumentTitleKey`).
 */
export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sections = kind === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;
  const prefix = `legal.${kind}`;

  useEffect(() => {
    setDocumentTitleKey(kind === 'privacy' ? 'meta.privacyTitle' : 'meta.termsTitle');
    window.scrollTo(0, 0);
    return () => {
      setDocumentTitleKey('meta.title');
    };
  }, [kind]);

  return (
    <div data-testid={`legal-page-${kind}`} className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-56 bg-gradient-to-b from-blue-50/70 via-white/40 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-3xl px-4 pb-14 pt-5 md:px-6 md:pb-20 md:pt-10">
          <button
            type="button"
            data-testid="legal-back"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {t('legal.back')}
          </button>

          <div className="mt-4 flex items-start gap-3 md:mt-6 md:gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 md:h-12 md:w-12">
              {kind === 'privacy' ? (
                <ShieldCheck className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
              ) : (
                <FileText className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold tracking-tight text-slate-900 md:text-[30px]">
                {t(`${prefix}.title`)}
              </h1>
              <p className="mt-1 text-[12px] font-medium text-slate-500 md:text-[13px]">
                {t('legal.updated')}
              </p>
            </div>
          </div>

          <article className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60 md:mt-6 md:p-8">
            <p className="break-keep text-[13px] leading-relaxed text-slate-600 md:text-[14px]">
              {t(`${prefix}.intro`)}
            </p>

            <div className="mt-5 space-y-5 md:mt-7 md:space-y-6">
              {sections.map((id, index) => {
                const bodyLines = String(t(`${prefix}.${id}.body`))
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean);
                return (
                  <section key={id} data-testid={`legal-section-${id}`}>
                    <h2 className="flex items-center gap-2 text-[14.5px] font-bold tracking-tight text-slate-900 md:text-[16px]">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10.5px] font-bold text-blue-600">
                        {index + 1}
                      </span>
                      {t(`${prefix}.${id}.title`)}
                    </h2>
                    <div className="mt-1.5 space-y-1.5 pl-7">
                      {bodyLines.map((line, lineIndex) => {
                        const isBullet = line.startsWith('•');
                        const text = isBullet ? line.replace(/^•\s*/, '') : line;
                        return isBullet ? (
                          <p
                            key={lineIndex}
                            className="relative break-keep pl-3 text-[12.5px] leading-relaxed text-slate-600 before:absolute before:left-0 before:top-[0.55em] before:h-1 before:w-1 before:rounded-full before:bg-blue-400 md:text-[13.5px]"
                          >
                            {text}
                          </p>
                        ) : (
                          <p
                            key={lineIndex}
                            className="break-keep text-[12.5px] leading-relaxed text-slate-600 md:text-[13.5px]"
                          >
                            {text}
                          </p>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </article>

          <footer className="mt-6 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[12px] text-slate-400 md:mt-8">
            <Link
              to="/privacy"
              data-testid="legal-footer-privacy"
              aria-current={kind === 'privacy' ? 'page' : undefined}
              className={cn(
                'font-medium underline-offset-2 transition-colors hover:text-blue-600 hover:underline',
                kind === 'privacy' ? 'text-slate-700' : 'text-slate-500',
              )}
            >
              {t('legal.privacy.title')}
            </Link>
            <span aria-hidden>·</span>
            <Link
              to="/terms"
              data-testid="legal-footer-terms"
              aria-current={kind === 'terms' ? 'page' : undefined}
              className={cn(
                'font-medium underline-offset-2 transition-colors hover:text-blue-600 hover:underline',
                kind === 'terms' ? 'text-slate-700' : 'text-slate-500',
              )}
            >
              {t('legal.terms.title')}
            </Link>
            <span aria-hidden>·</span>
            <Link to="/" className="font-medium text-slate-500 underline-offset-2 hover:text-blue-600 hover:underline">
              {t('legal.home')}
            </Link>
          </footer>
        </div>
      </main>
    </div>
  );
}
