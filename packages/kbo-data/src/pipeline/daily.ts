import * as Sentry from '@sentry/nextjs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  toKSTDateString, KBO_STADIUM_COORDS, errMsg, CURRENT_SCORING_RULE,
  PRODUCTION_COHORT_RULES, SHADOW_V20_SCORING_RULE,
  isV2ModelEnabled, isV21BShadowEnabled, isDebateEnabled,
  SHADOW_V20_WEIGHTS, DAY_MS,
  countNeutralFactors, PREDICTION_SPARSE_THRESHOLD, RECENT_FORM_GAMES,
  BACKFILL_POLITE_DELAY_MS, kboSeasonYearAt } from '@moneyball/shared';
import type { TeamCode } from '@moneyball/shared';
import { fetchForecastWeather } from '../scrapers/weather';
import {
  fetchGames, DEFAULT_PARK_FACTORS,
} from '../scrapers/kbo-official';
import { fetchNaverSchedule } from '../scrapers/naver-schedule';
import {
  fetchPitcherStats, fetchTeamStats, fetchEloRatings, findPitcher,
  FANCY_STATS_DEFAULTS,
} from '../scrapers/fancy-stats';
import { predict } from '../engine/predictor';
import {
  calculateRecentForm, calculateHeadToHead, type FinishedGame,
} from '../engine/form';
import { runDebate } from '../agents/debate';
import type { GameContext } from '../agents/types';
import type { PredictionHistory } from '../agents/calibration-agent';
import { updateCalibration, generateAgentMemories } from '../agents/retro';
import { runPostviewDaily } from './postview-daily';
import { buildSummaryPredictions, type SummaryRow } from './daily-summary';
import { assertSelectOk, assertWriteOk } from './db-error';
import { shouldPredictGame, estimateNotificationTime } from './schedule';
import { decideModelVersion } from './model-version';
import { buildFinalReasoning } from './final-reasoning';
import { computeWinnerTeamId } from './winner-id';
import { buildAccuracyUpdates } from './accuracy-update';
import { captureSilentDriftAlert, captureSparsePredictionAlert, captureCreditExhaustedAlert, captureConfidenceFlatAlert } from './silent-drift-alert';
import { shouldNotifyPipelineStatus } from './notify-status-predicate';
import { insertShadowRow, insertShadowRowV20 } from './shadow-cohort';
import { DB_CONSTRAINTS } from './db-constraints';
import { reconcileStaleGames } from './reconcile-stale';
import {
  computePredictionHistory,
  type PredictionHistoryRow,
} from './prediction-history';
import {
  notifyPredictions, notifyResults, notifyError,
  notifyPipelineStatus, notifyAnnounce,
} from '../notify/telegram';
import type {
  PredictionInput, PipelineResult, ScrapedGame, SkippedGame,
  PitcherStats, TeamStats, EloRating,
} from '../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = SupabaseClient<any, any, any>;

function createAdminClient(): DB {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required',
    );
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const CURRENT_SEASON = kboSeasonYearAt(); // KST 3월 경계 (cycle 4314)

function getYesterdayKST(date: string): string {
  // d.getDate() uses local TZ (UTC on server) but KST midnight is UTC-prior-day
  // → setDate(getDate()-1) undershoots by 1. Subtract exact 24h then convert KST.
  const d = new Date(date + 'T00:00:00+09:00');
  return toKSTDateString(new Date(d.getTime() - DAY_MS));
}

/** targetDate ±days 안에 KBO 경기가 games 테이블에 있는지. 조회 실패 = true (fail-open). */
export async function hasKboGamesNear(db: DB, leagueId: number, targetDate: string, days: number): Promise<boolean> {
  try {
    const t = new Date(`${targetDate}T00:00:00Z`).getTime();
    const from = new Date(t - days * DAY_MS).toISOString().slice(0, 10);
    const to = new Date(t + days * DAY_MS).toISOString().slice(0, 10);
    const { data, error } = await db
      .from('games')
      .select('id')
      .eq('league_id', leagueId)
      .gte('game_date', from)
      .lte('game_date', to)
      .limit(1);
    if (error || !Array.isArray(data)) return true;
    return data.length > 0;
  } catch {
    return true;
  }
}

async function getKBOLeagueId(db: DB): Promise<number> {
  const result = await db.from('leagues').select('id').eq('code', 'KBO').single();
  const { data } = assertSelectOk<{ id: number }>(result, 'daily.getKBOLeagueId');
  if (!data) throw new Error('KBO league not found in DB');
  return data.id;
}

async function getTeamIdMap(
  db: DB, leagueId: number,
): Promise<Record<TeamCode, number>> {
  const result = await db.from('teams').select('id, code').eq('league_id', leagueId);
  const { data } = assertSelectOk<{ id: number; code: string }[]>(
    result, 'daily.getTeamIdMap',
  );
  if (!data) return {} as Record<TeamCode, number>;
  const map: Partial<Record<TeamCode, number>> = {};
  for (const team of data) map[team.code as TeamCode] = team.id;
  return map as Record<TeamCode, number>;
}

async function getOrCreatePlayerId(
  db: DB, leagueId: number, name: string, teamId: number, position: string,
): Promise<number> {
  const existingResult = await db
    .from('players').select('id')
    .eq('league_id', leagueId).eq('name_ko', name).eq('team_id', teamId)
    .maybeSingle();
  const { data: existing } = assertSelectOk<{ id: number }>(
    existingResult, 'daily.getOrCreatePlayerId existing',
  );
  if (existing) return existing.id;
  const createdResult = await db
    .from('players')
    .insert({ league_id: leagueId, name_ko: name, team_id: teamId, position })
    .select('id').single();
  const { data: created } = assertSelectOk<{ id: number }>(
    createdResult, 'daily.getOrCreatePlayerId insert',
  );
  if (!created) throw new Error(`Failed to create player: ${name}`);
  return created.id;
}

// runDailyPipeline 이 실제로 분기 처리하는 4개 모드만. mlb_*/postview 리터럴은
// silent-drift-alert.ts 의 SilentDriftPipelineMode(cross-pipeline alert 소비자 전용)로
// 이전 — 예전엔 여기 섞여 있어 `runDailyPipeline(date, 'postview')` 가 타입체크는
// 통과하지만 실제로는 'announce'/'verify' 분기 어디에도 안 걸려 predict/predict_final
// 코드 경로(실 DB insert)로 조용히 fall-through 하는 타입 안전 구멍이었음.
export type PipelineMode =
  | 'announce'
  | 'predict'
  | 'predict_final'
  | 'verify';

/**
 * 통합 파이프라인 엔트리.
 *
 * 모드:
 * - announce (UTC 00 = KST 09): 오늘 편성 + 예상 알림 시각 Telegram
 * - predict (UTC 01-12 = KST 10-21): 매시간, 각 경기 시작 3h 전 개별 예측
 * - predict_final (UTC 13 = KST 22): 마지막 predict + gap 체크
 * - verify (UTC 14 = KST 23): accuracy 업데이트 + compound 루프
 *
 * 모든 exit 경로는 finish() helper 로 통과 — pipeline_runs 로그 보장.
 */
export async function runDailyPipeline(
  date?: string,
  mode: PipelineMode = 'predict',
  triggeredBy: 'cron' | 'manual' | 'api' = 'api',
): Promise<PipelineResult> {
  const startTime = Date.now();
  const targetDate = date || toKSTDateString();
  const db = createAdminClient();
  const errors: string[] = [];

  console.log(`[Pipeline] ${mode} mode for ${targetDate}`);

  // 이미 DB 에 박제된 같은 날짜 pre_game predictions 수. predict / predict_final
  // 진행 단계서 existingSet.size 로 채워짐. finish() 의 silent drift alert 가
  // coverage 판단 사용 (cycle 864 86% false positive fix).
  const existingPredictionsCount = { value: 0 };

  // cycle 886 에 silent-drift-alert.ts 에 verify mode 분기 박제됐지만, finish()
  // 가 verifiedCount 안 넘겨 silent drift 감지 영구 no-op (verifiedCount===undefined
  // → 항상 false). cycle 1173~1181 = v1.8 cohort n=90 stable 8 사이클 + 1주+
  // 미인지 결과의 root cause. verify mode 안 verifyResults.length 채워서 finish()
  // captureSilentDriftAlert 에 전달. mode!=='verify' 시 undefined 유지 (silent-drift-alert
  // 안 mode 분기가 알아서 무시).
  //
  // undefined 초기값 필수 (cycle 2775 review-code(heavy) fix) — verify 블록의
  // 두 조기 return 경로(results_sent dedup skip / isNotificationSent throw)가
  // line 458 도달 전에 finish() 호출. 초기값이 0 이면 games.length>0 상황에서
  // shouldAlertSilentDrift 가 "0 === 0 → 진짜 silent drop" 으로 오판 —
  // 정상 dedup skip / DB 읽기 hiccup 인데도 Sentry warning + Telegram 오발화.
  const verifiedCount: { value: number | undefined } = { value: undefined };

  // 모든 exit 경로가 통과 — pipeline_runs 로그 + (조건부) Telegram status.
  const finish = async (result: PipelineResult): Promise<PipelineResult> => {
    const durationMs = Date.now() - startTime;
    const status =
      result.errors.length > 0
        ? result.predictionsGenerated > 0 ? 'partial' : 'error'
        : 'success';
    try {
      // supabase-js 는 INSERT 실패를 throw 안 하고 .error 로 리턴 — 사례 3
      // (predictions.model_version VARCHAR overflow silent) 재발 차단.
      const { error: insertErr } = await db.from('pipeline_runs').insert({
        run_date: targetDate, mode, status,
        games_found: result.gamesFound,
        predictions: result.predictionsGenerated,
        games_skipped: result.gamesSkipped,
        errors: result.errors.length > 0 ? result.errors : [],
        skipped_detail:
          result.skippedDetail && result.skippedDetail.length > 0
            ? JSON.stringify(result.skippedDetail)
            : null,
        duration_ms: durationMs, triggered_by: triggeredBy,
      });
      if (insertErr) {
        console.error('[Pipeline] pipeline_runs insert error:', insertErr);
        // 사례 3 (VARCHAR overflow) 은 여기로 옴 — throw 안 하고 .error 리턴이라
        // 위 catch(e) 는 못 잡음. Sentry 없인 console.error 만 남고 silent (cycle 2078 발견).
        Sentry.captureException(new Error(`pipeline_runs insert error: ${insertErr.message}`), {
          tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'pipeline_runs_insert' },
        });
      }
    } catch (e) {
      console.error('[Pipeline] pipeline_runs insert failed:', errMsg(e));
      Sentry.captureException(e, {
        tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'pipeline_runs_insert' },
      });
    }

    // Telegram status — predict 는 (predictions>0 || errors>0) 일 때만.
    // cycle 1191 wave 20 — predict mode errors[] 발생 silent layer 차단
    // (predicate 단일 source = notify-status-predicate.ts).
    if (shouldNotifyPipelineStatus(mode, result.predictionsGenerated, result.errors.length)) {
      try { await notifyPipelineStatus(result, durationMs); }
      catch (e) {
        console.error('[Pipeline] notifyPipelineStatus failed:', errMsg(e));
        Sentry.captureException(e, {
          tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'notifyPipelineStatus' },
        });
      }
    }

    // silent drift family 사례 11 (cycle 813) — predict_final
    // predictions=0 + gamesFound>0 silent silent drop 즉시 감지 sentry warning.
    // cycle 864: existingPredictionsCount 전달 — 이미 박제된 같은 날짜 pre_game
    // predictions (predict mode 가 아침에 박제) 가 모든 games 를 cover 하면
    // alert 미발화 (86% false positive 차단).
    try {
      await captureSilentDriftAlert({
        mode,
        date: targetDate,
        gamesFound: result.gamesFound,
        predictionsGenerated: result.predictionsGenerated,
        errors: result.errors,
        existingPredictionsCount: existingPredictionsCount.value,
        verifiedCount: mode === 'verify' ? verifiedCount.value : undefined,
      });
    } catch (e) {
      console.error('[Pipeline] captureSilentDriftAlert failed:', errMsg(e));
      Sentry.captureException(e, {
        tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'captureSilentDriftAlert' },
      });
    }

    // CREDIT_EXHAUSTED 감지 — debate fallback silent degradation 알림 (cycle 1446).
    // predictions>0 이라 captureSilentDriftAlert 미발화 구간 → 별도 채널 보완.
    // predict/predict_final mode 에서 1회만 발화 (최초 발화 cron 에서만) —
    // predict 는 10-21시 매시(최대 12회/일) 재실행되므로 credit_exhausted_sent
    // flag 로 dedup (cycle 2640 fix — 기존엔 주석만 있고 실제 dedup 장치 부재라
    // 매 시간 Telegram+Sentry 중복 발화).
    if ((mode === 'predict' || mode === 'predict_final') && result.predictionsGenerated > 0) {
      const creditErrors = result.errors.filter((e) => e.includes('CREDIT_EXHAUSTED'));
      if (creditErrors.length > 0) {
        try {
          const alreadySent = await isNotificationSent(db, targetDate, 'credit_exhausted_sent');
          if (!alreadySent) {
            await captureCreditExhaustedAlert({
              date: targetDate,
              mode,
              affectedGames: creditErrors.length,
              errors: creditErrors,
            });
            await markNotificationFlag(db, targetDate, 'credit_exhausted_sent');
          }
        } catch {
          // silent — main path 보호
        }
      }
    }

    return result;
  };

  // === announce mode (KST 09:00) ===
  if (mode === 'announce') {
    // cron 이 동일 expression 을 드물게 2회 fire — announce_sent flag 로 중복
    // Telegram 차단. 14일치 prefetch 도 이미 첫 run 에서 돌았으므로 skip.
    // isNotificationSent 의 assertSelectOk throw 를 finish() 통과 보장 위해
    // try/catch + errors[] push.
    try {
      if (await isNotificationSent(db, targetDate, 'announce_sent')) {
        console.log(`[Pipeline] announce already sent for ${targetDate}, skipping`);
        return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
      }
    } catch (e) {
      errors.push(`isNotificationSent announce_sent: ${errMsg(e)}`);
      return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
    }

    let annLeagueId: number;
    let annTeamIdMap: Record<TeamCode, number>;
    try {
      annLeagueId = await getKBOLeagueId(db);
      annTeamIdMap = await getTeamIdMap(db, annLeagueId);
    } catch (e) {
      errors.push(`setup: ${errMsg(e)}`);
      return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
    }

    // 2026-12-14: 깊은 비시즌(±14일 KBO 경기 0건)엔 KBO 공식 조회·예고 알림 skip.
    // 아래 14일 prefetch 는 유지 — 개막 14일 전부터 games 에 경기가 들어와야 gate 가 열린다.
    const inSeasonWindow = await hasKboGamesNear(db, annLeagueId, targetDate, 14);
    let games: ScrapedGame[] = [];
    if (inSeasonWindow) {
      try { games = await fetchGames(targetDate); }
      catch (e) {
        errors.push(`fetchGames: ${errMsg(e)}`);
        return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
      }
      try {
        await notifyAnnounce(targetDate, games, estimateNotificationTime(games));
        await markNotificationFlag(db, targetDate, 'announce_sent', {
          announce_sent_at: new Date().toISOString(),
        });
      } catch (e) {
        errors.push(`notifyAnnounce: ${errMsg(e)}`);
      }
    } else {
      console.log(`[Pipeline] announce skip fetch/notify — offseason (no KBO games within ${targetDate} ±14d)`);
    }

    // 14일치 일정 prefetch (Naver API 1회 호출) — 홈 empty-state 에서
    // "다음 경기 일정" 을 바로 찾을 수 있도록 games 테이블에 확보.
    // 실패해도 announce 전체 실패 아님 (errors 에만 기록).
    try {
      const prefetched = await prefetchSchedule(db, annLeagueId, annTeamIdMap, targetDate, 14);
      if (prefetched.error) {
        errors.push(`prefetchSchedule: ${prefetched.error}`);
      } else {
        console.log(`[Pipeline] Prefetched ${prefetched.upserted} games (${prefetched.range})`);
      }
    } catch (e) {
      errors.push(`prefetchSchedule: ${errMsg(e)}`);
    }

    return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: 0, gamesSkipped: 0, errors });
  }

  // predict / predict_final / verify 공통 setup
  let leagueId: number;
  let teamIdMap: Record<TeamCode, number>;
  try {
    leagueId = await getKBOLeagueId(db);
    teamIdMap = await getTeamIdMap(db, leagueId);
  } catch (e) {
    errors.push(`setup: ${errMsg(e)}`);
    return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
  }

  // 첫 predict cron 전용 cleanup — UTC 01 = KST 10
  const isFirstPredictRun = mode === 'predict' && new Date().getUTCHours() === 1;
  if (isFirstPredictRun) {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * DAY_MS).toISOString();
      // silent drift 가드 — `.error` 미체크 시 delete 실패 silent skip →
      // agent_memories / validator_logs 30일+ 무한 누적 + 다음 cron 재진입 시
      // memCount=null 로 console.log 분기도 skip = 무가시. assertWriteOk
      // fail-loud → outer catch errors[] push 자연.
      const memResult = await db.from('agent_memories')
        .delete({ count: 'exact' }).lt('created_at', thirtyDaysAgo);
      assertWriteOk(memResult, 'daily.retention.agent_memories.delete');
      const logResult = await db.from('validator_logs')
        .delete({ count: 'exact' }).lt('created_at', thirtyDaysAgo);
      assertWriteOk(logResult, 'daily.retention.validator_logs.delete');
      const memCount = memResult.count ?? 0;
      const logCount = logResult.count ?? 0;
      if (memCount > 0 || logCount > 0) {
        console.log(`[Pipeline] Retention cleanup: agent_memories=${memCount}, validator_logs=${logCount}`);
      }
    } catch (e) {
      const msg = errMsg(e);
      console.warn('[Pipeline] Retention cleanup failed:', msg);
      errors.push(`retention cleanup: ${msg}`);
    }

    try {
      const yesterday = getYesterdayKST(targetDate);
      const cleanup = await runPostviewDaily(yesterday);
      if (cleanup.processed > 0) {
        console.log(`[Pipeline] Morning postview cleanup: ${yesterday} processed=${cleanup.processed}`);
      }
    } catch (e) {
      const msg = errMsg(e);
      console.warn('[Pipeline] Morning postview cleanup failed:', msg);
      errors.push(`morning postview cleanup: ${msg}`);
    }
  }

  // 깊은 비시즌 gate (cycle 4324): games 테이블에 targetDate ±14일 KBO 경기 0건이면 KBO 공식
  // fetchGames(robots 전면 차단 경로 /ws/) 호출 없이 종료. pipeline_runs 는 success 로 남아
  // /api/health/pipelines stale 오경보 없음. 시즌 중엔 announce 의 14일 prefetch 가 앞 경기를
  // 채우므로 열림. 조회 실패 = fail-open (기존대로 진행).
  if (!(await hasKboGamesNear(db, leagueId, targetDate, 14))) {
    console.log(`[Pipeline] ${mode} skip — offseason (no KBO games within ${targetDate} ±14d)`);
    return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
  }

  // fetchGames
  let games: ScrapedGame[];
  try {
    games = await fetchGames(targetDate);
    console.log(`[Pipeline] ${games.length} games found`);
  } catch (e) {
    errors.push(`fetchGames: ${errMsg(e)}`);
    return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
  }

  if (games.length === 0) {
    return finish({ date: targetDate, gamesFound: 0, predictionsGenerated: 0, gamesSkipped: 0, errors });
  }

  // games upsert + gameIdMap 배치.
  const gamesPayload = games
    .map((game) => {
      const homeTeamId = teamIdMap[game.homeTeam];
      const awayTeamId = teamIdMap[game.awayTeam];
      if (!homeTeamId || !awayTeamId) {
        errors.push(`Unknown team: ${game.homeTeam} or ${game.awayTeam}`);
        return null;
      }
      return {
        league_id: leagueId, game_date: game.date, game_time: game.gameTime,
        home_team_id: homeTeamId, away_team_id: awayTeamId,
        stadium: game.stadium, status: game.status,
        home_score: game.homeScore ?? null, away_score: game.awayScore ?? null,
        winner_team_id: computeWinnerTeamId(
          game.status, game.homeScore, game.awayScore, homeTeamId, awayTeamId,
        ),
        external_game_id: game.externalGameId,
        // migration 034 NOT NULL — INSERT 경로 constraint 위반 방지
        game_datetime_utc: new Date(`${game.date}T${game.gameTime}:00+09:00`).toISOString(),
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const { data: upserted, error: upsertErr } = await db
    .from('games')
    .upsert(gamesPayload, { onConflict: DB_CONSTRAINTS.games })
    .select('id, external_game_id');

  if (upsertErr) {
    errors.push(`games upsert: ${upsertErr.message}`);
    return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: 0, gamesSkipped: games.length, errors });
  }

  const gameIdMap = new Map<string, number>(
    (upserted ?? []).map((g: { id: number; external_game_id: string }) => [g.external_game_id, g.id]),
  );
  const dbGameIds = Array.from(gameIdMap.values());

  // === verify mode (KST 23:00) ===
  if (mode === 'verify') {
    // cron 이 동일 expression 을 드물게 2회 fire — results_sent flag 로 중복
    // Telegram + compound 루프 재실행 차단. isNotificationSent assertSelectOk
    // throw 를 finish() 통과 보장 위해 try/catch + errors[] push.
    try {
      if (await isNotificationSent(db, targetDate, 'results_sent')) {
        console.log(`[Pipeline] verify already ran for ${targetDate}, skipping`);
        return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: 0, gamesSkipped: 0, errors });
      }
    } catch (e) {
      errors.push(`isNotificationSent results_sent: ${errMsg(e)}`);
      return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: 0, gamesSkipped: 0, errors });
    }

    await updateAccuracy(db, leagueId, targetDate, errors);

    // cycle 4337: 지난 날짜 scheduled/live 고정 경기 Naver 재확인 → final/postponed + 적중 갱신.
    try {
      await reconcileStaleGames(db, leagueId, teamIdMap, targetDate, errors, (d) =>
        updateAccuracy(db, leagueId, d, errors),
      );
    } catch (e) {
      errors.push(`stale reconcile: ${errMsg(e)}`);
    }

    try {
      await updateCalibration();
      await generateAgentMemories(targetDate);
      console.log('[Pipeline] Calibration + Agent memories updated');
    } catch (e) {
      errors.push(`compound: ${errMsg(e)}`);
    }

    // getVerifyResults assertSelectOk throw 를 finish() 통과 보장 위해
    // try/catch + errors[] push. fail 시 verifyResults=[] 자연.
    let verifyResults: Awaited<ReturnType<typeof getVerifyResults>> = [];
    try {
      verifyResults = await getVerifyResults(db, leagueId, targetDate, teamIdMap);
    } catch (e) {
      errors.push(`getVerifyResults: ${errMsg(e)}`);
    }
    // verifiedCount = finish() captureSilentDriftAlert 가 사용. verify silent
    // drop 감지 wire-up (cycle 1182 사례 wave 19 root cause fix). length=0 +
    // games>0 → Sentry warning + Telegram 알림 (silent-drift-alert.ts).
    verifiedCount.value = verifyResults.length;
    try {
      // verifyResults.length === 0 이어도 notifyResults 호출 — 함수 안 0-result
      // 명시 메시지 ("오늘 검증할 예측 결과가 없습니다") 박제로 사용자 알림 누락
      // 차단. 직전 length>0 가드 silent skip 회피 (운영 silent drift family).
      await notifyResults(targetDate, verifyResults);
      // 사례 32 fix (cycle 2179): verifyResults=0 인데 그날 게임 중 하나라도
      // final/postponed 로 안 넘어갔으면(KBO 상태 지연/미반영) flag 영구 세우지
      // 않음 — 다음 날 재실행 허용. 전부 종결(final/postponed) 이거나
      // verifyResults>0 일 때만 영구 lock (기존 "재실행 차단" 의도 유지).
      // 미가드 시: 게임이 그날 final 로 안 넘어온 상태에서 한 번 돌면 해당
      // 날짜가 영구 봉인 — 이후 실제로 final 전환돼도 다시 안 봄 (사례 32).
      const allGamesTerminal = games.every(
        (g) => g.status === 'final' || g.status === 'postponed',
      );
      if (verifyResults.length > 0 || allGamesTerminal) {
        await markNotificationFlag(db, targetDate, 'results_sent', {
          results_sent_at: new Date().toISOString(),
          results_count: verifyResults.length,
        });
      }
    } catch (e) {
      console.error('[Pipeline] notifyResults failed:', errMsg(e));
      Sentry.captureException(e, {
        tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'notifyResults' },
      });
    }

    // pipeline_runs.predictions 는 이전엔 verify mode 전부 하드코딩 0 —
    // /debug/silent-drift 대시보드(silentDriftStats.ts)가 이 컬럼을 verify
    // silent drop proxy(games_found>0 && predictions===0)로 재사용하는데,
    // 항상 0 이라 실제 검증 성공 여부와 무관하게 매 verify run 이 "silent"로
    // 오판정됐다 (cycle 2832 발견). verifiedCount.value(실제 검증 건수)를 그대로
    // 반영 — 실시간 Sentry/Telegram 경보(captureSilentDriftAlert)는 이미 별도로
    // verifiedCount 를 직접 받아 판단하므로(위 237행) 영향 없음.
    return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: verifiedCount.value ?? 0, gamesSkipped: 0, errors });
  }

  // === predict / predict_final ===
  // existing pre_game predictions 배치 조회. silent drift 가드 — `.error`
  // 미체크 시 data=null → existingSet 빈 → 모든 경기를 "예측 없음" 판정 →
  // 중복 prediction insert 큐 진입. assertSelectOk 로 fail-loud. 단 throw 시
  // finish() 우회 → pipeline_runs 로그 누락 (line 120 불변 위반) 차단 위해
  // try/catch 로 래핑해 finish() 경유 보장.
  let existingSet: Set<number>;
  try {
    // shadow row 제외 — v2.1-B-shadow / v2.0-shadow 가 동일 game_id +
    // prediction_type='pre_game' 으로 insert (shadow-cohort.ts:141/231). production
    // v1.8 row 만 boolean 존재 판정에 사용. cycle 1021 hotfix (사용자 알림 15 토론 bug).
    const existingResult = await db
      .from('predictions').select('game_id')
      .eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES)
      .in('game_id', dbGameIds);
    const { data: existing } = assertSelectOk<{ game_id: number }[]>(
      existingResult,
      'runPredict existing predictions',
    );
    existingSet = new Set(
      (existing ?? []).map((e: { game_id: number }) => e.game_id),
    );
    existingPredictionsCount.value = existingSet.size;
  } catch (e) {
    errors.push(`existing predictions: ${errMsg(e)}`);
    return finish({ date: targetDate, gamesFound: games.length, predictionsGenerated: 0, gamesSkipped: games.length, errors });
  }

  // windowTargets 계산 + 스킵 사유 수집. reason 버리지 말고 pipeline_runs 에
  // 보존 → 사후 "왜 이 경기가 예측 안 됐나" 즉각 판독 가능.
  // mode==='predict_final' 시 allowLateWindow — predict mode 3회 fallback fail 후
  // predict_final 시점 모든 18:30 KST 경기 window_too_late 라 마지막 기회 누락
  // (사례 11, 2026-05-20 SKvWO). predict_final 만 late window 허용.
  const nowMs = Date.now();
  const allowLateWindow = mode === 'predict_final';
  const windowTargets: ScrapedGame[] = [];
  const skippedDetail: SkippedGame[] = [];
  for (const g of games) {
    const dbId = gameIdMap.get(g.externalGameId) ?? null;
    const decision = shouldPredictGame(g, existingSet, dbId, nowMs, 3, allowLateWindow);
    if (decision.shouldPredict) {
      windowTargets.push(g);
    } else {
      // KBO API status 이상 케이스는 raw snapshot 동봉 — 재발 시 어느 필드
      // 때문인지 pipeline_runs.skipped_detail 만 봐도 특정 가능.
      const needsRaw = decision.reason === 'not_scheduled'
        || decision.reason === 'sp_unconfirmed';
      skippedDetail.push({
        game: `${g.awayTeam}v${g.homeTeam}@${g.gameTime}`,
        reason: decision.reason,
        ...(needsRaw && g.rawStatus ? { raw: g.rawStatus } : {}),
      });
    }
  }

  let predictionsGenerated = 0;
  const predictionConfidences: number[] = [];

  // windowTargets 0 + predict mode → early return (Fancy Stats 불필요)
  // predict_final 은 gap 체크 위해 계속 진행
  if (windowTargets.length === 0 && mode === 'predict') {
    return finish({
      date: targetDate, gamesFound: games.length,
      predictionsGenerated: 0, gamesSkipped: games.length, errors, skippedDetail,
    });
  }

  // Fancy Stats / FanGraphs — windowTargets 있을 때만
  let pitcherStats: PitcherStats[] = [];
  let teamStats: TeamStats[] = [];
  let eloRatings: EloRating[] = [];

  if (windowTargets.length > 0) {
    console.log('[Pipeline] Fetching Fancy Stats...');
    [pitcherStats, teamStats, eloRatings] = await Promise.all([
      fetchPitcherStats(CURRENT_SEASON).catch((e) => { errors.push(`FancyStats pitchers: ${errMsg(e)}`); return []; }),
      fetchTeamStats(CURRENT_SEASON).catch((e) => { errors.push(`FancyStats teams: ${errMsg(e)}`); return []; }),
      fetchEloRatings(CURRENT_SEASON).catch((e) => { errors.push(`FancyStats elo: ${errMsg(e)}`); return []; }),
    ]);

    const scraperIssues: string[] = [];
    if (pitcherStats.length === 0) scraperIssues.push('Fancy Stats pitcher 0명');
    if (teamStats.length < 10) scraperIssues.push(`Fancy Stats team ${teamStats.length}팀 (기대 10)`);
    if (eloRatings.length < 10) scraperIssues.push(`Fancy Stats Elo ${eloRatings.length}팀 (기대 10)`);
    if (scraperIssues.length > 0) {
      const msg = `셀렉터 드리프트 의심: ${scraperIssues.join(', ')}`;
      errors.push(msg);
      try { await notifyError('daily-pipeline SCRAPER', msg); } catch {}
    }

    // FanGraphs (wRC+/ISO) 호출 제거 (2026-12-10): team_season_stats.team_wrc_plus 가
    // 2026 시즌 전체 null (0건 저장) — 한 번도 작동한 적 없음 (현재 403). 예측 input 미사용.

    for (const ts of teamStats) {
      const teamId = teamIdMap[ts.team];
      if (!teamId) continue;
      const elo = eloRatings.find((e) => e.team === ts.team);
      // silent drift 가드 — .error 미체크 시 RLS / FK / type cast 실패 silent
      // skip 가능. 단 team_season_stats 는 write-only 감사 테이블 (본 파이프라인
      // 예측 루프는 아래 632-635줄에서 이 upsert 와 무관한 동일 in-memory
      // teamStats/eloRatings 를 그대로 읽어 예측 input 이 이 write 실패로
      // 0/stale 되지는 않음 — 실제 영향받는 소비자는 scripts/op-analysis-war-check.ts
      // 등 수동 분석 스크립트). assertWriteOk fail-loud 는 그 감사 데이터 무결성 보장용.
      try {
        const upsertResult = await db.from('team_season_stats').upsert({
          team_id: teamId, season: CURRENT_SEASON,
          team_woba: ts.woba, team_wrc_plus: ts.wrcPlus ?? null,
          bullpen_fip: ts.bullpenFip, sfr: ts.sfr,
          elo_rating: elo?.elo ?? null, elo_win_pct: elo?.winPct ?? null,
          total_war: ts.totalWar, last_synced: new Date().toISOString(),
        }, { onConflict: DB_CONSTRAINTS.teamSeasonStats });
        assertWriteOk(upsertResult, 'daily.team_season_stats.upsert');
      } catch (e) {
        errors.push(`team_season_stats ${ts.team}: ${errMsg(e)}`);
      }
    }
  }

  // windowTargets predict 루프
  for (const game of windowTargets) {
    const dbGameId = gameIdMap.get(game.externalGameId);
    if (!dbGameId) continue;

    const homeTeamStat = teamStats.find((t) => t.team === game.homeTeam);
    const awayTeamStat = teamStats.find((t) => t.team === game.awayTeam);
    const homeElo = eloRatings.find((e) => e.team === game.homeTeam);
    const awayElo = eloRatings.find((e) => e.team === game.awayTeam);

    // teamStats / eloRatings 미스 = silent fallback. fancy-stats 가 KBO_TEAM_COUNT
    // 미만이면 위 Fancy Stats scraperIssues 가드에서 errors 박제됐지만, 단일
    // 팀 누락은 그 가드 통과 → 본 console.warn 으로 Sentry 가시화.
    const missing: string[] = [];
    if (!homeTeamStat) missing.push(`teamStats:${game.homeTeam}`);
    if (!awayTeamStat) missing.push(`teamStats:${game.awayTeam}`);
    if (!homeElo) missing.push(`elo:${game.homeTeam}`);
    if (!awayElo) missing.push(`elo:${game.awayTeam}`);
    if (missing.length > 0) {
      console.warn('[Pipeline] teamStats/elo silent fallback', {
        gameId: game.externalGameId,
        match: `${game.awayTeam}@${game.homeTeam}`,
        missing,
        teamStatsCount: teamStats.length,
        eloRatingsCount: eloRatings.length,
      });
    }

    const defaultTeamStats = {
      team: game.homeTeam as TeamCode,
      woba: FANCY_STATS_DEFAULTS.woba,
      bullpenFip: FANCY_STATS_DEFAULTS.fip,
      totalWar: FANCY_STATS_DEFAULTS.totalWar,
      sfr: FANCY_STATS_DEFAULTS.sfr,
    };
    const defaultElo = {
      team: game.homeTeam as TeamCode,
      elo: FANCY_STATS_DEFAULTS.elo,
      winPct: FANCY_STATS_DEFAULTS.winPct,
    };

    // DB 기반 recent form + h2h (targetDate 이전 final 경기만).
    // lt(game_date, targetDate) — 오늘 경기(game_date=오늘) 제외,
    // 어제 포함. 이전 verify 가 winner_team_id 확정했으므로 안전.
    const homeTeamIdForForm = teamIdMap[game.homeTeam];
    const awayTeamIdForForm = teamIdMap[game.awayTeam];
    const rfgResult = await db
      .from('games')
      .select('home_team_id, away_team_id, winner_team_id')
      .eq('status', 'final')
      .lt('game_date', targetDate)
      .or(
        `home_team_id.eq.${homeTeamIdForForm},` +
        `away_team_id.eq.${homeTeamIdForForm},` +
        `home_team_id.eq.${awayTeamIdForForm},` +
        `away_team_id.eq.${awayTeamIdForForm}`,
      )
      .order('game_date', { ascending: false })
      .limit(50);

    if (rfgResult.error) {
      errors.push(`recentFinalGames ${game.awayTeam}v${game.homeTeam}: ${rfgResult.error.message}`);
    }
    const finished: FinishedGame[] = (rfgResult.data ?? []) as FinishedGame[];
    let homeForm = calculateRecentForm(finished, homeTeamIdForForm, RECENT_FORM_GAMES);
    let awayForm = calculateRecentForm(finished, awayTeamIdForForm, RECENT_FORM_GAMES);
    let h2h = calculateHeadToHead(finished, homeTeamIdForForm, awayTeamIdForForm);

    // DB 데이터 없음 → neutral (0.5 / 0승0패). KBO 공식 스크래핑 fallback 제거
    // (2026-12-10): fetchRecentForm 은 파싱 실패 시 0 (= 10경기 전패) 을 반환해 neutral
    // 보다 해롭고, fetchHeadToHead 는 losses 항상 0. preseason-check 실측 둘 다 0 반환.
    // 위 쿼리는 시즌 필터 없음 → 개막일에도 전 시즌 경기로 채워져 실제 발동 거의 없음.
    if (homeForm === null || awayForm === null) {
      console.warn('[Pipeline] recent form DB 0건 → neutral 0.5', {
        match: `${game.awayTeam}@${game.homeTeam}`, homeForm, awayForm,
      });
      homeForm ??= 0.5;
      awayForm ??= 0.5;
    }

    const input: PredictionInput = {
      game,
      homeSPStats: findPitcher(pitcherStats, game.homeSP!, game.homeTeam),
      awaySPStats: findPitcher(pitcherStats, game.awaySP!, game.awayTeam),
      homeTeamStats: homeTeamStat || { ...defaultTeamStats, team: game.homeTeam },
      awayTeamStats: awayTeamStat || { ...defaultTeamStats, team: game.awayTeam },
      homeElo: homeElo || { ...defaultElo, team: game.homeTeam },
      awayElo: awayElo || { ...defaultElo, team: game.awayTeam },
      headToHead: h2h,
      homeRecentForm: homeForm,
      awayRecentForm: awayForm,
      parkFactor: DEFAULT_PARK_FACTORS[game.stadium] ?? 1.0,
    };

    // cycle 1127 plan-v17 candidate N Tier 2 — V2_MODEL_ENABLED=true 시 production
    // 가중치 SHADOW_V20_WEIGHTS swap. default OFF = DEFAULT_WEIGHTS (v1.8) 유지.
    // cycle 1447 (2026-07-06) — v1.8 유지 확정 (n=178 crossed threshold, plan #16 2차 fire
    // DEFAULT vs SHADOW_V20 Brier 차이 < 0.01pp). flag flip 계획 X, 신규 evidence 도래 시 재평가.
    const productionWeights = isV2ModelEnabled() ? SHADOW_V20_WEIGHTS : undefined;
    const quantResult = predict(input, { weights: productionWeights });

    // cycle 1399 scout #2348 — sparse data domain validation
    const sparseNeutralCount = countNeutralFactors(quantResult.factors);
    if (sparseNeutralCount >= PREDICTION_SPARSE_THRESHOLD) {
      const cohort = productionWeights ? SHADOW_V20_SCORING_RULE : CURRENT_SCORING_RULE;
      captureSparsePredictionAlert({
        date: targetDate,
        game: `${game.homeTeam} vs ${game.awayTeam}`,
        cohort,
        neutralCount: sparseNeutralCount,
        totalFactors: Object.keys(quantResult.factors).length,
      }).catch(() => {});
    }

    let finalWinner = quantResult.predictedWinner;
    let finalHomeProb = quantResult.homeWinProb;
    let finalConfidence = quantResult.confidence;
    // buildFinalReasoning helper 가 finalHomeProb 를 reasoning.homeWinProb 로
    // 명시 박제 + 정량 원본을 quantitativeHomeWinProb 분리. spread 패턴이
    // quantResult.homeWinProb 만 박제해 buildDailySummary
    // (`p.reasoning?.homeWinProb`) 가 debate verdict 무시한 quant 확률 표시하던
    // mismatch 차단.
    let finalReasoning = buildFinalReasoning({
      quantResult,
      finalHomeProb,
    });

    let debateSucceeded = false;
    let judgeBackend: string | undefined;
    let judgeCreditExhaustedFallback: boolean | undefined;
    // cycle 1127 plan-v17 candidate N Tier 2 — DEBATE_ENABLED=false (kill switch) 시 LLM debate
    // path 즉시 차단 → QUANT_PREGAME fallback only. Anthropic credit 소진 / 비용 controlling.
    if (process.env.ANTHROPIC_API_KEY && isDebateEnabled()) {
      try {
        const gameContext: GameContext = {
          game: input.game,
          dbGameId,
          homeSPStats: input.homeSPStats, awaySPStats: input.awaySPStats,
          homeTeamStats: input.homeTeamStats, awayTeamStats: input.awayTeamStats,
          homeElo: input.homeElo, awayElo: input.awayElo,
          homeRecentForm: input.homeRecentForm, awayRecentForm: input.awayRecentForm,
          headToHead: input.headToHead, parkFactor: input.parkFactor,
        };
        const history = await getPredictionHistory(db, teamIdMap);
        const debate = await runDebate(gameContext, quantResult.homeWinProb, history);
        judgeBackend = debate.judgeBackend;
        judgeCreditExhaustedFallback = debate.judgeCreditExhaustedFallback;

        finalWinner = debate.verdict.predictedWinner;
        finalHomeProb = debate.verdict.homeWinProb;
        finalConfidence = debate.verdict.confidence;
        finalReasoning = buildFinalReasoning({
          quantResult,
          finalHomeProb,
          debate: {
            homeArgument: debate.homeArgument, awayArgument: debate.awayArgument,
            calibration: debate.calibration, verdict: debate.verdict,
            quantitativeProb: debate.quantitativeProb, totalTokens: debate.totalTokens,
            agentsFailed: debate.agentsFailed, agentError: debate.agentError,
          },
        });
        if (debate.agentsFailed) {
          const errMsg = debate.agentError?.slice(0, 200) ?? 'API error';
          errors.push(`Debate agents fallback ${game.homeTeam}v${game.awayTeam}: ${errMsg}`);
          // cycle 884 D fix — predict mode 도 quant fallback 박제 fall through.
          //
          // 직전 (cycle 779) 의도 = predict mode 안 debate fail 시 fallback row 박제
          // 차단 (first-write-wins 가 다음 cron retry 잠금) → 더 좋은 LLM 응답 기대.
          // 단 evidence (5/22 5/5 fail + 5/23 4/5 fail 며칠 누적) = LLM 응답 quality
          // 항상 보장 X (529 / validator hallucinated). cron 매시간 fire 도 quality
          // 회복 보장 X → 사용자 며칠 알림 X.
          //
          // trade-off — 1차 cron 시점 quant 박제 = 5/5 보장 + summary 자연 발사
          //   vs 다음 cron retry 안 더 좋은 LLM 응답 받을 가능성. 5/5 + 알림 우선.
          // versionDecision (정의: 아래 834행) 가 debateSucceeded=false 시 model_version 강등
          //   = /debug/model-comparison Brier 분류 정합.
          skippedDetail.push({
            game: `${game.awayTeam}v${game.homeTeam}@${game.gameTime}`,
            reason: 'debate_fallback_quant',
            error: errMsg,
          });
          // fall through — quant 박제 진행 (기존 finalWinner/finalHomeProb = quantResult)
        } else {
          debateSucceeded = true;
        }
      } catch (e) {
        const debateErr = errMsg(e);
        console.error(`[Pipeline] Debate failed for ${game.homeTeam} vs ${game.awayTeam}:`, debateErr);
        errors.push(`Debate ${game.homeTeam}v${game.awayTeam}: ${debateErr}`);
      }
    }

    // debate throw 시 model_version 강등 — ANTHROPIC_API_KEY 만 보면 debate 실패 row 도
    // LLM_DEBATE_VERSION 라벨로 묻혀 /debug/model-comparison Brier 분류 오류.
    const versionDecision = decideModelVersion({
      hasApiKey: !!process.env.ANTHROPIC_API_KEY,
      debateSucceeded,
      usingShadowV20Weights: !!productionWeights,
    });

    const result = {
      ...quantResult,
      predictedWinner: finalWinner, homeWinProb: finalHomeProb, confidence: finalConfidence,
    };

    const homeTeamId = teamIdMap[game.homeTeam];
    const awayTeamId = teamIdMap[game.awayTeam];
    // silent drift 가드 — .error 미체크 시 RLS / FK 실패 silent skip →
    // games.home/away_sp_id 영구 NULL → 다음 backfill 또 같은 game 진입 +
    // sp_id NULL 누적 detection 부재. assertWriteOk fail-loud.
    if (game.homeSP && homeTeamId) {
      const spId = await getOrCreatePlayerId(db, leagueId, game.homeSP, homeTeamId, 'P');
      try {
        const updateResult = await db.from('games').update({ home_sp_id: spId }).eq('id', dbGameId);
        assertWriteOk(updateResult, 'daily.games.home_sp_id.update');
      } catch (e) {
        errors.push(`games.home_sp_id ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
      }
    }
    if (game.awaySP && awayTeamId) {
      const spId = await getOrCreatePlayerId(db, leagueId, game.awaySP, awayTeamId, 'P');
      try {
        const updateResult = await db.from('games').update({ away_sp_id: spId }).eq('id', dbGameId);
        assertWriteOk(updateResult, 'daily.games.away_sp_id.update');
      } catch (e) {
        errors.push(`games.away_sp_id ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
      }
    }

    const payload = {
      game_id: dbGameId,
      prediction_type: 'pre_game',
      predicted_winner: teamIdMap[result.predictedWinner],
      confidence: result.confidence,
      // cycle 1455 op-analysis: home_win_prob 박제 — resolveWinnerProb 가 confidence 보다
      // home_win_prob 우선 사용. debate_fallback_quant 시 confidence=0.3 (fallback marker)
      // 대신 quant homeWinProb 로 Brier 정확화.
      home_win_prob: finalHomeProb,
      home_sp_fip: input.homeSPStats?.fip ?? null,
      away_sp_fip: input.awaySPStats?.fip ?? null,
      home_sp_xfip: input.homeSPStats?.xfip ?? null,
      away_sp_xfip: input.awaySPStats?.xfip ?? null,
      home_lineup_woba: input.homeTeamStats.woba,
      away_lineup_woba: input.awayTeamStats.woba,
      home_bullpen_fip: input.homeTeamStats.bullpenFip,
      away_bullpen_fip: input.awayTeamStats.bullpenFip,
      home_war_total: input.homeTeamStats.totalWar,
      away_war_total: input.awayTeamStats.totalWar,
      home_recent_form: input.homeRecentForm,
      away_recent_form: input.awayRecentForm,
      head_to_head_rate:
        h2h.wins + h2h.losses > 0 ? h2h.wins / (h2h.wins + h2h.losses) : null,
      park_factor: input.parkFactor,
      home_elo: input.homeElo.elo,
      away_elo: input.awayElo.elo,
      home_sfr: input.homeTeamStats.sfr,
      away_sfr: input.awayTeamStats.sfr,
      model_version: versionDecision.model_version,
      debate_version: versionDecision.debate_version,
      scoring_rule: versionDecision.scoring_rule,
      reasoning: finalReasoning,
      factors: result.factors,
      predicted_at: new Date().toISOString(),
      llm_backend: judgeBackend ?? 'claude',
    };

    // INSERT with UNIQUE(game_id, prediction_type) — race 시 23505 catch.
    const insertResult = await db.from('predictions').insert(payload).select('id');

    if (insertResult.error) {
      if (insertResult.error.code === '23505') {
        // 다른 cron 이 먼저 저장 — first-write-wins 성공
        continue;
      }
      const errMsg = `predictions insert ${game.homeTeam}v${game.awayTeam}: ${insertResult.error.message}`;
      console.error(`[Pipeline] ${errMsg}`);
      errors.push(errMsg);
      continue;
    }

    predictionsGenerated++;
    predictionConfidences.push(finalConfidence);
    console.log(
      `[Pipeline] ${game.homeTeam} vs ${game.awayTeam}: ${result.predictedWinner} (${Math.round(result.homeWinProb * 100)}%)`,
    );

    // CREDIT_EXHAUSTED fallover 발생 시 llm_fallback_events 기록 (cycle 1495 Layer B)
    if (judgeCreditExhaustedFallback && judgeBackend) {
      const predictionId = insertResult.data?.[0]?.id ?? null;
      void (async () => {
        try {
          const { error: fallbackErr } = await db.from('llm_fallback_events').insert({
            model: 'sonnet',
            fallback_to: judgeBackend,
            prediction_id: predictionId,
            error_snippet: 'CREDIT_EXHAUSTED',
          });
          if (fallbackErr) {
            console.warn('[Pipeline] llm_fallback_events insert error:', fallbackErr.message);
            Sentry.captureException(new Error(`llm_fallback_events insert error: ${fallbackErr.message}`), {
              tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'llm_fallback_events_insert' },
            });
          }
        } catch (e) {
          // prediction 생성 자체는 차단 X (fire-and-forget) — 관측 record 만 Sentry 가시화
          console.warn('[Pipeline] llm_fallback_events insert failed:', errMsg(e));
          Sentry.captureException(e, {
            tags: { silent_drift_family: 'wave_177', component: 'pipeline-daily', op: 'llm_fallback_events_insert' },
          });
        }
      })();
    }

    // M-V2 shadow cohort row insert (cycle 1013) — production v1.8 insert 직후 동일 game_id 에
    // scoring_rule='v2.1-B-shadow' row 별도 누적. failure tolerant (throw X) → v1.8 path 영향 X.
    // /accuracy/shadow page 안 Brier delta evidence source.
    // cycle 1127 plan-v17 candidate N Tier 2 — V21B_SHADOW_ENABLED=false (kill switch) 시 즉시 차단.
    if (isV21BShadowEnabled()) {
    try {
      const shadowResult = await insertShadowRow(db, {
        gameId: dbGameId,
        predictedWinnerId: teamIdMap[result.predictedWinner],
        factors: result.factors,
        baseRowMeta: {
          home_sp_fip: payload.home_sp_fip,
          away_sp_fip: payload.away_sp_fip,
          home_sp_xfip: payload.home_sp_xfip,
          away_sp_xfip: payload.away_sp_xfip,
          home_lineup_woba: payload.home_lineup_woba,
          away_lineup_woba: payload.away_lineup_woba,
          home_bullpen_fip: payload.home_bullpen_fip,
          away_bullpen_fip: payload.away_bullpen_fip,
          home_war_total: payload.home_war_total,
          away_war_total: payload.away_war_total,
          home_recent_form: payload.home_recent_form,
          away_recent_form: payload.away_recent_form,
          head_to_head_rate: payload.head_to_head_rate,
          park_factor: payload.park_factor,
          home_elo: payload.home_elo,
          away_elo: payload.away_elo,
          home_sfr: payload.home_sfr,
          away_sfr: payload.away_sfr,
          reasoning: `[v2.1-B-shadow quant only] ${finalReasoning.reasoning}`,
        },
      });
      if (!shadowResult.ok && shadowResult.reason === 'db_error') {
        // db_error 만 errors[] push (compute_failed / duplicate 는 silent OK)
        errors.push(
          `shadow row ${game.homeTeam}v${game.awayTeam}: ${shadowResult.error ?? 'unknown'}`,
        );
      }
    } catch (e) {
      // insertShadowRow 는 자체 try/catch — 본 outer catch 는 방어 deepest fallback
      errors.push(`shadow row catch ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
    }
    }

    // plan #14 C1a (cycle 1019) — v2.0-shadow row insert.
    // v1.8 → v2.1-B-shadow → v2.0-shadow ordering. 동일 game_id 에 cycle 231 박제 가중치
    // (elo 0.13 / bullpen_fip 0.14 / recent_form 0.13) 기반 v2.0 후보 row 별도 누적.
    // failure tolerant (throw X) → v1.8 + v2.1-B-shadow path 영향 X.
    // cycle 1460 plan #16 2차 fire (n=178) — DEFAULT vs SHADOW_V20 Brier 차이 < 0.01pp = v1.8 유지 확정.
    try {
      const shadowV20Result = await insertShadowRowV20(db, {
        gameId: dbGameId,
        predictedWinnerId: teamIdMap[result.predictedWinner],
        factors: result.factors,
        baseRowMeta: {
          home_sp_fip: payload.home_sp_fip,
          away_sp_fip: payload.away_sp_fip,
          home_sp_xfip: payload.home_sp_xfip,
          away_sp_xfip: payload.away_sp_xfip,
          home_lineup_woba: payload.home_lineup_woba,
          away_lineup_woba: payload.away_lineup_woba,
          home_bullpen_fip: payload.home_bullpen_fip,
          away_bullpen_fip: payload.away_bullpen_fip,
          home_war_total: payload.home_war_total,
          away_war_total: payload.away_war_total,
          home_recent_form: payload.home_recent_form,
          away_recent_form: payload.away_recent_form,
          head_to_head_rate: payload.head_to_head_rate,
          park_factor: payload.park_factor,
          home_elo: payload.home_elo,
          away_elo: payload.away_elo,
          home_sfr: payload.home_sfr,
          away_sfr: payload.away_sfr,
          reasoning: `[v2.0-shadow quant only] ${finalReasoning.reasoning}`,
        },
      });
      if (!shadowV20Result.ok && shadowV20Result.reason === 'db_error') {
        errors.push(
          `shadow_v20 row ${game.homeTeam}v${game.awayTeam}: ${shadowV20Result.error ?? 'unknown'}`,
        );
      }
    } catch (e) {
      errors.push(`shadow_v20 row catch ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
    }

    // games.weather 저장 (idempotent — 이미 있으면 skip). 예측과 같은 시점의
    // 예보 스냅샷을 영구 기록 — 관측 심화 (날씨-결과 상관 분석) 데이터 소스.
    const coords = KBO_STADIUM_COORDS[game.homeTeam as TeamCode];
    if (coords) {
      const hourStr = game.gameTime?.slice(0, 2);
      const hour = hourStr ? parseInt(hourStr, 10) : 18;
      // silent drift 가드 — `.error` 미체크 시 DB 에러가 "이미 weather 있음"으로
      // 오판돼 매 cron 마다 조용히 skip → weather 컬럼 영구 NULL. assertSelectOk
      // 로 fail-loud, try/catch 로 래핑해 for 루프 중단 없이 errors[] push만.
      let existingWeather: { weather: unknown } | null = null;
      try {
        const existingResult = await db
          .from('games')
          .select('weather')
          .eq('id', dbGameId)
          .single();
        ({ data: existingWeather } = assertSelectOk<{ weather: unknown }>(
          existingResult, 'daily.games.weather.select',
        ));
      } catch (e) {
        errors.push(`games.weather select ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
      }
      if (existingWeather && !existingWeather.weather) {
        const snap = await fetchForecastWeather(coords.lat, coords.lng, targetDate, hour);
        if (snap) {
          // silent drift 가드 — .error 미체크 시 weather 영구 NULL → 날씨-결과
          // 상관 분석 데이터 손실. assertWriteOk fail-loud.
          try {
            const updateResult = await db.from('games').update({ weather: snap }).eq('id', dbGameId);
            assertWriteOk(updateResult, 'daily.games.weather.update');
          } catch (e) {
            errors.push(`games.weather ${game.homeTeam}v${game.awayTeam}: ${errMsg(e)}`);
          }
        }
      }
    }
  }

  // debate confidence flat 집계 감지 — P2 structural gap (daily aggregate 없음).
  // predict/predict_final 에서 하루 예측 confidence 분산 < 0.02 시 Sentry warning.
  if ((mode === 'predict' || mode === 'predict_final') && predictionConfidences.length >= 3) {
    try {
      await captureConfidenceFlatAlert({ date: targetDate, mode, confidences: predictionConfidences });
    } catch { /* silent — alert 실패가 pipeline 영향 X */ }
  }

  // 하루 요약 알림 — daily_notifications flag 로 idempotent.
  // errors 패스 — silent fail 시 pipeline_runs.errors 에 박혀 다음 진단 가능.
  // mode 전달 (cycle 884) — predict_final 에서 partial trigger 허용 (last-chance pattern).
  // predict_final 은 본 cron 안 새 박제 0건이라도 호출 = handleDailySummaryNotification
  // 안 todayTotal (DB count) 가 기존 partial 박제 잡아서 trigger.
  if (predictionsGenerated > 0 || mode === 'predict_final') {
    await handleDailySummaryNotification(db, dbGameIds, targetDate, games, errors, mode);
  }

  // gap 감지 (predict_final mode 전용)
  if (mode === 'predict_final') {
    // status 'live' 도 expected 제외 — predict_final 시점 이미 진행 중인 경기는
    // cover 불가능 (사례 11 family lesson). 5/23 evidence: 17:00 경기 state_sc=2
    // (LIVE) 가 expected=4 에 잡혀 GAP false positive (cycle 936 fix).
    const expected = games.filter(
      (g) =>
        g.status !== 'final' &&
        g.status !== 'postponed' &&
        g.status !== 'live' &&
        g.homeSP &&
        g.awaySP,
    ).length;
    // silent drift 가드 — `.error` 미체크 시 count=null → gap=expected → false
    // positive GAP 알림 (DB 오류가 GAP 으로 위장). assertSelectOk 로 fail-loud
    // → outer catch X 영역이라 errors[] push + GAP 측정 skip 자연.
    // shadow row 제외 (cycle 1021 hotfix) — production cohort (v1.8 +
    // v1.8-credit-fail) count. cycle 1022 hotfix: credit-fail row 도 사용자
    // 가시 gap count 에 포함 (silent 누락 차단).
    const totalTodayResult = await db
      .from('predictions')
      .select('*', { count: 'exact', head: true })
      .in('game_id', dbGameIds).eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES);
    let totalToday: number | null = null;
    try {
      ({ count: totalToday } = assertSelectOk(totalTodayResult, 'predict_final gap count'));
    } catch (e) {
      const msg = errMsg(e);
      errors.push(`[GAP_COUNT_FAIL] ${msg}`);
    }
    if (totalToday !== null) {
      const gap = expected - totalToday;
      if (gap > 0) {
        const msg =
          `예측 누락 ${gap}경기 (expected=${expected}, total=${totalToday})`;
        errors.push(`[GAP] ${msg}`);
        try { await notifyError('daily-pipeline GAP', msg); } catch {}
      }
    }

    // SP 미확정 경기 전용 경고 — expected 계산에서 빠지지만 사용자 관점에선
    // 편성된 경기라 "왜 예측 없지?" 의문 유발. 운영자에게 명시 통보.
    const unconfirmed = games.filter(
      (g) =>
        g.status !== 'final' &&
        g.status !== 'postponed' &&
        (!g.homeSP || !g.awaySP),
    );
    if (unconfirmed.length > 0) {
      const list = unconfirmed
        .map((g) => `${g.awayTeam}v${g.homeTeam}@${g.gameTime}`)
        .join(', ');
      const msg =
        `선발 미확정 ${unconfirmed.length}경기 — 예측 생성 불가 (${list})`;
      errors.push(`[SP_UNCONFIRMED] ${msg}`);
      try { await notifyError('daily-pipeline SP_UNCONFIRMED', msg); } catch {}
    }
  }

  return finish({
    date: targetDate, gamesFound: games.length,
    predictionsGenerated,
    gamesSkipped: games.length - predictionsGenerated,
    errors, skippedDetail,
  });
}

/**
 * daily_notifications flag 체크 — 오늘 해당 알림 이미 발송했는지.
 * 동일 cron 이 2회 fire 하는 경우 중복 Telegram 차단용.
 */
type NotificationFlag = 'summary_sent' | 'announce_sent' | 'results_sent' | 'credit_exhausted_sent';

async function isNotificationSent(
  db: DB, date: string, flag: NotificationFlag,
): Promise<boolean> {
  const result = await db
    .from('daily_notifications')
    .select(flag).eq('run_date', date).maybeSingle();
  // silent drift 가드 — `.error` 미체크 시 data=null → false 리턴 →
  // 같은 cron 재 fire 가 중복 Telegram 발송 (announce/summary/results).
  // assertSelectOk 로 fail-loud → 호출 site (announce/verify/summary) 가
  // notify 분기 직전 catch 또는 errors[] push 결정.
  const { data } = assertSelectOk<Record<string, unknown>>(
    result, `daily.isNotificationSent ${flag}`,
  );
  return !!data?.[flag];
}

/**
 * daily_notifications flag 설정. row 존재 시 update, 없으면 insert.
 * upsert 미사용 이유: 부분 payload 가 다른 flag 컬럼을 DEFAULT(false) 로
 * 덮어쓸 위험 회피 (예: announce row 가 기존 summary_sent=true 를 무효화).
 */
async function markNotificationFlag(
  db: DB, date: string, flag: NotificationFlag,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const existingResult = await db
    .from('daily_notifications')
    .select('run_date').eq('run_date', date).maybeSingle();
  // silent drift 가드 — `.error` 미체크 시 existing=null → 항상 INSERT 분기
  // → unique constraint(run_date) 충돌 또는 새 row → 다른 flag 컬럼 DEFAULT 덮어쓰기.
  // assertSelectOk 로 fail-loud (호출 site catch X 영역이라 propagate 자연).
  const { data: existing } = assertSelectOk<{ run_date: string }>(
    existingResult, 'daily.markNotificationFlag existing',
  );

  if (existing) {
    // silent drift 가드 — .error 미체크 시 flag 영구 false → idempotent 가드
    // 무력화 → 같은 알림 재전송 위험. assertWriteOk fail-loud (caller
    // markNotificationFlag 호출 site 모두 try/catch wrap).
    const updateResult = await db.from('daily_notifications')
      .update({ [flag]: true, ...extra }).eq('run_date', date);
    assertWriteOk(updateResult, `daily.daily_notifications.${flag}.update`);
  } else {
    const insertResult = await db.from('daily_notifications')
      .insert({ run_date: date, [flag]: true, ...extra });
    assertWriteOk(insertResult, `daily.daily_notifications.${flag}.insert`);
  }
}

/**
 * 하루 요약 Telegram 알림 idempotent 처리 (daily_notifications.summary_sent).
 * 마지막 조각 저장 시점에 전체 예측을 한 번에 전송. SP 늦확정으로 expected 가
 * 늘어도 summary_sent=true 면 재전송 차단.
 *
 * partial trigger (cycle 884) — predict_final mode = last-chance trigger.
 *   며칠 누적 fail (LLM nondeterminism + strict validator) 시 1/5 만 박제돼도
 *   사용자 가시 알림 보장. predict mode 안 strict skip 유지 (전부 박제까지 wait).
 */
async function handleDailySummaryNotification(
  db: DB, dbGameIds: number[], date: string, games: ScrapedGame[],
  errors: string[] = [],
  mode: PipelineMode = 'predict',
) {
  // 단계별 try/catch — silent fail 방지 (stage 라벨로 회귀 진단 보조).
  let stage = 'init';
  try {
    stage = 'expected-calc';
    // status 'live' 도 expected 제외 — predict_final GAP 감지(cycle 936 fix, 아래 라인
    // 1098)와 동일 개념의 expected 산정인데 'live' 제외가 누락돼있었음. live 경기가
    // expected 를 부풀리면 todayTotal<expected 로 판정돼 strict mode(predict)에서
    // summary Telegram 알림이 그날 계속 skip 되고 predict_final(last-chance)까지
    // 미뤄지는 silent delay 발생 (cycle 2239 review-code heavy 발견).
    const expected = games.filter(
      (g) => g.status !== 'final' && g.status !== 'postponed' && g.status !== 'live'
        && g.homeSP && g.awaySP,
    ).length;
    if (expected === 0) {
      console.log(`[Pipeline] summary skip: expected=0 (no SP-confirmed games)`);
      return;
    }

    stage = 'todayTotal-count';
    // silent drift 가드 — `.error` 미체크 시 count=null → 0 fallback →
    // "summary skip: todayTotal=0 < expected" 위장 → root cause 무가시.
    // assertSelectOk 로 outer catch (errors[] push) 자동 박제.
    // shadow row 제외 — production cohort (v1.8 + v1.8-credit-fail) count.
    // cycle 1022 hotfix: credit-fail row 도 summary 사전 count 포함.
    const todayTotalResult = await db
      .from('predictions')
      .select('*', { count: 'exact', head: true })
      .in('game_id', dbGameIds).eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES);
    const { count: todayTotal } = assertSelectOk(todayTotalResult, 'todayTotal count');

    if ((todayTotal ?? 0) < expected) {
      // partial trigger (cycle 884) — predict_final = last-chance, partial 도 trigger.
      // 사용자 며칠 누적 fail 차단. 1/5 만 박제돼도 알림 보장.
      if (mode !== 'predict_final') {
        console.log(`[Pipeline] summary skip: todayTotal=${todayTotal} < expected=${expected} (mode=${mode}, strict)`);
        return;
      }
      if ((todayTotal ?? 0) === 0) {
        console.log(`[Pipeline] summary skip: todayTotal=0 (mode=predict_final, partial trigger 불요)`);
        return;
      }
      console.log(`[Pipeline] summary partial trigger: todayTotal=${todayTotal}/${expected} (mode=predict_final, last-chance)`);
      // continue → flag check → build → notify
    }

    stage = 'flag-check';
    if (await isNotificationSent(db, date, 'summary_sent')) {
      console.log(`[Pipeline] summary skip: already sent`);
      return;
    }

    stage = 'build-summary';
    const summary = await buildDailySummary(db, dbGameIds);
    if (summary.length === 0) {
      console.log(
        `[Pipeline] summary skip: built summary empty (todayTotal=${todayTotal} mismatch — silent drift guard, summary_sent 박제 회피)`,
      );
      return;
    }

    stage = 'notify-telegram';
    await notifyPredictions(
      {
        date, gamesFound: games.length,
        predictionsGenerated: todayTotal ?? 0,
        gamesSkipped: 0, errors: [],
      },
      summary,
    );

    stage = 'mark-flag';
    await markNotificationFlag(db, date, 'summary_sent', {
      sent_at: new Date().toISOString(),
      prediction_count: todayTotal,
    });
    console.log(`[Pipeline] summary sent successfully (n=${todayTotal})`);
  } catch (e) {
    const msg = errMsg(e);
    const errLine = `[SUMMARY_FAIL@${stage}] ${msg}`;
    console.error('[Pipeline] daily summary notification failed:', errLine);
    errors.push(errLine);
  }
}

/**
 * notifyPredictions 에 넘길 predictions 배열 구성 (DB 조회).
 *
 * silent drift 가드 — supabase `.error` 미체크 silent fail 차단. 기존
 * `const { data } = await db.from(...)` 는 DB 오류 시 data=null →
 * `(data ?? []).map` 빈 배열 silent fallback → ghost summary notification +
 * summary_sent 플래그 박제 → 다음 fire `already sent` silent skip = 사용자
 * 무감지. assertSelectOk 로 throw → catch 측 errors[] push + 호출 site
 * `summary.length === 0` 가드 추가.
 */
async function buildDailySummary(db: DB, dbGameIds: number[]) {
  // assertSelectOk helper 통일 (silent drift family detection 단일 채널)
  // shadow row 제외 (cycle 1021 hotfix) — v2.1-B-shadow + v2.0-shadow 가 동일
  // game_id + prediction_type='pre_game' 으로 insert (shadow-cohort.ts:141/231)
  // → Telegram summary 가 game 당 3 line ("15 토론" bug 사용자 알림).
  // production v1.8 row 만 단일 라인 박제.
  const result = await db
    .from('predictions')
    .select(`
      confidence, reasoning, model_version,
      winner:teams!predictions_predicted_winner_fkey(code),
      game:games!predictions_game_id_fkey(
        home_team:teams!games_home_team_id_fkey(code),
        away_team:teams!games_away_team_id_fkey(code)
      )
    `)
    .eq('prediction_type', 'pre_game')
    .in('scoring_rule', PRODUCTION_COHORT_RULES)
    .in('game_id', dbGameIds);

  const { data } = assertSelectOk(result, 'buildDailySummary');

  return buildSummaryPredictions(
    (data ?? []) as unknown as SummaryRow[],
  );
}

// homeTeamAccuracy 시맨틱 — calibration-agent.ts 의 "홈팀 승리 예측 적중률"
// 시맨틱과 일치 위해 game.home_team_id / away_team_id 조인 후
// predicted_winner === home_team_id 분기로 진짜 조건부 적중률 계산. 순수
// 헬퍼 computePredictionHistory 분리.
async function getPredictionHistory(
  db: DB, teamIdMap: Record<TeamCode, number>,
): Promise<PredictionHistory> {
  // assertSelectOk 통일 — silent drift 시 predictions=null →
  // computePredictionHistory 빈 배열 → calibration-agent 에 0건 전달 →
  // ±5% 보정 신호 영구 silent drift. fail-loud 로 caller (verify mode) errors[].
  // shadow row 제외 (cycle 1021 hotfix) — production v1.8 calibration 영역 분리.
  const result = await db
    .from('predictions')
    .select(`
      predicted_winner,
      is_correct,
      home_win_prob,
      game:games!predictions_game_id_fkey(
        home_team_id,
        away_team_id,
        game_date
      )
    `)
    .eq('prediction_type', 'pre_game')
    .eq('scoring_rule', CURRENT_SCORING_RULE)
    .not('is_correct', 'is', null)
    .order('game_id', { ascending: false })
    .limit(50);

  const { data: predictions } = assertSelectOk(
    result, 'daily.getPredictionHistory',
  );

  return computePredictionHistory(
    (predictions ?? []) as unknown as PredictionHistoryRow[],
    reverseTeamMap(teamIdMap) as Record<number, TeamCode>,
  );
}

function reverseTeamMap(teamIdMap: Record<string, number>): Record<number, string> {
  const reverse: Record<number, string> = {};
  for (const [code, id] of Object.entries(teamIdMap)) reverse[id] = code;
  return reverse;
}

async function getVerifyResults(
  db: DB, leagueId: number, date: string, teamIdMap: Record<string, number>,
) {
  const idToCode = reverseTeamMap(teamIdMap);

  // assertSelectOk 통일 — silent drift 시 gamesData=null → 빈 결과 리턴 →
  // verify Telegram silent skip (사용자 가시 직접 영향). fail-loud 로 caller
  // (verify mode) catch (이미 trycatch 안 호출) → errors[] push.
  interface FinalGameRow {
    id: number; home_team_id: number; away_team_id: number;
    home_score: number | null; away_score: number | null;
    winner_team_id: number | null;
  }
  const gamesResult = await db
    .from('games')
    .select('id, home_team_id, away_team_id, home_score, away_score, winner_team_id')
    .eq('league_id', leagueId).eq('game_date', date).eq('status', 'final');
  const { data: gamesData } = assertSelectOk<FinalGameRow[]>(
    gamesResult, 'daily.getVerifyResults games',
  );

  if (!gamesData) return [];

  interface PredRow { predicted_winner: number; is_correct: boolean | null; }
  interface VerifyResult {
    homeTeam: TeamCode; awayTeam: TeamCode;
    predictedWinner: TeamCode; actualWinner: TeamCode;
    isCorrect: boolean; homeScore: number; awayScore: number;
    isCancelled?: boolean;
  }

  const finalGameIds = gamesData.filter((g) => g.winner_team_id).map((g) => g.id);
  if (finalGameIds.length === 0) return [];

  // silent drift 시 predRows=null → results 빈 배열 → notifyResults 미호출
  // → 사용자 verify Telegram 누락 (사용자 가시 직접 영향).
  // shadow row 제외 — production cohort (v1.8 + v1.8-credit-fail) 결과 verify.
  // cycle 1022 hotfix: 본 사이트가 5/28 verify 알림 5건 중 3건 silent 누락
  // 원인 (credit-fail 분리된 3건 제외). PRODUCTION_COHORT_RULES 양쪽 포함.
  const predResult = await db
    .from('predictions')
    .select('game_id, predicted_winner, is_correct')
    .eq('prediction_type', 'pre_game')
    .in('scoring_rule', PRODUCTION_COHORT_RULES)
    .in('game_id', finalGameIds);
  const { data: predRows } = assertSelectOk<Array<PredRow & { game_id: number }>>(
    predResult, 'daily.getVerifyResults predictions',
  );

  const predByGameId = new Map<number, PredRow>();
  for (const row of (predRows ?? []) as Array<PredRow & { game_id: number }>) {
    predByGameId.set(row.game_id, { predicted_winner: row.predicted_winner, is_correct: row.is_correct });
  }

  const results: VerifyResult[] = [];
  for (const game of gamesData) {
    if (!game.winner_team_id) continue;
    const pred = predByGameId.get(game.id);
    if (pred) {
      results.push({
        homeTeam: (idToCode[game.home_team_id] || 'UNK') as TeamCode,
        awayTeam: (idToCode[game.away_team_id] || 'UNK') as TeamCode,
        predictedWinner: (idToCode[pred.predicted_winner] || 'UNK') as TeamCode,
        actualWinner: (idToCode[game.winner_team_id] || 'UNK') as TeamCode,
        isCorrect: pred.is_correct ?? false,
        homeScore: game.home_score ?? 0,
        awayScore: game.away_score ?? 0,
      });
    }
  }

  // 취소(postponed) 경기에도 예측이 있으면 적중으로 집계. assertSelectOk
  // fail-loud → caller try/catch (verify mode block) 자동 처리.
  interface PostponedGameRow { id: number; home_team_id: number; away_team_id: number; }
  const postponedRes = await db
    .from('games')
    .select('id, home_team_id, away_team_id')
    .eq('league_id', leagueId).eq('game_date', date).eq('status', 'postponed');
  const { data: postponedData } = assertSelectOk<PostponedGameRow[]>(
    postponedRes, 'daily.getVerifyResults postponed games',
  );
  if (postponedData && postponedData.length > 0) {
    const postponedIds = postponedData.map((g) => g.id);
    // shadow row 제외 — production cohort (v1.8 + v1.8-credit-fail) dedupe.
    // cycle 1022 hotfix: postponed alert 도 credit-fail row 포함.
    const postponedPredRes = await db
      .from('predictions')
      .select('game_id, predicted_winner')
      .eq('prediction_type', 'pre_game')
      .in('scoring_rule', PRODUCTION_COHORT_RULES)
      .in('game_id', postponedIds);
    const { data: postponedPredRows } = assertSelectOk<
      Array<{ game_id: number; predicted_winner: number }>
    >(postponedPredRes, 'daily.getVerifyResults postponed predictions');
    const ppMap = new Map<number, number>();
    for (const p of (postponedPredRows ?? [])) {
      ppMap.set(p.game_id, p.predicted_winner);
    }
    for (const game of postponedData) {
      const predWinner = ppMap.get(game.id);
      if (predWinner) {
        results.push({
          homeTeam: (idToCode[game.home_team_id] || 'UNK') as TeamCode,
          awayTeam: (idToCode[game.away_team_id] || 'UNK') as TeamCode,
          predictedWinner: (idToCode[predWinner] || 'UNK') as TeamCode,
          actualWinner: (idToCode[predWinner] || 'UNK') as TeamCode,
          isCorrect: true,
          homeScore: 0,
          awayScore: 0,
          isCancelled: true,
        });
      }
    }
  }

  return results;
}

/**
 * Naver API 로 14일치 일정 prefetch → games 테이블 upsert.
 *
 * 목적: 홈 empty-state "다음 경기 일정" 이 DB 에서 즉시 찾을 수 있도록.
 * 기존 fetchGames (KBO 공식) 는 단일 날짜만 받아 14회 호출 필요한데,
 * Naver API 는 fromDate-toDate 파라미터 자체는 범위로 받지만 응답을 **최대 10건
 * 으로 cap** (cycle 3122 review-code heavy 실측 — 5일 범위 요청해도 처음 2일치
 * 10건만 돌아오고 나머지는 silent 누락, naver-schedule.ts 모듈 docstring의
 * "임의 기간 한 번에 조회 가능"은 이 cap 기준 부정확). 과거엔 여기서 fromDate~
 * toDate 14일을 단일 호출로 넘겨 "일별 10경기 * 14일 = 140건" 을 기대했으나 실제로는
 * 10건 cap 에 걸려 앞 1~2일치만 반영되고 나머지 12~13일이 매일 조용히 빠졌음
 * (backfill-season.ts/backfill-sp.ts 는 이미 동일 cap 때문에 day-by-day 로 우회 중
 * 이었음 — 본 함수만 그 패턴을 안 따라가 재발). 이제 day-by-day 로 순회 + politeness
 * delay 로 우회.
 *
 * upsert onConflict=league_id,external_game_id → 기존 row 가 있으면 status·
 * score 만 patch (KBO 공식이 덮어쓴 후라도 일정 자체는 덮어쓰지 않음).
 */
async function prefetchSchedule(
  db: DB,
  leagueId: number,
  teamIdMap: Record<TeamCode, number>,
  startDate: string,
  days: number,
): Promise<{ upserted: number; range: string; error: string | null }> {
  // UTC 정오 앵커로 DST/타임존 영향 제거 + setUTCDate 로 순수 일수 가산.
  const end = new Date(`${startDate}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days - 1);
  const fromStr = startDate;
  const toStr = end.toISOString().slice(0, 10);

  const scheduled: ScrapedGame[] = [];
  let lastErr: string | null = null;
  let consecutiveFailures = 0;
  for (let i = 0; i < days; i++) {
    // 2026-12-14: 연속 2회 실패 = 소스 장애로 보고 중단 (14일 × 재시도로 실행 시간 폭주 방지)
    if (consecutiveFailures >= 2) {
      lastErr = `${lastErr} (연속 실패로 ${i}/${days}일에서 중단)`;
      break;
    }
    const d = new Date(`${startDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const dayStr = d.toISOString().slice(0, 10);
    try {
      // fields=all — basic 응답에는 stadium 등이 누락되어 UI 폴백 필요.
      // 10건 cap 은 날짜 범위 전체 기준이라 1일씩 요청해야 모든 날짜가 반영됨.
      const dayGames = await fetchNaverSchedule(dayStr, dayStr, 'all');
      scheduled.push(...dayGames);
      consecutiveFailures = 0;
    } catch (e) {
      lastErr = errMsg(e);
      consecutiveFailures += 1;
    }
    if (i < days - 1) {
      await new Promise((r) => setTimeout(r, BACKFILL_POLITE_DELAY_MS));
    }
  }

  if (scheduled.length === 0) {
    return { upserted: 0, range: `${fromStr} ~ ${toStr}`, error: lastErr };
  }

  const payload = scheduled
    .map((g) => {
      const homeTeamId = teamIdMap[g.homeTeam];
      const awayTeamId = teamIdMap[g.awayTeam];
      if (!homeTeamId || !awayTeamId) return null;
      return {
        league_id: leagueId,
        game_date: g.date,
        game_time: g.gameTime,
        home_team_id: homeTeamId,
        away_team_id: awayTeamId,
        stadium: g.stadium,
        status: g.status,
        home_score: g.homeScore ?? null,
        away_score: g.awayScore ?? null,
        winner_team_id: computeWinnerTeamId(
          g.status, g.homeScore, g.awayScore, homeTeamId, awayTeamId,
        ),
        external_game_id: g.externalGameId,
        // migration 034 NOT NULL — INSERT 경로 constraint 위반 방지
        game_datetime_utc: new Date(`${g.date}T${g.gameTime}:00+09:00`).toISOString(),
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  if (payload.length === 0) {
    return { upserted: 0, range: `${fromStr} ~ ${toStr}`, error: null };
  }

  const { error } = await db
    .from('games')
    .upsert(payload, { onConflict: DB_CONSTRAINTS.games });

  if (error) {
    return {
      upserted: 0,
      range: `${fromStr} ~ ${toStr}`,
      error: error.message,
    };
  }
  return { upserted: payload.length, range: `${fromStr} ~ ${toStr}`, error: null };
}

export async function updateAccuracy(
  db: DB,
  leagueId: number,
  date: string,
  errors: string[],
) {
  const gamesResult = await db
    .from('games').select('id, winner_team_id')
    .eq('league_id', leagueId).eq('game_date', date).eq('status', 'final');
  let gamesData: Array<{ id: number; winner_team_id: number | null }> | null;
  try {
    ({ data: gamesData } = assertSelectOk<Array<{ id: number; winner_team_id: number | null }>>(
      gamesResult, 'updateAccuracy games select',
    ));
  } catch (e) {
    errors.push(`updateAccuracy games select: ${errMsg(e)}`);
    return;
  }
  if (!gamesData) return;

  const finalGames = gamesData
    .filter((g): g is { id: number; winner_team_id: number } => g.winner_team_id != null);
  if (finalGames.length === 0) return;

  // shadow row 제외 (cycle 1021 hotfix CRITICAL) — updateAccuracy 는 row id 로
  // is_correct 갱신. shadow row 가 production v1.8 row 와 동일 game_id +
  // prediction_type='pre_game' 으로 insert 되어 Map.set last-wins 시 shadow 의 id
  // 가 박제 → production v1.8 row.is_correct=null 영구 + shadow row 만 is_correct
  // 갱신 = accuracy 통계 silent contamination.
  //
  // cycle 1022 hotfix: PRODUCTION_COHORT_RULES (v1.8 + v1.8-credit-fail) 양쪽
  // 포함 — credit-fail row 도 사용자 가시 적중률 통계 박제 의무 (#1342 분리 후
  // silent 누락).
  const predResult = await db
    .from('predictions').select('id, game_id, predicted_winner')
    .eq('prediction_type', 'pre_game')
    .in('scoring_rule', PRODUCTION_COHORT_RULES)
    .in('game_id', finalGames.map((g) => g.id));
  let predRows: Array<{ id: number; game_id: number; predicted_winner: number }> | null;
  try {
    ({ data: predRows } = assertSelectOk<Array<{ id: number; game_id: number; predicted_winner: number }>>(
      predResult, 'updateAccuracy predictions select',
    ));
  } catch (e) {
    errors.push(`updateAccuracy predictions select: ${errMsg(e)}`);
    return;
  }

  const predByGameId = new Map<number, { id: number; predicted_winner: number }>();
  for (const row of (predRows ?? [])) {
    predByGameId.set(row.game_id, { id: row.id, predicted_winner: row.predicted_winner });
  }

  const updates = buildAccuracyUpdates(finalGames, predByGameId, new Date().toISOString());
  const results = await Promise.all(
    updates.map(({ predId, payload }) =>
      db.from('predictions').update(payload).eq('id', predId)
        .then((res: { error: { message: string } | null }) => ({ predId, error: res.error })),
    ),
  );
  for (const { predId, error } of results) {
    if (error) errors.push(`updateAccuracy prediction id=${predId}: ${error.message}`);
  }
}
