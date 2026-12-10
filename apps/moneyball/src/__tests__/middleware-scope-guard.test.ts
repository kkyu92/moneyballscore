import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../middleware';

// cycle 4303: Next 16 middleware(proxy) 는 Node 런타임 함수. 전 요청 matcher 면 CDN 캐시
// HIT 페이지까지 매 요청 함수 실행 → Vercel Fluid Active CPU 소모 (402 family).
// 보안 헤더는 next.config.ts headers() 로 CDN 레벨 부여.
const APP = join(__dirname, '../..');

describe('middleware scope guard', () => {
  it('matcher 는 /debug 와 루트 .txt 만 (catch-all 금지)', () => {
    expect(config.matcher).toEqual(['/debug/:path*', '/([^/]+\\.txt)']);
  });

  it('next.config.ts headers() 가 middleware 와 동일한 보안 헤더를 전 경로에 부여', () => {
    const cfg = readFileSync(join(APP, 'next.config.ts'), 'utf8');
    const mw = readFileSync(join(APP, 'src/middleware.ts'), 'utf8');
    expect(cfg).toMatch(/source: "\/:path\*", headers: SECURITY_HEADERS/);
    for (const [k, v] of [
      ['X-Content-Type-Options', 'nosniff'],
      ['Referrer-Policy', 'strict-origin-when-cross-origin'],
      ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
    ]) {
      expect(cfg).toContain(`{ key: "${k}", value: "${v}" }`);
      expect(mw).toContain(`'${k}': '${v}'`);
    }
  });
});
