import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  extractFormState, maxPagerPage, cookieHeaderFrom, fetchKboPitchersAllTeams,
} from '../kbo-pitcher';

const P = 'ctl00$ctl00$ctl00$cphContents$cphContents$cphContents$';
const row = (name: string, team: string) =>
  `<tr><td>1</td><td><a>${name}</a></td><td>${team}</td><td>3.00</td><td>10</td><td>3</td><td>2</td>` +
  `<td>0</td><td>0</td><td>0.600</td><td>50 1/3</td><td>45</td><td>4</td><td>15</td><td>2</td><td>40</td>` +
  `<td>20</td><td>17</td><td>1.19</td></tr>`;
const page = (rows: string[], pager = '') =>
  `<form><input type="hidden" name="__VIEWSTATE" value="vs&amp;1" />` +
  `<select name="${P}ddlTeam$ddlTeam"><option selected="selected" value="">팀 선택</option><option value="LG">LG</option></select>` +
  `<table>${rows.join('')}</table>${pager}</form>`;

afterEach(() => vi.unstubAllGlobals());

describe('kbo-pitcher all teams', () => {
  it('extractFormState — hidden + selected, entity decode', () => {
    const s = extractFormState(page([]));
    expect(s.__VIEWSTATE).toBe('vs&1');
    expect(s[`${P}ddlTeam$ddlTeam`]).toBe('');
  });
  it('maxPagerPage', () => {
    expect(maxPagerPage('x')).toBe(1);
    expect(maxPagerPage(`__doPostBack('${P}ucPager$btnNo1') ${P}ucPager$btnNo2`)).toBe(2);
  });
  it('cookieHeaderFrom', () => {
    expect(cookieHeaderFrom(['ASP.NET_SessionId=abc; path=/; HttpOnly', 'x=1'])).toBe('ASP.NET_SessionId=abc; x=1');
  });

  it('팀 postback + 2페이지 순회, 세션 쿠키 전달, 팀 실패는 skip', async () => {
    const calls: { body?: string; cookie?: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
      const h = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body as string | undefined;
      calls.push({ body, cookie: h.Cookie });
      if (!body) {
        return new Response(page([]), { headers: { 'set-cookie': 'ASP.NET_SessionId=s1; path=/' } });
      }
      const params = new URLSearchParams(body);
      const target = params.get('__EVENTTARGET');
      if (target?.endsWith('btnNo2')) return new Response(page([row('박투수', 'LG')]));
      const team = params.get(`${P}ddlTeam$ddlTeam`);
      if (team === 'HH') return new Response('err', { status: 500 });
      return new Response(page([row('김투수', team === 'LG' ? 'LG' : 'KT')], team === 'LG' ? `${P}ucPager$btnNo2` : ''));
    }));
    const out = await fetchKboPitchersAllTeams(['LG', 'KT', 'HH'], 0);
    expect(out.map((p) => `${p.name}@${p.team}`).sort()).toEqual(['김투수@KT', '김투수@LG', '박투수@LG']);
    expect(calls.slice(1).every((c) => c.cookie === 'ASP.NET_SessionId=s1')).toBe(true);
  });

  it('세션 쿠키 없으면 throw (호출부 Basic1 fallback)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(page([]))));
    await expect(fetchKboPitchersAllTeams(['LG'], 0)).rejects.toThrow('session cookie');
  });
});
