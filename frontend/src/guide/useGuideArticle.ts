import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeLanguage } from '../i18n';
import type { GuideId } from './guideCatalog';
import { getCachedGuideArticle, loadGuideArticle, type GuideArticle } from './articles';

interface AsyncState {
  key: string;
  article: GuideArticle | undefined;
  loading: boolean;
}

/**
 * 현재 앱 언어(`i18n.language`)에 맞는 가이드 본문을 돌려준다.
 *
 * - 이미 캐시된 언어로 바뀌면 렌더 중 바로 그 본문을 돌려준다(깜빡임 없음).
 * - 처음 여는 언어는 청크를 내려받는 동안 `article` 이 `undefined` → 화면은 로더를 보여 준다
 *   (한국어 원고가 잠깐 남아 있는 일이 없다).
 * - 언어를 빠르게 연달아 바꿔도 늦게 도착한 이전 요청은 무시한다.
 */
export function useGuideArticle(id: GuideId | undefined): {
  article: GuideArticle | undefined;
  loading: boolean;
} {
  const { i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
  const key = id ? `${id}:${lang}` : '';
  const cached = id ? getCachedGuideArticle(id, lang) : undefined;

  const [asyncState, setAsyncState] = useState<AsyncState | null>(null);

  useEffect(() => {
    if (!id) return;
    if (cached) return;
    let cancelled = false;
    const requestKey = `${id}:${lang}`;
    setAsyncState((prev) => (prev?.key === requestKey ? prev : { key: requestKey, article: undefined, loading: true }));
    void loadGuideArticle(id, lang).then((article) => {
      if (cancelled) return;
      setAsyncState({ key: requestKey, article, loading: false });
    });
    return () => {
      cancelled = true;
    };
    // cached 는 캐시에 들어오면 참조가 바뀐다 — key 와 함께 의존성으로 충분하다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lang, cached]);

  if (!id) return { article: undefined, loading: false };
  if (cached) return { article: cached, loading: false };
  if (asyncState && asyncState.key === key) {
    return { article: asyncState.article, loading: asyncState.loading };
  }
  return { article: undefined, loading: true };
}
