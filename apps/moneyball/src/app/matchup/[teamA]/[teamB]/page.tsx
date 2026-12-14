import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import {
  type TeamCode,
  shortTeamName,
  josa,
  SITE_URL,
  ACCURACY_GOOD_RATE,
  ACCURACY_BASELINE,
  SMALL_SAMPLE_N,
  MATCHUP_RECENT_FORM_GAMES,
  classifyWinnerProb,
  winnerProbOf,
  pickTierEmoji,
  WINNER_TIER_LABEL,
  confToWinProb,
  CLOSE_GAME_MARGIN,
  FACTOR_PICK_STRONG,
  FACTOR_PICK_COMPLETE,
  toKSTDateString,
} from '@moneyball/shared';
import {
  canonicalPair,
  pairsForTeam,
} from "@/lib/matchup/canonicalPair";
import { buildMatchupProfile } from "@/lib/matchup/buildMatchupProfile";
import { buildMatchupUpcoming } from "@/lib/matchup/buildMatchupUpcoming";
import { buildMatchupEloTrend } from "@/lib/matchup/buildMatchupEloTrend";
import { buildSeasonHeadToHead } from "@/lib/matchup/buildSeasonHeadToHead";
import {
  buildTeamFactorAverages,
  EMPTY_FACTOR_AVERAGES,
} from "@/lib/teams/buildTeamFactorAverages";
import {
  buildTeamRecentForm,
  EMPTY_RECENT_FORM,
} from "@/lib/teams/buildTeamRecentForm";
import { getConvergencePickHeadToHeadRecord } from "@/lib/analysis/convergenceRecord";
import { ShareButtons } from "@/components/share/ShareButtons";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { TeamLogo } from "@/components/shared/TeamLogo";
import { MatchupFactorCompare } from "@/components/matchup/MatchupFactorCompare";
import { MatchupEloChart } from "@/components/matchup/MatchupEloChart";
import { MatchupRecentForm } from "@/components/matchup/MatchupRecentForm";
import { MatchupGamesCloseFilter } from "@/components/matchup/MatchupGamesCloseFilter";
import { MatchupConvergencePickRecord } from "@/components/matchup/MatchupConvergencePickRecord";
import { MatchupSeasonHeadToHead } from "@/components/matchup/MatchupSeasonHeadToHead";
import { captureFallback } from "@/lib/observability/captureFallback";
import { OG_IMAGE_KBO } from "@/lib/og-images";

export const revalidate = 3600; // MATCHUP_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ teamA: string; teamB: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { teamA, teamB } = await params;
  const pair = canonicalPair(teamA, teamB);
  if (!pair) return {};
  const a = shortTeamName(pair.codeA);
  const b = shortTeamName(pair.codeB);
  const title = `${a} vs ${b} — 상대전적 & 예측 성과`;
  const description = `${a}${josa(a, "과", "와")} ${b}의 올 시즌 맞대결 기록 · AI 예측 적중률 · 경기 리스트. KBO 세이버메트릭스 기반 매치업 분석.`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}${pair.path}` },
    openGraph: {
      images: [OG_IMAGE_KBO],
      title,
      description,
      url: `${SITE_URL}${pair.path}`,
      type: "article",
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

export default async function MatchupPage({ params }: PageProps) {
  const { teamA, teamB } = await params;

  // 순서 정규화 — 비-canonical URL이면 canonical로 301 redirect
  const pair = canonicalPair(teamA, teamB);
  if (!pair) notFound();
  if (pair.codeA !== teamA || pair.codeB !== teamB) {
    redirect(pair.path);
  }

  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  // buildMatchupProfile 은 captureFallback 비가드(fail-loud) — 동시성 유지 위해 별도 promise 로 분리.
  const profilePromise = buildMatchupProfile(pair);
  const [factorAR, factorBR, formAR, formBR, upcomingMatchupR, strongH2HStatsR, completeH2HStatsR, eloTrendR] = await Promise.allSettled([
    buildTeamFactorAverages(pair.codeA),
    buildTeamFactorAverages(pair.codeB),
    buildTeamRecentForm(pair.codeA, MATCHUP_RECENT_FORM_GAMES),
    buildTeamRecentForm(pair.codeB, MATCHUP_RECENT_FORM_GAMES),
    buildMatchupUpcoming(pair),
    getConvergencePickHeadToHeadRecord(pair.codeA, pair.codeB, FACTOR_PICK_STRONG),
    getConvergencePickHeadToHeadRecord(pair.codeA, pair.codeB, FACTOR_PICK_COMPLETE),
    buildMatchupEloTrend(pair.codeA, pair.codeB),
  ]);
  const profile = await profilePromise;
  const factorA = factorAR.status === "fulfilled" ? factorAR.value : captureFallback(factorAR.reason, EMPTY_FACTOR_AVERAGES, { route: "/matchup/[teamA]/[teamB]", source: "buildTeamFactorAverages.codeA" });
  const factorB = factorBR.status === "fulfilled" ? factorBR.value : captureFallback(factorBR.reason, EMPTY_FACTOR_AVERAGES, { route: "/matchup/[teamA]/[teamB]", source: "buildTeamFactorAverages.codeB" });
  const formA = formAR.status === "fulfilled" ? formAR.value : captureFallback(formAR.reason, EMPTY_RECENT_FORM, { route: "/matchup/[teamA]/[teamB]", source: "buildTeamRecentForm.codeA" });
  const formB = formBR.status === "fulfilled" ? formBR.value : captureFallback(formBR.reason, EMPTY_RECENT_FORM, { route: "/matchup/[teamA]/[teamB]", source: "buildTeamRecentForm.codeB" });
  const upcomingMatchupResult = upcomingMatchupR.status === "fulfilled" ? upcomingMatchupR.value : captureFallback(upcomingMatchupR.reason, { items: [], degraded: true }, { route: "/matchup/[teamA]/[teamB]", source: "buildMatchupUpcoming" });
  const upcomingMatchup = upcomingMatchupResult.items;
  const strongH2HStatsResult = strongH2HStatsR.status === "fulfilled" ? strongH2HStatsR.value : captureFallback(strongH2HStatsR.reason, { rows: [], degraded: true }, { route: "/matchup/[teamA]/[teamB]", source: "getConvergencePickHeadToHeadRecord(strong)" });
  const completeH2HStatsResult = completeH2HStatsR.status === "fulfilled" ? completeH2HStatsR.value : captureFallback(completeH2HStatsR.reason, { rows: [], degraded: true }, { route: "/matchup/[teamA]/[teamB]", source: "getConvergencePickHeadToHeadRecord(complete)" });
  const strongH2HStats = strongH2HStatsResult.rows;
  const completeH2HStats = completeH2HStatsResult.rows;
  const eloTrend = eloTrendR.status === "fulfilled" ? eloTrendR.value : captureFallback(eloTrendR.reason, { points: [] }, { route: "/matchup/[teamA]/[teamB]", source: "buildMatchupEloTrend" });

  const dbDegraded = factorA.degraded || factorB.degraded || formA.degraded || formB.degraded || upcomingMatchupResult.degraded || strongH2HStatsResult.degraded || completeH2HStatsResult.degraded || [strongH2HStatsR, completeH2HStatsR, eloTrendR].some((r) => r.status === "rejected");

  const { teamA: tA, teamB: tB, sideStats, predictionAccuracy, games } = profile;

  const todayStr = toKSTDateString();
  const currentYear = todayStr.slice(0, 4);
  const upcomingGames = games.filter(
    (g) => g.gameDate > todayStr && g.status !== "final" && g.status !== "postponed",
  ).sort((a, b) => a.gameDate.localeCompare(b.gameDate));
  const thisYearGames = games.filter(
    (g) => g.gameDate.startsWith(currentYear) && (g.status === "final" || g.gameDate <= todayStr),
  ).sort((a, b) => b.gameDate.localeCompare(a.gameDate));
  const pastGames = games.filter(
    (g) => !g.gameDate.startsWith(currentYear) && g.status === "final",
  ).sort((a, b) => b.gameDate.localeCompare(a.gameDate));

  const seasonH2H = buildSeasonHeadToHead(games, tA.code, tB.code);

  const closeCount = games.filter(
    (g) =>
      g.status === "final" &&
      g.homeScore != null &&
      g.awayScore != null &&
      Math.abs(g.homeScore - g.awayScore) <= CLOSE_GAME_MARGIN,
  ).length;

  const otherMatchupsA = pairsForTeam(tA.code).filter(
    (p) => p.path !== pair.path,
  );
  const otherMatchupsB = pairsForTeam(tB.code).filter(
    (p) => p.path !== pair.path,
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${tA.shortName} vs ${tB.shortName} 상대전적`,
    description: profile.summary,
    mainEntityOfPage: `${SITE_URL}${pair.path}`,
    publisher: { "@type": "Organization", name: "MoneyBall Score" },
  };

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: '/matchup', label: '팀 간 매치업' },
          { label: `${tA.shortName} vs ${tB.shortName}` },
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
        <h1 className="text-3xl md:text-4xl font-bold flex items-center gap-3 flex-wrap">
          <span style={{ color: tA.color }}>{tA.shortName}</span>
          <span className="text-gray-400 dark:text-gray-500">vs</span>
          <span style={{ color: tB.color }}>{tB.shortName}</span>
        </h1>
      </header>

      {upcomingMatchup.length > 0 && (
        <section
          aria-labelledby="matchup-upcoming-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-brand-500/30 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="matchup-upcoming-title" className="text-base font-bold">
              다음 경기 예측
            </h2>
            <span className="text-xs text-brand-500 font-medium">AI 모델</span>
          </div>
          <div className="space-y-3">
            {upcomingMatchup.map((u) => {
              const tier = classifyWinnerProb(u.homeWinProb);
              const winnerProb = winnerProbOf(u.homeWinProb);
              const winnerProbPct = Math.round(winnerProb * 100);
              const homeWinProbPct = u.homeWinProb != null ? Math.round(u.homeWinProb * 100) : 50;
              const timeStr = u.gameTime ? u.gameTime.slice(0, 5) : null;
              const emoji = pickTierEmoji(tier);
              const tierLabel = WINNER_TIER_LABEL[tier];
              return (
                <div key={u.gameId} className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                    <span className="font-mono">
                      {u.gameDate}{timeStr ? ` ${timeStr}` : ''}
                      {u.stadium ? ` · ${u.stadium}` : ''}
                    </span>
                    <Link
                      href={`/analysis/game/${u.gameId}`}
                      className="text-brand-500 hover:text-brand-600 transition-colors"
                    >
                      상세 분석 →
                    </Link>
                  </div>
                  {/* win prob bar */}
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 w-20 justify-end">
                      <TeamLogo team={u.awayCode} size={16} />
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">
                        {shortTeamName(u.awayCode)}
                      </span>
                    </div>
                    <div className="flex-1 h-3 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden relative">
                      <div
                        className="absolute inset-y-0 right-0 rounded-full bg-brand-500/70"
                        style={{ width: `${homeWinProbPct}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-1 w-20">
                      <TeamLogo team={u.homeCode} size={16} />
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">
                        {shortTeamName(u.homeCode)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-400 dark:text-gray-500">
                      원정 {100 - homeWinProbPct}%
                    </span>
                    {u.predictedWinnerCode && (
                      <span className="font-semibold text-brand-600 dark:text-brand-400 whitespace-nowrap">
                        {emoji} {shortTeamName(u.predictedWinnerCode)} 승 예측{' '}
                        <span className="text-gray-500 dark:text-gray-400 font-normal">
                          ({winnerProbPct}% · {tierLabel})
                        </span>
                      </span>
                    )}
                    <span className="text-gray-400 dark:text-gray-500">
                      홈 {homeWinProbPct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-gradient-to-r from-brand-500/5 to-accent/5 dark:from-brand-500/10 dark:to-accent/10 rounded-xl border border-brand-500/20 p-6">
        <p className="text-base leading-relaxed text-gray-800 dark:text-gray-100">
          {profile.summary}
        </p>
      </section>

      {profile.finalGames > 0 && (
        <section aria-labelledby="matchup-side-title" className="space-y-3">
          <h2 id="matchup-side-title" className="text-xl font-bold">
            팀별 성과
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[sideStats.a, sideStats.b].map((s) => (
              <div
                key={s.teamCode}
                className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl p-5 border border-gray-200 dark:border-[var(--color-border)]"
              >
                <div className="flex items-center gap-2">
                  <TeamLogo team={s.teamCode as TeamCode} size={24} />
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {s.teamName}
                  </p>
                </div>
                <p className="text-3xl font-bold mt-1">
                  {s.wins}
                  <span className="text-sm text-gray-400 dark:text-gray-500 ml-1">
                    승
                  </span>
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                  홈 {s.homeWins}승 · 원정 {s.awayWins}승
                </p>
                {s.predictedToWin > 0 && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    AI가 {s.predictedToWin}회 승자로 지목 — 적중{" "}
                    {s.predictedToWinAndCorrect}/{s.predictedToWin}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <MatchupFactorCompare
        teamA={{ shortName: tA.shortName }}
        teamB={{ shortName: tB.shortName }}
        factorA={factorA}
        factorB={factorB}
      />

      {eloTrend.points.length > 0 && (
        <section
          aria-labelledby="matchup-elo-trend-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="matchup-elo-trend-title" className="text-lg font-bold mb-1">
            Elo 레이팅 추이 비교
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            시즌 경기별 두 팀의 Elo 변화
          </p>
          <MatchupEloChart
            points={eloTrend.points}
            teamA={{ shortName: tA.shortName, color: tA.color }}
            teamB={{ shortName: tB.shortName, color: tB.color }}
          />
        </section>
      )}

      <MatchupRecentForm
        teamA={{ shortName: tA.shortName }}
        teamB={{ shortName: tB.shortName }}
        formA={formA}
        formB={formB}
      />

      {predictionAccuracy.verified > 0 && (
        <section
          aria-labelledby="matchup-pred-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="matchup-pred-title" className="text-lg font-bold mb-3">
            AI 예측 성과 (이 매치업 한정)
          </h2>
          <div className="flex items-baseline gap-3">
            <p
              className={`text-3xl font-bold font-mono ${
                predictionAccuracy.verified < SMALL_SAMPLE_N
                  ? "text-gray-400 dark:text-gray-500"
                  : (predictionAccuracy.rate ?? 0) >= ACCURACY_GOOD_RATE
                    ? "text-brand-600 dark:text-brand-400"
                    : (predictionAccuracy.rate ?? 0) >= ACCURACY_BASELINE
                      ? "text-yellow-600 dark:text-yellow-400"
                      : "text-red-600 dark:text-red-400"
              }`}
              title={
                predictionAccuracy.verified < SMALL_SAMPLE_N
                  ? `검증된 경기가 ${predictionAccuracy.verified}경기뿐이라 참고용입니다 (${SMALL_SAMPLE_N}경기 이상부터 신뢰 가능)`
                  : undefined
              }
            >
              {predictionAccuracy.rate != null
                ? `${Math.round(predictionAccuracy.rate * 100)}%`
                : "-"}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {predictionAccuracy.correct} / {predictionAccuracy.verified}경기
              {predictionAccuracy.verified < SMALL_SAMPLE_N && (
                <span className="ml-1 text-gray-400 dark:text-gray-500">· 경기 수 적음</span>
              )}
            </p>
          </div>
        </section>
      )}

      <MatchupConvergencePickRecord
        titleId="matchup-convergence-title"
        teamA={{ code: tA.code, shortName: tA.shortName }}
        teamB={{ code: tB.code, shortName: tB.shortName }}
        strongStats={strongH2HStats}
        completeStats={completeH2HStats}
      />

      <MatchupSeasonHeadToHead
        titleId="matchup-season-h2h-title"
        teamA={{ code: tA.code, shortName: tA.shortName, color: tA.color }}
        teamB={{ code: tB.code, shortName: tB.shortName, color: tB.color }}
        seasons={seasonH2H}
      />

      {games.length > 0 && (
        <section
          aria-labelledby="matchup-games-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5 space-y-5"
        >
          <h2 id="matchup-games-title" className="text-lg font-bold">
            경기 기록
          </h2>

          <MatchupGamesCloseFilter
            counts={{ all: games.length, close: closeCount }}
          />

          {upcomingGames.length > 0 && (
            <div data-matchup-section>
              <p className="text-xs font-semibold text-brand-600 dark:text-brand-400 uppercase tracking-wide mb-2">
                예정
              </p>
              <GameTable games={upcomingGames} />
            </div>
          )}

          {thisYearGames.length > 0 && (
            <div data-matchup-section>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
                {currentYear}시즌
              </p>
              <GameTable games={thisYearGames} />
            </div>
          )}

          {pastGames.length > 0 && (
            <div data-matchup-section>
              <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-2">
                과거 기록
              </p>
              <GameTable games={pastGames} />
            </div>
          )}
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-200 dark:border-[var(--color-border)] pt-6">
        <div>
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-3">
            {tA.shortName}의 다른 매치업
          </h2>
          <div className="flex flex-wrap gap-2">
            {otherMatchupsA.map((p) => (
              <Link
                key={p.path}
                href={p.path}
                className="text-xs px-3 py-1.5 rounded-full border border-gray-200 dark:border-[var(--color-border)] hover:border-brand-500 hover:text-brand-500 transition-colors"
              >
                vs{" "}
                {
                  shortTeamName((p.codeA === tA.code
                      ? p.codeB
                      : p.codeA) as TeamCode)
                }
              </Link>
            ))}
          </div>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-3">
            {tB.shortName}의 다른 매치업
          </h2>
          <div className="flex flex-wrap gap-2">
            {otherMatchupsB.map((p) => (
              <Link
                key={p.path}
                href={p.path}
                className="text-xs px-3 py-1.5 rounded-full border border-gray-200 dark:border-[var(--color-border)] hover:border-brand-500 hover:text-brand-500 transition-colors"
              >
                vs{" "}
                {
                  shortTeamName((p.codeA === tB.code
                      ? p.codeB
                      : p.codeA) as TeamCode)
                }
              </Link>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-200 dark:border-[var(--color-border)] pt-4">
        <ShareButtons
          url={`${SITE_URL}${pair.path}`}
          title={`${tA.shortName} vs ${tB.shortName} 상대전적 & 예측 성과`}
          text={profile.summary}
        />
      </footer>
    </article>
  );
}

function GameTable({ games }: { games: import("@/lib/matchup/buildMatchupProfile").MatchupGame[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-100 dark:border-[var(--color-border)]">
      <table className="min-w-full text-sm" data-matchup-games>
        <thead>
          <tr className="bg-gray-50 dark:bg-gray-900/40 border-b-2 border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
            <th className="py-2.5 px-3 font-semibold">일자</th>
            <th className="py-2.5 px-3 font-semibold">매치</th>
            <th className="py-2.5 px-3 font-semibold text-right">점수</th>
            <th className="py-2.5 px-3 font-semibold text-right">예측</th>
            <th className="py-2.5 px-3 font-semibold text-right">결과</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g, idx) => {
            const margin =
              g.status === "final" && g.homeScore != null && g.awayScore != null
                ? Math.abs(g.homeScore - g.awayScore)
                : null;
            const isClose = margin != null && margin <= CLOSE_GAME_MARGIN;
            const homeName = shortTeamName(g.homeCode);
            const awayName = shortTeamName(g.awayCode);
            const predName = g.predictedWinnerCode
              ? shortTeamName(g.predictedWinnerCode)
              : null;
            const resultLabel =
              g.isCorrect == null
                ? g.status === "final"
                  ? "-"
                  : "예정"
                : g.isCorrect
                  ? "적중"
                  : "실패";
            const resultClass =
              g.isCorrect == null
                ? "text-gray-400 dark:text-gray-500"
                : g.isCorrect
                  ? "text-brand-600 dark:text-brand-400 font-semibold"
                  : "text-red-600 dark:text-red-400";
            const rowBg = idx % 2 === 1
              ? "bg-gray-50/60 dark:bg-gray-900/20"
              : "bg-white dark:bg-transparent";
            return (
              <tr
                key={g.gameId}
                data-margin-close={isClose ? "true" : "false"}
                className={`border-b border-gray-100 dark:border-[var(--color-border)] hover:bg-brand-50 dark:hover:bg-brand-500/5 transition-colors ${rowBg}`}
              >
                <td className="py-2.5 px-3 font-mono text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                  {g.gameDate}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <Link
                    href={`/analysis/game/${g.gameId}`}
                    className="text-sm font-medium text-gray-800 dark:text-gray-100 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                  >
                    {awayName} vs {homeName}
                  </Link>
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-xs text-gray-700 dark:text-gray-200 whitespace-nowrap">
                  {g.homeScore != null && g.awayScore != null
                    ? `${g.awayScore}-${g.homeScore}`
                    : "—"}
                </td>
                <td className="py-2.5 px-3 text-right text-xs text-gray-700 dark:text-gray-200 whitespace-nowrap">
                  {predName ?? "—"}
                  {g.confidence != null && (
                    <span className="text-gray-400 dark:text-gray-500 ml-1">
                      ({Math.round(confToWinProb(g.confidence) * 100)}%)
                    </span>
                  )}
                </td>
                <td className={`py-2.5 px-3 text-right text-xs ${resultClass}`}>
                  {resultLabel}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
