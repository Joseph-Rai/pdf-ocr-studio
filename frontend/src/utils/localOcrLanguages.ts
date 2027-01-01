/**
 * 무료 AI 로컬 텍스트 인식(PP-OCRv5)이 지원하는 **단일 언어 선택 카탈로그**.
 *
 * - 화면에는 검색 가능한 콤보 박스 **하나**만 있고, 한 번에 언어 하나를 고른다.
 * - 언어마다 인식 모델 그룹(`PaddleOcrGroup`)이 정해져 있고, 그룹의 모델은 영어를 함께 읽는다
 *   (영어 전용 그룹만 예외) — 화면 라벨에 `(영어 포함)` 처럼 표시한다.
 * - 문서에 여러 언어가 섞여 있으면 Google API(고품질)를 쓰도록 카드 안내로 연결한다.
 * - UI 표시에는 기술 용어(엔진 · 모델 파일 형식 등)를 노출하지 않는다.
 */

import type { PaddleOcrGroup } from './paddleOcrModels';

export interface LocalOcrLanguageInfo {
  /** 언어 코드 (예: `ko`, `es`) — 캐시 · 모델 그룹 선택에 쓴다 */
  code: string;
  /** 이 언어를 읽는 인식 모델 그룹 */
  group: PaddleOcrGroup;
  /** 현지어 이름 (예: `Español`, `日本語`) */
  native: string;
  /** 영문 이름 — 검색 키워드 */
  english: string;
  /** 한국어 이름 — 검색 키워드 */
  korean: string;
  /** 화면에 보여 줄 번역 이름 메시지 키 — 주요 7개 언어만 있다 */
  labelKey?: string;
  /** 추가 검색어 (영문 · 한국어 이름에 없는 흔한 별칭 — 예: `spa`, `vie`) */
  aliases?: readonly string[];
}

/**
 * 무료 AI 인식 대상 언어 목록.
 * ① 주요 7개 언어(사이트 UI 언어와 1:1) → ② 같은 모델 그룹으로 함께 읽는 나머지 언어.
 */
export const LOCAL_OCR_LANGUAGE_CATALOG = [
  // 주요 7개 언어 — 사이트 UI 언어와 같은 순서
  {
    code: 'ko',
    group: 'ko',
    native: '한국어',
    english: 'Korean',
    korean: '한국어',
    labelKey: 'ocr.local.lang.ko',
    aliases: ['kor', 'korea', '한국'],
  },
  {
    code: 'en',
    group: 'en',
    native: 'English',
    english: 'English',
    korean: '영어',
    labelKey: 'ocr.local.lang.en',
    aliases: ['eng', '영미', 'english'],
  },
  {
    code: 'es',
    group: 'latin',
    native: 'Español',
    english: 'Spanish',
    korean: '스페인어',
    labelKey: 'ocr.local.lang.es',
    aliases: ['spa', 'spanish', 'espanol'],
  },
  {
    code: 'ja',
    group: 'cjk',
    native: '日本語',
    english: 'Japanese',
    korean: '일본어',
    labelKey: 'ocr.local.lang.ja',
    aliases: ['jpn', 'japanese', '日本', 'にほんご', '일어'],
  },
  {
    code: 'zh',
    group: 'cjk',
    native: '中文',
    english: 'Chinese',
    korean: '중국어',
    labelKey: 'ocr.local.lang.zh',
    aliases: ['chi', 'zho', 'chinese', 'mandarin', '중국어 간체', '중국어 번체', '简体', '繁體', '中国語'],
  },
  {
    code: 'ru',
    group: 'eslav',
    native: 'Русский',
    english: 'Russian',
    korean: '러시아어',
    labelKey: 'ocr.local.lang.ru',
    aliases: ['rus', 'russian', 'русский', '노어'],
  },
  {
    code: 'vi',
    group: 'vi',
    native: 'Tiếng Việt',
    english: 'Vietnamese',
    korean: '베트남어',
    labelKey: 'ocr.local.lang.vi',
    aliases: ['vie', 'vietnamese', 'tieng viet', '베트남'],
  },
  // 라틴 문자 그룹(latin_PP-OCRv5_mobile_rec) — 영어 포함 32개 언어
  { code: 'fr', group: 'latin', native: 'Français', english: 'French', korean: '프랑스어', aliases: ['fra', 'french', 'francais'] },
  { code: 'de', group: 'latin', native: 'Deutsch', english: 'German', korean: '독일어', aliases: ['deu', 'german', 'deutsch'] },
  { code: 'it', group: 'latin', native: 'Italiano', english: 'Italian', korean: '이탈리아어', aliases: ['ita', 'italian', 'italiano'] },
  { code: 'pt', group: 'latin', native: 'Português', english: 'Portuguese', korean: '포르투갈어', aliases: ['por', 'portuguese', 'portugues'] },
  { code: 'nl', group: 'latin', native: 'Nederlands', english: 'Dutch', korean: '네덜란드어', aliases: ['nld', 'dutch', 'nederlands'] },
  { code: 'pl', group: 'latin', native: 'Polski', english: 'Polish', korean: '폴란드어', aliases: ['pol', 'polish', 'polski'] },
  { code: 'cs', group: 'latin', native: 'Čeština', english: 'Czech', korean: '체코어', aliases: ['ces', 'czech', 'cestina'] },
  { code: 'sk', group: 'latin', native: 'Slovenčina', english: 'Slovak', korean: '슬로바키아어', aliases: ['slk', 'slovak', 'slovencina'] },
  { code: 'hr', group: 'latin', native: 'Hrvatski', english: 'Croatian', korean: '크로아티아어', aliases: ['hrv', 'croatian', 'hrvatski'] },
  { code: 'bs', group: 'latin', native: 'Bosanski', english: 'Bosnian', korean: '보스니아어', aliases: ['bos', 'bosnian', 'bosanski'] },
  { code: 'sr', group: 'latin', native: 'Srpski (latinica)', english: 'Serbian (Latin)', korean: '세르비아어 (라틴)', aliases: ['srp', 'serbian', 'serbian latin'] },
  { code: 'sl', group: 'latin', native: 'Slovenščina', english: 'Slovenian', korean: '슬로베니아어', aliases: ['slv', 'slovenian', 'slovenscina'] },
  { code: 'da', group: 'latin', native: 'Dansk', english: 'Danish', korean: '덴마크어', aliases: ['dan', 'danish', 'dansk'] },
  { code: 'no', group: 'latin', native: 'Norsk', english: 'Norwegian', korean: '노르웨이어', aliases: ['nor', 'norwegian', 'norsk'] },
  { code: 'sv', group: 'latin', native: 'Svenska', english: 'Swedish', korean: '스웨덴어', aliases: ['swe', 'swedish', 'svenska'] },
  { code: 'is', group: 'latin', native: 'Íslenska', english: 'Icelandic', korean: '아이슬란드어', aliases: ['isl', 'icelandic', 'islenska'] },
  { code: 'et', group: 'latin', native: 'Eesti', english: 'Estonian', korean: '에스토니아어', aliases: ['est', 'estonian', 'eesti'] },
  { code: 'lt', group: 'latin', native: 'Lietuvių', english: 'Lithuanian', korean: '리투아니아어', aliases: ['lit', 'lithuanian', 'lietuviu'] },
  { code: 'hu', group: 'latin', native: 'Magyar', english: 'Hungarian', korean: '헝가리어', aliases: ['hun', 'hungarian', 'magyar'] },
  { code: 'sq', group: 'latin', native: 'Shqip', english: 'Albanian', korean: '알바니아어', aliases: ['sqi', 'albanian', 'shqip'] },
  { code: 'cy', group: 'latin', native: 'Cymraeg', english: 'Welsh', korean: '웨일스어', aliases: ['cym', 'welsh', 'cymraeg'] },
  { code: 'ga', group: 'latin', native: 'Gaeilge', english: 'Irish', korean: '아일랜드어', aliases: ['gle', 'irish', 'gaeilge'] },
  { code: 'tr', group: 'latin', native: 'Türkçe', english: 'Turkish', korean: '터키어', aliases: ['tur', 'turkish', 'turkce'] },
  { code: 'id', group: 'latin', native: 'Bahasa Indonesia', english: 'Indonesian', korean: '인도네시아어', aliases: ['ind', 'indonesian'] },
  { code: 'ms', group: 'latin', native: 'Bahasa Melayu', english: 'Malay', korean: '말레이어', aliases: ['msa', 'malay', 'melayu'] },
  { code: 'af', group: 'latin', native: 'Afrikaans', english: 'Afrikaans', korean: '아프리칸스어', aliases: ['afr'] },
  { code: 'sw', group: 'latin', native: 'Kiswahili', english: 'Swahili', korean: '스와힐리어', aliases: ['swa', 'swahili'] },
  { code: 'tl', group: 'latin', native: 'Tagalog', english: 'Tagalog', korean: '타갈로그어', aliases: ['fil', 'filipino', 'tagalog'] },
  { code: 'uz', group: 'latin', native: 'Oʻzbekcha', english: 'Uzbek', korean: '우즈베크어', aliases: ['uzb', 'uzbek'] },
  { code: 'la', group: 'latin', native: 'Latina', english: 'Latin', korean: '라틴어', aliases: ['lat', 'latin'] },
  // 동슬라브족 그룹(eslav_PP-OCRv5_mobile_rec) — 영어 포함
  { code: 'uk', group: 'eslav', native: 'Українська', english: 'Ukrainian', korean: '우크라이나어', aliases: ['ukr', 'ukrainian', 'украинский'] },
  { code: 'be', group: 'eslav', native: 'Беларуская', english: 'Belarusian', korean: '벨라루스어', aliases: ['bel', 'belarusian'] },
  { code: 'bg', group: 'eslav', native: 'Български', english: 'Bulgarian', korean: '불가리아어', aliases: ['bul', 'bulgarian'] },
] as const satisfies readonly LocalOcrLanguageInfo[];

export type LocalOcrLangCode = (typeof LOCAL_OCR_LANGUAGE_CATALOG)[number]['code'];

const CATALOG: readonly LocalOcrLanguageInfo[] = LOCAL_OCR_LANGUAGE_CATALOG;
const LANGUAGE_BY_CODE = new Map<string, LocalOcrLanguageInfo>(
  CATALOG.map((entry) => [entry.code, entry]),
);

export function localOcrLangInfo(code: LocalOcrLangCode): LocalOcrLanguageInfo {
  return LANGUAGE_BY_CODE.get(code) ?? (CATALOG[0] as LocalOcrLanguageInfo);
}

export function isLocalOcrLangCode(value: unknown): value is LocalOcrLangCode {
  return typeof value === 'string' && LANGUAGE_BY_CODE.has(value);
}

/** 이 언어를 읽는 인식 모델 그룹 */
export function localOcrLangGroup(code: LocalOcrLangCode): PaddleOcrGroup {
  return localOcrLangInfo(code).group;
}

/** 화면에 보여 줄 주 이름 — 주요 7개 언어는 번역을, 나머지는 현지어 이름을 쓰고, 영어가 아닌 그룹은 `(영어 포함)` 을 붙인다. */
export function localOcrLangLabel(
  code: LocalOcrLangCode,
  translate: (key: string) => string,
): string {
  const info = localOcrLangInfo(code);
  const base = info.labelKey ? translate(info.labelKey) : info.native;
  if (info.group === 'en') return base;
  return `${base} (${translate('ocr.local.includesEnglish')})`;
}

/** 주 이름 아래 작게 보여 줄 보조 이름 — 다른 언어 이름들(중복 제거) */
export function localOcrLangSubtitle(
  code: LocalOcrLangCode,
  translate: (key: string) => string,
): string {
  const info = localOcrLangInfo(code);
  const base = info.labelKey ? translate(info.labelKey) : info.native;
  const parts: string[] = [];
  for (const candidate of [info.native, info.english, info.korean]) {
    if (!candidate || candidate === base || parts.includes(candidate)) continue;
    parts.push(candidate);
  }
  return parts.join(' · ');
}

/** 앱 UI 언어 코드 → 무료 인식 대상 언어 기본값 (사이트 언어와 자동 일치) */
export function defaultLocalOcrLangFor(uiLanguage: string | null | undefined): LocalOcrLangCode {
  switch ((uiLanguage ?? '').toLowerCase()) {
    case 'en':
      return 'en';
    case 'es':
      return 'es';
    case 'ja':
      return 'ja';
    case 'zh-cn':
    case 'zh':
      return 'zh';
    case 'ru':
      return 'ru';
    case 'vi':
      return 'vi';
    default:
      return 'ko';
  }
}

// ─────────────────────────────────────────────────────────────
// 검색
// ─────────────────────────────────────────────────────────────

/** 검색용으로 글자를 다듬는다 — 대소문자 · 라틴 발음 기호 차이를 없앤다 (`francais` → Français) */
function foldLocalOcrSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function compactLocalOcrSearch(value: string): string {
  return value.replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * 언어 카탈로그 검색 — 코드(`ko`, `spa`) · 현지어(`日本語`) · 영문(`French`) · 한국어(`프랑스어`) · 별칭(`farsi`)을
 * 모두 훑는다. 검색어를 공백으로 나눈 토큰이 모두 들어 있어야 맞는다.
 */
export function filterLocalOcrLanguages(query: string): LocalOcrLanguageInfo[] {
  const tokens = foldLocalOcrSearch(query)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length === 0) return [...CATALOG];
  return CATALOG.filter((entry) => {
    const haystack = foldLocalOcrSearch(
      [entry.code, entry.native, entry.english, entry.korean, ...(entry.aliases ?? [])].join(' '),
    );
    const compact = compactLocalOcrSearch(haystack);
    return tokens.every((token) => {
      if (haystack.includes(token)) return true;
      const squeezed = compactLocalOcrSearch(token);
      return squeezed.length > 0 && compact.includes(squeezed);
    });
  });
}
