import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { buildPitcherProfile } from "@/lib/players/buildPitcherProfile";
import { buildPitcherFipTrend } from "@/lib/players/buildPitcherFipTrend";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PitcherFipTrend } from "@/components/players/PitcherFipTrend";
import { RelatedLinks, type RelatedLink } from "@/components/shared/RelatedLinks";
import { pairsForTeam } from "@/lib/matchup/canonicalPair";
import {shortTeamName, SITE_URL, SMALL_SAMPLE_N } from '@moneyball/shared';
import { OG_IMAGE_KBO } from "@/lib/og-images";

export const revalidate = 1800; // PLAYERS_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ id: string }>;
}

function fmtFip(v: number | null): string {
  return v != null ? v.toFixed(2) : "-";
}

function fmtPct(v: number | null): string {
  if (v == null) return "-";
  return `${Math.round(v * 100)}%`;
}

function parseId(raw: string): number | null {
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const playerId = parseId(id);
  if (playerId == null) return {};

  const profile = await buildPitcherProfile(playerId);
  if (!profile) return {};

  const title = `${profile.nameKo} — 선수 프로필`;
  const sampleHint = profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (참고용, ${SMALL_SAMPLE_N}경기 미만)` : "";
  const description = `${profile.teamName ?? "KBO"} 선발 투수 ${profile.nameKo}. 평균 FIP ${fmtFip(profile.avgFip)} · 등판 ${profile.appearances}경기 · 예측 적중률 ${fmtPct(profile.accuracyRate)}${sampleHint}.`;

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/players/${playerId}` },
    openGraph: {
      images: [OG_IMAGE_KBO],
      title,
      description,
      url: `${SITE_URL}/players/${playerId}`,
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

export default async function PlayerProfilePage({ params }: PageProps) {
  const { id } = await params;
  const playerId = parseId(id);
  if (playerId == null) notFound();

  const profile = await buildPitcherProfile(playerId);
  if (!profile) notFound();

  const appearancesText =
    profile.appearances > 0
      ? `현재 시즌 ${profile.appearances}경기 선발 등판`
      : "아직 선발 등판 데이터가 없습니다";

  const playerUrl = `${SITE_URL}/players/${playerId}`;
  const teamUrl = profile.teamCode ? `${SITE_URL}/teams/${profile.teamCode}` : undefined;
  const jobTitle = profile.position
    ? profile.position
    : profile.throws
      ? `${profile.throws === "L" ? "좌완" : "우완"} 선발 투수`
      : "선발 투수";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": playerUrl,
    url: playerUrl,
    name: profile.nameKo,
    alternateName: profile.nameEn ?? undefined,
    jobTitle,
    description: `KBO ${profile.teamName ?? ""} 선발 투수 ${profile.nameKo} 프로필 — 평균 FIP ${fmtFip(profile.avgFip)}, 등판 ${profile.appearances}경기, 예측 적중률 ${fmtPct(profile.accuracyRate)}${profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N ? ` (참고용, ${SMALL_SAMPLE_N}경기 미만)` : ""}.`.replace(/\s+/g, " ").trim(),
    nationality: {
      "@type": "Country",
      name: "South Korea",
      identifier: "KR",
    },
    knowsLanguage: ["ko-KR"],
    memberOf: profile.teamName
      ? {
          "@type": "SportsTeam",
          "@id": teamUrl,
          url: teamUrl,
          name: profile.teamName,
          sport: "Baseball",
        }
      : undefined,
    mainEntityOfPage: playerUrl,
  };

  return (
    <article className="max-w-4xl mx-auto space-y-6 py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Breadcrumb
        items={[
          { href: '/players', label: '선수 리더보드' },
          { label: profile.nameKo },
        ]}
      />

      <header className="space-y-2 border-b border-gray-200 dark:border-[var(--color-border)] pb-4">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-3xl md:text-4xl font-bold">{profile.nameKo}</h1>
          {profile.teamName && profile.teamColor && (
            <span
              className="text-sm font-semibold px-3 py-1 rounded-full text-white"
              style={{ backgroundColor: profile.teamColor }}
            >
              {profile.teamName}
            </span>
          )}
          {profile.throws && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-[var(--color-surface-card)] text-gray-700 dark:text-gray-200">
              {profile.throws === "R" ? "우완" : profile.throws === "L" ? "좌완" : profile.throws}
            </span>
          )}
          {profile.position && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-[var(--color-surface-card)] text-gray-700 dark:text-gray-200">
              {profile.position}
            </span>
          )}
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {appearancesText}
        </p>
      </header>

      <section aria-labelledby="pitcher-summary-title">
        <h2 id="pitcher-summary-title" className="sr-only">
          시즌 누적 요약
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">등판 수</p>
            <p className="text-2xl font-bold mt-1">{profile.appearances}</p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">평균 FIP</p>
            <p className="text-2xl font-bold mt-1 font-mono">
              {fmtFip(profile.avgFip)}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">평균 xFIP</p>
            <p className="text-2xl font-bold mt-1 font-mono text-gray-700 dark:text-gray-200">
              {fmtFip(profile.avgXFip)}
            </p>
          </div>
          <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              예측 적중률
            </p>
            <p className="text-2xl font-bold mt-1 font-mono">
              {profile.verifiedN > 0
                ? fmtPct(profile.accuracyRate)
                : "-"}
            </p>
            <p className="text-2xs text-gray-400 dark:text-gray-500 mt-1">
              검증 {profile.verifiedN}경기
              {profile.verifiedN > 0 && profile.verifiedN < SMALL_SAMPLE_N
                ? ` · 참고용(${SMALL_SAMPLE_N}경기 미만)`
                : ''}
            </p>
          </div>
        </div>
      </section>

      {profile.teamRecord && (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {profile.nameKo}이(가) 선발 등판한 경기에서 팀은 {profile.teamRecord.wins}승{" "}
          {profile.teamRecord.losses}패를 기록했습니다 ({profile.teamRecord.sampleSize}경기).
        </p>
      )}

      {(() => {
        const trendPoints = buildPitcherFipTrend(profile.recent);
        if (trendPoints.length < 3) return null;
        return (
          <section
            aria-labelledby="pitcher-fip-trend-title"
            className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
          >
            <h2 id="pitcher-fip-trend-title" className="text-lg font-bold mb-4">
              FIP / xFIP 추이
            </h2>
            <PitcherFipTrend points={trendPoints} teamColor={profile.teamColor} />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
              최근 등판 {trendPoints.length}경기의 예측 시점 시즌 누적 FIP/xFIP.
              값이 낮을수록 좋습니다.
            </p>
          </section>
        );
      })()}

      {profile.recent.length > 0 && (
        <section
          aria-labelledby="pitcher-recent-title"
          className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-5"
        >
          <h2 id="pitcher-recent-title" className="text-lg font-bold mb-4">
            최근 등판 기록
          </h2>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[var(--color-border)] text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-2 pr-3 font-medium">일자</th>
                  <th className="py-2 pr-3 font-medium">상대</th>
                  <th className="py-2 pr-3 font-medium">구분</th>
                  <th className="py-2 pr-3 font-medium text-right">FIP</th>
                  <th className="py-2 pr-3 font-medium text-right">xFIP</th>
                  <th className="py-2 pr-3 font-medium text-right">점수</th>
                  <th className="py-2 font-medium text-right">결과</th>
                </tr>
              </thead>
              <tbody>
                {profile.recent.map((a) => {
                  const resultLabel =
                    a.isCorrect == null
                      ? "예정"
                      : a.isCorrect
                        ? "적중"
                        : "빗나감";
                  const resultClass =
                    a.isCorrect == null
                      ? "text-gray-500 dark:text-gray-400"
                      : a.isCorrect
                        ? "text-brand-600 dark:text-brand-400"
                        : "text-red-600 dark:text-red-400";
                  return (
                    <tr
                      key={a.gameId}
                      className="border-b border-gray-100 dark:border-[var(--color-border)]"
                    >
                      <td className="py-2 pr-3 font-mono text-xs text-gray-600 dark:text-gray-300">
                        {a.gameDate}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Link
                          href={`/analysis/game/${a.gameId}`}
                          className="text-gray-800 dark:text-gray-100 hover:text-brand-500"
                        >
                          {a.opponentName ?? "-"}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-xs text-gray-600 dark:text-gray-300">
                        {a.side === "home" ? "홈" : "원정"}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">
                        {fmtFip(a.fip)}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs text-gray-600 dark:text-gray-300">
                        {fmtFip(a.xfip)}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs">
                        {a.ourScore != null && a.opponentScore != null
                          ? `${a.ourScore}-${a.opponentScore}`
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
      )}

      <section className="text-sm text-gray-500 dark:text-gray-400">
        <p>
          ※ 표시되는 수치는 각 경기 예측 시점에 엔진에 입력된 시즌 누적 FIP/xFIP의
          등판 평균입니다. FanGraphs·KBO Fancy Stats 원본 시즌 집계와 소수점 단위
          차이가 있을 수 있습니다.
        </p>
      </section>

      {profile.teamCode && (() => {
        const teamCode = profile.teamCode;
        const items: RelatedLink[] = [
          {
            href: `/teams/${teamCode}`,
            label: `${profile.teamName} 팀 프로필`,
            hint: '팀 평균 FIP · 적중률 · Elo 트렌드',
          },
          ...pairsForTeam(teamCode).map((p) => {
            const opp = (p.codeA === teamCode ? p.codeB : p.codeA);
            return {
              href: p.path,
              label: `vs ${shortTeamName(opp)}`,
              hint: '맞대결 기록',
            };
          }),
        ];
        return <RelatedLinks title={`${profile.teamName ?? '팀'} 관련 페이지`} items={items} />;
      })()}
    </article>
  );
}
