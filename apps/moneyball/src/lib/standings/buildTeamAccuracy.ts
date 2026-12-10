import { createClient } from "@/lib/supabase/server";
import { selectAllPages } from "@/lib/supabase/fetchAllPages";
import { assertSelectOk, SMALL_SAMPLE_N, type ScoringRule, type TeamCode } from "@moneyball/shared";
import { CURRENT_MODEL_FILTER } from "@/config/model";
import { fetchStandings, type StandingRow } from "@moneyball/kbo-data";
import { captureFallback } from "@/lib/observability/captureFallback";

/**
 * 호출자가 cohort 를 명시 안 하면 CURRENT_MODEL_FILTER(scoring_rule=v1.8만) 유지.
 * /accuracy 는 이 기본값에 의존(baseline 정합 — rows 와 동일 cohort, config/model.ts
 * 문서 참조). /standings·/(home) 은 buildEloTrend/다른 쿼리와 동일 페이지에서
 * PRODUCTION_COHORT_RULES(v1.8+v1.8-credit-fail) 를 쓰고 있어 cohort mismatch
 * (#1338 family) 였음 — 호출부에서 명시적으로 PRODUCTION_COHORT_RULES 전달하도록 분리
 * (review-code heavy 감사, cycle 3176).
 */
const DEFAULT_COHORT: readonly ScoringRule[] = [CURRENT_MODEL_FILTER.scoring_rule];

export interface TeamAccuracyRow {
  teamCode: TeamCode;
  verifiedN: number;
  correctN: number;
  accuracyRate: number | null;
}

export interface TeamAccuracyResult {
  rows: TeamAccuracyRow[];
  degraded: boolean;
}

export interface MatchupDataResult {
  matchups: MatchupRow[];
  homeAway: TeamHomeAwayRow[];
  degraded: boolean;
}

export interface TeamBiasAnalysisResult {
  rows: TeamBiasRow[];
  degraded: boolean;
}

interface MatchupRow {
  teamCode: TeamCode;
  opponentCode: TeamCode;
  n: number;
  correct: number;
  accuracyRate: number | null;
}

interface TeamHomeAwayRow {
  teamCode: TeamCode;
  homeN: number;
  homeCorrect: number;
  homeAccuracy: number | null;
  awayN: number;
  awayCorrect: number;
  awayAccuracy: number | null;
}

interface PredRow {
  is_correct: boolean | null;
  game: {
    home_team: { code: string | null } | null;
    away_team: { code: string | null } | null;
  } | null;
}

interface BiasExtRow {
  predicted_winner: number | null;
  is_correct: boolean | null;
  game: {
    home_team: { id: number | null; code: string | null } | null;
    away_team: { code: string | null } | null;
  } | null;
}

interface TeamBiasRow {
  teamCode: TeamCode;
  totalN: number;
  predictedWinN: number;
  predictedWinRate: number | null;
  verifiedN: number;
  correctN: number;
  accuracyRate: number | null;
  actualWinPct: number | null;
  biasGap: number | null; // predictedWinRate - actualWinPct
}

export async function buildAllTeamAccuracy(
  options: { cohort?: readonly ScoringRule[] } = {},
): Promise<TeamAccuracyResult> {
  const cohort = options.cohort ?? DEFAULT_COHORT;
  const supabase = await createClient();
  let degraded = false;

  // cycle 4355: 리그 전체 집계 — 2027 시즌 중 1000행 상한 초과 대비 페이지 조회
  const result = await selectAllPages((from, to) => supabase
    .from("predictions")
    .select(
      `
      is_correct,
      game:games!predictions_game_id_fkey(
        home_team:teams!games_home_team_id_fkey(code),
        away_team:teams!games_away_team_id_fkey(code)
      )
    `,
    )
    .in("scoring_rule", cohort)
    .eq("prediction_type", "pre_game")
    .not("is_correct", "is", null)
    .order("id", { ascending: true })
    .range(from, to));

  let data: unknown[] | null = null;
  try {
    ({ data } = assertSelectOk(result, "buildAllTeamAccuracy"));
  } catch (err) {
    degraded = true;
    data = captureFallback(err, [], { route: "/standings", source: "buildAllTeamAccuracy" });
  }
  if (!data || data.length === 0) return { rows: [], degraded };

  const predRows = data as unknown as PredRow[];
  const acc = new Map<string, { verifiedN: number; correctN: number }>();

  for (const row of predRows) {
    const homeCode = row.game?.home_team?.code;
    const awayCode = row.game?.away_team?.code;
    for (const code of [homeCode, awayCode]) {
      if (!code) continue;
      if (!acc.has(code)) acc.set(code, { verifiedN: 0, correctN: 0 });
      const entry = acc.get(code)!;
      entry.verifiedN += 1;
      if (row.is_correct) entry.correctN += 1;
    }
  }

  const rows = Array.from(acc.entries())
    .map(([code, { verifiedN, correctN }]) => ({
      teamCode: code as TeamCode,
      verifiedN,
      correctN,
      accuracyRate: verifiedN > 0 ? correctN / verifiedN : null,
    }))
    .sort((a, b) => (b.accuracyRate ?? -1) - (a.accuracyRate ?? -1));
  return { rows, degraded };
}

export async function buildMatchupData(): Promise<MatchupDataResult> {
  const supabase = await createClient();
  let degraded = false;

  const result = await selectAllPages((from, to) => supabase
    .from("predictions")
    .select(
      `
      is_correct,
      game:games!predictions_game_id_fkey(
        home_team:teams!games_home_team_id_fkey(code),
        away_team:teams!games_away_team_id_fkey(code)
      )
    `,
    )
    .match(CURRENT_MODEL_FILTER)
    .eq("prediction_type", "pre_game")
    .not("is_correct", "is", null)
    .order("id", { ascending: true })
    .range(from, to));

  let data: unknown[] | null = null;
  try {
    ({ data } = assertSelectOk(result, "buildMatchupData"));
  } catch (err) {
    degraded = true;
    data = captureFallback(err, [], { route: "/standings", source: "buildMatchupData" });
  }
  if (!data || data.length === 0) return { matchups: [], homeAway: [], degraded };

  const rows = data as unknown as PredRow[];

  // matchup[teamCode][opponentCode] = {n, correct}
  const matchupMap = new Map<string, Map<string, { n: number; correct: number }>>();
  // homeAway[teamCode] = {homeN, homeCorrect, awayN, awayCorrect}
  const haMap = new Map<string, { homeN: number; homeCorrect: number; awayN: number; awayCorrect: number }>();

  for (const row of rows) {
    const homeCode = row.game?.home_team?.code;
    const awayCode = row.game?.away_team?.code;
    if (!homeCode || !awayCode) continue;
    const hit = row.is_correct === true;

    // home/away split
    for (const [code, isHome] of [[homeCode, true], [awayCode, false]] as [string, boolean][]) {
      if (!haMap.has(code)) haMap.set(code, { homeN: 0, homeCorrect: 0, awayN: 0, awayCorrect: 0 });
      const ha = haMap.get(code)!;
      if (isHome) { ha.homeN++; if (hit) ha.homeCorrect++; }
      else { ha.awayN++; if (hit) ha.awayCorrect++; }
    }

    // matchup (bidirectional: home sees away as opponent, away sees home as opponent)
    for (const [team, opp] of [[homeCode, awayCode], [awayCode, homeCode]] as [string, string][]) {
      if (!matchupMap.has(team)) matchupMap.set(team, new Map());
      const oppMap = matchupMap.get(team)!;
      if (!oppMap.has(opp)) oppMap.set(opp, { n: 0, correct: 0 });
      const entry = oppMap.get(opp)!;
      entry.n++;
      if (hit) entry.correct++;
    }
  }

  const matchups: MatchupRow[] = [];
  for (const [team, oppMap] of matchupMap.entries()) {
    for (const [opp, { n, correct }] of oppMap.entries()) {
      matchups.push({
        teamCode: team as TeamCode,
        opponentCode: opp as TeamCode,
        n,
        correct,
        accuracyRate: n > 0 ? correct / n : null,
      });
    }
  }

  const homeAway: TeamHomeAwayRow[] = Array.from(haMap.entries()).map(
    ([code, { homeN, homeCorrect, awayN, awayCorrect }]) => ({
      teamCode: code as TeamCode,
      homeN,
      homeCorrect,
      homeAccuracy: homeN > 0 ? homeCorrect / homeN : null,
      awayN,
      awayCorrect,
      awayAccuracy: awayN > 0 ? awayCorrect / awayN : null,
    }),
  );

  return { matchups, homeAway, degraded };
}

export async function buildTeamBiasAnalysis(): Promise<TeamBiasAnalysisResult> {
  const supabase = await createClient();
  let degraded = false;

  const [predResult, standings] = await Promise.all([
    selectAllPages((from, to) => supabase
      .from("predictions")
      .select(
        `
        predicted_winner,
        is_correct,
        game:games!predictions_game_id_fkey(
          home_team:teams!games_home_team_id_fkey(id, code),
          away_team:teams!games_away_team_id_fkey(code)
        )
      `,
      )
      .match(CURRENT_MODEL_FILTER)
      .eq("prediction_type", "pre_game")
      .not("is_correct", "is", null)
      .order("id", { ascending: true })
      .range(from, to)),
    fetchStandings().catch((err) =>
      captureFallback(err, [] as StandingRow[], { route: "buildTeamBiasAnalysis", source: "fetchStandings" }),
    ),
  ]);

  let data: unknown[] | null = null;
  try {
    ({ data } = assertSelectOk(predResult, "buildTeamBiasAnalysis"));
  } catch (err) {
    degraded = true;
    data = captureFallback(err, [], { route: "/standings", source: "buildTeamBiasAnalysis" });
  }
  if (!data || data.length === 0) return { rows: [], degraded };

  const biasRows = data as unknown as BiasExtRow[];
  const byTeam = new Map<string, { totalN: number; predictedWinN: number; verifiedN: number; correctN: number }>();

  for (const row of biasRows) {
    const homeId = row.game?.home_team?.id;
    const homeCode = row.game?.home_team?.code;
    const awayCode = row.game?.away_team?.code;
    if (!homeCode || !awayCode || homeId == null) continue;
    const predictedHomeWin = row.predicted_winner === homeId;
    const hit = row.is_correct === true;

    for (const [code, isHome] of [[homeCode, true], [awayCode, false]] as [string, boolean][]) {
      if (!byTeam.has(code)) byTeam.set(code, { totalN: 0, predictedWinN: 0, verifiedN: 0, correctN: 0 });
      const entry = byTeam.get(code)!;
      entry.totalN++;
      entry.verifiedN++;
      if (hit) entry.correctN++;
      if (isHome ? predictedHomeWin : !predictedHomeWin) entry.predictedWinN++;
    }
  }

  const standingsMap = new Map<string, number>();
  for (const s of standings) standingsMap.set(s.teamCode, s.winPct);

  const rows = Array.from(byTeam.entries())
    .map(([code, { totalN, predictedWinN, verifiedN, correctN }]) => {
      const predictedWinRate = totalN > 0 ? predictedWinN / totalN : null;
      const actualWinPct = standingsMap.get(code) ?? null;
      const biasGap =
        predictedWinRate != null && actualWinPct != null
          ? predictedWinRate - actualWinPct
          : null;
      return {
        teamCode: code as TeamCode,
        totalN,
        predictedWinN,
        predictedWinRate,
        verifiedN,
        correctN,
        accuracyRate: verifiedN > 0 ? correctN / verifiedN : null,
        actualWinPct,
        biasGap,
      };
    })
    .filter((r) => r.totalN >= SMALL_SAMPLE_N)
    .sort((a, b) => Math.abs(b.biasGap ?? 0) - Math.abs(a.biasGap ?? 0));
  return { rows, degraded };
}
