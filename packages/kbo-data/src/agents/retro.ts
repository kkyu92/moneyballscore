import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { assertSelectOk, assertWriteOk, errMsg, PRODUCTION_COHORT_RULES, CONF_WIN_PROB_BUCKET_MID, CONF_WIN_PROB_BUCKET_HIGH, NEUTRAL_FACTOR, ELO_NEUTRAL_WIN_PCT, RETRO_MEMORY_CONFIDENCE, TEAM_BIAS_NEUTRAL, DEFAULT_WEIGHTS, SUPABASE_PAGE_SIZE, kboSeasonYearAt } from '@moneyball/shared';
import { MetricRegistry, type MetricDefinition } from '../context/metrics';
import { DB_CONSTRAINTS } from '../pipeline/db-constraints';
import { canonicalizeFactorKey } from './postview';
import { captureAgentMemoryUpsertFallback } from './validator';

// shadow-only factor (park_weather / umpire_sz — DEFAULT_WEIGHTS 상 weight=0, cycle 1013 M-F1/M-F2)
// 는 postview.ts 의 isWeightedFactor 가드와 동일 의도로 team memory maxBias 후보에서 제외.
// 두 factor 모두 현재 symmetric 구현이라 bias 항상 0 (실질 위험 없음)이지만, park-weather.ts /
// umpire-sz.ts 주석의 "비대칭 도입 시" 시나리오가 실현되면 agent_memories 에 0% factor 가
// 학습되어 team-agent 프롬프트에 노출 — postview.ts 가 이미 막은 "0% factor 가 LLM reasoning
// 70% 차지" silent drift family 를 이 경로에서만 재현할 수 있어 사전 차단.
const ZERO_WEIGHT_FACTOR_BASES = new Set(
  Object.entries(DEFAULT_WEIGHTS)
    .filter(([, w]) => (w as number) === 0)
    .map(([k]) => k)
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = SupabaseClient<any, any, any>;

function createAdminClient(): DB {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase credentials required');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

/**
 * Confidence Calibration 업데이트
 * 검증된 예측을 3버킷(low/mid/high)으로 분류하고 실제 적중률 계산
 *
 * predictions select + calibration_buckets upsert 양쪽 .error 무시 → silent fail 시
 * calibration 미갱신을 무에러처럼 위장. assertSelectOk / assertWriteOk 통일
 * (throw → caller (daily.ts compound block) try/catch errors[] push). dbInjected
 * param 은 테스트 가드용 (default = createAdminClient).
 */
export async function updateCalibration(
  season: number = kboSeasonYearAt(),
  dbInjected?: DB,
) {
  const db = dbInjected ?? createAdminClient();

  // review-code(heavy) 발견 (cycle 3406, mlb-pipeline.ts cycle 3405 fix 와 동일 family) —
  // .range() 없는 단일 호출이라 검증된 predictions 수가 SUPABASE_PAGE_SIZE(1000) 넘으면
  // PostgREST 가 나머지를 silent truncate → calibration bucket accuracy 가 표본 일부만으로
  // 계산됨. backfill-records.ts / mlb-pipeline.ts 와 동일 .range() 페이지네이션 패턴 적용.
  const predictions: Array<{ confidence: number; is_correct: boolean }> = [];
  {
    let from = 0;
    for (;;) {
      const predictionsResult = await db
        .from('predictions')
        .select('confidence, is_correct')
        .eq('prediction_type', 'pre_game')
        .in('scoring_rule', PRODUCTION_COHORT_RULES)
        .not('is_correct', 'is', null)
        .range(from, from + SUPABASE_PAGE_SIZE - 1);
      const { data } = assertSelectOk<
        Array<{ confidence: number; is_correct: boolean }>
      >(predictionsResult, 'retro.updateCalibration.predictions');
      const page = data ?? [];
      predictions.push(...page);
      if (page.length < SUPABASE_PAGE_SIZE) break;
      from += SUPABASE_PAGE_SIZE;
    }
  }

  if (predictions.length === 0) return;

  const buckets = {
    low: { total: 0, correct: 0, minConf: 0.00, maxConf: CONF_WIN_PROB_BUCKET_MID },
    mid: { total: 0, correct: 0, minConf: CONF_WIN_PROB_BUCKET_MID, maxConf: CONF_WIN_PROB_BUCKET_HIGH },
    high: { total: 0, correct: 0, minConf: CONF_WIN_PROB_BUCKET_HIGH, maxConf: 1.00 },
  };

  for (const pred of predictions) {
    // confidence를 승리확률로 변환 (ELO_NEUTRAL_WIN_PCT + confidence/2)
    const winProb = ELO_NEUTRAL_WIN_PCT + (pred.confidence as number) / 2;
    const bucket = winProb < CONF_WIN_PROB_BUCKET_MID ? 'low' : winProb < CONF_WIN_PROB_BUCKET_HIGH ? 'mid' : 'high';
    buckets[bucket].total++;
    if (pred.is_correct) buckets[bucket].correct++;
  }

  for (const [bucket, stats] of Object.entries(buckets)) {
    const accuracy = stats.total > 0 ? stats.correct / stats.total : null;
    const upsertResult = await db.from('calibration_buckets').upsert({
      bucket,
      season,
      min_confidence: stats.minConf,
      max_confidence: stats.maxConf,
      total_predictions: stats.total,
      correct_predictions: stats.correct,
      actual_accuracy: accuracy,
      last_updated: new Date().toISOString(),
    }, { onConflict: DB_CONSTRAINTS.retroBuckets });
    assertWriteOk(upsertResult, `retro.updateCalibration.calibration_buckets.${bucket}`);
  }

  // 단조성 검사: high > mid > low 여야 정상
  const lowAcc = buckets.low.total > 5 ? buckets.low.correct / buckets.low.total : null;
  const midAcc = buckets.mid.total > 5 ? buckets.mid.correct / buckets.mid.total : null;
  const highAcc = buckets.high.total > 5 ? buckets.high.correct / buckets.high.total : null;

  let monotonic = true;
  if (lowAcc != null && midAcc != null && midAcc < lowAcc) monotonic = false;
  if (midAcc != null && highAcc != null && highAcc < midAcc) monotonic = false;

  console.log(
    `[Calibration] low: ${lowAcc != null ? Math.round(lowAcc * 100) + '%' : '-'} | ` +
    `mid: ${midAcc != null ? Math.round(midAcc * 100) + '%' : '-'} | ` +
    `high: ${highAcc != null ? Math.round(highAcc * 100) + '%' : '-'} | ` +
    `monotonic: ${monotonic ? 'YES' : 'NO (경고: 높은 confidence가 더 낮은 적중률)'}`
  );

  return { buckets, monotonic };
}

type MemoryType = 'strength' | 'weakness' | 'pattern' | 'matchup';

interface MemoryClassification {
  type: MemoryType;
  content: string;
  confidence: number;
}

/**
 * 팀 관점에서 factor 편향을 memory_type으로 분류 (순수 함수, 테스트 용이)
 *
 * 규칙:
 *   - h2h 팩터(head_to_head) → matchup
 *   - 편향 크기 ≤ 0.05 → pattern (변동 없음)
 *   - 편향 방향이 예측 결과와 일치 → strength (해당 팀의 강점이 반영됨)
 *   - 편향 방향이 예측 결과와 반대 → weakness (해당 팀의 약점이 덜 반영됨)
 *
 * factor value convention: 0.5 중립, >0.5이면 홈팀 유리, <0.5이면 원정팀 유리
 */
export function classifyMemoryType(params: {
  factorKey: string;
  factorValue: number;
  teamSide: 'home' | 'away';
  teamWon: boolean;
}): MemoryType {
  const { factorKey, factorValue, teamSide, teamWon } = params;

  if (factorKey.includes('head_to_head') || factorKey.includes('h2h')) {
    return 'matchup';
  }

  const bias = Math.abs(factorValue - NEUTRAL_FACTOR);
  if (bias <= TEAM_BIAS_NEUTRAL) return 'pattern';

  // 팀에게 유리했던 팩터인지 판단
  const favorsTeam = teamSide === 'home' ? factorValue > NEUTRAL_FACTOR : factorValue < NEUTRAL_FACTOR;

  // 이 팀이 이겼고 factor도 유리했으면 → strength (반영 잘됨)
  // 이 팀이 졌는데 factor가 유리했으면 → weakness (반영 부족)
  // 이 팀이 이겼는데 factor가 불리했으면 → weakness (factor가 틀림)
  // 이 팀이 졌고 factor도 불리했으면 → strength (상대 강점)
  if (teamWon && favorsTeam) return 'strength';
  if (!teamWon && !favorsTeam) return 'strength';
  return 'weakness';
}

/**
 * 7일 뒤 날짜 문자열 (YYYY-MM-DD). valid_until 계산용.
 */
export function addDays(date: string, days: number): string {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * plan #23 Step 5 wave 46 (cycle 1236): factor key → MetricRegistry 정의 lookup.
 *
 * predictor.ts 는 unprefixed slug (예: `sp_fip` / `head_to_head`) 박제,
 * postview LLM canonicalize 통과 시 prefixed key (예: `home_sp_fip`) 박제 가능.
 * head_to_head_rate / h2h_* alias 도 MetricRegistry.head_to_head 매핑.
 * war_total alias → MetricRegistry.war.
 *
 * 매칭 X 시 null — buildMemoryForTeam 에서 raw key fallback.
 */
function lookupMetric(factorKey: string): MetricDefinition | null {
  const candidates: string[] = [];
  if (factorKey.startsWith('home_')) candidates.push(factorKey.slice(5));
  else if (factorKey.startsWith('away_')) candidates.push(factorKey.slice(5));
  candidates.push(factorKey);
  if (factorKey.includes('head_to_head') || factorKey.includes('h2h')) {
    candidates.push('head_to_head');
  }
  if (factorKey.endsWith('war_total')) candidates.push('war');
  const registry = MetricRegistry as Record<string, MetricDefinition>;
  for (const slug of candidates) {
    if (registry[slug]) return registry[slug];
  }
  return null;
}

/**
 * 팀 관점의 maxBias factor → memory row 생성 (순수 함수)
 * factors가 비어있거나 모든 bias ≤ 0 이면 null 반환.
 *
 * wave 46 (cycle 1236): MetricRegistry ko_name 결합 — `LG: sp_fip +0.12` →
 * `LG: 선발 FIP (sp_fip) +0.12`. team-agent 가 rivalry-memory.ts 통해 본 content 를
 * prompt 안 소비할 때 LLM semantic decode 부담 ↓ + context layer 단일 source 정렬.
 */
export function buildMemoryForTeam(params: {
  factors: Record<string, number>;
  teamCode: string;
  teamSide: 'home' | 'away';
  teamWon: boolean;
  date: string;
  opponentCode: string;
}): MemoryClassification | null {
  const { factors, teamCode, teamSide, teamWon, date, opponentCode } = params;

  let maxBias = '';
  let maxBiasVal = 0;
  for (const [key, val] of Object.entries(factors)) {
    if (ZERO_WEIGHT_FACTOR_BASES.has(canonicalizeFactorKey(key))) continue;
    const bias = Math.abs(val - NEUTRAL_FACTOR);
    if (bias > maxBiasVal) {
      maxBiasVal = bias;
      maxBias = key;
    }
  }
  if (!maxBias || maxBiasVal === 0) return null;

  const factorValue = factors[maxBias];
  const type = classifyMemoryType({
    factorKey: maxBias,
    factorValue,
    teamSide,
    teamWon,
  });

  const metric = lookupMetric(maxBias);
  const slugLabel = metric ? `${metric.ko_name} (${maxBias})` : maxBias;

  const sign = factorValue > NEUTRAL_FACTOR ? '+' : '';
  const content = `${teamCode}: ${slugLabel} ${sign}${(factorValue - NEUTRAL_FACTOR).toFixed(2)} (${type}, vs ${opponentCode} ${date})`;

  return {
    type,
    content,
    confidence: RETRO_MEMORY_CONFIDENCE,
  };
}

/**
 * 경기 결과 기반 팀 에이전트 메모리 생성
 *
 * 동작:
 * - 오답 예측 (is_correct=false) 의 maxBias factor → home/away 양쪽 관점 memory 생성
 * - memory_type 분류: strength / weakness / pattern / matchup (classifyMemoryType)
 * - valid_until: date + 7일 (addDays)
 * - source_game_id: FK 로 저장
 * - upsert (onConflict: team_code,memory_type,content) — 동일 내용 재발생 시 valid_until 만 연장
 */
export async function generateAgentMemories(date: string, dbInjected?: DB) {
  const db = dbInjected ?? createAdminClient();

  // .error 미체크 시 wrong 데이터 누락이 "오답 0건" 으로 위장 → agent_memories 학습 누락.
  // review-code(heavy) 발견 (cycle 3406) — 위 select 도 .range() 없는 단일 호출이라 오답
  // predictions 누적이 SUPABASE_PAGE_SIZE(1000) 넘으면 PostgREST silent truncate 로 일부
  // 날짜의 오답이 조용히 학습 누락됨. updateCalibration 과 동일 .range() 페이지네이션 적용.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wrongPredictions: any[] = [];
  {
    let from = 0;
    for (;;) {
      const wrongResult = await db
        .from('predictions')
        .select(`
          factors,
          game:games!predictions_game_id_fkey(
            id, game_date,
            home_team:teams!games_home_team_id_fkey(code),
            away_team:teams!games_away_team_id_fkey(code),
            winner:teams!games_winner_team_id_fkey(code)
          )
        `)
        .eq('prediction_type', 'pre_game')
        .in('scoring_rule', PRODUCTION_COHORT_RULES)
        .eq('is_correct', false)
        .range(from, from + SUPABASE_PAGE_SIZE - 1);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = assertSelectOk<any[]>(
        wrongResult,
        'retro.generateAgentMemories.predictions',
      );
      const page = data ?? [];
      wrongPredictions.push(...page);
      if (page.length < SUPABASE_PAGE_SIZE) break;
      from += SUPABASE_PAGE_SIZE;
    }
  }

  if (wrongPredictions.length === 0) return;

  const newValidUntil = addDays(date, 7);

  for (const pred of wrongPredictions) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const game = pred.game as any;
    if (!game || game.game_date !== date) continue;

    const homeCode = game.home_team?.code;
    const awayCode = game.away_team?.code;
    const winnerCode = game.winner?.code;
    if (!homeCode || !awayCode) continue;

    const factors = pred.factors as Record<string, number> | null;
    if (!factors) continue;

    // 🔴 home/away 양쪽 각각의 관점에서 memory 생성
    const teams: Array<{ code: string; side: 'home' | 'away'; opponent: string }> = [
      { code: homeCode, side: 'home', opponent: awayCode },
      { code: awayCode, side: 'away', opponent: homeCode },
    ];

    for (const t of teams) {
      const memory = buildMemoryForTeam({
        factors,
        teamCode: t.code,
        teamSide: t.side,
        teamWon: winnerCode === t.code,
        date,
        opponentCode: t.opponent,
      });
      if (!memory) continue;

      // upsert: 동일 (team_code, memory_type, content) 존재 시 valid_until 연장만.
      // assertWriteOk 통일 (try/catch wrapper 안). console.warn → console.error 로
      // level 올림 + structured 메시지 (관측 가시성). per-game tolerant 의도 보전
      // 위해 throw 안 (다음 game 계속 진행) — postview-daily / backfill-sp 패턴 일관.
      try {
        const upsertResult = await db.from('agent_memories').upsert(
          {
            team_code: t.code,
            memory_type: memory.type,
            content: memory.content,
            confidence: memory.confidence,
            source_game_id: game.id,
            valid_until: newValidUntil,
          },
          { onConflict: DB_CONSTRAINTS.agentMemories }
        );
        assertWriteOk(upsertResult, `retro.generateAgentMemories.agent_memories.${t.code}`);
      } catch (e) {
        console.error(
          `[retro] agent_memories upsert failed for ${t.code}:`,
          errMsg(e),
        );
        void captureAgentMemoryUpsertFallback({
          league: 'kbo',
          teamCode: t.code,
          gameId: game.id ?? null,
          errorMessage: errMsg(e),
        });
      }
    }
  }
}
