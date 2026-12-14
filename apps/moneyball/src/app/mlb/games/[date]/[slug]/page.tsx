import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { MlbDetailedFactorAnalysis } from "@/components/predictions/MlbDetailedFactorAnalysis";
import { MlbFactorWaterfallChart } from "@/components/predictions/MlbFactorWaterfallChart";
import { MlbGameOverview } from "@/components/predictions/MlbGameOverview";
import { MlbHistoricalAnalogMatchup } from "@/components/predictions/MlbHistoricalAnalogMatchup";
import { MlbRivalryMemorySurface } from "@/components/predictions/MlbRivalryMemorySurface";
import { ShareButtons } from "@/components/share/ShareButtons";
import { RelatedLinks, type RelatedLink } from "@/components/shared/RelatedLinks";
import { mlbCanonicalPair } from "@/lib/mlb/mlbCanonicalPair";
import { createClient } from "@/lib/supabase/server";
import { captureFallback } from "@/lib/observability/captureFallback";
import { computeMlbCompositeDuel } from "@/lib/analysis/computeMlbCompositeDuel";
import { getMlbRecentConvergencePickRecord, computeWinRatePct } from "@/lib/analysis/convergenceRecord";
import { FACTOR_LABELS_SHORT, FACTOR_GLOSSARY_ANCHORS } from "@/lib/predictions/factorLabels";
import {
  assertSelectOk,
  SITE_URL,
  MLB_SCORING_RULE,
  normalizeMlbTeamCode,
  toMlbStatsApiCode,
  mlbShortTeamName,
  MLB_TEAMS,
  HOUR_MS,
  MLB_COMPOSITE_DUEL_MIN_VALID,
  MLB_FACTOR_PICK_STRONG,
  MLB_FACTOR_PICK_COMPLETE,
  COMPOSITE_DUEL_FACTOR_LABEL_LIMIT,
  type MlbTeamCode,
} from "@moneyball/shared";
import { computeMlbWaterfall, type MetricSlug, type MlbWaterfallInput } from "@moneyball/kbo-data";
import { OG_IMAGE_MLB } from "@/lib/og-images";

export const revalidate = 1800; // MLB_LIVE_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

interface PageParams {
  params: Promise<{ date: string; slug: string }>;
}

// 실제 dl breakdown 에 렌더되는 팩터만 정의 (park_factor/home_advantage 등
// plan #25 Phase 3-gated placeholder 는 제외 — review-code heavy, cycle 2108: 이전엔
// 전체 모델 팩터 총합 상수(14)를 그대로 heading/description 에 써서 표시 숫자와
// 실제 7행 렌더 mismatch 가 있었음. cycle 2102 가 5→7행으로 늘렸지만 카운트 클레임
// 자체는 안 고쳐 재발 — 배열 길이로 self-sync 시켜 재재발 차단).
// NOTE (review-code heavy, cycle 2765): 이 self-sync 는 metadata description 의
// "N팩터" 카운트 문자열에만 적용 — 실제 렌더 행은 buildMlbFactorDetailRows 가
// waterfallInput 에서 별도로 구성(mlb-waterfall.ts 참조)해서 아래 slug/label/
// homeKey/awayKey 필드는 프로그램상 소비되지 않는 문서용 값(길이·statcast 플래그만
// 실사용). mlb-waterfall.ts 쪽 팩터가 추가/제거돼도 이 배열은 자동 반영 안 되므로
// 길이(10) 를 수동으로 맞춰줘야 함 — 필드 자체 제거 시 어떤 10팩터인지 문서가 사라져
// 유지.
const GAME_DETAIL_FACTOR_ROWS: Array<{
  /** 문서용 — 프로그램에서 소비되지 않음 (실제 값은 mlb-waterfall.ts 가 별도 구성) */
  slug?: MetricSlug;
  /** 문서용 — 프로그램에서 소비되지 않음 */
  label?: string;
  /** 문서용 — 프로그램에서 소비되지 않음 */
  homeKey: keyof PredictionDetailRow;
  /** 문서용 — 프로그램에서 소비되지 않음 */
  awayKey: keyof PredictionDetailRow;
  statcast?: boolean;
}> = [
  { slug: 'sp_fip', homeKey: 'home_sp_fip', awayKey: 'away_sp_fip' },
  { slug: 'sp_xfip', homeKey: 'home_sp_xfip', awayKey: 'away_sp_xfip' },
  { slug: 'bullpen_fip', homeKey: 'home_bullpen_fip', awayKey: 'away_bullpen_fip' },
  { slug: 'lineup_woba', homeKey: 'home_lineup_woba', awayKey: 'away_lineup_woba' },
  { slug: 'war', homeKey: 'home_war_total', awayKey: 'away_war_total' },
  { slug: 'recent_form', homeKey: 'home_recent_form', awayKey: 'away_recent_form' },
  // head_to_head_rate 는 DB 단일 컬럼(homeWinRate) — 이 배열은 length 로만 카운트되고
  // homeKey/awayKey 실값 자체는 소비 안 함(팩터-상세 표는 buildMlbFactorDetailRows 가
  // waterfallInput 에서 별도로 pair 인코딩해 렌더, mlb-waterfall.ts 참조).
  { slug: 'head_to_head', homeKey: 'head_to_head_rate', awayKey: 'head_to_head_rate' },
  { slug: 'elo', homeKey: 'home_elo', awayKey: 'away_elo' },
  { label: '타선 xwOBA', homeKey: 'home_lineup_xwoba', awayKey: 'away_lineup_xwoba', statcast: true },
  { label: 'Barrel%', homeKey: 'home_lineup_barrel_pct', awayKey: 'away_lineup_barrel_pct', statcast: true },
];
const GAME_DETAIL_STATCAST_COUNT = GAME_DETAIL_FACTOR_ROWS.filter((r) => r.statcast).length;

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { date, slug } = await params;
  const title = `${slug} ${date} 분석 | MoneyBall Score`;
  const description = `${slug} ${GAME_DETAIL_FACTOR_ROWS.length}팩터 (Statcast ${GAME_DETAIL_STATCAST_COUNT}) + waterfall`;
  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/mlb/games/${date}/${slug}`,
      languages: { 'en': `${SITE_URL}/en/mlb/games/${date}/${slug}`, 'ko': `${SITE_URL}/mlb/games/${date}/${slug}` },
    },
    openGraph: {
      images: [OG_IMAGE_MLB],
      type: "website",
      locale: "ko_KR",
      siteName: "MoneyBall Score",
      title,
      description,
      url: `${SITE_URL}/mlb/games/${date}/${slug}`,
    },
    twitter: {
      images: [OG_IMAGE_MLB.url],
      card: "summary_large_image",
      title,
      description,
    },
  };
}

interface PredictionDetailRow {
  home_win_prob: number | null;
  home_sp_fip: number | null;
  away_sp_fip: number | null;
  home_sp_xfip: number | null;
  away_sp_xfip: number | null;
  home_bullpen_fip: number | null;
  away_bullpen_fip: number | null;
  home_lineup_woba: number | null;
  away_lineup_woba: number | null;
  home_war_total: number | null;
  away_war_total: number | null;
  home_lineup_xwoba: number | null;
  away_lineup_xwoba: number | null;
  home_lineup_barrel_pct: number | null;
  away_lineup_barrel_pct: number | null;
  home_elo: number | null;
  away_elo: number | null;
  home_recent_form: number | null;
  away_recent_form: number | null;
  head_to_head_rate: number | null;
  model_version: string | null;
  debate_version: string | null;
  predicted_at: string | null;
}

interface ScheduleRow {
  external_game_id: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  game_datetime_utc: string;
  home_starter_name: string | null;
  away_starter_name: string | null;
}

const MLB_EVENT_STATUS: Record<string, string> = {
  postponed: 'https://schema.org/EventPostponed',
  final: 'https://schema.org/EventCompleted',
  in_progress: 'https://schema.org/EventScheduled',
  scheduled: 'https://schema.org/EventScheduled',
};

// MLB 경기는 games(KBO FK 스키마) 에 존재하지 않음 — mlb_schedule(팀 코드 string)
// + predictions(external_game_id, league='mlb') 조인으로만 조회 가능 (migration 038).
// 더블헤더(같은 날 같은 매치업 2경기)는 (game_date, home, away) 만으로 row 1개를
// 특정 못해 .maybeSingle() 이 "multiple rows" 로 throw (Sentry MONEYBALLSCORE-1A,
// 357회, 2026-08-18~08-29). slug 에 game number 가 없어 완전 disambiguate 불가 —
// order+limit(1) 로 1경기(더 이른 game_datetime_utc)를 결정적으로 선택해 500 방지.
async function getMlbScheduleForGame(
  supabase: Awaited<ReturnType<typeof createClient>>,
  date: string,
  dbHomeCode: string,
  dbAwayCode: string,
): Promise<ScheduleRow | null> {
  const scheduleResult = await supabase
    .from('mlb_schedule')
    .select('external_game_id, home_score, away_score, status, game_datetime_utc, home_starter_name, away_starter_name')
    .eq('game_date', date)
    .eq('home_team_code', dbHomeCode)
    .eq('away_team_code', dbAwayCode)
    .order('game_datetime_utc', { ascending: true })
    .limit(1)
    .maybeSingle();
  const { data } = assertSelectOk(scheduleResult, 'MlbGameDetail schedule');
  return data as ScheduleRow | null;
}

async function getMlbPredictionForGame(
  supabase: Awaited<ReturnType<typeof createClient>>,
  externalGameId: string,
): Promise<PredictionDetailRow | null> {
  const predResult = await supabase
    .from('predictions')
    .select(`
      home_win_prob,
      home_sp_fip,
      away_sp_fip,
      home_sp_xfip,
      away_sp_xfip,
      home_bullpen_fip,
      away_bullpen_fip,
      home_lineup_woba,
      away_lineup_woba,
      home_war_total,
      away_war_total,
      home_lineup_xwoba,
      away_lineup_xwoba,
      home_lineup_barrel_pct,
      away_lineup_barrel_pct,
      home_elo,
      away_elo,
      home_recent_form,
      away_recent_form,
      head_to_head_rate,
      model_version,
      debate_version,
      predicted_at
    `)
    .eq('league', 'mlb')
    .eq('scoring_rule', MLB_SCORING_RULE)
    .eq('external_game_id', externalGameId)
    .maybeSingle();
  const { data } = assertSelectOk(predResult, 'MlbGameDetail prediction');
  return data as PredictionDetailRow | null;
}

function DbDegradedBanner() {
  return (
    <div className="max-w-4xl mx-auto py-12">
      <div
        role="status"
        className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
      >
        일시적인 서비스 장애로 일부 정보가 표시되지 않을 수 있습니다. 잠시 후 다시 시도해주세요.
      </div>
    </div>
  );
}

export default async function GameDetail({ params }: PageParams) {
  const { date, slug } = await params;
  const [homeParam, awayParam] = slug.split('-vs-');
  if (!homeParam || !awayParam) notFound();

  // slug 는 canonical(Baseball-Reference) 코드 — mlb_schedule 은 StatsAPI 원본 컨벤션 저장
  // (7팀 alias, 사례 27). 정규화 없이 조회하면 그 7팀은 항상 미스매치로 silent 404.
  const homeCode = normalizeMlbTeamCode(homeParam) ?? (homeParam as MlbTeamCode);
  const awayCode = normalizeMlbTeamCode(awayParam) ?? (awayParam as MlbTeamCode);
  const dbHomeCode = toMlbStatsApiCode(homeCode);
  const dbAwayCode = toMlbStatsApiCode(awayCode);

  const supabase = await createClient();

  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 존재하지 않는 경기(404)" 를 구분하기 위해
  // {status, value|reason} 모양으로 순수 파생값을 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  // 장애 시엔 404 대신 배너를 렌더 — 진짜 404(잘못된 slug)와 혼동되지 않도록.
  const scheduleR = await getMlbScheduleForGame(supabase, date, dbHomeCode, dbAwayCode).then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason) => ({ status: "rejected" as const, reason }),
  );
  const schedule = scheduleR.status === "fulfilled"
    ? scheduleR.value
    : captureFallback(scheduleR.reason, null, { route: '/mlb/games/[date]/[slug]', source: 'schedule' });

  if (!schedule) {
    if (scheduleR.status === "rejected") return <DbDegradedBanner />;
    notFound();
  }

  const predR = await getMlbPredictionForGame(supabase, schedule.external_game_id).then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason) => ({ status: "rejected" as const, reason }),
  );
  const pred = predR.status === "fulfilled"
    ? predR.value
    : captureFallback(predR.reason, null, { route: '/mlb/games/[date]/[slug]', source: 'prediction' });

  if (!pred) {
    if (predR.status === "rejected") return <DbDegradedBanner />;
    notFound();
  }

  // predicted_winner 컬럼은 KBO 전용 FK(INT REFERENCES teams(id)) — MLB 는 항상 NULL.
  // 승자는 home_win_prob 로 derive (pipeline 이 실제 저장하는 유일한 확률 값).
  const home = homeCode;
  const away = awayCode;
  const homeWinProb = pred.home_win_prob ?? 0.5;
  const winnerCode = mlbShortTeamName(homeWinProb >= 0.5 ? home : away);
  const conf = Math.round((homeWinProb >= 0.5 ? homeWinProb : 1 - homeWinProb) * 100);
  // KBO analysis/game/[id] 패턴 parity (cycle 2423 fix 로 predicted_at 실측 채워지며 이식 가능해짐).
  const predictionLeadHours = pred.predicted_at
    ? Math.round(
        (new Date(schedule.game_datetime_utc).getTime() - new Date(pred.predicted_at).getTime()) / HOUR_MS
      )
    : null;

  // SportsEvent 스키마 — KBO analysis/game/[id] 패턴 parity (Google 스포츠 리치 결과 후보).
  const homeFullName = MLB_TEAMS[home].name;
  const awayFullName = MLB_TEAMS[away].name;
  const pageUrl = `${SITE_URL}/mlb/games/${date}/${slug}`;
  const sportsEventLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: `${awayFullName} vs ${homeFullName}`,
    description: `MLB ${awayFullName} vs ${homeFullName} 경기 (${date}, ${MLB_TEAMS[home].stadium}).`,
    startDate: schedule.game_datetime_utc,
    sport: "Baseball",
    eventStatus: MLB_EVENT_STATUS[schedule.status] ?? MLB_EVENT_STATUS.scheduled,
    location: {
      "@type": "Place",
      name: MLB_TEAMS[home].stadium,
      address: { "@type": "PostalAddress", addressCountry: "US" },
    },
    homeTeam: { "@type": "SportsTeam", name: homeFullName },
    awayTeam: { "@type": "SportsTeam", name: awayFullName },
    url: pageUrl,
    organizer: {
      "@type": "SportsOrganization",
      "@id": "https://www.mlb.com",
      url: "https://www.mlb.com",
      name: "Major League Baseball",
      alternateName: "MLB",
    },
  };

  // waterfall bar 1회 계산 (server) — MlbGameOverview prose + MlbFactorWaterfallChart(client)
  // 양쪽이 동일 input 소비. computeMlbWaterfall 은 pure/deterministic 이라 클라이언트 재계산도
  // 항상 동일 결과(중복 계산 자체는 무해, 서버 fetch/DB 재조회 없음).
  const waterfallInput: MlbWaterfallInput = {
    sp_fip: { home: pred.home_sp_fip, away: pred.away_sp_fip },
    sp_xfip: { home: pred.home_sp_xfip, away: pred.away_sp_xfip },
    bullpen_fip: { home: pred.home_bullpen_fip, away: pred.away_bullpen_fip },
    lineup_woba: { home: pred.home_lineup_woba, away: pred.away_lineup_woba },
    war: { home: pred.home_war_total, away: pred.away_war_total },
    // head_to_head_rate 는 DB 단일 컬럼(homeWinRate) — mlb-waterfall.ts 계약대로
    // {home: rate, away: 1-rate} 대칭 pair 로 인코딩 (null 이면 양쪽 null 로 bar skip).
    // home_recent_form/away_recent_form 은 DB 에 0-1 승률(KBO 와 동일 컨벤션, fmtPct 가
    // *100 해 표시)로 저장되지만, mlb-waterfall.ts/mlb-base.ts 의 recent_form 계약은
    // mlb-pipeline.ts runPredictFinal 이 computeMlbProbability 호출 직전 *100 해 넘기는
    // 0-100(백분율) 스케일 — 그대로 넘기면 waterfall bar/상세 테이블 값이 100배 축소되는
    // scale mismatch (review-code heavy 실측 발견, cycle 2412).
    recent_form: {
      home: pred.home_recent_form == null ? null : pred.home_recent_form * 100,
      away: pred.away_recent_form == null ? null : pred.away_recent_form * 100,
    },
    head_to_head: {
      home: pred.head_to_head_rate,
      away: pred.head_to_head_rate == null ? null : 1 - pred.head_to_head_rate,
    },
    lineup_xwoba: { home: pred.home_lineup_xwoba, away: pred.away_lineup_xwoba },
    lineup_barrel_pct: { home: pred.home_lineup_barrel_pct, away: pred.away_lineup_barrel_pct },
    elo: { home: pred.home_elo, away: pred.away_elo },
    homeParkPf: MLB_TEAMS[home].parkPf,
    homeWinProb,
  };
  const waterfallBars = computeMlbWaterfall(waterfallInput);
  // GAME_DETAIL_FACTOR_ROWS.length 는 모델이 지원하는 최대 팩터 수(metadata 용, 항상 10) —
  // 개별 경기는 elo/war 등 일부 팀 데이터 결측 시 computeMlbWaterfall 이 해당 bar 를 skip
  // 하므로(mlb-waterfall.ts null 가드) 실제 사용된 팩터 수가 더 적을 수 있음. MlbGameOverview
  // 프로즈의 "N개 팩터 종합" 클레임은 이 경기에 실제 반영된 수를 써야 MlbDetailedFactorAnalysis
  // 제목(rows.length, 동일하게 self-sync)과 모순되지 않음 (cycle 2108 claim-vs-render mismatch
  // family 재발 — review-code heavy, cycle 2509).
  const usedFactorCount = waterfallBars.filter(
    (b) => b.factor !== 'home_advantage' && b.factor !== 'park_factor' && b.factor !== 'final'
  ).length;

  // wave-452(KBO)/game/[id] 팩터 수렴 픽 배지 parity — MLB 는 elo/recent_form/head_to_head/sfr
  // 미구현이라 6팩터(lineup_woba/bullpen_fip/sp_fip/sp_xfip/war/park_factor)만 유효, KBO 의
  // DEFAULT_WEIGHTS 가중치%/모델-합치 칩(judge verdict 없음)은 MLB 에 대응 개념이 없어 제외.
  const convergenceDuel = computeMlbCompositeDuel({
    homeCode: home,
    homeLineupWoba: pred.home_lineup_woba,
    awayLineupWoba: pred.away_lineup_woba,
    homeBullpenFip: pred.home_bullpen_fip,
    awayBullpenFip: pred.away_bullpen_fip,
    homeSPFip: pred.home_sp_fip,
    awaySPFip: pred.away_sp_fip,
    homeSPXfip: pred.home_sp_xfip,
    awaySPXfip: pred.away_sp_xfip,
    homeWar: pred.home_war_total,
    awayWar: pred.away_war_total,
  });
  const isConvergencePick =
    convergenceDuel.validCount >= MLB_COMPOSITE_DUEL_MIN_VALID &&
    Math.abs(convergenceDuel.netScore) >= MLB_FACTOR_PICK_STRONG;
  const convergenceRecord = isConvergencePick
    ? await getMlbRecentConvergencePickRecord(MLB_FACTOR_PICK_STRONG)
    : { wins: 0, losses: 0, total: 0, degraded: false };

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(sportsEventLd) }}
      />
      <Breadcrumb items={[
        { label: 'MLB 분석', href: '/mlb' },
        { label: date, href: `/mlb/games/${date}` },
        { label: `${home} vs ${away}` },
      ]} />

      <h1 className="text-2xl md:text-3xl font-bold text-brand-700 dark:text-brand-100">
        {home} vs {away}
      </h1>

      {/* cycle 2457 explore-idea: KBO analysis/game/[id] wave-335 parity — 개인 FIP 소스는
          아직 없어(Tier 3) 이름만 표시. fetchProbablePitchers 미확정 경기는 null → 미표시. */}
      {(schedule.away_starter_name || schedule.home_starter_name) && (
        <p className="text-xs font-mono text-gray-500 dark:text-gray-400">
          선발{' '}
          <span className="text-gray-600 dark:text-gray-300">
            {schedule.away_starter_name ?? '미확정'}
          </span>
          {' · '}
          <span className="text-gray-600 dark:text-gray-300">
            {schedule.home_starter_name ?? '미확정'}
          </span>
        </p>
      )}

      <section className="rounded-lg bg-brand-50 dark:bg-brand-900 p-5">
        <div className="text-3xl font-bold text-brand-700 dark:text-brand-100">
          {winnerCode} {conf}%
        </div>
        {schedule.status === 'final' && schedule.home_score != null && schedule.away_score != null && (
          <p className="mt-2 text-sm text-brand-600 dark:text-brand-300 font-mono">
            최종: {away} {schedule.away_score} - {schedule.home_score} {home}
          </p>
        )}
      </section>

      <MlbGameOverview
        homeTeam={home}
        awayTeam={away}
        homeWinProb={homeWinProb}
        bars={waterfallBars}
        factorCount={usedFactorCount}
      />

      {/* cycle 2461 explore-idea: KBO analysis/game/[id] wave-452/478 팩터 수렴 픽 배지 parity —
          MLB 도 computeMlbCompositeDuel/getMlbRecentConvergencePickRecord 인프라는 이미
          matchup/reviews 페이지에서 사용 중이었는데 game detail 단건 페이지만 미배선. */}
      {isConvergencePick && (() => {
        const favoredHome = convergenceDuel.netScore > 0;
        const hw = convergenceDuel.homeWins;
        const aw = convergenceDuel.awayWins;
        const favoredName = mlbShortTeamName(favoredHome ? home : away);
        const ratio = favoredHome ? `${hw}:${aw}` : `${aw}:${hw}`;
        const convStrength = Math.abs(convergenceDuel.netScore);
        const favoredSlugs = favoredHome ? convergenceDuel.homeFavoredSlugs : convergenceDuel.awayFavoredSlugs;
        const opponentSlugs = favoredHome ? convergenceDuel.awayFavoredSlugs : convergenceDuel.homeFavoredSlugs;
        const isComplete = convStrength >= MLB_FACTOR_PICK_COMPLETE;
        const badgeClass = isComplete
          ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700/50 text-amber-700 dark:text-amber-300'
          : 'bg-brand-50 dark:bg-brand-900/20 border-brand-200 dark:border-brand-800/50 text-brand-700 dark:text-brand-300';
        const tierChipClass = isComplete
          ? 'bg-amber-100 dark:bg-amber-800/40 text-amber-700 dark:text-amber-300'
          : 'bg-brand-100 dark:bg-brand-800/40 text-brand-700 dark:text-brand-300';
        return (
          <div className={`rounded-lg border px-4 py-2.5 text-sm ${badgeClass}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-xs uppercase tracking-wide opacity-70">팩터 수렴 픽</span>
              <span className={`inline-block text-xs px-1.5 py-0 rounded font-semibold ${tierChipClass}`}>
                {isComplete ? '완전수렴' : '강수렴'}
              </span>
              <span className="font-semibold">{favoredName} 우세</span>
              <span className="font-mono text-xs">{ratio}</span>
              {favoredSlugs.map((slugKey) => {
                const chipLabel = FACTOR_LABELS_SHORT[slugKey];
                if (!chipLabel) return null;
                const anchor = FACTOR_GLOSSARY_ANCHORS[slugKey];
                const chipClass = isComplete
                  ? 'bg-amber-100 dark:bg-amber-800/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-700/50'
                  : 'bg-brand-100 dark:bg-brand-800/40 text-brand-700 dark:text-brand-300 hover:bg-brand-200 dark:hover:bg-brand-700/50';
                return anchor ? (
                  <Link
                    key={slugKey}
                    href={`/glossary#${anchor}`}
                    className={`inline-block text-xs px-1.5 py-0.5 rounded transition-colors ${chipClass}`}
                  >
                    {chipLabel}
                  </Link>
                ) : (
                  <span
                    key={slugKey}
                    className="inline-block text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700/40 text-gray-600 dark:text-gray-400"
                  >
                    {chipLabel}
                  </span>
                );
              })}
            </div>
            {!isComplete && opponentSlugs.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {opponentSlugs.map((slugKey) => {
                  const chipLabel = FACTOR_LABELS_SHORT[slugKey];
                  if (!chipLabel) return null;
                  const anchor = FACTOR_GLOSSARY_ANCHORS[slugKey];
                  return anchor ? (
                    <Link
                      key={slugKey}
                      href={`/glossary#${anchor}`}
                      className="inline-block text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700/60 transition-colors"
                    >
                      {chipLabel}
                    </Link>
                  ) : (
                    <span
                      key={slugKey}
                      className="inline-block text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400"
                    >
                      {chipLabel}
                    </span>
                  );
                })}
              </div>
            )}
            {convergenceRecord.total > 0 && (
              <p
                className="mt-1.5 text-2xs tabular-nums opacity-60"
                title={`최근 ${convergenceRecord.total}경기 팩터 수렴 픽 적중 현황`}
              >
                최근 {convergenceRecord.total}경기 {convergenceRecord.wins}승{convergenceRecord.losses}패{' '}
                ({computeWinRatePct(convergenceRecord.wins, convergenceRecord.total)}%)
              </p>
            )}
          </div>
        );
      })()}

      {!isConvergencePick && convergenceDuel.validCount >= MLB_COMPOSITE_DUEL_MIN_VALID && (() => {
        const favoredHome = convergenceDuel.netScore > 0;
        const isTied = convergenceDuel.netScore === 0;
        const hw = convergenceDuel.homeWins;
        const aw = convergenceDuel.awayWins;
        const favoredName = isTied ? null : mlbShortTeamName(favoredHome ? home : away);
        const ratio = favoredHome ? `${hw}:${aw}` : `${aw}:${hw}`;
        const favoredSlugs = isTied
          ? []
          : (favoredHome ? convergenceDuel.homeFavoredSlugs : convergenceDuel.awayFavoredSlugs)
              .slice(0, COMPOSITE_DUEL_FACTOR_LABEL_LIMIT);
        const factorInline = favoredSlugs.map((s) => FACTOR_LABELS_SHORT[s] ?? s).join('·');
        return (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700/50 bg-gray-50 dark:bg-gray-800/30 px-4 py-2.5 text-sm text-gray-600 dark:text-gray-400">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-xs uppercase tracking-wide opacity-70">팩터 균형</span>
              {favoredName ? (
                <span className="font-semibold text-gray-700 dark:text-gray-300">{favoredName} 우세</span>
              ) : (
                <span className="font-semibold text-gray-700 dark:text-gray-300">균형</span>
              )}
              <span className="font-mono text-xs">팩터 {ratio}</span>
              {factorInline && (
                <span className="text-2xs text-gray-400 dark:text-gray-500">({factorInline})</span>
              )}
            </div>
          </div>
        );
      })()}

      <MlbDetailedFactorAnalysis
        homeTeam={home}
        awayTeam={away}
        bars={waterfallBars}
        values={waterfallInput}
      />

      <MlbFactorWaterfallChart
        homeTeam={home}
        awayTeam={away}
        input={waterfallInput}
      />

      <MlbRivalryMemorySurface
        homeTeam={home}
        awayTeam={away}
        asOfDate={date}
      />

      <MlbHistoricalAnalogMatchup
        homeTeam={home}
        awayTeam={away}
        externalGameId={schedule.external_game_id}
        asOfDate={date}
      />

      {pred.model_version && (
        <details className="bg-gray-50 dark:bg-[var(--color-surface-card)] rounded-lg px-4 py-2 text-xs">
          <summary className="cursor-pointer text-gray-500 dark:text-gray-400">
            모델 메타 정보
          </summary>
          <div className="mt-2 space-y-1 text-gray-600 dark:text-gray-300">
            <p>
              정량 모델: <span className="font-mono">{pred.model_version}</span>
              {pred.debate_version && (
                <>
                  {' · 토론 버전 '}
                  <span className="font-mono">{pred.debate_version}</span>
                </>
              )}
              {predictionLeadHours !== null && (
                <>
                  {' · 경기 '}
                  <span className="font-mono">
                    {predictionLeadHours >= 1 ? `${predictionLeadHours}시간` : '1시간 이내'}
                  </span>
                  {' 전 예측 생성'}
                </>
              )}
            </p>
          </div>
        </details>
      )}

      <footer className="border-t border-gray-200 dark:border-[var(--color-border)] pt-4">
        <ShareButtons
          url={pageUrl}
          title={`${awayFullName} vs ${homeFullName} MLB AI 승부예측 분석`}
          text={`${date} ${awayFullName} vs ${homeFullName} 세이버메트릭스 기반 AI 분석`}
        />
      </footer>

      {(() => {
        const pair = mlbCanonicalPair(home, away);
        const items: RelatedLink[] = [
          { href: `/mlb/team/${home}`, label: `${homeFullName} 팀 프로필`, hint: '시즌 통계' },
          { href: `/mlb/team/${away}`, label: `${awayFullName} 팀 프로필`, hint: '시즌 통계' },
          ...(pair ? [{ href: pair.path, label: `${mlbShortTeamName(away)} vs ${mlbShortTeamName(home)} 매치업`, hint: '팩터 비교 + 상대전적' }] : []),
          { href: `/mlb/games/${date}`, label: `${date} 전체 경기`, hint: '같은 날짜 다른 경기' },
        ];
        return <RelatedLinks title="관련 페이지" items={items} />;
      })()}
    </article>
  );
}

