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

// cycle 3247 — 반환 shape 이 bare 배열/객체에서 { rows/matchups+homeAway, degraded } 로 변경됨.
// mlb/accuracy 페이지가 Promise.all 로 이 builder 들을 호출했는데, 이 builder 들은 내부에서
// DB 오류를 catch-and-log 로 흡수(fail-silent)해 절대 reject 하지 않아 Promise.allSettled 로
// 바꿔도 DB 장애 배너가 못 뜨던 silent drift — degraded 플래그를 반환값에 실어 전달.

describe('buildAllMlbTeamAccuracy', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('final 경기 없으면 빈 배열, degraded=false', async () => {
    supabaseMock = makeSupabaseMock({ schedule: [] });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows, degraded } = await buildAllMlbTeamAccuracy();
    expect(rows).toEqual([]);
    expect(degraded).toBe(false);
  });

  it('schedule select 실패 시 throw 대신 빈 배열 degrade + degraded=true (cycle 3247)', async () => {
    supabaseMock = makeSupabaseMock({ scheduleError: { message: 'boom' } });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows, degraded } = await buildAllMlbTeamAccuracy();
    expect(rows).toEqual([]);
    expect(degraded).toBe(true);
  });

  it('홈/원정 양팀에 동일 판정을 집계 (경기 관련 팀 기준, KBO 정합)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_team_code: 'BOS', away_team_code: 'NYM', home_score: 1, away_score: 3 },
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.7 }, // 홈 예측, 홈 승 → 적중
        { external_game_id: 'g2', home_win_prob: 0.7 }, // 홈 예측, 원정 승 → 오답
      ],
    });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows, degraded } = await buildAllMlbTeamAccuracy();
    const byCode = new Map(rows.map((r) => [r.teamCode, r]));

    expect(degraded).toBe(false);
    expect(byCode.get('NYY')).toEqual({ teamCode: 'NYY', verifiedN: 1, correctN: 1, accuracyRate: 1 });
    expect(byCode.get('BOS')).toEqual({ teamCode: 'BOS', verifiedN: 2, correctN: 1, accuracyRate: 0.5 });
    expect(byCode.get('NYM')).toEqual({ teamCode: 'NYM', verifiedN: 1, correctN: 0, accuracyRate: 0 });
  });

  it('accuracyRate 내림차순 정렬 (KBO buildAllTeamAccuracy 정합, verifiedN 정렬 아님)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_team_code: 'BOS', away_team_code: 'NYM', home_score: 1, away_score: 3 },
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.7 }, // 홈 예측, 홈 승 → 적중
        { external_game_id: 'g2', home_win_prob: 0.7 }, // 홈 예측, 원정 승 → 오답
      ],
    });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildAllMlbTeamAccuracy();
    // NYY accuracyRate=1 (verifiedN=1), BOS accuracyRate=0.5 (verifiedN=2), NYM accuracyRate=0 (verifiedN=1)
    // verifiedN 내림차순이면 BOS 가 1등이 되지만, accuracyRate 내림차순이면 NYY 가 1등이어야 함
    expect(rows.map((r) => r.teamCode)).toEqual(['NYY', 'BOS', 'NYM']);
  });

  it('예측 없는 경기는 skip (external_game_id 매칭 없음)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 }],
      preds: [],
    });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildAllMlbTeamAccuracy();
    expect(rows).toEqual([]);
  });

  // cycle 3309 — mlb_schedule 은 StatsAPI 컨벤션 코드(TB/CWS/KC/SD/SF/AZ/WSH) 저장, teamCode
  // 는 canonical(TBR/CHW/KCR/SDP/SFG/ARI/WSN) 이어야 함(mlb-teams.ts). normalizeMlbTeamCode
  // 누락 시 /mlb/accuracy 의 TeamMatchupCards 가 canonical 코드로 .find() 해 이 7팀만 "데이터 없음"
  // 으로 보임 (사례 27 family 재발).
  it('mlb_schedule StatsAPI alias 코드(TB)가 canonical(TBR)로 정규화됨', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_team_code: 'TB', away_team_code: 'NYY', home_score: 5, away_score: 2 }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.7 }],
    });
    const { buildAllMlbTeamAccuracy } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildAllMlbTeamAccuracy();
    const byCode = new Map(rows.map((r) => [r.teamCode as string, r]));
    expect(byCode.has('TB')).toBe(false);
    expect(byCode.get('TBR')).toEqual({ teamCode: 'TBR', verifiedN: 1, correctN: 1, accuracyRate: 1 });
  });
});

describe('buildMlbMatchupData', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('final 경기 없으면 빈 matchups/homeAway, degraded=false', async () => {
    supabaseMock = makeSupabaseMock({ schedule: [] });
    const { buildMlbMatchupData } = await import('../buildMlbTeamAccuracy');
    const result = await buildMlbMatchupData();
    expect(result).toEqual({ matchups: [], homeAway: [], degraded: false });
  });

  it('schedule select 실패 시 throw 대신 빈 matchups/homeAway degrade + degraded=true (cycle 3247)', async () => {
    supabaseMock = makeSupabaseMock({ scheduleError: { message: 'boom' } });
    const { buildMlbMatchupData } = await import('../buildMlbTeamAccuracy');
    const result = await buildMlbMatchupData();
    expect(result).toEqual({ matchups: [], homeAway: [], degraded: true });
  });

  it('상대전적 양방향 집계 + 홈/원정 split', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_team_code: 'BOS', away_team_code: 'NYY', home_score: 1, away_score: 3 },
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.7 }, // 홈(NYY) 예측, 홈 승 → 적중
        { external_game_id: 'g2', home_win_prob: 0.7 }, // 홈(BOS) 예측, 원정 승 → 오답
      ],
    });
    const { buildMlbMatchupData } = await import('../buildMlbTeamAccuracy');
    const { matchups, homeAway, degraded } = await buildMlbMatchupData();

    expect(degraded).toBe(false);
    const nyyVsBos = matchups.find((m) => m.teamCode === 'NYY' && m.opponentCode === 'BOS');
    const bosVsNyy = matchups.find((m) => m.teamCode === 'BOS' && m.opponentCode === 'NYY');
    expect(nyyVsBos).toEqual({ teamCode: 'NYY', opponentCode: 'BOS', n: 2, correct: 1, accuracyRate: 0.5 });
    expect(bosVsNyy).toEqual({ teamCode: 'BOS', opponentCode: 'NYY', n: 2, correct: 1, accuracyRate: 0.5 });

    const haByCode = new Map(homeAway.map((h) => [h.teamCode, h]));
    expect(haByCode.get('NYY')).toEqual({
      teamCode: 'NYY', homeN: 1, homeCorrect: 1, homeAccuracy: 1, awayN: 1, awayCorrect: 0, awayAccuracy: 0,
    });
    expect(haByCode.get('BOS')).toEqual({
      teamCode: 'BOS', homeN: 1, homeCorrect: 0, homeAccuracy: 0, awayN: 1, awayCorrect: 1, awayAccuracy: 1,
    });
  });

  it('예측 없는 경기는 skip', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 }],
      preds: [],
    });
    const { buildMlbMatchupData } = await import('../buildMlbTeamAccuracy');
    const result = await buildMlbMatchupData();
    expect(result).toEqual({ matchups: [], homeAway: [], degraded: false });
  });

  // cycle 3309 — alias 팀(SD)이 양쪽(teamCode/opponentCode) 모두 canonical(SDP)로 정규화돼야
  // TeamMatchupCards 의 canonical 코드 .find() 가 매칭됨.
  it('mlb_schedule StatsAPI alias 코드가 matchups/homeAway 양쪽에서 canonical 로 정규화됨', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_team_code: 'SD', away_team_code: 'NYY', home_score: 5, away_score: 2 }],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.7 }],
    });
    const { buildMlbMatchupData } = await import('../buildMlbTeamAccuracy');
    const { matchups, homeAway } = await buildMlbMatchupData();
    expect(matchups.find((m) => m.teamCode === 'SDP' && m.opponentCode === 'NYY')).toBeDefined();
    expect(matchups.some((m) => (m.teamCode as string) === 'SD' || (m.opponentCode as string) === 'SD')).toBe(false);
    expect(homeAway.find((h) => h.teamCode === 'SDP')).toBeDefined();
  });
});

describe('buildMlbTeamBiasAnalysis', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('final 경기 없으면 빈 배열, degraded=false', async () => {
    supabaseMock = makeSupabaseMock({ schedule: [] });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows, degraded } = await buildMlbTeamBiasAnalysis();
    expect(rows).toEqual([]);
    expect(degraded).toBe(false);
  });

  it('schedule select 실패 시 throw 대신 빈 배열 degrade + degraded=true (cycle 3247)', async () => {
    supabaseMock = makeSupabaseMock({ scheduleError: { message: 'boom' } });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows, degraded } = await buildMlbTeamBiasAnalysis();
    expect(rows).toEqual([]);
    expect(degraded).toBe(true);
  });

  it('biasGap = predictedWinRate - actualWinPct, 실제 승패는 mlb_schedule final 스코어로 직접 derive (외부 standings 불필요)', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        // NYY 홈 5경기 모두 실제 승리, 예측은 3승만 (predictedWinRate=0.6, actualWinPct=1.0 → biasGap=-0.4)
        { external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g3', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g4', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
        { external_game_id: 'g5', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.7 }, // 홈(NYY) 예측승 → 실제도 승 → 적중
        { external_game_id: 'g2', home_win_prob: 0.7 },
        { external_game_id: 'g3', home_win_prob: 0.7 },
        { external_game_id: 'g4', home_win_prob: 0.3 }, // 원정(BOS) 예측승 → 실제는 홈 승 → 오답
        { external_game_id: 'g5', home_win_prob: 0.3 },
      ],
    });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildMlbTeamBiasAnalysis();
    const nyy = rows.find((r) => r.teamCode === 'NYY');
    expect(nyy).toBeDefined();
    expect(nyy!.predictedWinRate).toBeCloseTo(0.6);
    expect(nyy!.actualWinPct).toBeCloseTo(1.0);
    expect(nyy!.biasGap).toBeCloseTo(-0.4);
    // 결과는 |biasGap| 내림차순
    for (let i = 0; i < rows.length - 1; i++) {
      expect(Math.abs(rows[i].biasGap ?? 0)).toBeGreaterThanOrEqual(Math.abs(rows[i + 1].biasGap ?? 0));
    }
  });

  it('totalN < SMALL_SAMPLE_N(5) → 필터 제거', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 },
      ],
      preds: [{ external_game_id: 'g1', home_win_prob: 0.7 }],
    });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildMlbTeamBiasAnalysis();
    expect(rows).toEqual([]);
  });

  it('예측 없는 경기는 skip', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [{ external_game_id: 'g1', home_team_code: 'NYY', away_team_code: 'BOS', home_score: 5, away_score: 2 }],
      preds: [],
    });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildMlbTeamBiasAnalysis();
    expect(rows).toEqual([]);
  });

  it('mlb_schedule StatsAPI alias 코드(AZ)가 canonical(ARI)로 정규화됨', async () => {
    supabaseMock = makeSupabaseMock({
      schedule: [
        { external_game_id: 'g1', home_team_code: 'AZ', away_team_code: 'NYY', home_score: 5, away_score: 2 },
        { external_game_id: 'g2', home_team_code: 'AZ', away_team_code: 'NYY', home_score: 5, away_score: 2 },
        { external_game_id: 'g3', home_team_code: 'AZ', away_team_code: 'NYY', home_score: 5, away_score: 2 },
        { external_game_id: 'g4', home_team_code: 'AZ', away_team_code: 'NYY', home_score: 5, away_score: 2 },
        { external_game_id: 'g5', home_team_code: 'AZ', away_team_code: 'NYY', home_score: 5, away_score: 2 },
      ],
      preds: [
        { external_game_id: 'g1', home_win_prob: 0.7 },
        { external_game_id: 'g2', home_win_prob: 0.7 },
        { external_game_id: 'g3', home_win_prob: 0.7 },
        { external_game_id: 'g4', home_win_prob: 0.7 },
        { external_game_id: 'g5', home_win_prob: 0.7 },
      ],
    });
    const { buildMlbTeamBiasAnalysis } = await import('../buildMlbTeamAccuracy');
    const { rows } = await buildMlbTeamBiasAnalysis();
    expect(rows.some((r) => (r.teamCode as string) === 'AZ')).toBe(false);
    expect(rows.find((r) => r.teamCode === 'ARI')).toBeDefined();
  });
});
