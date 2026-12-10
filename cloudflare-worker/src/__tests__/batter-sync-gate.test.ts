import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../worker';

const env = {
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k', SITE_URL: 'https://site',
  PIPELINE_URL: 'https://site/api/pipeline', CRON_SECRET: 's',
} as never;

async function fireAt03(gamesRows: unknown[]) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(String(u));
    if (String(u).includes('/rest/v1/games')) return new Response(JSON.stringify(gamesRows));
    return new Response('[]');
  }));
  const pending: Promise<unknown>[] = [];
  await worker.scheduled(
    { cron: '17 0-14 * * *', scheduledTime: Date.parse('2026-12-10T03:17:00Z') } as never,
    env,
    { waitUntil: (p: Promise<unknown>) => pending.push(p) } as never,
  );
  await Promise.allSettled(pending);
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe('UTC 03 batter-sync 비시즌 gate (cycle 4314)', () => {
  it('오늘·어제 경기 0건 → sync-batter-stats 호출 안 함', async () => {
    const urls = await fireAt03([]);
    expect(urls.some((u) => u.includes('/api/sync-batter-stats'))).toBe(false);
    expect(urls.filter((u) => u.includes('/rest/v1/games')).length).toBeGreaterThanOrEqual(2);
  });
  it('경기 있음 → 호출', async () => {
    const urls = await fireAt03([{ id: 1 }]);
    expect(urls.some((u) => u.includes('/api/sync-batter-stats'))).toBe(true);
  });
});

describe('SP 확정 로그 비시즌 gate (cycle 4323)', () => {
  it('오늘 경기 0건 → KBO /ws/ · Naver 호출 안 함', async () => {
    const urls = await fireAt03([]);
    expect(urls.some((u) => u.includes('koreabaseball.com'))).toBe(false);
    expect(urls.some((u) => u.includes('naver.com'))).toBe(false);
  });
  it('경기 있음 → 호출', async () => {
    const urls = await fireAt03([{ id: 1 }]);
    expect(urls.some((u) => u.includes('koreabaseball.com') || u.includes('naver.com'))).toBe(true);
  });
});
