import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithRetry } from '../scrapers/fetch-with-retry';

// 2026-12-14: 타임아웃 부재로 응답 없는 서버가 announce 를 Vercel maxDuration 까지 붙잡음
// (pipeline_runs 완료 기록 0, 워커 524 만 기록). 시도마다 제한 시간 signal 을 붙이는지 가드.
describe('fetchWithRetry — 시도당 타임아웃', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('signal 미지정 시 타임아웃 signal 을 붙여 fetch 호출', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchWithRetry('https://example.test', { method: 'GET' });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.method).toBe('GET');
  });

  it('호출자가 signal 을 넘기면 그대로 사용', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const ctrl = new AbortController();
    await fetchWithRetry('https://example.test', { signal: ctrl.signal });
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBe(ctrl.signal);
  });

  it('응답 없는 서버 → 제한 시간 후 오류로 끝남 (무한 대기 X)', async () => {
    vi.stubGlobal('fetch', vi.fn((_u: unknown, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    })));
    await expect(
      fetchWithRetry('https://example.test', undefined, {
        maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 1, retryOn: [], timeoutMs: 20,
      }),
    ).rejects.toThrow();
  });
});
