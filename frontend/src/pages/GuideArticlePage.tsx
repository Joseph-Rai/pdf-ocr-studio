import { Navigate, useParams } from 'react-router-dom';
import { findGuideBySlug, GUIDE_HUB_PATH } from '../guide/guideCatalog';
import { useGuideArticle } from '../guide/useGuideArticle';
import RouteFallback from '../components/ui/RouteFallback';
import ApiKeyGuidePage from './ApiKeyGuidePage';
import GuideArticleLayout from './guide/GuideArticleLayout';

/**
 * `/guide/:slug/` — 새 활용 가이드 4편의 화면.
 * - `api-key` 는 자체 화면(`/guide/api-key/` 라우트 · `ApiKeyGuidePage`)이 맡는다.
 * - 본문은 글 × 현재 앱 언어(`i18n.language`)별 지연 청크에서 불러온다(언어 전환 시 새로고침 없이 전환).
 * - 모르는 slug 는 허브(`/guide/`)로 돌려보낸다.
 */
export default function GuideArticlePage() {
  const { slug } = useParams();
  const entry = findGuideBySlug(slug);
  const { article, loading } = useGuideArticle(entry?.id);

  if (entry?.id === 'apiKey') return <ApiKeyGuidePage />;
  if (!entry) return <Navigate to={GUIDE_HUB_PATH} replace />;
  if (loading) return <RouteFallback fullPage />;
  if (!article) return <Navigate to={GUIDE_HUB_PATH} replace />;

  return <GuideArticleLayout entry={entry} article={article} />;
}
