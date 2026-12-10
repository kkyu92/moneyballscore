import { createClient } from '@/lib/supabase/server';
import { selectAllPages } from '@/lib/supabase/fetchAllPages';
import { assertSelectOk, MLB_PRODUCTION_COHORT_RULES } from '@moneyball/shared';
import { captureFallback } from '@/lib/observability/captureFallback';
import { computeMlbCommunityVsAI, type CommunityVsAIResult } from '@/lib/picks/buildCommunityAccuracy';

interface PollRow {
  external_game_id: string;
  pick: string;
}

interface ScheduleFinalRow {
  external_game_id: string;
  home_score: number | null;
  away_score: number | null;
}

interface PredMiniRow {
  external_game_id: string | null;
  home_win_prob: number | null;
}

const EMPTY: CommunityVsAIResult = {
  communityGames: 0,
  communityCorrect: 0,
  communityAccuracy: null,
  aiGamesWithPoll: 0,
  aiCorrectWithPoll: 0,
  aiAccuracyWithPoll: null,
};

// /mlb/accuracy · /en/mlb/accuracy 의 "커뮤니티 vs AI 대결" 섹션 데이터 소스 (explore-idea
// heavy, cycle 2544 — KBO /accuracy 에는 있었지만 MLB 쪽 parity 부재였던 gap).
// CommunityVsAIResult 자체는 KBO computeCommunityVsAI(순수 동기 함수)와 공유 타입이라
// degraded 필드를 얹지 않고, 본 async wrapper 전용으로 별도 반환 shape 사용(cycle 3247).
export async function buildMlbCommunityVsAI(): Promise<{ stats: CommunityVsAIResult; degraded: boolean }> {
  const supabase = await createClient();
  let degraded = false;

  const pollResult = await supabase.from('mlb_pick_poll_events').select('external_game_id, pick');
  let pollData: PollRow[] | null;
  try {
    ({ data: pollData } = assertSelectOk(pollResult, 'buildMlbCommunityVsAI mlb_pick_poll_events'));
  } catch (err) {
    degraded = true;
    pollData = captureFallback(err, [], { route: '/mlb/accuracy', source: 'buildMlbCommunityVsAI mlb_pick_poll_events' });
  }
  const pollRows = (pollData ?? []) as PollRow[];
  if (pollRows.length === 0) return { stats: EMPTY, degraded };

  const scheduleResult = await selectAllPages((from, to) =>
      supabase
    .from('mlb_schedule')
    .select('external_game_id, home_score, away_score')
    .eq('status', 'final')
    .not('home_score', 'is', null)
    .not('away_score', 'is', null)
        .order('external_game_id', { ascending: true })
        .range(from, to),
    );
  let scheduleData: ScheduleFinalRow[] | null;
  try {
    ({ data: scheduleData } = assertSelectOk(scheduleResult, 'buildMlbCommunityVsAI mlb_schedule'));
  } catch (err) {
    degraded = true;
    scheduleData = captureFallback(err, [], { route: '/mlb/accuracy', source: 'buildMlbCommunityVsAI mlb_schedule' });
  }
  const scheduleRows = (scheduleData ?? []) as ScheduleFinalRow[];
  if (scheduleRows.length === 0) return { stats: EMPTY, degraded };

  const predResult = await selectAllPages((from, to) =>
      supabase
    .from('predictions')
    .select('external_game_id, home_win_prob')
    .eq('prediction_type', 'pre_game')
    .eq('league', 'mlb')
    .in('scoring_rule', MLB_PRODUCTION_COHORT_RULES)
        .order('id', { ascending: true })
        .range(from, to),
    );
  let predData: PredMiniRow[] | null;
  try {
    ({ data: predData } = assertSelectOk(predResult, 'buildMlbCommunityVsAI predictions'));
  } catch (err) {
    degraded = true;
    predData = captureFallback(err, [], { route: '/mlb/accuracy', source: 'buildMlbCommunityVsAI predictions' });
  }
  const predRows = (predData ?? []) as PredMiniRow[];

  return { stats: computeMlbCommunityVsAI(pollRows, scheduleRows, predRows), degraded };
}
