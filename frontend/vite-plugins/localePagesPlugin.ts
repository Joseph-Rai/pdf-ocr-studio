import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { I18N_LANGUAGES, parseSpringProperties, resolveMessagesDir } from './springPropertiesPlugin';
import { GUIDE_ENTRIES, GUIDE_HUB_PATH, type GuideEntry } from '../src/guide/guideCatalog';
import { LANDING_IDS, landingPathForSegment } from '../src/landing/landingPaths';
import { LANDING_CONTENT_BY_LOCALE } from '../src/landing/prerenderContent';
import type { LandingContent, LandingId, LandingLocaleCode } from '../src/landing/types';

/**
 * 빌드 산출물에 언어별 정적 HTML 엔트리(`/en/index.html` · `/ja/index.html` …)와
 * `/privacy` · `/terms` 용 정적 head 를 만드는 Vite 플러그인.
 *
 * - SPA 라우팅은 그대로 두고, **크롤러가 JS 를 실행하지 않아도** 언어별 `<html lang>` · `<title>` ·
 *   `<meta name="description">` · `<link rel="canonical">` · `og:*` · `twitter:*` · JSON-LD 와
 *   `<link rel="alternate" hreflang="...">` 를 올바르게 받도록 빌드된 `index.html` 을 복제 · 치환한다.
 * - Cloudflare Pages: 빌드 명령 `npm run build -- --outDir dist` 의 `--outDir` 를 그대로 존중한다
 *   (`config.build.outDir` 기준 — 기본 `../backend/src/main/resources/static` 도 동일 동작).
 * - 문구는 `messages_*.properties` 에서 읽는다(별도 JSON 없음).
 */

export const SITE_ORIGIN = 'https://pdf.oxstone.net';

export interface LocalePageDef {
  code: string;
  /** 랜딩 URL 경로 (`/` 또는 `/en/`) */
  prefix: string;
  /** 산출물 폴더 이름 (한국어는 루트) */
  segment: string;
  htmlLang: string;
  hreflang: string;
  ogLocale: string;
}

export const LOCALE_PAGES: LocalePageDef[] = [
  { code: 'ko', prefix: '/', segment: '', htmlLang: 'ko', hreflang: 'ko', ogLocale: 'ko_KR' },
  { code: 'en', prefix: '/en/', segment: 'en', htmlLang: 'en', hreflang: 'en', ogLocale: 'en_US' },
  { code: 'es', prefix: '/es/', segment: 'es', htmlLang: 'es', hreflang: 'es', ogLocale: 'es_ES' },
  { code: 'ja', prefix: '/ja/', segment: 'ja', htmlLang: 'ja', hreflang: 'ja', ogLocale: 'ja_JP' },
  { code: 'zh-CN', prefix: '/zh-cn/', segment: 'zh-cn', htmlLang: 'zh-CN', hreflang: 'zh-CN', ogLocale: 'zh_CN' },
  { code: 'ru', prefix: '/ru/', segment: 'ru', htmlLang: 'ru', hreflang: 'ru', ogLocale: 'ru_RU' },
  { code: 'vi', prefix: '/vi/', segment: 'vi', htmlLang: 'vi', hreflang: 'vi', ogLocale: 'vi_VN' },
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

/** `<script type="application/ld+json">` 안에 안전하게 넣기 위해 `<` 를 이스케이프한다. */
function safeJson(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function alternateLinksHtml(): string {
  const links = LOCALE_PAGES.map(
    (page) => `    <link rel="alternate" hreflang="${page.hreflang}" href="${SITE_ORIGIN}${page.prefix}" />`,
  );
  links.push(`    <link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/" />`);
  return links.join('\n');
}

/** 검색 유입 랜딩(`/pdf-ocr/` · `/doc-scanner/`)의 7개 언어 대체 링크 + `x-default`(한국어) */
function landingAlternateLinksHtml(id: LandingId): string {
  const links = LOCALE_PAGES.map(
    (page) =>
      `    <link rel="alternate" hreflang="${page.hreflang}" href="${SITE_ORIGIN}${landingPathForSegment(id, page.segment)}" />`,
  );
  links.push(
    `    <link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}${landingPathForSegment(id, '')}" />`,
  );
  return links.join('\n');
}

/** 랜딩 페이지의 구조화 데이터 — SoftwareApplication · FAQPage · HowTo · BreadcrumbList(화면 문구와 같은 데이터) */
function buildLandingJsonLd(
  content: LandingContent,
  pageUrl: string,
  homeUrl: string,
  htmlLang: string,
): string[] {
  const app = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Oxstone PDF OCR',
    alternateName: 'Oxstone OCR',
    url: pageUrl,
    description: content.metaDescription,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    inLanguage: htmlLang,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    featureList: content.chips,
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: content.faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
  const howTo = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: content.howToHeading,
    description: content.howToIntro,
    inLanguage: htmlLang,
    totalTime: 'PT1M',
    step: content.steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.title,
      text: step.text,
    })),
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Oxstone PDF OCR', item: homeUrl },
      { '@type': 'ListItem', position: 2, name: content.h1.replace(/\*\*/g, ''), item: pageUrl },
    ],
  };
  return [app, faq, howTo, breadcrumb].map(jsonLdScript);
}

function buildJsonLd(page: LocalePageDef, messages: Record<string, string>): string[] {
  const tr = (key: string) => messages[key] ?? '';
  const webApp = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Oxstone PDF OCR',
    alternateName: 'Oxstone OCR',
    url: `${SITE_ORIGIN}${page.prefix}`,
    description: tr('meta.description'),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    inLanguage: page.htmlLang,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [1, 2, 3, 4, 5, 6].map((index) => ({
      '@type': 'Question',
      name: tr(`mode.faq.q${index}`),
      acceptedAnswer: { '@type': 'Answer', text: tr(`mode.faq.a${index}`) },
    })),
  };
  const howTo = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: tr('mode.guide.heading'),
    description: tr('mode.guide.intro'),
    inLanguage: page.htmlLang,
    totalTime: 'PT1M',
    step: [1, 2, 3].map((index) => ({
      '@type': 'HowToStep',
      position: index,
      name: tr(`mode.steps.${index}.title`),
      text: tr(`mode.steps.${index}.desc`),
    })),
  };
  return [webApp, faq, howTo].map(
    (item) => `    <script type="application/ld+json">\n${safeJson(item)}\n    </script>`,
  );
}

function jsonLdScript(item: unknown): string {
  return `    <script type="application/ld+json">\n${safeJson(item)}\n    </script>`;
}

/**
 * 활용 가이드 개별 글의 구조화 데이터 — `Article` + `BreadcrumbList`.
 * - `entry.path` 는 끝 슬래시를 포함한 최종 URL(Cloudflare Pages 정적 폴더 200 주소)다.
 * - 제목 · 설명은 메시지(`guide.card.<id>.title` · `summary`)가 단일 원본이며, 화면의 제목 · 메타와 같다.
 */
function buildGuideArticleJsonLd(
  entry: GuideEntry,
  title: string,
  description: string,
  hubUrl: string,
  guideLabel: string,
): string[] {
  const url = `${SITE_ORIGIN}${entry.path}`;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    inLanguage: 'ko',
    datePublished: entry.publishedAt,
    dateModified: entry.updatedAt,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: `${SITE_ORIGIN}/og-image.png`,
    author: { '@type': 'Organization', name: 'Oxstone PDF OCR', url: `${SITE_ORIGIN}/` },
    publisher: {
      '@type': 'Organization',
      name: 'Oxstone PDF OCR',
      url: `${SITE_ORIGIN}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_ORIGIN}/pwa-512x512.png`,
        width: 512,
        height: 512,
      },
    },
    isPartOf: { '@type': 'CollectionPage', name: guideLabel, url: hubUrl },
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Oxstone PDF OCR', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: guideLabel, item: hubUrl },
      { '@type': 'ListItem', position: 3, name: title, item: url },
    ],
  };
  return [jsonLdScript(article), jsonLdScript(breadcrumb)];
}

/** `/guide/` 허브의 구조화 데이터 — `CollectionPage`(가이드 목록) + `BreadcrumbList`. */
function buildGuideHubJsonLd(
  name: string,
  description: string,
  hubUrl: string,
  guideLabel: string,
  messages: Record<string, string>,
): string[] {
  const collection = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    description,
    inLanguage: 'ko',
    url: hubUrl,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: GUIDE_ENTRIES.map((entry, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: messages[`guide.card.${entry.id}.title`] ?? entry.id,
        url: `${SITE_ORIGIN}${entry.path}`,
      })),
    },
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Oxstone PDF OCR', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: guideLabel, item: hubUrl },
    ],
  };
  return [jsonLdScript(collection), jsonLdScript(breadcrumb)];
}

interface RenderOptions {
  htmlLang: string;
  title: string;
  description: string;
  canonicalUrl: string;
  ogLocale: string;
  /** Open Graph `og:type` — 기본 website, 가이드 글은 article */
  ogType?: string;
  /** 로케일 랜딩용 hreflang 대체 링크를 넣을지 — 가이드 · 약관처럼 한국어 단일 페이지는 false */
  localeAlternates?: boolean;
  /** `localeAlternates` 가 false 가 아닐 때 대체 링크 세트를 바꾼다(검색 유입 랜딩용 7개 언어 URL). */
  alternatesHtml?: string;
  /** null 이면 JSON-LD 구조화 데이터를 모두 제거한다(약관 · 개인정보 페이지). */
  jsonLd: string[] | null;
  noscriptNotice: string;
}

function renderPageHtml(baseHtml: string, options: RenderOptions): string {
  let html = baseHtml;
  const title = escapeHtml(options.title);
  const description = escapeAttribute(options.description);
  const canonical = escapeAttribute(options.canonicalUrl);

  html = html.replace(/<html\s+lang="[^"]*"/i, `<html lang="${options.htmlLang}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);

  const setMeta = (attribute: 'name' | 'property', key: string, content: string) => {
    const pattern = new RegExp(
      `(<meta\\s+${attribute}="${escapeRegExp(key)}"\\s+content=")[^"]*("\\s*/?>)`,
      'i',
    );
    if (pattern.test(html)) {
      html = html.replace(pattern, (_match, prefix: string, suffix: string) => `${prefix}${escapeAttribute(content)}${suffix}`);
    }
  };

  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${description}" />`,
  );
  // index.html 에 정적으로 넣어 둔 hreflang 링크는 지우고 아래에서 한 세트만 다시 넣는다(중복 방지).
  html = html.replace(/[ \t]*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>\r?\n?/g, '');
  const alternates = options.localeAlternates === false ? '' : `\n${options.alternatesHtml ?? alternateLinksHtml()}`;
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    () => `<link rel="canonical" href="${canonical}" />${alternates}`,
  );
  setMeta('property', 'og:locale', options.ogLocale);
  if (options.ogType) setMeta('property', 'og:type', options.ogType);
  setMeta('property', 'og:title', options.title);
  setMeta('property', 'og:description', options.description);
  setMeta('property', 'og:url', options.canonicalUrl);
  setMeta('property', 'og:image:alt', options.title);
  setMeta('name', 'twitter:title', options.title);
  setMeta('name', 'twitter:description', options.description);
  setMeta('name', 'twitter:image:alt', options.title);

  // JSON-LD: 기존 3개 블록을 순서대로 교체(또는 모두 제거)
  let jsonLdIndex = 0;
  html = html.replace(/[ \t]*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, () => {
    if (!options.jsonLd) return '';
    const next = options.jsonLd[jsonLdIndex] ?? '';
    jsonLdIndex += 1;
    return next;
  });
  if (options.jsonLd && jsonLdIndex < options.jsonLd.length) {
    // 기존 블록이 3개보다 적게 있던 경우 — 남은 블록은 헤드 끝(</head>)에 넣는다.
    const remaining = options.jsonLd.slice(jsonLdIndex).join('\n');
    html = html.replace(/<\/head>/i, `${remaining}\n  </head>`);
  }

  // noscript 안내도 해당 언어로
  html = html.replace(
    /<noscript>[\s\S]*?<\/noscript>/i,
    `<noscript>
      <div
        style="
          max-width: 40rem;
          margin: 3rem auto;
          padding: 0 1.25rem;
          font-family: 'Pretendard Variable', Pretendard, 'Noto Sans', system-ui, -apple-system, 'Segoe UI', Roboto,
            'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif;
          line-height: 1.6;
          color: #0f172a;
        "
      >
        <h1 style="font-size: 1.5rem; font-weight: 700; margin: 0 0 0.75rem">Oxstone PDF OCR</h1>
        <p style="margin: 0 0 0.5rem">${escapeHtml(options.description)}</p>
        <p style="margin: 0; color: #475569">${escapeHtml(options.noscriptNotice)}</p>
      </div>
    </noscript>`,
  );

  return html;
}

export function localePagesPlugin(): Plugin {
  let config: ResolvedConfig;

  return {
    name: 'locale-pages-prerender',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    closeBundle() {
      const outDir = path.resolve(config.root, config.build.outDir);
      const indexPath = path.join(outDir, 'index.html');
      if (!fs.existsSync(indexPath)) return;

      const messagesDir = resolveMessagesDir(config.root);
      if (!messagesDir) {
        console.warn('[locale-pages-prerender] messages directory not found — skipped');
        return;
      }
      const messages: Record<string, Record<string, string>> = {};
      for (const { code, file } of I18N_LANGUAGES) {
        const filePath = path.join(messagesDir, file);
        if (!fs.existsSync(filePath)) continue;
        messages[code] = parseSpringProperties(fs.readFileSync(filePath, 'utf8'));
      }

      const baseHtml = fs.readFileSync(indexPath, 'utf8');
      const written: string[] = [];

      for (const page of LOCALE_PAGES) {
        const pageMessages = messages[page.code] ?? messages.ko ?? {};
        const html = renderPageHtml(baseHtml, {
          htmlLang: page.htmlLang,
          title: pageMessages['meta.title'] ?? 'Oxstone PDF OCR',
          description: pageMessages['meta.description'] ?? '',
          canonicalUrl: `${SITE_ORIGIN}${page.prefix}`,
          ogLocale: page.ogLocale,
          jsonLd: buildJsonLd(page, pageMessages),
          noscriptNotice: pageMessages['meta.noscript'] ?? '',
        });
        const targetPath = page.segment
          ? path.join(outDir, page.segment, 'index.html')
          : indexPath;
        if (page.segment) fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, html, 'utf8');
        written.push(path.relative(outDir, targetPath));
      }

      // `/privacy` · `/terms` — 기본(한국어) head 로 정적 HTML 을 만들고 구조화 데이터는 뺀다.
      // Cloudflare Pages 가 `dist/privacy/index.html` 을 `/privacy/` 로 서빙하므로 canonical 도 끝 슬래시에 맞춘다.
      const koMessages = messages.ko ?? {};
      for (const kind of ['privacy', 'terms'] as const) {
        const html = renderPageHtml(baseHtml, {
          htmlLang: 'ko',
          title: koMessages[`meta.${kind}Title`] ?? 'Oxstone PDF OCR',
          description: koMessages[`meta.${kind}Description`] ?? '',
          canonicalUrl: `${SITE_ORIGIN}/${kind}/`,
          ogLocale: 'ko_KR',
          localeAlternates: false,
          jsonLd: null,
          noscriptNotice: koMessages['meta.noscript'] ?? '',
        });
        const targetPath = path.join(outDir, kind, 'index.html');
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, html, 'utf8');
        written.push(path.relative(outDir, targetPath));
      }

      // `/guide/` 허브 + 개별 가이드 5편(`/guide/<slug>/`) — 정적 HTML 로크롤러에게
      // 고유한 <title> · <meta description> · canonical · OG · Article/BreadcrumbList JSON-LD 를 준다.
      const guideLabel = koMessages['guide.label'] ?? '가이드';
      const hubUrl = `${SITE_ORIGIN}${GUIDE_HUB_PATH}`;
      const guidePages: Array<{ relPath: string[]; html: string }> = [];

      guidePages.push({
        relPath: [...GUIDE_HUB_PATH.split('/').filter(Boolean), 'index.html'],
        html: renderPageHtml(baseHtml, {
          htmlLang: 'ko',
          title: koMessages['guide.hub.metaTitle'] ?? '활용 가이드 | Oxstone PDF OCR',
          description: koMessages['guide.hub.metaDescription'] ?? '',
          canonicalUrl: hubUrl,
          ogLocale: 'ko_KR',
          localeAlternates: false,
          jsonLd: buildGuideHubJsonLd(
            koMessages['guide.hub.title'] ?? '활용 가이드',
            koMessages['guide.hub.metaDescription'] ?? '',
            hubUrl,
            guideLabel,
            koMessages,
          ),
          noscriptNotice: koMessages['meta.noscript'] ?? '',
        }),
      });

      for (const entry of GUIDE_ENTRIES) {
        const cardTitle = koMessages[`guide.card.${entry.id}.title`] ?? entry.id;
        const cardSummary = koMessages[`guide.card.${entry.id}.summary`] ?? '';
        guidePages.push({
          relPath: [...entry.path.split('/').filter(Boolean), 'index.html'],
          html: renderPageHtml(baseHtml, {
            htmlLang: 'ko',
            title: `${cardTitle} | Oxstone PDF OCR`,
            description: cardSummary,
            canonicalUrl: `${SITE_ORIGIN}${entry.path}`,
            ogLocale: 'ko_KR',
            ogType: 'article',
            localeAlternates: false,
            jsonLd: buildGuideArticleJsonLd(entry, cardTitle, cardSummary, hubUrl, guideLabel),
            noscriptNotice: koMessages['meta.noscript'] ?? '',
          }),
        });
      }

      for (const page of guidePages) {
        const targetPath = path.join(outDir, ...page.relPath);
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, page.html, 'utf8');
        written.push(path.relative(outDir, targetPath));
      }

      // 검색 유입 전용 랜딩 페이지 — `/pdf-ocr/`(무료 PDF OCR 변환) · `/doc-scanner/`(책·문서 스캔 보정),
      // 7개 언어 URL(예: `/en/pdf-ocr/`). 본문 데이터(`src/landing/locales/`)가 제목 · 설명 · FAQ · 3단계의 단일 원본이다.
      for (const id of LANDING_IDS) {
        for (const page of LOCALE_PAGES) {
          const content = LANDING_CONTENT_BY_LOCALE[id][page.code as LandingLocaleCode];
          if (!content) continue;
          const pageMessages = messages[page.code] ?? koMessages;
          const landingUrlPath = landingPathForSegment(id, page.segment);
          const pageUrl = `${SITE_ORIGIN}${landingUrlPath}`;
          const html = renderPageHtml(baseHtml, {
            htmlLang: page.htmlLang,
            title: content.metaTitle,
            description: content.metaDescription,
            canonicalUrl: pageUrl,
            ogLocale: page.ogLocale,
            alternatesHtml: landingAlternateLinksHtml(id),
            jsonLd: buildLandingJsonLd(content, pageUrl, `${SITE_ORIGIN}${page.prefix}`, page.htmlLang),
            noscriptNotice: pageMessages['meta.noscript'] ?? '',
          });
          const targetPath = path.join(outDir, ...landingUrlPath.split('/').filter(Boolean), 'index.html');
          fs.mkdirSync(path.dirname(targetPath), { recursive: true });
          fs.writeFileSync(targetPath, html, 'utf8');
          written.push(path.relative(outDir, targetPath));
        }
      }

      console.info(`[locale-pages-prerender] wrote ${written.join(', ')}`);
    },
  };
}

export default localePagesPlugin;
