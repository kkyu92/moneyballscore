import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  MLB_TEAMS,
  MLB_TEAMS_PRE_RENDER,
  SMALL_SAMPLE_N,
  PARK_FACTOR_HITTER_MIN,
  PARK_FACTOR_PITCHER_MAX,
  type MlbTeamCode,
  mlbShortTeamName,
  MLB_GAMES_PER_TEAM, SITE_URL, ACCURACY_GOOD_RATE, ACCURACY_MID_RATE,
  MLB_FACTOR_PICK_STRONG,
  MLB_FACTOR_PICK_COMPLETE,
  MARGIN_BLOWOUT_THRESHOLD,
  MARGIN_CLOSE_GAME_THRESHOLD,
} from "@moneyball/shared";
import { MLB_FACTOR_COUNTS } from "@moneyball/kbo-data";
import { buildMlbTeamProfile } from "@/lib/mlb/buildMlbTeamProfile";
import { buildMlbTeamEloTrend } from "@/lib/mlb/buildMlbTeamEloTrend";
import { buildMlbTeamUpcoming } from "@/lib/mlb/buildMlbTeamUpcoming";
import { buildMlbDivisionStandings, findMlbTeamDivisionRank } from "@/lib/mlb/buildMlbStandings";
import { mlbPairsForTeam } from "@/lib/mlb/mlbCanonicalPair";
import { getMlbConvergencePickTeamStats } from "@/lib/analysis/convergenceRecord";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { EmptyState } from "@/components/shared/EmptyState";
import { RelatedLinks, type RelatedLink } from "@/components/shared/RelatedLinks";
import { MlbTeamEloChart } from "@/components/teams/MlbTeamEloChart";
import { MlbTeamConvergencePickRecord } from "@/components/teams/MlbTeamConvergencePickRecord";
import { MlbTeamLogo } from "@/components/shared/MlbTeamLogo";
import { captureFallback } from "@/lib/observability/captureFallback";
import { TeamRecentGamesFilter } from "@/components/teams/TeamRecentGamesFilter";
import { OG_IMAGE_MLB } from "@/lib/og-images";

export const revalidate = 1800; // MLB_LIVE_ISR_SECONDS (Next.js 16 Turbopack: literal required)

interface PageProps {
  params: Promise<{ code: string }>;
}

function isMlbTeamCode(v: string): v is MlbTeamCode {
  return v in MLB_TEAMS;
}

function fmtFip(v: number | null): string {
  return v != null ? v.toFixed(2) : "-";
}
function fmtWoba(v: number | null): string {
  return v != null ? v.toFixed(3) : "-";
}
function fmtPct(v: number | null): string {
  if (v == null) return "-";
  return `${Math.round(v * 100)}%`;
}
function fmtElo(v: number | null): string {
  return v != null ? v.toFixed(0) : "-";
}
// mlb_team_stats 의 pull/cent/oppo/gb/fb/hard_hit, predictions.*_lineup_barrel_pct 는
// 이미 raw percent 스케일로 저장(Baseball Savant brl_percent 그대로 / fangraphs-mlb.ts
// `* 100`) — fmtPct(0~1 fraction 가정)와 다른 스케일이라 별도 포매터 필요. cycle 2158
// review-code heavy: lineupBarrelPct 가 fmtPct 오용(850% 표시)으로 fmtRawPct 이관.
function fmtRawPct(v: number | null): string {
  return v != null ? `${v.toFixed(1)}%` : "-";
}
function fmtDegree(v: number | null): string {
  return v != null ? `${v.toFixed(1)}°` : "-";
}
// cycle 2217 review-code heavy: gb===0 특수 케이스가 "공동 1위" 로 표시돼 바로 앞
// {divisionRank.rank}위 (positional rank, 예: 2위) 와 동시 노출 시 "2위 · 공동 1위"
// 자기모순 문구가 됨 — leader 대비 GB=0 인 팀도 array 정렬상 2위 이하로 밀릴 수 있음
// (승수 등 tie-break). rank 는 이미 배지 앞부분에 표시되므로 여기선 항상 수치 GB만 표시.
function fmtGamesBehind(gb: number | null): string {
  if (gb === null) return "";
  return ` · ${gb % 1 === 0 ? `${gb}.0` : gb}경기차`;
}

export function generateStaticParams() {
  return MLB_TEAMS_PRE_RENDER.map((code) => ({ code }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  if (!isMlbTeamCode(code)) return {};
  const meta = MLB_TEAMS[code];
  const title = `${meta.name} — MLB 팀 프로필 | MoneyBall Score`;
  const description = `${meta.name} (${meta.league} ${meta.division}) 시즌 예측 기록 · 홈구장 ${meta.stadium} (파크팩터 ${meta.parkPf}) · ${MLB_FACTOR_COUNTS.total}팩터 (KBO ${MLB_FACTOR_COUNTS.kbo} + Statcast ${MLB_FACTOR_COUNTS.statcast}) 집계.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/mlb/team/${code}`,
      languages: {
        en: `${SITE_URL}/en/mlb/team/${code}`,
        ko: `${SITE_URL}/mlb/team/${code}`,
      },
    },
    openGraph: {
      images: [OG_IMAGE_MLB],
      title,
      description,
      url: `${SITE_URL}/mlb/team/${code}`,
      type: "profile",
      locale: "ko_KR",
      siteName: "MoneyBall Score",
    },
    twitter: {
      images: [OG_IMAGE_MLB.url],
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function MlbTeamPage({ params }: PageProps) {
  const { code } = await params;
  if (!isMlbTeamCode(code)) notFound();

  const profile = await buildMlbTeamProfile(code);
  if (!profile) notFound();

  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  // wave-625: 팀별 강수렴/완전수렴 픽 성적 — matchup 페이지의 두 팀 한정 집계와 별개로
  // 시즌 전체 기준 (TeamConvergencePickRecord KBO wave-607 대응).
  // cycle 3393 review-code heavy fix — buildMlbTeamProfile 은 내부에서 mlb_team_stats/
  // mlb_schedule/predictions DB 오류를 catch-and-log 로 흡수(fail-silent)하지만 그동안
  // degraded 플래그가 없어 dbDegraded 에 전혀 반영되지 않았음(matchup 페이지는 cycle 3247
  // 부터 profile.degraded 를 합류시켰는데 team 페이지만 누락 — DB 장애 시 "데이터 없음"과
  // "일시 장애"를 구분 못 하는 silent drift). buildMlbTeamProfile 에 degraded 필드 추가 후 합류.
  const [eloTrendR, upcomingR, strongTeamStatsR, completeTeamStatsR, divisionStandingsR] = await Promise.allSettled([
    buildMlbTeamEloTrend(code),
    buildMlbTeamUpcoming(code),
    getMlbConvergencePickTeamStats(MLB_FACTOR_PICK_STRONG),
    getMlbConvergencePickTeamStats(MLB_FACTOR_PICK_COMPLETE),
    buildMlbDivisionStandings(),
  ]);

  const eloTrend = eloTrendR.status === "fulfilled" ? eloTrendR.value : captureFallback(eloTrendR.reason, { points: [], degraded: true }, { route: "/mlb/team/[code]", source: "buildMlbTeamEloTrend" });
  const upcomingResult = upcomingR.status === "fulfilled" ? upcomingR.value : captureFallback(upcomingR.reason, { items: [], degraded: true }, { route: "/mlb/team/[code]", source: "buildMlbTeamUpcoming" });
  const upcoming = upcomingResult.items;
  const strongTeamStatsResult = strongTeamStatsR.status === "fulfilled" ? strongTeamStatsR.value : captureFallback(strongTeamStatsR.reason, { rows: [], degraded: true }, { route: "/mlb/team/[code]", source: "getMlbConvergencePickTeamStats(strong)" });
  const completeTeamStatsResult = completeTeamStatsR.status === "fulfilled" ? completeTeamStatsR.value : captureFallback(completeTeamStatsR.reason, { rows: [], degraded: true }, { route: "/mlb/team/[code]", source: "getMlbConvergencePickTeamStats(complete)" });
  const strongTeamStats = strongTeamStatsResult.rows;
  const completeTeamStats = completeTeamStatsResult.rows;
  const divisionStandingsResult = divisionStandingsR.status === "fulfilled" ? divisionStandingsR.value : captureFallback(divisionStandingsR.reason, null, { route: "/mlb/team/[code]", source: "buildMlbDivisionStandings" });
  const divisionStandings = divisionStandingsResult?.standings ?? null;

  const dbDegraded = profile.degraded || eloTrend.degraded || upcomingResult.degraded || strongTeamStatsResult.degraded || completeTeamStatsResult.degraded || (divisionStandingsResult?.degraded ?? true) || [eloTrendR, upcomingR, strongTeamStatsR, completeTeamStatsR, divisionStandingsR].some((r) => r.status === "rejected");

  const teamStrongStat = strongTeamStats.find((s) => s.teamCode === code);
  const teamCompleteStat = completeTeamStats.find((s) => s.teamCode === code);
  const divisionRank = divisionStandings
    ? findMlbTeamDivisionRank(divisionStandings, profile.league, profile.division, code)
    : null;

  const teamUrl = `${SITE_URL}/mlb/team/${code}`;
  const logoUrl = `${SITE_URL}/logos/mlb/${code}.svg`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsTeam",
    "@id": teamUrl,
    url: teamUrl,
    inLanguage: "ko-KR",
    name: profile.name,
    sport: "Baseball",
    logo: logoUrl,
    description: `MLB ${profile.name} 시즌 예측 기록 — 평균 선발 FIP ${fmtFip(profile.factorAverages.spFip)}, 적중률 ${fmtPct(profile.accuracyRate)}${profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (참고용, ${SMALL_SAMPLE_N}경기 미만)` : ""}, 홈구장 ${profile.stadium} (파크팩터 ${profile.parkPf}).`,
    location: { "@type": "Place", name: profile.stadium },
    memberOf: {
      "@type": "SportsOrganization",
      "@id": "https://www.mlb.com",
      url: "https://www.mlb.com",
      name: "Major League Baseball",
      alternateName: "MLB",
    },
    mainEntityOfPage: teamUrl,
  };

  const parkAdvantage =
    profile.parkPf >= PARK_FACTOR_HITTER_MIN ? "타자 친화" : profile.parkPf <= PARK_FACTOR_PITCHER_MAX ? "투수 친화" : "중립";

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: "/mlb", label: "MLB 분석" },
          { href: "/mlb/team", label: "팀" },
          { label: profile.name },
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

      <header className="space-y-3 border-b border-gray-200 dark:border-[var(--color-border)] pb-5">
        <div className="flex items-center gap-3 flex-wrap">
          <MlbTeamLogo team={code} size={40} className="rounded-full shrink-0" />
          <h1 className="text-3xl md:text-4xl font-bold">{profile.name}</h1>
          <span className="text-xs px-2 py-1 rounded bg-gray-100 dark:bg-[var(--color-surface-card)] text-gray-600 dark:text-gray-300 font-mono">
            {profile.league} {profile.division}
            {divisionRank && (
              <>
                {" "}
                {divisionRank.rank}위/{divisionRank.total}팀
                {fmtGamesBehind(divisionRank.gamesBehind)}
              </>
            )}
          </span>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {profile.city}
          <span className="mx-2 text-gray-300 dark:text-gray-600">·</span>
          홈구장 <span className="font-medium">{profile.stadium}</span>
          <span className="mx-2 text-gray-300 dark:text-gray-600">·</span>
          파크팩터 {profile.parkPf} ({parkAdvantage})
        </p>
      </header>

      <section aria-labelledby="mlb-team-summary-title">
        <h2 id="mlb-team-summary-title" className="sr-only">
          시즌 예측 요약
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">예측 경기</p>
            <p className="text-2xl font-bold mt-1">{profile.predictedGames}</p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">승자 예측 비율</p>
            <p className="text-2xl font-bold mt-1 font-mono">{fmtPct(profile.predictedWinRate)}</p>
            <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
              {profile.predictedWins}/{profile.predictedGames}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">적중률</p>
            <p
              className={`text-2xl font-bold mt-1 font-mono ${
                profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N
                  ? "text-gray-400 dark:text-gray-500"
                  : (profile.accuracyRate ?? 0) >= ACCURACY_GOOD_RATE
                    ? "text-brand-600 dark:text-brand-400"
                    : (profile.accuracyRate ?? 0) >= ACCURACY_MID_RATE
                      ? "text-yellow-600 dark:text-yellow-400"
                      : "text-red-600 dark:text-red-400"
              }`}
              title={
                profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N
                  ? `검증된 경기가 ${profile.verifiedN}경기뿐이라 참고용입니다 (${SMALL_SAMPLE_N}경기 이상부터 신뢰 가능)`
                  : undefined
              }
            >
              {fmtPct(profile.accuracyRate)}
            </p>
            <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
              검증 {profile.verifiedN}경기
              {profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N && (
                <span className="ml-1 text-gray-400 dark:text-gray-500">· 경기 수 적음</span>
              )}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">평균 선발 FIP</p>
            <p className="text-2xl font-bold mt-1 font-mono">
              {fmtFip(profile.factorAverages.spFip)}
            </p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="mlb-team-factors-title"
        className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
      >
        <h2 id="mlb-team-factors-title" className="text-lg font-bold mb-3">
          시즌 평균 팩터값 ({MLB_FACTOR_COUNTS.total}팩터 = KBO {MLB_FACTOR_COUNTS.kbo} + Statcast {MLB_FACTOR_COUNTS.statcast})
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-sm">
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">선발 FIP</p>
            <p className="font-mono font-semibold mt-1">{fmtFip(profile.factorAverages.spFip)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">타선 wOBA</p>
            <p className="font-mono font-semibold mt-1">
              {fmtWoba(profile.factorAverages.lineupWoba)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">불펜 FIP</p>
            <p className="font-mono font-semibold mt-1">
              {fmtFip(profile.factorAverages.bullpenFip)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">최근 폼</p>
            <p className="font-mono font-semibold mt-1">
              {fmtPct(profile.factorAverages.recentForm)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Elo</p>
            <p className="font-mono font-semibold mt-1">{fmtElo(profile.factorAverages.elo)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">타선 xwOBA</p>
            <p className="font-mono font-semibold mt-1">
              {fmtWoba(profile.factorAverages.lineupXwoba)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Barrel%</p>
            <p className="font-mono font-semibold mt-1">
              {fmtRawPct(profile.factorAverages.lineupBarrelPct)}
            </p>
          </div>
        </div>
      </section>

      {profile.battedBallProfile && (
        <section
          aria-labelledby="mlb-team-batted-ball-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="mlb-team-batted-ball-title" className="text-lg font-bold mb-3">
            타구 프로파일
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-sm">
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">당겨치기%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.pullPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">가운데%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.centPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">밀어치기%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.oppoPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">땅볼%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.gbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">뜬공%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.fbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">강한 타구%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.hardHitPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">라인드라이브%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.ldPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">내야 뜬공%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.iffbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">홈런/뜬공%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.hrFbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">평균 발사각</p>
              <p className="font-mono font-semibold mt-1">{fmtDegree(profile.battedBallProfile.launchAngle)}</p>
            </div>
          </div>
        </section>
      )}

      <MlbTeamConvergencePickRecord
        titleId="mlb-team-convergence-title"
        strongStat={teamStrongStat}
        completeStat={teamCompleteStat}
      />

      {eloTrend.points.length > 0 && (
        <section
          aria-labelledby="mlb-team-elo-trend-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="mlb-team-elo-trend-title" className="text-lg font-bold mb-1">
            Elo 레이팅 추이
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            시즌 경기별 Elo 변화 · 점선은 리그 평균
          </p>
          <MlbTeamEloChart points={eloTrend.points} teamCode={code} />
        </section>
      )}

      {upcoming.length > 0 && (
        <section
          aria-labelledby="mlb-team-upcoming-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="mlb-team-upcoming-title" className="text-lg font-bold">
              예정 경기 · 예측
            </h2>
            <Link
              href="/mlb/predictions"
              className="text-xs text-brand-500 hover:text-brand-600 transition-colors"
            >
              전체 예측 →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-2 pr-3 font-medium">일자</th>
                  <th className="py-2 pr-3 font-medium">상대</th>
                  <th className="py-2 pr-3 font-medium text-right">홈/원정</th>
                  <th className="py-2 font-medium text-right">모델 예측</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((u) => {
                  const ourWinProb =
                    u.homeWinProb != null
                      ? u.isHome
                        ? u.homeWinProb
                        : 1 - u.homeWinProb
                      : null;
                  const probPct =
                    ourWinProb != null ? Math.round(ourWinProb * 100) : null;
                  const slugA = u.isHome ? code : (u.opponentCode ?? "?");
                  const slugB = u.isHome ? (u.opponentCode ?? "?") : code;
                  const detailHref = `/mlb/games/${u.gameDate}/${slugA}-vs-${slugB}`;
                  return (
                    <tr
                      key={u.gameId}
                      className="border-b border-gray-100 dark:border-[var(--color-border)]"
                    >
                      <td className="py-2 pr-3 font-mono text-xs text-gray-600 dark:text-gray-300">
                        <Link href={detailHref} className="hover:text-brand-500">
                          {u.gameDate}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">
                        {u.opponentCode ? (
                          <Link href={`/mlb/team/${u.opponentCode}`} className="hover:text-brand-500">
                            {mlbShortTeamName(u.opponentCode)}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-right text-gray-600 dark:text-gray-300">
                        {u.isHome ? "홈" : "원정"}
                      </td>
                      <td className="py-2 text-right text-xs text-gray-700 dark:text-gray-200">
                        {u.predictedAsWinner ? "우리 팀 승" : "상대 팀 승"}
                        {probPct != null && (
                          <span className="text-gray-400 dark:text-gray-500 ml-1">
                            ({probPct}%)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {profile.recentGames.length > 0 && (() => {
        const homeN = profile.recentGames.filter((r) => r.isHome).length;
        const awayN = profile.recentGames.length - homeN;
        const correctN = profile.recentGames.filter((r) => r.isCorrect === true).length;
        const incorrectN = profile.recentGames.filter((r) => r.isCorrect === false).length;
        const filterCounts = {
          location: { all: profile.recentGames.length, home: homeN, away: awayN },
          result: { all: profile.recentGames.length, correct: correctN, incorrect: incorrectN },
        };
        return (
        <section
          aria-labelledby="mlb-team-recent-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <h2 id="mlb-team-recent-title" className="text-lg font-bold">
            최근 예측 기록
          </h2>
          {profile.streak && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              최근 {profile.streak.length}{profile.streak.result === "win" ? "연승" : "연패"} 중입니다
            </p>
          )}
          {profile.avgMargin && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              시즌 평균 득점 마진 {profile.avgMargin.avgMargin}점 ({profile.avgMargin.sampleSize}경기)
            </p>
          )}
          {(profile.blowout && profile.blowout.count > 0) ||
          (profile.closeGame && profile.closeGame.count > 0) ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {profile.blowout && profile.blowout.count > 0 &&
                `콜드게임(${MARGIN_BLOWOUT_THRESHOLD}점차 이상) ${profile.blowout.count}회 (${profile.blowout.sampleSize}경기 중)`}
              {profile.blowout && profile.blowout.count > 0 && profile.closeGame && profile.closeGame.count > 0 && " · "}
              {profile.closeGame && profile.closeGame.count > 0 &&
                `박빙 승부(${MARGIN_CLOSE_GAME_THRESHOLD}점차) ${profile.closeGame.count}회 (${profile.closeGame.sampleSize}경기 중)`}
            </p>
          ) : null}
          {profile.homeAwayEdge && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              홈/원정 성적 편차 — 홈 {profile.homeAwayEdge.homeWins}승/{profile.homeAwayEdge.homeGames}경기,
              원정 {profile.homeAwayEdge.awayWins}승/{profile.homeAwayEdge.awayGames}경기로 차이가 뚜렷합니다
            </p>
          )}
          {profile.recentRecord && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              최근 {profile.recentRecord.sampleSize}경기 {profile.recentRecord.wins}승 {profile.recentRecord.losses}패
            </p>
          )}
          <TeamRecentGamesFilter counts={filterCounts} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-2 pr-3 font-medium">일자</th>
                  <th className="py-2 pr-3 font-medium">상대</th>
                  <th className="py-2 pr-3 font-medium text-right">홈/원정</th>
                  <th className="py-2 pr-3 font-medium text-right">예측</th>
                  <th className="py-2 pr-3 font-medium text-right">점수</th>
                  <th className="py-2 font-medium text-right">결과</th>
                </tr>
              </thead>
              <tbody>
                {profile.recentGames.map((r) => {
                  const predictionLabel = r.predictedAsWinner ? "우리 팀" : "상대 팀";
                  const resultClass =
                    r.isCorrect == null
                      ? "text-gray-500 dark:text-gray-400"
                      : r.isCorrect
                        ? "text-brand-600 dark:text-brand-400"
                        : "text-red-600 dark:text-red-400";
                  const resultLabel =
                    r.isCorrect == null ? "예정" : r.isCorrect ? "적중" : "실패";
                  const slugA = r.isHome ? code : (r.opponentCode ?? "?");
                  const slugB = r.isHome ? (r.opponentCode ?? "?") : code;
                  const detailHref = `/mlb/games/${r.gameDate}/${slugA}-vs-${slugB}`;
                  const locationAttr = r.isHome ? "home" : "away";
                  const resultAttr =
                    r.isCorrect == null ? "pending" : r.isCorrect ? "correct" : "incorrect";
                  return (
                    <tr
                      key={r.gameId}
                      data-team-game-location={locationAttr}
                      data-team-game-result={resultAttr}
                      className="border-b border-gray-100 dark:border-[var(--color-border)]"
                    >
                      <td className="py-2 pr-3 font-mono text-xs text-gray-600 dark:text-gray-300">
                        {r.gameDate}
                      </td>
                      <td className="py-2 pr-3">
                        <Link href={detailHref} className="hover:text-brand-500">
                          {r.opponentName ?? "-"}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-xs text-right text-gray-600 dark:text-gray-300">
                        {r.isHome ? "홈" : "원정"}
                      </td>
                      <td className="py-2 pr-3 text-right text-xs text-gray-700 dark:text-gray-200">
                        {predictionLabel}
                        {r.confidence != null && (
                          <span className="text-gray-400 dark:text-gray-500 ml-1">
                            ({Math.round(r.confidence * 100)}%)
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">
                        {r.ourScore != null && r.opponentScore != null
                          ? `${r.ourScore}-${r.opponentScore}`
                          : "-"}
                      </td>
                      <td className={`py-2 text-right text-xs ${resultClass}`}>{resultLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        );
      })()}

      {profile.predictedGames === 0 && (
        <EmptyState
          size="lg"
          icon="⚾"
          title={`${profile.shortName}의 MLB 예측 기록이 아직 없습니다`}
          description={`MLB ${MLB_GAMES_PER_TEAM}경기 시즌 데이터가 누적되면 자동으로 집계됩니다.`}
        />
      )}

      {(() => {
        const matchups: RelatedLink[] = mlbPairsForTeam(code)
          .slice(0, 9)
          .map((p) => {
            const opponent = p.codeA === code ? p.codeB : p.codeA;
            return {
              href: p.path,
              label: `vs ${mlbShortTeamName(opponent)}`,
            };
          });
        return <RelatedLinks title="다른 팀과 매치업" items={matchups} />;
      })()}

      {(() => {
        const others: RelatedLink[] = (Object.keys(MLB_TEAMS) as MlbTeamCode[])
          .filter((c) => c !== code)
          .slice(0, 9)
          .map((c) => ({
            href: `/mlb/team/${c}`,
            label: mlbShortTeamName(c),
            hint: MLB_TEAMS[c].stadium,
          }));
        return <RelatedLinks title="다른 MLB 팀 프로필" items={others} />;
      })()}
    </article>
  );
}
