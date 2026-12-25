import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Vercel Hobby Fluid Active CPU 초과 → 402 DEPLOYMENT_DISABLED (2026-10-26~) 원인:
// 1) root layout 이 `await headers()` 로 x-pathname 을 읽어 전 라우트가 dynamic 으로 강제
//    (모든 revalidate 무시, 요청마다 서버 렌더 + Supabase 조회).
// 2) [param] 세그먼트 page / opengraph-image / twitter-image 에 generateStaticParams 부재 →
//    revalidate 가 있어도 매 요청 dynamic 렌더 (Next.js 규칙: 빈 배열이라도 반환해야 ISR).
// 수정 후 build 기준 dynamic 라우트 184 → 31 (api / debug / feed / leaderboard / search 만 잔존).

const APP = join(__dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === '__tests__' || name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// 의도적 dynamic: /api (route handler), /debug (BASIC auth 내부 대시보드)
const INTENTIONALLY_DYNAMIC = /^(api|debug)\//;

describe('ISR static guard (402 Fluid Active CPU 재발 차단)', () => {
  it('root layout 은 request-time API (headers/cookies) 를 쓰지 않는다', () => {
    const src = readFileSync(join(APP, 'layout.tsx'), 'utf8');
    expect(src).not.toMatch(/from ["']next\/headers["']/);
  });

  const targets = walk(APP).filter((p) => {
    const rel = relative(APP, p);
    return (
      rel.includes('[') &&
      !INTENTIONALLY_DYNAMIC.test(rel) &&
      /\/(page|opengraph-image|twitter-image)\.tsx$/.test(rel)
    );
  });

  it('대상 파일이 존재한다', () => {
    // 2026-12-14: 동적 세그먼트 OG/트위터 이미지 60개 제거(public/og 정적 이미지로 대체) → page.tsx 위주
    expect(targets.length).toBeGreaterThan(25);
  });

  for (const p of targets) {
    const rel = relative(APP, p);
    it(`${rel}: generateStaticParams export (없으면 매 요청 dynamic)`, () => {
      const src = readFileSync(p, 'utf8');
      // twitter-image 가 opengraph-image 를 default 만 re-export 하는 경우도 segment config 는
      // 파일 자체에 있어야 하므로 동일 검사.
      expect(src).toMatch(/export (async )?function generateStaticParams/);
      expect(src).toMatch(/export const revalidate = \d+/);
    });
  }
});
