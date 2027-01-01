/**
 * 무료(브라우저 로컬) 텍스트 인식이 지원하는 **대상 언어 전체 카탈로그**와 선택 규칙.
 *
 * - UI 표시에는 기술 용어(엔진 · 모델 파일 형식 등)를 노출하지 않는다.
 * - 언어 데이터는 외부 CDN 에서 한 번만 내려받아 Cache API(`pdf-ocr-lang-v1`)에 보관한다.
 *   (PWA 앱 셸 precache 에는 포함되지 않는다)
 * - 카탈로그에는 CDN 에서 실제로 내려받을 수 있음(HTTP 200)을 확인한 코드만 담았다.
 *   언어가 아니라 문자 방향을 판별하는 용도의 `osd` 는 뺐다.
 * - 한 번에 최대 2개(`LOCAL_OCR_MAX_SELECTED`)까지 함께 선택해 인식할 수 있다.
 *   화면에는 처음부터 한국어 · 영어 카드만 보여 주고, `+ 언어 추가` 시트에서 카드를 더한다.
 */

export interface LocalOcrLanguageInfo {
  /** 언어 코드 (예: `kor`) — 캐시 · 조합 키에 쓴다 */
  code: string;
  /** 현지어 이름 (예: `Français`, `日本語`) */
  native: string;
  /** 영문 이름 — 검색 키워드 */
  english: string;
  /** 한국어 이름 — 검색 키워드 */
  korean: string;
  /** 언어 데이터 압축 파일 크기(바이트) — CDN `Content-Length` 를 읽지 못할 때 진행률 기준으로 쓴다. */
  bytes: number;
  /** 추가 검색어 (영문 · 한국어 이름에 없는 흔한 별칭) */
  aliases?: readonly string[];
}

/**
 * 무료 인식 대상 언어 전체 목록 (영문 이름 오름차순).
 * 크기(`bytes`)는 CDN 이 알려 준 압축 파일 크기다.
 */
export const LOCAL_OCR_LANGUAGE_CATALOG = [
  { code: 'afr', native: 'Afrikaans', english: 'Afrikaans', korean: '아프리칸스어', bytes: 1834273 },
  { code: 'sqi', native: 'Shqip', english: 'Albanian', korean: '알바니아어', bytes: 962962 },
  { code: 'amh', native: 'አማርኛ', english: 'Amharic', korean: '암하라어', bytes: 2366946 },
  { code: 'grc', native: 'Αρχαία Ελληνικά', english: 'Ancient Greek', korean: '고대 그리스어', bytes: 1091626 },
  { code: 'ara', native: 'العربية', english: 'Arabic', korean: '아랍어', bytes: 1661906 },
  { code: 'hye', native: 'Հայերեն', english: 'Armenian', korean: '아르메니아어', bytes: 1620716 },
  { code: 'asm', native: 'অসমীয়া', english: 'Assamese', korean: '아삼어', bytes: 1469955 },
  { code: 'aze', native: 'Azərbaycanca', english: 'Azerbaijani', korean: '아제르바이잔어', bytes: 1664212 },
  { code: 'aze_cyrl', native: 'Азәрбајҹан (кирилл)', english: 'Azerbaijani (Cyrillic)', korean: '아제르바이잔어 (키릴)', bytes: 996769 },
  { code: 'eus', native: 'Euskara', english: 'Basque', korean: '바스크어', bytes: 2240649 },
  { code: 'bel', native: 'Беларуская', english: 'Belarusian', korean: '벨라루스어', bytes: 2106984 },
  { code: 'ben', native: 'বাংলা', english: 'Bengali', korean: '벵골어', bytes: 1373429, aliases: ['bangla'] },
  { code: 'bos', native: 'Bosanski', english: 'Bosnian', korean: '보스니아어', bytes: 1155304 },
  { code: 'bre', native: 'Brezhoneg', english: 'Breton', korean: '브르타뉴어', bytes: 3384720 },
  { code: 'bul', native: 'Български', english: 'Bulgarian', korean: '불가리아어', bytes: 1411343 },
  { code: 'mya', native: 'မြန်မာ', english: 'Burmese', korean: '버마어', bytes: 2691297, aliases: ['myanmar'] },
  { code: 'cat', native: 'Català', english: 'Catalan', korean: '카탈루냐어', bytes: 639438 },
  { code: 'ceb', native: 'Bisaya', english: 'Cebuano', korean: '세부아노어', bytes: 487818 },
  { code: 'chr', native: 'ᏣᎳᎩ', english: 'Cherokee', korean: '체로키어', bytes: 288203 },
  { code: 'chi_sim', native: '简体中文', english: 'Chinese (Simplified)', korean: '중국어 간체', bytes: 1718768, aliases: ['mandarin', '중국어'] },
  { code: 'chi_sim_vert', native: '简体中文（竖排）', english: 'Chinese (Simplified, vertical)', korean: '중국어 간체 (세로쓰기)', bytes: 1706654 },
  { code: 'chi_tra', native: '繁體中文', english: 'Chinese (Traditional)', korean: '중국어 번체', bytes: 1656239, aliases: ['중국어'] },
  { code: 'chi_tra_vert', native: '繁體中文（直排）', english: 'Chinese (Traditional, vertical)', korean: '중국어 번체 (세로쓰기)', bytes: 1645318 },
  { code: 'cos', native: 'Corsu', english: 'Corsican', korean: '코르시카어', bytes: 1380581 },
  { code: 'hrv', native: 'Hrvatski', english: 'Croatian', korean: '크로아티아어', bytes: 2290948 },
  { code: 'ces', native: 'Čeština', english: 'Czech', korean: '체코어', bytes: 2225029 },
  { code: 'dan', native: 'Dansk', english: 'Danish', korean: '덴마크어', bytes: 1845116 },
  { code: 'div', native: 'ދިވެހި', english: 'Dhivehi', korean: '디베히어', bytes: 888357 },
  { code: 'nld', native: 'Nederlands', english: 'Dutch', korean: '네덜란드어', bytes: 3005696 },
  { code: 'dzo', native: 'རྫོང་ཁ', english: 'Dzongkha', korean: '종카어', bytes: 384320 },
  { code: 'eng', native: 'English', english: 'English', korean: '영어', bytes: 2952873 },
  { code: 'epo', native: 'Esperanto', english: 'Esperanto', korean: '에스페란토', bytes: 2144471 },
  { code: 'est', native: 'Eesti', english: 'Estonian', korean: '에스토니아어', bytes: 3101722 },
  { code: 'fao', native: 'Føroyskt', english: 'Faroese', korean: '페로어', bytes: 1927747 },
  { code: 'fil', native: 'Filipino', english: 'Filipino', korean: '필리핀어', bytes: 1506936 },
  { code: 'fin', native: 'Suomi', english: 'Finnish', korean: '핀란드어', bytes: 3795323 },
  { code: 'frk', native: 'Fränkisch', english: 'Frankish', korean: '프랑크어', bytes: 3362304 },
  { code: 'fra', native: 'Français', english: 'French', korean: '프랑스어', bytes: 707406 },
  { code: 'glg', native: 'Galego', english: 'Galician', korean: '갈리시아어', bytes: 1743024 },
  { code: 'kat', native: 'ქართული', english: 'Georgian', korean: '조지아어', bytes: 1088063 },
  { code: 'kat_old', native: 'ქართული (ძველი)', english: 'Georgian (Old)', korean: '조지아어 (고대)', bytes: 372117 },
  { code: 'deu', native: 'Deutsch', english: 'German', korean: '독일어', bytes: 1333102 },
  { code: 'ell', native: 'Ελληνικά', english: 'Greek', korean: '그리스어', bytes: 1324749 },
  { code: 'guj', native: 'ગુજરાતી', english: 'Gujarati', korean: '구자라트어', bytes: 1219824 },
  { code: 'hat', native: 'Kreyòl ayisyen', english: 'Haitian Creole', korean: '아이티 크리올어', bytes: 1515839 },
  { code: 'heb', native: 'עברית', english: 'Hebrew', korean: '히브리어', bytes: 580576 },
  { code: 'hin', native: 'हिन्दी', english: 'Hindi', korean: '힌디어', bytes: 1389692 },
  { code: 'hun', native: 'Magyar', english: 'Hungarian', korean: '헝가리어', bytes: 2854466 },
  { code: 'isl', native: 'Íslenska', english: 'Icelandic', korean: '아이슬란드어', bytes: 1696807 },
  { code: 'ind', native: 'Bahasa Indonesia', english: 'Indonesian', korean: '인도네시아어', bytes: 1194182 },
  { code: 'iku', native: 'ᐃᓄᒃᑎᑐᑦ', english: 'Inuktitut', korean: '이누이트어', bytes: 1463630 },
  { code: 'gle', native: 'Gaeilge', english: 'Irish', korean: '아일랜드어', bytes: 678843 },
  { code: 'ita', native: 'Italiano', english: 'Italian', korean: '이탈리아어', bytes: 1660998 },
  { code: 'ita_old', native: 'Italiano (antico)', english: 'Italian (Old)', korean: '이탈리아어 (고대)', bytes: 1784533 },
  { code: 'jpn', native: '日本語', english: 'Japanese', korean: '일본어', bytes: 2030256 },
  { code: 'jpn_vert', native: '日本語（縦書き）', english: 'Japanese (vertical)', korean: '일본어 (세로쓰기)', bytes: 2022755 },
  { code: 'jav', native: 'Basa Jawa', english: 'Javanese', korean: '자바어', bytes: 1645119 },
  { code: 'kan', native: 'ಕನ್ನಡ', english: 'Kannada', korean: '칸나다어', bytes: 1914250 },
  { code: 'kaz', native: 'Қазақ тілі', english: 'Kazakh', korean: '카자흐어', bytes: 2137822 },
  { code: 'khm', native: 'ខ្មែរ', english: 'Khmer', korean: '크메르어', bytes: 1064461 },
  { code: 'kor', native: '한국어', english: 'Korean', korean: '한국어', bytes: 1572336 },
  { code: 'kor_vert', native: '한국어 (세로쓰기)', english: 'Korean (vertical)', korean: '한국어 (세로쓰기)', bytes: 620875 },
  { code: 'kmr', native: 'Kurdî (Kurmancî)', english: 'Kurdish (Kurmanji)', korean: '쿠르드어 (쿠르만지)', bytes: 1910803, aliases: ['kurdish'] },
  { code: 'kir', native: 'Кыргызча', english: 'Kyrgyz', korean: '키르기스어', bytes: 4448704 },
  { code: 'lao', native: 'ລາວ', english: 'Lao', korean: '라오어', bytes: 3699720 },
  { code: 'lat', native: 'Latina', english: 'Latin', korean: '라틴어', bytes: 1739234 },
  { code: 'lav', native: 'Latviešu', english: 'Latvian', korean: '라트비아어', bytes: 1318441 },
  { code: 'lit', native: 'Lietuvių', english: 'Lithuanian', korean: '리투아니아어', bytes: 1901451 },
  { code: 'ltz', native: 'Lëtzebuergesch', english: 'Luxembourgish', korean: '룩셈부르크어', bytes: 1816965 },
  { code: 'mkd', native: 'Македонски', english: 'Macedonian', korean: '마케도니아어', bytes: 719182 },
  { code: 'msa', native: 'Bahasa Melayu', english: 'Malay', korean: '말레이어', bytes: 1177136, aliases: ['melayu'] },
  { code: 'mal', native: 'മലയാളം', english: 'Malayalam', korean: '말라얄람어', bytes: 2794667 },
  { code: 'mlt', native: 'Malti', english: 'Maltese', korean: '몰타어', bytes: 1164274 },
  { code: 'mar', native: 'मराठी', english: 'Marathi', korean: '마라티어', bytes: 1966154 },
  { code: 'enm', native: 'Middle English', english: 'Middle English', korean: '중세 영어', bytes: 1991361 },
  { code: 'frm', native: 'Moyen français', english: 'Middle French', korean: '중세 프랑스어', bytes: 1000934 },
  { code: 'mon', native: 'Монгол', english: 'Mongolian', korean: '몽골어', bytes: 1318327 },
  { code: 'mri', native: 'Te reo Māori', english: 'Māori', korean: '마오리어', bytes: 545094 },
  { code: 'nep', native: 'नेपाली', english: 'Nepali', korean: '네팔어', bytes: 1594252 },
  { code: 'nor', native: 'Norsk', english: 'Norwegian', korean: '노르웨이어', bytes: 2490241 },
  { code: 'oci', native: 'Occitan', english: 'Occitan', korean: '오크어', bytes: 3192816 },
  { code: 'ori', native: 'ଓଡ଼ିଆ', english: 'Odia', korean: '오디아어', bytes: 1058704, aliases: ['oriya'] },
  { code: 'pus', native: 'پښتو', english: 'Pashto', korean: '파슈토어', bytes: 1420364 },
  { code: 'fas', native: 'فارسی', english: 'Persian', korean: '페르시아어', bytes: 424507, aliases: ['farsi'] },
  { code: 'pol', native: 'Polski', english: 'Polish', korean: '폴란드어', bytes: 2642356 },
  { code: 'por', native: 'Português', english: 'Portuguese', korean: '포르투갈어', bytes: 1392239 },
  { code: 'pan', native: 'ਪੰਜਾਬੀ', english: 'Punjabi', korean: '펀자브어', bytes: 1396216 },
  { code: 'que', native: 'Runasimi', english: 'Quechua', korean: '케추아어', bytes: 2581676 },
  { code: 'ron', native: 'Română', english: 'Romanian', korean: '루마니아어', bytes: 1692160 },
  { code: 'rus', native: 'Русский', english: 'Russian', korean: '러시아어', bytes: 2679598 },
  { code: 'san', native: 'संस्कृतम्', english: 'Sanskrit', korean: '산스크리트어', bytes: 5707023 },
  { code: 'gla', native: 'Gàidhlig', english: 'Scottish Gaelic', korean: '스코틀랜드 게일어', bytes: 1741804 },
  { code: 'srp', native: 'Српски', english: 'Serbian', korean: '세르비아어', bytes: 1537929 },
  { code: 'srp_latn', native: 'Srpski (latinica)', english: 'Serbian (Latin)', korean: '세르비아어 (라틴)', bytes: 1774421 },
  { code: 'snd', native: 'سنڌي', english: 'Sindhi', korean: '신디어', bytes: 1401126 },
  { code: 'sin', native: 'සිංහල', english: 'Sinhala', korean: '싱할라어', bytes: 1138317 },
  { code: 'slk', native: 'Slovenčina', english: 'Slovak', korean: '슬로바키아어', bytes: 2377899 },
  { code: 'slv', native: 'Slovenščina', english: 'Slovenian', korean: '슬로베니아어', bytes: 1346857 },
  { code: 'spa', native: 'Español', english: 'Spanish', korean: '스페인어', bytes: 2100190 },
  { code: 'spa_old', native: 'Español (antiguo)', english: 'Spanish (Old)', korean: '스페인어 (고대)', bytes: 1651913 },
  { code: 'sun', native: 'Basa Sunda', english: 'Sundanese', korean: '순다어', bytes: 762181 },
  { code: 'swa', native: 'Kiswahili', english: 'Swahili', korean: '스와힐리어', bytes: 1094930 },
  { code: 'swe', native: 'Svenska', english: 'Swedish', korean: '스웨덴어', bytes: 2503095 },
  { code: 'syr', native: 'ܣܘܪܝܝܐ', english: 'Syriac', korean: '시리아어', bytes: 1607141 },
  { code: 'tgk', native: 'Тоҷикӣ', english: 'Tajik', korean: '타지크어', bytes: 1164174 },
  { code: 'tam', native: 'தமிழ்', english: 'Tamil', korean: '타밀어', bytes: 1446167 },
  { code: 'tat', native: 'Татарча', english: 'Tatar', korean: '타타르어', bytes: 900603 },
  { code: 'tel', native: 'తెలుగు', english: 'Telugu', korean: '텔루구어', bytes: 1735518 },
  { code: 'tha', native: 'ไทย', english: 'Thai', korean: '태국어', bytes: 896631 },
  { code: 'bod', native: 'བོད་སྐད་', english: 'Tibetan', korean: '티베트어', bytes: 1269959 },
  { code: 'tir', native: 'ትግርኛ', english: 'Tigrinya', korean: '티그리냐어', bytes: 295477 },
  { code: 'ton', native: 'Lea faka-Tonga', english: 'Tongan', korean: '통가어', bytes: 586622 },
  { code: 'tur', native: 'Türkçe', english: 'Turkish', korean: '터키어', bytes: 2141291 },
  { code: 'ukr', native: 'Українська', english: 'Ukrainian', korean: '우크라이나어', bytes: 2114206 },
  { code: 'urd', native: 'اردو', english: 'Urdu', korean: '우르두어', bytes: 1023740 },
  { code: 'uig', native: 'ئۇيغۇرچە', english: 'Uyghur', korean: '위구르어', bytes: 1850426 },
  { code: 'uzb', native: 'Oʻzbekcha', english: 'Uzbek', korean: '우즈베크어', bytes: 3116151 },
  { code: 'uzb_cyrl', native: 'Ўзбекча (кирилл)', english: 'Uzbek (Cyrillic)', korean: '우즈베크어 (키릴)', bytes: 832890 },
  { code: 'vie', native: 'Tiếng Việt', english: 'Vietnamese', korean: '베트남어', bytes: 1423003 },
  { code: 'cym', native: 'Cymraeg', english: 'Welsh', korean: '웨일스어', bytes: 1363985 },
  { code: 'fry', native: 'Frysk', english: 'Western Frisian', korean: '서프리슬란트어', bytes: 1258612 },
  { code: 'yid', native: 'ייִדיש', english: 'Yiddish', korean: '이디시어', bytes: 445286 },
  { code: 'yor', native: 'Yorùbá', english: 'Yoruba', korean: '요루바어', bytes: 591178 },
] as const satisfies readonly LocalOcrLanguageInfo[];

export type LocalOcrLangCode = (typeof LOCAL_OCR_LANGUAGE_CATALOG)[number]['code'];

/** 전체 언어 코드 목록 */
export const LOCAL_OCR_LANGUAGES: readonly LocalOcrLangCode[] = LOCAL_OCR_LANGUAGE_CATALOG.map(
  (entry) => entry.code,
);

/** 카탈로그를 공통 인터페이스 타입으로 본 목록 — 일부 항목에만 있는 `aliases` 같은 선택 필드를 그대로 쓴다. */
const CATALOG: readonly LocalOcrLanguageInfo[] = LOCAL_OCR_LANGUAGE_CATALOG;

const LANGUAGE_BY_CODE = new Map<string, LocalOcrLanguageInfo>(
  CATALOG.map((entry) => [entry.code, entry]),
);

export function localOcrLangInfo(code: LocalOcrLangCode): LocalOcrLanguageInfo {
  return LANGUAGE_BY_CODE.get(code) ?? (LOCAL_OCR_LANGUAGE_CATALOG[0] as LocalOcrLanguageInfo);
}

/** Cache API 저장소 이름 — 언어 데이터 전용(모델 캐시 `pdf-ocr-models-v1` 와 분리) */
export const LOCAL_OCR_LANG_CACHE = 'pdf-ocr-lang-v1';

/** 언어 데이터 압축 파일 크기(바이트) — 카탈로그의 `bytes` 에서 만든다. */
export const LOCAL_OCR_LANG_BYTES: Record<LocalOcrLangCode, number> = Object.fromEntries(
  LOCAL_OCR_LANGUAGE_CATALOG.map((entry) => [entry.code, entry.bytes]),
) as Record<LocalOcrLangCode, number>;

/**
 * 화면에 보여 줄 언어 이름 메시지 키 — 원래부터 지원하던 7개 언어만 번역 문구를 쓴다.
 * 그 밖의 언어는 현지어 이름(`native`)을 그대로 보여 준다.
 */
export const LOCAL_OCR_LANG_LABEL_KEYS: Partial<Record<LocalOcrLangCode, string>> = {
  kor: 'ocr.local.lang.kor',
  eng: 'ocr.local.lang.eng',
  jpn: 'ocr.local.lang.jpn',
  chi_sim: 'ocr.local.lang.chi_sim',
  spa: 'ocr.local.lang.spa',
  rus: 'ocr.local.lang.rus',
  vie: 'ocr.local.lang.vie',
};

/** 화면에 보여 줄 주 이름 — 번역 문구가 있는 7개 언어는 번역을, 나머지는 현지어 이름을 쓴다. */
export function localOcrLangLabel(
  code: LocalOcrLangCode,
  translate: (key: string) => string,
): string {
  const key = LOCAL_OCR_LANG_LABEL_KEYS[code];
  return key ? translate(key) : localOcrLangInfo(code).native;
}

/** 주 이름 아래 작게 보여 줄 보조 이름 — 다른 언어 이름들(중복 제거) */
export function localOcrLangSubtitle(
  code: LocalOcrLangCode,
  translate: (key: string) => string,
): string {
  const primary = localOcrLangLabel(code, translate);
  const info = localOcrLangInfo(code);
  const parts: string[] = [];
  for (const candidate of [info.native, info.english, info.korean]) {
    if (!candidate || candidate === primary || parts.includes(candidate)) continue;
    parts.push(candidate);
  }
  return parts.join(' · ');
}

/** 선택한 여러 언어의 이름을 `한국어 + 영어` 처럼 이어 보여 준다. */
export function localOcrLangsLabel(
  langs: readonly LocalOcrLangCode[],
  translate: (key: string) => string,
): string {
  return langs.map((code) => localOcrLangLabel(code, translate)).join(' + ');
}

/**
 * 언어 데이터가 있는 CDN 경로(디렉터리).
 * 브라우저 로컬 인식 엔진이 `{base}/{lang}.traineddata.gz` 를 가져온다.
 * (엔진의 기본 내려받기 경로와 같은 주소다 — `vite.config.ts` 의 런타임 캐시 규칙도 같은 경로 구조를 가리킨다)
 */
export function localOcrLangBaseUrl(code: LocalOcrLangCode): string {
  return `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${code}/4.0.0_best_int`;
}

export function localOcrLangDataUrl(code: LocalOcrLangCode): string {
  return `${localOcrLangBaseUrl(code)}/${code}.traineddata.gz`;
}

/** 언어 데이터 크기를 사람이 읽기 쉬운 MB 문자열로 (소수 첫째 자리) */
export function localOcrLangSizeMb(code: LocalOcrLangCode): string {
  return (LOCAL_OCR_LANG_BYTES[code] / (1024 * 1024)).toFixed(1);
}

/** 앱 UI 언어 코드 → 무료 인식 대상 언어 기본값 */
export function defaultLocalOcrLangFor(uiLanguage: string | null | undefined): LocalOcrLangCode {
  switch ((uiLanguage ?? '').toLowerCase()) {
    case 'en':
      return 'eng';
    case 'ja':
      return 'jpn';
    case 'zh-cn':
    case 'zh':
      return 'chi_sim';
    case 'es':
      return 'spa';
    case 'ru':
      return 'rus';
    case 'vi':
      return 'vie';
    default:
      return 'kor';
  }
}

export function isLocalOcrLangCode(value: unknown): value is LocalOcrLangCode {
  return typeof value === 'string' && LANGUAGE_BY_CODE.has(value);
}

// ─────────────────────────────────────────────────────────────
// 선택 규칙 — 한 번에 최대 2개, 최소 1개
// ─────────────────────────────────────────────────────────────

/** 한 번에 함께 선택할 수 있는 최대 언어 수 */
export const LOCAL_OCR_MAX_SELECTED = 2;

/**
 * 처음 화면에 보여 줄 언어 카드 — 한국어 · 영어.
 * 앱 UI 언어의 기본 인식 언어가 그 둘 밖이면(예: 일본어 화면 → `jpn`) 그 언어도 함께 둔다.
 */
export function initialLocalOcrLangCards(defaultLang: LocalOcrLangCode): LocalOcrLangCode[] {
  const cards: LocalOcrLangCode[] = ['kor', 'eng'];
  if (!cards.includes(defaultLang)) cards.push(defaultLang);
  return cards;
}

/** 선택한 언어 조합의 키(`eng+kor`) — 순서와 무관하게 같은 조합이면 같은 키다. 워커 재사용 판단에 쓴다. */
export function localOcrLangComboKey(langs: readonly LocalOcrLangCode[]): string {
  return [...langs].sort().join('+');
}

export type LocalOcrLangBlockReason = 'max' | 'min';

export interface LocalOcrLangToggleResult {
  langs: LocalOcrLangCode[];
  /** 선택이 막혔을 때 그 이유 — `max`: 이미 2개 선택됨, `min`: 마지막 1개는 해제할 수 없음 */
  blocked: LocalOcrLangBlockReason | null;
}

/**
 * 카드 탭 — 선택/해제.
 * - 이미 2개가 선택돼 있으면 새 언어를 고를 수 없다(`max`).
 * - 마지막 1개는 해제할 수 없다(`min`, 최소 1개 유지).
 */
export function toggleLocalOcrLang(
  selected: readonly LocalOcrLangCode[],
  code: LocalOcrLangCode,
): LocalOcrLangToggleResult {
  if (selected.includes(code)) {
    if (selected.length <= 1) return { langs: [...selected], blocked: 'min' };
    return { langs: selected.filter((item) => item !== code), blocked: null };
  }
  if (selected.length >= LOCAL_OCR_MAX_SELECTED) {
    return { langs: [...selected], blocked: 'max' };
  }
  return { langs: [...selected, code], blocked: null };
}

export interface LocalOcrLangAddResult {
  /** 카드 목록 — 이미 있던 언어는 그대로 두고 새 언어만 뒤에 덧붙인다. */
  cards: LocalOcrLangCode[];
  /** 선택 상태 — 빈 자리가 있으면 새로 추가한 언어를 차례로 채우고, 자리가 없으면 그대로 둔다. */
  langs: LocalOcrLangCode[];
  /** 빈 자리가 없어 일부만(또는 전혀) 선택하지 못했을 때 `max` */
  blocked: 'max' | null;
}

/**
 * `언어 추가` 시트에서 확인을 누르면 카드 목록에 새 언어를 더한다.
 * - 시트에서는 언어를 개수 제한 없이 고를 수 있다(카드만 추가).
 * - 선택은 최대 2개까지만 — 빈 자리가 있으면 새로 추가한 언어로 채우고, 모자라면 `blocked: 'max'` 로 안내한다.
 */
export function addLocalOcrLangs(
  cards: readonly LocalOcrLangCode[],
  selected: readonly LocalOcrLangCode[],
  codes: readonly LocalOcrLangCode[],
): LocalOcrLangAddResult {
  const nextCards = [...cards];
  const added: LocalOcrLangCode[] = [];
  for (const code of codes) {
    if (nextCards.includes(code)) continue;
    nextCards.push(code);
    added.push(code);
  }
  const nextSelected = [...selected];
  let blocked: 'max' | null = null;
  for (const code of added) {
    if (nextSelected.length >= LOCAL_OCR_MAX_SELECTED) {
      blocked = 'max';
      break;
    }
    nextSelected.push(code);
  }
  return { cards: nextCards, langs: nextSelected, blocked };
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
 * 언어 카탈로그 검색 — 코드(`kor`) · 현지어(`日本語`) · 영문(`French`) · 한국어(`프랑스어`) · 별칭(`farsi`)을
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
