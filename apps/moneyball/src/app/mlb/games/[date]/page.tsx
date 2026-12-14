import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MLB_FACTOR_COUNTS } from "@moneyball/kbo-data";
import { SITE_URL, MLB_SCORING_RULE, normalizeMlbTeamCode, assertSelectOk, TOP_PICK_CONF_MIN, confToWinProb } from "@moneyball/shared";

// KBO predictions/[date] 의 "최고 자신감 픽" (topPick) 과 동일 임계값 —
// confToWinProb(TOP_PICK_CONF_MIN) 를 win% 로 환산 (parity, cycle 2131 후속).
const TOP_PICK_MIN_WIN_PCT = Math.round(confToWinProb(TOP_PICK_CONF_MIN) * 100);
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PickButton } from "@/components/picks/PickButton";
import { createClient } from "@/lib/supabase/server";
import { captureFallback } from "@/lib/observability/captureFallback";
import { OG_IMAGE_MLB } from "@/lib/og-images";

export const revalidate = 1800; // MLB_LIVE_ISR_SECONDS (Next.js 16 Turbopack: literal required)

// 빈 배열 = 빌드 시 사전렌더 없음 + 첫 요청 때 렌더 후 revalidate 주기로 캐시 (on-demand ISR).
// 이 export 가 없으면 Next.js 는 [param] 라우트를 매 요청 동적 렌더한다 (revalidate 무시 →
// Vercel Fluid Active CPU 소모, 402 원인). 지우지 말 것.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params;
  const title = `MLB ${date} 경기 예측 | MoneyBall Score`;
  const description = `${date} MLB 경기 ${MLB_FACTOR_COUNTS.total}팩터 분석 + 예측 confidence`;
  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/mlb/games/${date}`,
      languages: { 'en': `${SITE_URL}/en/mlb/games/${date}`, 'ko': `${SITE_URL}/mlb/games/${date}` },
    },
    openGraph: {
      images: [OG_IMAGE_MLB],
      type: "website",
      locale: "ko_KR",
      siteName: "MoneyBall Score",
      title,
      description,
      url: `${SITE_URL}/mlb/games/${date}`,
    },
    twitter: {
      images: [OG_IMAGE_MLB.url],
      card: "summary_large_image",
      title,
      description,
    },
  };
}

interface PredictionRow {
  external_game_id: string;
  homeCode: string;
  awayCode: string;
  winnerCode: string;
  conf: number;
  status: string;
  homeWinProb: number;
}

// MLB 예측은 game_id=NULL(migration 038) — games!inner 조인은 KBO 전용이라
// 항상 미스매치(silent 빈 목록, cycle 2114 fix-incident). predictions 를
// mlb_game_date 로 직접 조회 후 mlb_schedule 로 팀 코드 join (detail page/sitemap
// 과 동일 2-step 패턴, silent drift family fix cycle 1168).
async function getMlbGamesForDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  date: string,
): Promise<PredictionRow[]> {
  const predResult = await supabase
    .from('predictions')
    .select('external_game_id, home_win_prob')
    .eq('league', 'mlb')
    .eq('scoring_rule', MLB_SCORING_RULE)
    .eq('mlb_game_date', date)
    .order('external_game_id', { ascending: true });
  const { data: preds } = assertSelectOk(predResult, 'MlbGames predictions');
  if (!preds || preds.length === 0) return [];

  const gameIds = preds.map((p) => p.external_game_id);
  const scheduleResult = await supabase
    .from('mlb_schedule')
    .select('external_game_id, home_team_code, away_team_code, status')
    .in('external_game_id', gameIds);
  const { data: schedules } = assertSelectOk(scheduleResult, 'MlbGames schedule');
  const scheduleByGameId = new Map((schedules ?? []).map((s) => [s.external_game_id, s]));

  const rows: PredictionRow[] = [];
  for (const p of preds) {
    const schedule = scheduleByGameId.get(p.external_game_id);
    const homeCode = schedule ? normalizeMlbTeamCode(schedule.home_team_code) : null;
    const awayCode = schedule ? normalizeMlbTeamCode(schedule.away_team_code) : null;
    if (!homeCode || !awayCode) continue;
    const homeWinProb = p.home_win_prob ?? 0.5;
    rows.push({
      external_game_id: p.external_game_id,
      homeCode,
      awayCode,
      winnerCode: homeWinProb >= 0.5 ? homeCode : awayCode,
      conf: Math.round((homeWinProb >= 0.5 ? homeWinProb : 1 - homeWinProb) * 100),
      status: schedule?.status ?? 'scheduled',
      homeWinProb,
    });
  }
  return rows;
}

export default async function MlbGames({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!/^20[2-9]\d-\d{2}-\d{2}$/.test(date)) notFound();

  const supabase = await createClient();
  // 서버 장애(DB 연결 실패 등)로 인한 fallback 과 "실제 데이터 없음" 을 구분하기 위해
  // Promise.allSettled 로 각 fetch 의 성공/실패를 순수 파생값으로 추적 (컴포넌트 내 재할당 금지 lint 룰 준수).
  const [rowsR] = await Promise.allSettled([getMlbGamesForDate(supabase, date)]);
  const rows =
    rowsR.status === "fulfilled"
      ? rowsR.value
      : captureFallback(rowsR.reason, [] as PredictionRow[], { route: "/mlb/games/[date]", source: "getMlbGamesForDate" });

  const dbDegraded = [rowsR].some((r) => r.status === "rejected");

  const topPick = rows
    .filter((p) => p.conf > TOP_PICK_MIN_WIN_PCT)
    .sort((a, b) => b.conf - a.conf)[0];

  return (
    <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <Breadcrumb items={[
        { label: 'MLB 분석', href: '/mlb' },
        { label: date },
      ]} />

      {dbDegraded && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          일시적인 서비스 장애로 일부 정보가 표시되지 않을 수 있습니다. 잠시 후 다시 시도해주세요.
        </div>
      )}

      <h1 className="text-2xl md:text-3xl font-bold text-brand-700 dark:text-brand-100">
        MLB {date} 경기
      </h1>

      {topPick && (
        <a
          href={`#pick-${topPick.external_game_id}`}
          className="inline-flex items-center gap-2 rounded-lg border border-brand-400 dark:border-brand-600 bg-brand-50 dark:bg-[var(--color-surface-card)]/50 px-3 py-1.5 text-sm text-brand-700 dark:text-brand-200 hover:border-brand-500 transition-colors"
        >
          최고 자신감 픽 — {topPick.winnerCode} {topPick.conf}% 보러가기 ↓
        </a>
      )}

      {rows.length === 0 ? (
        <div className="rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50/50 dark:bg-[var(--color-surface-card)]/50 p-6 space-y-3">
          <p className="text-brand-600 dark:text-brand-300">해당 일자 MLB 경기가 없습니다.</p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/mlb"
              className="inline-flex items-center gap-1 rounded-lg border border-brand-300 dark:border-brand-700 px-3 py-1.5 text-sm hover:border-brand-500 transition-colors"
            >
              MLB 분석 hub
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-brand-300 dark:border-brand-700 px-3 py-1.5 text-sm hover:border-brand-500 transition-colors"
            >
              오늘 KBO 분석
            </Link>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => {
            const isTopPick = p.external_game_id === topPick?.external_game_id;
            return (
              <li
                key={p.external_game_id}
                id={`pick-${p.external_game_id}`}
                className={`rounded-lg border p-4 transition-colors ${
                  isTopPick
                    ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]/30'
                    : 'border-brand-200 dark:border-brand-800 hover:border-brand-400'
                }`}
              >
                <Link href={`/mlb/games/${date}/${p.homeCode}-vs-${p.awayCode}`} className="flex items-center justify-between">
                  <span className="font-semibold">
                    {isTopPick && <span className="mr-1.5" aria-label="최고 자신감 픽">⭐</span>}
                    {p.homeCode} vs {p.awayCode}
                  </span>
                  <span className="text-sm text-brand-600 dark:text-brand-300">
                    {p.winnerCode} {p.conf}%
                  </span>
                </Link>
                {p.status === 'scheduled' && (
                  <PickButton
                    gameId={p.external_game_id}
                    league="mlb"
                    homeTeam={p.homeCode}
                    awayTeam={p.awayCode}
                    aiPredictedWinner={p.winnerCode === p.homeCode ? 'home' : 'away'}
                    aiWinProb={p.homeWinProb}
                    analysisHref={`/mlb/games/${date}/${p.homeCode}-vs-${p.awayCode}`}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
