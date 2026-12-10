import type { Metadata } from "next";
import { selectAllPages } from '@/lib/supabase/fetchAllPages';
import { PredictionCardLive } from "@/components/predictions/PredictionCardLive";
import { PlaceholderCardLive } from "@/components/predictions/PlaceholderCardLive";
import { MiniGameCard } from "@/components/shared/MiniGameCard";
import { fetchStadiumWeather } from "@/lib/weather";
import { KBO_DEFAULT_GAME_TIME, KBO_FACTOR_COUNT, KBO_PREDICT_DAILY_TIME_KST, KBO_STADIUM_COORDS, KBO_STADIUM_SHORT, SITE_URL, MIN_POLL_TOTAL, COMMUNITY_DIVERGE_MIN } from "@moneyball/shared";
import { AccuracySummary } from "@/components/dashboard/AccuracySummary";
import { WeeklyTrendMini, type WeeklyTrendPoint } from "@/components/dashboard/WeeklyTrendMini";
import { BigMatchDebateCard } from "@/components/analysis/BigMatchDebateCard";
import { TopStatPickCard } from "@/components/predictions/TopStatPickCard";
import { LiveScoreboard } from "@/components/live/LiveScoreboard";
import {
  assertSelectOk,
  classifyWinnerProb,
  DAY_MS,
  DEFAULT_WEIGHTS,
  ELO_DIVIDER,
  ELO_NEUTRAL,
  getAccuracyColor,
  HOME_ADVANTAGE,
  HOME_ELO_BONUS,
  HOME_NEXT_GAMES_LIMIT,
  HOME_TODAY_PRED_LIMIT,
  HOME_WEEK_SCHEDULE_LIMIT,
  pickTierEmoji,
  PRODUCTION_COHORT_RULES,
  shortTeamName,
  SMALL_SAMPLE_N,
  toKSTDateString,
  toKSTDisplayString,
  winnerProbOf,
  WINNER_TIER_LABEL,
  TOP_STAT_PICK_EDGE_MIN,
  WEEKDAY_LABELS_KO,
  type TeamCode,
  type WeightKey,
} from "@moneyball/shared";
import { isBigMatchEnabled } from "@/lib/feature-flags";
import { createClient } from "@/lib/supabase/server";
import { buildTierRates, emptyTierRates } from "@/lib/predictions/tierStats";
import {
  presentJudgeReasoning,
  presentJudgeReasoningWithFallback,
} from "@/lib/predictions/judgeReasoning";
import type { TierRates } from "@/components/dashboard/AccuracySummary";
import { FavoriteTeamFilter } from "@/components/shared/FavoriteTeamFilter";
import { UserVsAIScorecard } from "@/components/picks/UserVsAIScorecard";
import { DivergenceChip, type DivergenceGame } from "@/components/picks/DivergenceChip";
import { YesterdayResultsSection, type YesterdayGame } from "@/components/predictions/YesterdayResultsSection";
import { buildStandings } from "@/lib/standings/buildStandings";
import { buildAllTeamAccuracy } from "@/lib/standings/buildTeamAccuracy";
import { getRecentWeeks, getCurrentWeek } from "@/lib/reviews/computeWeekRange";
import { captureFallback } from "@/lib/observability/captureFallback";
import Link from "next/link";

export const metadata: Metadata = {
  title: "KBO AI 승부예측 | MoneyBall Score",
  description: `오늘 KBO 경기 AI 승부예측. 세이버메트릭스 ${KBO_FACTOR_COUNT}팩터(FIP·wOBA·Elo·WAR) 기반 정량 모델 + AI 에이전트 토론 분석. 매일 ${KBO_PREDICT_DAILY_TIME_KST} 갱신.`,
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: "KBO AI 승부예측 | MoneyBall Score",
    description: `세이버메트릭스 ${KBO_FACTOR_COUNT}팩터 기반 KBO 경기 AI 승부예측. FIP·wOBA·Elo·WAR 정량 모델 + 에이전트 토론.`,
    url: SITE_URL,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "KBO AI 승부예측 | MoneyBall Score",
    description: `세이버메트릭스 ${KBO_FACTOR_COUNT}팩터 기반 KBO 경기 AI 승부예측.`,
  },
};

interface HomePrediction {
  confidence: number;
  reasoning: { debate?: HomeDebate; homeWinProb?: number } | null;
  home_win_prob: number | null;
  home_sp_fip: number | null;
  away_sp_fip: number | null;
  home_lineup_woba: number | null;
  away_lineup_woba: number | null;
  is_correct: boolean | null;
  factors: Record<string, number> | null;
  winner: { code: string | null } | null;
}

interface HomeDebate {
  verdict?: {
    homeWinProb?: number;
    predictedWinner?: string;
    reasoning?: string;
  };
  homeArgument?: { confidence?: number; keyFactor?: string };
  awayArgument?: { confidence?: number; keyFactor?: string };
}

interface HomeGame {
  id: number;
  game_date: string;
  game_time: string | null;
  stadium: string | null;
  status: string | null;
  home_score: number | null;
  away_score: number | null;
  home_team: { code: string | null } | null;
  away_team: { code: string | null } | null;
  home_sp: { name_ko: string | null } | null;
  away_sp: { name_ko: string | null } | null;
  predictions: HomePrediction[];
}

export const revalidate = 1800; // HOME_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 분석 방법론 카드의 6 그룹 정의 — DEFAULT_WEIGHTS + HOME_ADVANTAGE 단일 source.
// 라벨 텍스트는 그대로 두고 weight 숫자만 compute (가중치 변경 시 자동 동기).
const METHODOLOGY_GROUPS: Array<{
  label: string;
  keys: WeightKey[];
  icon: string;
  extra?: number;
}> = [
  { label: "선발 FIP + xFIP", keys: ["sp_fip", "sp_xfip"], icon: "🎯" },
  { label: "타선 wOBA", keys: ["lineup_woba"], icon: "💪" },
  { label: "불펜 + 수비", keys: ["bullpen_fip", "sfr"], icon: "🛡" },
  { label: "최근 폼 + 상대전적", keys: ["recent_form", "head_to_head"], icon: "📈" },
  { label: "Elo + WAR", keys: ["elo", "war"], icon: "⚡" },
  { label: "구장 + 홈어드밴티지", keys: ["park_factor"], icon: "🏟", extra: HOME_ADVANTAGE },
];

function formatMethodologyWeight(group: (typeof METHODOLOGY_GROUPS)[number]): string {
  const sum = group.keys.reduce((s, k) => s + DEFAULT_WEIGHTS[k], 0) + (group.extra ?? 0);
  const pct = sum * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

async function getTodayPredictions(): Promise<HomeGame[]> {
  const supabase = await createClient();
  const today = toKSTDateString();

  const gamesResult = await supabase
    .from('games')
    .select(`
      id, game_date, game_time, stadium, status,
      home_score, away_score,
      home_team:teams!games_home_team_id_fkey(code),
      away_team:teams!games_away_team_id_fkey(code),
      home_sp:players!games_home_sp_id_fkey(name_ko),
      away_sp:players!games_away_sp_id_fkey(name_ko),
      predictions(
        confidence, reasoning,
        home_win_prob,
        home_sp_fip, away_sp_fip, home_lineup_woba, away_lineup_woba,
        is_correct, factors,
        winner:teams!predictions_predicted_winner_fkey(code)
      )
    `)
    .eq('game_date', today)
    .eq('predictions.prediction_type', 'pre_game')
    .in('predictions.scoring_rule', PRODUCTION_COHORT_RULES)
    .order('game_time');
  const { data: games } = assertSelectOk(gamesResult, 'home.getTodayPredictions');

  return (games ?? []) as unknown as HomeGame[];
}

interface NextGameRow {
  id: number;
  game_time: string | null;
  stadium: string | null;
  home_team: { code: string | null } | null;
  away_team: { code: string | null } | null;
}

interface NextSchedule {
  date: string;
  games: Array<{
    id: number;
    gameTime: string;   // "HH:MM"
    stadium: string | null;
    homeTeam: TeamCode;
    awayTeam: TeamCode;
  }>;
}

interface WeekGameDay {
  date: string;
  isToday: boolean;
  games: Array<{
    id: number;
    gameTime: string;
    homeTeam: TeamCode;
    awayTeam: TeamCode;
    homeWinPct?: number;
    isPredicted: boolean; // true = full model, false = Elo estimate
  }>;
}

async function getWeekAheadSchedule(): Promise<WeekGameDay[]> {
  const supabase = await createClient();
  const today = toKSTDateString();

  const until = new Date(`${today}T12:00:00Z`);
  until.setUTCDate(until.getUTCDate() + 7);
  const untilStr = until.toISOString().slice(0, 10);

  const [scheduleResult, eloResult, todayPredResult] = await Promise.all([
    supabase
      .from('games')
      .select(`
        id, game_date, game_time,
        home_team:teams!games_home_team_id_fkey(code),
        away_team:teams!games_away_team_id_fkey(code)
      `)
      .gte('game_date', today)
      .lte('game_date', untilStr)
      .eq('status', 'scheduled')
      .order('game_date', { ascending: true })
      .order('game_time', { ascending: true })
      .limit(HOME_WEEK_SCHEDULE_LIMIT),
    supabase
      .from('predictions')
      .select(`
        home_elo, away_elo,
        game:games!predictions_game_id_fkey(
          home_team:teams!games_home_team_id_fkey(code),
          away_team:teams!games_away_team_id_fkey(code)
        )
      `)
      .eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES)
      .not('home_elo', 'is', null)
      .order('id', { ascending: false })
      .limit(HOME_WEEK_SCHEDULE_LIMIT),
    // Today's full model predictions: use home_win_prob where available
    supabase
      .from('predictions')
      .select('game_id, home_win_prob')
      .eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES)
      .not('home_win_prob', 'is', null)
      .gte('created_at', `${today}T00:00:00+09:00`)
      .lte('created_at', `${today}T23:59:59+09:00`)
      .limit(HOME_TODAY_PRED_LIMIT),
  ]);

  const { data } = assertSelectOk(scheduleResult, 'home.getWeekAheadSchedule');
  if (!data || data.length === 0) return [];

  // game_id → home_win_prob for today's pre_game predictions
  const todayPredMap = new Map<number, number>();
  if (todayPredResult.data) {
    type TodayPredRow = { game_id: number; home_win_prob: number | null };
    for (const row of todayPredResult.data as unknown as TodayPredRow[]) {
      if (row.game_id != null && row.home_win_prob != null) {
        todayPredMap.set(row.game_id, row.home_win_prob);
      }
    }
  }

  // Build team → latest Elo map from recent predictions
  const eloMap = new Map<string, number>();
  if (eloResult.data) {
    type EloRow = { home_elo: number | null; away_elo: number | null; game: { home_team: { code: string } | null; away_team: { code: string } | null } | null };
    for (const row of eloResult.data as unknown as EloRow[]) {
      const homeCode = row.game?.home_team?.code;
      const awayCode = row.game?.away_team?.code;
      if (homeCode && row.home_elo != null && !eloMap.has(homeCode)) eloMap.set(homeCode, row.home_elo);
      if (awayCode && row.away_elo != null && !eloMap.has(awayCode)) eloMap.set(awayCode, row.away_elo);
      if (eloMap.size >= 10) break;
    }
  }

  type WeekRow = { id: number; game_date: string; game_time: string | null; home_team: { code: string } | null; away_team: { code: string } | null };
  const rows = data as unknown as WeekRow[];
  const byDate = new Map<string, WeekGameDay>();
  for (const r of rows) {
    if (!r.home_team?.code || !r.away_team?.code) continue;
    const date = r.game_date;
    const isToday = date === today;
    if (!byDate.has(date)) byDate.set(date, { date, isToday, games: [] });
    const homeCode = r.home_team.code as TeamCode;
    const awayCode = r.away_team.code as TeamCode;

    // Use full model home_win_prob for today (if predictions ran), else Elo estimate
    const modelWinPct = isToday ? todayPredMap.get(r.id) : undefined;
    let homeWinPct: number;
    let isPredicted: boolean;
    if (modelWinPct != null) {
      homeWinPct = modelWinPct;
      isPredicted = true;
    } else {
      const homeElo = eloMap.get(homeCode) ?? ELO_NEUTRAL;
      const awayElo = eloMap.get(awayCode) ?? ELO_NEUTRAL;
      homeWinPct = 1 / (1 + Math.pow(10, (awayElo - homeElo - HOME_ELO_BONUS) / ELO_DIVIDER));
      isPredicted = false;
    }

    byDate.get(date)!.games.push({
      id: r.id,
      gameTime: (r.game_time ?? '').slice(0, 5) || KBO_DEFAULT_GAME_TIME,
      homeTeam: homeCode,
      awayTeam: awayCode,
      homeWinPct,
      isPredicted,
    });
  }

  return Array.from(byDate.values()).slice(0, 6);
}

async function getYesterdayResults(): Promise<YesterdayGame[]> {
  const supabase = await createClient();
  const yesterdayDate = new Date(Date.now() - DAY_MS);
  const yesterday = toKSTDateString(yesterdayDate);

  const result = await supabase
    .from('games')
    .select(`
      id, game_date, home_score, away_score,
      home_team:teams!games_home_team_id_fkey(code),
      away_team:teams!games_away_team_id_fkey(code),
      predictions(is_correct)
    `)
    .eq('game_date', yesterday)
    .eq('status', 'final')
    .eq('predictions.prediction_type', 'pre_game')
    .in('predictions.scoring_rule', PRODUCTION_COHORT_RULES)
    .order('id');
  const { data } = assertSelectOk(result, 'home.getYesterdayResults');
  return (data ?? []) as unknown as YesterdayGame[];
}

async function getNextScheduledGames(): Promise<NextSchedule | null> {
  const supabase = await createClient();
  const today = toKSTDateString();

  const gamesResult = await supabase
    .from('games')
    .select(`
      id, game_date, game_time, stadium,
      home_team:teams!games_home_team_id_fkey(code),
      away_team:teams!games_away_team_id_fkey(code)
    `)
    .gt('game_date', today)
    .in('status', ['scheduled', 'live'])
    .order('game_date', { ascending: true })
    .order('game_time', { ascending: true })
    .limit(HOME_NEXT_GAMES_LIMIT);
  const { data } = assertSelectOk(gamesResult, 'home.getNextScheduledGames');

  if (!data || data.length === 0) return null;

  const firstDate = data[0].game_date as string;
  const sameDate = (data as unknown as Array<NextGameRow & { game_date: string }>)
    .filter((g) => g.game_date === firstDate);

  return {
    date: firstDate,
    games: sameDate
      .map((g) => ({
        id: g.id,
        gameTime: (g.game_time ?? '').slice(0, 5) || KBO_DEFAULT_GAME_TIME,
        stadium: g.stadium,
        homeTeam: g.home_team?.code as TeamCode,
        awayTeam: g.away_team?.code as TeamCode,
      }))
      .filter((g) => g.homeTeam && g.awayTeam),
  };
}

async function getTodayDivergenceGame(games: HomeGame[]): Promise<DivergenceGame | null> {
  const scheduledWithPred = games.filter(
    (g) =>
      g.status === 'scheduled' &&
      g.id != null &&
      g.predictions[0]?.reasoning?.homeWinProb != null,
  );
  if (scheduledWithPred.length === 0) return null;

  const ids = scheduledWithPred.map((g) => g.id);
  const supabase = await createClient();
  const pollResult = await supabase
    .from('pick_poll_events')
    .select('game_id, pick')
    .in('game_id', ids);
  const { data } = assertSelectOk(pollResult, 'home.getTodayDivergenceGame');

  if (!data || data.length === 0) return null;

  // Aggregate home/away counts per game
  const pollMap = new Map<number, { home: number; away: number }>();
  for (const row of data) {
    const gid = row.game_id as number;
    if (!pollMap.has(gid)) pollMap.set(gid, { home: 0, away: 0 });
    const entry = pollMap.get(gid)!;
    if (row.pick === 'home') entry.home++;
    else entry.away++;
  }

  let best: DivergenceGame | null = null;
  let maxDelta = 0;

  for (const g of scheduledWithPred) {
    const poll = pollMap.get(g.id);
    if (!poll) continue;
    const total = poll.home + poll.away;
    if (total < MIN_POLL_TOTAL) continue; // wave-500: MIN_POLL_TOTAL + COMMUNITY_DIVERGE_MIN swap

    const communityHomePct = Math.round((poll.home / total) * 100);
    const pred = g.predictions[0];
    const hwp = pred?.reasoning?.homeWinProb;
    if (hwp == null) continue;

    const aiHomePct = Math.round(hwp * 100);

    const delta = Math.abs(aiHomePct - communityHomePct);
    if (delta >= COMMUNITY_DIVERGE_MIN && delta > maxDelta) {
      maxDelta = delta;
      best = {
        gameId: g.id,
        homeTeam: g.home_team?.code as TeamCode,
        awayTeam: g.away_team?.code as TeamCode,
        aiHomePct,
        communityHomePct,
        communityTotal: total,
      };
    }
  }

  return best;
}

// gap > 7d → offseason/break; Monday + gap ≤ 2d → regular rest; otherwise unknown.
function classifyNoGameReason(
  today: string,
  next: NextSchedule | null,
): 'offseason' | 'monday_rest' | 'break' | 'unknown' {
  if (!next) return 'offseason';

  const todayAnchor = new Date(`${today}T12:00:00Z`);
  const nextAnchor = new Date(`${next.date}T12:00:00Z`);
  const daysGap = Math.round(
    (nextAnchor.getTime() - todayAnchor.getTime()) / DAY_MS,
  );
  const dayOfWeek = todayAnchor.getUTCDay(); // 0=일, 1=월

  if (daysGap > 7) return 'break';
  if (dayOfWeek === 1 && daysGap <= 2) return 'monday_rest';
  return 'unknown';
}

function extractJudgeReasoning(text: string | undefined | null): string | undefined {
  return presentJudgeReasoning(text, { maxLength: 100 });
}

function formatKoreanWeekday(dateStr: string): string {
  // 서버 timezone (Vercel UTC) 무관하게 날짜 문자열 그대로의 요일.
  // UTC 정오 앵커 + getUTCDay 로 하루 밀리지 않음.
  const d = new Date(`${dateStr}T12:00:00Z`);
  return WEEKDAY_LABELS_KO[d.getUTCDay()];
}

async function getSeasonAccuracy(): Promise<{
  total: number;
  correct: number;
  rate: number;
  tierRates: TierRates;
}> {
  const supabase = await createClient();

  // supabase silently returns null on DB error; assertSelectOk throws instead.
  // cycle 4356: 리그 전체 집계 — 2027 시즌 1000행 상한 초과 대비 페이지 조회
  const predResult = await selectAllPages((from, to) => supabase
    .from('predictions')
    .select('is_correct, reasoning')
    .eq('prediction_type', 'pre_game')
    .in('scoring_rule', PRODUCTION_COHORT_RULES)
    .not('is_correct', 'is', null)
    .order('id', { ascending: true })
    .range(from, to));
  const { data } = assertSelectOk(predResult, 'home.getSeasonAccuracy');

  if (!data || data.length === 0) {
    return { total: 0, correct: 0, rate: 0, tierRates: emptyTierRates() };
  }

  const total = data.length;
  const correct = data.filter((p) => p.is_correct).length;
  const tierRates = buildTierRates(
    data as Array<{
      is_correct: boolean | null;
      reasoning: { homeWinProb?: number | null } | null;
    }>,
  );

  return {
    total,
    correct,
    rate: total > 0 ? correct / total : 0,
    tierRates,
  };
}

async function getRecentWeeksAccuracy(): Promise<WeeklyTrendPoint[]> {
  const weeks = getRecentWeeks(4);
  const currentWeek = getCurrentWeek();
  const startDate = weeks[0].startDate;

  const supabase = await createClient();
  const result = await supabase
    .from('games')
    .select('game_date, predictions!inner(is_correct)')
    .gte('game_date', startDate)
    .eq('predictions.prediction_type', 'pre_game')
    .in('predictions.scoring_rule', PRODUCTION_COHORT_RULES)
    .not('predictions.is_correct', 'is', null);

  const { data } = assertSelectOk(result, 'home.getRecentWeeksAccuracy');

  const weekMap = new Map<string, { correct: number; verified: number }>();
  for (const w of weeks) weekMap.set(w.weekId, { correct: 0, verified: 0 });

  for (const game of (data ?? []) as Array<{ game_date: string; predictions: Array<{ is_correct: boolean | null }> }>) {
    for (const w of weeks) {
      if (game.game_date >= w.startDate && game.game_date <= w.endDate) {
        const stat = weekMap.get(w.weekId)!;
        for (const pred of game.predictions) {
          stat.verified++;
          if (pred.is_correct) stat.correct++;
        }
        break;
      }
    }
  }

  return weeks.map((w) => {
    const stat = weekMap.get(w.weekId) ?? { correct: 0, verified: 0 };
    return {
      label: `W${w.week}`,
      weekId: w.weekId,
      rate: stat.verified > 0 ? stat.correct / stat.verified : 0,
      verified: stat.verified,
      correct: stat.correct,
      isCurrent: w.weekId === currentWeek.weekId,
    };
  });
}

// Stat-only top pick: highest |homeWinProb - 0.5| among scheduled games with quant prob.
// Used as hero fallback when BigMatchDebateCard is unavailable (CREDIT_EXHAUSTED / feature flag off).
function selectTopStatPick(games: HomeGame[]): { game: HomeGame; homeWinProb: number } | null {
  let best: { game: HomeGame; homeWinProb: number } | null = null;
  let bestEdge = 0;

  for (const game of games) {
    if (game.status !== 'scheduled') continue;
    const pred = game.predictions?.[0];
    const hwp = pred?.reasoning?.homeWinProb;
    if (hwp == null) continue;
    const edge = Math.abs(hwp - 0.5);
    // Only surface when the model has a meaningful lean (≥ lean tier threshold).
    if (edge >= TOP_STAT_PICK_EDGE_MIN && edge > bestEdge) {
      bestEdge = edge;
      best = { game, homeWinProb: hwp };
    }
  }

  return best;
}

// Tier priority: confident (≥WINNER_PROB_CONFIDENT) > lean (≥WINNER_PROB_LEAN) > tossup; highest wp within tier wins.
function selectBigMatchFromGames(games: HomeGame[]): HomeGame | null {
  if (!isBigMatchEnabled()) return null;

  const scored = games
    .map((game) => {
      const pred = game.predictions?.[0];
      const hwp = pred?.reasoning?.debate?.verdict?.homeWinProb ?? pred?.reasoning?.homeWinProb;
      if (hwp == null) return null;
      return { game, wp: winnerProbOf(hwp), tier: classifyWinnerProb(hwp) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (scored.length === 0) return null;

  for (const tier of ['confident', 'lean', 'tossup'] as const) {
    const bucket = scored.filter((s) => s.tier === tier);
    if (bucket.length === 0) continue;
    bucket.sort((a, b) => b.wp - a.wp);
    return bucket[0].game;
  }

  return null;
}

export default async function HomePage() {
  const today = toKSTDisplayString();
  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  const [gamesR, accuracyR, weekScheduleR, yesterdayResultsR, standingsR, teamAccuracyRowsR, weeklyTrendR] = await Promise.allSettled([
    getTodayPredictions(),
    getSeasonAccuracy(),
    getWeekAheadSchedule(),
    getYesterdayResults(),
    buildStandings(),
    buildAllTeamAccuracy({ cohort: PRODUCTION_COHORT_RULES }),
    getRecentWeeksAccuracy(),
  ]);
  const games = gamesR.status === "fulfilled" ? gamesR.value : captureFallback(gamesR.reason, [] as HomeGame[], { route: "/", source: "getTodayPredictions" });
  const accuracy = accuracyR.status === "fulfilled" ? accuracyR.value : captureFallback(accuracyR.reason, { total: 0, correct: 0, rate: 0, tierRates: emptyTierRates() }, { route: "/", source: "getSeasonAccuracy" });
  const weekSchedule = weekScheduleR.status === "fulfilled" ? weekScheduleR.value : captureFallback(weekScheduleR.reason, [] as WeekGameDay[], { route: "/", source: "getWeekAheadSchedule" });
  const yesterdayResults = yesterdayResultsR.status === "fulfilled" ? yesterdayResultsR.value : captureFallback(yesterdayResultsR.reason, [] as YesterdayGame[], { route: "/", source: "getYesterdayResults" });
  const standings = standingsR.status === "fulfilled" ? standingsR.value : captureFallback(standingsR.reason, [], { route: "/", source: "buildStandings" });
  const teamAccuracyResult = teamAccuracyRowsR.status === "fulfilled" ? teamAccuracyRowsR.value : captureFallback(teamAccuracyRowsR.reason, { rows: [], degraded: true }, { route: "/", source: "buildAllTeamAccuracy" });
  const teamAccuracyRows = teamAccuracyResult.rows;
  const weeklyTrend = weeklyTrendR.status === "fulfilled" ? weeklyTrendR.value : captureFallback(weeklyTrendR.reason, [] as WeeklyTrendPoint[], { route: "/", source: "getRecentWeeksAccuracy" });
  const teamAccuracyMap = new Map(teamAccuracyRows.map((r) => [r.teamCode, r]));

  // 오늘 편성 없을 때만 다음 일정·날씨 조회 (추가 쿼리 비용 최소화).
  const nextScheduleR =
    games.length === 0
      ? await getNextScheduledGames().then(
          (value) => ({ status: "fulfilled" as const, value }),
          (reason) => ({ status: "rejected" as const, reason }),
        )
      : null;
  const nextSchedule =
    nextScheduleR === null
      ? null
      : nextScheduleR.status === "fulfilled"
        ? nextScheduleR.value
        : captureFallback(nextScheduleR.reason, null, { route: "/", source: "getNextScheduledGames" });
  const todayKST = toKSTDateString();
  const noGameReason = classifyNoGameReason(todayKST, nextSchedule);

  // 다음 경기 각 구장 날씨 병렬 조회. 실패해도 null fallback.
  const nextWeather: Array<Awaited<ReturnType<typeof fetchStadiumWeather>>> =
    nextSchedule
      ? await Promise.all(
          nextSchedule.games.map((g) => {
            const coords = KBO_STADIUM_COORDS[g.homeTeam];
            if (!coords) return Promise.resolve(null);
            const [hStr] = g.gameTime.split(':');
            const hour = Number(hStr);
            return fetchStadiumWeather(coords.lat, coords.lng, nextSchedule.date, hour);
          }),
        )
      : [];

  // 오늘 경기 날씨 — predictions/placeholders 카드에 구장+날씨 노출용.
  // 게임 시작 시간 기준 hour 매칭. 실패 경기는 null fallback.
  const todayWeather: Map<number, Awaited<ReturnType<typeof fetchStadiumWeather>>> =
    new Map();
  if (games.length > 0) {
    const results = await Promise.all(
      games.map(async (g) => {
        const homeCode = g.home_team?.code as TeamCode | undefined;
        if (!homeCode) return [g.id, null] as const;
        const coords = KBO_STADIUM_COORDS[homeCode];
        if (!coords) return [g.id, null] as const;
        const hour = Number((g.game_time ?? KBO_DEFAULT_GAME_TIME).slice(0, 2));
        const w = await fetchStadiumWeather(
          coords.lat, coords.lng, todayKST, hour,
        );
        return [g.id, w] as const;
      }),
    );
    for (const [id, w] of results) todayWeather.set(id, w);
  }

  const bigMatch = selectBigMatchFromGames(games);
  const bigMatchPred = bigMatch?.predictions?.[0];
  const bigMatchDebate = bigMatchPred?.reasoning?.debate;
  const hasBigMatchHero = bigMatch && bigMatchDebate?.verdict;
  const bigMatchId = bigMatch?.id;

  const topStatPick = hasBigMatchHero ? null : selectTopStatPick(games);

  // wave-495: 오늘 예측 신뢰도 티어 분포 — 기존 경기 수 카드에 추가 (대체 아님)
  const todayTierDist = games.reduce(
    (acc, g) => {
      const pred = g.predictions?.[0];
      const hwp = pred?.reasoning?.homeWinProb ?? pred?.home_win_prob ?? null;
      if (hwp == null) return acc;
      const tier = classifyWinnerProb(hwp);
      acc[tier]++;
      acc.total++;
      return acc;
    },
    { confident: 0, lean: 0, tossup: 0, total: 0 } as { confident: number; lean: number; tossup: number; total: number },
  );

  const divergenceGameR = await getTodayDivergenceGame(games).then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason) => ({ status: "rejected" as const, reason }),
  );
  const divergenceGame = divergenceGameR.status === "fulfilled" ? divergenceGameR.value : captureFallback(divergenceGameR.reason, null, { route: "/", source: "getTodayDivergenceGame" });

  const dbDegraded = teamAccuracyResult.degraded || [gamesR, accuracyR, weekScheduleR, yesterdayResultsR, standingsR, teamAccuracyRowsR, weeklyTrendR, nextScheduleR, divergenceGameR].some(
    (r) => r !== null && r.status === "rejected",
  );

  return (
    <div className="space-y-8">
      <h1 className="sr-only">KBO AI 승부예측 — MoneyBall Score</h1>
      {dbDegraded && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          일시적인 서비스 장애로 일부 정보가 표시되지 않을 수 있습니다. 잠시 후 다시 시도해주세요.
        </div>
      )}
      {/* 실시간 스코어 */}
      <LiveScoreboard />

      {/* 빅매치 · AI 분석 허브 — wave-530: 홈 → /analysis 진입 경로 */}
      <section aria-labelledby="bigmatch-hero-title" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 id="bigmatch-hero-title" className="text-xl font-bold">오늘 빅매치</h2>
          <Link href="/analysis" className="text-sm text-brand-600 hover:text-brand-800 hover:underline">
            AI 분석 전체 →
          </Link>
        </div>
        {hasBigMatchHero ? (() => {
          const presented = presentJudgeReasoningWithFallback(
            bigMatchDebate.verdict?.reasoning,
          );
          return (
            <BigMatchDebateCard
              gameId={bigMatch.id}
              homeTeam={bigMatch.home_team?.code as TeamCode}
              awayTeam={bigMatch.away_team?.code as TeamCode}
              homeWinProb={bigMatchDebate.verdict?.homeWinProb ?? 0.5}
              predictedWinner={bigMatchDebate.verdict?.predictedWinner as TeamCode}
              reasoning={presented?.text ?? ''}
              homeConfidence={bigMatchDebate.homeArgument?.confidence}
              awayConfidence={bigMatchDebate.awayArgument?.confidence}
              homeKeyFactor={bigMatchDebate.homeArgument?.keyFactor}
              awayKeyFactor={bigMatchDebate.awayArgument?.keyFactor}
              isQuantOnlyFallback={presented?.isFallback ?? false}
            />
          );
        })() : topStatPick ? (
          <TopStatPickCard
            gameId={topStatPick.game.id}
            homeTeam={topStatPick.game.home_team?.code as TeamCode}
            awayTeam={topStatPick.game.away_team?.code as TeamCode}
            homeWinProb={topStatPick.homeWinProb}
            date={today}
          />
        ) : (
          <div className="bg-gradient-to-r from-brand-800 to-brand-700 rounded-2xl p-6 md:p-8 text-white">
            <p className="text-brand-300 text-sm mb-1">{today}</p>
            <p className="text-3xl md:text-4xl font-bold mb-2">오늘의 승부예측</p>
            <p className="text-brand-200">
              KBO {games.length}경기 세이버메트릭스 기반 분석
            </p>
          </div>
        )}
      </section>

      {/* 적중률 요약 */}
      <section className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-xl font-bold">적중률 현황</h2>
          <Link
            href="/accuracy"
            className="text-sm text-brand-600 hover:text-brand-800 hover:underline"
          >
            전체 보기 →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <AccuracySummary
          total={accuracy.total}
          correct={accuracy.correct}
          rate={accuracy.rate}
          tierRates={accuracy.tierRates}
        />
        <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6">
          <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-4">
            오늘 예측
          </h3>
          <div className="flex items-end gap-2 mb-4">
            <span className="text-4xl font-bold">{games.length}</span>
            <span className="text-sm text-gray-500 dark:text-gray-400 mb-1">경기</span>
          </div>
          {todayTierDist.total > 0 ? (
            <ul className="space-y-1.5 text-xs" aria-label="오늘 예측 신뢰도 분포">
              {(['confident', 'lean', 'tossup'] as const).filter((tier) => todayTierDist[tier] > 0).map((tier) => {
                const stat = accuracy.tierRates[tier];
                const histPct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : null;
                return (
                  <li key={tier} className="flex items-center justify-between text-gray-600 dark:text-gray-300">
                    <span className="flex items-center gap-1.5">
                      <span>{pickTierEmoji(tier)}</span>
                      <span>{WINNER_TIER_LABEL[tier]}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-gray-700 dark:text-gray-200">{todayTierDist[tier]}경기</span>
                      {histPct != null && (
                        <span className={`text-2xs ${getAccuracyColor(histPct)}`} title={`${WINNER_TIER_LABEL[tier]} 과거 적중률 ${histPct}% (${stat.correct}/${stat.total})`}>
                          {histPct}%
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {/* cycle 4348: 0경기(휴식일·비시즌)에도 '예측 대기 중' 으로 표시되던 문구 */}
              {games.length === 0 ? "오늘은 경기가 없습니다" : "예측 대기 중"}
            </p>
          )}
        </div>
        <WeeklyTrendMini weeks={weeklyTrend} />
        </div>
      </section>

      {/* 예측 카드 목록 */}
      <section className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-xl font-bold">경기별 예측</h2>
          <Link
            href="/predictions"
            className="text-sm text-brand-600 hover:text-brand-800 hover:underline"
          >
            전체 보기 →
          </Link>
        </div>

        {games.length > 0 && (
          <FavoriteTeamFilter
            games={games.map((g) => ({
              gameId: g.id,
              homeCode: (g.home_team?.code as TeamCode) ?? null,
              awayCode: (g.away_team?.code as TeamCode) ?? null,
            }))}
          />
        )}

        {games.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {games.map((game) => {
              const pred = game.predictions?.[0];
              const homeCode = game.home_team?.code as TeamCode;
              const awayCode = game.away_team?.code as TeamCode;
              if (!pred) {
                return (
                  <div key={game.id} data-game-id={game.id}>
                    <PlaceholderCardLive
                      homeTeam={homeCode}
                      awayTeam={awayCode}
                      gameTime={game.game_time?.slice(0, 5)}
                      status={game.status}
                      homeSPName={game.home_sp?.name_ko ?? undefined}
                      awaySPName={game.away_sp?.name_ko ?? undefined}
                    />
                  </div>
                );
              }
              const homeWinProbRaw = pred.reasoning?.homeWinProb ?? pred.home_win_prob ?? null;
              const winProb =
                homeWinProbRaw != null
                  ? pred.winner?.code === homeCode
                    ? homeWinProbRaw
                    : 1 - homeWinProbRaw
                  : undefined;
              return (
                <div key={game.id} data-game-id={game.id}>
                  <PredictionCardLive
                    homeTeam={homeCode}
                    awayTeam={awayCode}
                    confidence={pred.confidence}
                    predictedWinner={pred.winner?.code as TeamCode}
                    homeSPName={game.home_sp?.name_ko ?? undefined}
                    awaySPName={game.away_sp?.name_ko ?? undefined}
                    homeSPFip={pred.home_sp_fip ?? undefined}
                    awaySPFip={pred.away_sp_fip ?? undefined}
                    homeWoba={pred.home_lineup_woba ?? undefined}
                    awayWoba={pred.away_lineup_woba ?? undefined}
                    gameTime={game.game_time?.slice(0, 5)}
                    isCorrect={pred.is_correct}
                    homeScore={game.home_score}
                    awayScore={game.away_score}
                    winProb={winProb}
                    gameId={game.id}
                    isBigMatch={game.id === bigMatchId}
                    stadium={game.stadium || KBO_STADIUM_SHORT[homeCode]}
                    weather={todayWeather.get(game.id)}
                    status={game.status}
                    factors={pred.factors}
                    judgeReasoning={extractJudgeReasoning(pred.reasoning?.debate?.verdict?.reasoning)}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6 md:p-8">
            <div className="text-center mb-6">
              <span className="text-5xl block mb-3">⚾</span>
              <p className="text-lg font-medium text-gray-700 dark:text-gray-200">
                {noGameReason === 'monday_rest'
                  ? '오늘은 KBO 휴식일입니다'
                  : noGameReason === 'break'
                    ? '시즌 브레이크 기간입니다'
                    : noGameReason === 'offseason'
                      ? '시즌 오프 기간입니다'
                      : '오늘은 편성된 경기가 없습니다'}
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {noGameReason === 'monday_rest'
                  ? 'KBO 리그는 매주 월요일 정기 휴식.'
                  : noGameReason === 'break'
                    ? '올스타 브레이크 또는 포스트시즌 간격일 수 있습니다.'
                    : noGameReason === 'offseason'
                      ? '정규시즌 개막 전이거나 시즌이 종료되었습니다.'
                      : '비정기 휴식일입니다.'}
              </p>
            </div>

            {nextSchedule ? (
              <div>
                <div className="flex items-baseline justify-between mb-3 px-1">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                    다음 경기 일정
                  </h3>
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {nextSchedule.date}
                    <span className="ml-1.5 text-xs text-gray-400 dark:text-gray-500">
                      ({formatKoreanWeekday(nextSchedule.date)})
                    </span>
                    <span className="ml-2 text-xs text-gray-400 dark:text-gray-500">
                      · {nextSchedule.games.length}경기
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {nextSchedule.games.map((g, i) => (
                    <MiniGameCard
                      key={g.id}
                      homeTeam={g.homeTeam}
                      awayTeam={g.awayTeam}
                      gameTime={g.gameTime}
                      stadium={g.stadium || KBO_STADIUM_SHORT[g.homeTeam]}
                      weather={nextWeather[i]}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-center mt-4 text-xs text-gray-400 dark:text-gray-500">
                아직 다음 경기 일정이 공개되지 않았습니다.
              </p>
            )}

            <div className="mt-6 text-center">
              <Link
                href="/predictions"
                className="inline-block text-sm text-brand-600 hover:underline"
              >
                지난 예측 보기 →
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 오늘의 AI vs 커뮤니티 포인트 게임 */}
      {divergenceGame && <DivergenceChip game={divergenceGame} />}

      {/* AI 대결 스코어카드 + 어제 경기 결과 */}
      <UserVsAIScorecard
        aiTotal={accuracy.total}
        aiCorrect={accuracy.correct}
        yesterdayGames={yesterdayResults.map((g) => ({
          id: g.id,
          home_score: g.home_score,
          away_score: g.away_score,
          aiIsCorrect: g.predictions[0]?.is_correct ?? null,
        }))}
      />
      {yesterdayResults.length > 0 && (
        <YesterdayResultsSection games={yesterdayResults} />
      )}

      {/* 이번 주 경기 일정 */}
      {weekSchedule.length > 0 && (
        <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">이번 주 일정</h2>
            <Link href="/predictions" className="text-xs text-brand-600 hover:underline">
              예측 기록 →
            </Link>
          </div>
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="flex gap-3 min-w-max pb-1">
              {weekSchedule.map(({ date, games: dayGames, isToday }) => (
                <div key={date} className={`w-48 shrink-0 ${isToday ? 'ring-1 ring-brand-500/30 dark:ring-brand-400/20 rounded-xl p-2 -m-2' : ''}`}>
                  <Link
                    href={`/predictions/${date}`}
                    className="flex items-baseline gap-1.5 mb-2 group"
                  >
                    <span className={`text-sm font-semibold group-hover:text-brand-600 transition-colors ${isToday ? 'text-brand-600 dark:text-brand-400' : 'text-gray-700 dark:text-gray-200'}`}>
                      {isToday ? '오늘' : `${formatKoreanWeekday(date)}요일`}
                    </span>
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      {date.slice(5).replace('-', '/')}
                    </span>
                    <span className="text-xs text-gray-400 dark:text-gray-500 ml-auto">
                      {dayGames.length}경기
                    </span>
                  </Link>
                  <div className="space-y-1.5">
                    {dayGames.map((g) => (
                      <div
                        key={g.id}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs ${isToday ? 'bg-brand-50 dark:bg-brand-900/20' : 'bg-gray-50 dark:bg-[var(--color-surface)]'}`}
                      >
                        <span className="text-gray-600 dark:text-gray-300 w-12 truncate">
                          {shortTeamName(g.awayTeam)}
                        </span>
                        <span className="text-gray-400 dark:text-gray-500 text-2xs mx-1">@</span>
                        <span className="font-medium text-gray-800 dark:text-gray-100 w-12 truncate text-right">
                          {shortTeamName(g.homeTeam)}
                        </span>
                        <span className="text-gray-400 dark:text-gray-500 text-2xs ml-1.5 tabular-nums shrink-0">
                          {g.gameTime}
                        </span>
                        {g.homeWinPct != null && (
                          <span className={`text-3xs tabular-nums ml-1 font-medium shrink-0 ${
                            g.isPredicted
                              ? 'text-[var(--color-accent)] dark:text-[var(--color-accent-light)]'
                              : g.homeWinPct >= 0.5
                              ? 'text-brand-600 dark:text-brand-400'
                              : 'text-orange-500 dark:text-orange-400'
                          }`}>
                            {g.homeWinPct >= 0.5
                              ? `홈${Math.round(g.homeWinPct * 100)}%`
                              : `원${Math.round((1 - g.homeWinPct) * 100)}%`}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {standings.length > 0 && (
        <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">KBO 팀 순위</h2>
            <Link href="/standings" className="text-xs text-brand-600 hover:underline">
              전체 보기 →
            </Link>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-700/50">
            {standings.slice(0, 5).map((row) => {
              const acc = teamAccuracyMap.get(row.teamCode);
              const pct = acc?.accuracyRate != null ? Math.round(acc.accuracyRate * 100) : null;
              const isReliable = (acc?.verifiedN ?? 0) >= SMALL_SAMPLE_N;
              return (
                <Link
                  key={row.teamCode}
                  href={`/teams/${row.teamCode}`}
                  className="flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-[var(--color-surface)] transition-colors"
                >
                  <span className="text-sm font-bold text-gray-400 dark:text-gray-500 w-5 text-center tabular-nums">
                    {row.rank}
                  </span>
                  <span className="text-sm font-semibold flex-1 text-gray-900 dark:text-gray-100 whitespace-nowrap">
                    {shortTeamName(row.teamCode)}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                    {row.wins}승 {row.losses}패
                  </span>
                  {pct != null && (
                    <span
                      className={`text-xs font-medium tabular-nums ml-3 ${
                        isReliable
                          ? "text-brand-600 dark:text-brand-400"
                          : "text-gray-400 dark:text-gray-500"
                      }`}
                    >
                      예측 {pct}%{!isReliable && ` (n=${acc?.verifiedN ?? 0})`}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">분석 방법론</h2>
          <Link href="/about" className="text-xs text-brand-600 hover:underline">
            자세히 보기 →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {METHODOLOGY_GROUPS.map((item) => (
            <div key={item.label} className="flex items-center gap-3 p-3 bg-brand-50 dark:bg-[var(--color-surface)] rounded-lg border border-brand-100 dark:border-[var(--color-border)]">
              <span className="text-lg">{item.icon}</span>
              <div>
                <p className="text-sm font-medium">{item.label}</p>
                <p className="text-sm text-brand-600 dark:text-brand-400 font-bold">{formatMethodologyWeight(item)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>


    </div>
  );
}

