import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

/**
 * Spring `MessageSource` 와 같은 형식의 `messages_*.properties` 를 빌드 · 개발 시점에 파싱해
 * i18next 리소스로 공급하는 Vite 플러그인.
 *
 * - `virtual:i18n-messages:<code>` — 언어 1개(예: `virtual:i18n-messages:ko`)의 평면 메시지.
 *   앱은 현재 언어 청크 1개만 동적으로 불러오고, 나머지 6개 언어는 언어를 바꿀 때 지연 로드한다
 *   (코드 스플리팅 — 첫 번들에서 다른 언어 메시지가 빠진다).
 * - `virtual:i18n-messages` — 7개 언어 전체(디버깅 · 호환용, 앱 번들에서는 쓰지 않는다).
 * - 원본은 `.properties` 하나뿐 — 파싱된 JSON 을 커밋하지 않는다(중복 없음, dev 는 HMR 지원).
 * - 위치: 먼저 `backend/src/main/resources/messages/`(Spring 표준 경로)를 보고,
 *   없으면 `src/i18n/messages/`(프론트 전용 배포용)를 본다.
 * - 지원 문법: UTF-8, `#` · `!` 주석, 빈 줄, `=` · `:` 구분자, 줄 끝 `\` 이어쓰기,
 *   `\n` `\t` `\r` `\f` `\\` `\ ` `\:` `\=` 및 `\uXXXX` 유니코드 이스케이프.
 * - Spring 자리표시자 `{0}` · `{1}` 는 i18next 보간 `{{0}}` · `{{1}}` 로 자동 변환한다.
 * - 키는 점 표기 그대로 평면 키로 쓴다(`keySeparator: false`) — `foo` 와 `foo.bar` 충돌 방지.
 */

export const I18N_LANGUAGES = [
  { code: 'ko', file: 'messages_ko.properties' },
  { code: 'en', file: 'messages_en.properties' },
  { code: 'es', file: 'messages_es.properties' },
  { code: 'ja', file: 'messages_ja.properties' },
  { code: 'zh-CN', file: 'messages_zh_CN.properties' },
  { code: 'ru', file: 'messages_ru.properties' },
  { code: 'vi', file: 'messages_vi.properties' },
] as const;

export type I18nLanguageCode = (typeof I18N_LANGUAGES)[number]['code'];

export const VIRTUAL_MODULE_ID = 'virtual:i18n-messages';
/** 언어별 가상 모듈 접두사 — `virtual:i18n-messages:ko` 처럼 쓴다. */
export const VIRTUAL_LOCALE_MODULE_PREFIX = 'virtual:i18n-messages:';
const RESOLVED_VIRTUAL_MODULE_ID = '\0' + VIRTUAL_MODULE_ID;
const RESOLVED_LOCALE_MODULE_PREFIX = '\0' + VIRTUAL_LOCALE_MODULE_PREFIX;

/** 한 언어의 메시지를 평면 `{ key: value }` 로 읽는다(파일이 없으면 빈 객체). */
function readLocaleMessages(dir: string | null, file: string): Record<string, string> {
  if (!dir) return {};
  const filePath = path.join(dir, file);
  if (!fs.existsSync(filePath)) return {};
  return parseSpringProperties(fs.readFileSync(filePath, 'utf8'));
}

/** Spring properties 값의 이스케이프(`\n` · `\t` · `\uXXXX` …)를 실제 문자로 되돌린다. */
function unescapeProperties(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    if (next === 'n') out += '\n';
    else if (next === 't') out += '\t';
    else if (next === 'r') out += '\r';
    else if (next === 'f') out += '\f';
    else if (next === 'u') {
      const hex = raw.slice(i + 1, i + 5);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else {
        out += 'u';
      }
    } else {
      // `\\` · `\ ` · `\:` · `\=` · `\#` 등은 백슬래시만 떼고 문자 그대로
      out += next;
    }
  }
  return out;
}

/** 물리 줄을 논리 줄로 합친다 — 줄 끝의 홀수 백슬래시는 다음 줄과 이어진다. */
function joinLogicalLines(source: string): string[] {
  const physical = source.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const logical: string[] = [];
  let buffer: string | null = null;
  for (const line of physical) {
    const current: string = buffer === null ? line : buffer + line.replace(/^[ \t\f]*/, '');
    // 줄 끝 백슬래시 개수가 홀수이면 이어쓰기
    let trailing = 0;
    for (let i = current.length - 1; i >= 0 && current[i] === '\\'; i -= 1) trailing += 1;
    if (trailing % 2 === 1 && current.trimEnd().endsWith('\\')) {
      buffer = current.slice(0, -1);
      continue;
    }
    buffer = null;
    logical.push(current);
  }
  if (buffer !== null) logical.push(buffer);
  return logical;
}

/** Spring `messages.properties` 한 파일을 평면 `{ key: value }` 로 파싱한다. */
export function parseSpringProperties(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of joinLogicalLines(source)) {
    const trimmedStart = line.replace(/^[ \t\f]+/, '');
    if (!trimmedStart || trimmedStart.startsWith('#') || trimmedStart.startsWith('!')) continue;

    // 키: 이스케이프되지 않은 `=`, `:`, 공백까지
    let keyEnd = 0;
    while (keyEnd < trimmedStart.length) {
      const ch = trimmedStart[keyEnd];
      if (ch === '\\') {
        keyEnd += 2;
        continue;
      }
      if (ch === '=' || ch === ':' || ch === ' ' || ch === '\t' || ch === '\f') break;
      keyEnd += 1;
    }
    const rawKey = trimmedStart.slice(0, keyEnd);
    let rest = trimmedStart.slice(keyEnd).replace(/^[ \t\f]+/, '');
    if (rest.startsWith('=') || rest.startsWith(':')) {
      rest = rest.slice(1).replace(/^[ \t\f]+/, '');
    }
    const key = unescapeProperties(rawKey);
    if (!key) continue;
    const value = unescapeProperties(rest)
      // Spring `{0}` 자리표시자 → i18next `{{0}}`
      .replace(/\{(\d+)\}/g, '{{$1}}');
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      console.warn(`[spring-properties-i18n] duplicate key "${key}" — later value wins`);
    }
    result[key] = value;
  }
  return result;
}

/** 후보 디렉터리 중 실제로 존재하는 첫 `messages` 폴더를 돌려준다. */
export function resolveMessagesDir(root: string, candidates?: string[]): string | null {
  const dirs = candidates ?? [
    path.resolve(root, '../backend/src/main/resources/messages'),
    path.resolve(root, 'src/i18n/messages'),
  ];
  for (const dir of dirs) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  }
  return null;
}

function readAllMessages(dir: string): Record<string, Record<string, string>> {
  const messages: Record<string, Record<string, string>> = {};
  for (const { code, file } of I18N_LANGUAGES) {
    const filePath = path.join(dir, file);
    if (!fs.existsSync(filePath)) {
      console.warn(`[spring-properties-i18n] missing ${file} in ${dir}`);
      messages[code] = messages[code] ?? {};
      continue;
    }
    messages[code] = parseSpringProperties(fs.readFileSync(filePath, 'utf8'));
  }
  // 언어별 키 집합 차이는 경고만 남긴다(빌드는 계속)
  const reference = new Set(Object.keys(messages.ko ?? {}));
  for (const { code, file } of I18N_LANGUAGES) {
    if (code === 'ko') continue;
    const parsed = messages[code];
    const missing = [...reference].filter((key) => !(key in parsed));
    const extra = Object.keys(parsed).filter((key) => !reference.has(key));
    if (missing.length || extra.length) {
      console.warn(
        `[spring-properties-i18n] ${file}: missing ${missing.length}, extra ${extra.length}${missing.length ? ` (e.g. ${missing.slice(0, 3).join(', ')})` : ''}`,
      );
    }
  }
  return messages;
}

export interface SpringPropertiesI18nOptions {
  /** `messages_*.properties` 를 찾을 디렉터리 후보(기본: backend → frontend) */
  dirs?: string[];
}

export function springPropertiesI18n(options: SpringPropertiesI18nOptions = {}): Plugin {
  let root = process.cwd();
  let resolvedDir: string | null = null;

  return {
    name: 'spring-properties-i18n',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
      resolvedDir = resolveMessagesDir(root, options.dirs);
      if (resolvedDir) {
        console.info(`[spring-properties-i18n] messages: ${resolvedDir}`);
      } else {
        console.warn('[spring-properties-i18n] no messages directory found — UI strings fall back to keys');
      }
    },
    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) return RESOLVED_VIRTUAL_MODULE_ID;
      if (id.startsWith(VIRTUAL_LOCALE_MODULE_PREFIX)) {
        const code = id.slice(VIRTUAL_LOCALE_MODULE_PREFIX.length);
        if (I18N_LANGUAGES.some((item) => item.code === code)) return RESOLVED_LOCALE_MODULE_PREFIX + code;
      }
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_MODULE_ID) {
        const dir = resolvedDir ?? resolveMessagesDir(root, options.dirs);
        const messages = dir ? readAllMessages(dir) : {};
        return `export default ${JSON.stringify(messages)};`;
      }
      if (id.startsWith(RESOLVED_LOCALE_MODULE_PREFIX)) {
        const code = id.slice(RESOLVED_LOCALE_MODULE_PREFIX.length);
        const language = I18N_LANGUAGES.find((item) => item.code === code);
        if (!language) return null;
        const dir = resolvedDir ?? resolveMessagesDir(root, options.dirs);
        const messages = readLocaleMessages(dir, language.file);
        return `export default ${JSON.stringify(messages)};`;
      }
      return null;
    },
    configureServer(server: ViteDevServer) {
      const dir = resolvedDir ?? resolveMessagesDir(root, options.dirs);
      if (!dir) return;
      server.watcher.add(dir);
      const reload = (file: string) => {
        if (!file.endsWith('.properties')) return;
        if (path.dirname(path.resolve(file)) !== path.resolve(dir)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_MODULE_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        for (const item of I18N_LANGUAGES) {
          const localeMod = server.moduleGraph.getModuleById(`${RESOLVED_LOCALE_MODULE_PREFIX}${item.code}`);
          if (localeMod) server.moduleGraph.invalidateModule(localeMod);
        }
        server.ws.send({ type: 'full-reload' });
        console.info(`[spring-properties-i18n] ${path.basename(file)} changed — reloading`);
      };
      server.watcher.on('change', reload);
      server.watcher.on('add', reload);
      server.watcher.on('unlink', reload);
    },
  };
}

export default springPropertiesI18n;
