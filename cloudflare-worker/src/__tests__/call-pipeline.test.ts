import { describe, it, expect } from 'vitest';
import { callPipeline } from '../worker';

const env = { PIPELINE_URL: 'https://p/api', CRON_SECRET: 's', SUPABASE_URL: 'https://db', SUPABASE_SERVICE_KEY: 'k' };

function recorder(pipelineResp: () => Promise<Response>) {
  const calls: Array<{ url: string; body: string }> = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body) });
    if (url === env.PIPELINE_URL) return pipelineResp();
    return new Response(null, { status: 201 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('callPipeline 실패 기록 (cycle 4340)', () => {
  it('200 → pipeline_runs 기록 안 함', async () => {
    const { f, calls } = recorder(async () => new Response('{}', { status: 200 }));
    await callPipeline(env, 'announce', f);
    expect(calls.map((c) => c.url)).toEqual([env.PIPELINE_URL]);
  });
  it('HTTP 504 → status=error 행', async () => {
    const { f, calls } = recorder(async () => new Response('timeout', { status: 504 }));
    await callPipeline(env, 'announce', f);
    const row = JSON.parse(calls[1].body);
    expect(calls[1].url).toBe('https://db/rest/v1/pipeline_runs');
    expect(row).toMatchObject({ mode: 'announce', status: 'error', triggered_by: 'worker' });
    expect(row.errors[0]).toMatch(/HTTP 504/);
  });
  it('fetch 예외도 기록 (기존엔 미처리)', async () => {
    const { f, calls } = recorder(async () => { throw new Error('network lost'); });
    await callPipeline(env, 'announce', f);
    expect(JSON.parse(calls[1].body).errors[0]).toMatch(/fetch error .*network lost/);
  });
});
