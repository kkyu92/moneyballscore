import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  KBO_TEAMS,
  SMALL_SAMPLE_N,
  PARK_FACTOR_HITTER_MIN,
  PARK_FACTOR_PITCHER_MAX,
  type TeamCode,
  shortTeamName, SITE_URL,
  KBO_OFFICIAL_URL,
  ACCURACY_GOOD_RATE,
  ACCURACY_MID_RATE,
  confToWinProb,
  FACTOR_PICK_STRONG,
  FACTOR_PICK_COMPLETE,
  MARGIN_BLOWOUT_THRESHOLD,
  MARGIN_CLOSE_GAME_THRESHOLD,
} from '@moneyball/shared';
import { buildTeamProfile } from "@/lib/teams/buildTeamProfile";
import { buildTeamEloTrend } from "@/lib/teams/buildTeamEloTrend";
import { buildTeamUpcoming } from "@/lib/teams/buildTeamUpcoming";
import { pairsForTeam } from "@/lib/matchup/canonicalPair";
import { getConvergencePickTeamStats } from "@/lib/analysis/convergenceRecord";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { FACTOR_LABELS_TECHNICAL } from "@/lib/predictions/factorLabels";
import { TeamLogo } from "@/components/shared/TeamLogo";
import { TeamEloChart } from "@/components/teams/TeamEloChart";
import { TeamRecentGamesFilter } from "@/components/teams/TeamRecentGamesFilter";
import { TeamConvergencePickRecord } from "@/components/teams/TeamConvergencePickRecord";
import { EmptyState } from "@/components/shared/EmptyState";
import { RelatedLinks, type RelatedLink } from "@/components/shared/RelatedLinks";
import { captureFallback } from "@/lib/observability/captureFallback";
import { OG_IMAGE_KBO } from "@/lib/og-images";

export const revalidate = 1800; // TEAMS_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ code: string }>;
}

function isTeamCode(v: string): v is TeamCode {
  return v in KBO_TEAMS;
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

function fmtDecimal1(v: number | null): string {
  return v != null ? v.toFixed(1) : "-";
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { code } = await params;
  if (!isTeamCode(code)) return {};
  const profile = await buildTeamProfile(code);
  if (!profile) return {};
  const title = `${profile.name} — 팀 프로필`;
  const sampleHint = profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (참고용, ${SMALL_SAMPLE_N}경기 미만)` : "";
  const description = `${profile.name} 시즌 예측 기록 · 평균 선발 FIP ${fmtFip(profile.factorAverages.spFip)} · 적중률 ${fmtPct(profile.accuracyRate)}${sampleHint} · 홈구장 ${profile.stadium} (파크팩터 ${profile.parkPf}).`;

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/teams/${code}` },
    openGraph: {
      images: [OG_IMAGE_KBO],
      title,
      description,
      url: `${SITE_URL}/teams/${code}`,
      type: "profile",
      locale: "ko_KR",
      siteName: "MoneyBall Score",
    },
    twitter: {
      images: [OG_IMAGE_KBO.url],
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function TeamPage({ params }: PageProps) {
  const { code } = await params;
  if (!isTeamCode(code)) notFound();

  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  // buildTeamProfile 은 내부적으로 DB 오류를 catch 해 degraded 플래그로 반환 (fail-loud 아님) —
  // 동시성 유지 위해 별도 promise 로 분리, profile.degraded 를 아래 dbDegraded 에 합류.
  const profilePromise = buildTeamProfile(code);
  const [eloTrendR, upcomingR, strongTeamStatsR, completeTeamStatsR] = await Promise.allSettled([
    buildTeamEloTrend(code),
    buildTeamUpcoming(code),
    // wave-607: 팀별 강수렴/완전수렴 픽 성적 — analysis/seasons/reviews 허브·monthly·weekly 재사용
    getConvergencePickTeamStats(FACTOR_PICK_STRONG),
    getConvergencePickTeamStats(FACTOR_PICK_COMPLETE),
  ]);
  const profile = await profilePromise;
  if (!profile) notFound();

  const eloTrend = eloTrendR.status === "fulfilled" ? eloTrendR.value : captureFallback(eloTrendR.reason, { points: [], degraded: true }, { route: "/teams/[code]", source: "buildTeamEloTrend" });
  const upcomingResult = upcomingR.status === "fulfilled" ? upcomingR.value : captureFallback(upcomingR.reason, { items: [], degraded: true }, { route: "/teams/[code]", source: "buildTeamUpcoming" });
  const upcoming = upcomingResult.items;
  const strongTeamStatsResult = strongTeamStatsR.status === "fulfilled" ? strongTeamStatsR.value : captureFallback(strongTeamStatsR.reason, { rows: [], degraded: true }, { route: "/teams/[code]", source: "getConvergencePickTeamStats(strong)" });
  const completeTeamStatsResult = completeTeamStatsR.status === "fulfilled" ? completeTeamStatsR.value : captureFallback(completeTeamStatsR.reason, { rows: [], degraded: true }, { route: "/teams/[code]", source: "getConvergencePickTeamStats(complete)" });
  const strongTeamStats = strongTeamStatsResult.rows;
  const completeTeamStats = completeTeamStatsResult.rows;

  const dbDegraded = profile.degraded || eloTrend.degraded || upcomingResult.degraded || strongTeamStatsResult.degraded || completeTeamStatsResult.degraded || [eloTrendR, strongTeamStatsR, completeTeamStatsR].some((r) => r.status === "rejected");

  const teamStrongStat = strongTeamStats.find((s) => s.teamCode === code);
  const teamCompleteStat = completeTeamStats.find((s) => s.teamCode === code);

  const teamUrl = `${SITE_URL}/teams/${code}`;
  const logoUrl = `${SITE_URL}/logos/${code}.png`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsTeam",
    "@id": teamUrl,
    url: teamUrl,
    name: profile.name,
    sport: "Baseball",
    logo: logoUrl,
    description: `KBO ${profile.name} 시즌 예측 기록 — 평균 선발 FIP ${fmtFip(profile.factorAverages.spFip)}, 적중률 ${fmtPct(profile.accuracyRate)}${profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (참고용, ${SMALL_SAMPLE_N}경기 미만)` : ""}, 홈구장 ${profile.stadium} (파크팩터 ${profile.parkPf}).`.replace(/\s+/g, " ").trim(),
    location: {
      "@type": "Place",
      name: profile.stadium,
    },
    memberOf: {
      "@type": "SportsOrganization",
      "@id": KBO_OFFICIAL_URL,
      url: KBO_OFFICIAL_URL,
      name: "KBO 리그",
      alternateName: "Korea Baseball Organization",
    },
    mainEntityOfPage: teamUrl,
  };

  const parkAdvantage =
    profile.parkPf >= PARK_FACTOR_HITTER_MIN
      ? "타자 친화"
      : profile.parkPf <= PARK_FACTOR_PITCHER_MAX
        ? "투수 친화"
        : "중립";

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: '/teams', label: '팀 프로필' },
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
          <TeamLogo team={profile.code} size={40} className="shrink-0" />
          <h1 className="text-3xl md:text-4xl font-bold">{profile.name}</h1>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          홈구장 <span className="font-medium">{profile.stadium}</span>
          <span className="mx-2 text-gray-300 dark:text-gray-600">·</span>
          파크팩터 {profile.parkPf} ({parkAdvantage})
          <span className="text-xs text-gray-400 dark:text-gray-500 ml-2">
            {profile.parkNote}
          </span>
        </p>
      </header>

      <section aria-labelledby="team-summary-title">
        <h2 id="team-summary-title" className="sr-only">
          시즌 예측 요약
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">예측 경기</p>
            <p className="text-2xl font-bold mt-1">{profile.predictedGames}</p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              승자 예측 비율
            </p>
            <p className="text-2xl font-bold mt-1 font-mono">
              {fmtPct(profile.predictedWinRate)}
            </p>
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
                <span className="ml-1 text-gray-400 dark:text-gray-500">
                  · 경기 수 적음
                </span>
              )}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              평균 선발 FIP
            </p>
            <p className="text-2xl font-bold mt-1 font-mono">
              {fmtFip(profile.factorAverages.spFip)}
            </p>
          </div>
        </div>
      </section>

      <TeamConvergencePickRecord
        titleId="team-convergence-title"
        strongStat={teamStrongStat}
        completeStat={teamCompleteStat}
      />

      <section
        aria-labelledby="team-factors-title"
        className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
      >
        <h2 id="team-factors-title" className="text-lg font-bold mb-3">
          시즌 평균 팩터값
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-sm">
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.sp_fip}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtFip(profile.factorAverages.spFip)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.sp_xfip}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtFip(profile.factorAverages.spXfip)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.lineup_woba}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtWoba(profile.factorAverages.lineupWoba)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.bullpen_fip}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtFip(profile.factorAverages.bullpenFip)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.recent_form}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtPct(profile.factorAverages.recentForm)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.elo}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtElo(profile.factorAverages.elo)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.sfr}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtDecimal1(profile.factorAverages.sfr)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {FACTOR_LABELS_TECHNICAL.war}
            </p>
            <p className="font-mono font-semibold mt-1">
              {fmtDecimal1(profile.factorAverages.warTotal)}
            </p>
          </div>
        </div>
      </section>

      {eloTrend.points.length > 0 && (
        <section
          aria-labelledby="team-elo-trend-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="team-elo-trend-title" className="text-lg font-bold mb-1">
            Elo 레이팅 추이
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            시즌 경기별 Elo 변화 · 점선은 리그 평균
          </p>
          <TeamEloChart points={eloTrend.points} teamCode={profile.code} />
        </section>
      )}

      {profile.topPitchers.length > 0 && (
        <section
          aria-labelledby="team-pitchers-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="team-pitchers-title" className="text-lg font-bold mb-3">
            주요 선발 투수
          </h2>
          <div className="space-y-2">
            {profile.topPitchers.map((p, idx) => (
              <Link
                key={p.playerId}
                href={`/players/${p.playerId}`}
                className="flex items-center justify-between p-3 rounded-lg bg-gray-50 dark:bg-[var(--color-surface-card)] hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="text-gray-400 dark:text-gray-500 font-mono text-sm">
                    {idx + 1}
                  </span>
                  <span className="font-semibold">{p.nameKo}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {p.appearances}등판
                  </span>
                </div>
                <span className="font-mono text-sm font-semibold">
                  FIP {fmtFip(p.avgFip)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="team-matchups-title" className="space-y-3">
        <h2 id="team-matchups-title" className="text-lg font-bold">
          주요 매치업
        </h2>
        <div className="flex flex-wrap gap-2">
          {pairsForTeam(profile.code).map((p) => {
            const other =
              p.codeA === profile.code ? p.codeB : p.codeA;
            const otherName = shortTeamName(other);
            return (
              <Link
                key={p.path}
                href={p.path}
                className="inline-flex items-center gap-2 text-sm px-3 py-1.5 rounded-full border border-gray-200 dark:border-[var(--color-border)] hover:border-brand-500 hover:text-brand-500 transition-colors"
              >
                <TeamLogo team={other as TeamCode} size={20} />
                vs {otherName}
              </Link>
            );
          })}
        </div>
      </section>

      {upcoming.length > 0 && (
        <section
          aria-labelledby="team-upcoming-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="team-upcoming-title" className="text-lg font-bold">
              예정 경기 · 예측
            </h2>
            <Link
              href="/predictions"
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
                  const timeStr = u.gameTime ? u.gameTime.slice(0, 5) : null;
                  return (
                    <tr
                      key={u.gameId}
                      className="border-b border-gray-100 dark:border-[var(--color-border)]"
                    >
                      <td className="py-2 pr-3 font-mono text-xs text-gray-600 dark:text-gray-300">
                        <Link
                          href={`/predictions/${u.gameDate}`}
                          className="hover:text-brand-500"
                        >
                          {u.gameDate}
                        </Link>
                        {timeStr && (
                          <span className="text-gray-400 dark:text-gray-500 ml-1">
                            {timeStr}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Link
                          href={`/analysis/game/${u.gameId}`}
                          className="hover:text-brand-500"
                        >
                          {u.opponentName}
                        </Link>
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
          aria-labelledby="team-recent-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <h2 id="team-recent-title" className="text-lg font-bold">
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
                  const predictionLabel = r.predictedAsWinner
                    ? "우리 팀"
                    : "상대 팀";
                  const resultClass =
                    r.isCorrect == null
                      ? "text-gray-500 dark:text-gray-400"
                      : r.isCorrect
                        ? "text-brand-600 dark:text-brand-400"
                        : "text-red-600 dark:text-red-400";
                  const resultLabel =
                    r.isCorrect == null
                      ? "예정"
                      : r.isCorrect
                        ? "적중"
                        : "실패";
                  const locationAttr = r.isHome ? "home" : "away";
                  const resultAttr =
                    r.isCorrect == null
                      ? "pending"
                      : r.isCorrect
                        ? "correct"
                        : "incorrect";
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
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Link
                          href={`/analysis/game/${r.gameId}`}
                          className="hover:text-brand-500"
                        >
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
                            ({Math.round(confToWinProb(r.confidence) * 100)}%)
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">
                        {r.ourScore != null && r.opponentScore != null
                          ? `${r.ourScore}-${r.opponentScore}`
                          : "-"}
                      </td>
                      <td className={`py-2 text-right text-xs ${resultClass}`}>
                        {resultLabel}
                      </td>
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
          title={`${profile.shortName}의 예측 기록이 아직 없습니다`}
          description="시즌 경기가 진행되면 자동으로 집계됩니다."
        />
      )}

      {(() => {
        const others: RelatedLink[] = (Object.keys(KBO_TEAMS) as TeamCode[])
          .filter((c) => c !== code)
          .map((c) => ({
            href: `/teams/${c}`,
            label: shortTeamName(c),
            hint: KBO_TEAMS[c].stadium,
          }));
        return <RelatedLinks title="다른 팀 프로필" items={others} />;
      })()}
    </article>
  );
}
