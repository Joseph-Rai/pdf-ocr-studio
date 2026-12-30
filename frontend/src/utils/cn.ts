import { twMerge } from 'tailwind-merge';

/**
 * 조건부 className 을 합친다.
 * Tailwind 유틸리티가 서로 충돌하면(예: Button size 의 `px-5` 와 호출부의 `px-0`)
 * 뒤에 넘긴 값이 이기도록 tailwind-merge 로 정리한다.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return twMerge(classes.filter(Boolean).join(' '));
}
