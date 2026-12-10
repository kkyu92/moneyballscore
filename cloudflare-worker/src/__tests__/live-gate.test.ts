import { describe, it, expect } from 'vitest';
import { hasKboGamesOn } from '../worker';

const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k' };
const res = (body: unknown, ok = true) =>
  (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;

describe('hasKboGamesOn (live-update 비시즌 gate)', () => {
  it('경기 1건 이상 → true', async () => {
    expect(await hasKboGamesOn(env, '2026-04-01', res([{ id: 1 }]))).toBe(true);
  });
  it('경기 0건 → false (Vercel /api/live 호출 skip)', async () => {
    expect(await hasKboGamesOn(env, '2026-12-10', res([]))).toBe(false);
  });
  it('HTTP 에러 → true (fail-open)', async () => {
    expect(await hasKboGamesOn(env, '2026-12-10', res({}, false))).toBe(true);
  });
  it('네트워크 예외 → true (fail-open)', async () => {
    const boom = (async () => {
      throw new Error('net');
    }) as unknown as typeof fetch;
    expect(await hasKboGamesOn(env, '2026-12-10', boom)).toBe(true);
  });
  it('KBO(league_id=1) + 날짜로 조회', async () => {
    let url = '';
    const spy = (async (u: string) => {
      url = u;
      return new Response('[]');
    }) as unknown as typeof fetch;
    await hasKboGamesOn(env, '2026-12-10', spy);
    expect(url).toContain('league_id=eq.1');
    expect(url).toContain('game_date=eq.2026-12-10');
  });
});
