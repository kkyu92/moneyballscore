import { describe, it, expect, vi } from 'vitest';
import { reconcileStaleGames } from '../pipeline/reconcile-stale';
import type { ScrapedGame } from '../types';

function makeDb(stale: Array<{ game_date: string; external_game_id: string }>, upsertError: { message: string } | null = null) {
  const upsert = vi.fn(async () => ({ error: upsertError }));
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'gte', 'lt', 'order']) q[m] = vi.fn(() => q);
  q.limit = vi.fn(async () => ({ data: stale, error: null }));
  q.upsert = upsert;
  return { db: { from: vi.fn(() => q) } as never, upsert };
}

const g = (id: string, status: ScrapedGame['status'], hs?: number, as?: number): ScrapedGame => ({
  date: '2026-08-28', homeTeam: 'SS', awayTeam: 'KT', gameTime: '18:30', stadium: '대구',
  status, homeScore: hs, awayScore: as, externalGameId: id,
});
const teamIdMap = { SS: 6, KT: 5 };

describe('reconcileStaleGames (cycle 4337)', () => {
  it('stale 경기가 Naver 에서 postponed/final 이면 upsert + final 날짜만 적중 갱신', async () => {
    const { db, upsert } = makeDb([
      { game_date: '2026-08-28', external_game_id: '20260828KTSS0' },
      { game_date: '2026-08-28', external_game_id: '20260828WOOB0' },
    ]);
    const fetchSchedule = vi.fn(async () => [g('20260828KTSS0', 'final', 5, 3), g('20260828XXXX0', 'final', 1, 0)]);
    const onFinal = vi.fn(async () => {});
    const errors: string[] = [];
    const n = await reconcileStaleGames(db, 1, teamIdMap, '2026-09-01', errors, onFinal, { fetchSchedule });
    expect(n).toBe(1);
    expect(fetchSchedule).toHaveBeenCalledTimes(1);
    const payload = (upsert.mock.calls[0] as unknown as [Array<{ external_game_id: string; status: string; winner_team_id: number | null }>])[0];
    expect(payload.map((p) => p.external_game_id)).toEqual(['20260828KTSS0']);
    expect(payload[0].winner_team_id).toBe(6);
    expect(onFinal).toHaveBeenCalledWith('2026-08-28');
    expect(errors).toEqual([]);
  });

  it('Naver 도 아직 scheduled 면 아무것도 안 함', async () => {
    const { db, upsert } = makeDb([{ game_date: '2026-08-28', external_game_id: '20260828KTSS0' }]);
    const onFinal = vi.fn(async () => {});
    const n = await reconcileStaleGames(db, 1, teamIdMap, '2026-09-01', [], onFinal, {
      fetchSchedule: vi.fn(async () => [g('20260828KTSS0', 'scheduled')]),
    });
    expect(n).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
    expect(onFinal).not.toHaveBeenCalled();
  });

  it('postponed 만 → 적중 갱신 호출 없음', async () => {
    const { db } = makeDb([{ game_date: '2026-08-28', external_game_id: '20260828KTSS0' }]);
    const onFinal = vi.fn(async () => {});
    const n = await reconcileStaleGames(db, 1, teamIdMap, '2026-09-01', [], onFinal, {
      fetchSchedule: vi.fn(async () => [g('20260828KTSS0', 'postponed')]),
    });
    expect(n).toBe(1);
    expect(onFinal).not.toHaveBeenCalled();
  });

  it('stale 0건 → Naver 호출 없음 / Naver 오류 → errors 기록 후 계속', async () => {
    const empty = makeDb([]);
    const f0 = vi.fn();
    expect(await reconcileStaleGames(empty.db, 1, teamIdMap, '2026-09-01', [], vi.fn(), { fetchSchedule: f0 })).toBe(0);
    expect(f0).not.toHaveBeenCalled();

    const { db } = makeDb([{ game_date: '2026-08-28', external_game_id: 'A' }]);
    const errors: string[] = [];
    await reconcileStaleGames(db, 1, teamIdMap, '2026-09-01', errors, vi.fn(), {
      fetchSchedule: vi.fn(async () => { throw new Error('timeout'); }),
    });
    expect(errors[0]).toMatch(/stale reconcile naver 2026-08-28: timeout/);
  });
});
