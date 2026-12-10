import { afterEach, describe, expect, it, vi } from 'vitest';

interface SupabaseMockOptions {
  pollError?: { message: string } | null;
  scheduleError?: { message: string } | null;
  predsError?: { message: string } | null;
  poll?: unknown[];
  schedule?: unknown[];
  preds?: unknown[];
}

function makeSupabaseMock(opts: SupabaseMockOptions = {}) {
  const pollBuilder = {
    select: vi.fn().mockResolvedValue({
      data: opts.pollError ? null : (opts.poll ?? []),
      error: opts.pollError ?? null,
    }),
  };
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
      if (table === 'mlb_pick_poll_events') return pollBuilder;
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

describe('buildMlbCommunityVsAI', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('poll 없으면 빈 결과 (조회 자체를 스킵), degraded=false', async () => {
    supabaseMock = makeSupabaseMock({ poll: [] });
    const { buildMlbCommunityVsAI } = await import('../buildMlbCommunityAccuracy');
    const { stats: result, degraded } = await buildMlbCommunityVsAI();
    expect(result.communityGames).toBe(0);
    expect(result.communityAccuracy).toBeNull();
    expect(degraded).toBe(false);
  });

  it('poll select 실패 시 throw 대신 빈 결과 degrade + degraded=true (cycle 3247)', async () => {
    supabaseMock = makeSupabaseMock({ pollError: { message: 'boom' } });
    const { buildMlbCommunityVsAI } = await import('../buildMlbCommunityAccuracy');
    const { stats: result, degraded } = await buildMlbCommunityVsAI();
    expect(result.communityGames).toBe(0);
    expect(result.communityAccuracy).toBeNull();
    expect(degraded).toBe(true);
  });

  it('final 경기 없으면 빈 결과', async () => {
    supabaseMock = makeSupabaseMock({
      poll: [
        { external_game_id: 'g1', pick: 'home' },
        { external_game_id: 'g1', pick: 'home' },
        { external_game_id: 'g1', pick: 'away' },
      ],
      schedule: [],
    });
    const { buildMlbCommunityVsAI } = await import('../buildMlbCommunityAccuracy');
    const { stats: result, degraded } = await buildMlbCommunityVsAI();
    expect(result.communityGames).toBe(0);
    expect(degraded).toBe(false);
  });

  it('poll + final 경기 + 예측을 합쳐 커뮤니티/AI 정확도를 산출', async () => {
    supabaseMock = makeSupabaseMock({
      poll: [
        { external_game_id: 'g1', pick: 'home' },
        { external_game_id: 'g1', pick: 'home' },
        { external_game_id: 'g1', pick: 'away' },
      ],
      schedule: [{ external_game_id: 'g1', home_score: 5, away_score: 2 }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.6 }],
    });
    const { buildMlbCommunityVsAI } = await import('../buildMlbCommunityAccuracy');
    const { stats: result, degraded } = await buildMlbCommunityVsAI();
    expect(result.communityGames).toBe(1);
    expect(result.communityCorrect).toBe(1);
    expect(result.aiGamesWithPoll).toBe(1);
    expect(result.aiCorrectWithPoll).toBe(1);
    expect(degraded).toBe(false);
  });
});
