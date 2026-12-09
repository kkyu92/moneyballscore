'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Root layout 이 `headers()` 로 pathname 을 읽으면 전 라우트가 dynamic 으로
 * 강제돼 모든 `revalidate` (ISR) 가 무시되고 요청마다 서버 렌더가 일어난다
 * (Vercel Hobby Fluid Active CPU 초과 → 402 DEPLOYMENT_DISABLED 주범).
 *
 * 대신 ko/en 두 변형을 서버에서 모두 렌더해 넘기고, 여기서 usePathname()
 * 으로 고른다. usePathname 은 정적 prerender 중에도 값이 있으므로 SSR HTML
 * 에도 올바른 언어가 들어간다.
 */
function isEnPath(pathname: string | null): boolean {
  return pathname === '/en' || (pathname?.startsWith('/en/') ?? false);
}

export function LocaleSlot({ ko, en }: { ko: ReactNode; en: ReactNode }) {
  return <>{isEnPath(usePathname()) ? en : ko}</>;
}

/** <html lang> 은 root layout 에서 정적으로 "ko" — /en 경로에선 클라이언트에서 보정. */
export function HtmlLangSync() {
  const pathname = usePathname();
  useEffect(() => {
    document.documentElement.lang = isEnPath(pathname) ? 'en' : 'ko';
  }, [pathname]);
  return null;
}
