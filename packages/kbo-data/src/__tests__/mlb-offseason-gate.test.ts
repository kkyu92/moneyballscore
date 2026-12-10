import { describe, it, expect } from 'vitest';
import { isMlbInSeason, MLB_OFFSEASON_GATED_MODES } from '../pipeline/mlb-pipeline';

type Rows = { data: unknown; error: unknown };
function db(result: Rows | Error, capture?: (args: unknown[]) => void) {
  const chain = {
    select: () => chain,
    gte: (...a: unknown[]) => (capture?.(['gte', ...a]), chain),
    lte: (...a: unknown[]) => (capture?.(['lte', ...a]), chain),
    limit: async () => {
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return { from: () => chain } as never;
}

describe('MLB offseason gate', () => {
  it('statsapi_scrape 는 gate 제외 (개막 일정 최초 수집 경로)', () => {
    expect(MLB_OFFSEASON_GATED_MODES.has('mlb_statsapi_scrape')).toBe(false);
    expect(MLB_OFFSEASON_GATED_MODES.has('mlb_elo_update')).toBe(true);
  });
  it('주변 경기 있음 → 시즌 중', async () => {
    expect(await isMlbInSeason(db({ data: [{ game_date: '2026-09-20' }], error: null }), '2026-09-20')).toBe(true);
  });
  it('주변 경기 없음 → 비시즌', async () => {
    expect(await isMlbInSeason(db({ data: [], error: null }), '2026-12-10')).toBe(false);
  });
  it('조회 에러/예외 → fail-open', async () => {
    expect(await isMlbInSeason(db({ data: null, error: { message: 'x' } }), '2026-12-10')).toBe(true);
    expect(await isMlbInSeason(db(new Error('net')), '2026-12-10')).toBe(true);
  });
  it('window = date-3 .. date+1 (월 경계 포함)', async () => {
    const calls: unknown[][] = [];
    await isMlbInSeason(db({ data: [], error: null }, (a) => calls.push(a)), '2026-03-01');
    expect(calls).toEqual([['gte', 'game_date', '2026-02-26'], ['lte', 'game_date', '2026-03-02']]);
  });
});
