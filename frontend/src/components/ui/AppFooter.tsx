import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';
import FeedbackModal from './FeedbackModal';

type FooterCurrent = 'guide' | 'privacy' | 'terms';

interface AppFooterProps {
  /** `brand`: ‘Oxstone PDF OCR’ 이름을 앞에 두는 메인 하단 스타일 · `plain`: 링크만 (가이드 · 약관 하단) */
  variant?: 'brand' | 'plain';
  /** 지금 보고 있는 페이지의 링크를 진하게 표시한다 (`aria-current="page"`). */
  current?: FooterCurrent;
  /** 맨 끝에 ‘홈’ 링크를 덧붙인다(가이드 · 약관 페이지). */
  showHome?: boolean;
  className?: string;
}

/**
 * 공용 하단 링크 — `가이드`(/guide/) · `개인정보처리방침`(/privacy/) · `이용약관`(/terms/) · `피드백`(모달).
 *
 * - 링크는 모두 **끝 슬래시가 붙은 최종 URL** 이다. 정적 폴더로 서빙되는 Cloudflare Pages 가
 *   `/guide` · `/privacy` · `/terms` 를 308 로 넘기지 않도록 처음부터 최종 주소로 연결한다.
 * - 메인(`ModeStep`) · `/guide/` 허브 · 가이드 글 · `/guide/api-key/` · 약관 페이지가 함께 쓴다.
 */
export default function AppFooter({
  variant = 'brand',
  current,
  showHome = false,
  className,
}: AppFooterProps) {
  const { t } = useTranslation();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const linkClass = (id: FooterCurrent) =>
    cn(
      'font-medium underline-offset-2 transition-colors hover:text-blue-600 hover:underline',
      current === id ? 'text-slate-700' : 'text-slate-500',
    );

  return (
    <>
    <footer
      data-testid="footer-legal-links"
      className={cn(
        'flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-[11.5px] text-slate-400 sm:gap-x-3 sm:text-[12px]',
        className,
      )}
    >
      {variant === 'brand' && (
        <>
          <span className="font-semibold text-slate-400">Oxstone PDF OCR</span>
          <span aria-hidden>·</span>
        </>
      )}
      <Link
        to="/guide/"
        data-testid="footer-guide-link"
        aria-current={current === 'guide' ? 'page' : undefined}
        className={linkClass('guide')}
      >
        {t('guide.label')}
      </Link>
      <span aria-hidden>·</span>
      <Link
        to="/privacy/"
        data-testid="footer-privacy-link"
        aria-current={current === 'privacy' ? 'page' : undefined}
        className={linkClass('privacy')}
      >
        {t('legal.privacy.title')}
      </Link>
      <span aria-hidden>·</span>
      <Link
        to="/terms/"
        data-testid="footer-terms-link"
        aria-current={current === 'terms' ? 'page' : undefined}
        className={linkClass('terms')}
      >
        {t('legal.terms.title')}
      </Link>
      <span aria-hidden>·</span>
      <button
        type="button"
        data-testid="footer-feedback-link"
        aria-haspopup="dialog"
        onClick={() => setFeedbackOpen(true)}
        className="font-medium text-slate-500 underline-offset-2 transition-colors hover:text-blue-600 hover:underline"
      >
        {t('feedback.label')}
      </button>
      {showHome && (
        <>
          <span aria-hidden>·</span>
          <Link
            to="/"
            data-testid="footer-home-link"
            className="font-medium text-slate-500 underline-offset-2 transition-colors hover:text-blue-600 hover:underline"
          >
            {t('legal.home')}
          </Link>
        </>
      )}
    </footer>
    {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </>
  );
}
