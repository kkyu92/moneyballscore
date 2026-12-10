import { afterEach, describe, expect, it, vi } from 'vitest';

interface SupabaseMockOptions {
  scheduleError?: { message: string } | null;
  predsError?: { message: string } | null;
  schedule?: unknown[];
  preds?: unknown[];
}

function makeSupabaseMock(opts: SupabaseMockOptions = {}) {
  // cycle 4332: selectAllPages(.order().range()) 대응 — range 가 해당 구간 slice 를 resolve.
  const pagedBuilder = (rows: unknown[] | undefined, error: { message: string } | null | undefined) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'not', 'gte', 'lte', 'order']) b[m] = vi.fn(() => b);
    b.range = vi.fn((from: number, to: number) =>
      Promise.resolve({ data: error ? null : (rows ?? []).slice(from, to + 1), error: error ?? null }),
    );
    return b;
  };
  const scheduleBuilder = pagedBuilder(opts.schedule, opts.scheduleError);
  const predsBuilder = pagedBuilder(opts.preds, opts.predsError);
  return {
    from: vi.fn((table: string) => {
      if (table === 'mlb_schedule') return scheduleBuilder;
      if (table === 'predictions') return predsBuilder;
      throw new Error(`unexpected table: ${table}`);
    }),
  };
}

let supabaseMock: ReturnType<typeof makeSupabaseMock>;

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => Promise.resolve(supabaseMock),
}));

describe('buildMlbFactorAccuracy', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('final 경기 없으면 빈 배열, degraded=false', async () => {
    supabaseMock = makeSupabaseMock({ schedule: [] });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result, degraded } = await buildMlbFactorAccuracy();
    expect(result).toEqual([]);
    expect(degraded).toBe(false);
  });

  it('schedule select 실패 시 throw 대신 빈 배열 degrade + degraded=true (cycle 3247)', async () => {
    supabaseMock = makeSupabaseMock({ scheduleError: { message: 'boom' } });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result, degraded } = await buildMlbFactorAccuracy();
    expect(result).toEqual([]);
    expect(degraded).toBe(true);
  });

  it('lower-is-better(FIP) 팩터는 낮은 쪽 팀을 우세로 판정', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_score: 5, away_score: 2 }, // 홈 승
        { external_game_id: 'g2', home_score: 1, away_score: 3 }, // 원정 승
      ],
      preds: [
        // g1: 홈 sp_fip 낮음(3.0 < 4.0) → 팩터가 홈 우세 예측, 실제 홈 승 → 적중
        { external_game_id: 'g1', home_win_prob: 0.6, home_sp_fip: 3.0, away_sp_fip: 4.0 },
        // g2: 홈 sp_fip 낮음(3.5 < 4.5) → 팩터가 홈 우세 예측, 실제 원정 승 → 오답
        { external_game_id: 'g2', home_win_prob: 0.55, home_sp_fip: 3.5, away_sp_fip: 4.5 },
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    const spFip = result.find((r) => r.key === 'sp_fip');
    expect(spFip).toBeDefined();
    expect(spFip!.n).toBe(2);
    expect(spFip!.accuracy).toBe(0.5);
    expect(spFip!.homeN).toBe(2);
    expect(spFip!.awayN).toBe(0);
  });

  it('higher-is-better(wOBA) 팩터는 높은 쪽 팀을 우세로 판정', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [
        // 홈 woba 높음(.330 > .300) → 팩터가 홈 우세 예측, 실제 홈 승 → 적중
        { external_game_id: 'g1', home_win_prob: 0.6, home_lineup_woba: 0.33, away_lineup_woba: 0.3 },
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    const woba = result.find((r) => r.key === 'lineup_woba');
    expect(woba!.n).toBe(1);
    expect(woba!.accuracy).toBe(1);
    expect(woba!.homeN).toBe(1);
  });

  it('home===away 이거나 null 인 팩터 값은 skip (n=0 → filter 로 제외)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.6, home_sp_fip: 3.5, away_sp_fip: 3.5, home_war_total: null, away_war_total: null },
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    expect(result.find((r) => r.key === 'sp_fip')).toBeUndefined();
    expect(result.find((r) => r.key === 'war')).toBeUndefined();
  });

  it('actualHomeWin derive 불가(final 스코어 없음) 시 skip', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: null, away_score: null }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.6, home_sp_fip: 3.0, away_sp_fip: 4.0 }],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    expect(result).toEqual([]);
  });

  it('locale=en 이면 영어 라벨 사용', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.6, home_sp_fip: 3.0, away_sp_fip: 4.0 }],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy('en');
    expect(result.find((r) => r.key === 'sp_fip')?.label).toBe('Starter FIP');
  });

  it('elo/recent_form(home/away 쌍) 팩터도 우세 판정 (cycle 2824 wiring 복구)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [
        {
          external_game_id: 'g1',
          home_win_prob: 0.6,
          home_elo: 1550,
          away_elo: 1500,
          home_recent_form: 60,
          away_recent_form: 40,
        },
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    const elo = result.find((r) => r.key === 'elo');
    const recentForm = result.find((r) => r.key === 'recent_form');
    expect(elo?.n).toBe(1);
    expect(elo?.accuracy).toBe(1);
    expect(recentForm?.n).toBe(1);
    expect(recentForm?.accuracy).toBe(1);
  });

  it('head_to_head_rate(단일값, >0.5 홈 우세) 판정', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_score: 5, away_score: 2 }, // 홈 승
        { external_game_id: 'g2', home_score: 1, away_score: 3 }, // 원정 승
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.6, head_to_head_rate: 0.7 }, // 홈 우세 예측 → 적중
        { external_game_id: 'g2', home_win_prob: 0.55, head_to_head_rate: 0.6 }, // 홈 우세 예측 → 오답
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    const h2h = result.find((r) => r.key === 'head_to_head');
    expect(h2h?.n).toBe(2);
    expect(h2h?.accuracy).toBe(0.5);
    expect(h2h?.homeN).toBe(2);
  });

  it('head_to_head_rate=0.5(중립) 또는 null 이면 skip', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.6, head_to_head_rate: 0.5 }],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    expect(result.find((r) => r.key === 'head_to_head')).toBeUndefined();
  });

  it('결과는 accuracy 내림차순 정렬', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_score: 5, away_score: 2 },
      ],
      preds: [
        // sp_fip: 적중 (accuracy 1.0)
        { external_game_id: 'g1', home_win_prob: 0.6, home_sp_fip: 3.0, away_sp_fip: 4.0, home_war_total: 1, away_war_total: 5 },
        // war: 오답 (accuracy 0.0, 홈 war 낮은데 실제 홈 승 → war 는 원정 우세 예측했었음)
        { external_game_id: 'g2', home_win_prob: 0.6, home_sp_fip: 3.0, away_sp_fip: 4.0, home_war_total: 1, away_war_total: 5 },
      ],
    });
    const { buildMlbFactorAccuracy } = await import('../buildMlbFactorAccuracy');
    const { rows: result } = await buildMlbFactorAccuracy();
    const spFipIdx = result.findIndex((r) => r.key === 'sp_fip');
    const warIdx = result.findIndex((r) => r.key === 'war');
    expect(spFipIdx).toBeLessThan(warIdx);
  });
});
