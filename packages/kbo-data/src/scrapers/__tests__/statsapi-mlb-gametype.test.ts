import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchMlbSchedule } from '../statsapi-mlb';

afterEach(() => vi.unstubAllGlobals());

const game = (gamePk: number, gameType: string) => ({
  gamePk, gameType, gameDate: '2027-03-05T18:05:00Z', status: { detailedState: 'Scheduled' },
  teams: { home: { team: { abbreviation: 'NYY' } }, away: { team: { abbreviation: 'BOS' } } },
});

describe('fetchMlbSchedule gameType 필터 (cycle 4320)', () => {
  it('스프링(S)·시범(E)·올스타(A) 제외, 정규(R)·포스트시즌(F/D/L/W) 유지', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      dates: [{ games: [game(1, 'S'), game(2, 'E'), game(3, 'A'), game(4, 'R'), game(5, 'D'), game(6, 'W')] }],
    }))));
    const out = await fetchMlbSchedule('2027-03-05');
    expect(out.map((g) => g.gamePk)).toEqual([4, 5, 6]);
  });
});

describe('fetchMlbSchedule status 매핑 (cycle 4334)', () => {
  it('Cancelled → postponed', async () => {
    const g = { ...game(7, 'R'), status: { detailedState: 'Cancelled' } };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ dates: [{ games: [g] }] }))));
    const out = await fetchMlbSchedule('2026-10-20');
    expect(out[0].status).toBe('postponed');
  });
});

describe('fetchMlbSchedule 종료 상태 매핑 (cycle 4335)', () => {
  it.each(['Final', 'Game Over', 'Completed Early', 'Completed Early: Rain'])('%s → final', async (st) => {
    const g = { ...game(8, 'R'), status: { detailedState: st } };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ dates: [{ games: [g] }] }))));
    const out = await fetchMlbSchedule('2026-08-02');
    expect(out[0].status).toBe('final');
  });
});
