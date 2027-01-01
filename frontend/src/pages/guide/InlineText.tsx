import { Link } from 'react-router-dom';

/**
 * 가이드 본문 문구의 최소 서식 — `**굵게**` 와 `[링크](/경로/)` 만 해석한다.
 * HTML 주입 없이 React 노드로만 만들므로 본문 데이터가 안전하다.
 */
const INLINE_PATTERN = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;

const LINK_CLASS =
  'font-semibold text-blue-600 underline decoration-blue-200 underline-offset-2 transition-colors hover:text-blue-700 hover:decoration-blue-400';

export default function InlineText({ text }: { text: string }) {
  const parts = text.split(INLINE_PATTERN).filter((part) => part.length > 0);
  return (
    <>
      {parts.map((part, index) => {
        const bold = /^\*\*([^*]+)\*\*$/.exec(part);
        if (bold) {
          return (
            <strong key={index} className="font-semibold text-slate-800">
              {bold[1]}
            </strong>
          );
        }
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (link) {
          const [, label, href] = link;
          if (href.startsWith('/')) {
            return (
              <Link key={index} to={href} className={LINK_CLASS}>
                {label}
              </Link>
            );
          }
          return (
            <a key={index} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
              {label}
            </a>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}
