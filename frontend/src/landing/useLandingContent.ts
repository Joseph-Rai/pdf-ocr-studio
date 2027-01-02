import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeLanguage } from '../i18n';
import { getCachedLandingContent, loadLandingContent, type LandingContent, type LandingId } from './index';

interface AsyncState {
  key: string;
  content: LandingContent | undefined;
  loading: boolean;
}

/**
 * 현재 앱 언어(`i18n.language`)에 맞는 랜딩 본문을 돌려준다 — 가이드 본문(`useGuideArticle`)과 같은 방식.
 *
 * - 이미 캐시된 언어로 바뀌면 렌더 중 바로 그 본문을 돌려준다(깜빡임 없음).
 * - 처음 여는 언어는 청크를 내려받는 동안 `content` 가 `undefined` → 화면은 로더를 보여 준다.
 * - 언어를 빠르게 연달아 바꿔도 늦게 도착한 이전 요청은 무시한다.
 */
export function useLandingContent(id: LandingId): { content: LandingContent | undefined; loading: boolean } {
  const { i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
  const key = `${id}:${lang}`;
  const cached = getCachedLandingContent(id, lang);

  const [asyncState, setAsyncState] = useState<AsyncState | null>(null);

  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    const requestKey = `${id}:${lang}`;
    setAsyncState((prev) => (prev?.key === requestKey ? prev : { key: requestKey, content: undefined, loading: true }));
    void loadLandingContent(id, lang).then((content) => {
      if (cancelled) return;
      setAsyncState({ key: requestKey, content, loading: false });
    });
    return () => {
      cancelled = true;
    };
    // cached 는 캐시에 들어오면 참조가 바뀐다 — key 와 함께 의존성으로 충분하다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lang, cached]);

  if (cached) return { content: cached, loading: false };
  if (asyncState && asyncState.key === key) {
    return { content: asyncState.content, loading: asyncState.loading };
  }
  return { content: undefined, loading: true };
}
