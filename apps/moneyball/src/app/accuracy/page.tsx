import type { Metadata } from 'next';
import { selectAllPages } from '@/lib/supabase/fetchAllPages';
import { createClient } from '@/lib/supabase/server';
import { captureFallback } from '@/lib/observability/captureFallback';
import { CURRENT_MODEL_FILTER } from '@/config/model';
import { buildAllTeamAccuracy, buildMatchupData, buildTeamBiasAnalysis } from '@/lib/standings/buildTeamAccuracy';
import { TeamMatchupCards } from '@/components/accuracy/TeamMatchupCards';
import { TeamBiasTable } from '@/components/accuracy/TeamBiasTable';
import { ModelVersionHistory } from '@/components/accuracy/ModelVersionHistory';
import { Breadcrumb } from '@/components/shared/Breadcrumb';
import { TableOfContents } from '@/components/shared/TableOfContents';
import { BrierTrendChart } from '@/components/dashboard/BrierTrendChart';
import { ScoringRuleDayHeatmap } from '@/components/dashboard/ScoringRuleDayHeatmap';
import { RollingAccuracyChart } from '@/components/dashboard/RollingAccuracyChart';
import { WinnerProbBucketChart } from '@/components/dashboard/WinnerProbBucketChart';
import { CohortComparisonHeatmap } from '@/components/dashboard/CohortComparisonHeatmap';
import {
  assertSelectOk,
  shortTeamName,
  DAY_MS,
  DEBATE_VERSION_PREGAME,
  LLM_DEBATE_VERSION,
  LLM_POSTVIEW_VERSION,
  SITE_URL,
  SUNDAY_CAP_CONFIDENCE,
  BRIER_BASELINE,
  ROLLING_ACCURACY_WINDOW_DAYS,
  ROLLING_ACCURACY_TOTAL_DAYS,
  KST_TIMEZONE,
  CURRENT_SCORING_RULE,
  PRODUCTION_ERA_HISTORY,
  KBO_FACTOR_COUNT,
  CALIBRATION_AXIS_MIN,
  CALIBRATION_AXIS_MAX,
  ACC_OUTLIER_GAP,
  ACCURACY_OK_RATE,
  ACCURACY_WARN_RATE,
  ACCURACY_OK_PCT,
  ACCURACY_BASELINE,
  ACCURACY_WEAK_RATE,
  BRIER_CALIBRATION_OK_GAP,
  STATS_RELIABLE_MIN_N,
  MIN_POLL_TOTAL,
  MIN_TEAM_PREDICTIONS,
  SMALL_SAMPLE_N,
} from '@moneyball/shared';
import { neutral } from '@/lib/design-tokens';
import {
  type PredRow,
  type Bucket,
  type ConfidenceTier,
  type FallbackStatsRow,
  type FallbackDailyBucket,
  type V18SubCohortStats,
  bucketize,
  brierScore,
  calibrationGap,
  buildDayOfWeek,
  buildWeeklyTrend,
  buildRecentForm,
  buildConfidenceTiers,
  buildVersionHistory,
  buildV18SubCohort,
  buildFallbackStats,
  buildFallbackDailyTrend,
  buildBrierTrend,
  countBrierTrendWeeks,
  buildScoringRuleDayHeatmap,
  buildRollingAccuracy,
  buildWinnerProbBuckets,
  buildScoringRuleWeekHeatmap,
  isConfidenceTierInverted,
} from '@/lib/accuracy/buildAccuracyData';
import { computeCommunityVsAI } from '@/lib/picks/buildCommunityAccuracy';
import { buildFactorAccuracy, type FactorPredRow } from '@/lib/accuracy/buildFactorAccuracy';
import { FactorAccuracyTable } from '@/components/accuracy/FactorAccuracyTable';

export const metadata: Metadata = {
  title: "AI 예측 적중 기록 | MoneyBall Score",
  description:
    `KBO 경기 AI 승부예측 성과 트래킹. 버전별 정확도·Brier 점수·팀별 적중률·캘리브레이션 분석. 세이버메트릭스 기반 정량 모델 ${CURRENT_SCORING_RULE}.`,
  alternates: { canonical: `${SITE_URL}/accuracy` },
  openGraph: {
    title: "AI 예측 적중 기록 | MoneyBall Score",
    description:
      "KBO 경기 AI 승부예측 성과. Brier 점수·팀별 적중률·캘리브레이션 대시보드.",
    url: `${SITE_URL}/accuracy`,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "AI 예측 적중 기록 | MoneyBall Score",
    description: "KBO 경기 AI 승부예측 성과 트래킹.",
  },
};

const TOC_ITEMS = [
  { id: 'calibration', label: '캘리브레이션' },
  { id: 'rolling-accuracy', label: `${ROLLING_ACCURACY_WINDOW_DAYS}일 rolling 추세` },
  { id: 'winner-prob-bucket', label: '확률 bucket 보정' },
  { id: 'cohort-comparison', label: 'cohort × 주차 비교' },
  { id: 'brier-trend', label: 'Brier 추세' },
  { id: 'scoring-rule-day-heatmap', label: '요일별 scoring_rule cohort' },
  { id: 'weekly', label: '주별 트렌드' },
  { id: 'weekday', label: '요일별' },
  { id: 'confidence', label: 'AI 확신도' },
  { id: 'versions', label: '모델 버전별' },
  { id: 'teams', label: '팀별 성과' },
  { id: 'bias', label: '팀별 예측 편향' },
  { id: 'matchup', label: '상대 강약' },
  { id: 'factor-accuracy', label: '팩터별 적중률' },
];

export const revalidate = 3600; // ACCURACY_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// ── SVG 캘리브레이션 다이어그램 ───────────────────────────────
const PLOT_SIZE = 400;
const PAD_LEFT = 55;
const PAD_BOTTOM = 45;
const PAD_TOP = 25;
const PAD_RIGHT = 25;
const VW = PLOT_SIZE + PAD_LEFT + PAD_RIGHT;
const VH = PLOT_SIZE + PAD_TOP + PAD_BOTTOM;
function px(v: number): number {
  return PAD_LEFT + ((v - CALIBRATION_AXIS_MIN) / (CALIBRATION_AXIS_MAX - CALIBRATION_AXIS_MIN)) * PLOT_SIZE;
}
function py(v: number): number {
  return PAD_TOP + PLOT_SIZE - ((v - CALIBRATION_AXIS_MIN) / (CALIBRATION_AXIS_MAX - CALIBRATION_AXIS_MIN)) * PLOT_SIZE;
}

function CalibrationChart({ buckets }: { buckets: Bucket[] }) {
  const ticks = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
  return (
    <svg
      viewBox={`0 0 ${VW} ${VH}`}
      className="w-full max-w-[600px] h-auto"
      role="img"
      aria-label="신뢰도 vs 실제 적중률 캘리브레이션 다이어그램"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={px(t)}
            y1={PAD_TOP}
            x2={px(t)}
            y2={PAD_TOP + PLOT_SIZE}
            stroke="currentColor"
            strokeOpacity="0.08"
          />
          <text
            x={px(t)}
            y={PAD_TOP + PLOT_SIZE + 18}
            textAnchor="middle"
            fontSize="10"
            fill="currentColor"
            opacity="0.55"
          >
            {(t * 100).toFixed(0)}%
          </text>
          <line
            x1={PAD_LEFT}
            y1={py(t)}
            x2={PAD_LEFT + PLOT_SIZE}
            y2={py(t)}
            stroke="currentColor"
            strokeOpacity="0.08"
          />
          <text
            x={PAD_LEFT - 7}
            y={py(t) + 4}
            textAnchor="end"
            fontSize="10"
            fill="currentColor"
            opacity="0.55"
          >
            {(t * 100).toFixed(0)}%
          </text>
        </g>
      ))}

      {/* 완벽 보정 대각선 */}
      <line
        x1={px(CALIBRATION_AXIS_MIN)}
        y1={py(CALIBRATION_AXIS_MIN)}
        x2={px(CALIBRATION_AXIS_MAX)}
        y2={py(CALIBRATION_AXIS_MAX)}
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeDasharray="4 4"
      />
      <text x={px(0.91)} y={py(0.88)} fontSize="9" fill="currentColor" opacity="0.35">
        완벽 보정
      </text>

      {/* 동전 50% 기준선 */}
      <line
        x1={px(CALIBRATION_AXIS_MIN)}
        y1={py(0.5)}
        x2={px(CALIBRATION_AXIS_MAX)}
        y2={py(0.5)}
        stroke="currentColor"
        strokeOpacity="0.08"
      />

      {buckets.map((b) => {
        const cx = px(b.avgConf);
        const cy = py(b.hitRate);
        const r = Math.max(5, Math.min(16, Math.sqrt(b.n) * 3.5));
        const small = b.n < SMALL_SAMPLE_N;
        const colVar = small ? neutral[400] : 'var(--color-brand-500)';
        return (
          <g key={b.lower}>
            <line
              x1={cx}
              y1={py(Math.min(1, b.hitRate + b.ci95Half))}
              x2={cx}
              y2={py(Math.max(0, b.hitRate - b.ci95Half))}
              style={{ stroke: colVar }}
              strokeWidth="1.5"
              opacity="0.35"
            />
            <circle cx={cx} cy={cy} r={r} style={{ fill: colVar }} fillOpacity="0.8" />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fontSize="10"
              fontWeight="bold"
              fill="white"
            >
              {b.n}
            </text>
          </g>
        );
      })}

      <text
        x={PAD_LEFT + PLOT_SIZE / 2}
        y={VH - 5}
        textAnchor="middle"
        fontSize="11"
        fill="currentColor"
        opacity="0.6"
      >
        AI 신뢰도 (confidence)
      </text>
      <text
        x={12}
        y={PAD_TOP + PLOT_SIZE / 2}
        textAnchor="middle"
        fontSize="11"
        fill="currentColor"
        opacity="0.6"
        transform={`rotate(-90, 12, ${PAD_TOP + PLOT_SIZE / 2})`}
      >
        실제 적중률
      </text>
    </svg>
  );
}

// ── 페이지 ─────────────────────────────────────────────────────
export default async function AccuracyPage() {
  const supabase = await createClient();

  // eslint-disable-next-line react-hooks/purity -- Server Component request-scoped Date.now() 의도된 동작
  const fallbackWindowStart = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const FALLBACK_TREND_DAYS = 30;

  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  const [resultR, versionHistoryResultR, pollResultR, completedGamesResultR, predForPollR, teamRowsR, matchupDataR, biasRowsR, fallbackResultR, factorResultR] = await Promise.allSettled([
    supabase
      .from('predictions')
      .select('confidence, is_correct, verified_at, scoring_rule, model_version, reasoning->homeWinProb')
      .match(CURRENT_MODEL_FILTER)
      .eq('prediction_type', 'pre_game')
      .not('verified_at', 'is', null)
      .not('is_correct', 'is', null)
      .order('verified_at', { ascending: true }),
    // 버전 히스토리 테이블(ModelVersionHistory) 전용 — CURRENT_MODEL_FILTER(scoring_rule=v1.8)를
    // 걸지 않음. `rows`(위 쿼리)는 baseline 정합 위해 v1.8만 담아 v1.5/v1.6/v1.7-revert/
    // v1.8-credit-fail 실측 데이터(DB 확인 n=16/46/34/25)가 항상 제외돼 Version History
    // 표가 과거 버전을 영구히 "수집 중"으로 오표시했음 (silent drift, review-code heavy 감사).
    supabase
      .from('predictions')
      .select('confidence, is_correct, verified_at, scoring_rule, model_version, reasoning->homeWinProb')
      .eq('prediction_type', 'pre_game')
      .not('verified_at', 'is', null)
      .not('is_correct', 'is', null)
      .order('verified_at', { ascending: true }),
    supabase.from('pick_poll_events').select('game_id, pick'),
    // cycle 4333: final 경기 2826행 → 단일 select 는 1000행 상한에서 잘려 커뮤니티 투표 경기
    // 대부분의 결과를 못 찾음. 페이지 조회.
    selectAllPages((from, to) =>
      supabase
        .from('games')
        .select('id, home_score, away_score')
        .eq('status', 'final')
        .not('home_score', 'is', null)
        .not('away_score', 'is', null)
        .order('id', { ascending: true })
        .range(from, to),
    ),
    supabase
      .from('predictions')
      .select('game_id, is_correct')
      .match(CURRENT_MODEL_FILTER)
      .eq('prediction_type', 'pre_game')
      .not('is_correct', 'is', null),
    buildAllTeamAccuracy(),
    buildMatchupData(),
    buildTeamBiasAnalysis(),
    supabase
      .from('predictions')
      .select('model_version, predicted_at')
      .in('prediction_type', ['pre_game', 'post_game'])
      .gte('predicted_at', fallbackWindowStart)
      .order('predicted_at', { ascending: false }),
    supabase
      .from('predictions')
      .select('factors, is_correct, home_win_prob')
      .eq('prediction_type', 'pre_game')
      .eq('scoring_rule', CURRENT_SCORING_RULE)
      .not('is_correct', 'is', null)
      .not('factors', 'is', null)
      .not('home_win_prob', 'is', null),
  ]);
  const result = resultR.status === 'fulfilled' ? resultR.value : captureFallback(resultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'main' });
  const versionHistoryResult = versionHistoryResultR.status === 'fulfilled' ? versionHistoryResultR.value : captureFallback(versionHistoryResultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'versionHistory' });
  const pollResult = pollResultR.status === 'fulfilled' ? pollResultR.value : captureFallback(pollResultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'pickPoll' });
  const completedGamesResult = completedGamesResultR.status === 'fulfilled' ? completedGamesResultR.value : captureFallback(completedGamesResultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'completedGames' });
  const predForPoll = predForPollR.status === 'fulfilled' ? predForPollR.value : captureFallback(predForPollR.reason, { data: null, error: null }, { route: '/accuracy', source: 'predForPoll' });
  const teamRowsResult = teamRowsR.status === 'fulfilled' ? teamRowsR.value : captureFallback(teamRowsR.reason, { rows: [], degraded: true } as Awaited<ReturnType<typeof buildAllTeamAccuracy>>, {
    route: '/accuracy',
    source: 'buildAllTeamAccuracy',
  });
  const teamRows = teamRowsResult.rows;
  const matchupDataResult = matchupDataR.status === 'fulfilled' ? matchupDataR.value : captureFallback(matchupDataR.reason, { matchups: [], homeAway: [], degraded: true } as Awaited<ReturnType<typeof buildMatchupData>>, {
    route: '/accuracy',
    source: 'buildMatchupData',
  });
  const matchupData = matchupDataResult;
  const biasRowsResult = biasRowsR.status === 'fulfilled' ? biasRowsR.value : captureFallback(biasRowsR.reason, { rows: [], degraded: true } as Awaited<ReturnType<typeof buildTeamBiasAnalysis>>, {
    route: '/accuracy',
    source: 'buildTeamBiasAnalysis',
  });
  const biasRows = biasRowsResult.rows;
  const fallbackResult = fallbackResultR.status === 'fulfilled' ? fallbackResultR.value : captureFallback(fallbackResultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'fallback' });
  const factorResult = factorResultR.status === 'fulfilled' ? factorResultR.value : captureFallback(factorResultR.reason, { data: null, error: null }, { route: '/accuracy', source: 'factor' });

  const dbDegraded = teamRowsResult.degraded || matchupDataResult.degraded || biasRowsResult.degraded || [resultR, versionHistoryResultR, pollResultR, completedGamesResultR, predForPollR, teamRowsR, matchupDataR, biasRowsR, fallbackResultR, factorResultR].some(
    (r) => r !== null && r.status === 'rejected',
  );

  const { data: pollData } = assertSelectOk(pollResult, 'AccuracyPage pickPoll');
  const { data: completedGamesData } = assertSelectOk(completedGamesResult, 'AccuracyPage completedGames');
  const { data: predForPollData } = assertSelectOk(predForPoll, 'AccuracyPage predForPoll');

  const communityStats = computeCommunityVsAI(
    (pollData ?? []) as Array<{ game_id: number; pick: string }>,
    (completedGamesData ?? []) as Array<{ id: number; home_score: number | null; away_score: number | null }>,
    (predForPollData ?? []) as Array<{ game_id: number; is_correct: boolean | null }>,
  );

  const { data } = assertSelectOk(result, 'AccuracyPage');
  const rows = (data ?? []) as PredRow[];

  const { data: versionHistoryData } = assertSelectOk(versionHistoryResult, 'AccuracyPage versionHistory');
  const versionHistoryRows = (versionHistoryData ?? []) as PredRow[];

  const { data: fallbackData } = assertSelectOk(fallbackResult, 'AccuracyPage fallback');
  const fallbackRows = (fallbackData ?? []) as FallbackStatsRow[];
  const fallbackStats = buildFallbackStats(fallbackRows);
  const fallbackTrend = buildFallbackDailyTrend(fallbackRows, FALLBACK_TREND_DAYS);
  const n = rows.length;
  const correct = rows.filter((r) => r.is_correct).length;
  const overallAcc = n > 0 ? correct / n : 0;
  const brier = brierScore(rows);
  const gap = calibrationGap(rows);
  const buckets = bucketize(rows);
  const weekly = buildWeeklyTrend(rows);
  // BrierTrendChart 가 v1.5/v1.6/v1.7-revert 색상 라인(SR_COLOR_MAP)까지 정의해두고도
  // `rows`(v1.8만)를 받으면 과거 era 데이터가 전혀 없어 'all'/CURRENT_SCORING_RULE 라인만
  // 그려짐 — 아래 heatmap 과 동일 root cause (silent drift, review-code heavy 감사 cycle 2670).
  const brierTrend = buildBrierTrend(versionHistoryRows);
  // scoring_rule cohort 비교 목적 — versionHistoryRows(unfiltered, 전 era 포함) 사용.
  // `rows`(CURRENT_MODEL_FILTER=v1.8만)를 쓰면 v1.5/v1.6/v1.7-revert/v1.8-credit-fail
  // 행이 영구히 n=0 이 돼 cohort 비교 기능이 구조적으로 죽어있었음 (silent drift, review-code
  // heavy 감사 cycle 2670) — buildVersionHistory 가 이미 겪은 동일 패턴(line 277 주석 참조).
  const scoringRuleDayHeatmap = buildScoringRuleDayHeatmap(versionHistoryRows);
  const rollingAccuracy = buildRollingAccuracy(rows);
  const winnerProbBuckets = buildWinnerProbBuckets(rows);
  const cohortWeekHeatmap = buildScoringRuleWeekHeatmap(versionHistoryRows);
  const dow = buildDayOfWeek(rows);
  const recentForm = buildRecentForm(rows);
  const confidenceTiers = buildConfidenceTiers(rows);
  const versionHistory = buildVersionHistory(versionHistoryRows);
  const v18SubCohort = buildV18SubCohort(rows);

  const lastUpdated = rows.length > 0 ? rows[rows.length - 1].verified_at : null;
  const standingsAvailable = biasRows.some((r) => r.actualWinPct != null);

  const { data: factorData } = assertSelectOk(factorResult, 'AccuracyPage factor');
  const factorAccuracyRows = buildFactorAccuracy(
    ((factorData ?? []) as FactorPredRow[])
  );

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Breadcrumb items={[{ label: 'AI 적중 기록' }]} className="mb-2" />

      {dbDegraded && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          일시적인 서비스 장애로 일부 정보가 표시되지 않을 수 있습니다. 잠시 후 다시 시도해주세요.
        </div>
      )}

      <header className="bg-gradient-to-r from-brand-800 to-brand-700 rounded-2xl p-6 md:p-8 text-white space-y-1">
        <h1 className="text-2xl font-bold">AI 적중 기록</h1>
        <p className="text-sm text-white/70">
          MoneyBall Score AI가 얼마나 정확한지 솔직하게 공개합니다. 현재 모델 버전의 검증 완료 예측 기준(이전 버전 예측 제외).
        </p>
        {lastUpdated && (
          <p className="text-xs text-white/50">
            최종 업데이트:{' '}
            {new Date(lastUpdated).toLocaleDateString('ko-KR', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>
        )}
      </header>

      <TableOfContents items={TOC_ITEMS} />

      {/* 주요 지표 카드 */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="검증 완료" value={n.toString()} sub="경기" />
        <StatCard
          label="전체 적중률"
          value={`${(overallAcc * 100).toFixed(1)}%`}
          sub={`${correct}/${n} 적중`}
          accent={overallAcc >= ACCURACY_BASELINE && n >= SMALL_SAMPLE_N}
        />
        <StatCard
          label="Brier Score"
          value={brier.toFixed(3)}
          sub="낮을수록 좋음 (동전=0.25)"
        />
        <StatCard
          label="보정 오차"
          value={`${gap >= 0 ? '+' : ''}${(gap * 100).toFixed(1)}%p`}
          sub={
            Math.abs(gap) < BRIER_CALIBRATION_OK_GAP ? '잘 보정됨' : gap > 0 ? '과신 경향' : '저신 경향'
          }
        />
      </section>

      {fallbackStats.total > 0 && fallbackStats.fallback > 0 && (
        <section className="bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-700/40 rounded-xl p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <h2 className="text-sm font-bold text-amber-900 dark:text-amber-100">
              최근 30일 AI 토론 사용률
            </h2>
            <span className="text-xs text-amber-700 dark:text-amber-200/80">
              {fallbackStats.llmActive}/{fallbackStats.total} AI 추론 활성 ({((1 - fallbackStats.fallbackRate) * 100).toFixed(0)}%)
            </span>
          </div>
          <p className="text-xs text-amber-800/80 dark:text-amber-100/70 leading-relaxed">
            나머지 {fallbackStats.fallback}건은 정량 모델만 사용했습니다 (AI 토론·사후분석 미적용).
            보통 API 한도·일시 장애 영향이며, 적중 기록은 AI 토론이 적용된 예측만 사용합니다.
          </p>
          <FallbackTrendChart trend={fallbackTrend} />
          {fallbackStats.latestFallbackAt && (
            <p className="text-2xs text-amber-700/70 dark:text-amber-200/60 font-mono">
              최근 정량 fallback:{' '}
              {new Date(fallbackStats.latestFallbackAt).toLocaleString('ko-KR', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: KST_TIMEZONE,
              })}{' '}
              KST
            </p>
          )}
        </section>
      )}

      {/* 커뮤니티 vs AI 대결 */}
      {communityStats.communityGames >= MIN_POLL_TOTAL && (
        <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold">커뮤니티 vs AI 대결</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {MIN_POLL_TOTAL}명 이상 참여한 경기 기준 — 커뮤니티 다수결 vs AI 예측 정확도 비교
            </p>
          </div>
          {(() => {
            const commWins =
              communityStats.communityAccuracy !== null &&
              communityStats.aiAccuracyWithPoll !== null &&
              communityStats.communityAccuracy > communityStats.aiAccuracyWithPoll;
            const aiWins =
              communityStats.communityAccuracy !== null &&
              communityStats.aiAccuracyWithPoll !== null &&
              communityStats.aiAccuracyWithPoll > communityStats.communityAccuracy;
            return (
              <div className="grid grid-cols-2 gap-4">
                <div className={`rounded-lg p-4 text-center ${commWins ? 'bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700' : 'bg-gray-50 dark:bg-[var(--color-surface)]'}`}>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    {commWins && '🏆 '}커뮤니티 정답률
                  </p>
                  <p
                    className={`text-2xl font-bold font-mono ${
                      communityStats.communityAccuracy !== null && communityStats.communityAccuracy >= 0.5
                        ? 'text-brand-500'
                        : 'text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {communityStats.communityAccuracy !== null
                      ? `${(communityStats.communityAccuracy * 100).toFixed(1)}%`
                      : '—'}
                  </p>
                  <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
                    {communityStats.communityCorrect}/{communityStats.communityGames} 적중
                  </p>
                </div>
                <div className={`rounded-lg p-4 text-center ${aiWins ? 'bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800' : 'bg-gray-50 dark:bg-[var(--color-surface)]'}`}>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    {aiWins && '🏆 '}AI 정답률 (같은 경기)
                  </p>
                  <p
                    className={`text-2xl font-bold font-mono ${
                      communityStats.aiGamesWithPoll > 0 && communityStats.aiGamesWithPoll < SMALL_SAMPLE_N
                        ? 'text-gray-400 dark:text-gray-500'
                        : communityStats.aiAccuracyWithPoll !== null && communityStats.aiAccuracyWithPoll >= 0.5
                          ? 'text-brand-500'
                          : 'text-gray-700 dark:text-gray-300'
                    }`}
                    title={
                      communityStats.aiGamesWithPoll > 0 && communityStats.aiGamesWithPoll < SMALL_SAMPLE_N
                        ? `검증된 경기가 ${communityStats.aiGamesWithPoll}경기뿐이라 참고용입니다 (${SMALL_SAMPLE_N}경기 이상부터 신뢰 가능)`
                        : undefined
                    }
                  >
                    {communityStats.aiAccuracyWithPoll !== null
                      ? `${(communityStats.aiAccuracyWithPoll * 100).toFixed(1)}%`
                      : '—'}
                  </p>
                  <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
                    {communityStats.aiGamesWithPoll > 0
                      ? `${communityStats.aiCorrectWithPoll}/${communityStats.aiGamesWithPoll} 적중${
                          communityStats.aiGamesWithPoll < SMALL_SAMPLE_N ? ` · 참고용(${SMALL_SAMPLE_N}경기 미만)` : ''
                        }`
                      : '예측 없음'}
                  </p>
                </div>
              </div>
            );
          })()}
          {communityStats.communityAccuracy !== null && communityStats.aiAccuracyWithPoll !== null && (
            <p className="text-xs text-center text-gray-400 dark:text-gray-500">
              {communityStats.communityAccuracy > communityStats.aiAccuracyWithPoll
                ? `커뮤니티가 AI보다 ${((communityStats.communityAccuracy - communityStats.aiAccuracyWithPoll) * 100).toFixed(1)}%p 앞섭니다`
                : communityStats.communityAccuracy < communityStats.aiAccuracyWithPoll
                  ? `AI가 커뮤니티보다 ${((communityStats.aiAccuracyWithPoll - communityStats.communityAccuracy) * 100).toFixed(1)}%p 앞섭니다`
                  : '커뮤니티와 AI가 동률입니다'}
            </p>
          )}
        </section>
      )}

      {/* 최근 예측 폼 */}
      {recentForm.total >= SMALL_SAMPLE_N && (
        <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold">최근 예측 폼</h2>
            <div className="flex items-center gap-2 text-sm flex-wrap">
              <span
                className={
                  recentForm.total > 0 && recentForm.hits / recentForm.total >= overallAcc
                    ? 'text-brand-600 dark:text-brand-400 font-semibold'
                    : 'text-error font-semibold'
                }
              >
                최근 {recentForm.total}경기 {recentForm.hits}적중 (
                {Math.round((recentForm.hits / recentForm.total) * 100)}%)
              </span>
              <span className="text-gray-400 dark:text-gray-500">vs 전체 {Math.round(overallAcc * 100)}%</span>
              {recentForm.trend !== 'flat' && (
                <span
                  className={
                    recentForm.trend === 'up'
                      ? 'text-brand-600 dark:text-brand-400 font-medium'
                      : 'text-error font-medium'
                  }
                >
                  {recentForm.trend === 'up' ? '▲ 상승 중' : '▼ 하락 중'}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5" role="list" aria-label="최근 예측 결과">
            {recentForm.dots.map((hit, i) => (
              <span
                key={i}
                role="listitem"
                aria-label={hit ? '적중' : '실패'}
                title={hit ? '적중' : '실패'}
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold select-none ${
                  hit
                    ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                    : 'bg-error/10 text-error'
                }`}
              >
                {hit ? '●' : '×'}
              </span>
            ))}
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500">
            검증 완료된 최근 {recentForm.total}경기 순서. 왼쪽이 이전, 오른쪽이 최신.
          </p>
        </section>
      )}

      {/* 캘리브레이션 다이어그램 */}
      <section id="calibration" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
        <div>
          <h2 className="text-lg font-bold">신뢰도 vs 실제 적중률</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            AI가 60% 확신으로 예측하면 실제로 60%를 맞히는가? 대각선에 가까울수록 잘 보정된 AI입니다.
            원 크기 ∝ 예측 건수. 세로 막대 = 95% 신뢰구간.
          </p>
        </div>
        {n === 0 ? (
          <p className="text-gray-400 dark:text-gray-500 text-sm py-8 text-center">
            아직 검증된 예측이 없습니다.
          </p>
        ) : (
          <CalibrationChart buckets={buckets} />
        )}
      </section>

      {/* rolling accuracy 추세 */}
      {rollingAccuracy.some((p) => p.windowAccuracy !== null) && (
        <section
          id="rolling-accuracy"
          className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold">{ROLLING_ACCURACY_WINDOW_DAYS}일 rolling 적중률 추세</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              최근 {ROLLING_ACCURACY_TOTAL_DAYS}일, window={ROLLING_ACCURACY_WINDOW_DAYS}일
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            각 날짜의 직전 {ROLLING_ACCURACY_WINDOW_DAYS}일 평균 적중률입니다. 한두 경기 운에 흔들리지 않고 모델의 실제
            추세를 보여줍니다. 50% 기준선보다 위에 있으면 모델이 동전 던지기보다 낫다는 뜻입니다.
          </p>
          <RollingAccuracyChart data={rollingAccuracy} />
        </section>
      )}

      {/* winner prob bucket × 실제 적중률 (calibration evidence) */}
      {winnerProbBuckets.some((b) => b.n >= MIN_TEAM_PREDICTIONS) && (
        <section
          id="winner-prob-bucket"
          className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold">예측 확률 구간별 실제 적중률</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              예측 = 실제 가까울수록 잘 보정
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            AI 가 50–60% 라고 한 경기는 실제 몇 %를 맞혔는지 비교합니다.
            예측 구간 평균과 실제 적중률이 가까울수록 잘 보정된 모델입니다.
            과신 (예측 &gt; 실제 + 5%p) 구간은 주황색으로 표시됩니다.
          </p>
          <WinnerProbBucketChart data={winnerProbBuckets} />
        </section>
      )}

      {/* scoring_rule × 주차 (최근 4주) cohort 비교 */}
      {cohortWeekHeatmap.some((c) => c.n >= MIN_TEAM_PREDICTIONS) && (
        <section
          id="cohort-comparison"
          className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold">cohort × 주차 비교</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              최근 4주
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            scoring_rule (모델 가중치 버전) × 주차 적중률 매트릭스 — 어느 가중치가
            최근 주차에서 안정적인지 비교합니다. 요일 축 heatmap 의 시간 축 자매 view.
          </p>
          <CohortComparisonHeatmap data={cohortWeekHeatmap} />
        </section>
      )}

      {/* Brier 추세 (scoring_rule 진화 + 주차별) */}
      {countBrierTrendWeeks(brierTrend) >= 3 && (
        <section
          id="brier-trend"
          className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold">Brier 추세 (모델 진화)</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              낮을수록 정확. {BRIER_BASELINE} = baseline
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            scoring_rule 별 주차 Brier — {PRODUCTION_ERA_HISTORY.join(" → ")} 진화 추세 시각화.
          </p>
          <BrierTrendChart data={brierTrend} />
        </section>
      )}

      {scoringRuleDayHeatmap.some((c) => c.n > 0) && versionHistoryRows.length >= 10 && (
        <section
          id="scoring-rule-day-heatmap"
          className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold">요일별 scoring_rule cohort</h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              3경기 미만 = 참고용(회색)
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            요일별 scoring rule 코호트 × 적중률 매트릭스.
          </p>
          <ScoringRuleDayHeatmap data={scoringRuleDayHeatmap} />
        </section>
      )}

      {/* 주별 트렌드 */}
      {weekly.length > 0 && (
        <section id="weekly" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <h2 className="text-lg font-bold">주별 적중률 트렌드</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-[var(--color-border)]">
                  <th className="py-2 pr-4 font-medium">주차</th>
                  <th className="py-2 pr-4 font-medium text-right">예측</th>
                  <th className="py-2 pr-4 font-medium text-right">적중</th>
                  <th className="py-2 font-medium text-right">적중률</th>
                </tr>
              </thead>
              <tbody>
                {weekly.map((w) => (
                  <tr
                    key={w.weekLabel}
                    className="border-b border-gray-200 dark:border-[var(--color-border)]"
                  >
                    <td className="py-2 pr-4">{w.weekLabel}</td>
                    <td className="py-2 pr-4 text-right font-mono">{w.n}</td>
                    <td className="py-2 pr-4 text-right font-mono">{w.hits}</td>
                    <td
                      className={`py-2 text-right font-mono font-semibold ${w.accuracy !== null && w.accuracy >= 0.5 ? 'text-brand-500' : w.accuracy !== null && w.accuracy < 0.5 ? 'text-red-600 dark:text-red-400' : ''}`}
                    >
                      {w.accuracy !== null
                        ? `${(w.accuracy * 100).toFixed(1)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 요일별 적중률 */}
      {dow.some((d) => d.n > 0) && (
        <section id="weekday" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div>
            <h2 className="text-lg font-bold">요일별 적중률</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              KST 기준. 요일에 따라 예측 난이도가 다를 수 있습니다. 막대 높이 ∝ 적중률.
              일요일은 과적합 방지를 위해 AI 신뢰도 상한 {Math.round(SUNDAY_CAP_CONFIDENCE * 100)}%를 적용합니다.
            </p>
          </div>
          <div className="overflow-x-auto">
          <div className="grid grid-cols-7 gap-2 mt-2 min-w-[336px] sm:min-w-[360px]">
            {dow.map((d) => {
              const acc = d.accuracy;
              const barH = acc !== null ? Math.round(acc * 100) : 0;
              const colorClass =
                acc === null
                  ? 'bg-gray-200 dark:bg-gray-700'
                  : acc >= ACCURACY_OK_RATE
                    ? 'bg-brand-500'
                    : acc >= ACCURACY_WARN_RATE
                      ? 'bg-neutral-400'
                      : 'bg-red-400 dark:bg-red-500';
              return (
                <div key={d.day} className="flex flex-col items-center gap-1">
                  <span className="text-2xs font-medium text-gray-500 dark:text-gray-400">
                    {d.dayLabel}
                  </span>
                  {d.day === 0 && (
                    <span className="text-3xs leading-none bg-warning/15 text-warning rounded px-0.5 py-0.5 whitespace-nowrap">
                      상한 {Math.round(SUNDAY_CAP_CONFIDENCE * 100)}%
                    </span>
                  )}
                  <span
                    className={`text-sm font-bold font-mono ${
                      acc !== null && acc >= ACCURACY_BASELINE
                        ? 'text-brand-500'
                        : acc !== null && acc < ACCURACY_WEAK_RATE
                          ? 'text-red-600 dark:text-red-400'
                          : ''
                    }`}
                  >
                    {acc !== null ? `${(acc * 100).toFixed(0)}%` : '—'}
                  </span>
                  <div className="relative w-full h-20 flex flex-col justify-end rounded-sm overflow-hidden bg-gray-100 dark:bg-[var(--color-border)]">
                    {/* 50% 기준선 */}
                    <div
                      className="absolute inset-x-0 border-t border-dashed border-gray-400/50 dark:border-gray-500/50 z-10"
                      style={{ bottom: '50%' }}
                    />
                    <div
                      className={`w-full rounded-sm ${colorClass}`}
                      style={{ height: `${barH}%` }}
                    />
                  </div>
                  <span className="text-2xs text-gray-400 dark:text-gray-500">
                    {d.n > 0 ? `${d.hits}/${d.n}` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
          </div>
          <div className="flex gap-4 text-2xs text-gray-400 dark:text-gray-500 pt-1">
            <span className="flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded-sm bg-brand-500" />
              ≥55%
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded-sm bg-neutral-400" />
              45~54%
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded-sm bg-red-400 dark:bg-red-500" />
              {'<'}45%
            </span>
            <span className="ml-auto flex items-center gap-1">
              <span className="inline-block w-3 border-t border-dashed border-gray-400/70" />
              50% 기준선
            </span>
          </div>
        </section>
      )}

      {/* AI 확신도별 분석 */}
      {n >= SMALL_SAMPLE_N && (
        <section id="confidence" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold">AI 확신도별 분석</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              AI가 스스로 매긴 확신도 구간별 실제 적중률. 확신이 높을수록 맞아야 잘 보정된 모델.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {(confidenceTiers as ConfidenceTier[]).map((tier) => {
              const pct = tier.accuracy !== null ? Math.round(tier.accuracy * 100) : null;
              const ciPct = tier.n > 0 ? Math.round(tier.ci95Half * 100) : null;
              const isInverted =
                tier.label === '보통 확신' &&
                isConfidenceTierInverted(confidenceTiers[0], tier);
              return (
                <div
                  key={tier.label}
                  className={`rounded-lg border p-3 space-y-1 text-center ${
                    isInverted
                      ? 'border-warning bg-warning/10'
                      : 'border-gray-200 dark:border-[var(--color-border)]'
                  }`}
                >
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{tier.label}</p>
                  <p className="text-2xs text-gray-400 dark:text-gray-500">{tier.range}</p>
                  {pct !== null ? (
                    <>
                      <p
                        className={`text-2xl font-bold ${
                          isInverted
                            ? 'text-warning'
                            : pct >= ACCURACY_OK_PCT
                            ? 'text-brand-600 dark:text-brand-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {pct}%
                      </p>
                      {ciPct !== null && tier.n < STATS_RELIABLE_MIN_N && (
                        <p className="text-2xs text-gray-400 dark:text-gray-500">±{ciPct}% CI</p>
                      )}
                    </>
                  ) : (
                    <p className="text-2xl font-bold text-gray-300 dark:text-gray-600">—</p>
                  )}
                  <p className="text-2xs text-gray-400 dark:text-gray-500">
                    {tier.n > 0 ? `${tier.hits}/${tier.n}` : '데이터 없음'}
                  </p>
                  {isInverted && (
                    <p className="text-2xs text-warning font-semibold">
                      역전 패턴 ⚠
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {(() => {
            const low = confidenceTiers[0];
            const mid = confidenceTiers[1];
            const isInverted = isConfidenceTierInverted(low, mid);
            return isInverted ? (
              <p className="text-xs text-warning bg-warning/15 rounded-lg px-3 py-2">
                보통 확신 예측이 낮은 확신보다 적중률이 낮습니다. AI가 중간 구간에서 과보수하거나
                어려운 경기를 중간 확신으로 표현하는 패턴입니다.
              </p>
            ) : null;
          })()}
        </section>
      )}

      {/* AI 모델 버전별 성과 */}
      {versionHistory.some((v) => v.n > 0) && (
        <section id="versions" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div>
            <h2 className="text-lg font-bold">AI 모델 버전별 성과</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              가중치 버전별 예측 정확도. 실패에서 배우고 개선하는 AI 진화 기록.
            </p>
          </div>
          <ModelVersionHistory versions={versionHistory} />
        </section>
      )}

      {/* CURRENT_SCORING_RULE 세부 분석 — AI 토론 활성 vs 정량 fallback */}
      {v18SubCohort.total > 0 && (
        <V18SubCohortPanel stats={v18SubCohort} />
      )}

      {/* 팀별 성과 */}
      {teamRows.length > 0 && (
        <section id="teams" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div>
            <h2 className="text-lg font-bold">팀별 예측 성과</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              경기 관련 팀 기준. 홈/원정 구분 없이 집계. N &lt; {MIN_TEAM_PREDICTIONS} 팀은 샘플 부족 표시.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-[var(--color-border)]">
                  <th className="py-2 pr-4 font-medium">팀</th>
                  <th className="py-2 pr-4 font-medium text-right">예측</th>
                  <th className="py-2 pr-4 font-medium text-right">적중</th>
                  <th className="py-2 font-medium text-right">적중률</th>
                </tr>
              </thead>
              <tbody>
                {teamRows.map((t) => {
                    const isOutlier =
                      t.accuracyRate !== null &&
                      t.verifiedN >= MIN_TEAM_PREDICTIONS &&
                      overallAcc - t.accuracyRate > ACC_OUTLIER_GAP;
                    return (
                      <tr
                        key={t.teamCode}
                        className={`border-b border-gray-200 dark:border-[var(--color-border)] ${
                          isOutlier ? 'bg-warning/10' : ''
                        }`}
                      >
                        <td className="py-2 pr-4 font-medium whitespace-nowrap">
                          {shortTeamName(t.teamCode)}
                          {isOutlier && (
                            <span className="ml-1.5 text-2xs bg-warning/15 text-warning rounded px-1 py-0.5">
                              이상치
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono">{t.verifiedN}</td>
                        <td className="py-2 pr-4 text-right font-mono">{t.correctN}</td>
                        <td
                          className={`py-2 text-right font-mono font-semibold ${
                            t.accuracyRate !== null && t.accuracyRate >= 0.5
                              ? 'text-brand-500'
                              : isOutlier
                                ? 'text-warning'
                                : t.accuracyRate !== null && t.accuracyRate < 0.5 && t.verifiedN >= MIN_TEAM_PREDICTIONS
                                  ? 'text-red-400'
                                  : ''
                          }`}
                        >
                          {t.verifiedN < MIN_TEAM_PREDICTIONS
                            ? '(샘플 부족)'
                            : t.accuracyRate !== null
                              ? `${(t.accuracyRate * 100).toFixed(1)}%`
                              : '—'}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 팀별 예측 편향 분석 */}
      {biasRows.length > 0 && (
        <section id="bias" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div>
            <h2 className="text-lg font-bold">팀별 예측 편향 분석</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              모델이 특정 팀의 승리를 실제 승률 대비 얼마나 과잉/과소 예측하는지 보여줍니다.
              편향 갭이 큰 팀은 모델 진단 참고 지표입니다.
            </p>
          </div>
          <TeamBiasTable rows={biasRows} standingsAvailable={standingsAvailable} />
        </section>
      )}

      {/* 상대팀별 AI 강약 분석 */}
      {matchupData.matchups.length > 0 && (
        <section id="matchup" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold">팀별 상대 강약 분석</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              각 팀 경기에서 AI가 어떤 상대팀을 만날 때 잘 맞추고 못 맞추는지 분석합니다.
              경기 수가 적은(5경기 미만) 결과는 연하게 표시됩니다. 홈/원정 적중률은 각 경기 수와 함께 표시합니다.
            </p>
          </div>
          <TeamMatchupCards
            matchups={matchupData.matchups}
            homeAway={matchupData.homeAway}
            teamAccuracy={teamRows}
          />
        </section>
      )}

      {/* 팩터별 적중률 */}
      {factorAccuracyRows.length > 0 && (
        <section id="factor-accuracy" className="scroll-mt-20 bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
          <div>
            <h2 className="text-lg font-bold">팩터별 적중률</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {KBO_FACTOR_COUNT}개 세이버메트릭스 팩터가 각각 경기 결과를 얼마나 잘 예측했는지 분석합니다.
              팩터 값이 특정 팀을 유리하다고 판단했을 때, 그 팀이 실제로 이긴 비율입니다.
            </p>
          </div>
          <FactorAccuracyTable rows={factorAccuracyRows} overallN={n} overallAcc={overallAcc} />
        </section>
      )}

      {/* 면책 고지 */}
      <footer className="text-xs text-gray-400 dark:text-gray-500 space-y-1 border-t border-gray-200 dark:border-[var(--color-border)] pt-4">
        <p>• 이 페이지의 모든 데이터는 실제 KBO 경기 결과를 기준으로 자동 집계됩니다.</p>
        <p>
          • 현재 운영 중인 AI 에이전트 토론 시스템 ({DEBATE_VERSION_PREGAME})
          기준. 시스템 업그레이드 시 집계 기준이 변경될 수 있습니다.
        </p>
        <p>• 예측은 정보 제공 목적이며, 베팅에 사용하지 마세요.</p>
      </footer>
    </main>
  );
}

function FallbackTrendChart({ trend }: { trend: FallbackDailyBucket[] }) {
  const maxTotal = trend.reduce((m, b) => Math.max(m, b.total), 0);
  if (maxTotal === 0) return null;
  const CHART_H = 80;
  return (
    <div className="space-y-1">
      <div className="overflow-x-auto">
        <div
          className="flex items-end gap-[2px] min-w-[300px]"
          style={{ height: CHART_H + 14 }}
          role="img"
          aria-label="최근 30일 AI 토론 사용 vs 정량 fallback 일별 분포"
        >
          {trend.map((b) => {
            const activeH = b.total > 0 ? (b.llmActive / maxTotal) * CHART_H : 0;
            const fallbackH = b.total > 0 ? (b.fallback / maxTotal) * CHART_H : 0;
            const showLabel = b.dateISO.endsWith('-01') || b.dateISO.endsWith('-15');
            const tooltip = `${b.dateLabel}: 토론 ${b.llmActive} / fallback ${b.fallback}`;
            return (
              <div
                key={b.dateISO}
                className="flex-1 flex flex-col items-center justify-end min-w-[6px]"
                title={tooltip}
              >
                <div
                  className="w-full flex flex-col justify-end"
                  style={{ height: CHART_H }}
                >
                  {fallbackH > 0 && (
                    <div
                      className="w-full bg-amber-500 dark:bg-amber-400 rounded-t-sm"
                      style={{ height: `${fallbackH}px` }}
                    />
                  )}
                  {activeH > 0 && (
                    <div
                      className={`w-full bg-brand-500 ${fallbackH === 0 ? 'rounded-t-sm' : ''}`}
                      style={{ height: `${activeH}px` }}
                    />
                  )}
                  {b.total === 0 && (
                    <div className="w-full h-[2px] bg-amber-200/40 dark:bg-amber-700/30 mt-auto" />
                  )}
                </div>
                <span className="text-3xs text-amber-700/60 dark:text-amber-200/50 mt-1 h-3">
                  {showLabel ? b.dateLabel : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex gap-3 text-2xs text-amber-700/70 dark:text-amber-200/60 pt-1">
        <span className="flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-brand-500" />
          AI 토론 활성
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-500 dark:bg-amber-400" />
          정량 fallback
        </span>
        <span className="flex items-center gap-1 opacity-70">
          <span className="inline-block w-2.5 h-0.5 bg-amber-200/60 dark:bg-amber-700/40" />
          예측 없음
        </span>
      </div>
    </div>
  );
}

function V18SubCohortPanel({ stats }: { stats: V18SubCohortStats }) {
  const realDebatePct =
    stats.total > 0 ? Math.round((stats.realDebate.n / stats.total) * 100) : 0;
  const bothMeasured =
    stats.realDebate.accuracy !== null &&
    stats.fallback.accuracy !== null &&
    stats.realDebate.n >= 10 &&
    stats.fallback.n >= 10;
  const deltaPp = bothMeasured
    ? (stats.realDebate.accuracy! - stats.fallback.accuracy!) * 100
    : null;
  return (
    <section className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3">
      <div>
        <h2 className="text-lg font-bold">{CURRENT_SCORING_RULE} 세부 분석</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          {CURRENT_SCORING_RULE} 가중치 안에서 AI 토론이 실제 활성화된 예측과 API 한도로 정량 fallback 처리된
          예측을 분리. AI 토론 신뢰성을 별도 측정합니다.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SubCohortCard
          label="AI 토론 활성"
          subLabel={`model_version: ${LLM_DEBATE_VERSION} | ${LLM_POSTVIEW_VERSION}`}
          bucket={stats.realDebate}
          totalN={stats.total}
          accent="brand"
        />
        <SubCohortCard
          label="정량 fallback"
          subLabel="API 한도/장애로 LLM 비활성"
          bucket={stats.fallback}
          totalN={stats.total}
          accent="amber"
        />
      </div>
      {deltaPp !== null && (
        <p className="text-xs text-gray-600 dark:text-gray-300" data-testid="v18-subcohort-delta">
          AI 토론 활성 예측이 정량 fallback 대비{' '}
          <span className={`font-semibold ${deltaPp >= 0 ? 'text-brand-500' : 'text-red-400'}`}>
            {deltaPp >= 0 ? '+' : ''}
            {deltaPp.toFixed(1)}pp
          </span>{' '}
          {deltaPp >= 0 ? '더 정확' : '덜 정확'}합니다.
        </p>
      )}
      <p className="text-xs text-gray-400 dark:text-gray-500">
        AI 토론 사용률 = {realDebatePct}% ({stats.realDebate.n}/{stats.total}). 경기 수가 적은
        구간은 오차 범위가 넓습니다 (±15~25%p).
      </p>
    </section>
  );
}

function SubCohortCard({
  label,
  subLabel,
  bucket,
  totalN,
  accent,
}: {
  label: string;
  subLabel: string;
  bucket: { n: number; hits: number; accuracy: number | null; ci95Half: number };
  totalN: number;
  accent: 'brand' | 'amber';
}) {
  const pct = bucket.accuracy !== null ? Math.round(bucket.accuracy * 100) : null;
  const ciPct = bucket.n > 0 ? Math.round(bucket.ci95Half * 100) : null;
  const sharePct = totalN > 0 ? Math.round((bucket.n / totalN) * 100) : 0;
  const accentCls =
    accent === 'brand'
      ? 'border-brand-200 dark:border-brand-800 bg-brand-50/40 dark:bg-brand-900/10'
      : 'border-amber-200 dark:border-amber-700/40 bg-amber-50/40 dark:bg-amber-900/10';
  const valueCls =
    accent === 'brand'
      ? 'text-brand-600 dark:text-brand-400'
      : 'text-amber-700 dark:text-amber-300';
  return (
    <div className={`rounded-lg border p-4 space-y-2 ${accentCls}`}>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <p className="text-sm font-bold">{label}</p>
        <span className="text-2xs text-gray-500 dark:text-gray-400">
          {bucket.n}건 ({sharePct}%)
        </span>
      </div>
      <p className="text-2xs text-gray-400 dark:text-gray-500 font-mono">{subLabel}</p>
      {pct !== null ? (
        <div className="flex items-baseline gap-2">
          <p className={`text-3xl font-bold font-mono ${valueCls}`}>{pct}%</p>
          {ciPct !== null && bucket.n < STATS_RELIABLE_MIN_N && (
            <span className="text-2xs text-gray-400 dark:text-gray-500">±{ciPct}%p CI</span>
          )}
        </div>
      ) : (
        <p className="text-3xl font-bold font-mono text-gray-300 dark:text-gray-600">—</p>
      )}
      <p className="text-2xs text-gray-400 dark:text-gray-500">
        {bucket.n > 0 ? `${bucket.hits}/${bucket.n} 적중` : '데이터 없음'}
      </p>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p
        className={`text-3xl font-bold font-mono mt-1 ${accent ? 'text-brand-500' : ''}`}
      >
        {value}
      </p>
      {sub && (
        <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">{sub}</p>
      )}
    </div>
  );
}
