/**
 * 시즌 개막 전 점검 (preseason readiness check) — 2026-12-10 박제.
 *
 * 의도: KBO 정규시즌은 10월 초 종료 → 3월 말 개막까지 ~5개월 파이프라인 휴면.
 * 그 사이 KBO 공식 / Naver / Fancy Stats / FanGraphs / MLB statsapi 의 응답 구조가
 * 바뀌면 개막일에 예측 0건 또는 리그평균 fallback 투성이 예측이 silent 하게 나간다.
 * 개막 1~2주 전 (시범경기 기간) 에 이 스크립트를 실행해 미리 잡는다.
 *
 * 방식: 지난 시즌의 실제 경기일(기본 2026-09-20)을 기준으로 각 scraper 를 실제 호출하고,
 * daily.ts 와 같은 방식으로 PredictionInput 을 조립해 predict() 를 dry-run 한다.
 * 읽기 전용 — DB 는 select 만 (쓰기 / Telegram / LLM 호출 없음).
 *
 * 실행: set -a; . ./.env.local; set +a; pnpm tsx scripts/preseason-check.ts [YYYY-MM-DD]
 *   (개막 직전엔 시범경기 날짜를 인자로 주면 당해 시즌 데이터로 점검 가능)
 * 종료 코드: FAIL 1건 이상 → 1, 아니면 0. WARN 은 보조 소스라 종료 코드에 영향 없음.
 */

import type { TeamCode } from '@moneyball/shared';
import { createClient } from '@supabase/supabase-js';
import { RECENT_FORM_GAMES, kboSeasonYearAt } from '@moneyball/shared';
import { fetchGames, DEFAULT_PARK_FACTORS } from '../packages/kbo-data/src/scrapers/kbo-official';
import { calculateRecentForm, calculateHeadToHead, type FinishedGame } from '../packages/kbo-data/src/engine/form';
import { fetchNaverSchedule } from '../packages/kbo-data/src/scrapers/naver-schedule';
import {
  fetchPitcherStats, fetchTeamStats, fetchEloRatings, findPitcher, FANCY_STATS_DEFAULTS,
} from '../packages/kbo-data/src/scrapers/fancy-stats';
import { fetchLiveGames } from '../packages/kbo-data/src/scrapers/kbo-live';
import { fetchMlbSchedule } from '../packages/kbo-data/src/scrapers/statsapi-mlb';
import { predict } from '../packages/kbo-data/src/engine/predictor';
import type { PredictionInput, ScrapedGame } from '../packages/kbo-data/src/types';

type Level = 'PASS' | 'WARN' | 'FAIL';
interface Row { level: Level; name: string; detail: string; ms: number }
const rows: Row[] = [];
const KBO_TEAM_COUNT = 10;

async function check(name: string, required: boolean, fn: () => Promise<string>): Promise<void> {
  const t0 = Date.now();
  try {
    const detail = await fn();
    rows.push({ level: 'PASS', name, detail, ms: Date.now() - t0 });
  } catch (e) {
    rows.push({
      level: required ? 'FAIL' : 'WARN',
      name,
      detail: e instanceof Error ? e.message : String(e),
      ms: Date.now() - t0,
    });
  }
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const date = process.argv[2] ?? '2026-09-20';
  assert(/^\d{4}-\d{2}-\d{2}$/.test(date), `날짜 형식 YYYY-MM-DD: ${date}`);
  const season = Number(date.slice(0, 4));
  console.log(`preseason check — 기준일 ${date} (season ${season})\n`);

  let games: ScrapedGame[] = [];
  await check('KBO 공식 일정 (fetchGames)', true, async () => {
    games = await fetchGames(date);
    assert(games.length > 0, `${date} 경기 0건 — 응답 구조 변경 또는 비경기일`);
    const withSP = games.filter((g) => g.homeSP && g.awaySP).length;
    assert(withSP > 0, `선발투수 이름 0건 (${games.length}경기) — SP 파싱 깨짐 의심`);
    return `${games.length}경기, 선발 확정 ${withSP}경기`;
  });

  await check('Naver 일정 (fetchNaverSchedule, 14일 prefetch 경로)', true, async () => {
    const ng = await fetchNaverSchedule(date, addDays(date, 6));
    assert(ng.length > 0, '7일 구간 0건');
    return `${ng.length}경기 / 7일`;
  });

  let pitcherStats: Awaited<ReturnType<typeof fetchPitcherStats>> = [];
  let teamStats: Awaited<ReturnType<typeof fetchTeamStats>> = [];
  let eloRatings: Awaited<ReturnType<typeof fetchEloRatings>> = [];
  await check('Fancy Stats 투수 (FIP/xFIP)', true, async () => {
    pitcherStats = await fetchPitcherStats(season);
    // 기준선 (2026-12-10): Fancy leaders + KBO 팀별 전 투수 merge = 292명. 100 미만 =
    // 팀별 postback 고장 → Basic1 기본 화면 fallback (~24명, 선발 매칭 급감).
    assert(pitcherStats.length >= 100, `투수 ${pitcherStats.length}명 (<100) — KBO 팀별 수집 실패 의심`);
    const badFip = pitcherStats.filter((p) => !(p.fip > 0 && p.fip < 15)).length;
    assert(badFip / pitcherStats.length < 0.2, `FIP 비정상값 ${badFip}/${pitcherStats.length}`);
    return `${pitcherStats.length}명, FIP 비정상 ${badFip}`;
  });
  await check('Fancy Stats 팀 (wOBA/불펜FIP/WAR)', true, async () => {
    teamStats = await fetchTeamStats(season);
    assert(teamStats.length === KBO_TEAM_COUNT, `팀 ${teamStats.length}개 (≠${KBO_TEAM_COUNT})`);
    const fallback = teamStats.filter((t) => t.woba === FANCY_STATS_DEFAULTS.woba).length;
    assert(fallback < KBO_TEAM_COUNT, 'wOBA 전부 기본값 — 파싱 실패');
    return `${teamStats.length}팀, wOBA 기본값 ${fallback}팀`;
  });
  await check('Fancy Stats Elo', true, async () => {
    eloRatings = await fetchEloRatings(season);
    assert(eloRatings.length === KBO_TEAM_COUNT, `Elo ${eloRatings.length}팀 (≠${KBO_TEAM_COUNT})`);
    const flat = new Set(eloRatings.map((e) => Math.round(e.elo))).size;
    assert(flat > 1, 'Elo 전 팀 동일값 — 파싱 실패');
    return `${eloRatings.length}팀, 고유값 ${flat}`;
  });

  const sample = games[0];
  let form: [number, number] = [0.5, 0.5];
  let h2h = { wins: 0, losses: 0 };
  // 최근폼/상대전적 = DB games 기반 (daily.ts 와 동일 쿼리). 시즌 필터 없음 → 개막일엔
  // 전 시즌 경기로 계산. DB 0건이면 neutral. 읽기 전용 select 1회.
  await check('최근 폼 / 상대전적 (DB games)', true, async () => {
    assert(sample, '기준일 경기 없음');
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert(url && key, 'Supabase env 없음 — .env.local 로드 후 실행');
    const db = createClient(url, key);
    const { data: teams, error: tErr } = await db.from('teams').select('id, code');
    assert(!tErr && teams, `teams select: ${tErr?.message}`);
    const id = (code: string) => teams.find((t) => t.code === code)?.id as number | undefined;
    const homeId = id(sample.homeTeam);
    const awayId = id(sample.awayTeam);
    assert(homeId && awayId, `team id 매핑 실패 ${sample.homeTeam}/${sample.awayTeam}`);
    const { data, error } = await db
      .from('games')
      .select('home_team_id, away_team_id, winner_team_id')
      .eq('status', 'final')
      .lt('game_date', date)
      .or(`home_team_id.eq.${homeId},away_team_id.eq.${homeId},home_team_id.eq.${awayId},away_team_id.eq.${awayId}`)
      .order('game_date', { ascending: false })
      .limit(50);
    assert(!error, `games select: ${error?.message}`);
    const finished = (data ?? []) as FinishedGame[];
    const hf = calculateRecentForm(finished, homeId, RECENT_FORM_GAMES);
    const af = calculateRecentForm(finished, awayId, RECENT_FORM_GAMES);
    assert(hf !== null && af !== null, `최근 폼 DB 0건 → neutral (finished ${finished.length})`);
    form = [hf, af];
    h2h = calculateHeadToHead(finished, homeId, awayId);
    return `${sample.homeTeam} ${hf.toFixed(2)} / ${sample.awayTeam} ${af.toFixed(2)}, h2h ${h2h.wins}-${h2h.losses} (final ${finished.length})`;
  });

  await check('KBO 라이브 스코어 (fetchLiveGames)', true, async () => {
    const live = await fetchLiveGames(date);
    assert(live.length > 0, '0건');
    const final = live.filter((g) => g.status === 'final').length;
    return `${live.length}경기 (final ${final})`;
  });

  await check('예측 엔진 dry-run (predict)', true, async () => {
    assert(sample, '기준일 경기 없음');
    const t = (team: TeamCode) => teamStats.find((s) => s.team === team);
    const e = (team: TeamCode) => eloRatings.find((s) => s.team === team);
    const home = sample.homeTeam as TeamCode;
    const away = sample.awayTeam as TeamCode;
    const homeSP = sample.homeSP ? findPitcher(pitcherStats, sample.homeSP, home) : null;
    const awaySP = sample.awaySP ? findPitcher(pitcherStats, sample.awaySP, away) : null;
    const missing = [
      !t(home) && 'homeTeamStats', !t(away) && 'awayTeamStats', !e(home) && 'homeElo', !e(away) && 'awayElo',
    ].filter(Boolean);
    assert(missing.length === 0, `팀 입력 매칭 실패 → 리그평균 fallback: ${missing.join(', ')}`);
    const input: PredictionInput = {
      game: sample,
      homeSPStats: homeSP,
      awaySPStats: awaySP,
      homeTeamStats: t(home)!,
      awayTeamStats: t(away)!,
      homeElo: e(home)!,
      awayElo: e(away)!,
      headToHead: h2h,
      homeRecentForm: form[0],
      awayRecentForm: form[1],
      parkFactor: DEFAULT_PARK_FACTORS[sample.stadium] ?? 1.0,
    };
    const r = predict(input);
    assert(r.homeWinProb > 0.05 && r.homeWinProb < 0.95, `homeWinProb 비정상 ${r.homeWinProb}`);
    const neutral = Object.values(r.factors).filter((v) => v === 0.5).length;
    return `${away}@${home} homeWinProb=${r.homeWinProb.toFixed(3)} winner=${r.predictedWinner}, 중립 factor ${neutral}/${Object.keys(r.factors).length}`;
  });

  await check('선발투수 매칭률 (findPitcher)', false, async () => {
    // 운영과 동일 — 매칭 실패 시 선발FIP/xFIP 중립값. 2026-08~09 실측 중립 35% (154/446,
    // 팀별 수집 도입 전).
    const sps = games.flatMap((g) => [
      g.homeSP && { name: g.homeSP, team: g.homeTeam as TeamCode },
      g.awaySP && { name: g.awaySP, team: g.awayTeam as TeamCode },
    ]).filter(Boolean) as { name: string; team: TeamCode }[];
    const miss = sps.filter((sp) => !findPitcher(pitcherStats, sp.name, sp.team));
    assert(miss.length === 0, `${sps.length - miss.length}/${sps.length} 매칭 — 미매칭 ${miss.map((m) => `${m.name}(${m.team})`).join(', ')}`);
    return `${sps.length}/${sps.length} 매칭`;
  });

  // cycle 4342: 이번 비시즌에 고친 연도·상태 경계 회귀 점검
  await check('시즌 연도 판정 (kboSeasonYearAt, 3월 경계)', true, async () => {
    const y = kboSeasonYearAt(new Date(`${date}T03:00:00Z`));
    assert(y === season, `kboSeasonYearAt(${date}) = ${y}, 기대 ${season} — 3월 이전 날짜로 실행했는지 확인`);
    return `${y}`;
  });

  await check('지난 미확정 경기 (scheduled/live, 최근 30일)', false, async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert(url && key, 'Supabase env 없음');
    const db = createClient(url, key);
    const { data, error } = await db
      .from('games')
      .select('game_date, external_game_id, status')
      .in('status', ['scheduled', 'live'])
      .gte('game_date', addDays(date, -30))
      .lt('game_date', date)
      .limit(20);
    assert(!error, `games select: ${error?.message}`);
    assert((data ?? []).length === 0,
      `${data!.length}건 — ${data!.map((g) => `${g.game_date} ${g.external_game_id} ${g.status}`).join(', ')} ` +
      '(verify 자가 복구 대상. 장기 잔류 시 scripts/reconcile-stale-kbo.ts)');
    return '0건';
  });

  await check('MLB statsapi 일정 (보조)', false, async () => {
    const m = await fetchMlbSchedule(date);
    assert(m.length > 0, '0건');
    return `${m.length}경기`;
  });

  console.log('');
  for (const r of rows) {
    const icon = r.level === 'PASS' ? '✓' : r.level === 'WARN' ? '!' : '✗';
    console.log(`${icon} ${r.level.padEnd(4)} ${r.name} — ${r.detail} [${r.ms}ms]`);
  }
  const fails = rows.filter((r) => r.level === 'FAIL').length;
  const warns = rows.filter((r) => r.level === 'WARN').length;
  console.log(`\n결과: PASS ${rows.length - fails - warns} / WARN ${warns} / FAIL ${fails}`);
  process.exit(fails > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
