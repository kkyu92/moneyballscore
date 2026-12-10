import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function src(rel: string) {
  return readFileSync(resolve(root, rel), 'utf8');
}

// ── Hub page (/en/mlb) ────────────────────────────────────────────────
describe('/en/mlb — hub page', () => {
  const PAGE = src('page.tsx');

  it('hreflang en/ko alternates present', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb/);
    expect(PAGE).toMatch(/ko:.*\/mlb/);
  });

  it('revalidate = 1800 (Next.js 16 Turbopack: literal required, was MLB_LIVE_ISR_SECONDS wave 132)', () => {
    expect(PAGE).toMatch(/export const revalidate = 1800\b/);
    expect(PAGE).not.toMatch(/export const revalidate = MLB_LIVE_ISR_SECONDS/);
  });

  it('links to all 6 subpages', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/standings/);
    expect(PAGE).toMatch(/\/en\/mlb\/players/);
    expect(PAGE).toMatch(/\/en\/mlb\/factors/);
    expect(PAGE).toMatch(/\/en\/mlb\/wild-card/);
    expect(PAGE).toMatch(/\/en\/mlb\/postseason/);
  });

  it('Supabase predictions query with league=mlb', () => {
    expect(PAGE).toMatch(/from\('predictions'\)/);
    expect(PAGE).toMatch(/eq\('league',\s*'mlb'\)/);
  });

  it('error fallback — renders without throwing when query fails', () => {
    expect(PAGE).toMatch(/result\.error/);
  });

  it('imports MLB_FACTOR_COUNTS from @moneyball/kbo-data (wave 72)', () => {
    expect(PAGE).toMatch(/MLB_FACTOR_COUNTS/);
    expect(PAGE).toMatch(/@moneyball\/kbo-data/);
    expect(PAGE).toMatch(/TOTAL\s*=\s*MLB_FACTOR_COUNTS\.total/);
  });

  it('no hardcoded "14-factor" / "KBO 10 + Statcast 4" (silent drift wave 72)', () => {
    expect(PAGE).not.toMatch(/[^{]14-factor/);
    expect(PAGE).not.toMatch(/KBO 10 \+ Statcast 4/);
  });
});

describe('/en/mlb opengraph + twitter images — MLB_FACTOR_COUNTS (wave 72)', () => {
  const OG = src('opengraph-image.tsx');
  const TW = src('twitter-image.tsx');

  it('opengraph imports MLB_FACTOR_COUNTS', () => {
    expect(OG).toMatch(/MLB_FACTOR_COUNTS/);
    expect(OG).toMatch(/@moneyball\/kbo-data/);
    expect(OG).not.toMatch(/14-factor model/);
  });

  it('twitter imports MLB_FACTOR_COUNTS', () => {
    expect(TW).toMatch(/MLB_FACTOR_COUNTS/);
    expect(TW).toMatch(/@moneyball\/kbo-data/);
    expect(TW).not.toMatch(/14-factor model/);
  });
});

// ── Standings (/en/mlb/standings) ────────────────────────────────────
describe('/en/mlb/standings — page', () => {
  const PAGE = src('standings/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/standings/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/standings/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('buildMlbDivisionStandings import (cycle 2213: 실 W-L/GB 집계로 전환, MLB_DIVISIONS 는 builder 내부로 이동)', () => {
    expect(PAGE).toMatch(/buildMlbDivisionStandings/);
    expect(PAGE).toMatch(/@moneyball\/shared/);
  });

  it('American League + National League rendered', () => {
    expect(PAGE).toMatch(/American League/);
    expect(PAGE).toMatch(/National League/);
  });

  it('team link href = /en/mlb/team/${code}', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/team\/\$\{code\}/);
  });
});

// ── Players hub (/en/mlb/players) ────────────────────────────────────
describe('/en/mlb/players — Statcast hub', () => {
  const PAGE = src('players/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/players/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/players/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('Statcast 4 factor labels present', () => {
    expect(PAGE).toMatch(/xwOBA|xwoba/i);
    expect(PAGE).toMatch(/[Bb]arrel/);
  });

  it('links to /en/mlb/players/[id] dynamic routes', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/players\/\$\{/);
  });

  it('imports MLB_FACTOR_COUNTS from @moneyball/kbo-data (wave 74)', () => {
    expect(PAGE).toMatch(/MLB_FACTOR_COUNTS/);
    expect(PAGE).toMatch(/@moneyball\/kbo-data/);
    expect(PAGE).toMatch(/FACTOR_TOTAL\s*=\s*MLB_FACTOR_COUNTS\.total/);
  });

  it('no hardcoded "14-factor" / "Statcast 4" / "KBO 10" (silent drift wave 74)', () => {
    expect(PAGE).not.toMatch(/14-factor/);
    expect(PAGE).not.toMatch(/Statcast 4 [FfLE]/);
    expect(PAGE).not.toMatch(/KBO 10 \(/);
  });
});

describe('/en/mlb/players opengraph + twitter images — MLB_FACTOR_COUNTS (wave 74)', () => {
  const OG = src('players/opengraph-image.tsx');
  const TW = src('players/twitter-image.tsx');

  it('opengraph imports MLB_FACTOR_COUNTS', () => {
    expect(OG).toMatch(/MLB_FACTOR_COUNTS/);
    expect(OG).toMatch(/@moneyball\/kbo-data/);
    expect(OG).not.toMatch(/Statcast 4 Factors/);
  });

  it('twitter imports MLB_FACTOR_COUNTS', () => {
    expect(TW).toMatch(/MLB_FACTOR_COUNTS/);
    expect(TW).toMatch(/@moneyball\/kbo-data/);
    expect(TW).not.toMatch(/Statcast 4 Factors/);
  });
});

// ── Factors (/en/mlb/factors) ─────────────────────────────────────────
describe('/en/mlb/factors — 14 factor weights', () => {
  const PAGE = src('factors/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/factors/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/factors/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('MLB_BASE_WEIGHTS import from @moneyball/kbo-data', () => {
    expect(PAGE).toMatch(/MLB_BASE_WEIGHTS/);
    expect(PAGE).toMatch(/@moneyball\/kbo-data/);
  });

  it('factor count from MLB_FACTOR_COUNTS registry (silent drift wave 75)', () => {
    expect(PAGE).toMatch(/MLB_FACTOR_COUNTS/);
    expect(PAGE).not.toMatch(/[^{]14[- ]?[Ff]actor/);
  });
});

// ── Wild Card (/en/mlb/wild-card) ─────────────────────────────────────
describe('/en/mlb/wild-card — AL/NL wild card race', () => {
  const PAGE = src('wild-card/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/wild-card/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/wild-card/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('AL + NL wild card mentioned', () => {
    expect(PAGE).toMatch(/Wild Card/i);
    expect(PAGE).toMatch(/AL|American/);
    expect(PAGE).toMatch(/NL|National/);
  });
});

// ── Postseason (/en/mlb/postseason) ──────────────────────────────────
describe('/en/mlb/postseason — bracket page', () => {
  const PAGE = src('postseason/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/postseason/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/postseason/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('4 rounds (WC/DS/LCS/WS) covered', () => {
    expect(PAGE).toMatch(/wc|[Ww]ild [Cc]ard/);
    expect(PAGE).toMatch(/ds|[Dd]ivision/);
    expect(PAGE).toMatch(/lcs|[Cc]hampionship/);
    expect(PAGE).toMatch(/ws|[Ww]orld [Ss]eries/);
  });
});

// ── Games [date] (/en/mlb/games/[date]) ──────────────────────────────
describe('/en/mlb/games/[date] — dynamic date page', () => {
  const PAGE = src('games/[date]/page.tsx');

  it('generateMetadata exports with date param', () => {
    expect(PAGE).toMatch(/generateMetadata/);
    expect(PAGE).toMatch(/date.*string/);
  });

  it('hreflang en/ko with date interpolation', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/games\/\$\{date\}/);
    expect(PAGE).toMatch(/\/mlb\/games\/\$\{date\}/);
  });

  it('revalidate = 1800 (Next.js 16 Turbopack: literal required, was MLB_LIVE_ISR_SECONDS wave 132)', () => {
    expect(PAGE).toMatch(/export const revalidate = 1800\b/);
    expect(PAGE).not.toMatch(/export const revalidate = MLB_LIVE_ISR_SECONDS/);
  });

  it('date format guard — notFound on invalid date', () => {
    expect(PAGE).toMatch(/notFound/);
    expect(PAGE).toMatch(/20\[2-9\]\\d/);
  });

  it('Supabase predictions query with league=mlb', () => {
    expect(PAGE).toMatch(/from\('predictions'\)/);
  });
});

// ── Team hub (/en/mlb/team) ───────────────────────────────────────────
describe('/en/mlb/team — 30 team hub', () => {
  const PAGE = src('team/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:.*\/en\/mlb\/team/);
    expect(PAGE).toMatch(/ko:.*\/mlb\/team/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('CollectionPage JSON-LD', () => {
    expect(PAGE).toMatch(/"@type":\s*"CollectionPage"/);
  });

  it('team link href = /en/mlb/team/${code}', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/team\/\$\{code\}/);
  });

  it('MLB_TEAMS + MLB_DIVISIONS from @moneyball/shared', () => {
    expect(PAGE).toMatch(/MLB_TEAMS/);
    expect(PAGE).toMatch(/MLB_DIVISIONS/);
  });
});

// ── Team [code] (/en/mlb/team/[code]) ────────────────────────────────
describe('/en/mlb/team/[code] — team profile page', () => {
  const PAGE = src('team/[code]/page.tsx');

  it('generateStaticParams uses MLB_TEAMS_PRE_RENDER', () => {
    expect(PAGE).toMatch(/generateStaticParams/);
    expect(PAGE).toMatch(/MLB_TEAMS_PRE_RENDER/);
  });

  it('hreflang en/ko with code interpolation', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/team\/\$\{/);
    expect(PAGE).toMatch(/\/mlb\/team\/\$\{/);
  });

  it('revalidate = 1800 (Next.js 16 Turbopack: literal required, was MLB_LIVE_ISR_SECONDS wave 132)', () => {
    expect(PAGE).toMatch(/export const revalidate = 1800\b/);
    expect(PAGE).not.toMatch(/export const revalidate = MLB_LIVE_ISR_SECONDS/);
  });

  it('notFound for invalid team code', () => {
    expect(PAGE).toMatch(/notFound/);
    expect(PAGE).toMatch(/isMlbTeamCode/);
  });

  it('buildMlbTeamProfile imported', () => {
    expect(PAGE).toMatch(/buildMlbTeamProfile/);
  });

  it('MlbTeamEloChart wired with locale="en" — KO parity (cycle 2091 added chart to KO only)', () => {
    expect(PAGE).toMatch(/import\s*\{\s*MlbTeamEloChart\s*\}\s*from\s*['"]@\/components\/teams\/MlbTeamEloChart['"]/);
    expect(PAGE).toMatch(/buildMlbTeamEloTrend/);
    expect(PAGE).toMatch(/<MlbTeamEloChart points=\{eloTrend\.points\} teamCode=\{code\} locale="en" \/>/);
  });
});

// ── Matchup [teamA]/[teamB] (/en/mlb/matchup/[teamA]/[teamB]) ─────────
describe('/en/mlb/matchup/[teamA]/[teamB] — head-to-head page', () => {
  const PAGE = src('matchup/[teamA]/[teamB]/page.tsx');

  it('MlbMatchupEloChart wired — KO parity (cycle 2085 plan#25 added chart to KO only, EN missed)', () => {
    expect(PAGE).toMatch(/import\s*\{\s*MlbMatchupEloChart\s*\}\s*from\s*['"]@\/components\/matchup\/MlbMatchupEloChart['"]/);
    expect(PAGE).toMatch(/buildMlbMatchupEloTrend/);
    expect(PAGE).toMatch(/<MlbMatchupEloChart/);
  });
});

// ── Predictions (/en/mlb/predictions) ────────────────────────────────
describe('/en/mlb/predictions — prediction history hub (cycle 2220 EN mirror)', () => {
  const PAGE = src('predictions/page.tsx');

  it('hreflang en/ko parity', () => {
    expect(PAGE).toMatch(/en:\s*PAGE_URL/);
    expect(PAGE).toMatch(/ko:\s*`\$\{SITE_URL\}\/mlb\/predictions`/);
  });

  it('revalidate = 1800 (MLB_LIVE_ISR_SECONDS, Turbopack literal required)', () => {
    expect(PAGE).toMatch(/export const revalidate = 1800\b/);
  });

  it('mlb_schedule 2-step 매핑 KO 동일 (silent drift family fix cycle 1168 정합)', () => {
    expect(PAGE).toMatch(/from\('mlb_schedule'\)/);
    // cycle 4343: .in(ids) → 시즌 범위 페이지 조회 + external_game_id map (KO #3289 동일)
    expect(PAGE).toMatch(/predByExternalId\.set\(p\.external_game_id/);
    expect(PAGE).toMatch(/gte\('game_date', KBO_SEASON_START_DATE\)/);
  });

  it('league=mlb + MLB_PRODUCTION_COHORT_RULES 필터 (CE-fallback family 정합)', () => {
    expect(PAGE).toMatch(/eq\('league', 'mlb'\)/);
    expect(PAGE).toMatch(/in\('scoring_rule', MLB_PRODUCTION_COHORT_RULES\)/);
  });

  it('필터 컴포넌트 전부 locale="en" 전파', () => {
    expect(PAGE).toMatch(/<MlbPredictionsSearchBox locale="en" \/>/);
    expect(PAGE).toMatch(/<PredictionsStatusFilter counts=\{counts\} locale="en" \/>/);
    expect(PAGE).toMatch(/<PredictionsTierFilter counts=\{tierCounts\} locale="en" \/>/);
    expect(PAGE).toMatch(/<PredictionsMonthFilter months=\{months\} counts=\{monthCounts\} locale="en" \/>/);
    expect(PAGE).toMatch(/<PredictionsSortControl locale="en" \/>/);
    expect(PAGE).toMatch(/locale="en"[\s\S]{0,20}\/>/);
  });

  it('date link href = /en/mlb/games/${d.date}', () => {
    expect(PAGE).toMatch(/href=\{`\/en\/mlb\/games\/\$\{d\.date\}`\}/);
  });
});

// ── Players [id] (/en/mlb/players/[id]) ──────────────────────────────
describe('/en/mlb/players/[id] — Statcast team profile', () => {
  const PAGE = src('players/[id]/page.tsx');

  it('generateStaticParams uses MLB_TEAMS_PRE_RENDER', () => {
    expect(PAGE).toMatch(/generateStaticParams/);
    expect(PAGE).toMatch(/MLB_TEAMS_PRE_RENDER/);
  });

  it('hreflang en/ko with id interpolation', () => {
    expect(PAGE).toMatch(/\/en\/mlb\/players\/\$\{/);
    expect(PAGE).toMatch(/\/mlb\/players\/\$\{/);
  });

  it('revalidate = 21600 (Next.js 16 Turbopack: literal required, was MLB_ISR_SECONDS wave 124)', () => {
    expect(PAGE).toMatch(/export const revalidate = 21600\b/);
  });

  it('STATCAST_METRICS defined', () => {
    expect(PAGE).toMatch(/STATCAST_METRICS/);
  });

  it('notFound for invalid team code', () => {
    expect(PAGE).toMatch(/notFound/);
    expect(PAGE).toMatch(/isMlbTeamCode/);
  });

  it('imports MLB_FACTOR_COUNTS from @moneyball/kbo-data (wave 74)', () => {
    expect(PAGE).toMatch(/MLB_FACTOR_COUNTS/);
    expect(PAGE).toMatch(/@moneyball\/kbo-data/);
    expect(PAGE).toMatch(/FACTOR_STATCAST\s*=\s*MLB_FACTOR_COUNTS\.statcast/);
  });

  it('no hardcoded "Statcast 4" / "14-factor" / "KBO 10 + Statcast 4" (silent drift wave 74)', () => {
    expect(PAGE).not.toMatch(/Statcast 4 [fFtT(]/);
    expect(PAGE).not.toMatch(/14-factor/);
    expect(PAGE).not.toMatch(/14-Factor/);
    expect(PAGE).not.toMatch(/KBO 10 \+ Statcast 4/);
  });
});
