import { describe, it, expect } from 'vitest';
import { dispatchHealthAlert } from '../worker';

const env = { GH_DISPATCH_PAT: 'pat', GH_REPO: 'o/r' };

describe('dispatchHealthAlert (cycle 4326)', () => {
  it('204 → true, workflow_dispatch URL·ref=main', async () => {
    let url = ''; let body = '';
    const f = (async (u: string, init: RequestInit) => { url = u; body = String(init.body); return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
    expect(await dispatchHealthAlert(env, f)).toBe(true);
    expect(url).toBe('https://api.github.com/repos/o/r/actions/workflows/health-alert.yml/dispatches');
    expect(JSON.parse(body)).toEqual({ ref: 'main' });
  });
  it('PAT 미설정 → false (호출 안 함)', async () => {
    let called = false;
    const f = (async () => { called = true; return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
    expect(await dispatchHealthAlert({ GH_DISPATCH_PAT: '', GH_REPO: 'o/r' }, f)).toBe(false);
    expect(called).toBe(false);
  });
  it('401 → false', async () => {
    const f = (async () => new Response('bad creds', { status: 401 })) as unknown as typeof fetch;
    expect(await dispatchHealthAlert(env, f)).toBe(false);
  });
});
