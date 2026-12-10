import { createClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/fetchAllPages';
import { MLB_PRODUCTION_COHORT_RULES } from '@moneyball/shared';
import { captureFallback } from '@/lib/observability/captureFallback';
import {
  type PredRow,
  type Bucket,
  type ConfidenceTier,
  type WinnerProbBucket,
  type RollingAccuracyPoint,
  type BrierTrendPoint,
  type ScoringRuleDayCell,
  type ScoringRuleWeekCell,
  bucketize,
  brierScore,
  calibrationGap,
  buildConfidenceTiers,
  buildWinnerProbBuckets,
  buildRollingAccuracy,
  buildBrierTrend,
  buildScoringRuleDayHeatmap,
  buildScoringRuleWeekHeatmap,
} from '@/lib/accuracy/buildAccuracyData';
import { deriveMlbOutcome } from './deriveMlbOutcome';

interface MlbAccuracySummary {
  verifiedN: number;
  correctN: number;
  accuracyRate: number | null;
  brier: number | null;
  gap: number | null;
  buckets: Bucket[];
  confidenceTiers: ConfidenceTier[];
  winnerProbBuckets: WinnerProbBucket[];
  rollingAccuracy: RollingAccuracyPoint[];
  brierTrend: BrierTrendPoint[];
  scoringRuleDayHeatmap: ScoringRuleDayCell[];
  cohortWeekHeatmap: ScoringRuleWeekCell[];
  degraded: boolean;
}

interface ScheduleFinalRow {
  external_game_id: string;
  game_date: string;
  home_score: number | null;
  away_score: number | null;
}

interface PredMiniRow {
  external_game_id: string | null;
  home_win_prob: number | null;
}

export const EMPTY_MLB_ACCURACY_SUMMARY: MlbAccuracySummary = {
  verifiedN: 0,
  correctN: 0,
  accuracyRate: null,
  brier: null,
  gap: null,
  buckets: [],
  confidenceTiers: [],
  winnerProbBuckets: [],
  rollingAccuracy: [],
  brierTrend: [],
  scoringRuleDayHeatmap: [],
  cohortWeekHeatmap: [],
  degraded: false,
};

// KBO `predictions.is_correct`/`confidence` 는 DB row 에 이미 채워져 buildAccuracyData
// 함수들이 그대로 읽지만, MLB 는 전량 NULL(deriveMlbOutcome.ts 주석 참조) — 여기서
// home_win_prob + 실제 스코어로 derive 후 동일 PredRow shape 로 매핑해 KBO 와 같은
// bucketize/brierScore/buildConfidenceTiers 를 그대로 재사용(로직 중복 회피).
export async function buildMlbAccuracySummary(locale: 'ko' | 'en' = 'ko'): Promise<MlbAccuracySummary> {
  const supabase = await createClient();
  let degraded = false;

  // cycle 4331: 단일 select 는 PostgREST 1000행 상한에서 잘림 (final 1312행 → 992경기 표시).
  let scheduleData: ScheduleFinalRow[] | null;
  try {
    scheduleData = await fetchAllPages<ScheduleFinalRow>(
      (from, to) =>
        supabase
          .from('mlb_schedule')
          .select('external_game_id, game_date, home_score, away_score')
          .eq('status', 'final')
          .order('external_game_id', { ascending: true })
          .range(from, to),
      'buildMlbAccuracySummary mlb_schedule',
    );
  } catch (err) {
    degraded = true;
    scheduleData = captureFallback(err, [], { route: '/mlb/accuracy', source: 'buildMlbAccuracySummary mlb_schedule' });
  }
  const scheduleRows = (scheduleData ?? []) as ScheduleFinalRow[];
  if (scheduleRows.length === 0) return { ...EMPTY_MLB_ACCURACY_SUMMARY, degraded };

  // .in(external_game_id 1300개) 대신 코호트 전체를 페이지 단위로 — URL 길이·1000행 상한 회피.
  let predData: PredMiniRow[] | null;
  try {
    predData = await fetchAllPages<PredMiniRow>(
      (from, to) =>
        supabase
          .from('predictions')
          .select('external_game_id, home_win_prob')
          .eq('prediction_type', 'pre_game')
          .eq('league', 'mlb')
          .in('scoring_rule', MLB_PRODUCTION_COHORT_RULES)
          .order('id', { ascending: true })
          .range(from, to),
      'buildMlbAccuracySummary predictions',
    );
  } catch (err) {
    degraded = true;
    predData = captureFallback(err, [], { route: '/mlb/accuracy', source: 'buildMlbAccuracySummary predictions' });
  }
  const predByExternalId = new Map<string, PredMiniRow>();
  for (const p of (predData ?? []) as PredMiniRow[]) {
    if (p.external_game_id) predByExternalId.set(p.external_game_id, p);
  }

  const rows: PredRow[] = [];
  for (const s of scheduleRows) {
    const pred = predByExternalId.get(s.external_game_id);
    if (!pred) continue;

    const { isCorrect, confidence } = deriveMlbOutcome({
      homeWinProb: pred.home_win_prob,
      hasFinalScore: s.home_score != null && s.away_score != null,
      homeScore: s.home_score,
      awayScore: s.away_score,
    });
    if (isCorrect == null || confidence == null) continue;

    rows.push({
      confidence,
      is_correct: isCorrect,
      verified_at: s.game_date,
      homeWinProb: pred.home_win_prob,
    });
  }

  if (rows.length === 0) return { ...EMPTY_MLB_ACCURACY_SUMMARY, degraded };

  const correctN = rows.filter((r) => r.is_correct).length;

  return {
    verifiedN: rows.length,
    correctN,
    accuracyRate: correctN / rows.length,
    brier: brierScore(rows),
    gap: calibrationGap(rows),
    buckets: bucketize(rows),
    confidenceTiers: buildConfidenceTiers(rows, locale),
    winnerProbBuckets: buildWinnerProbBuckets(rows),
    rollingAccuracy: buildRollingAccuracy(rows),
    brierTrend: buildBrierTrend(rows),
    scoringRuleDayHeatmap: buildScoringRuleDayHeatmap(rows),
    cohortWeekHeatmap: buildScoringRuleWeekHeatmap(rows),
    degraded,
  };
}
