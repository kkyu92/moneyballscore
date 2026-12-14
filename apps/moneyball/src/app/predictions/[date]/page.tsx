import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { captureFallback } from "@/lib/observability/captureFallback";
import { PredictionCardLive } from "@/components/predictions/PredictionCardLive";
import { PlaceholderCardLive } from "@/components/predictions/PlaceholderCardLive";
import { EmptyState } from "@/components/shared/EmptyState";
import { FactorBreakdown } from "@/components/predictions/FactorBreakdown";
import { JudgeReasoningCard } from "@/components/predictions/JudgeReasoningCard";
import { AnalysisLink } from "@/components/shared/AnalysisLink";
import { ShareButtons } from "@/components/share/ShareButtons";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { RelatedLinks, type RelatedLink } from "@/components/shared/RelatedLinks";
import { type TeamCode, shortTeamName, josa, assertSelectOk, confToWinProb, PRODUCTION_COHORT_RULES, KBO_DEFAULT_GAME_TIME, KBO_FACTOR_COUNT, KBO_PREDICT_DAILY_TIME_KST, SITE_URL, SMALL_SAMPLE_N, TOP_PICK_CONF_MIN, WINNER_PROB_CONFIDENT } from '@moneyball/shared';
import { presentJudgeReasoningWithFallback } from '@/lib/predictions/judgeReasoning';
import { computeAdjacentDates } from '@/lib/predictions/adjacentDates';
import { DailyPredictionSummaryBar } from '@/components/predictions/DailyPredictionSummaryBar';
import { detectSimplifiedMode } from '@/app/analysis/analysis-data';
import { OG_IMAGE_KBO } from "@/lib/og-images";

interface Props {
  params: Promise<{ date: string }>;
}

interface Verdict {
  reasoning?: string;
  homeWinProb?: number;
  predictedWinner?: string;
  homeArgSummary?: string;
  awayArgSummary?: string;
}

type ReasoningShape = {
  debate?: { verdict?: Verdict };
  homeWinProb?: number;
};

function getVerdict(reasoning: unknown): Verdict | null {
  if (!reasoning || typeof reasoning !== "object") return null;
  const r = reasoning as ReasoningShape;
  return r.debate?.verdict ?? null;
}

function getHomeWinProb(reasoning: unknown): number | undefined {
  if (!reasoning || typeof reasoning !== "object") return undefined;
  const r = reasoning as ReasoningShape;
  return r.debate?.verdict?.homeWinProb ?? r.homeWinProb ?? undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params;
  const url = `${SITE_URL}/predictions/${date}`;
  return {
    title: `${date} KBO 승부예측`,
    description: `${date} KBO 경기 세이버메트릭스 + AI 에이전트 토론 기반 승부예측. 팩터별 분석과 심판 에이전트의 reasoning을 경기별로 제공합니다.`,
    alternates: { canonical: url },
    openGraph: {
      images: [OG_IMAGE_KBO],
      title: `${date} KBO 승부예측`,
      description: `${date} KBO 경기 AI 승부예측과 팩터 분석`,
      url,
      type: "article",
      publishedTime: `${date}T00:00:00+09:00`,
      authors: ["MoneyBall AI"],
      locale: "ko_KR",
      siteName: "MoneyBall Score",
    },
    twitter: {
      images: [OG_IMAGE_KBO.url],
      card: "summary_large_image",
      title: `${date} KBO 승부예측`,
      description: `${date} KBO 경기 AI 승부예측과 팩터 분석`,
    },
  };
}

interface DatePrediction {
  confidence: number;
  home_win_prob: number | null;
  home_sp_fip: number | null;
  away_sp_fip: number | null;
  home_sp_xfip: number | null;
  away_sp_xfip: number | null;
  home_lineup_woba: number | null;
  away_lineup_woba: number | null;
  home_bullpen_fip: number | null;
  away_bullpen_fip: number | null;
  home_war_total: number | null;
  away_war_total: number | null;
  home_recent_form: number | null;
  away_recent_form: number | null;
  head_to_head_rate: number | null;
  park_factor: number | null;
  home_elo: number | null;
  away_elo: number | null;
  home_sfr: number | null;
  away_sfr: number | null;
  is_correct: boolean | null;
  factors: Record<string, number> | null;
  reasoning: { debate?: { verdict?: Verdict } } | null;
  winner: { code: string | null } | null;
}

interface DateGame {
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
  predictions: DatePrediction[];
}

async function getGamePredictions(date: string): Promise<DateGame[]> {
  const supabase = await createClient();

  // assertSelectOk — DB 오류 시 data=null throw. 과거엔 fail-loud로 error.tsx
  // boundary 위임 의도였으나, cycle 2946/2947 실측 결과 ISR 라우트는 cold-cache
  // 시 boundary 대신 raw 500 반환 확인 — captureFallback 빈 배열 degrade 로 전환
  // (call site, 호출부 주석 참조).
  const result = await supabase
    .from("games")
    .select(
      `
      id, game_date, game_time, stadium, status,
      home_score, away_score,
      home_team:teams!games_home_team_id_fkey(code),
      away_team:teams!games_away_team_id_fkey(code),
      home_sp:players!games_home_sp_id_fkey(name_ko),
      away_sp:players!games_away_sp_id_fkey(name_ko),
      predictions(
        confidence, scoring_rule,
        home_win_prob,
        home_sp_fip, away_sp_fip, home_sp_xfip, away_sp_xfip,
        home_lineup_woba, away_lineup_woba,
        home_bullpen_fip, away_bullpen_fip,
        home_war_total, away_war_total,
        home_recent_form, away_recent_form,
        head_to_head_rate, park_factor,
        home_elo, away_elo, home_sfr, away_sfr,
        is_correct, factors, reasoning,
        winner:teams!predictions_predicted_winner_fkey(code)
      )
    `,
    )
    .eq("game_date", date)
    .eq("predictions.prediction_type", "pre_game")
    .in("predictions.scoring_rule", PRODUCTION_COHORT_RULES as readonly string[])
    .order("game_time");

  const { data } = assertSelectOk(result, "predictions/[date] getGamePredictions");
  return (data ?? []) as unknown as DateGame[];
}

export const revalidate = 1800; // PREDICTIONS_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

function formatTeamName(code: TeamCode | undefined): string {
  if (!code) return "";
  return shortTeamName(code);
}

/**
 * 페이지 상단에 노출되는 AI 자동 생성 intro 한 줄.
 * 검증 완료 vs 예정 상태를 구분해서 적절한 프레이밍 제공.
 */
function buildIntro(
  date: string,
  games: DateGame[],
  predicted: DateGame[],
  verified: DateGame[],
  correct: DateGame[],
  cancelled: DateGame[],
  missing: DateGame[],
): string {
  const n = games.length;
  if (n === 0) return `${date} KBO 예측 데이터가 없습니다.`;

  const suffixParts: string[] = [];
  if (cancelled.length > 0) suffixParts.push(`취소 ${cancelled.length}경기`);
  if (missing.length > 0) suffixParts.push(`예측 기록 없음 ${missing.length}경기`);
  const suffix = suffixParts.length > 0 ? ` · ${suffixParts.join(' · ')}` : '';

  // 경기는 있는데 예측이 아직 없음 (보통 경기 시작 3시간 이전 시점)
  if (predicted.length === 0) {
    return `${date} KBO ${n}경기 예정${suffix}. 각 경기 시작 3시간 전 승부예측이 자동 생성되어 이 페이지에 공개됩니다.`;
  }

  // "검증 대상" 은 예측 있는 경기 중 취소 제외 (취소는 is_correct 영구 null).
  const verifiable = predicted.filter((g) => g.status !== 'postponed');
  const allVerified =
    verified.length === verifiable.length && verifiable.length > 0;
  // 취소 경기는 적중으로 집계 (경기 자체 무효, 예측 책임 없음).
  const correctN = correct.length + cancelled.length;
  const totalN = verified.length + cancelled.length;
  const rate = totalN > 0 ? Math.round((correctN / totalN) * 100) : null;

  // 박빙 매치업 — 취소 경기는 제외.
  const tightest = [...verifiable].sort((a, b) => {
    const ca = a.predictions?.[0]?.confidence ?? 1;
    const cb = b.predictions?.[0]?.confidence ?? 1;
    return ca - cb;
  })[0];

  const tHome = formatTeamName(tightest?.home_team?.code as TeamCode);
  const tAway = formatTeamName(tightest?.away_team?.code as TeamCode);
  const tConf = tightest?.predictions?.[0]?.confidence;
  const tConfPct =
    typeof tConf === "number" ? Math.round(confToWinProb(tConf) * 100) : null;
  const tightestPhrase = tAway && tHome ? `${tAway} vs ${tHome}` : "";

  if (allVerified && rate !== null) {
    return `${date} KBO ${predicted.length}경기 최종 결과${suffix} — AI 적중률 ${rate}% (${correctN}/${totalN})${tightestPhrase ? `. 가장 박빙이었던 경기: ${tightestPhrase}` : ""}.`;
  }

  if (verified.length > 0 && rate !== null) {
    return `${date} KBO ${predicted.length}경기 승부예측${suffix} — 현재까지 ${verified.length}경기 검증 완료, 적중 ${correct.length}${tightestPhrase ? `. 가장 박빙 매치업: ${tightestPhrase}${tConfPct ? ` (${tConfPct}% 확신)` : ""}` : ""}.`;
  }

  return `${date} KBO ${predicted.length}경기 승부예측${suffix}${tightestPhrase ? `. AI가 꼽은 가장 박빙 매치업은 ${tightestPhrase}${tConfPct ? ` (${tConfPct}% 확신)` : ""}` : ""}. 각 경기마다 ${KBO_FACTOR_COUNT}개 팩터 분석과 심판 에이전트 reasoning을 제공합니다.`;
}

function buildArticleJsonLd(
  date: string,
  games: DateGame[],
  predicted: DateGame[],
  verified: DateGame[],
  correct: DateGame[],
  cancelled: DateGame[],
  missing: DateGame[],
) {
  const url = `${SITE_URL}/predictions/${date}`;
  const correctN = correct.length + cancelled.length;
  const totalN = verified.length + cancelled.length;
  const rate = totalN > 0 ? Math.round((correctN / totalN) * 100) : null;
  const n = games.length;
  const predN = predicted.length;
  const excludeParts: string[] = [];
  if (cancelled.length > 0) excludeParts.push(`취소 ${cancelled.length}경기`);
  if (missing.length > 0) excludeParts.push(`기록 없음 ${missing.length}경기`);
  const excludeSuffix =
    excludeParts.length > 0 ? ` (${excludeParts.join(', ')} 제외)` : '';

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${date} KBO ${n}경기 승부예측 — AI 분석`,
    description:
      rate !== null
        ? `${date} KBO ${predN}경기 승부예측${excludeSuffix}. 현재 적중률 ${rate}% (${correct.length}/${verified.length}). 세이버메트릭스 기반 AI 분석.`
        : `${date} KBO ${n}경기 승부예측${excludeSuffix}${josa(`승부예측${excludeSuffix}`, "과", "와")} 팩터별 분석.`,
    datePublished: `${date}T09:00:00+09:00`,
    dateModified: new Date().toISOString(),
    author: {
      "@type": "Organization",
      name: "MoneyBall AI",
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "MoneyBall Score",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/logo.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    articleSection: "KBO",
    inLanguage: "ko-KR",
  };
}

function buildSportsEventJsonLd(game: DateGame, date: string) {
  const homeTeam = formatTeamName(game.home_team?.code as TeamCode);
  const awayTeam = formatTeamName(game.away_team?.code as TeamCode);
  const gameTime = game.game_time ?? KBO_DEFAULT_GAME_TIME;
  const startDate = `${date}T${gameTime}+09:00`;
  const isFinal = game.status === "final";

  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: `${awayTeam} vs ${homeTeam}`,
    description: `KBO 리그 ${date} ${awayTeam} 대 ${homeTeam} 경기`,
    startDate,
    eventStatus: isFinal
      ? "https://schema.org/EventCompleted"
      : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    sport: "Baseball",
    homeTeam: { "@type": "SportsTeam", name: homeTeam },
    awayTeam: { "@type": "SportsTeam", name: awayTeam },
    location: {
      "@type": "Place",
      name: game.stadium ?? "KBO Baseball Stadium",
      address: { "@type": "PostalAddress", addressCountry: "KR" },
    },
    url: `${SITE_URL}/analysis/game/${game.id}`,
  };
}

export default async function PredictionDatePage({ params }: Props) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  const [gamesR] = await Promise.allSettled([getGamePredictions(date)]);
  const games =
    gamesR.status === "fulfilled"
      ? gamesR.value
      : captureFallback(gamesR.reason, [] as DateGame[], { route: "/predictions/[date]", source: "getGamePredictions" });

  const dbDegraded = [gamesR].some((r) => r !== null && r.status === "rejected");

  // predictions 배열이 비어 있으면 is_correct 값이 undefined → !== null 로는 걸러지지 않음.
  // pred 존재 + is_correct 값이 명시적으로 true/false 인 경우만 verified.
  const predicted = games.filter((g) => !!g.predictions?.[0]);
  const cancelled = predicted.filter((g) => g.status === 'postponed');
  // final 인데 prediction row 없음 — backfill X (결과 알면서 예측 추가하면 데이터 오염).
  const missing = games.filter((g) => !g.predictions?.[0]);
  // verified 는 취소 제외 (postponed 는 is_correct 영구 null).
  const verified = predicted.filter(
    (g) => g.status !== 'postponed' && g.predictions[0].is_correct != null,
  );
  const correct = verified.filter((g) => g.predictions[0].is_correct === true);
  // 취소 경기는 적중으로 집계 (경기 자체 무효, 예측 책임 없음) — buildIntro/
  // buildArticleJsonLd 와 동일 컨벤션. 페이지 안 모든 적중률 표시가 이 값을
  // 공유해야 취소 경기 있는 날짜에 서로 다른 % 가 동시에 노출되는 것을 막는다.
  const correctN = correct.length + cancelled.length;
  const totalN = verified.length + cancelled.length;

  // CREDIT_EXHAUSTED 간소화 모드 감지: 날짜 무관 최근 예측 10건 기준 (cycle 2539 fix —
  // 이전엔 이 페이지의 date 하루치 games 만으로 판정해 예측 3건 미만인 날은 항상 배너
  // 억제, 예측 많은 날은 그 날 게임 성향에 좌우돼 실제 CE 상태와 무관한 결과가 나오던
  // silent drift. about/page.tsx + predictions/page.tsx + analysis/page.tsx 와 동일하게
  // detectSimplifiedMode() 공유 헬퍼로 통일 — 어느 날짜를 보든 같은 판정이 나와야 함.
  const simplifiedMode = await detectSimplifiedMode();

  // 카드 정렬: 검증완료 → 검증대기 → 기록없음 → 취소. 정렬 안에서는 game_time.
  const sortedGames = [...games].sort((a, b) => {
    const rank = (g: DateGame) => {
      if (g.status === 'postponed') return 3;
      if (!g.predictions?.[0]) return 2;
      if (g.predictions[0].is_correct != null) return 0;
      return 1;
    };
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    return (a.game_time ?? '').localeCompare(b.game_time ?? '');
  });

  // 최고 자신감 픽 — 취소 제외 predicted 중 confidence 최대값.
  // confidence: 0-1 (0=박빙/50%, 1=100%). winProbPct = confToWinProb(conf) * 100.
  const topPickGame = predicted
    .filter((g) => g.status !== 'postponed' && (g.predictions[0]?.confidence ?? 0) > TOP_PICK_CONF_MIN)
    .sort((a, b) => (b.predictions[0]?.confidence ?? 0) - (a.predictions[0]?.confidence ?? 0))[0];
  const topPick = topPickGame
    ? (() => {
        const p = topPickGame.predictions[0];
        const conf = p.confidence;
        const winProbPct = Math.round(confToWinProb(conf) * 100);
        const teamCode = p.winner?.code as TeamCode | undefined;
        if (!teamCode) return null;
        return {
          teamCode,
          winProbPct,
          isConfident: winProbPct / 100 >= WINNER_PROB_CONFIDENT,
          isVerified: topPickGame.status !== 'postponed' && p.is_correct != null,
          isCorrect: p.is_correct,
        };
      })()
    : null;

  const intro = buildIntro(date, games, predicted, verified, correct, cancelled, missing);
  const articleJsonLd = buildArticleJsonLd(
    date, games, predicted, verified, correct, cancelled, missing,
  );

  return (
    <article className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: '/predictions', label: '예측 기록' },
          { label: date },
        ]}
      />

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

      <header className="space-y-2">
        <h1 className="text-3xl font-bold">{date} 승부예측</h1>
        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-500/10 text-brand-600 dark:text-brand-300 font-bold text-2xs">
            AI
          </span>
          <span>MoneyBall AI</span>
          <span aria-hidden>·</span>
          <time dateTime={`${date}T09:00:00+09:00`}>
            {date} {KBO_PREDICT_DAILY_TIME_KST}
          </time>
          {totalN > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="text-gray-700 dark:text-gray-300">
                적중률 {Math.round((correctN / totalN) * 100)}% ({correctN}/
                {totalN})
                {totalN < SMALL_SAMPLE_N && (
                  <span className="ml-1 text-gray-400 dark:text-gray-500">
                    · 참고용({SMALL_SAMPLE_N}경기 미만)
                  </span>
                )}
              </span>
            </>
          )}
          {cancelled.length > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="text-gray-500 dark:text-gray-400">
                취소 {cancelled.length}경기
              </span>
            </>
          )}
          {missing.length > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="text-gray-500 dark:text-gray-400">
                기록 없음 {missing.length}경기
              </span>
            </>
          )}
        </div>
        <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300 pt-2">{intro}</p>
      </header>

      <DailyPredictionSummaryBar
        predictedCount={predicted.length}
        verifiedCount={totalN}
        correctCount={correctN}
        topPick={topPick}
      />

      {games.length > 0 ? (
        <div className="space-y-6">
          {sortedGames.map((game) => {
            const pred = game.predictions?.[0];
            const homeCode = game.home_team?.code as TeamCode;
            const awayCode = game.away_team?.code as TeamCode;

            // 예측 없음 — PlaceholderCard 로 명시.
            // game.status 에 따라 "경기 종료 · 예측 미기록" / "예측 준비중"
            // 등 자동 분기.
            if (!pred) {
              return (
                <div key={game.id} data-game-id={game.id} data-kind="missing">
                  <PlaceholderCardLive
                    homeTeam={homeCode}
                    awayTeam={awayCode}
                    gameTime={game.game_time?.slice(0, 5)}
                    status={game.status}
                    homeSPName={game.home_sp?.name_ko ?? undefined}
                    awaySPName={game.away_sp?.name_ko ?? undefined}
                    gameDate={date}
                  />
                </div>
              );
            }

            // 취소 경기는 토론/팩터 분석 숨김, 중립 플레이스홀더만 렌더.
            // 이미 생성된 reasoning 은 DB 에 남지만 UI 에서는 노이즈.
            if (game.status === 'postponed') {
              return (
                <div key={game.id} data-game-id={game.id} data-kind="cancelled">
                  <PlaceholderCardLive
                    homeTeam={homeCode}
                    awayTeam={awayCode}
                    gameTime={game.game_time?.slice(0, 5)}
                    status="postponed"
                    homeSPName={game.home_sp?.name_ko ?? undefined}
                    awaySPName={game.away_sp?.name_ko ?? undefined}
                    gameDate={date}
                  />
                </div>
              );
            }

            const sportsEventJsonLd = buildSportsEventJsonLd(game, date);
            const verdict = getVerdict(pred.reasoning);
            const homeWinProbRaw = getHomeWinProb(pred.reasoning) ?? pred.home_win_prob ?? undefined;
            const winProb =
              typeof homeWinProbRaw === "number"
                ? pred.winner?.code === homeCode
                  ? homeWinProbRaw
                  : 1 - homeWinProbRaw
                : undefined;

            return (
              <div key={game.id} className="space-y-3">
                <script
                  type="application/ld+json"
                  dangerouslySetInnerHTML={{ __html: JSON.stringify(sportsEventJsonLd) }}
                />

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
                  status={game.status}
                  gameDate={date}
                  enablePickButton={false}
                />

                {verdict?.reasoning && (() => {
                  const presented = presentJudgeReasoningWithFallback(verdict.reasoning);
                  return (
                    <JudgeReasoningCard
                      homeTeam={homeCode}
                      awayTeam={awayCode}
                      judgeReasoning={presented?.text ?? ''}
                      homeArgSummary={verdict.homeArgSummary ?? null}
                      awayArgSummary={verdict.awayArgSummary ?? null}
                      isQuantOnlyFallback={presented?.isFallback ?? false}
                    />
                  );
                })()}

                {pred.factors && (
                  <FactorBreakdown
                    factors={pred.factors}
                    homeTeam={homeCode}
                    awayTeam={awayCode}
                    details={{
                      homeSPFip: pred.home_sp_fip ?? undefined,
                      awaySPFip: pred.away_sp_fip ?? undefined,
                      homeSPxFip: pred.home_sp_xfip ?? undefined,
                      awaySPxFip: pred.away_sp_xfip ?? undefined,
                      homeWoba: pred.home_lineup_woba ?? undefined,
                      awayWoba: pred.away_lineup_woba ?? undefined,
                      homeBullpenFip: pred.home_bullpen_fip ?? undefined,
                      awayBullpenFip: pred.away_bullpen_fip ?? undefined,
                      homeWar: pred.home_war_total ?? undefined,
                      awayWar: pred.away_war_total ?? undefined,
                      homeForm: pred.home_recent_form ?? undefined,
                      awayForm: pred.away_recent_form ?? undefined,
                      h2hRate: pred.head_to_head_rate ?? undefined,
                      parkFactor: pred.park_factor ?? undefined,
                      homeElo: pred.home_elo ?? undefined,
                      awayElo: pred.away_elo ?? undefined,
                      homeSfr: pred.home_sfr ?? undefined,
                      awaySfr: pred.away_sfr ?? undefined,
                    }}
                  />
                )}

                <div className="flex items-center justify-end pt-1">
                  <AnalysisLink
                    gameId={game.id}
                    label="팩터별 심층 해설 · 에이전트 토론 전문 보기"
                    variant="primary"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="⚾"
          title={`${date}의 예측 데이터가 없습니다.`}
          description="해당 날짜의 KBO 경기 편성이 없거나 아직 예측이 생성되지 않았습니다."
        />
      )}

      {predicted.length > 0 && (
        <footer className="border-t border-gray-200 dark:border-[var(--color-border)] pt-4">
          <ShareButtons
            url={`${SITE_URL}/predictions/${date}`}
            title={`${date} KBO 승부예측`}
            text={`${date} ${predicted.length}경기 AI 예측${cancelled.length > 0 ? ` (취소 ${cancelled.length})` : ""}${missing.length > 0 ? ` (기록 없음 ${missing.length})` : ""} — 적중률 ${totalN > 0 ? Math.round((correctN / totalN) * 100) : "집계중"}${totalN > 0 ? "%" : ""}`}
          />
        </footer>
      )}

      {(() => {
        const { prev, next } = computeAdjacentDates(date);
        const items: RelatedLink[] = [
          { href: `/predictions/${prev}`, label: '이전 날짜', hint: prev },
          { href: `/predictions/${next}`, label: '다음 날짜', hint: next },
          { href: '/predictions', label: '예측 hub', hint: '전체 카드 모음' },
          { href: '/accuracy', label: '누적 적중률', hint: '캘리브레이션 + 트렌드' },
          { href: '/reviews', label: '예측 리뷰', hint: '주간 / 월간' },
        ];
        return <RelatedLinks title="관련 예측 페이지" items={items} />;
      })()}
    </article>
  );
}
