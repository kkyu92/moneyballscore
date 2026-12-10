import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { captureFallback } from "@/lib/observability/captureFallback";
import {
  assertSelectOk,
  CE_DETECT_THRESHOLD,
  CE_MIN_SAMPLES,
  classifyWinnerProb,
  KBO_FACTOR_COUNT,
  pickTierEmoji,
  KBO_SEASON_START_DATE,
  PRODUCTION_COHORT_RULES,
  SITE_URL,
  WINNER_TIER_LABEL,
  type WinnerConfidenceTier,
} from "@moneyball/shared";
import Link from "next/link";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PredictionsStatusFilter } from "@/components/predictions/PredictionsStatusFilter";
import { PredictionsSortControl } from "@/components/predictions/PredictionsSortControl";
import { PredictionsTierFilter } from "@/components/predictions/PredictionsTierFilter";
import { PredictionsMonthFilter } from "@/components/predictions/PredictionsMonthFilter";
import { PredictionsSearchBox } from "@/components/predictions/PredictionsSearchBox";
import { AccuracyHeaderCard } from "@/components/predictions/AccuracyHeaderCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { accuracyRateColorClass } from "@/lib/accuracy/buildAccuracyData";

export const metadata: Metadata = {
  title: "예측 기록",
  description: `KBO 승부예측 전체 기록 — 매일 갱신되는 경기별 신뢰도와 실제 결과를 날짜·팀·상태별로 검색. 세이버메트릭스 ${KBO_FACTOR_COUNT}팩터 정량 모델 + AI 에이전트 토론 기반.`,
  alternates: { canonical: `${SITE_URL}/predictions` },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: `${SITE_URL}/predictions`,
    siteName: "MoneyBall Score",
    title: "예측 기록 | MoneyBall Score",
    description: "KBO 승부예측 전체 기록 — 매일 갱신되는 경기별 신뢰도와 실제 결과를 날짜·팀·상태별로 검색.",
  },
  twitter: {
    card: "summary_large_image",
    title: "예측 기록 | MoneyBall Score",
    description: "KBO 승부예측 전체 기록 — 매일 갱신되는 경기별 신뢰도와 실제 결과.",
  },
};

export const revalidate = 1800; // PREDICTIONS_ISR_SECONDS (Next.js 16 Turbopack: literal required)

interface TierCount {
  predicted: number;
  verified: number;
  correct: number;
}

interface DateStat {
  date: string;
  total: number;
  predicted: number;
  missing: number;
  /** 예측 있는 경기 중 아직 종료(final)·취소(postponed) 안 된 수 — 진짜 '결과 대기'. */
  awaiting: number;
  cancelled: number;
  verified: number;
  correct: number;
  tiers: Record<WinnerConfidenceTier, TierCount>;
  teamCodes: Set<string>;
}

function emptyTierCounts(): Record<WinnerConfidenceTier, TierCount> {
  return {
    confident: { predicted: 0, verified: 0, correct: 0 },
    lean: { predicted: 0, verified: 0, correct: 0 },
    tossup: { predicted: 0, verified: 0, correct: 0 },
  };
}

const TIER_ORDER: WinnerConfidenceTier[] = ['confident', 'lean', 'tossup'];

/** 한 시즌 games 행 상한 (정규 720 + 포스트시즌 + 사전 적재 일정 여유, PostgREST max-rows 1000). */
const PREDICTIONS_SEASON_ROW_LIMIT = 1000;

async function getPredictionDates(): Promise<{ dates: DateStat[]; simplifiedMode: boolean }> {
  const supabase = await createClient();

  // LEFT JOIN: prediction 없는 편성 경기도 포함. pre_game 타입만 붙여서
  // post_game row 가 있어도 예측 카운트 이중집계 방지.
  // games 테이블 컬럼 = home_team_id / away_team_id (FK to teams). teams.code
  // 가 KBO team code.
  const result = await supabase
    .from('games')
    .select(
      'game_date, status, home_team:teams!games_home_team_id_fkey(code), away_team:teams!games_away_team_id_fkey(code), predictions(confidence, is_correct, reasoning)',
    )
    .eq('predictions.prediction_type', 'pre_game')
    .in('predictions.scoring_rule', PRODUCTION_COHORT_RULES as readonly string[])
    // cycle 4330: 최신 200행 제한 → 시즌 시작일 이후 전체. 200행이면 8~10월만 잡혀 '누적 적중률'
    // 이 92/151 로 홈(시즌 254/448)과 불일치 + 8월 이전 날짜 목록 누락. 시즌 ~700행 (≤ 1000).
    .gte('game_date', KBO_SEASON_START_DATE)
    .order('game_date', { ascending: false })
    .limit(PREDICTIONS_SEASON_ROW_LIMIT);
  const { data } = assertSelectOk(result, 'predictions.getPredictionDates');

  if (!data) return { dates: [], simplifiedMode: false };

  // 날짜별 그룹핑. total = 편성 경기 (LEFT JOIN 총 game row).
  // predicted = prediction row 있는 경기. missing = total - predicted.
  // cancelled = postponed 경기. verified = is_correct 명시된 경기 (취소 제외).
  // tiers = 예측 승자 적중 확률 3단계 (confident/lean/tossup) 별 카운트.
  const dateMap = new Map<string, DateStat>();
  for (const game of data) {
    const date = game.game_date;
    if (!dateMap.has(date)) {
      dateMap.set(date, {
        date,
        total: 0,
        predicted: 0,
        missing: 0,
        awaiting: 0,
        cancelled: 0,
        verified: 0,
        correct: 0,
        tiers: emptyTierCounts(),
        teamCodes: new Set<string>(),
      });
    }
    const entry = dateMap.get(date)!;
    entry.total += 1;
    const homeTeamField = game.home_team as
      | { code: string }
      | { code: string }[]
      | null;
    const awayTeamField = game.away_team as
      | { code: string }
      | { code: string }[]
      | null;
    const homeCode = Array.isArray(homeTeamField)
      ? homeTeamField[0]?.code
      : homeTeamField?.code;
    const awayCode = Array.isArray(awayTeamField)
      ? awayTeamField[0]?.code
      : awayTeamField?.code;
    if (homeCode) entry.teamCodes.add(homeCode);
    if (awayCode) entry.teamCodes.add(awayCode);
    if (game.status === 'postponed') entry.cancelled += 1;
    const pred = game.predictions?.[0] as
      | {
          is_correct: boolean | null;
          reasoning: { homeWinProb?: number | null } | null;
        }
      | undefined;
    if (pred) {
      entry.predicted += 1;
      const hwp = pred.reasoning?.homeWinProb ?? 0.5;
      const tier = classifyWinnerProb(hwp);
      entry.tiers[tier].predicted += 1;
      // cycle 4339: 취소·무승부(final + is_correct null)만 남은 날이 '결과 대기' 로 영구 표시되던 문제
      if (pred.is_correct === null && game.status !== 'postponed' && game.status !== 'final') {
        entry.awaiting += 1;
      }
      if (game.status !== 'postponed' && pred.is_correct !== null) {
        entry.verified += 1;
        if (pred.is_correct) entry.correct += 1;
        entry.tiers[tier].verified += 1;
        if (pred.is_correct) entry.tiers[tier].correct += 1;
      }
    } else {
      entry.missing += 1;
    }
  }

  // 예측 있는 날짜만 표시 — games 테이블에 2023-2025 백필 경기가 있어서
  // 모든 날짜 표시하면 "예측 0" 인 과거 날짜가 섞여 UX 혼란.
  const dates = Array.from(dateMap.values()).filter((d) => d.predicted > 0);

  // CREDIT_EXHAUSTED 간소화 모드 감지: 최근 예측 avg confidence ≤ 0.32
  // (CREDIT_EXHAUSTED 시 모든 예측 conf=0.3 고정)
  const recentConfs: number[] = [];
  for (const game of data) {
    const p = game.predictions?.[0] as { confidence?: number | null } | undefined;
    if (p?.confidence !== null && p?.confidence !== undefined) {
      recentConfs.push(p.confidence);
      if (recentConfs.length >= 10) break;
    }
  }
  const simplifiedMode =
    recentConfs.length >= CE_MIN_SAMPLES &&
    recentConfs.reduce((s, c) => s + c, 0) / recentConfs.length <= CE_DETECT_THRESHOLD;

  return { dates, simplifiedMode };
}

export default async function PredictionsPage() {
  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  const [predictionDatesR] = await Promise.allSettled([getPredictionDates()]);
  const { dates, simplifiedMode } =
    predictionDatesR.status === "fulfilled"
      ? predictionDatesR.value
      : captureFallback(predictionDatesR.reason, { dates: [] as DateStat[], simplifiedMode: false }, {
          route: "/predictions",
          source: "getPredictionDates",
        });

  const dbDegraded = [predictionDatesR].some((r) => r !== null && r.status === "rejected");

  const counts = {
    all: dates.length,
    verified: dates.filter((d) => d.verified > 0).length,
    pending: dates.filter((d) => d.verified === 0 && d.awaiting > 0).length,
  };

  const tierCounts = {
    all: dates.length,
    confident: dates.filter((d) => d.tiers.confident.predicted > 0).length,
    lean: dates.filter((d) => d.tiers.lean.predicted > 0).length,
    tossup: dates.filter((d) => d.tiers.tossup.predicted > 0).length,
  };

  // 월별 그룹 — dates 는 game_date desc 정렬 → months 도 desc 자연 유지.
  const monthCountMap = new Map<string, number>();
  for (const d of dates) {
    const month = d.date.slice(0, 7);
    monthCountMap.set(month, (monthCountMap.get(month) ?? 0) + 1);
  }
  const months = Array.from(monthCountMap.keys());
  const monthCounts: Record<string, number> = { all: dates.length };
  for (const [m, c] of monthCountMap) monthCounts[m] = c;

  const totals = dates.reduce(
    (acc, d) => ({
      predicted: acc.predicted + d.predicted,
      verified: acc.verified + d.verified,
      correct: acc.correct + d.correct,
    }),
    { predicted: 0, verified: 0, correct: 0 },
  );

  // 티어별 누적 적중률 — AccuracyHeaderCard 에 breakdown 전달 (wave-493)
  const tierTotals = dates.reduce(
    (acc, d) => ({
      confident: {
        verified: acc.confident.verified + d.tiers.confident.verified,
        correct: acc.confident.correct + d.tiers.confident.correct,
      },
      lean: {
        verified: acc.lean.verified + d.tiers.lean.verified,
        correct: acc.lean.correct + d.tiers.lean.correct,
      },
      tossup: {
        verified: acc.tossup.verified + d.tiers.tossup.verified,
        correct: acc.tossup.correct + d.tiers.tossup.correct,
      },
    }),
    {
      confident: { verified: 0, correct: 0 },
      lean: { verified: 0, correct: 0 },
      tossup: { verified: 0, correct: 0 },
    },
  );

  // 최근 N건 trend — dates 는 game_date desc 정렬. verified 누적 ≥ 20 도달 시
  // 멈춤. 본 chip = 전체 적중률 대비 최근 ±%p diff 노출 (헤더 카드 안).
  const RECENT_TARGET = 20;
  let recentVerified = 0;
  let recentCorrect = 0;
  for (const d of dates) {
    if (recentVerified >= RECENT_TARGET) break;
    recentVerified += d.verified;
    recentCorrect += d.correct;
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "KBO 예측 기록",
    description:
      "KBO 승부예측 전체 기록 — 매일 갱신되는 경기별 신뢰도와 실제 결과를 날짜·팀·상태별로 검색.",
    url: `${SITE_URL}/predictions`,
    inLanguage: "ko-KR",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: dates.length,
      itemListElement: dates.slice(0, 30).map((d, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${SITE_URL}/predictions/${d.date}`,
        name: `${d.date} 예측 ${d.predicted}경기`,
      })),
    },
  };

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Breadcrumb items={[{ label: '예측 기록' }]} />
      {dbDegraded && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          일시적인 서비스 장애로 일부 정보가 표시되지 않을 수 있습니다. 잠시 후 다시 시도해주세요.
        </div>
      )}
      {simplifiedMode && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          AI 에이전트 심층 분석이 일시 중단됩니다. 통계 기반 승부예측은 계속 제공됩니다.
        </div>
      )}
      <h1 className="text-3xl font-bold">예측 기록</h1>
      <p className="text-gray-500 dark:text-gray-400">날짜별 승부예측 기록입니다.</p>

      {dates.length > 0 && (
        <AccuracyHeaderCard
          totalPredicted={totals.predicted}
          totalVerified={totals.verified}
          totalCorrect={totals.correct}
          recentVerified={recentVerified}
          recentCorrect={recentCorrect}
          tierAccuracy={tierTotals}
        />
      )}

      {dates.length > 0 && <PredictionsSearchBox />}
      {dates.length > 0 && <PredictionsStatusFilter counts={counts} />}
      {dates.length > 0 && <PredictionsTierFilter counts={tierCounts} />}
      {months.length > 1 && (
        <PredictionsMonthFilter months={months} counts={monthCounts} />
      )}
      {dates.length > 0 && <PredictionsSortControl />}

      {dates.length > 0 ? (
        <div className="flex flex-col gap-2" data-predictions-list>
          {dates.map((d) => {
            const accuracy = d.verified > 0 ? d.correct / d.verified : 0;
            const status = d.verified > 0 ? 'verified' : d.awaiting > 0 ? 'pending' : 'closed';
            // 3단계 중 실제 예측된 티어만 카운트 캡션에 노출 (0 인 티어 스킵).
            const tierChips = TIER_ORDER.filter(
              (tier) => d.tiers[tier].predicted > 0,
            );
            const tiersPresent = tierChips.join(' ');
            return (
              <Link
                key={d.date}
                href={`/predictions/${d.date}`}
                data-prediction-status={status}
                data-prediction-tiers={tiersPresent}
                data-prediction-month={d.date.slice(0, 7)}
                data-prediction-date={d.date}
                data-prediction-teams={Array.from(d.teamCodes).join(' ')}
                className="block bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-4 hover:shadow-md transition-shadow"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div>
                      <span className="font-bold text-lg">{d.date}</span>
                      <span className="text-sm text-gray-500 dark:text-gray-400 ml-3">
                        {d.total}경기 편성
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500 dark:text-gray-400 space-x-2">
                      <span>예측 {d.predicted}</span>
                      {tierChips.map((tier) => (
                        <span
                          key={tier}
                          className="text-gray-600 dark:text-gray-300"
                        >
                          · {pickTierEmoji(tier)} {WINNER_TIER_LABEL[tier]}{' '}
                          {d.tiers[tier].predicted}
                        </span>
                      ))}
                      {d.cancelled > 0 && (
                        <span className="text-gray-400 dark:text-gray-500">
                          · 취소 {d.cancelled}
                        </span>
                      )}
                      {d.missing > 0 && (
                        <span className="text-gray-400 dark:text-gray-500">
                          · 기록 없음 {d.missing}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <div className="text-right">
                      {d.verified > 0 ? (
                        <div
                          className={`text-sm font-bold ${accuracyRateColorClass(accuracy)}`}
                        >
                          {d.correct}/{d.verified} 적중 ({Math.round(accuracy * 100)}
                          %)
                        </div>
                      ) : (
                        <div className="text-sm text-gray-400 dark:text-gray-500">
                          {d.awaiting > 0 ? "결과 대기" : "취소·무승부"}
                        </div>
                      )}
                      {TIER_ORDER.filter(
                        (tier) => d.tiers[tier].verified > 0,
                      ).map((tier) => {
                        const t = d.tiers[tier];
                        const tierAcc = t.correct / t.verified;
                        return (
                          <div
                            key={tier}
                            className={`text-xs mt-0.5 ${
                              tierAcc >= 0.7
                                ? "text-brand-600 dark:text-brand-400"
                                : tierAcc >= 0.5
                                  ? "text-yellow-600 dark:text-yellow-400"
                                  : "text-red-600 dark:text-red-400"
                            }`}
                          >
                            {pickTierEmoji(tier)} {WINNER_TIER_LABEL[tier]}{' '}
                            {t.correct}/{t.verified} ({Math.round(tierAcc * 100)}%)
                          </div>
                        );
                      })}
                    </div>
                    <span className="text-gray-400 dark:text-gray-500">→</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="예측 기록이 아직 없습니다."
          description="파이프라인이 실행되면 자동으로 데이터가 채워집니다."
        />
      )}
    </div>
  );
}
