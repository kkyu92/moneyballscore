import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAllTeamAccuracy, buildTeamBiasAnalysis } from "../buildTeamAccuracy";

interface MockOptions {
  error?: { message: string } | null;
  data?: unknown[] | null;
}

function makeMock(opts: MockOptions = {}) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    match: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    // cycle 4355: selectAllPages 페이지 조회
    range: vi.fn((from: number, to: number) =>
      Promise.resolve({
        data: opts.error ? null : (opts.data ?? []).slice(from, to + 1),
        error: opts.error ?? null,
      }),
    ),
  };
  return { from: vi.fn().mockReturnValue(builder) };
}

let supabaseMock: ReturnType<typeof makeMock>;

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => Promise.resolve(supabaseMock),
}));

const { fetchStandingsMock } = vi.hoisted(() => ({ fetchStandingsMock: vi.fn() }));
vi.mock("@moneyball/kbo-data", () => ({ fetchStandings: fetchStandingsMock }));

describe("buildAllTeamAccuracy", () => {
  afterEach(() => vi.clearAllMocks());

  it("정상 데이터 → 팀별 집계 + 적중률 내림차순", async () => {
    supabaseMock = makeMock({
      data: [
        { is_correct: true,  game: { home_team: { code: "LG" }, away_team: { code: "HT" } } },
        { is_correct: true,  game: { home_team: { code: "LG" }, away_team: { code: "OB" } } },
        { is_correct: false, game: { home_team: { code: "LG" }, away_team: { code: "SK" } } },
        { is_correct: false, game: { home_team: { code: "HT" }, away_team: { code: "SS" } } },
      ],
    });

    const { rows: result, degraded } = await buildAllTeamAccuracy();

    const lg = result.find((r) => r.teamCode === "LG");
    const ht = result.find((r) => r.teamCode === "HT");

    expect(lg).toBeDefined();
    expect(lg!.verifiedN).toBe(3);
    expect(lg!.correctN).toBe(2);
    expect(lg!.accuracyRate).toBeCloseTo(2 / 3);

    expect(ht).toBeDefined();
    expect(ht!.verifiedN).toBe(2);
    expect(ht!.correctN).toBe(1);

    // 내림차순 정렬 확인 (accuracyRate 기준)
    for (let i = 0; i < result.length - 1; i++) {
      const cur = result[i].accuracyRate ?? -1;
      const nxt = result[i + 1].accuracyRate ?? -1;
      expect(cur).toBeGreaterThanOrEqual(nxt);
    }
    expect(degraded).toBe(false);
  });

  it("데이터 없음 → 빈 배열, degraded: false", async () => {
    supabaseMock = makeMock({ data: [] });
    const { rows: result, degraded } = await buildAllTeamAccuracy();
    expect(result).toEqual([]);
    expect(degraded).toBe(false);
  });

  it("game null → 해당 row 건너뜀", async () => {
    supabaseMock = makeMock({
      data: [
        { is_correct: true, game: null },
        { is_correct: true, game: { home_team: { code: "SS" }, away_team: { code: "NC" } } },
      ],
    });
    const { rows: result } = await buildAllTeamAccuracy();
    expect(result.find((r) => r.teamCode === "SS")).toBeDefined();
    expect(result.length).toBe(2); // SS, NC만
  });

  it("DB error → throw 대신 빈 배열 degrade (captureFallback) + degraded: true 노출", async () => {
    supabaseMock = makeMock({ error: { message: "db error" } });
    const { rows: result, degraded } = await buildAllTeamAccuracy();
    expect(result).toEqual([]);
    expect(degraded).toBe(true);
  });

  it("기본 cohort = CURRENT_MODEL_FILTER(v1.8 단일값) — in() 호출 확인", async () => {
    supabaseMock = makeMock({ data: [] });
    await buildAllTeamAccuracy();
    const builder = supabaseMock.from.mock.results[0].value;
    expect(builder.in).toHaveBeenCalledWith("scoring_rule", [expect.any(String)]);
    expect(builder.in.mock.calls[0][1]).toHaveLength(1);
  });

  it("cohort 옵션 전달 시 그대로 in() 에 사용 (standings/home 의 PRODUCTION_COHORT_RULES 일치 목적, #1338 family)", async () => {
    supabaseMock = makeMock({ data: [] });
    await buildAllTeamAccuracy({ cohort: ["v1.8", "v1.8-credit-fail"] });
    const builder = supabaseMock.from.mock.results[0].value;
    expect(builder.in).toHaveBeenCalledWith("scoring_rule", ["v1.8", "v1.8-credit-fail"]);
  });
});

describe("buildTeamBiasAnalysis", () => {
  afterEach(() => vi.clearAllMocks());

  it("biasGap = predictedWinRate - actualWinPct 계산 정확 (predicted_winner === home_team.id 기준)", async () => {
    supabaseMock = makeMock({
      data: [
        // predicted_winner=1 (LG team id) === home_team.id=1 → LG predicted win
        { predicted_winner: 1, is_correct: true,  game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } } },
        { predicted_winner: 1, is_correct: true,  game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } } },
        { predicted_winner: 1, is_correct: false, game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } } },
        { predicted_winner: 1, is_correct: false, game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } } },
        { predicted_winner: 1, is_correct: false, game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } } },
      ],
    });
    fetchStandingsMock.mockResolvedValue([
      { teamCode: "LG", winPct: 0.4, rank: 1, games: 10, wins: 4, draws: 0, losses: 6, gamesBehind: 0, recent10: "" },
      { teamCode: "HT", winPct: 0.5, rank: 2, games: 10, wins: 5, draws: 0, losses: 5, gamesBehind: 0, recent10: "" },
    ]);

    const { rows: result } = await buildTeamBiasAnalysis();
    const lg = result.find((r) => r.teamCode === "LG");
    expect(lg).toBeDefined();
    // LG home 5경기 모두 predicted_winner === home id → predictedHomeWin=true → LG predictedWinN=5
    expect(lg!.predictedWinRate).toBeCloseTo(1.0);
    // biasGap = 1.0 - 0.4 = 0.6
    expect(lg!.biasGap).toBeCloseTo(0.6);
    // 결과는 |biasGap| 내림차순
    for (let i = 0; i < result.length - 1; i++) {
      expect(Math.abs(result[i].biasGap ?? 0)).toBeGreaterThanOrEqual(Math.abs(result[i + 1].biasGap ?? 0));
    }
  });

  it("predicted_winner === away team (home team id 아님) → predictedHomeWin=false 정확 판별", async () => {
    // 과거 버그: confidence > baseline 만으로 home 승리 예측 여부 판단 → away 팀이 예측 승자여도
    // confidence 높으면 home 예측승리로 오판. predicted_winner 직접 비교로 수정.
    supabaseMock = makeMock({
      data: Array.from({ length: 5 }, () => ({
        predicted_winner: 2, // away team(HT) id — home team(id=1) 아님
        is_correct: true,
        game: { home_team: { id: 1, code: "LG" }, away_team: { code: "HT" } },
      })),
    });
    fetchStandingsMock.mockResolvedValue([
      { teamCode: "LG", winPct: 0.4, rank: 1, games: 10, wins: 4, draws: 0, losses: 6, gamesBehind: 0, recent10: "" },
      { teamCode: "HT", winPct: 0.5, rank: 2, games: 10, wins: 5, draws: 0, losses: 5, gamesBehind: 0, recent10: "" },
    ]);

    const { rows: result } = await buildTeamBiasAnalysis();
    const lg = result.find((r) => r.teamCode === "LG");
    const ht = result.find((r) => r.teamCode === "HT");
    // LG(home)는 한 번도 예측승리 아님, HT(away)가 매번 예측승리
    expect(lg!.predictedWinRate).toBeCloseTo(0);
    expect(ht!.predictedWinRate).toBeCloseTo(1.0);
  });

  it("totalN < 5 → 필터 제거", async () => {
    supabaseMock = makeMock({
      data: [
        { predicted_winner: 1, is_correct: true, game: { home_team: { id: 1, code: "SS" }, away_team: { code: "NC" } } },
        { predicted_winner: 1, is_correct: true, game: { home_team: { id: 1, code: "SS" }, away_team: { code: "NC" } } },
        { predicted_winner: 1, is_correct: true, game: { home_team: { id: 1, code: "SS" }, away_team: { code: "NC" } } },
        // SS=4, NC=4 — 둘 다 n<5는 아니지만 4건이면 필터 아웃 (min=5)
      ],
    });
    fetchStandingsMock.mockResolvedValue([]);

    const { rows: result } = await buildTeamBiasAnalysis();
    // 3경기 → SS=3, NC=3 모두 totalN < 5 → 빈 배열
    expect(result).toEqual([]);
  });

  it("fetchStandings 실패 → actualWinPct null + biasGap null 허용", async () => {
    supabaseMock = makeMock({
      data: Array.from({ length: 5 }, () => ({
        predicted_winner: 1,
        is_correct: true,
        game: { home_team: { id: 1, code: "WO" }, away_team: { code: "SK" } },
      })),
    });
    fetchStandingsMock.mockRejectedValue(new Error("network error"));

    const { rows: result } = await buildTeamBiasAnalysis();
    expect(result.length).toBeGreaterThan(0);
    // standings 실패 → actualWinPct=null, biasGap=null
    result.forEach((r) => {
      expect(r.actualWinPct).toBeNull();
      expect(r.biasGap).toBeNull();
    });
  });

  it("predictions select error → throw 대신 빈 배열 degrade + degraded: true 노출", async () => {
    supabaseMock = makeMock({ error: { message: "db error" } });
    fetchStandingsMock.mockResolvedValue([]);
    const { rows: result, degraded } = await buildTeamBiasAnalysis();
    expect(result).toEqual([]);
    expect(degraded).toBe(true);
  });
});
