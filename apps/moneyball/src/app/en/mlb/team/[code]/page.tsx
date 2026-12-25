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
import { OG_IMAGE_MLB_EN } from "@/lib/og-images";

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
// mlb_team_stats pull/cent/oppo/gb/fb/hard_hit, predictions.*_lineup_barrel_pct are already
// raw percent scale (Baseball Savant brl_percent as-is / fangraphs-mlb.ts `* 100`) — different
// scale from fmtPct (assumes 0-1 fraction), needs its own formatter. cycle 2158 review-code
// heavy: lineupBarrelPct was misusing fmtPct (rendered as 850%), moved to fmtRawPct.
function fmtRawPct(v: number | null): string {
  return v != null ? `${v.toFixed(1)}%` : "-";
}
function fmtDegree(v: number | null): string {
  return v != null ? `${v.toFixed(1)}°` : "-";
}
// KO parity (fmtGamesBehind, page.tsx cycle 2217): rank badge already shows position,
// so this only renders the numeric GB gap.
function fmtGamesBehind(gb: number | null): string {
  if (gb === null) return "";
  return ` · GB ${gb % 1 === 0 ? `${gb}.0` : gb}`;
}

export function generateStaticParams() {
  return MLB_TEAMS_PRE_RENDER.map((code) => ({ code }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  if (!isMlbTeamCode(code)) return {};
  const meta = MLB_TEAMS[code];
  const title = `${meta.name} — MLB Team Profile | MoneyBall Score`;
  const description = `${meta.name} (${meta.league} ${meta.division}) season prediction records · Home stadium ${meta.stadium} (park factor ${meta.parkPf}) · ${MLB_FACTOR_COUNTS.total}-factor model (KBO ${MLB_FACTOR_COUNTS.kbo} + Statcast ${MLB_FACTOR_COUNTS.statcast}) aggregates.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/en/mlb/team/${code}`,
      languages: {
        en: `${SITE_URL}/en/mlb/team/${code}`,
        ko: `${SITE_URL}/mlb/team/${code}`,
      },
    },
    openGraph: {
      images: [OG_IMAGE_MLB_EN],
      title,
      description,
      url: `${SITE_URL}/en/mlb/team/${code}`,
      type: "profile",
      locale: "en_US",
      siteName: "MoneyBall Score",
    },
    twitter: {
      images: [OG_IMAGE_MLB_EN.url],
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function MlbTeamPageEn({ params }: PageProps) {
  const { code } = await params;
  if (!isMlbTeamCode(code)) notFound();

  const profile = await buildMlbTeamProfile(code);
  if (!profile) notFound();

  // Promise.allSettled lets us tell a backend outage apart from "no data yet" —
  // the fulfilled/rejected status is a pure derived value (no `let` reassignment
  // inside the component body, which this repo's lint rule blocks).
  // wave-625: per-team strong/complete convergence pick record — season-wide,
  // separate from the two-team aggregate on the matchup page (KBO wave-607 parity).
  // cycle 3393 review-code heavy fix — buildMlbTeamProfile absorbs mlb_team_stats/
  // mlb_schedule/predictions DB errors via catch-and-log (fail-silent) but had no
  // degraded flag, so dbDegraded never reflected it (the matchup page started folding
  // in profile.degraded at cycle 3247 — only the team page was missing this, meaning
  // a DB outage looked identical to "team genuinely has no data"). Added degraded to
  // buildMlbTeamProfile and fold it in here.
  const [eloTrendR, upcomingR, strongTeamStatsR, completeTeamStatsR, divisionStandingsR] = await Promise.allSettled([
    buildMlbTeamEloTrend(code),
    buildMlbTeamUpcoming(code),
    getMlbConvergencePickTeamStats(MLB_FACTOR_PICK_STRONG),
    getMlbConvergencePickTeamStats(MLB_FACTOR_PICK_COMPLETE),
    buildMlbDivisionStandings(),
  ]);

  const eloTrend = eloTrendR.status === "fulfilled" ? eloTrendR.value : captureFallback(eloTrendR.reason, { points: [], degraded: true }, { route: "/en/mlb/team/[code]", source: "buildMlbTeamEloTrend" });
  const upcomingResult = upcomingR.status === "fulfilled" ? upcomingR.value : captureFallback(upcomingR.reason, { items: [], degraded: true }, { route: "/en/mlb/team/[code]", source: "buildMlbTeamUpcoming" });
  const upcoming = upcomingResult.items;
  const strongTeamStatsResult = strongTeamStatsR.status === "fulfilled" ? strongTeamStatsR.value : captureFallback(strongTeamStatsR.reason, { rows: [], degraded: true }, { route: "/en/mlb/team/[code]", source: "getMlbConvergencePickTeamStats(strong)" });
  const completeTeamStatsResult = completeTeamStatsR.status === "fulfilled" ? completeTeamStatsR.value : captureFallback(completeTeamStatsR.reason, { rows: [], degraded: true }, { route: "/en/mlb/team/[code]", source: "getMlbConvergencePickTeamStats(complete)" });
  const strongTeamStats = strongTeamStatsResult.rows;
  const completeTeamStats = completeTeamStatsResult.rows;
  const divisionStandingsResult = divisionStandingsR.status === "fulfilled" ? divisionStandingsR.value : captureFallback(divisionStandingsR.reason, null, { route: "/en/mlb/team/[code]", source: "buildMlbDivisionStandings" });
  const divisionStandings = divisionStandingsResult?.standings ?? null;

  const dbDegraded = profile.degraded || eloTrend.degraded || upcomingResult.degraded || strongTeamStatsResult.degraded || completeTeamStatsResult.degraded || (divisionStandingsResult?.degraded ?? true) || [eloTrendR, upcomingR, strongTeamStatsR, completeTeamStatsR, divisionStandingsR].some((r) => r.status === "rejected");

  const teamStrongStat = strongTeamStats.find((s) => s.teamCode === code);
  const teamCompleteStat = completeTeamStats.find((s) => s.teamCode === code);
  const divisionRank = divisionStandings
    ? findMlbTeamDivisionRank(divisionStandings, profile.league, profile.division, code)
    : null;

  const teamUrl = `${SITE_URL}/en/mlb/team/${code}`;
  const logoUrl = `${SITE_URL}/logos/mlb/${code}.svg`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsTeam",
    "@id": teamUrl,
    url: teamUrl,
    inLanguage: "en-US",
    name: profile.name,
    sport: "Baseball",
    logo: logoUrl,
    description: `MLB ${profile.name} season predictions — avg SP FIP ${fmtFip(profile.factorAverages.spFip)}, accuracy ${fmtPct(profile.accuracyRate)}${profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (small sample n<${SMALL_SAMPLE_N})` : ""}, home stadium ${profile.stadium} (park factor ${profile.parkPf}).`,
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
    profile.parkPf >= PARK_FACTOR_HITTER_MIN ? "Hitter-friendly" : profile.parkPf <= PARK_FACTOR_PITCHER_MAX ? "Pitcher-friendly" : "Neutral";

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: "/en/mlb", label: "MLB Analysis" },
          { href: "/en/mlb/team", label: "Teams" },
          { label: profile.name },
        ]}
        locale="en"
      />

      {dbDegraded && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          Some information may be temporarily unavailable due to a service issue. Please try again shortly.
        </div>
      )}

      <header className="space-y-3 border-b border-gray-200 dark:border-[var(--color-border)] pb-5">
        <div className="flex items-center gap-3 flex-wrap">
          <MlbTeamLogo team={code} size={40} className="rounded-full shrink-0" locale="en" />
          <h1 className="text-3xl md:text-4xl font-bold">{profile.name}</h1>
          <span className="text-xs px-2 py-1 rounded bg-gray-100 dark:bg-[var(--color-surface-card)] text-gray-600 dark:text-gray-300 font-mono">
            {profile.league} {profile.division}
            {divisionRank && (
              <>
                {" "}
                {divisionRank.rank}/{divisionRank.total}
                {fmtGamesBehind(divisionRank.gamesBehind)}
              </>
            )}
          </span>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {profile.city}
          <span className="mx-2 text-gray-300 dark:text-gray-600">·</span>
          Home stadium <span className="font-medium">{profile.stadium}</span>
          <span className="mx-2 text-gray-300 dark:text-gray-600">·</span>
          Park factor {profile.parkPf} ({parkAdvantage})
        </p>
      </header>

      <section aria-labelledby="mlb-team-summary-title">
        <h2 id="mlb-team-summary-title" className="sr-only">
          Season Prediction Summary
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">Predicted Games</p>
            <p className="text-2xl font-bold mt-1">{profile.predictedGames}</p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">Predicted Win Rate</p>
            <p className="text-2xl font-bold mt-1 font-mono">{fmtPct(profile.predictedWinRate)}</p>
            <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
              {profile.predictedWins}/{profile.predictedGames}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">Accuracy</p>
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
                  ? `Only ${profile.verifiedN} verified games — treat as reference (reliable at ${SMALL_SAMPLE_N}+)`
                  : undefined
              }
            >
              {fmtPct(profile.accuracyRate)}
            </p>
            <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
              {profile.verifiedN} verified games
              {profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N && (
                <span className="ml-1 text-gray-400 dark:text-gray-500">· small sample</span>
              )}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">Avg SP FIP</p>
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
          Season Average Factor Values ({MLB_FACTOR_COUNTS.total} factors = KBO {MLB_FACTOR_COUNTS.kbo} + Statcast {MLB_FACTOR_COUNTS.statcast})
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-sm">
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">SP FIP</p>
            <p className="font-mono font-semibold mt-1">{fmtFip(profile.factorAverages.spFip)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Lineup wOBA</p>
            <p className="font-mono font-semibold mt-1">
              {fmtWoba(profile.factorAverages.lineupWoba)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Bullpen FIP</p>
            <p className="font-mono font-semibold mt-1">
              {fmtFip(profile.factorAverages.bullpenFip)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Recent Form</p>
            <p className="font-mono font-semibold mt-1">
              {fmtPct(profile.factorAverages.recentForm)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Elo</p>
            <p className="font-mono font-semibold mt-1">{fmtElo(profile.factorAverages.elo)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Lineup xwOBA</p>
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
            Batted-Ball Profile
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-sm">
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Pull%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.pullPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Cent%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.centPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Oppo%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.oppoPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">GB%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.gbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">FB%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.fbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Hard-Hit%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.hardHitPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">LD%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.ldPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">IFFB%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.iffbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">HR/FB%</p>
              <p className="font-mono font-semibold mt-1">{fmtRawPct(profile.battedBallProfile.hrFbPct)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Avg Launch Angle</p>
              <p className="font-mono font-semibold mt-1">{fmtDegree(profile.battedBallProfile.launchAngle)}</p>
            </div>
          </div>
        </section>
      )}

      <MlbTeamConvergencePickRecord
        titleId="mlb-team-convergence-title"
        strongStat={teamStrongStat}
        completeStat={teamCompleteStat}
        locale="en"
      />

      {eloTrend.points.length > 0 && (
        <section
          aria-labelledby="mlb-team-elo-trend-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="mlb-team-elo-trend-title" className="text-lg font-bold mb-1">
            Elo Rating Trend
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Season Elo change by game · dotted line = league average
          </p>
          <MlbTeamEloChart points={eloTrend.points} teamCode={code} locale="en" />
        </section>
      )}

      {upcoming.length > 0 && (
        <section
          aria-labelledby="mlb-team-upcoming-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="mlb-team-upcoming-title" className="text-lg font-bold">
              Upcoming Games · Predictions
            </h2>
            <Link
              href="/en/mlb/predictions"
              className="text-xs text-brand-500 hover:text-brand-600 transition-colors"
            >
              All Predictions →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Opponent</th>
                  <th className="py-2 pr-3 font-medium text-right">Home/Away</th>
                  <th className="py-2 font-medium text-right">Model Pick</th>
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
                  const detailHref = `/en/mlb/games/${u.gameDate}/${slugA}-vs-${slugB}`;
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
                          <Link href={`/en/mlb/team/${u.opponentCode}`} className="hover:text-brand-500">
                            {mlbShortTeamName(u.opponentCode)}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-right text-gray-600 dark:text-gray-300">
                        {u.isHome ? "Home" : "Away"}
                      </td>
                      <td className="py-2 text-right text-xs text-gray-700 dark:text-gray-200">
                        {u.predictedAsWinner ? "This team" : "Opponent"}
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
            Recent Prediction History
          </h2>
          {profile.streak && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              On a {profile.streak.length}-game {profile.streak.result === "win" ? "win" : "losing"} streak
            </p>
          )}
          {profile.avgMargin && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Avg. run margin this season: {profile.avgMargin.avgMargin} runs ({profile.avgMargin.sampleSize} games)
            </p>
          )}
          {(profile.blowout && profile.blowout.count > 0) ||
          (profile.closeGame && profile.closeGame.count > 0) ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {profile.blowout && profile.blowout.count > 0 &&
                `${profile.blowout.count} blowouts (${MARGIN_BLOWOUT_THRESHOLD}+ run margin) out of ${profile.blowout.sampleSize} games`}
              {profile.blowout && profile.blowout.count > 0 && profile.closeGame && profile.closeGame.count > 0 && " · "}
              {profile.closeGame && profile.closeGame.count > 0 &&
                `${profile.closeGame.count} ${MARGIN_CLOSE_GAME_THRESHOLD}-run games out of ${profile.closeGame.sampleSize} games`}
            </p>
          ) : null}
          {profile.homeAwayEdge && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Clear home/away split — {profile.homeAwayEdge.homeWins}-{profile.homeAwayEdge.homeGames - profile.homeAwayEdge.homeWins} at home,{" "}
              {profile.homeAwayEdge.awayWins}-{profile.homeAwayEdge.awayGames - profile.homeAwayEdge.awayWins} on the road
            </p>
          )}
          {profile.recentRecord && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {profile.recentRecord.wins}-{profile.recentRecord.losses} in the last {profile.recentRecord.sampleSize} games
            </p>
          )}
          <TeamRecentGamesFilter counts={filterCounts} locale="en" />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Opponent</th>
                  <th className="py-2 pr-3 font-medium text-right">Home/Away</th>
                  <th className="py-2 pr-3 font-medium text-right">Pick</th>
                  <th className="py-2 pr-3 font-medium text-right">Score</th>
                  <th className="py-2 font-medium text-right">Result</th>
                </tr>
              </thead>
              <tbody>
                {profile.recentGames.map((r) => {
                  const predictionLabel = r.predictedAsWinner ? "This team" : "Opponent";
                  const resultClass =
                    r.isCorrect == null
                      ? "text-gray-500 dark:text-gray-400"
                      : r.isCorrect
                        ? "text-brand-600 dark:text-brand-400"
                        : "text-red-600 dark:text-red-400";
                  const resultLabel =
                    r.isCorrect == null ? "Pending" : r.isCorrect ? "Correct" : "Wrong";
                  const slugA = r.isHome ? code : (r.opponentCode ?? "?");
                  const slugB = r.isHome ? (r.opponentCode ?? "?") : code;
                  const detailHref = `/en/mlb/games/${r.gameDate}/${slugA}-vs-${slugB}`;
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
                        {r.isHome ? "Home" : "Away"}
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
          title={`No MLB prediction records yet for ${profile.shortName}`}
          description={`Records will appear automatically as MLB ${MLB_GAMES_PER_TEAM}-game season data accumulates.`}
        />
      )}

      {(() => {
        const matchups: RelatedLink[] = mlbPairsForTeam(code)
          .slice(0, 9)
          .map((p) => {
            const opponent = p.codeA === code ? p.codeB : p.codeA;
            return {
              href: `/en${p.path}`,
              label: `vs ${mlbShortTeamName(opponent)}`,
            };
          });
        return <RelatedLinks title="Matchups" items={matchups} />;
      })()}

      {(() => {
        const others: RelatedLink[] = (Object.keys(MLB_TEAMS) as MlbTeamCode[])
          .filter((c) => c !== code)
          .slice(0, 9)
          .map((c) => ({
            href: `/en/mlb/team/${c}`,
            label: mlbShortTeamName(c),
            hint: MLB_TEAMS[c].stadium,
          }));
        return <RelatedLinks title="Other MLB Team Profiles" items={others} />;
      })()}
    </article>
  );
}
