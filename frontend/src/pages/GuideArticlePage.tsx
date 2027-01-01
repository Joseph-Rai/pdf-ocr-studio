import { Navigate, useParams } from 'react-router-dom';
import { findGuideArticle } from '../guide/articles';
import { findGuideBySlug, GUIDE_HUB_PATH } from '../guide/guideCatalog';
import ApiKeyGuidePage from './ApiKeyGuidePage';
import GuideArticleLayout from './guide/GuideArticleLayout';

/**
 * `/guide/:slug/` — 새 활용 가이드 4편의 화면.
 * - `api-key` 는 자체 화면(`/guide/api-key/` 라우트 · `ApiKeyGuidePage`)이 맡는다.
 * - 모르는 slug 는 허브(`/guide/`)로 돌려보낸다.
 */
export default function GuideArticlePage() {
  const { slug } = useParams();
  const entry = findGuideBySlug(slug);

  if (entry?.id === 'apiKey') return <ApiKeyGuidePage />;

  const article = entry ? findGuideArticle(entry.id) : undefined;
  if (!entry || !article) return <Navigate to={GUIDE_HUB_PATH} replace />;

  return <GuideArticleLayout entry={entry} article={article} />;
}
