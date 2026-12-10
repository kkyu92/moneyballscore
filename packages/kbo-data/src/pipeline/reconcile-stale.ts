import type { SupabaseClient } from '@supabase/supabase-js';
import type { TeamCode } from '@moneyball/shared';
import type { ScrapedGame } from '../types';
import { fetchNaverSchedule } from '../scrapers/naver-schedule';
import { computeWinnerTeamId } from './winner-id';
import { DB_CONSTRAINTS } from './db-constraints';

const DAY_MS = 24 * 3600_000;

/**
 * verify 자가 복구 (cycle 4337): 지난 날짜인데 status 가 scheduled/live 로 남은 KBO 경기를 Naver 로
 * 재확인해 final/postponed 로 갱신. KBO 공식 상태 지연·미반영으로 'scheduled 0-0' 영구 고정된
 * 사례 (2026-08-16 HHSS, 08-28 KTSS/WOOB, 07-21 OBKT live 2-2 — 예측 13건 결과 대기).
 * 최근 lookbackDays 안, 하루 maxDates 개 날짜까지. final 로 바뀐 날짜는 onFinalDate(적중 갱신) 호출.
 * 반환 = 갱신된 경기 수. 오류는 errors[] 에 push (throw 안 함).
 */
export async function reconcileStaleGames(
  db: SupabaseClient,
  leagueId: number,
  teamIdMap: Partial<Record<TeamCode, number>>,
  targetDate: string,
  errors: string[],
  onFinalDate: (date: string) => Promise<void>,
  opts: { lookbackDays?: number; maxDates?: number; fetchSchedule?: typeof fetchNaverSchedule } = {},
): Promise<number> {
  const { lookbackDays = 30, maxDates = 5, fetchSchedule = fetchNaverSchedule } = opts;
  const from = new Date(new Date(`${targetDate}T00:00:00Z`).getTime() - lookbackDays * DAY_MS)
    .toISOString()
    .slice(0, 10);

  let stale: Array<{ game_date: string; external_game_id: string }>;
  try {
    const { data, error } = await db
      .from('games')
      .select('game_date, external_game_id')
      .eq('league_id', leagueId)
      .in('status', ['scheduled', 'live'])
      .gte('game_date', from)
      .lt('game_date', targetDate)
      .order('game_date', { ascending: true })
      .limit(50);
    if (error) throw new Error(error.message);
    stale = ((data ?? []) as Array<{ game_date: unknown; external_game_id: unknown }>).filter(
      (r): r is { game_date: string; external_game_id: string } =>
        typeof r.game_date === 'string' && typeof r.external_game_id === 'string',
    );
  } catch (e) {
    errors.push(`stale reconcile select: ${e instanceof Error ? e.message : String(e)}`);
    return 0;
  }
  if (stale.length === 0) return 0;

  const staleIds = new Set(stale.map((r) => r.external_game_id));
  const dates = [...new Set(stale.map((r) => r.game_date))].slice(0, maxDates);
  let updated = 0;

  for (const date of dates) {
    let scraped: ScrapedGame[];
    try {
      scraped = await fetchSchedule(date, date, 'basic');
    } catch (e) {
      errors.push(`stale reconcile naver ${date}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const payload = scraped
      .filter((g) => staleIds.has(g.externalGameId) && (g.status === 'final' || g.status === 'postponed'))
      .map((g) => {
        const homeTeamId = teamIdMap[g.homeTeam];
        const awayTeamId = teamIdMap[g.awayTeam];
        if (!homeTeamId || !awayTeamId) return null;
        return {
          league_id: leagueId,
          game_date: g.date,
          game_time: g.gameTime,
          home_team_id: homeTeamId,
          away_team_id: awayTeamId,
          stadium: g.stadium,
          status: g.status,
          home_score: g.homeScore ?? null,
          away_score: g.awayScore ?? null,
          winner_team_id: computeWinnerTeamId(g.status, g.homeScore, g.awayScore, homeTeamId, awayTeamId),
          external_game_id: g.externalGameId,
          game_datetime_utc: new Date(`${g.date}T${g.gameTime}:00+09:00`).toISOString(),
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (payload.length === 0) continue;

    const { error } = await db.from('games').upsert(payload, { onConflict: DB_CONSTRAINTS.games });
    if (error) {
      errors.push(`stale reconcile upsert ${date}: ${error.message}`);
      continue;
    }
    updated += payload.length;
    console.log(`[Pipeline] stale reconcile ${date}: ${payload.map((p) => `${p.external_game_id}→${p.status}`).join(', ')}`);
    if (payload.some((p) => p.status === 'final')) await onFinalDate(date);
  }
  return updated;
}
