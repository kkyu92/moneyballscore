import { SCRAPER_RATE_LIMIT_DEFAULT_MS } from '@moneyball/shared';
import { sleep } from './fancy-stats';

interface RetryConfig {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  retryOn: number[];
  /** 시도 1회당 제한 시간(ms). 호출자가 options.signal 을 넘기면 그쪽을 따른다. */
  timeoutMs?: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  baseDelayMs: SCRAPER_RATE_LIMIT_DEFAULT_MS, // 2000ms
  maxDelayMs: 10000,
  retryOn: [429, 502, 503, 504],
  // 2026-12-14: 타임아웃 부재 → 상대 서버가 응답하지 않으면 Vercel maxDuration(300s)까지
  // 대기해 pipeline_runs 완료 기록조차 못 남김(announce 12-10~12-12, 워커 쪽 524 만 기록).
  timeoutMs: 15000,
};

// Transient HTTP error retry wrapper. Returns Response on success or exhaustion.
// Throws on network-level failure after all attempts.
export async function fetchWithRetry(
  url: string | URL,
  options?: RequestInit,
  config: RetryConfig = DEFAULT_RETRY_CONFIG,
): Promise<Response> {
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
    try {
      const timeoutMs = config.timeoutMs ?? DEFAULT_RETRY_CONFIG.timeoutMs;
      const signal = options?.signal ?? (timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined);
      const res = await fetch(url, { ...options, signal });
      if (config.retryOn.includes(res.status) && attempt < config.maxAttempts) {
        const delay = Math.min(config.baseDelayMs * attempt, config.maxDelayMs);
        await sleep(delay);
        continue;
      }
      return res;
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt < config.maxAttempts) {
        const delay = Math.min(config.baseDelayMs * attempt, config.maxDelayMs);
        await sleep(delay);
      }
    }
  }
  throw lastError ?? new Error('fetchWithRetry: max attempts exceeded');
}
